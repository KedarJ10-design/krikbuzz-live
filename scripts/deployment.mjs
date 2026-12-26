import assert from "node:assert/strict"
import WebSocket from "ws"
import { setTimeout as pause } from "node:timers/promises"

const target = new URL(process.env.BASE_URL || "http://127.0.0.1:3000")
const local = ["127.0.0.1", "localhost"].includes(target.hostname)
assert.ok(
  target.protocol === "https:" || (local && target.protocol === "http:"),
  "Use HTTPS for public deployments",
)
assert.equal(target.href, target.origin + "/", "Use only the origin of the app")
async function read(path, body) {
  const r = await fetch(target.origin + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  })
  assert.equal(r.status, 200, path + " returned " + r.status)
  return r
}
const json = async (path, body) => (await read("/api/" + path, body)).json()
const root = "matches/demo/"
assert.match(await (await read("/")).text(), /krikbuzz/i)
assert.match(await (await read("/sw.js")).text(), /showNotification/)
assert.deepEqual(await json("health"), { status: "ok" })
const start = (await json("matches")).matches.find((m) => m.id === "demo")
assert.ok(Number.isInteger(start?.seq))
const ws = new WebSocket(
  target.origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + start.seq,
)
let seq = start.seq
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("No continuous live stream")),
      15000,
    )
    ws.once("error", reject)
    ws.once("close", () => clearTimeout(timer))
    ws.on("message", (raw) => {
      const b = JSON.parse(raw)
      if (b.type !== "ball") return
      if (b.seq !== seq + 1)
        return reject(Error("Missing or duplicate delivery"))
      seq = b.seq
      if (seq >= start.seq + 3) {
        clearTimeout(timer)
        resolve()
      }
    })
    ws.once("close", () => reject(Error("WebSocket closed")))
  })
} finally {
  ws.close()
}
const expected = [start.seq + 1, start.seq + 2, start.seq + 3]
const path = root + "balls?since=" + start.seq
let { balls } = await json(path)
assert.deepEqual(
  balls.slice(0, 3).map((b) => b.seq),
  expected,
)
assert.ok(Array.isArray((await json(root + "leaderboard")).leaderboard))
const snap = await json(root + "snapshot")
assert.notEqual(snap.provider, "Offline", "Configure an AI provider")
assert.ok(snap.publicKey, "Missing push key")
const ask = async (question) => (await json(root + "ask", { question })).answer
assert.match(await ask("What is the run rate?"), /run rate|No legal balls/i)
assert.match(await ask("Who will win tomorrow?"), /only answer/i)
for (let i = 0; i < 15 && !balls.slice(0, 3).every((b) => b.ai); i++) {
  await pause(1000)
  balls = (await json(path)).balls
}
assert.ok(
  balls.slice(0, 3).every((b) => b.ai && b.commentary),
  "Fresh AI commentary did not arrive in time",
)
console.log(
  local ? "Local checks passed" : "Public HTTPS checks passed",
  target.origin,
  snap.provider,
  expected,
)
