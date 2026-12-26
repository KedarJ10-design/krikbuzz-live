import * as push from "web-push"
import { db, board, advance, archiveFinished } from "./store.js"
import {
  comment,
  summary,
  provider,
  factualLine,
  type Event,
} from "./language.js"
import type { Ball } from "./cricket.js"

export async function pushSetup() {
  await db.query(
    "INSERT INTO push_config VALUES (1,$1) ON CONFLICT DO NOTHING",
    [push.generateVAPIDKeys()],
  )
  const {
    rows: [{ keys }],
  } = await db.query("SELECT keys FROM push_config WHERE id=1")
  push.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@example.org",
    keys.publicKey,
    keys.privateKey,
  )
  return keys.publicKey as string
}
async function notify(b: Ball) {
  const { rows } = await db.query("SELECT data FROM subscriptions")
  await Promise.allSettled(
    rows.map(async ({ data }) => {
      try {
        await push.sendNotification(
          data,
          JSON.stringify({
            seq: b.seq,
            text:
              factualLine(b) +
              " " +
              b.team +
              " " +
              b.score.runs +
              "/" +
              b.score.wickets,
          }),
          { TTL: 60, timeout: 5000 },
        )
      } catch (e: any) {
        if ([404, 410].includes(e.statusCode))
          await db.query("DELETE FROM subscriptions WHERE endpoint=$1", [
            data.endpoint,
          ])
      }
    }),
  )
}
export function jobs(publish: (event: Event) => void) {
  let ticking = false,
    working = false
  async function tick(manual = false) {
    if (!manual && ticking) return
    if (!manual) ticking = true
    try {
      const b = await advance(manual)
      if (!b) return
      publish({ ...b, commentary: factualLine(b), ai: false })
      if (b.wicket) void notify(b).catch(() => console.warn("Push failed"))
      if (b.complete || b.match.ended || (b.over === 1 && b.ball === 1)) {
        publish({
          type: "leaderboard",
          game: b.game,
          standings: await board(b.game),
        })
      }
      return b
    } finally {
      if (!manual) ticking = false
    }
  }
  async function worker() {
    if (working || provider === "Offline") return
    working = true
    try {
      const recap = (
        await db.query(`UPDATE highlights SET retry_at=now()+interval '30 seconds'
        WHERE seq=(SELECT seq FROM highlights WHERE lines IS NULL AND retry_at<=now() LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING seq,game,innings`)
      ).rows[0]
      if (recap) {
        const s = (
          await db.query(
            "SELECT payload FROM balls WHERE match_id='demo' AND seq=$1",
            [recap.seq],
          )
        ).rows[0].payload.match
        const lines = await summary(s)
        if (lines) {
          await db.query("UPDATE highlights SET lines=$1 WHERE seq=$2", [
            JSON.stringify(lines),
            recap.seq,
          ])
          publish({ type: "summary", ...recap, lines })
        }
      }
      const b = (
        await db.query(`UPDATE balls SET retry_at=now()+interval '30 seconds'
        WHERE match_id='demo' AND seq=(SELECT seq FROM balls WHERE match_id='demo' AND commentary IS NULL
        AND retry_at<=now() ORDER BY seq DESC LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING payload`)
      ).rows[0]?.payload
      if (!b) return
      const line = await comment(b)
      if (line) {
        await db.query(
          "UPDATE balls SET commentary=$1 WHERE match_id='demo' AND seq=$2",
          [line, b.seq],
        )
        publish({ type: "commentary", ballSeq: b.seq, commentary: line })
      }
    } catch {
      console.warn("AI job pending retry")
    } finally {
      working = false
    }
  }
  const timer = setInterval(
    () => void tick().catch(() => console.error("Delivery write failed")),
    100,
  )
  const work = setInterval(worker, 350)
  let archiving = false
  const archive =
    process.env.COMPACT_HISTORY === "1"
      ? setInterval(async () => {
          if (archiving) return
          archiving = true
          try {
            await archiveFinished()
          } catch {
            console.warn("History compression postponed")
          } finally {
            archiving = false
          }
        }, 60000)
      : undefined
  return {
    simulate: () => tick(true),
    async close() {
      clearInterval(timer)
      clearInterval(work)
      clearInterval(archive)
      while (working || ticking || archiving)
        await new Promise((r) => setTimeout(r, 25))
    },
  }
}
