import { db } from "./store.js"
const email = process.argv[2]?.trim().toLowerCase()
if (!email) throw Error("Usage: node --env-file=.env dist/admin.js email")
const result = await db.query("UPDATE fans SET role='admin' WHERE email=$1", [
  email,
])
await db.end()
if (!result.rowCount) throw Error("Sign up first")
console.log("Admin role assigned")
