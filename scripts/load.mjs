import WebSocket from "ws"
import assert from "node:assert/strict"
const urls = (process.env.BASE_URL || "http://127.0.0.1:3000").split(",")
const count = Number(process.env.BALLS || 60)
const api = async (path) => (await fetch(urls[0] + "/api/" + path)).json()
const start = (await api("matches")).matches[0].seq
const sockets = []
let ready = 0,
  from,
  remaining = 50,
  finished
const all = new Promise((r) => (finished = r))
const delays = [],
  gaps = [],
  streams = []
const timer = setTimeout(
  () => {
    throw Error("Timed out waiting for all fans")
  },
  (count * 4 + 40) * 1000,
)
function connect(i, since) {
  return new WebSocket(
    urls[i % urls.length].replace(/^http/, "ws") +
      "/ws?matchId=demo&since=" +
      since,
  )
}
for (let i = 0; i < 50; i++) {
  const ws = connect(i, start),
    stream = []
  streams.push(stream)
  sockets.push(ws)
  let prev = start
  ws.on("open", async () => {
    if (++ready === 50) {
      from = (await api("matches")).matches[0].seq
      console.log("50 fans connected. Measuring after", from)
    }
  })
  ws.on("message", (msg) => {
    const b = JSON.parse(msg)
    if (b.type !== "ball") return
    assert.equal(b.seq, prev + 1)
    prev = b.seq
    if (from === undefined || b.seq <= from || stream.length >= count) return
    // Wall clocks in separate Windows processes can disagree by several ms.
    // On one test machine, use the OS monotonic counter for sub-ms precision.
    const elapsed =
      process.env.TEST_LOCAL_TIMING === "1"
        ? Number(process.hrtime.bigint() - BigInt(b.createdNs)) / 1e6
        : Date.now() - b.timestamp
    delays.push(elapsed)
    if (stream.length) gaps.push(b.timestamp - stream.at(-1).timestamp)
    stream.push(b)
    if (stream.length === count && !--remaining) finished()
  })
}
await all
sockets.forEach((s) => s.close())
const reference = (await api("matches/demo/balls?since=" + from)).balls
  .slice(0, count)
  .map((b) => b.seq)
for (const stream of streams)
  assert.deepEqual(
    stream.map((b) => b.seq),
    reference,
  )
const replay = connect(0, from)
await new Promise((resolve) => {
  let prev = from
  replay.on("message", (msg) => {
    const b = JSON.parse(msg)
    if (b.type !== "ball") return
    assert.equal(b.seq, ++prev)
    if (prev > from + count) {
      replay.close()
      resolve()
    }
  })
})
clearTimeout(timer)
delays.sort((a, b) => a - b)
console.log({
  received: delays.length,
  clients: streams.length,
  balls: count,
  replay: "ordered through next live delivery",
  maxGapMs: Math.max(...gaps),
  minMs: delays[0],
  p95Ms: delays[Math.ceil(0.95 * delays.length) - 1],
  maxMs: delays.at(-1),
})
assert.equal(delays.length, 50 * count)
assert.ok(
  delays[0] >= 0 && delays.at(-1) < 1000,
  "Inspect timing and clock synchronization",
)
assert.ok(Math.max(...gaps) <= 3000)
