#!/usr/bin/env node
/* Tests for scripts/web-manifest.js (the release file manifest and its verify command), ids WMF-xx.
 *   WMF-01 write: every file with its SHA-256, sorted, no dot-files, the manifest itself left out; the same folder gives
 *          the same bytes
 *   WMF-02 parse refuses another shape, a path with "..", and a digest that is not 64 hex characters
 *   WMF-03 verify: a server sending the built files matches (HTML after taking out the per-answer script nonces); a
 *          changed file, a missing file and a redirect are reported
 *   WMF-04 verify refuses an address with a user name or another scheme
 *   WMF-05 the release workflow writes, attests and attaches the manifest of the PWA build
 * The server's own answer (its nonce and Integrity-Policy-Report-Only): server/test/security-headers.test.js SEC-H05.
 * Run: node scripts/web-manifest.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const WM = require("./web-manifest.js");

let n = 0; const queue = [];
const t = (name, fn) => queue.push([name, fn]);
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-wmf-"));
  fs.mkdirSync(path.join(dir, "js")); fs.mkdirSync(path.join(dir, ".git"));
  fs.writeFileSync(path.join(dir, "index.html"), '<!doctype html><script>a</script><script src="js/b.js"></script>');
  fs.writeFileSync(path.join(dir, "js", "b.js"), "console.log(1)");
  fs.writeFileSync(path.join(dir, ".hidden"), "x"); fs.writeFileSync(path.join(dir, ".git", "HEAD"), "x");
  return dir;
}
/** A fetch that answers from a folder, adding a nonce to every <script> of an HTML page as the sync server does. */
const fakeFetch = (dir, over = {}) => async (url, opts) => {
  assert.equal(opts.redirect, "error"); assert.equal(opts.credentials, "omit");
  const p = decodeURIComponent(new URL(url).pathname.slice(1));
  if (over[p]) return over[p]();
  const f = path.join(dir, p); if (!fs.existsSync(f)) return { ok: false, status: 404 };
  let buf = fs.readFileSync(f); if (/\.html$/.test(p)) buf = Buffer.from(buf.toString("utf8").replace(/<script(?![^>]*\bnonce=)(?=[\s>])/gi, '<script nonce="Tm9uY2U+/=="'));
  return { ok: true, status: 200, arrayBuffer: async () => buf };
};

t("WMF-01 write: every file, sorted, deterministic", () => {
  const dir = fixture(); const out = path.join(dir, "manifest.json");
  try {
    const m = WM.build(dir, { skip: [out] });
    assert.deepEqual(Object.keys(m.files), ["index.html", "js/b.js"]);
    assert.equal(m.files["js/b.js"], sha("console.log(1)"));
    assert.equal(m.format, "trellis-web-manifest"); assert.equal(m.algorithm, "sha256");
    const a = WM.stableJSON(m); fs.writeFileSync(out, a);
    assert.equal(WM.stableJSON(WM.build(dir, { skip: [out] })), a, "the manifest inside the folder is left out; same bytes again");
    assert.deepEqual(WM.parse(a), m);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

t("WMF-02 parse refuses other shapes", () => {
  const ok = { format: "trellis-web-manifest", version: 1, algorithm: "sha256", files: { "a.js": sha("a") } };
  assert.doesNotThrow(() => WM.parse(JSON.stringify(ok)));
  for (const bad of [{ ...ok, format: "x" }, { ...ok, algorithm: "md5" }, { ...ok, files: { "../etc/passwd": sha("a") } }, { ...ok, files: { "/abs.js": sha("a") } }, { ...ok, files: { "a.js": "abc" } }])
    assert.throws(() => WM.parse(JSON.stringify(bad)), /manifest|path|digest/, JSON.stringify(bad));
});

t("WMF-03 verify: matches, then reports a changed, a missing and a redirected file", async () => {
  const dir = fixture();
  try {
    const m = WM.build(dir);
    const r = await WM.verify(m, "https://sync.example.org", { fetch: fakeFetch(dir) });
    assert.deepEqual(r, { ok: true, checked: 2, bad: [] });
    const changed = await WM.verify(m, "https://sync.example.org/", { fetch: fakeFetch(dir, { "js/b.js": async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from("evil()") }) }) });
    assert.equal(changed.ok, false); assert.equal(changed.bad[0].path, "js/b.js"); assert.equal(changed.bad[0].got, sha("evil()"));
    const html = await WM.verify(m, "https://sync.example.org/", { fetch: fakeFetch(dir, { "index.html": async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('<!doctype html><script nonce="x">a</script><script src="https://evil.example/b.js"></script>') }) }) });
    assert.deepEqual(html.bad.map(b => b.path), ["index.html"], "a changed page is reported even with its nonces taken out");
    const gone = await WM.verify(m, "https://sync.example.org/", { fetch: fakeFetch(dir, { "js/b.js": async () => ({ ok: false, status: 404 }) }) });
    assert.deepEqual(gone.bad, [{ path: "js/b.js", status: 404 }]);
    const moved = await WM.verify(m, "https://sync.example.org/", { fetch: fakeFetch(dir, { "js/b.js": async () => { throw new TypeError("redirect"); } }) });
    assert.equal(moved.ok, false); assert.equal(moved.bad[0].path, "js/b.js");
    assert.equal(WM.stripNonces('<script nonce="ab+/=">x</script><script>y</script>'), "<script>x</script><script>y</script>");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

t("WMF-04 verify refuses user names and other schemes", async () => {
  const m = { files: { "a.js": sha("a") } };
  await assert.rejects(WM.verify(m, "https://u:p@sync.example.org/", { fetch: async () => { throw new Error("no fetch"); } }), /user name/);
  await assert.rejects(WM.verify(m, "file:///etc/", { fetch: async () => { throw new Error("no fetch"); } }), /http/);
  await assert.rejects(WM.verify(m, "not a URL", { fetch: async () => { throw new Error("no fetch"); } }), e => /not an address/.test(e.message) && e.cause instanceof TypeError);
});

t("WMF-05 the release workflow writes, attests and attaches the manifest", () => {
  const wf = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "release.yml"), "utf8");
  const job = wf.slice(wf.indexOf("\n  checksums:"));
  const at = s => { const i = job.indexOf(s); assert.ok(i >= 0, "checksums job has: " + s); return i; };
  const write = at("node scripts/web-manifest.js write dist/web-pwa --out \"$RUNNER_TEMP/release/trellis-web-$TAG-manifest.json\"");
  assert.ok(at("node scripts/build-web.js pwa") < write, "the PWA is built first");
  assert.ok(at("gh release download") < write, "written after the download, so a rerun does not take an old copy");
  assert.ok(write < at("sha256sum -- *") && write < at("attest-build-provenance"), "listed in SHA256SUMS and attested");
  assert.match(job.slice(at("gh release upload")), /trellis-web-\$TAG-manifest\.json/, "attached to the release");
});

(async () => {
  for (const [name, fn] of queue) { try { await fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } }
  console.log(`web-manifest.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
