"use strict";
/* Wave 11 security pass: response headers, CORS and the served web app's CSP (src/security.js, src/webapp.js).
   Test ids SEC-Hxx. Threat model: docs/SECURITY-MODEL.md. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const { injectNonce, webAppCsp } = require("../src/security");

function webDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sec-web-"));
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><title>Trellis</title><script>window.TRELLIS_PLATFORM="pwa";</script>
<script src="vendor/marked.min.js"></script><script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.5.1/purify.min.js"></script>
<script>if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");</script>`);
  fs.writeFileSync(path.join(dir, "sw.js"), "self.addEventListener('fetch', () => {});");
  fs.mkdirSync(path.join(dir, "js")); fs.writeFileSync(path.join(dir, "js", "app.js"), "console.log(1)");
  return dir;
}

test("SEC-H01 every API answer: nosniff, no-referrer, DENY framing, locked-down CSP; no HSTS over plain http", async () => {
  const h = await startApp();
  try {
    for (const [m, p, token] of [["GET", "/health"], ["GET", "/v1/data", TOKEN_A], ["GET", "/v1/data", null], ["GET", "/nope"], ["PROPFIND", "/dav/"]]) {
      const r = await h.api(m, p, { token });
      assert.equal(r.headers.get("x-content-type-options"), "nosniff", `${m} ${p}`);
      assert.equal(r.headers.get("referrer-policy"), "no-referrer", `${m} ${p}`);
      assert.equal(r.headers.get("x-frame-options"), "DENY", `${m} ${p}`);
      assert.match(r.headers.get("content-security-policy") || "", /default-src 'none'.*frame-ancestors 'none'/, `${m} ${p}`);
      assert.equal(r.headers.get("strict-transport-security"), null, "no HSTS on plain http");
    }
  } finally { await h.close(); }
});

test("SEC-H02 HSTS behind a trusted TLS proxy (X-Forwarded-Proto: https) or when forced; never from an untrusted header", async () => {
  const h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1" });
  try {
    assert.match((await h.api("GET", "/health", { headers: { "X-Forwarded-Proto": "https" } })).headers.get("strict-transport-security"), /^max-age=63072000$/);
    assert.equal((await h.api("GET", "/health", { headers: { "X-Forwarded-Proto": "http" } })).headers.get("strict-transport-security"), null);
  } finally { await h.close(); }
  const u = await startApp();
  try { assert.equal((await u.api("GET", "/health", { headers: { "X-Forwarded-Proto": "https" } })).headers.get("strict-transport-security"), null, "proxy headers are ignored unless trusted"); }
  finally { await u.close(); }
  const f = await startApp({ TRELLIS_SYNC_HSTS: "1" });
  try { assert.match((await f.api("GET", "/health")).headers.get("strict-transport-security"), /max-age/); } finally { await f.close(); }
});

test("SEC-H03 web app: CSP with a fresh nonce on every inline script, pinned CDN files allowed, no unsafe-eval, framing same-origin only; sw.js and assets carry no CSP", async () => {
  const dir = webDir();
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir });
  try {
    const r1 = await fetch(h.base + "/"), r2 = await fetch(h.base + "/");
    const csp1 = r1.headers.get("content-security-policy"), csp2 = r2.headers.get("content-security-policy");
    const html1 = await r1.text(), html2 = await r2.text();
    const n1 = /'nonce-([^']+)'/.exec(csp1)[1], n2 = /'nonce-([^']+)'/.exec(csp2)[1];
    assert.notEqual(n1, n2, "a new nonce per answer");
    const tags = html1.match(/<script[^>]*>/gi);
    assert.equal(tags.length, 4); assert.ok(tags.every(t => t.includes(`nonce="${n1}"`)), "every script tag carries the nonce");
    assert.ok(!html2.includes(n1));
    assert.equal(Number(r1.headers.get("content-length")), Buffer.byteLength(html1));
    for (const d of ["default-src 'self'", "object-src 'self' blob: https:", "base-uri 'none'", "frame-ancestors 'self'", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "worker-src 'self' blob:", "connect-src *"]) assert.ok(csp1.includes(d), d);
    assert.ok(!/object-src[^;]*data:/.test(csp1), "object-src has no data:");
    assert.ok(!/unsafe-eval/.test(csp1) && !/script-src[^;]*unsafe-inline/.test(csp1), "no unsafe-eval / inline scripts without the nonce");
    assert.equal(r1.headers.get("x-frame-options"), "SAMEORIGIN");
    // a revalidation (304) keeps the cached page's own policy: no new CSP header
    const r304 = await fetch(h.base + "/", { headers: { "If-None-Match": r1.headers.get("etag") } });
    assert.equal(r304.status, 304); assert.equal(r304.headers.get("content-security-policy"), null);
    const sw = await fetch(h.base + "/sw.js");
    assert.equal(sw.status, 200); assert.equal(sw.headers.get("content-security-policy"), null, "a CSP on the worker script would limit the service worker");
    assert.equal(sw.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await fetch(h.base + "/js/app.js")).headers.get("content-security-policy"), null);
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("SEC-H05 web app: Integrity-Policy-Report-Only on pages only; a running server matches the build's file manifest (scripts/web-manifest.js)", async () => {
  const WM = require("../../scripts/web-manifest.js");
  const dir = webDir();
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir });
  try {
    assert.equal((await fetch(h.base + "/")).headers.get("integrity-policy-report-only"), "blocked-destinations=(script)");
    assert.equal((await fetch(h.base + "/js/app.js")).headers.get("integrity-policy-report-only"), null, "not on scripts");
    assert.equal((await h.api("GET", "/health")).headers.get("integrity-policy-report-only"), null, "not on API answers");
    const m = WM.build(dir);
    const r = await WM.verify(m, h.base + "/");
    assert.equal(r.ok, true, JSON.stringify(r.bad)); assert.equal(r.checked, 3);
    fs.writeFileSync(path.join(dir, "js", "app.js"), "console.log(2)");
    const r2 = await WM.verify(m, h.base);
    assert.equal(r2.ok, false); assert.deepEqual(r2.bad.map(b => b.path), ["js/app.js"]);
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("SEC-H04 injectNonce / webAppCsp units", () => {
  assert.equal(injectNonce('<script>a</script><script src="x.js"></script><SCRIPT type="module">b</SCRIPT><scripts>', "N1"), '<script nonce="N1">a</script><script nonce="N1" src="x.js"></script><script nonce="N1" type="module">b</SCRIPT><scripts>');
  assert.equal(injectNonce('<script nonce="old">a</script>', "N2"), '<script nonce="old">a</script>', "an existing nonce is left alone");
  assert.match(webAppCsp("abc"), /script-src 'self' 'nonce-abc' /);
});

test("SEC-CSP web app CSP: CDN sources are exact pinned files, never a whole host or a user-content domain", () => {
  const dirs = Object.fromEntries(webAppCsp("n").split(";").map(d => d.trim().split(/\s+/)).map(a => [a[0], a.slice(1)]));
  const cdn = dirs["script-src"].filter(s => /^https:/.test(s));
  assert.ok(cdn.includes("https://cdn.jsdelivr.net/npm/mermaid@10.9.8/dist/mermaid.min.js") && cdn.includes("https://cdn.jsdelivr.net/npm/hash-wasm@4.12.0/dist/argon2.umd.min.js"));
  for (const s of cdn) assert.match(s, /^https:\/\/[^/*]+\/.+\.js$/, "one pinned file: " + s);
  for (const d of ["script-src", "style-src", "font-src"]) for (const s of dirs[d]) {
    assert.doesNotMatch(s, /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com)\/?$/, `${d}: whole host ${s}`);
    assert.doesNotMatch(s, /claudeusercontent|unpkg/, `${d}: ${s}`);
  }
});

test("SEC-H05 CORS: no wildcard with credentials; unknown origins get no CORS headers; a listed origin is echoed with Vary", async () => {
  const h = await startApp({ TRELLIS_SYNC_CORS_ORIGINS: "https://app.example" });
  try {
    const ok = await h.api("GET", "/v1/data", { headers: { Origin: "https://app.example" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "https://app.example"); assert.match(ok.headers.get("vary"), /Origin/);
    assert.equal(ok.headers.get("access-control-allow-credentials"), null, "bearer tokens, never cookies: no credentialed CORS");
    const bad = await h.api("GET", "/v1/data", { headers: { Origin: "https://evil.example" } });
    assert.equal(bad.headers.get("access-control-allow-origin"), null);
    const pre = await fetch(h.base + "/v1/data", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "PUT" } });
    assert.equal(pre.headers.get("access-control-allow-origin"), null);
  } finally { await h.close(); }
  const w = await startApp({ TRELLIS_SYNC_CORS_ORIGINS: "*" });
  try {
    const r = await w.api("GET", "/v1/data", { headers: { Origin: "https://any.example" } });
    assert.equal(r.headers.get("access-control-allow-origin"), "https://any.example", "\"*\" echoes the origin (needed for Authorization) …");
    assert.equal(r.headers.get("access-control-allow-credentials"), null, "… but never allows credentials, so no cookie or HTTP auth rides along");
  } finally { await w.close(); }
});
