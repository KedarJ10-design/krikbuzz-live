import { test } from "node:test"
import assert from "node:assert/strict"
import { rootCertificates } from "node:tls"
import { X509Certificate } from "node:crypto"
import { remoteDatabase } from "../src/store.js"

test("hosted Postgres trusts the supplied CA even with single-line environment fields", () => {
  const pem = rootCertificates[0]
  const uri =
    "postgres://db.example.test/match?sslmode=require&application_name=live"
  for (const cert of [pem, pem.replace(/\n/g, ""), pem.replace(/\n/g, "\\n")]) {
    const config = remoteDatabase(uri, cert)
    assert.equal(
      config.connectionString,
      "postgres://db.example.test/match?application_name=live",
    )
    assert.equal(config.ssl?.rejectUnauthorized, true)
    assert.deepEqual(
      new X509Certificate(config.ssl!.ca).raw,
      new X509Certificate(pem).raw,
    )
  }
  assert.throws(() => remoteDatabase(uri, "not a certificate"))
  assert.deepEqual(remoteDatabase(uri), { connectionString: uri })
})
