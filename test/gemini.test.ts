import test from "node:test"
import assert from "node:assert/strict"
import { deliver, start } from "../src/cricket.js"

test("Gemini wording and recap order never carry player names or scores into another game", async (t) => {
  const original = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = "test-only"
  t.after(() => {
    if (original === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = original
  })
  let calls = 0
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      ++calls
      const body = JSON.parse(String(init.body))
      const choice =
        body.generationConfig.responseSchema.properties.choice.enum[0]
      return Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ choice }) }] } },
        ],
      })
    },
  )
  const { comment, summary } = await import("../src/language.js")
  const { ball, state } = deliver(start(), 1, 4)
  assert.ok((await comment(ball))?.includes(ball.batter))
  const line = await comment({ ...ball, batter: "New batter" })
  assert.match(line!, /New batter scores 4 runs/)
  assert.ok(!line?.includes(ball.batter))
  assert.equal(calls, 1)
  await comment(deliver(start(), 1, "wide").ball)
  await comment(deliver(start(), 1, "no-ball").ball)
  assert.equal(calls, 3)
  const first = await summary({ ...state, result: "Australia need 5 to win" })
  const second = await summary({
    ...state,
    runs: 9,
    result: "Australia need 10 to win",
  })
  assert.ok(first?.includes("Australia need 5 to win"))
  assert.ok(second?.includes("Australia need 10 to win"))
  assert.match(second![0], /9\/0/)
  assert.equal(calls, 4)
})
