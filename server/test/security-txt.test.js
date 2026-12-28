"use strict";
/* /.well-known/security.txt (src/security-txt.js; RFC 9116; state-of-the-art suggestion 26).

   ST-01  the server serves it: Contact (the repository's advisory form), Expires one year out, Policy (SECURITY.md),
          Canonical when the public URL is set; text/plain
   ST-02  TRELLIS_SYNC_SECURITY_CONTACT replaces Contact (https: or mailto:), "off" turns the route off, anything else
          stops the configuration
   Run: cd server && node --test test/security-txt.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");
const { securityTxt, checkContact } = require("../src/security-txt");
const { loadConfig } = require("../src/config");

test("ST-01 the server serves security.txt", async () => {
  const h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" });
  try {
    const r = await fetch(h.base + "/.well-known/security.txt");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /^text\/plain/);
    const t = await r.text();
    assert.match(t, /^Contact: https:\/\/github\.com\/walshd1\/trellis\/security\/advisories\/new$/m);
    assert.match(t, /^Policy: https:\/\/github\.com\/walshd1\/trellis\/blob\/main\/SECURITY\.md$/m);
    assert.match(t, /^Canonical: https:\/\/sync\.example\.com\/\.well-known\/security\.txt$/m);
    const exp = Date.parse(/^Expires: (\S+)$/m.exec(t)[1]);
    const days = (exp - Date.now()) / 864e5;
    assert.ok(days > 360 && days <= 367, "Expires is about one year out");
    assert.equal((await fetch(h.base + "/.well-known/security.txt", { method: "POST" })).status, 405);
  } finally { await h.close(); }
});

test("ST-02 an operator's contact, off, and a refused value", async () => {
  assert.match(securityTxt({ contact: "mailto:security@example.org" }), /^Contact: mailto:security@example\.org$/m);
  assert.equal(checkContact("https://example.org/security"), "https://example.org/security");
  for (const bad of ["http://example.org/", "javascript:alert(1)", "mailto:a b@example.org", "https://u:p@example.org/", "x\nContact: evil"]) assert.equal(checkContact(bad), null, bad);
  assert.throws(() => loadConfig({ TRELLIS_SYNC_TOKENS: "t".repeat(32), TRELLIS_SYNC_SECURITY_CONTACT: "http://plain.example" }), /TRELLIS_SYNC_SECURITY_CONTACT/);
  const h = await startApp({ TRELLIS_SYNC_SECURITY_CONTACT: "off" });
  try { assert.equal((await fetch(h.base + "/.well-known/security.txt")).status, 404); } finally { await h.close(); }
  const h2 = await startApp({ TRELLIS_SYNC_SECURITY_CONTACT: "mailto:ops@example.org" });
  try { assert.match(await (await fetch(h2.base + "/.well-known/security.txt")).text(), /^Contact: mailto:ops@example\.org$/m); } finally { await h2.close(); }
});
