import { WebSocketServer, WebSocket } from "ws"
import type { Server } from "node:http"
import { createClient } from "redis"
import { randomUUID } from "node:crypto"
import { current, history } from "./store.js"
import type { Event } from "./language.js"

export function cursor(value: unknown) {
  return typeof value === "string" &&
    /^\d+$/.test(value) &&
    Number(value) <= 2147483647
    ? Number(value)
    : -1
}

export async function hub(server: Server) {
  const ws = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 })
  const clients = new Map<
    WebSocket,
    { last: number; busy: boolean; alive: boolean }
  >()
  const instance = randomUUID()
  const channel = process.env.REDIS_CHANNEL || "krikbuzz:demo"
  const redis = process.env.REDIS_URL
    ? createClient({ url: process.env.REDIS_URL })
    : null
  const sub = redis?.duplicate()
  let latest = (await current()).seq,
    checking = false
  function send(socket: WebSocket, data: string) {
    if (socket.readyState !== WebSocket.OPEN) return false
    if (socket.bufferedAmount > 2_000_000) {
      socket.close(1013, "Please resume")
      return false
    }
    socket.send(data)
    return true
  }
  // The replay cursor exclusively owns this socket until it reaches the live head.
  async function replay(socket: WebSocket) {
    const c = clients.get(socket)
    if (!c || c.busy) return
    c.busy = true
    try {
      while (c.last < latest && socket.readyState === WebSocket.OPEN) {
        if (socket.bufferedAmount > 512_000) {
          await new Promise((r) => setTimeout(r, 25))
          continue
        }
        const rows = await history(c.last, latest, 100)
        if (!rows.length) throw Error("Ball gap")
        for (const row of rows) {
          if (row.seq !== c.last + 1) throw Error("Ball order")
          if (!send(socket, JSON.stringify(row))) return
          c.last = row.seq
        }
      }
    } catch {
      socket.close(1011, "Resume from last delivery")
    } finally {
      c.busy = false
    }
  }
  function receive(event: Event) {
    const ball = event.type === "ball"
    if (ball) latest = Math.max(latest, Number(event.seq))
    const data = JSON.stringify(event)
    for (const [socket, c] of clients) {
      if (!ball) {
        if (!c.busy) send(socket, data)
        continue
      }
      if (c.busy || c.last >= Number(event.seq)) continue
      if (c.last + 1 === event.seq && send(socket, data)) c.last++
      else void replay(socket)
    }
  }
  function publish(event: Event) {
    receive(event)
    if (redis?.isReady)
      void redis
        .publish(channel, JSON.stringify({ instance, event }))
        .catch(() => {})
  }
  if (redis && sub) {
    for (const conn of [redis, sub])
      conn.on("error", () => console.warn("Redis reconnecting"))
    void Promise.all([redis.connect(), sub.connect()])
      .then(() =>
        sub.subscribe(channel, (data) => {
          try {
            const m = JSON.parse(data)
            if (m.instance === instance || !m.event?.type) return
            if (m.event.type === "ball" && !Number.isSafeInteger(m.event.seq))
              return
            receive(m.event)
          } catch {
            console.warn("Invalid Redis event")
          }
        }),
      )
      .catch(() => console.warn("Redis unavailable"))
  }
  ws.on("connection", (socket, req) => {
    const params = new URL(req.url!, "http://localhost").searchParams
    const since = cursor(params.get("since") ?? String(latest))
    if (params.get("matchId") !== "demo" || since < 0)
      return socket.close(1008, "Invalid match or cursor")
    const client = { last: since, alive: true, busy: false }
    clients.set(socket, client)
    socket.on("error", () => socket.terminate())
    socket.on("pong", () => {
      client.alive = true
    })
    socket.on("close", () => clients.delete(socket))
    void replay(socket)
  })
  const check = setInterval(async () => {
    if (checking || !clients.size) return
    checking = true
    try {
      const m = await current()
      if (m.seq > latest) {
        for (const ball of await history(latest, m.seq, 100)) receive(ball)
      }
    } catch {
      console.warn("Checking for missed balls failed")
    } finally {
      checking = false
    }
  }, 250)
  const heartbeat = setInterval(() => {
    for (const [s, c] of clients) {
      if (!c.alive) s.terminate()
      else {
        c.alive = false
        s.ping()
      }
    }
  }, 25000)
  return {
    publish,
    close() {
      clearInterval(check)
      clearInterval(heartbeat)
      for (const s of clients.keys()) s.terminate()
      ws.close()
      for (const conn of [redis, sub]) if (conn?.isOpen) conn.destroy()
    },
  }
}
