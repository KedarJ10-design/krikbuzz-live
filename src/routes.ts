import type { Express, Request, RequestHandler } from "express"
import { randomBytes, createHash } from "node:crypto"
import { hash, verify } from "@node-rs/argon2"
import { rateLimit } from "express-rate-limit"
import { once } from "node:events"
import {
  db,
  atomic,
  board,
  current,
  history,
  reserveChat,
  view,
} from "./store.js"
import { buckets, openPick } from "./cricket.js"
import { answer, moderate, provider, type Event } from "./language.js"
import { cursor } from "./hub.js"

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex")
}
type Fan = { id: number; name: string; role: string }
async function user(req: Request): Promise<Fan | undefined> {
  const auth = req.headers.authorization
  if (!auth?.startsWith("Bearer ")) return
  return (
    await db.query(
      "SELECT id,name,role FROM sessions JOIN fans ON fan=id WHERE digest=$1 AND expires>now()",
      [digest(auth.slice(7))],
    )
  ).rows[0]
}
const signed: RequestHandler = async (req, res, next) => {
  const fan = await user(req)
  if (!fan) return res.status(401).json({ error: "Sign in to continue." })
  res.locals.user = fan
  next()
}
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const limit = (max: number) =>
  rateLimit({
    windowMs: 60000,
    limit: max,
    message: { error: "Too many requests. Please try again in a minute." },
  })
