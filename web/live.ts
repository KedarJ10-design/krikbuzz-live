import { useState, useEffect, useRef } from "react"
import type { Ball, Score } from "../src/cricket"
import type { view } from "../src/store"
export type Match = ReturnType<typeof view>
export type Message = {
  fan: number
  id: number
  name: string
  text: string
  sent: string
}
export type Entry = {
  id: number
  name: string
  rank: number
  points: number
  picks: number
  hits: number
}
export type Pick = {
  game: number
  innings: number
  over: number
  bucket: string
  points: number | null
  void?: boolean
}
export type Delivery = Ball & { commentary: string; ai: boolean; match?: Match }
export type Fan = { id: number; name: string; role: string }
export interface Snapshot {
  match: Match
  balls: Delivery[]
  standings: Entry[]
  messages: Message[]
  picks: Pick[]
  user?: Fan
  summaries: { game: number; innings: number; lines: string[] }[]
  first?: Score
  provider: string
  publicKey: string
}
export const base = "/api/matches/demo"
let token = sessionStorage.getItem("token") || ""
export function session(next: string) {
  token = next
  sessionStorage.setItem("token", next)
}
export async function request(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  })
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) throw Error(data.error || "Please try again.")
  return data
}
function cached(): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem("public-score") || "null")
  } catch {
    return null
  }
}
export function useLive() {
  const [data, setData] = useState<Snapshot | null>(cached)
  const [status, setStatus] = useState("Connecting")
  const [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)
  const [stamp, setStamp] = useState(Number(localStorage.getItem("stamp")) || 0)
  const last = useRef(data?.match.seq ?? 0)
  const reload = () => setRefresh((n) => n + 1)
  useEffect(() => {
    if (!data) return
    try {
      const { match, balls, first, summaries } = data
      localStorage.setItem(
        "public-score",
        JSON.stringify({
          match,
          balls,
          first,
          summaries,
          standings: [],
          messages: [],
          picks: [],
          provider: "Offline",
        }),
      )
      localStorage.setItem("stamp", String(stamp))
    } catch {}
  }, [data, stamp])
  useEffect(() => {
    let done = false,
      ws: WebSocket | undefined,
      retry = 0,
      timer = 0,
      silence = 0
    // A broken path can leave the browser socket OPEN without delivering
    // onclose. Resume from the last contiguous ball even in that case.
    function resume(socket: WebSocket) {
      if (done || socket !== ws) return
      clearTimeout(silence)
      ws = undefined
      socket.onclose = null
      socket.close()
      reconnect()
    }
    function watch(socket: WebSocket, timeout = 6500) {
      clearTimeout(silence)
      silence = window.setTimeout(() => resume(socket), timeout)
    }
    function reconnect() {
      if (done) return
      clearTimeout(timer)
      setStatus(navigator.onLine ? "Reconnecting" : "Offline")
      timer = window.setTimeout(
        connect,
        Math.min(9000, 600 * 2 ** retry++) + Math.random() * 400,
      )
    }
    async function connect() {
      if (done) return
      try {
        const snap: Snapshot = await request(base + "/snapshot")
        if (done) return
        setError("")
        // First visit starts from a snapshot. Subsequent connects replay from our last applied seq.
        const from =
          last.current > 0 && last.current <= snap.match.seq
            ? last.current
            : snap.match.seq
        last.current = from
        if (from === snap.match.seq) {
          setData(snap)
          setStamp(Date.now())
        } else setStatus("Catching up")
        const socket = new WebSocket(
          (location.protocol === "https:" ? "wss://" : "ws://") +
            location.host +
            "/ws?matchId=demo&since=" +
            from,
        )
        ws = socket
        watch(socket, 12000)
        socket.onopen = () => {
          if (done || ws !== socket) return
          watch(socket)
          retry = 0
          if (last.current >= snap.match.seq) setStatus("Live")
        }
        socket.onclose = () => resume(socket)
        socket.onmessage = (e) => {
          if (done || ws !== socket) return
          const event = JSON.parse(e.data)
          if (event.type === "ball") {
            if (event.seq <= last.current) return
            if (event.seq !== last.current + 1) {
              resume(socket)
              return
            }
            watch(socket)
            last.current = event.seq
            if (event.seq < snap.match.seq) return
            setStatus("Live")
            setStamp(Date.now())
            if (event.seq === snap.match.seq) {
              setData(snap)
              return
            }
            const { match } = event,
              ball = event
            setData(
              (prev) =>
                prev && {
                  ...prev,
                  match,
                  balls: [...prev.balls.slice(-59), ball],
                  first: match.innings === 1 ? match : prev.first,
                  standings:
                    match.game === prev.match.game ? prev.standings : [],
                },
            )
            if (event.complete || match.ended) void sync()
          } else if (event.type === "commentary")
            setData(
              (p) =>
                p && {
                  ...p,
                  balls: p.balls.map((b) =>
                    b.seq === event.ballSeq
                      ? { ...b, ai: true, commentary: event.commentary }
                      : b,
                  ),
                },
            )
          else if (event.type === "chat")
            setData((p) =>
              p && !p.messages.some((m) => m.id === event.message.id)
                ? { ...p, messages: [...p.messages.slice(-49), event.message] }
                : p,
            )
          else if (event.type === "leaderboard")
            setData((p) =>
              p && p.match.game === event.game
                ? { ...p, standings: event.standings }
                : p,
            )
          else if (event.type === "summary")
            setData(
              (p) =>
                p && { ...p, summaries: [event, ...p.summaries].slice(0, 2) },
            )
        }
      } catch {
        if (!done) {
          setError("Can’t reach the match. Retrying…")
          reconnect()
        }
      }
    }
    async function sync() {
      try {
        const fresh: Snapshot = await request(base + "/snapshot")
        if (!done)
          setData((p) => (p && fresh.match.seq === p.match.seq ? fresh : p))
      } catch {}
    }
    const online = () => {
      if (!done) {
        clearTimeout(timer)
        reload()
      }
    }
    const offline = () => {
      setStatus("Offline")
      if (ws) resume(ws)
    }
    window.addEventListener("online", online)
    window.addEventListener("offline", offline)
    void connect()
    return () => {
      done = true
      clearTimeout(timer)
      clearTimeout(silence)
      window.removeEventListener("online", online)
      window.removeEventListener("offline", offline)
      ws?.close()
    }
  }, [refresh])
  return { data, setData, stamp, status, error, reload }
}
