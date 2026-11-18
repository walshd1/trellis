"use strict";
/* Wave 11 security pass: rate limits (per IP for the API, static web-app files exempt, per token), request body limits on
   every route, and input caps for MCP, CalDAV and plug-in downloads. Test ids SEC-Lxx. Threat model: docs/SECURITY-MODEL.md. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startApp, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");
const I = require("../src/ical");

function webDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sec-lim-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Trellis</title><script>1</script>");
  fs.mkdirSync(path.join(dir, "js"));
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(dir, "js", `m${i}.js`), `var m${i}=1;`);
  fs.writeFileSync(path.join(dir, "sw.js"), "");
  return dir;
}

test("SEC-L01 per-IP limit: the web app's static files are exempt (PWA installs behind one NAT), API routes keep the limit", async () => {
  const dir = webDir();
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: dir, TRELLIS_SYNC_RATE_MAX: "5", TRELLIS_SYNC_RATE_WINDOW_MS: "60000" });
  try {
    // three "devices" behind one address install the PWA: 3 × (index + sw + 12 modules) = 42 requests, far over 5
    for (let d = 0; d < 3; d++) {
      for (const p of ["/", "/sw.js", ...Array.from({ length: 12 }, (_, i) => `/js/m${i}.js`)]) assert.equal((await fetch(h.base + p)).status, 200, `device ${d} ${p}`);
    }
    // the API limit still applies to the same address
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await h.api("GET", "/v1/data")).status);
    assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
    assert.equal(codes[6], 429);
    const r = await h.api("GET", "/v1/data"); assert.equal(r.status, 429); assert.ok(Number(r.headers.get("retry-after")) > 0);
    assert.equal((await fetch(h.base + "/js/m1.js")).status, 200, "static files still load while the API is limited");
    assert.equal((await fetch(h.base + "/no-such-file")).status, 429, "unknown paths count toward the per-IP limit");
    assert.equal((await fetch(h.base + "/health")).status, 200, "health checks are never limited");
  } finally { await h.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("SEC-L02 per-token limit across addresses; other tokens unaffected; API tokens and capture tokens counted on their own", async () => {
  const h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "4", TRELLIS_SYNC_RATE_MAX: "0" });
  try {
    const st = [];
    for (let i = 0; i < 6; i++) st.push((await h.api("GET", "/v1/tasks", { headers: { "X-Forwarded-For": `203.0.113.${i + 1}` } })).status);
    assert.deepEqual(st, [200, 200, 200, 200, 429, 429], "one token from six addresses is limited");
    assert.match((await h.api("GET", "/v1/tasks")).json.error, /this token/);
    assert.equal((await h.api("GET", "/v1/tasks", { token: TOKEN_B })).status, 200, "another token is not affected");
    assert.equal((await h.api("PROPFIND", "/dav/", { token: null, headers: { Authorization: "Basic " + Buffer.from("me:" + TOKEN_A).toString("base64") } })).status, 429, "CalDAV counts toward the same token");
    const tk = await h.api("POST", "/v1/api-tokens", { token: TOKEN_B, body: { label: "bot", scopes: ["read"] } });
    assert.equal(tk.status, 201);
    for (let i = 0; i < 4; i++) assert.equal((await h.api("GET", "/v1/tasks", { token: tk.json.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/tasks", { token: tk.json.token })).status, 429);
    assert.equal((await h.api("GET", "/v1/projects", { token: TOKEN_B })).status, 200, "the API token's budget is its own");
  } finally { await h.close(); }
});

test("SEC-L03 request body limits on every route that reads a body (413 before the body is buffered)", async () => {
  const h = await startApp({ TRELLIS_SYNC_MAX_BODY: "4096", TRELLIS_SYNC_MAX_JSON_BODY: "2048", TRELLIS_SYNC_MAX_ATTACHMENT_BYTES: "8192", TRELLIS_SYNC_MAX_MCP_BODY: "4096" });
  try {
    const mcp = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const brk = (await h.api("POST", "/v1/broker-url")).json.broker.path;
    const mail = (await h.api("POST", "/v1/email-in")).json.email.path;
    const hookIn = new URL((await h.api("POST", "/v1/hooks/incoming", { body: { label: "zap" } })).json.url).pathname;
    const big = n => "x".repeat(n);
    const json = n => JSON.stringify({ title: big(n) });
    const cases = [
      ["PUT", "/v1/data", JSON.stringify(snap("A", { t: task("t", big(5000)) })), "application/json"],
      ["POST", "/v1/tasks", json(3000), "application/json"],
      ["PATCH", "/v1/tasks/none", json(3000), "application/json"],
      ["POST", "/v1/projects", JSON.stringify({ name: big(3000) }), "application/json"],
      ["POST", "/v1/areas", JSON.stringify({ name: big(3000) }), "application/json"],
      ["POST", "/v1/capture", big(3000), "text/plain"],
      ["POST", "/v1/api-tokens", json(3000), "application/json"],
      ["PATCH", "/v1/hooks", json(3000), "application/json"],
      ["PATCH", "/v1/integrations", json(3000), "application/json"],
      ["POST", "/v1/plugins/fetch", JSON.stringify({ url: "https://x.example/" + big(3000) }), "application/json"],
      ["POST", "/v1/presence", JSON.stringify({ deviceName: big(20000) }), "application/json"],
      ["PUT", "/v1/attachments/a.txt", big(9000), "text/plain"],
      ["PUT", "/v1/attachments/blobs/" + "a".repeat(64), big(9000), "application/octet-stream"],
      ["POST", mcp, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: big(5000) } }), "application/json"],
      ["POST", brk, big(5000), "application/json"],
      ["POST", mail, big(11 * 1024 * 1024), "application/json"],
      ["POST", hookIn, big(3000), "application/json"],
    ];
    for (const [m, p, body, ct] of cases) {
      const r = await h.api(m, p, { raw: body, headers: { "Content-Type": ct } });
      assert.equal(r.status, 413, `${m} ${p.replace(/[A-Za-z0-9_-]{20,}/g, "<secret>")} → ${r.status} ${r.text.slice(0, 80)}`);
    }
    const dav = await fetch(h.base + "/dav/calendars/inbox/x.ics", { method: "PUT", headers: { Authorization: "Basic " + Buffer.from("u:" + TOKEN_A).toString("base64"), "Content-Type": "text/calendar" }, body: big(3000) });
    assert.equal(dav.status, 413, "CalDAV PUT");
    const push = await fetch(h.base + "/push/action/abc.def", { method: "POST", body: big(5000) });
    assert.ok([404, 413].includes(push.status), "push actions read at most 4 kB (bad token → 404 first)");
  } finally { await h.close(); }
});

test("SEC-L04 MCP inputs: batch cap, capture text cap, query clamp; prototype keys in a snapshot string are dropped", async () => {
  const h = await startApp();
  try {
    const mcp = (await h.api("POST", "/v1/mcp-url")).json.mcp.path;
    const call = body => h.api("POST", mcp, { token: null, body });
    const batch = Array.from({ length: 51 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
    assert.equal((await call(batch)).status, 413);
    assert.equal((await call(batch.slice(0, 50))).status, 200);
    const tool = (name, args) => call({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    const long = await tool("trellis_capture", { text: "x".repeat(20001) });
    assert.equal(long.json.result.isError, true); assert.match(long.json.result.structuredContent.error, /longer than/);
    assert.equal((await tool("trellis_capture", { text: "" })).json.result.isError, true);
    assert.equal((await tool("trellis_capture", { text: "Buy milk" })).json.result.isError, false);
    const evil = '{"format":"trellis-sync","version":1,"tasks":{"t1":{"id":"t1","title":"ok","updatedAt":5,"__proto__":{"polluted":1}}},"settings":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}}';
    const put = await tool("trellis_put_data", { snapshot: evil });
    assert.equal(put.json.result.isError, false, JSON.stringify(put.json));
    const got = (await h.api("GET", "/v1/data")).json;
    assert.equal(got.tasks.t1.title, "ok"); assert.equal({}.polluted, undefined);
    assert.ok(!Object.hasOwn(got.tasks.t1, "__proto__") && !Object.hasOwn(got.settings, "__proto__") && !Object.hasOwn(got.settings, "constructor"));
  } finally { await h.close(); }
});

test("SEC-L05 CalDAV inputs: iCalendar nesting, component and line caps (413), XML stays regex-only (no entities expanded)", async () => {
  assert.throws(() => I.parse("BEGIN:A\n".repeat(I.MAX_DEPTH + 2)), e => e.status === 413);
  assert.throws(() => I.parse("BEGIN:VTODO\nEND:VTODO\n".repeat(I.MAX_COMPONENTS + 1)), e => e.status === 413);
  assert.throws(() => I.parse("X:1\n".repeat(I.MAX_LINES + 1)), e => e.status === 413);
  assert.equal(I.parse("BEGIN:VCALENDAR\nBEGIN:VTODO\nSUMMARY:x\nEND:VTODO\nEND:VCALENDAR").children[0].children[0].name, "VTODO");
  const h = await startApp();
  try {
    const auth = { Authorization: "Basic " + Buffer.from("u:" + TOKEN_A).toString("base64") };
    const deep = "BEGIN:VCALENDAR\r\n" + "BEGIN:VTODO\r\n".repeat(20) + "SUMMARY:x\r\n" + "END:VTODO\r\n".repeat(20) + "END:VCALENDAR\r\n";
    const r = await fetch(h.base + "/dav/calendars/inbox/deep.ics", { method: "PUT", headers: Object.assign({ "Content-Type": "text/calendar" }, auth), body: deep });
    assert.equal(r.status, 413);
    const bomb = `<?xml version="1.0"?><!DOCTYPE d [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><d:propfind xmlns:d="DAV:"><d:prop><d:displayname>&b;</d:displayname></d:prop></d:propfind>`;
    const pf = await fetch(h.base + "/dav/calendars/", { method: "PROPFIND", headers: Object.assign({ Depth: "0", "Content-Type": "application/xml" }, auth), body: bomb });
    assert.equal(pf.status, 207); assert.ok(!(await pf.text()).includes("aaaaaaaaaa"), "entities are never expanded");
  } finally { await h.close(); }
});

/* ---- red team SRV-01 / SRV-02 / item ceiling (wave 11) ---- */
const crypto = require("node:crypto");
const dirBytes = d => { let n = 0; if (!fs.existsSync(d)) return 0; for (const f of fs.readdirSync(d, { recursive: true })) { const p = path.join(d, String(f)); const st = fs.statSync(p); if (st.isFile()) n += st.size; } return n; };

