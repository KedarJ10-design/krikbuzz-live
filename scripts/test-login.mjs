import { randomBytes } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import assert from "node:assert/strict"

const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:3000")
assert.ok(
  origin.protocol === "https:" ||
    (origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)),
)
const email = "fan-" + randomBytes(8).toString("hex") + "@example.test"
const password = randomBytes(18).toString("base64url")
for (const action of ["signup", "login"]) {
  const response = await fetch(origin.origin + "/api/auth/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name: "Test Fan" }),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  })
  assert.ok(response.ok, action + " failed " + response.status)
  const { user, token } = await response.json()
  assert.ok(token && user.role === "fan")
}
await mkdir(".local", { recursive: true })
const file = ".local/" + email.split("@")[0] + ".txt"
await writeFile(file, [origin.origin, email, password, ""].join("\n"), {
  mode: 0o600,
  flag: "wx",
})
console.log("Verified a new fan login. Open the private file", file)
