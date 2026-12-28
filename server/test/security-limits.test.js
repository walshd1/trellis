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
    const r = await h.api("PUT", "/v1/data", { body: up("y", NOW - 4000) }); // 2 records × (30 stored + 30 incoming) + the 2 stored records gone over (SRV-DATA-01) = 122 > 100
    assert.equal(r.status, 413); assert.equal(r.json.maxMergeItems, 100); assert.equal(r.json.mergeItems, 122); assert.match(r.json.error, /merge work/);
    const one = up("y", NOW - 4000); delete one.tasks.b;
    assert.equal((await h.api("PUT", "/v1/data", { body: one })).status, 200, "one record (60) fits");
  } finally { await h.close(); }
  const h2 = await startApp({});
  try {
    assert.equal((await h2.api("PUT", "/v1/data", { body: up("x", NOW - 5000) })).status, 200);
    assert.equal((await h2.api("PUT", "/v1/data", { body: up("y", NOW - 4000) })).status, 200, "the default budget is far above real data");
  } finally { await h2.close(); }
});

/* pentest 2026-12: multipart and MIME bodies are read in one linear pass with a cap on their parts (413 past it), and a
   capture form's text fields are held to the JSON limit; only the recording may use the attachment limit. */
const HU = require("../src/http-util");
const EM = require("../src/email-in");
const multipart = n => Buffer.from(Array.from({ length: n }, (_, i) => `--b\r\nContent-Disposition: form-data; name="f${i}"\r\n\r\nv${i}\r\n`).join("") + "--b--\r\n");

test("SEC-L10 multipart part cap (TRELLIS_SYNC_MULTIPART_MAX_PARTS): 413 as soon as it is passed, linear scan, capture fields held to the JSON limit", async () => {
  // the parser: the cap counts while scanning; the closing delimiter is not a part
  assert.equal(HU.parseMultipart(multipart(1000), "multipart/form-data; boundary=b").length, 1000, "the default cap (1000) fits");
  assert.throws(() => HU.parseMultipart(multipart(1001), "multipart/form-data; boundary=b"), e => e.status === 413 && e.extra.code === "multipart_parts" && e.extra.limit === 1000);
  assert.equal(HU.parseMultipart(multipart(3), "multipart/form-data; boundary=b", { maxParts: 3 }).length, 3);
  assert.throws(() => HU.parseMultipart(multipart(4), "multipart/form-data; boundary=b", { maxParts: 3 }), e => e.status === 413);
  const ps = HU.parseMultipart(multipart(2), "multipart/form-data; boundary=b");
  assert.deepEqual(ps.map(p => [p.name, p.data.toString()]), [["f0", "v0"], ["f1", "v1"]]);
  assert.throws(() => HU.parseMultipart(Buffer.from(`--b\r\nX-Pad: ${"a".repeat(20000)}\r\n\r\nv\r\n--b--\r\n`), "multipart/form-data; boundary=b"), e => e.status === 400, "a part's header block is bounded");
  // the PoC shape: a million empty parts in 50 MB is refused at part 1001, without building the rest
  const unit = "--b\r\nContent-Disposition: form-data; name=\"x\"\r\n\r\n\r\n";
  const big = Buffer.from(unit.repeat(Math.floor(50 * 1024 * 1024 / unit.length)) + "--b--\r\n");
  const t0 = process.hrtime.bigint();
  assert.throws(() => HU.parseMultipart(big, "multipart/form-data; boundary=b"), e => e.status === 413);
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 100, "fails fast");

  const h = await startApp({ TRELLIS_SYNC_MULTIPART_MAX_PARTS: "20", TRELLIS_SYNC_MAX_JSON_BODY: "4096" });
  try {
    assert.equal(h.config.multipartMaxParts, 20);
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } })).json.token;
    const post = body => h.api("POST", "/v1/capture", { token: cap, headers: { "Content-Type": "multipart/form-data; boundary=b" }, raw: body });
    const ok = await post(Buffer.from(`--b\r\nContent-Disposition: form-data; name="text"\r\n\r\nbuy milk\r\n--b--\r\n`));
    assert.equal(ok.status, 201, ok.text);
    const many = await post(multipart(21));
    assert.equal(many.status, 413); assert.equal(many.json.code, "multipart_parts"); assert.equal(many.json.limit, 20);
    const fat = await post(Buffer.from(`--b\r\nContent-Disposition: form-data; name="text"\r\n\r\n${"x".repeat(5000)}\r\n--b--\r\n`));
    assert.equal(fat.status, 413, "text fields past TRELLIS_SYNC_MAX_JSON_BODY"); assert.equal(fat.json.limitBytes, 4096);
    const voice = await post(Buffer.concat([Buffer.from(`--b\r\nContent-Disposition: form-data; name="text"\r\n\r\nnote\r\n--b\r\nContent-Disposition: form-data; name="audio"; filename="v.m4a"\r\nContent-Type: audio/mp4\r\n\r\n`), Buffer.alloc(8000, 1), Buffer.from("\r\n--b--\r\n")]));
    assert.equal(voice.status, 201, "a recording larger than the JSON limit is still accepted: " + voice.text);
    // e-mail in: a multipart webhook and a raw MIME message are capped the same way
    const mail = (await h.api("POST", "/v1/email-in")).json.email.path;
    const r1 = await h.api("POST", mail, { token: null, headers: { "Content-Type": "multipart/form-data; boundary=b" }, raw: multipart(21) });
    assert.equal(r1.status, 413);
    const mime = n => "Subject: hi\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n" + Array.from({ length: n }, () => "--m\r\nContent-Type: application/octet-stream\r\n\r\nx\r\n").join("") + "--m\r\nContent-Type: text/plain\r\n\r\nthe body\r\n--m--\r\n";
    const r2 = await h.api("POST", mail, { token: null, headers: { "Content-Type": "message/rfc822" }, raw: mime(25) });
    assert.equal(r2.status, 413); assert.equal(r2.json.code, "multipart_parts");
    const r3 = await h.api("POST", mail, { token: null, headers: { "Content-Type": "message/rfc822" }, raw: mime(5) });
    assert.equal(r3.status, 201, r3.text);
  } finally { await h.close(); }
});

