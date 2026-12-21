import { app } from "./app.js"

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a whole number from 1 to 65535")
}

const host = process.env.HOST ?? "127.0.0.1"
app.listen(port, host, () => {
  console.log(`Krikbuzz Live is ready at http://localhost:${port}/api/health`)
})
