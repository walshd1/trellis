"use strict";
/* Wave 11 security pass: path traversal (attachments, blobs, web-app files, pages), prototype pollution in merge and apply,
   tokens hashed at rest, TRELLIS_SYNC_TOKEN_HASHES, timing-safe comparison, and the audit trail of token creation and
   revocation. Test ids SEC-Ixx. Threat model: docs/SECURITY-MODEL.md. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { mergeSnapshots, mergeSnapshotsFallback } = require("../src/merge");
const { safeJsonParse, stripProtoKeys, safeEqual } = require("../src/security");
const { loadConfig } = require("../src/config");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");

test("SEC-I01 path traversal: attachments, blobs, web-app files and pages refuse escapes (raw and encoded)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sec-in-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>t</title>");
  const outside = path.join(path.dirname(dir), "trellis-secret-" + process.pid + ".txt"); fs.writeFileSync(outside, "SECRET");
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir });
  try {
    assert.equal((await h.api("PUT", "/v1/attachments/ok/file.txt", { raw: "hello", headers: { "Content-Type": "text/plain" } })).status, 201);
    const sock = async (method, rawPath, body) => { // fetch normalises "..": send the raw path over a socket
      const net = require("node:net");
      return new Promise((resolve, reject) => {
        const s = net.connect(new URL(h.base).port, "127.0.0.1", () => s.end(`${method} ${rawPath} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${TOKEN_A}\r\nContent-Length: ${body ? body.length : 0}\r\nConnection: close\r\n\r\n${body || ""}`));
        let out = ""; s.on("data", d => { out += d; }); s.on("end", () => resolve(out)); s.on("error", reject);
      });
    };
    const bad = ["/v1/attachments/../data.json", "/v1/attachments/%2e%2e/data.json", "/v1/attachments/ok/..%2f..%2fdata.json", "/v1/attachments/..%5c..%5cdata.json", "/v1/attachments/.hidden", "/v1/attachments/ok/%00x", "/v1/attachments/a/b/c/d/e/f/g/h/i"];
    for (const p of bad) {
      const r = await sock("GET", p); assert.match(r, /^HTTP\/1\.1 (400|404)/, p + " → " + r.split("\r\n")[0]);
      const w = await sock("PUT", p, "x"); assert.match(w, /^HTTP\/1\.1 (400|404)/, "PUT " + p);
    }
    const blob = await sock("PUT", "/v1/attachments/blobs/..%2f..%2f" + "a".repeat(58), "x"); assert.match(blob, /^HTTP\/1\.1 (400|404)/, "blob names are 64 hex characters");
    for (const p of ["/../" + path.basename(outside), "/%2e%2e/" + path.basename(outside), "/..%2f" + path.basename(outside), "/%2e%2e%2f%2e%2e%2fetc%2fpasswd", "/index.html%00.js"]) {
      const r = await sock("GET", p); assert.ok(!r.includes("SECRET") && !/^HTTP\/1\.1 200/.test(r), "web " + p);
    }
    await h.api("PUT", "/v1/data", { body: snap("A", {}, { pages: { p1: { id: "p1", title: "Page", body: "x", updatedAt: 1 } } }) });
    for (const id of ["__proto__", "constructor", "..%2fp1", "toString"]) assert.equal((await h.api("GET", "/v1/pages/" + id)).status, 404, "page " + id);
    assert.equal((await h.api("GET", "/v1/pages/p1")).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "x", props: { projectId: "__proto__" } } })).status, 400, "projectId must be a real project");
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(outside, { force: true }); }
});

test("SEC-I02 prototype pollution: JSON bodies, snapshot merge (app engine and fallback) and REST apply never touch Object.prototype", async () => {
  const evil = '{"format":"trellis-sync","version":1,"deviceId":"X","tasks":{"__proto__":{"id":"__proto__","title":"x"},"t1":{"id":"t1","title":"a","updatedAt":2,"__proto__":{"admin":true}}},"projects":{},"settings":{"__proto__":{"admin":true},"tagColors":{"__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}}},"log":{"__proto__":{"admin":1}},"metrics":{"__proto__":{"admin":1}}},"tombstones":{"__proto__":5}}';
  const parsed = safeJsonParse(evil);
  assert.ok(!Object.hasOwn(parsed.tasks, "__proto__") && !Object.hasOwn(parsed.settings, "__proto__") && !Object.hasOwn(parsed.settings.tagColors, "constructor"));
  // even objects that kept own __proto__ keys (plain JSON.parse) merge safely
  for (const merge of [mergeSnapshots, mergeSnapshotsFallback]) {
    const raw = JSON.parse(evil);
    const { snapshot } = merge(snap("A", { t0: task("t0", "base") }), raw, { now: Date.now() });
    assert.equal({}.admin, undefined); assert.equal(Object.prototype.admin, undefined);
    assert.equal(Object.getPrototypeOf(snapshot.settings), Object.prototype, merge.name);
    assert.equal(Object.getPrototypeOf(snapshot.tasks), Object.prototype, merge.name);
    if (snapshot.settings.tagColors) assert.equal(Object.getPrototypeOf(snapshot.settings.tagColors), Object.prototype);
    assert.equal(snapshot.settings.admin, undefined); assert.equal(snapshot.tasks.admin, undefined);
  }
  const x = JSON.parse('{"a":{"__proto__":{"p":1}},"b":[{"constructor":{"prototype":{"p":1}}}]}');
  stripProtoKeys(x); assert.ok(!Object.hasOwn(x.a, "__proto__") && !Object.hasOwn(x.b[0], "constructor"));
  const h = await startApp();
  try {
    // over HTTP the inbound gate refuses prototype keys outright (400 prototype_key) before any handler or merge runs;
    // the merge checks above stay as the second line for snapshots that reach the engine another way
    const refused = async (m, p, body) => { const r = await h.api(m, p, { body }); assert.equal(r.status, 400, p); assert.equal(r.json.reason, "prototype_key", p); assert.ok(!r.text.includes("admin"), "the value is not echoed"); };
    await refused("PUT", "/v1/data", evil);
    assert.equal((await h.api("GET", "/v1/data")).json.tasks.t1, undefined, "nothing was stored");
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("X", { t1: task("t1", "a") }) })).status, 200);
    await refused("PATCH", "/v1/tasks/t1", '{"title":"b","__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}}}');
    assert.equal((await h.api("GET", "/v1/tasks/t1")).json.title, "a", "the task is unchanged");
    await refused("POST", "/v1/capture", '{"text":"hi","__proto__":{"admin":true}}');
    assert.equal({}.admin, undefined); assert.equal(Object.prototype.admin, undefined);
  } finally { await h.close(); }
});

test("SEC-I03 tokens at rest: API, capture and secret-address tokens are stored only as sha256; server tokens may be configured as hashes", async () => {
  const h = await startApp();
  try {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "ci", scopes: ["read"] } });
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } });
    const mcp = await h.api("POST", "/v1/mcp-url");
    const disk = fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8");
    const mcpSecret = mcp.json.mcp.path.split("/").pop();
    for (const t of [api.json.token, cap.json.token, mcpSecret]) { assert.ok(!disk.includes(t), "no plain token on disk"); assert.ok(disk.includes(sha(t)), "its sha256 is"); }
    assert.ok(!disk.includes(TOKEN_A));
    for (const f of fs.readdirSync(h.dataDir, { recursive: true })) { const full = path.join(h.dataDir, f); if (fs.statSync(full).isFile()) assert.ok(!fs.readFileSync(full, "utf8").includes(api.json.token), f); }
  } finally { await h.close(); }
  const plain = "hashed-only-token-0123456789";
  const c = loadConfig({ TRELLIS_SYNC_TOKEN_HASHES: sha(plain).toUpperCase(), TRELLIS_SYNC_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "tsh-")) });
  assert.deepEqual(c.tokens, []); assert.deepEqual(c.tokenHashes, [sha(plain)]);
  assert.throws(() => loadConfig({ TRELLIS_SYNC_TOKEN_HASHES: "nothex" }), /sha256/);
  const g = await startApp({ TRELLIS_SYNC_TOKENS: "", TRELLIS_SYNC_TOKEN_HASHES: sha(plain) });
  try {
    assert.equal((await g.api("GET", "/v1/data", { token: plain })).status, 200, "a hashed token signs in");
    assert.equal((await g.api("GET", "/v1/data", { token: TOKEN_A })).status, 401);
    assert.equal((await g.api("PROPFIND", "/dav/", { token: null, headers: { Authorization: "Basic " + Buffer.from("u:" + plain).toString("base64"), Depth: "0" } })).status, 207, "CalDAV too");
    const t = await g.api("POST", "/v1/api-tokens", { token: plain, body: { label: "x", scopes: ["read"] } });
    assert.equal((await g.api("GET", "/v1/tasks", { token: t.json.token })).status, 200, "API tokens under a hashed server token work");
  } finally { await g.close(); }
});

test("SEC-I04 timing-safe comparison everywhere a presented secret meets a stored one", () => {
  assert.equal(safeEqual("abc", "abc"), true); assert.equal(safeEqual("abc", "abd"), false); assert.equal(safeEqual("abc", "abcd"), false);
  // static review: every place that compares a presented credential uses crypto.timingSafeEqual or a hash-map lookup
  const src = f => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
  // configured tokens: their sha256 looked up in the namespace set (package o-scale), like the store's secrets below;
  // timing can only tell about the hash, never the token itself
  assert.match(src("auth.js"), /const presented = sha256\(m\[1\]\);\s*\n\s*if \(nsSet\.has\(presented\)/, "bearer tokens: looked up by their sha256");
  assert.match(src("auth.js"), /const h = sha256\(tok\); if \(nsSet\.has\(h\)/, "CalDAV basic auth: looked up by their sha256");
  assert.match(src("broker.js"), /timingSafeEqual\(expected, got\)/, "broker signatures");
  assert.match(src("push-hooks.js"), /timingSafeEqual\(want, got\)/, "push action URLs");
  assert.match(src("store.js"), /all\[sha256\(plain\)\]/, "path secrets and API tokens: looked up by their sha256 (no comparison of the secret itself)");
  for (const f of fs.readdirSync(path.join(__dirname, "..", "src"), { recursive: true }).filter(x => x.endsWith(".js"))) { // src/cli/ too
    const s = src(f);
    assert.ok(!/(token|secret|psk|signature|sig)\s*===\s*(req\.|presented|got|given)/i.test(s), `${f}: no plain === on a presented credential`);
  }
});

test("SEC-I05 audit trail: token and secret-address creation and revocation are logged with ids, never the secret", async () => {
  const lines = [];
  const { createLogger } = require("../src/log");
  const h = await startApp({}, { logger: createLogger("info", l => lines.push(JSON.parse(l))) });
  try {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "deploy bot", scopes: ["read", "write"], expiresInDays: 30 }, headers: { "User-Agent": "sec-test" } });
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } });
    await h.api("POST", "/v1/calendar-feed");
    const hook = await h.api("POST", "/v1/hooks/incoming", { body: { label: "zap" } });
    await h.api("DELETE", "/v1/api-tokens/" + api.json.id);
    await h.api("DELETE", "/v1/capture-tokens/" + cap.json.id);
    await h.api("DELETE", "/v1/calendar-feed");
    const file = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    const ev = file.trim().split("\n").map(l => JSON.parse(l));
    const kinds = ev.map(e => `${e.event}:${e.kind}`);
    for (const k of ["secret.create:api", "secret.create:capture", "secret.create:calendar", "secret.create:hookin", "secret.revoke:api", "secret.revoke:capture", "secret.revoke:calendar"]) assert.ok(kinds.includes(k), k + " in " + kinds.join(","));
    const c = ev.find(e => e.event === "secret.create" && e.kind === "api");
    assert.equal(c.id, api.json.id); assert.equal(c.label, "deploy bot"); assert.deepEqual(c.scopes, ["read", "write"]); assert.ok(c.expiresAt);
    assert.equal(c.ip, "127.0.0.0/24", "a coarse address (l-auth)"); assert.equal(c.ua, "sec-test"); assert.equal(c.ns, sha(TOKEN_A).slice(0, 12));
    for (const secret of [api.json.token, cap.json.token, hook.json.url.split("/").pop(), TOKEN_A, sha(TOKEN_A)]) assert.ok(!file.includes(secret), "the audit log holds no secret");
    assert.ok(lines.some(l => l.msg === "audit" && l.event === "secret.revoke" && l.kind === "api"), "and the structured log has it");
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(h.dataDir, "_audit.log")).mode & 0o077, 0, "mode 0600");
  } finally { await h.close(); }
});

test("SEC-I06 audit log: rotated past TRELLIS_SYNC_AUDIT_MAX_BYTES, keeping TRELLIS_SYNC_AUDIT_KEEP older files", () => {
  const { createAudit } = require("../src/audit-log");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-audit-"));
  try {
    const cfg = loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_AUDIT_MAX_BYTES: "600", TRELLIS_SYNC_AUDIT_KEEP: "2" });
    assert.equal(cfg.auditMaxBytes, 600); assert.equal(cfg.auditKeep, 2);
    assert.equal(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A }).auditMaxBytes, 10 * 1024 * 1024, "10 MB by default"); assert.equal(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A }).auditKeep, 5);
    const audit = createAudit(cfg, null);
    for (let i = 0; i < 40; i++) audit("secret.create", { id: "id" + i, label: "x".repeat(40) });
    const names = fs.readdirSync(dir).filter(n => n !== "_audit.head").sort(); // _audit.head: the hash chain's newest entry (l-auth)
    assert.deepEqual(names, ["_audit.log", "_audit.log.1", "_audit.log.2"], "two older files kept, the rest dropped");
    for (const n of names) assert.ok(fs.statSync(path.join(dir, n)).size <= 600, n + " stays under the cap");
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "_audit.log")).mode & 0o077, 0, "a fresh file is mode 0600 too");
    const last = fs.readFileSync(path.join(dir, "_audit.log"), "utf8").trim().split("\n").map(l => JSON.parse(l));
    assert.equal(last[last.length - 1].id, "id39", "the newest line is in the live file");
    const older = fs.readFileSync(path.join(dir, "_audit.log.1"), "utf8").trim().split("\n").map(l => JSON.parse(l));
    assert.equal(Number(older[older.length - 1].id.slice(2)) + 1, Number(last[0].id.slice(2)), "no line lost at the boundary");
    const none = createAudit(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_AUDIT_MAX_BYTES: "600", TRELLIS_SYNC_AUDIT_KEEP: "0" }), null);
    for (let i = 0; i < 20; i++) none("secret.revoke", { id: "z" + i, label: "y".repeat(40) });
    assert.deepEqual(fs.readdirSync(dir).filter(n => n !== "_audit.head").sort(), ["_audit.log"], "keep 0: no older files at all (a lowered keep removes the extra ones)");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("SEC-I20 an attachment is served only under the name the disk has for it; a wrong-typed field is a 400", async () => {
  // A file system that folds case opens att/secret.txt for "ATT/SECRET.TXT", a name no record holds, so the restricted-
  // project checks (which compare names) passed it. A folder link stands in for the folded name here: the request path
  // and the path the disk resolves differ, and the answer is 404 for read, replace and delete.
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  try {
    assert.equal((await h.api("PUT", "/v1/attachments/att/secret.txt", { raw: "hidden", headers: { "Content-Type": "text/plain" } })).status, 201);
    const dirs = fs.readdirSync(h.dataDir).map(n => path.join(h.dataDir, n, "attachments")).filter(d => fs.existsSync(path.join(d, "att", "secret.txt")));
    assert.equal(dirs.length, 1);
    fs.symlinkSync(path.join(dirs[0], "att"), path.join(dirs[0], "ATT"));
    fs.symlinkSync(path.join(dirs[0], "att", "secret.txt"), path.join(dirs[0], "att", "SECRET.TXT"));
    assert.equal((await h.api("GET", "/v1/attachments/att/secret.txt")).status, 200);
    for (const p of ["/v1/attachments/ATT/secret.txt", "/v1/attachments/att/SECRET.TXT"]) {
      assert.equal((await h.api("GET", p)).status, 404, "read " + p);
      assert.equal((await h.api("PUT", p, { raw: "changed", headers: { "Content-Type": "text/plain" } })).status, 404, "replace " + p);
      assert.equal((await h.api("DELETE", p)).status, 404, "delete " + p);
    }
    assert.equal((await h.api("PUT", "/v1/attachments/ATT/new.txt", { raw: "x", headers: { "Content-Type": "text/plain" } })).status, 404, "a new file under the other name of a folder");
    assert.equal((await h.api("GET", "/v1/attachments/att/secret.txt")).text, "hidden", "the file is untouched");
    assert.equal((await h.api("PUT", "/v1/attachments/fresh/dir/a.txt", { raw: "x", headers: { "Content-Type": "text/plain" } })).status, 201, "new folders still work");
    // an object where a string belongs: the request is wrong (it used to be a 500 with an error line)
    const bad = await h.api("PUT", "/v1/data", { body: { version: { toString: 1 }, deviceId: "x" } });
    assert.equal(bad.status, 400, bad.text);
  } finally { await h.close(); }
});

test("SEC-I22 no server file trims trailing slashes with a backtracking pattern where the text comes from a request, a token or another server", () => {
  const fs = require("node:fs"), path = require("node:path"), dir = path.join(__dirname, "..", "src");
  // reads only the operator's own settings (environment, command line), once at start
  const OWN = new Set(["config.js", "billing-config.js", "edge-config.js", "int-gov-notify.js", "int-gov-api-config.js", "int-omniproject.js", "account-util.js", "mcp-stdio.js", "cli/http.js", "cluster/lock.js", "cluster/cli.js", "http-util.js"]);
  const bad = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".js") && !OWN.has(f.split(path.sep).join("/")) && fs.readFileSync(path.join(dir, f), "utf8").includes(".replace(/\\/+$/"));
  assert.deepEqual(bad, [], "use dropTrailingSlash (http-util.js)");
});
test("SEC-I21 a push subscription's request-derived base is trimmed in linear time (no backtracking regex)", { timeout: 4000 }, () => {
  const { dropTrailingSlash } = require("../src/push-hooks");
  // correctness: trailing slashes go, the rest is kept, a string with none is returned unchanged
  assert.equal(dropTrailingSlash("https://x.example/app///"), "https://x.example/app");
  assert.equal(dropTrailingSlash("https://x.example"), "https://x.example");
  assert.equal(dropTrailingSlash("/"), "");
  assert.equal(dropTrailingSlash(""), "");
  // a long run of slashes (request-derived, so attacker-shaped) is trimmed within this test's timeout, where the old
  // /\/+$/ regex backtracked quadratically: a non-trailing run (ends in "a") was the quadratic case and would time out.
  const many = "/".repeat(200000);
  assert.equal(dropTrailingSlash("https://x.example" + many), "https://x.example");
  assert.equal(dropTrailingSlash("https://x.example/" + many + "a"), "https://x.example/" + many + "a");
});
