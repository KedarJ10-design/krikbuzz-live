import assert from "node:assert/strict"
import { once } from "node:events"
import test from "node:test"
import { app } from "../src/app.js"

test("GET /api/health returns the exact JSON required by the assignment", async (t) => {
  const server = app.listen(0, "127.0.0.1")
  t.after(() => server.close())
  await once(server, "listening")

  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const start = Date.now()
  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`)
  const reported = Number(response.headers.get("x-server-time-ms"))
  assert.ok(reported >= start && reported <= Date.now())

  assert.equal(response.status, 200)
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/)
  assert.deepEqual(await response.json(), { status: "ok" })
})
