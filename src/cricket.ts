export const buckets = ["0-5", "6-10", "11+"] as const
export function points(runs: number, pick: string) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  return [10, 3, 0][
    Math.abs(actual - buckets.indexOf(pick as (typeof buckets)[number]))
  ]
}

const teams = {
  IND: [
    "R. Mehta",
    "A. Verma",
    "K. Shah",
    "D. Iyer",
    "S. Singh",
    "V. Rao",
    "R. Joshi",
    "H. Malik",
    "A. Kumar",
    "N. Das",
    "S. Patel",
  ],
  AUS: [
    "J. Hall",
    "M. Turner",
    "C. Watts",
    "L. West",
    "A. Clarke",
    "B. Hart",
    "T. Ross",
    "O. Reed",
    "N. Mills",
    "L. Ford",
    "J. Cole",
  ],
}
export type Outcome = "wide" | "no-ball" | "wicket" | 0 | 1 | 2 | 3 | 4 | 6
export function start(game = 1, innings = 1, target = 0) {
  const team: keyof typeof teams = innings === 1 ? "IND" : "AUS"
  return {
    game,
    innings,
    team,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    striker: 0,
    partner: 1,
    overRuns: 0,
    started: false,
    freeHit: false,
    ended: false,
    result: "",
    overs: "0.0",
    runRate: 0,
    bowler: teams[innings === 1 ? "AUS" : "IND"][6],
    batters: teams[team].map((name) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    })),
  }
}
export type Score = ReturnType<typeof start>
export function nextInnings(s: Score) {
  if (!s.ended) return s
  return s.innings === 1 ? start(s.game, 2, s.runs + 1) : start(s.game + 1)
}
export function openPick(score: Score) {
  const s = nextInnings(score)
  const over = Math.floor(s.legalBalls / 6) + (s.started ? 2 : 1)
  return over > 20 ? null : { game: s.game, innings: s.innings, over }
}

export function draw(freeHit: boolean): Outcome {
  const n = Math.random()
  if (n < 0.028) return "wide"
  if (n < 0.042) return "no-ball"
  if (n < 0.095 && !freeHit) return "wicket"
  return n < 0.34
    ? 0
    : n < 0.69
      ? 1
      : n < 0.79
        ? 2
        : n < 0.8
          ? 3
          : n < 0.93
            ? 4
            : 6
}

export function deliver(
  before: Score,
  seq: number,
  forced?: Outcome,
  offNoBall = 0,
) {
  const s = structuredClone(nextInnings(before))
  const over = Math.floor(s.legalBalls / 6) + 1
  const outcome = forced ?? draw(s.freeHit)
  const wide = outcome === "wide",
    noBall = outcome === "no-ball"
  const legal = !wide && !noBall
  const wicket = outcome === "wicket" && !s.freeHit
  const batRuns = typeof outcome === "number" ? outcome : noBall ? offNoBall : 0
  const extras = legal ? 0 : 1
  const runs = batRuns + extras
  const player = s.batters[s.striker]
  const bowler = s.bowler
  const pos = (s.legalBalls % 6) + 1
  s.runs += runs
  s.overRuns += runs
  s.extras += extras
  s.started = true
  if (legal) s.legalBalls++
  if (!wide) player.balls++
  player.runs += batRuns
  if (batRuns === 4) player.fours++
  if (batRuns === 6) player.sixes++
  if (wicket) {
    player.out = true
    s.wickets++
    if (s.wickets < 10) s.striker = s.wickets + 1
  }
  if (batRuns % 2) [s.striker, s.partner] = [s.partner, s.striker]
  s.freeHit = noBall || (wide && s.freeHit)
  const complete = legal && s.legalBalls % 6 === 0
  const overRuns = s.overRuns
  if (complete) {
    s.started = false
    s.overRuns = 0
    ;[s.striker, s.partner] = [s.partner, s.striker]
    s.bowler = teams[s.innings === 1 ? "AUS" : "IND"][6 + (over % 5)]
  }
  s.overs = Math.floor(s.legalBalls / 6) + "." + (s.legalBalls % 6)
  s.runRate = s.legalBalls
    ? Number(((6 * s.runs) / s.legalBalls).toFixed(2))
    : 0
  s.ended =
    s.legalBalls === 120 ||
    s.wickets === 10 ||
    (s.target > 0 && s.runs >= s.target)
  if (s.ended)
    s.result = !s.target
      ? "Australia need " + (s.runs + 1) + " to win"
      : s.runs >= s.target
        ? "Australia win by " + (10 - s.wickets) + " wickets"
        : s.runs === s.target - 1
          ? "Match tied"
          : "India win by " + (s.target - 1 - s.runs) + " runs"
  const ball = {
    type: "ball" as const,
    matchId: "demo",
    game: s.game,
    innings: s.innings,
    seq,
    over,
    ball: pos,
    label: over - 1 + "." + pos,
    runs,
    batRuns,
    extras,
    legal,
    isLegal: legal,
    wicket,
    isWicket: wicket,
    extraType: wide ? "wide" : noBall ? "no-ball" : null,
    batter: player.name,
    bowler,
    team: s.team,
    overRuns,
    complete,
    score: {
      runs: s.runs,
      wickets: s.wickets,
      overs: s.overs,
      legalBalls: s.legalBalls,
      runRate: s.runRate,
    },
    timestamp: Date.now(),
    // Only the same-host Redis test can compare monotonic clocks across processes.
    ...(process.env.TEST_LOCAL_TIMING === "1"
      ? { createdNs: process.hrtime.bigint().toString() }
      : {}),
    outcome: wicket ? "W" : wide ? "Wd" : noBall ? "Nb" : String(runs),
  }
  return { state: s, ball }
}
export type Ball = ReturnType<typeof deliver>["ball"]
