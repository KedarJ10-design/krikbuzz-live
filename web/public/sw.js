const version = "krikbuzz-1"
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
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))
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
        if (response.ok) await c.put(e.request, response.clone())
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
  const d = e.data.json()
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
  e.waitUntil(self.clients.openWindow("/"))
})