test("SEC-L11 MIME reader (e-mail in, IMAP capture): linear part scan with one budget for the whole message, nested parts included", () => {
  const msg = (n, nested) => "Subject: s\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n" + Array.from({ length: n }, () => "--m\r\nContent-Type: image/png\r\n\r\nx\r\n").join("") +
    (nested ? "--m\r\nContent-Type: multipart/alternative; boundary=n\r\n\r\n--n\r\nContent-Type: text/plain\r\n\r\ninner text\r\n--n--\r\n" : "--m\r\nContent-Type: text/plain\r\n\r\nouter text\r\n") + "--m--\r\n";
  assert.equal(EM.parseRaw(msg(3)).text.trim(), "outer text");
  assert.equal(EM.parseRaw(msg(3, true)).text.trim(), "inner text");
  assert.equal(EM.parseRaw(msg(3, true), { maxParts: 5 }).text.trim(), "inner text", "3 + the nested container + its text part = 5");
  assert.throws(() => EM.parseRaw(msg(3, true), { maxParts: 4, strict: true }), e => e.status === 413);
  // lenient (IMAP capture): past the budget the remaining parts are skipped, the headers still read: one odd message never stops the folder
  const lenient = EM.parseRaw(msg(2000));
  assert.equal(lenient.subject, "s"); assert.equal(lenient.text, "");
  // the first text part ends the scan: a million trailing parts are never visited
  const head = "Subject: s\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n--m\r\nContent-Type: text/plain\r\n\r\nfirst\r\n";
  const t0 = process.hrtime.bigint();
  assert.equal(EM.parseRaw(head + "--m\r\n\r\n".repeat(1000000) + "--m--\r\n", { strict: true }).text.trim(), "first");
  assert.throws(() => EM.parseRaw("Subject: s\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n" + "--m\r\nContent-Type: image/png\r\n\r\n".repeat(1000000) + "--m--\r\n", { strict: true }), e => e.status === 413);
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 1000, "linear");
  // readInbound passes the cap and is strict
  assert.throws(() => EM.readInbound("message/rfc822", Buffer.from(msg(30)), { maxParts: 10 }), e => e.status === 413);
});

test("SEC-L12 GET /v1/health: a wrong bearer token counts as a failed sign-in like on every other route", async () => {
  const REPLICA = "replica-token-0123456789abcdef-xyz";
  const h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "3", TRELLIS_SYNC_REPLICA_TOKEN: REPLICA });
  try {
    const good = await h.api("GET", "/v1/health");
    assert.ok(good.json.capabilities, "a valid token learns the capabilities");
    for (let i = 0; i < 3; i++) { const r = await h.api("GET", "/v1/health", { token: "wrong-replica-token-0123456789abcdef" }); assert.equal(r.status, 200); assert.equal(r.json.capabilities, undefined); assert.equal(r.json.ha, undefined); }
    // the address is now over the limit: authenticated routes answer 429, and even a valid token gets only the public health answer
    assert.equal((await h.api("GET", "/v1/data")).status, 429);
    const after = await h.api("GET", "/v1/health");
    assert.equal(after.status, 200); assert.equal(after.json.capabilities, undefined);
    assert.equal((await h.api("GET", "/v1/health", { token: REPLICA })).json.ha, undefined, "no more guesses at the replica token either");
  } finally { await h.close(); }
});