test("SEC-L06 one storage budget per namespace over attachments, capture audio and blobs; concurrent uploads can't pass it (SRV-01)", async () => {
  const MB = 1024 * 1024;
  const h = await startApp({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: String(MB), TRELLIS_SYNC_MAX_ATTACHMENT_BYTES: String(4 * MB) });
  try {
    const ns = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
    const att = path.join(h.dataDir, ns, "attachments");
    // 8 concurrent 512 kB blob uploads against a 1 MB budget (the red team's blob_toctou.py stored 4 MB)
    const bodies = Array.from({ length: 8 }, () => crypto.randomBytes(512 * 1024));
    const codes = await Promise.all(bodies.map(b => h.api("PUT", "/v1/attachments/blobs/" + crypto.createHash("sha256").update(b).digest("hex"), { raw: b, headers: { "Content-Type": "application/octet-stream" } }).then(r => r.status)));
    assert.equal(codes.filter(c => c === 201).length, 2, codes.join(","));
    assert.ok(codes.filter(c => c === 507).length === 6, codes.join(","));
    assert.ok(dirBytes(att) <= MB, `stored ${dirBytes(att)} bytes`);
    // ordinary attachments and capture audio count toward the same budget
    assert.equal((await h.api("PUT", "/v1/attachments/x.bin", { raw: crypto.randomBytes(1000), headers: { "Content-Type": "application/octet-stream" } })).status, 507);
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } });
    const fd = new FormData(); fd.append("text", "voice"); fd.append("audio", new Blob([crypto.randomBytes(2000)], { type: "audio/mp4" }), "a.m4a");
    const r = await fetch(h.base + "/v1/capture", { method: "POST", headers: { Authorization: "Bearer " + cap.json.token }, body: fd });
    assert.equal(r.status, 507, "capture-only tokens can't fill the disk either");
    // deleting frees the budget again; concurrent attachment PUTs are held to it too
    const blob0 = fs.readdirSync(path.join(att, "blobs")).filter(f => !f.endsWith(".tmp"))[0];
    assert.equal((await h.api("DELETE", "/v1/attachments/blobs/" + blob0)).status, 200);
    const puts = await Promise.all(Array.from({ length: 6 }, (_, i) => h.api("PUT", `/v1/attachments/f${i}.bin`, { raw: crypto.randomBytes(200 * 1024), headers: { "Content-Type": "application/octet-stream" } }).then(x => x.status)));
    assert.equal(puts.filter(c => c === 201).length, 2, puts.join(",")); assert.ok(dirBytes(att) <= MB);
    const u = await h.app.quota.usage(ns); assert.equal(u.reserved, 0); assert.equal(u.used, dirBytes(att), "the running total matches the disk");
  } finally { await h.close(); }
});

