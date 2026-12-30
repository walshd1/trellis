#!/usr/bin/env node
/* File manifest of a built web app, and a check of a running server against it (suggestion 17; docs/RELEASING.md,
 * docs/SECURITY-MODEL.md "Release file manifest").
 *
 *   node scripts/web-manifest.js write <dir> [--out <file>]     (default out: manifest.json in the current folder)
 *   node scripts/web-manifest.js verify <manifest.json> <url>   (url: the server's address, e.g. https://sync.example.org/)
 *
 * write: the SHA-256 (hex) of every regular file under <dir> (a build: dist/web-pwa, which the sync server and its
 * container serve), keys sorted, paths with "/", no time stamps: the same build gives the same bytes. Dot-files are left
 * out (the server never serves them), and so is the manifest itself when it is written inside <dir>.
 * Shape: {"format": "trellis-web-manifest", "version": 1, "algorithm": "sha256", "files": {"<path>": "<hex>"}}.
 * The release workflow (.github/workflows/release.yml, job checksums) writes it for the tag's PWA build as
 * trellis-web-<tag>-manifest.json, lists it in SHA256SUMS and attests it with the other release files.
 *
 * verify: fetches every file of the manifest from the server (GET, no cookies, no credentials, redirects refused) and
 * compares its SHA-256. HTML pages are compared after taking out the nonce="…" attribute the server adds to each <script>
 * tag on every answer (server/src/security.js injectNonce); nothing else is changed before hashing. Exit 0 when every
 * file matches, 1 when one differs or is missing, 2 on a usage error. A match means the server sends the released files;
 * it says nothing about a server that also changes the HTML it sends to some visitors only.
 * Module: {build(dir, opts), stableJSON(m), verify(manifest, base, opts), stripNonces(html), hashOf(buf)}.
 * Tests: scripts/web-manifest.test.js (WMF-xx). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const FORMAT = "trellis-web-manifest";
const hashOf = buf => crypto.createHash("sha256").update(buf).digest("hex");
/** Every regular file under dir (relative, "/"-separated, sorted), skipping dot-files and dot-folders and symbolic links. */
function walk(dir, rel = "", out = []) {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (e.name.startsWith(".")) continue;
    const r = rel ? rel + "/" + e.name : e.name;
    if (e.isDirectory()) walk(dir, r, out); else if (e.isFile()) out.push(r);
  }
  return out;
}
/** The manifest of dir. opts.skip: absolute paths to leave out (the manifest file itself). */
function build(dir, opts = {}) {
  const root = path.resolve(dir); const skip = new Set((opts.skip || []).map(p => path.resolve(p)));
  if (!fs.statSync(root).isDirectory()) throw new Error(dir + " is not a folder");
  /** @type {Record<string, string>} */ const files = {};
  for (const r of walk(root).sort()) { const f = path.join(root, r); if (!skip.has(f)) files[r] = hashOf(fs.readFileSync(f)); }
  if (!Object.keys(files).length) throw new Error(dir + " has no files");
  return { format: FORMAT, version: 1, algorithm: "sha256", files };
}
/** JSON with sorted file keys and a final newline (deterministic). */
function stableJSON(m) {
  const files = {}; Object.keys(m.files).sort().forEach(k => { files[k] = m.files[k]; });
  return JSON.stringify({ format: m.format, version: m.version, algorithm: m.algorithm, files }, null, 1) + "\n";
}
/** A manifest read back: the expected shape only (hex digests, safe relative paths), else it throws. */
function parse(text) {
  const m = JSON.parse(text);
  if (!m || m.format !== FORMAT || m.version !== 1 || m.algorithm !== "sha256" || !m.files || typeof m.files !== "object") throw new Error("not a Trellis web manifest");
  for (const [k, v] of Object.entries(m.files)) {
    if (!/^[A-Za-z0-9_@+-][A-Za-z0-9_.@+-]*(\/[A-Za-z0-9_@+-][A-Za-z0-9_.@+-]*)*$/.test(k) || k.split("/").includes("..")) throw new Error("bad path in manifest: " + JSON.stringify(k));
    if (!/^[0-9a-f]{64}$/.test(String(v))) throw new Error("bad digest for " + k);
  }
  return m;
}
/** The page as built: the server's per-answer nonce="…" on <script> tags taken out. */
const stripNonces = html => String(html).replace(/<script nonce="[A-Za-z0-9+/=]*"/g, "<script");
/** Compare a running server with the manifest. → {ok, checked, bad: [{path, status?, want?, got?}]}. opts.fetch: a fetch
 *  function (tests). Files are fetched a few at a time. */
async function verify(manifest, base, opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  let u; try { u = new URL(base); } catch (e) { throw new Error("not an address: " + base, { cause: e }); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error("use an http(s) address without user name or password");
  if (!u.pathname.endsWith("/")) u.pathname += "/";
  const paths = Object.keys(manifest.files).sort(); const bad = []; let i = 0;
  async function one(p) {
    const url = new URL(p.split("/").map(encodeURIComponent).join("/"), u).href;
    let r; try { r = await fetchFn(url, { redirect: "error", credentials: "omit", cache: "no-store" }); } catch (e) { bad.push({ path: p, error: String(e && e.message || e) }); return; }
    if (!r.ok) { bad.push({ path: p, status: r.status }); return; }
    let buf = Buffer.from(await r.arrayBuffer());
    if (/\.html?$/i.test(p)) buf = Buffer.from(stripNonces(buf.toString("utf8")), "utf8");
    const got = hashOf(buf); if (got !== manifest.files[p]) bad.push({ path: p, want: manifest.files[p], got });
  }
  const workers = Array.from({ length: Math.min(6, paths.length) }, async () => { while (i < paths.length) await one(paths[i++]); });
  await Promise.all(workers);
  bad.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { ok: !bad.length, checked: paths.length, bad };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const usage = () => { console.error("usage: node scripts/web-manifest.js write <dir> [--out <file>] | verify <manifest.json> <url>"); return 2; };
  if (cmd === "write") {
    const oi = rest.indexOf("--out"); const out = path.resolve(oi >= 0 ? rest[oi + 1] || "" : "manifest.json");
    const dir = rest.filter((a, k) => oi < 0 || (k !== oi && k !== oi + 1))[0]; if (!dir || (oi >= 0 && !rest[oi + 1])) return usage();
    const m = build(dir, { skip: [out] }); fs.writeFileSync(out, stableJSON(m));
    console.log(`${out}: ${Object.keys(m.files).length} files`); return 0;
  }
  if (cmd === "verify") {
    if (rest.length !== 2) return usage();
    const m = parse(fs.readFileSync(rest[0], "utf8")); const r = await verify(m, rest[1]);
    for (const b of r.bad) console.log(`DIFFERS ${b.path}${b.status ? " (HTTP " + b.status + ")" : b.error ? " (" + b.error + ")" : ""}`);
    console.log(r.ok ? `ok: all ${r.checked} files match the manifest` : `${r.bad.length} of ${r.checked} files differ from the manifest`);
    return r.ok ? 0 : 1;
  }
  return usage();
}

module.exports = { build, stableJSON, parse, verify, stripNonces, hashOf, FORMAT };
if (require.main === module) main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(String(e && e.message || e)); process.exit(1); });