test("SEC-L13 links built without TRELLIS_SYNC_PUBLIC_URL never take a host the client made up (Host header poisoning)", async () => {
  const http = require("node:http");
  const withHost = (h, host, p, extra = {}) => new Promise((resolve, reject) => {
    const u = new URL(h.base + p);
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: Object.assign({ Host: host, Authorization: `Bearer ${TOKEN_A}` }, extra) }, res => {
      let b = ""; res.on("data", c => { b += c; }); res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(b || "null") }));
    });
    req.on("error", reject); req.end();
  });
  const feed = async (h, host, extra) => (await withHost(h, host, "/v1/calendar-feed", extra)).json.calendar.url;
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const h = await startApp({});
  try {
    const port = new URL(h.base).port, me = os.hostname().toLowerCase();
    assert.match(await feed(h, `127.0.0.1:${port}`), new RegExp(`^http://127\\.0\\.0\\.1:${port}/calendar/tcal_`), "loopback kept");
    assert.match(await feed(h, `localhost:${port}`), /^http:\/\/localhost:\d+\/calendar\//);
    if (HU.hostnameOf(me)) assert.match(await feed(h, `${me}:${port}`), new RegExp(`^http://${esc(me)}:${port}/`, "i"), "this machine's own name kept");
    assert.match(await feed(h, "evil.example"), new RegExp(`^http://localhost:${h.config.port}/calendar/`), "an unknown host falls back to localhost");
    assert.match(await feed(h, "6.6.6.6:80"), /^http:\/\/localhost:/, "an address that is not this machine's falls back");
    assert.match(await feed(h, "evil.example", { "X-Forwarded-Host": "evil.example", "X-Forwarded-Proto": "https" }), /^http:\/\/localhost:/, "forwarded headers need a trusted proxy");
  } finally { await h.close(); }
  const h2 = await startApp({ TRELLIS_SYNC_ALLOWED_HOSTS: "tasks.example.org, *.lan.example" });
  try {
    assert.match(await feed(h2, "tasks.example.org"), /^http:\/\/tasks\.example\.org\/calendar\//, "an allowed host");
    assert.match(await feed(h2, "nas.lan.example:8787"), /^http:\/\/nas\.lan\.example:8787\//, "a wildcard subdomain");
    assert.match(await feed(h2, "lan.example.evil.example"), /^http:\/\/localhost:/);
  } finally { await h2.close(); }
  const h3 = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1" });
  try {
    assert.match(await feed(h3, "internal:8787", { "X-Forwarded-Host": "sync.example.com", "X-Forwarded-Proto": "https" }), /^https:\/\/sync\.example\.com\/calendar\//, "a trusted proxy's forwarded host, as before");
    assert.match(await feed(h3, "sync.example.com"), /^http:\/\/sync\.example\.com\//, "the Host a trusted proxy passed on, as before");
    assert.match(await feed(h3, "sync.example.com", { "X-Forwarded-Host": "a b/c" }), /^http:\/\/sync\.example\.com\//, "a malformed forwarded host is ignored");
  } finally { await h3.close(); }
  const h4 = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.net/" });
  try { assert.match(await feed(h4, "evil.example"), /^https:\/\/sync\.example\.net\/calendar\//, "the public URL always wins"); } finally { await h4.close(); }
  // the check itself
  const chk = HU.createSelfHostCheck({ host: "0.0.0.0", allowedHosts: ["*.corp.example"] }, { osImpl: { hostname: () => "box.home", networkInterfaces: () => ({ eth0: [{ address: "192.168.1.20" }, { address: "fe80::1%eth0" }] }) } });
  for (const ok of ["localhost", "127.0.0.5", "[::1]", "box.home", "box.local", "192.168.1.20", "[fe80::1]", "a.corp.example"]) assert.equal(chk(ok), true, ok);
  for (const no of ["corp.example", "evil.example", "192.168.1.21", "box.home.evil", ""]) assert.equal(chk(no), false, no);
  const pinned = HU.createSelfHostCheck({ host: "10.0.0.5" }, { osImpl: { hostname: () => "box", networkInterfaces: () => ({ eth0: [{ address: "192.168.1.20" }] }) } });
  assert.equal(pinned("10.0.0.5"), true, "the listen host"); assert.equal(pinned("192.168.1.20"), false, "other interfaces only when listening on every address");
  assert.equal(HU.hostnameOf("Sync.Example.com:443"), "Sync.Example.com"); assert.equal(HU.hostnameOf("[::1]:8787"), "[::1]");
  for (const bad of ["a b", "evil.example/x", "u@evil.example", "evil.example:99999999", "evil.example?x"]) assert.equal(HU.hostnameOf(bad), null, bad);
});
