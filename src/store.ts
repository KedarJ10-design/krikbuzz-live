import { Pool, type PoolClient } from "pg"
import {
  start,
  deliver,
  openPick,
  points,
  buckets,
  type Score,
  type Outcome,
  type Ball,
} from "./cricket.js"
import { factualLine } from "./language.js"

export const db = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.POSTGRES_HOST || "127.0.0.1",
        port: Number(process.env.POSTGRES_PORT ?? 55432),
        database: process.env.POSTGRES_DB,
        user: process.env.POSTGRES_USER,
        password: process.env.POSTGRES_PASSWORD,
      },
)
db.on("error", (e) => console.error("Database connection", e.message))
export async function atomic<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await db.connect()
  try {
    await c.query("BEGIN")
    const result = await fn(c)
    await c.query("COMMIT")
    return result
  } catch (err) {
    await c.query("ROLLBACK")
    throw err
  } finally {
    c.release()
  }
}

export async function migrate() {
  await atomic(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(743286)")
    await c.query(`
      CREATE TABLE IF NOT EXISTS matches (
        id text PRIMARY KEY, seq integer NOT NULL DEFAULT 0, state jsonb NOT NULL,
        due timestamptz NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS balls (
        match_id text REFERENCES matches, seq integer, game integer NOT NULL, innings integer NOT NULL,
        payload jsonb NOT NULL, commentary text, retry_at timestamptz DEFAULT now(),
        PRIMARY KEY(match_id,seq));
      CREATE INDEX IF NOT EXISTS game_balls ON balls(match_id, game, innings, seq);
      CREATE INDEX IF NOT EXISTS pending_lines ON balls(retry_at) WHERE commentary IS NULL;
      CREATE TABLE IF NOT EXISTS fans (
        id serial PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL, password text NOT NULL,
        role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')));
      CREATE TABLE IF NOT EXISTS sessions (
        digest text PRIMARY KEY, fan integer REFERENCES fans, expires timestamptz DEFAULT now()+interval '7 days');
      CREATE TABLE IF NOT EXISTS predictions (
        match_id text REFERENCES matches, game int, innings int, over_no int, fan integer REFERENCES fans,
        bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')), points int, void boolean DEFAULT false,
        PRIMARY KEY(match_id,game,innings,over_no,fan));
      CREATE TABLE IF NOT EXISTS chat (
        id serial PRIMARY KEY, match_id text REFERENCES matches, fan integer REFERENCES fans,
        body text NOT NULL, sent timestamptz DEFAULT clock_timestamp());
      CREATE INDEX IF NOT EXISTS chat_room ON chat(match_id,id);
      CREATE TABLE IF NOT EXISTS attempts (fan integer REFERENCES fans, at timestamptz DEFAULT clock_timestamp());
      CREATE INDEX IF NOT EXISTS attempts_lookup ON attempts(fan,at);
      CREATE TABLE IF NOT EXISTS highlights (
        game int, innings int, seq int NOT NULL, lines jsonb, retry_at timestamptz DEFAULT now(),
        PRIMARY KEY(game,innings));
      CREATE TABLE IF NOT EXISTS subscriptions (endpoint text PRIMARY KEY, data jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS push_config (id int PRIMARY KEY, keys jsonb NOT NULL);
    `)
    await c.query(
      "INSERT INTO matches(id,state) VALUES ('demo',$1) ON CONFLICT DO NOTHING",
      [start()],
    )
  })
}

export async function current(c: PoolClient | Pool = db, lock = false) {
  const {
    rows: [m],
  } = await c.query(
    "SELECT seq,state,due<=clock_timestamp() AS ready FROM matches WHERE id='demo'" +
      (lock ? " FOR UPDATE" : ""),
  )
  return m as { seq: number; state: Score; ready: boolean }
}

export function view(state: Score, seq: number) {
  return {
    id: "demo",
    name: "India vs Australia",
    status: "live",
    seq,
    ...state,
    open: openPick(state),
  }
}

export async function advance(manual = false, forced?: Outcome) {
  return atomic(async (c) => {
    const m = await current(c, true)
    if (!manual && !m.ready) return null
    const seq = m.seq + 1
    const { state, ball } = deliver(m.state, seq, forced)
    const payload = { ...ball, match: view(state, seq) }
    await c.query(
      "INSERT INTO balls(match_id,seq,game,innings,payload) VALUES('demo',$1,$2,$3,$4)",
      [seq, state.game, state.innings, payload],
    )
    if (ball.complete) {
      const rewards = Object.fromEntries(
        buckets.map((bucket) => [bucket, points(ball.overRuns, bucket)]),
      )
      await c.query(
        `UPDATE predictions SET points=($1::jsonb->>bucket)::int
        WHERE match_id='demo' AND game=$2 AND innings=$3 AND over_no=$4 AND points IS NULL AND NOT void`,
        [rewards, state.game, state.innings, ball.over],
      )
    }
    if (state.ended) {
      await c.query(
        "UPDATE predictions SET void=true WHERE match_id='demo' AND game=$1 AND innings=$2 AND points IS NULL",
        [state.game, state.innings],
      )
      await c.query(
        "INSERT INTO highlights(game,innings,seq) VALUES($1,$2,$3)",
        [state.game, state.innings, seq],
      )
    }
    await c.query(
      "UPDATE matches SET seq=$1,state=$2,due=clock_timestamp()+interval '2.4 seconds' WHERE id='demo'",
      [seq, state],
    )
    return payload
  })
}

export async function history(
  since: number,
  until = 2147483647,
  limit = 2147483647,
) {
  const result = await db.query(
    "SELECT payload,commentary FROM balls WHERE match_id='demo' AND seq>$1 AND seq<=$2 ORDER BY seq LIMIT $3",
    [since, until, limit],
  )
  return result.rows.map(({ payload: b, commentary }) => ({
    ...b,
    commentary: commentary || factualLine(b),
    ai: !!commentary,
  })) as (Ball & {
    match: ReturnType<typeof view>
    commentary: string
    ai: boolean
  })[]
}
export async function board(game: number) {
  return (
    await db.query(
      `SELECT f.id,f.name,sum(p.points)::int AS points,count(*)::int AS picks,
    count(*) FILTER (WHERE p.points=10)::int AS hits,rank() OVER(ORDER BY sum(p.points) DESC)::int AS rank
    FROM predictions p JOIN fans f ON p.fan=f.id WHERE match_id='demo' AND game=$1 AND points IS NOT NULL
    GROUP BY f.id ORDER BY points DESC,f.id`,
      [game],
    )
  ).rows
}
export async function reserveChat(fan: number) {
  return atomic(async (c) => {
    await c.query("SELECT id FROM fans WHERE id=$1 FOR UPDATE", [fan])
    await c.query(
      "DELETE FROM attempts WHERE fan=$1 AND at<=clock_timestamp()-interval '10 seconds'",
      [fan],
    )
    if (
      (await c.query("SELECT 1 FROM attempts WHERE fan=$1", [fan])).rows
        .length >= 5
    )
      return false
    await c.query("INSERT INTO attempts(fan) VALUES($1)", [fan])
    return true
  })
}
