import express from "express"
import helmet from "helmet"

export const app = express()
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "connect-src": ["'self'", "ws:", "wss:"],
        "upgrade-insecure-requests": null,
      },
    },
  }),
)
app.use(express.json({ limit: "8kb" }))
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store")
  next()
})

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" })
})
