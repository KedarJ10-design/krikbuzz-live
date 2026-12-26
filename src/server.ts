import { app } from "./app.js"
import express from "express"
import { createServer } from "node:http"
import { db, migrate } from "./store.js"
import { hub } from "./hub.js"
import { jobs, pushSetup } from "./jobs.js"
import { routes } from "./routes.js"

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a whole number from 1 to 65535")
}

const host = process.env.HOST ?? "127.0.0.1"
if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS))
await migrate()
const server = createServer(app)
const live = await hub(server)
const publicKey = await pushSetup()
const tasks = jobs(live.publish)
routes(app, live.publish, tasks.simulate, publicKey)
app.use(express.static("web/dist"))
const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    res.end()
    return
  }
  const bad = err.status === 400 || err.status === 413
  if (!bad) console.error("Request failed", err.code || err.name)
  res.status(bad ? err.status : 500).json({
    error: bad
      ? "Invalid request body."
      : "Could not complete request. Please retry.",
  })
}
app.use(errors)
server.listen(port, host, () => {
  console.log(`Krikbuzz Live is ready at http://${host}:${port}`)
})
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    const drained = tasks.close()
    live.close()
    server.close(() => void drained.then(() => db.end()))
  })
