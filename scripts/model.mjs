import { createHash } from "node:crypto"
import { mkdir, rename, stat, unlink } from "node:fs/promises"
import { createReadStream, createWriteStream } from "node:fs"
import { pipeline } from "node:stream/promises"

const path = ".local/qwen.gguf"
const url =
  "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf"
const sha = "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
async function verify(file) {
  const digest = createHash("sha256")
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  if (digest.digest("hex") !== sha) throw Error("Unexpected model digest")
}
if (await stat(path).catch(() => null)) await verify(path)
else {
  await mkdir(".local", { recursive: true })
  const response = await fetch(url)
  if (!response.ok) throw Error("Download failed: " + response.status)
  const tmp = path + "." + process.pid + ".part"
  try {
    await pipeline(response.body, createWriteStream(tmp, { flags: "wx" }))
    await verify(tmp)
    await rename(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}
console.log("Verified Qwen2.5 0.5B Instruct Q4_K_M")