export function routes(
  app: Express,
  publish: (event: Event) => void,
  simulate: () => Promise<unknown>,
  publicKey: string,
) {
  app.post(
    ["/api/auth/signup", "/api/auth/login"],
    limit(40),
    async (req, res) => {
      const signup = req.path.endsWith("signup")
      const email = clean(req.body?.email).toLowerCase(),
        name = clean(req.body?.name)
      const password = req.body?.password
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        typeof password !== "string" ||
        password.length < 6 ||
        password.length > 128 ||
        (signup && (!name || name.length > 40))
      )
        return res.status(400).json({
          error:
            "Enter a valid email, a name up to 40 characters and a password of 6–128 characters.",
        })
      let fan: Fan
      if (signup) {
        const saved = await db.query(
          "INSERT INTO fans(name,email,password) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name,role",
          [
            name,
            email,
            await hash(password, {
              memoryCost: 19456,
              timeCost: 2,
              parallelism: 1,
            }),
          ],
        )
        if (!saved.rowCount)
          return res
            .status(409)
            .json({ error: "This email is registered. Sign in instead." })
        fan = saved.rows[0]
      } else {
        const f = (await db.query("SELECT * FROM fans WHERE email=$1", [email]))
          .rows[0]
        if (!f || !(await verify(f.password, password)))
          return res
            .status(401)
            .json({ error: "Email or password is incorrect." })
        fan = { id: f.id, name: f.name, role: f.role }
      }
      const token = randomBytes(32).toString("hex")
      await db.query("INSERT INTO sessions(digest,fan) VALUES($1,$2)", [
        digest(token),
        fan.id,
      ])
      res.json({ token, user: fan })
    },
  )
  app.post("/api/auth/logout", signed, async (req, res) => {
    await db.query("DELETE FROM sessions WHERE digest=$1", [
      digest(req.headers.authorization!.slice(7)),
    ])
    res.sendStatus(204)
  })
  app.get("/api/matches", async (_req, res) => {
    const m = await current()
    res.json({ matches: [view(m.state, m.seq)] })
  })
  const path = "/api/matches/:id"
  app.use(path, (req, res, next) => {
    if (req.params.id !== "demo")
      return res.status(404).json({ error: "Match not found" })
    next()
  })
  app.get(path + "/balls", async (req, res) => {
    const since = cursor(req.query.since ?? "0")
    if (since < 0) return res.status(400).json({ error: "Invalid sequence" })
    const { seq } = await current()
    res.type("json").write('{"balls":[')
    let after = since
    while (after < seq && !res.destroyed) {
      const rows = await history(after, seq, 200)
      if (!rows.length) break
      const writable = res.write(
        (after === since ? "" : ",") +
          rows.map((b) => JSON.stringify(b)).join(","),
      )
      if (!writable) {
        const controller = new AbortController()
        const closed = () => controller.abort()
        res.once("close", closed)
        await once(res, "drain", { signal: controller.signal }).catch(() => {})
        res.off("close", closed)
      }
      after = rows.at(-1)!.seq
    }
    res.end("]}")
  })
  app.get(path + "/snapshot", async (req, res) => {
    const [fan, m] = await Promise.all([user(req), current()])
    const [balls, standings, messages, picks, summaries, previous] =
      await Promise.all([
        history(Math.max(0, m.seq - 60), m.seq),
        board(m.state.game),
        db.query(
          "SELECT c.id,f.name,c.fan,c.body AS text,c.sent FROM chat c JOIN fans f ON f.id=c.fan WHERE match_id='demo' ORDER BY c.id DESC LIMIT 50",
        ),
        db.query(
          "SELECT game,innings,over_no AS over,bucket,points,void FROM predictions WHERE fan=$1 AND match_id='demo' AND game >= $2 ORDER BY game,innings,over_no",
          [fan?.id, m.state.game - 1],
        ),
        db.query(
          "SELECT game,innings,lines FROM highlights WHERE lines IS NOT NULL AND seq<=$1 ORDER BY seq DESC LIMIT 2",
          [m.seq],
        ),
        db.query(
          "SELECT payload->'match' AS state FROM balls WHERE match_id='demo' AND game=$1 AND innings=1 AND seq<=$2 ORDER BY seq DESC LIMIT 1",
          [m.state.game, m.seq],
        ),
      ])
    res.json({
      match: view(m.state, m.seq),
      balls,
      standings,
      messages: messages.rows.reverse(),
      picks: picks.rows,
      summaries: summaries.rows,
      first: previous.rows[0]?.state,
      user: fan,
      provider,
      publicKey,
    })
  })
  app.post(path + "/predictions", signed, async (req, res) => {
    const { innings, over, bucket, game } = req.body ?? {}
    if (
      ![1, 2].includes(innings) ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > 20 ||
      !buckets.includes(bucket)
    )
      return res.status(400).json({ error: "Invalid innings, over or bucket." })
    const pick = await atomic(async (c) => {
      const m = await current(c, true)
      const open = openPick(m.state)
      if (
        !open ||
        open.innings !== innings ||
        open.over !== over ||
        (game !== undefined && game !== open.game)
      )
        return
      return (
        await c.query(
          "INSERT INTO predictions(match_id,game,innings,over_no,fan,bucket) VALUES('demo',$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING game,innings,over_no AS over,bucket,points",
          [open.game, innings, over, res.locals.user.id, bucket],
        )
      ).rows[0]
    })
    if (!pick)
      return res
        .status(409)
        .json({ error: "That over is locked or you already picked." })
    res.json(pick)
  })
  app.get(path + "/leaderboard", async (_req, res) =>
    res.json({ leaderboard: await board((await current()).state.game) }),
  )
  app.post(path + "/simulate", signed, async (_req, res) => {
    if (res.locals.user.role !== "admin")
      return res.status(403).json({ error: "Admin access required." })
    res.json(await simulate())
  })
  app.post(path + "/chat", signed, async (req, res) => {
    const text = clean(req.body?.text)
    const { id, name } = res.locals.user
    if (!text || text.length > 300)
      return res.status(400).json({ error: "Use 1–300 characters." })
    if (!(await reserveChat(id)))
      return res
        .status(429)
        .json({ error: "Five messages per 10 seconds. Try again shortly." })
    const allowed = await moderate(text).catch(() => null)
    if (allowed === null)
      return res
        .status(503)
        .json({ error: "Moderation temporarily unavailable. Try again." })
    if (!allowed)
      return res.status(422).json({ error: "Please keep the chat respectful." })
    const message = {
      ...(
        await db.query(
          "INSERT INTO chat(match_id,fan,body) VALUES('demo',$1,$2) RETURNING id,fan,body AS text,sent",
          [id, text],
        )
      ).rows[0],
      name,
    }
    publish({ type: "chat", message })
    res.json(message)
  })
  app.post(path + "/ask", limit(60), async (req, res) => {
    const q = clean(req.body?.question)
    if (!q || q.length > 250)
      return res.status(400).json({ error: "Use 1–250 characters." })
    const m = await current()
    const previous =
      m.state.innings === 2
        ? (
            await db.query(
              "SELECT payload FROM balls WHERE match_id='demo' AND game=$1 AND innings=1 ORDER BY seq DESC LIMIT 1",
              [m.state.game],
            )
          ).rows[0]?.payload.match
        : undefined
    const [last] = await history(m.seq - 1, m.seq)
    res.json({ answer: await answer(q, m.state, previous, last), seq: m.seq })
  })
  app.post(path + "/push", limit(10), async (req, res) => {
    const { endpoint, keys, remove } = req.body ?? {}
    if (
      typeof endpoint !== "string" ||
      endpoint.length > 2048 ||
      /[\s#\\]/.test(endpoint) ||
      !/^https:\/\/(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//i.test(
        endpoint,
      )
    )
      return res.status(400).json({ error: "Unsupported push service." })
    if (remove)
      await db.query("DELETE FROM subscriptions WHERE endpoint=$1", [endpoint])
    else {
      if (
        typeof keys?.auth !== "string" ||
        !/^[A-Za-z0-9_-]{22}$/.test(keys.auth) ||
        typeof keys?.p256dh !== "string" ||
        !/^B[A-Za-z0-9_-]{86}$/.test(keys.p256dh)
      )
        return res
          .status(400)
          .json({ error: "Invalid push subscription keys." })
      await db.query(
        "INSERT INTO subscriptions VALUES($1,$2) ON CONFLICT(endpoint) DO UPDATE SET data=excluded.data",
        [
          endpoint,
          { endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } },
        ],
      )
    }
    res.sendStatus(204)
  })
}
