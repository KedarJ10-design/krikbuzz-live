import test from "node:test"
import assert from "node:assert/strict"
import { abusive } from "../src/language.js"

test("rejects personal attacks and disguised insults before publishing", () => {
  for (const message of [
    "Go back to the sewer you came from",
    "Crawl back into your gutter!",
    "GO BACK where you came from",
    "You’re a complete disgrace",
    "You are an i.d.i.o.t.",
    "You are an i\u200bdiot",
    "I'll hurt you",
    "Nobody likes you, you useless clown",
    "Shut up, you worthless piece of trash",
  ])
    assert.equal(abusive(message), true, message)
})
test("keeps ordinary cricket comments eligible for model review", () => {
  for (const message of [
    "Go back to the replay",
    "That was a terrible over",
    "India will beat you today",
    "The ball dropped into the gutter",
    "Nice shot!",
    "Go India!",
  ])
    assert.equal(abusive(message), false, message)
})