test("SEC-L07 capture-only tokens add plain Inbox tasks: no quick-add, no new projects, tags or contexts (SRV-02)", async () => {
  const h = await startApp();
  try {
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } });
    const r = await h.api("POST", "/v1/capture", { token: cap.json.token, body: { text: "exfil note +NewProjFromCapture @home #urgent !1 tomorrow" } });
    assert.equal(r.status, 201);
    assert.equal(r.json.title, "exfil note +NewProjFromCapture @home #urgent !1 tomorrow"); assert.equal(r.json.status, "inbox");
    assert.equal(r.json.projectId, null); assert.deepEqual(r.json.tags, []); assert.deepEqual(r.json.contexts, []);
    assert.equal((await h.api("GET", "/v1/projects")).json.total, 0, "no project was created");
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "cap", scopes: ["capture"] } });
    const r2 = await h.api("POST", "/v1/capture", { token: api.json.token, body: { text: "x +AnotherProject" } });
    assert.equal(r2.json.projectId, null); assert.equal((await h.api("GET", "/v1/projects")).json.total, 0);
    const full = await h.api("POST", "/v1/capture", { body: { text: "mine +Real" } });
    assert.ok(full.json.projectId, "the server's own token keeps quick-add");
  } finally { await h.close(); }
});

test("SEC-L08 the record ceiling (TRELLIS_SYNC_MAX_ITEMS) holds for capture, e-mail in, incoming webhooks and REST creates", async () => {
  const h = await startApp({ TRELLIS_SYNC_MAX_ITEMS: "3" });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await h.api("POST", "/v1/capture", { body: { text: "t" + i } })).status, 201);
    assert.equal((await h.api("POST", "/v1/capture", { body: { text: "t4" } })).status, 507);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "t5" } })).status, 507);
    const mail = (await h.api("POST", "/v1/email-in")).json.email.path;
    assert.equal((await h.api("POST", mail, { token: null, body: { subject: "s", text: "b" } })).status, 507);
    const hook = new URL((await h.api("POST", "/v1/hooks/incoming", { body: { label: "z" } })).json.url).pathname;
    assert.equal((await h.api("POST", hook, { token: null, body: { title: "from zap" } })).status, 507);
    assert.equal((await h.api("GET", "/v1/tasks")).json.total, 3, "nothing past the ceiling was written");
    const t = (await h.api("GET", "/v1/tasks")).json.tasks[0];
    assert.equal((await h.api("PATCH", "/v1/tasks/" + t.id, { body: { title: "edit" } })).status, 200, "edits still work at the ceiling");
  } finally { await h.close(); }
});

