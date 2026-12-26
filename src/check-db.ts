import { Client } from "pg"

const database = new Client({
  host: "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 55432),
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  connectionTimeoutMillis: 5000,
})

try {
  await database.connect()
  const result = await database.query("SELECT current_database() AS name")
  console.log("Connected to PostgreSQL database:", result.rows[0].name)
} catch {
  console.error(
    "Check .env and follow the database startup steps in README.md.",
  )
  process.exitCode = 1
} finally {
  await database.end()
}
