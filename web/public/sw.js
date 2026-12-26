const version = "krikbuzz-2"
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const html = await fetch("/", { cache: "reload" })
      const text = await html.clone().text()
      await cache.addAll([
        "/ball.svg",
        "/manifest.webmanifest",
        ...Array.from(
          text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
          (m) => m[1],
        ),
      ])
      await cache.put("/", html)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("krikbuzz-") && key !== version)
          await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url)
  if (
    e.request.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.startsWith("/api/")
  )
    return
  e.respondWith(
    (async () => {
      const c = await caches.open(version)
      try {
        const response = await fetch(e.request)
        if (
          response.ok &&
          !url.search &&
          (url.pathname === "/" || url.pathname.startsWith("/assets/"))
        )
          await c.put(e.request, response.clone()).catch(() => {})
        return response
      } catch {
        return (
          (await c.match(e.request)) ||
          (e.request.mode === "navigate" && (await c.match("/"))) ||
          Response.error()
        )
      }
    })(),
  )
})
self.addEventListener("push", (e) => {
  let d
  try {
    d = e.data?.json()
  } catch {
    return
  }
  if (!d?.text || !Number.isSafeInteger(d.seq)) return
  e.waitUntil(
    self.registration.showNotification("Wicket! · Krikbuzz Live", {
      body: d.text,
      tag: "wicket-" + d.seq,
      icon: "/ball.svg",
    }),
  )
})
self.addEventListener("notificationclick", (e) => {
  e.notification.close()
  e.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window" })
      const match = tabs.find((tab) => new URL(tab.url).pathname === "/")
      return match ? match.focus() : self.clients.openWindow("/")
    })(),
  )
})
