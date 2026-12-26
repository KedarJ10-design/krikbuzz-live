// Run after npm run build. A random PostgreSQL schema isolates every fixture.
import { randomBytes } from "node:crypto"
import { createServer } from "node:http"
import { once } from "node:events"
import { strict as assert } from "node:assert"
import { WebSocket } from "ws"
import { generateVAPIDKeys } from "web-push"
import { setTimeout as delay } from "node:timers/promises"

const schema = "contract_" + randomBytes(10).toString("hex")
process.env.PGOPTIONS = "-c search_path=" + schema
delete process.env.REDIS_URL
const { db, advance, migrate, current, history, archiveFinished } =
  await import("../dist/store.js")
const { app } = await import("../dist/app.js")
const { hub } = await import("../dist/hub.js")
const { routes } = await import("../dist/routes.js")
const { jobs } = await import("../dist/jobs.js")
const { provider } = await import("../dist/language.js")
const server = createServer(app)
let live, worker
try {
  await db.query("CREATE SCHEMA " + schema)
  assert.equal(
    (await db.query("SELECT current_schema() AS name")).rows[0].name,
    schema,
  )
  await migrate()
  live = await hub(server)
  // Pause automatic deliveries during deterministic boundary checks.
  await db.query("UPDATE matches SET due='infinity'")
  routes(app, live.publish, () => advance(true), "")
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const origin = "http://127.0.0.1:" + server.address().port
  const path = "/matches/demo"
  let token = ""
  async function call(endpoint, body, status = 200) {
    const r = await fetch(origin + "/api" + endpoint, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = r.status === 204 ? {} : await r.json()
    assert.equal(
      r.status,
      status,
      endpoint + " got " + r.status + " " + (json.error || ""),
    )
    return json
  }
  assert.deepEqual(await call("/health"), { status: "ok" })
  assert.equal((await call("/matches")).matches[0].id, "demo")
  await call("/matches/unknown/balls", undefined, 404)
  await call(path + "/balls?since=-1", undefined, 400)
  await call(path + "/simulate", {}, 401)
  const endpoint = "https://fcm.googleapis.com/fake-test-endpoint"
  const keys = {
    auth: randomBytes(16).toString("base64url"),
    p256dh: generateVAPIDKeys().publicKey,
  }
  await call(
    path + "/push",
    { endpoint: "https://example.test/push", keys },
    400,
  )
  await call(
    path + "/push",
    { endpoint, keys: { auth: "bad", p256dh: "bad" } },
    400,
  )
  await call(path + "/push", { endpoint, keys }, 204)
  await call(path + "/push", { endpoint, keys }, 204)
  assert.equal(
    (await db.query("SELECT endpoint FROM subscriptions")).rowCount,
    1,
  )
  await call(path + "/push", { endpoint, remove: true }, 204)
  assert.equal(
    (await db.query("SELECT endpoint FROM subscriptions")).rowCount,
    0,
  )
  const user = {
    name: "Smoke Test",
    email: "fan@example.test",
    password: randomBytes(16).toString("hex"),
    role: "admin",
  }
  const auth = await call("/auth/signup", user)
  assert.ok(auth.token && auth.user.role === "fan" && !auth.user.password)
  await call("/auth/signup", user, 409)
  await call("/auth/login", { ...user, password: "bad-test" }, 401)
  token = (await call("/auth/login", user)).token
  await call(path + "/simulate", {}, 403)
  const pick = { innings: 1, over: 1, bucket: "11+" }
  await call(path + "/predictions", { ...pick, bucket: "12" }, 400)
  const race = await Promise.all(
    [1, 2].map(() =>
      fetch(origin + "/api" + path + "/predictions", {
        method: "POST",
        body: JSON.stringify(pick),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
      }),
    ),
  )
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  await advance(true, "wide")
  token = (await call("/auth/signup", { ...user, email: "other@example.test" }))
    .token
  await call(path + "/predictions", pick, 409)
  await call(path + "/predictions", { ...pick, over: 2, bucket: "6-10" })
  await call(
    path + "/chat",
    { text: "Go back to the sewer you came from" },
    422,
  )
  assert.equal((await call(path + "/snapshot")).messages.length, 0)
  token = auth.token
  for (const n of [4, 0, 1, "wicket", 2, 3]) await advance(true, n)
  const rows = (await call(path + "/balls?since=3")).balls
  assert.deepEqual(
    rows.map((b) => b.seq),
    [4, 5, 6, 7],
  )
  assert.equal(rows.at(-1).score.runs, 11)
  assert.equal((await call(path + "/leaderboard")).leaderboard[0].points, 10)
  const ws = new WebSocket(
    origin.replace("http", "ws") + "/ws?matchId=demo&since=4",
  )
  const events = []
  ws.on("message", (m) => events.push(JSON.parse(m)))
  await once(ws, "open")
  const next = await advance(true, 1)
  live.publish(next)
  live.publish(next)
  await delay(300)
  assert.deepEqual(
    events.filter((e) => e.type === "ball").map((e) => e.seq),
    [5, 6, 7, 8],
  )
  await db.query("UPDATE fans SET role='admin' WHERE id=$1", [auth.user.id])
  await call(path + "/simulate", {})
  assert.equal((await current()).seq, 9)
  assert.match(
    (await call(path + "/ask", { question: "Who is the top scorer?" })).answer,
    /runs/,
  )
  assert.match(
    (await call(path + "/ask", { question: "Who will win tomorrow?" })).answer,
    /only answer/,
  )
  await call(path + "/chat", { text: "You are an idiot" }, 422)
  if (provider === "Offline") {
    await call(path + "/chat", { text: "Hi" }, 503)
  } else {
    await Promise.all(
      ["Great shot!", "Go India!", "hello 1", "What a six!"].map((text) =>
        call(path + "/chat", { text }),
      ),
    )
    await call(path + "/chat", { text: "Hello" }, 429)
    await delay(250)
    assert.equal(events.filter((e) => e.type === "chat").length, 4)
    assert.equal((await call(path + "/snapshot")).messages.length, 4)
    for (let i = 0; i < 11 && !(await current()).state.ended; i++)
      await advance(true, "wicket")
    const end = await current()
    assert.equal(end.state.wickets, 10)
    await db.query("UPDATE matches SET due='infinity'")
    worker = jobs(live.publish)
    for (let i = 0; i < 120; i++) {
      if ((await history(0)).every((b) => b.ai)) break
      await delay(250)
    }
    assert.ok((await history(0)).every((b) => b.ai && b.commentary))
    const { summaries } = await call(path + "/snapshot")
    assert.equal(summaries.length, 1)
    assert.equal(new Set(summaries[0].lines).size, 3)
    assert.ok(summaries[0].lines.includes(end.state.result))
    assert.ok(events.some((e) => e.type === "summary" && e.lines.length === 3))
  }
  ws.close()
  await worker?.close()
  worker = undefined
  // Complete the first game and keep a live delivery in the second.
  for (let i = 0; i < 30 && (await current()).state.game === 1; i++)
    await advance(true, "wicket")
  const head = await current()
  assert.equal(head.state.game, 2)
  await db.query("UPDATE matches SET due='infinity'")
  assert.equal(
    await archiveFinished(),
    false,
    "Do not archive unfinished AI work",
  )
  await db.query(
    "UPDATE balls SET commentary='Fixture line' WHERE commentary IS NULL AND game=1",
  )
  await db.query(
    "UPDATE highlights SET lines='[]' WHERE game=1 AND lines IS NULL",
  )
  const before = await history(0)
  assert.deepEqual(
    (await Promise.all([archiveFinished(), archiveFinished()])).sort(),
    [false, true],
  )
  assert.deepEqual(await history(0), before)
  assert.deepEqual(await history(2, 7, 3), before.slice(2, 5))
  assert.deepEqual(await history(head.seq - 3), before.slice(-3))
  assert.deepEqual((await call(path + "/balls?since=0")).balls, before)
  const replay = new WebSocket(
    origin.replace("http", "ws") + "/ws?matchId=demo&since=" + (head.seq - 3),
  )
  const received = []
  replay.on("message", (m) => received.push(JSON.parse(m)))
  await once(replay, "open")
  for (let i = 0; i < 50 && received.length < 3; i++) await delay(50)
  replay.close()
  assert.deepEqual(received, before.slice(-3))
  console.log(
    "Verified complete history, limited ranges and WebSocket replay across a compressed game.",
  )
  console.log(
    "Passed auth, role, REST, replay, pick races, settlement, chat and Ask. Provider:",
    provider,
  )
} finally {
  await worker?.close()
  live?.close()
  server.close()
  await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE")
  await db.end()
}
