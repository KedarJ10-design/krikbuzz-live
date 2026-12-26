import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { spawn } from "node:child_process"
import { createServer } from "node:net"
import { setTimeout as wait } from "node:timers/promises"
import { createClient } from "redis"
import WebSocket from "ws"

const url = process.env.TEST_REDIS_URL
assert.ok(url, "Set TEST_REDIS_URL to a development Redis instance")
const schema = "cluster_" + randomBytes(10).toString("hex")
process.env.PGOPTIONS = "-c search_path=" + schema
process.env.TEST_LOCAL_TIMING = "1"
const { db } = await import("../dist/store.js")
const redis = createClient({ url, socket: { reconnectStrategy: false } })
redis.on("error", () => console.error("Test Redis disconnected"))
const servers = [],
  sockets = [],
  origins = []
let published = 0
async function until(ok) {
  for (let i = 0; i < 150; i++) {
    if (await ok()) return
    await wait(100)
  }
  throw Error("Timed out waiting for cluster")
}
try {
  await redis.connect()
  await db.query("CREATE SCHEMA " + schema)
  assert.equal(
    (await db.query("SELECT current_schema() AS name")).rows[0].name,
    schema,
  )
  await redis.subscribe(schema, (data) => {
    if (JSON.parse(data).event.type === "ball") published++
  })
  for (let i = 0; i < 2; i++) {
    const probe = createServer().listen(0, "127.0.0.1")
    await once(probe, "listening")
    const port = probe.address().port
    await new Promise((done) => probe.close(done))
    const origin = "http://127.0.0.1:" + port
    const child = spawn(process.execPath, ["dist/server.js"], {
      windowsHide: true,
      stdio: "inherit",
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        REDIS_URL: url,
        REDIS_CHANNEL: schema,
        GEMINI_API_KEY: "",
        LLM_URL: "",
      },
    })
    servers.push(child)
    await until(async () => {
      assert.equal(child.exitCode, null, "Server exited")
      return fetch(origin + "/api/health").then(
        (r) => r.ok,
        () => false,
      )
    })
    origins.push(origin)
    const socket = new WebSocket(
      origin.replace("http:", "ws:") + "/ws?matchId=demo",
    )
    sockets.push(socket)
    await once(socket, "open")
  }
  // A probe that only exists on the Redis channel cannot reach fans via SQL polling.
  const sender = redis.duplicate()
  try {
    await sender.connect()
    const received = new Set()
    for (const s of sockets)
      s.on("message", (m) => {
        if (JSON.parse(m).message?.text === schema) received.add(s)
      })
    await until(async () => {
      await sender.publish(
        schema,
        JSON.stringify({
          instance: "probe",
          event: { type: "chat", message: { text: schema } },
        }),
      )
      return received.size === 2
    })
    console.log("Redis-only chat received by both hubs")
  } finally {
    if (sender.isOpen) sender.destroy()
  }
  const before = published
  const load = spawn(process.execPath, ["scripts/load.mjs"], {
    windowsHide: true,
    stdio: "inherit",
    env: { ...process.env, BASE_URL: origins.join(",") },
  })
  assert.equal((await once(load, "exit"))[0], 0)
  assert.ok(
    published - before >= Number(process.env.BALLS || 60),
    "Missing Redis broadcasts",
  )
  console.log(
    "Ball broadcasts observed on isolated Redis channel:",
    published - before,
  )
} finally {
  for (const s of sockets) s.terminate()
  await Promise.all(
    servers.map(async (child) => {
      if (child.exitCode === null && child.signalCode === null) {
        const stopped = once(child, "exit")
        child.kill()
        await stopped
      }
    }),
  )
  if (redis.isOpen) redis.destroy()
  await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE")
  await db.end()
}
