import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { chromium } from "playwright-core"

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
})
try {
  const p = await browser.newPage({ bypassCSP: true })
  p.setDefaultTimeout(12000)
  const errors = []
  p.on("pageerror", (e) => errors.push(e.message))
  // Use controlled device APIs. No microphone, real permission prompt or push service.
  await p.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        if (window.denyVoice) throw new Error("blocked")
        this.onresult({ results: [[{ transcript: "What is the run rate?" }]] })
        this.onend()
      }
      abort() {}
    }
    let sub = null
    Notification.requestPermission = async () =>
      window.denyPush ? "denied" : "granted"
    PushManager.prototype.getSubscription = async () => sub
    PushManager.prototype.subscribe = async (options) => {
      if (!options.applicationServerKey || !options.userVisibleOnly)
        throw Error("Missing public key")
      const endpoint = "https://fcm.googleapis.com/fake-browser-subscription"
      sub = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { auth: "mock", p256dh: "mock" } }),
        unsubscribe: async () => {
          sub = null
          return true
        },
      }
      return sub
    }
  })
  const requests = []
  await p.route("**/api/matches/demo/push", (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ status: 204 })
  })
  await p.goto("http://127.0.0.1:3000")
  await p.waitForSelector(".live:not(.muted)")
  await p.addScriptTag({
    path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  })
  async function check(label) {
    const violations = await p.evaluate(async () =>
      (await window.axe.run()).violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary]),
      ]),
    )
    if (violations.length) errors.push([label, violations])
    console.log(label, violations.length, "violations")
  }
  const button = (name) => p.getByRole("button", { name, exact: true })
  await check("Desktop feed")
  await p.setViewportSize({ width: 390, height: 844 })
  for (const view of ["Commentary", "Scorecard", "Leaderboard"]) {
    await p.locator(".tabs").getByText(view).click()
    await check("Mobile " + view)
  }
  const ask = p.locator("button.ask")
  await ask.focus()
  await p.keyboard.press("Enter")
  await p.getByRole("dialog").waitFor()
  await check("Ask")
  await button("Use microphone").click()
  assert.equal(
    await p.getByLabel("Question", { exact: true }).inputValue(),
    "What is the run rate?",
  )
  await button("Ask").last().click()
  await p
    .locator(".answer")
    .filter({ hasText: /run rate|No legal balls/ })
    .waitFor()
  await p.evaluate(() => (window.denyVoice = true))
  await button("Use microphone").click()
  await p.getByText(/Microphone unavailable/).waitFor()
  await p.keyboard.press("Escape")
  await p.waitForFunction(() => document.activeElement?.matches("button.ask"))
  await button("Wicket alerts").click()
  await check("Alerts")
  await p.evaluate(() => (window.denyPush = true))
  await button("Enable wicket alerts").click()
  await p.getByText(/Allow notifications/).waitFor()
  assert.equal(requests.length, 0)
  await p.evaluate(() => (window.denyPush = false))
  await button("Enable wicket alerts").click()
  await button("Turn off alerts").click()
  await p.getByText(/Wicket alerts are off/).waitFor()
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[1], {
    endpoint: requests[0].endpoint,
    remove: true,
  })
  await p.keyboard.press("Escape")
  await button("Sign in").click()
  await check("Sign in")
  await button("New here? Create account").click()
  await check("Sign up")
  assert.deepEqual(errors, [])
  console.log(
    "Keyboard focus, simulated voice and simulated push controls passed",
  )
} finally {
  await browser.close()
}
