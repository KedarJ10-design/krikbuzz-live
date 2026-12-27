import WebSocket from "ws"
import assert from "node:assert/strict"
const urls = (process.env.BASE_URL || "http://127.0.0.1:3000").split(",")
const count = Number(process.env.BALLS || 60)
const calibrate = process.env.CHECK_CLOCK === "1"
// The server read its clock between sending the request and receiving the
// response. Intersect these bounds without assuming equal transit times.
async function clockRange() {
  if (!calibrate) return { low: 0, high: 0 }
  assert.equal(urls.length, 1, "Measure a single host at a time")
  assert.notEqual(process.env.TEST_LOCAL_TIMING, "1")
  let low = -Infinity,
    high = Infinity
  for (let i = 0; i < 5; i++) {
    const start = Date.now()
    const response = await fetch(urls[0] + "/api/health", {
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    })
    const end = Date.now()
    const remote = Number(response.headers.get("x-server-time-ms"))
    assert.ok(response.ok && remote > 0, "Missing server clock")
    await response.text()
    low = Math.max(low, remote - end - 1)
    high = Math.min(high, remote - start + 1)
  }
  assert.ok(low <= high, "Inconsistent server clock samples")
  return { low, high }
}
const before = await clockRange()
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
    console.error({
      ready,
      remaining,
      receipts: delays.length,
      shortestStream: Math.min(...streams.map((stream) => stream.length)),
    })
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
  ws.on("close", (code) => {
    if (stream.length < count)
      console.error("Early disconnect", {
        client: i,
        code,
        lastSeq: prev,
        received: stream.length,
      })
  })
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
const after = await clockRange()
const upperOffset = Math.max(before.high, after.high)
if (calibrate) {
  console.log({
    clockOffsetBoundsMs: { before, after },
    conservativeMaxMs: delays.at(-1) + upperOffset,
    rawMeasurementsBelow: true,
  })
  assert.ok(
    Math.max(before.low, after.low) <= Math.min(before.high, after.high),
    "Host and client clocks shifted during measurement",
  )
}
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
  delays[0] + upperOffset >= 0 && delays.at(-1) + upperOffset < 1000,
  "Inspect timing and clock synchronization",
)
assert.ok(Math.max(...gaps) <= 3000)