test("SEC-L09 merge budget (red team R5-02): an upload needing more per-item merge work than TRELLIS_SYNC_MAX_MERGE_ITEMS is refused with 413", async () => {
  const CF = require("../vendor/crdt-fields.js");
  const NOW = Date.now(); const H = n => n.toString(36).padStart(9, "0") + "0000dev";
  const rec = (id, salt, at) => {
    const steps = Array.from({ length: 30 }, (_, i) => ({ id: "s" + i, text: salt + i })); const r = { id, title: "t", steps, updatedAt: at };
    r._clk = { "@": at, "steps$": CF.digest(steps) }; steps.forEach(s => { r._clk["steps." + s.id] = H(at); }); return r;
  };
  const up = (salt, at) => ({ format: "trellis-sync", version: 1, savedAt: at, tasks: { a: rec("a", salt, at), b: rec("b", salt, at) } });
  const h = await startApp({ TRELLIS_SYNC_MAX_MERGE_ITEMS: "100" });
  try {
    assert.equal((await h.api("PUT", "/v1/data", { body: up("x", NOW - 5000) })).status, 200, "a first upload merges nothing per item");
    const r = await h.api("PUT", "/v1/data", { body: up("y", NOW - 4000) }); // 2 records × (30 stored + 30 incoming) = 120 > 100
    assert.equal(r.status, 413); assert.equal(r.json.maxMergeItems, 100); assert.equal(r.json.mergeItems, 120); assert.match(r.json.error, /merge work/);
    const one = up("y", NOW - 4000); delete one.tasks.b;
    assert.equal((await h.api("PUT", "/v1/data", { body: one })).status, 200, "one record (60) fits");
  } finally { await h.close(); }
  const h2 = await startApp({});
  try {
    assert.equal((await h2.api("PUT", "/v1/data", { body: up("x", NOW - 5000) })).status, 200);
    assert.equal((await h2.api("PUT", "/v1/data", { body: up("y", NOW - 4000) })).status, 200, "the default budget is far above real data");
  } finally { await h2.close(); }
});
