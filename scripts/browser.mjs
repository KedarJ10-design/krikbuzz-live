import { chromium } from "playwright-core"
import { randomBytes } from "node:crypto"
import assert from "node:assert/strict"
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
})
try {
  const p = await browser.newPage()
  p.setDefaultTimeout(12000)
  await p.goto("http://127.0.0.1:3000")
  await p.waitForSelector(".live:not(.muted)")
  const button = (label) => p.getByRole("button", { name: label, exact: true })
  await button("Sign in").click()
  await button("New here? Create account").click()
  await p.fill("[name=name]", "Match Test")
  await p.fill("[name=email]", "local-" + Date.now() + "@example.test")
  await p.fill("[name=password]", randomBytes(20).toString("hex"))
  await button("Create account").click()
  await button("Match Test").waitFor()
  await button("6–10").click({ timeout: 30000 })
  await button("Lock prediction").click()
  await button("Prediction locked").waitFor()
  console.log("auth + pick pass")
  await p.locator("button.ask").click()
  await button("Who is the top scorer?").click()
  await p.locator(".answer").filter({ hasText: "runs" }).waitFor()
  console.log("ask", await p.locator(".answer").innerText())
  await p.keyboard.press("Escape")
  await p.locator(".tabs").getByText("Scorecard").click()
  await p.locator(".tables").waitFor()
  console.log("scorecard", await p.locator(".tables h2").allTextContents())
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await p.context().setOffline(true)
  await p.waitForSelector(".live.muted")
  const saved = await p.locator(".score").first().innerText()
  await p.reload()
  await p.waitForSelector(".hero")
  await p.locator(".tabs").getByText("Scorecard").click()
  await p.locator(".tables section h2").first().waitFor()
  assert.equal(await p.locator(".score").first().innerText(), saved)
  await p.waitForTimeout(5500)
  assert.equal(await p.locator(".score").first().innerText(), saved)
  console.log("offline", await p.locator(".tables h2").allTextContents())
  await p.context().setOffline(false)
  await p.waitForSelector(".live:not(.muted)")
  console.log("reconnected")
  for (const width of [320, 360, 390, 768, 820, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 })
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(160)
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("overflow " + width)
  }
  console.log("responsive")
} finally {
  await browser.close()
}
