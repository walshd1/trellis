"use strict";
/* Security review of the deferred-items wave (package "e-sec"): attacks on restricted projects, the Google token exchange and
   Slack capture, each a regression test of a fix (docs/SECURITY-MODEL.md 5b‴, 7). Test ids ESEC-xx.
   ESEC-01 delta pull after a hidden record was purged: the log's earlier ops of it (its content) are not sent to a member
           who could not see it; the purge itself (no content) still is
   ESEC-02 live: an op, a cursor or presence naming a record the server does not hold yet (a new page someone types into
           before it is synced) does not reach members with a view; nor does it once the member is restricted while connected
   ESEC-03 live: a member may not send editing messages for a record hidden from it through its parent (a subtask of a hidden
           task in an open project): 403 like a record of a hidden project
   ESEC-04 a restricted member's snapshot upload: the stats and the answer say nothing of hidden records
   ESEC-05 Google token exchange: member, API and capture tokens are refused; a token_url / client_secret the caller sends is
           never used; the configured secret never comes back, also not in an error
   ESEC-06 Slack capture: the request URL's secret is not logged; a replayed slash command (same trigger_id) adds one task;
           the reply escapes Slack markup of the title; the signing secret is never returned */
const { test, describe, before, after } = require("node:test");
const LT = require("../vendor/live-text.js");
/** One valid live-text op: text typed at the start of a block (base) by an editing session (site). */
const typed = (site, text, base = "") => LT.create(site, base).insert(0, text);
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startSpaces, startApp, task } = require("./helpers");
const { redactPath } = require("../src/log");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const plainSnap = (c = {}) => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: c.tombstones || {} });
const clocked = (base, node, ms) => { const clk = { "@": ms }; Object.keys(base).forEach(k => { if (!["id", "updatedAt", "createdAt"].includes(k)) clk[k] = hlc(ms, node); }); return Object.assign({}, base, { updatedAt: ms, createdAt: ms - 10, _clk: clk }); };
const ctask = (id, title, node, ms, extra = {}) => clocked(task(id, title, extra), node, ms);
const cproject = (id, name, node, ms) => clocked({ id, name, status: "active" }, node, ms);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** An SSE reader of /v1/live: {events, wait(pred), close()}. */
function openLive(base, token, tab) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab);
    const out = { events: [] }; let waiters = [];
    const check = () => { waiters = waiters.filter(w => { const e = out.events.find(w.pred); if (e) { clearTimeout(w.t); w.res(e); return false; } return true; }); };
    out.wait = (pred, ms = 2000) => new Promise((res, rej) => { const w = { pred, res, t: setTimeout(() => { waiters = waiters.filter(x => x !== w); rej(new Error("timed out; got " + JSON.stringify(out.events.map(e => e.event)))); }, ms) }; waiters.push(w); check(); });
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      let buf = ""; res.setEncoding("utf8");
      res.on("data", c => {
        buf += c; let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2); let ev = "message", data = "";
          for (const l of block.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); }
          if (data) { try { out.events.push({ event: ev, data: JSON.parse(data) }); } catch { /* not JSON */ } check(); }
        }
      });
      out.close = () => { try { req.destroy(); } catch { /* closed */ } };
      out.wait(e => e.event === "hello").then(() => resolve(out), reject);
    });
    req.on("error", reject); req.end();
  });
}

describe("e-sec: restricted projects under attack", () => {
  let h, s, ed, ad, T0;
  const P = x => `/v1/spaces/${s.spaceId}${x}`;
  const dl = { epoch: null, vector: {} };
  const pull = (body = {}) => h.api("POST", "/v1/delta", { token: ed.token, body: Object.assign({ v: 1, node: "edi1", key: "editor-key-00000000001", epoch: dl.epoch, vector: dl.vector }, body) });
  const ownerPut = body => h.api("PUT", "/v1/data", { token: s.token, body });

  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" });
    s = await h.mkSpace("Attack", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    ad = await h.member(s.spaceId, "admin", { node: "adm1" });
    T0 = Date.now() - 60000;
    const seed = plainSnap({
      projects: { pR: cproject("pR", "Hidden", "own1", T0), pO: cproject("pO", "Open", "own1", T0) },
      tasks: {
        tR1: ctask("tR1", "Hidden parent", "own1", T0, { projectId: "pR", createdBy: s.memberId }),
        tR2: ctask("tR2", "Hidden child", "own1", T0, { projectId: "pO", createdBy: s.memberId, relations: [{ kind: "parenttask", taskId: "tR1" }] }),
        tP: ctask("tP", "Doomed", "own1", T0, { projectId: "pR", createdBy: s.memberId }),
        tO: ctask("tO", "Open task", "own1", T0, { projectId: "pO", createdBy: s.memberId }),
      },
    });
    assert.equal((await h.api("PUT", "/v1/data?delta=own1:0&dk=owner-key-000000000001", { token: s.token, body: seed })).status, 200);
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pR", restricted: true } })).status, 200);
    const pe = await h.api("PUT", "/v1/data?delta=edi1:0&dk=editor-key-00000000001", { token: ed.token, body: plainSnap() });
    assert.equal(pe.status, 200, pe.text); dl.epoch = pe.json.delta.epoch; dl.vector = pe.json.delta.vector;
  });
  after(() => h.close());

  test("ESEC-01 a hidden record edited and then purged between two pulls: its content never reaches the member", async () => {
    assert.equal((await h.api("PATCH", "/v1/tasks/tP", { token: s.token, body: { title: "Layoff list xyzzy", notes: "Names: plugh" } })).status, 200);
    assert.equal((await h.api("DELETE", "/v1/tasks/tP", { token: s.token })).status, 200, "to the trash");
    await sleep(20);
    const r0 = await ownerPut(plainSnap({ tombstones: { tP: Date.now() } })); // emptied from the trash on the owner's device
    assert.equal(r0.status, 200, r0.text);
    assert.ok(!(await h.api("GET", "/v1/data", { token: s.token })).json.tasks.tP, "purged on the server");
    const r = await pull();
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true, r.text);
    assert.ok(!/xyzzy|plugh|Doomed/.test(r.text), "nothing of the purged hidden task: " + r.text.slice(0, 600));
    dl.vector = r.json.vector;
    // an admin (no view) still gets the full history
    const pa = await h.api("PUT", "/v1/data?delta=adm1:0&dk=admin-key-000000000001", { token: ad.token, body: plainSnap() });
    assert.equal(pa.status, 200);
  });

  test("ESEC-02 live: messages naming a record the server does not hold yet reach no member with a view; restriction applies to open streams", async () => {
    const le = await openLive(h.base, ed.token, "e1"), la = await openLive(h.base, ad.token, "a1");
    try {
      const op = { kind: "op", tab: "o1", rec: { coll: "pages", id: "gBrandNew" }, field: "body", block: "b1", base: "abc", q: 1, ops: [typed("s1", "Acquisition target: Foo Corp")] };
      const sent = await h.api("POST", "/v1/live", { token: s.token, body: op });
      assert.equal(sent.status, 202, sent.text);
      await h.api("POST", "/v1/live", { token: s.token, body: { kind: "cursor", tab: "o1", rec: { coll: "pages", id: "gBrandNew" }, field: "body", a: { b: "b1", n: 0, i: 0, o: 4, pre: "Acqu" } } });
      await h.api("POST", "/v1/live", { token: s.token, body: { kind: "presence", tab: "o1", view: "page", rec: { coll: "pages", id: "gBrandNew" } } });
      await h.api("POST", "/v1/live", { token: s.token, body: { kind: "presence", tab: "o2", view: "task", rec: { coll: "tasks", id: "tO" } } });
      await la.wait(e => e.event === "op" && e.data.rec.id === "gBrandNew");
      await le.wait(e => e.event === "presence" && e.data.rec && e.data.rec.id === "tO");
      await sleep(150);
      assert.ok(!le.events.some(e => e.data && e.data.rec && e.data.rec.id === "gBrandNew"), "the restricted editor hears nothing of the unsynced record: " + JSON.stringify(le.events.map(e => e.event)));
      const le2 = await openLive(h.base, ed.token, "e2");
      try { const hello = le2.events.find(e => e.event === "hello").data; assert.ok(!JSON.stringify(hello).includes("gBrandNew"), JSON.stringify(hello)); } finally { le2.close(); }
      // restricted while connected: pO becomes hidden too; a presence on tO no longer reaches the open stream
      assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pO", restricted: true } })).status, 200);
      const n = le.events.length;
      await h.api("POST", "/v1/live", { token: s.token, body: { kind: "presence", tab: "o3", view: "task", rec: { coll: "tasks", id: "tO" } } });
      await la.wait(e => e.event === "presence" && e.data.tab === "o3");
      await sleep(150);
      assert.ok(!le.events.slice(n).some(e => e.event === "presence" && e.data.rec && e.data.rec.id === "tO"), "restricted while connected");
      assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pO", restricted: false } })).status, 200);
    } finally { le.close(); la.close(); }
  });

  test("ESEC-03 live: no editing messages for a record hidden through its parent", async () => {
    const op = rec => ({ kind: "op", tab: "e1", rec, field: "notes", block: "b1", base: "abc", q: 1, ops: [typed("s1", "injected")] });
    const proj = await h.api("POST", "/v1/live", { token: ed.token, body: op({ coll: "tasks", id: "tR1" }) });
    const child = await h.api("POST", "/v1/live", { token: ed.token, body: op({ coll: "tasks", id: "tR2" }) });
    assert.equal(proj.status, 403, proj.text);
    assert.equal(child.status, proj.status, "a subtask hidden through its parent answers like a hidden project's record: " + child.text);
    assert.equal((await h.api("POST", "/v1/live", { token: ed.token, body: op({ coll: "tasks", id: "tO" }) })).status, 202, "an open record still works");
  });

  test("ESEC-04 a restricted member's snapshot upload: stats and answer name no hidden record", async () => {
    const p = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap() });
    assert.equal(p.status, 200, p.text);
    assert.ok(!/tR1|tR2|pR"/.test(p.text), p.text);
    const st = p.json.stats || {};
    assert.equal((st.tasksDeleted || 0) + (st.projectsDeleted || 0) + (st.conflicts || 0), 0, JSON.stringify(st));
  });

  test("ESEC-07 a hidden record edited, cleaned and moved into sight between two pulls: it comes whole, without its hidden past", async () => {
    let r = await pull(); dl.vector = r.json.vector;
    assert.equal((await h.api("PATCH", "/v1/tasks/tR1", { token: s.token, body: { notes: "Severance: frobozz" } })).status, 200);
    assert.equal((await h.api("PATCH", "/v1/tasks/tR2", { token: s.token, body: { notes: "Child secret: zorkmid" } })).status, 200);
    assert.equal((await h.api("PATCH", "/v1/tasks/tR1", { token: s.token, body: { notes: "" } })).status, 200);
    assert.equal((await h.api("PATCH", "/v1/tasks/tR2", { token: s.token, body: { notes: "" } })).status, 200);
    assert.equal((await h.api("PATCH", "/v1/tasks/tR1", { token: s.token, body: { projectId: "pO" } })).status, 200);
    r = await pull();
    assert.equal(r.json.ok, true, r.text);
    assert.ok(!/frobozz|zorkmid/.test(r.text), "nothing from when they were hidden: " + r.text.slice(0, 800));
    const w = (r.json.wanted || []).filter(x => x.rec).map(x => x.id).sort();
    assert.deepEqual(w, ["tR1", "tR2"], "the moved task and its subtask come whole");
    dl.vector = r.json.vector;
  });
});

/** A stand-in for Google's token endpoint that echoes what it got in its error text (the worst case for a leak). */
function echoGoogle() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let b = ""; req.on("data", c => (b += c)); req.on("end", () => {
      calls.push({ path: req.url, body: b }); const f = new URLSearchParams(b);
      res.writeHead(f.get("refresh_token") === "ok" ? 200 : 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify(f.get("refresh_token") === "ok" ? { access_token: "at-1", expires_in: 3600, token_type: "Bearer", client_secret: f.get("client_secret"), id_token: "x" } : { error: "invalid_client", error_description: "bad client " + b }));
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise(c => server.close(c)) })));
}

describe("e-sec: Google token exchange", () => {
  let g, h, s, mem;
  const SECRET = "GOCSPX-server-only-secret";
  before(async () => {
    g = await echoGoogle();
    h = await startSpaces({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_GOOGLE_CLIENT_ID: "cid.apps.googleusercontent.com", TRELLIS_SYNC_GOOGLE_CLIENT_SECRET: SECRET, TRELLIS_SYNC_GOOGLE_TOKEN_URL: g.base + "/token" });
    s = await h.mkSpace("G"); mem = await h.member(s.spaceId, "admin");
  });
  after(async () => { await h.close(); await g.close(); });
  const post = (body, token) => h.api("POST", "/v1/oauth/google/token", { token, raw: new URLSearchParams(body).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });

  test("ESEC-05 only full tokens; caller-sent endpoints and secrets are ignored; the secret never comes back", async () => {
    assert.equal((await post({ grant_type: "refresh_token", refresh_token: "ok" }, s.token)).status, 403, "a space member (even its owner's member token)");
    assert.equal((await post({ grant_type: "refresh_token", refresh_token: "ok" }, mem.token)).status, 403, "an admin member");
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json; const ct = cap && (cap.token || cap.secret);
    if (ct) assert.equal((await post({ grant_type: "refresh_token", refresh_token: "ok" }, ct)).status, 403, "a capture token");
    const n = g.calls.length;
    const ok = await post({ grant_type: "refresh_token", refresh_token: "ok", token_url: "http://169.254.169.254/latest", tokenUrl: "http://127.0.0.2/", client_secret: "attacker", redirect_uri: "https://evil.example/" });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(g.calls.length, n + 1); assert.equal(g.calls[n].path, "/token", "only the configured token URL");
    const sent = new URLSearchParams(g.calls[n].body);
    assert.equal(sent.get("client_secret"), SECRET); assert.equal(sent.get("redirect_uri"), null, "no caller field beyond the grant's own");
    assert.ok(!ok.text.includes(SECRET) && ok.json.id_token === undefined, "only the token fields pass: " + ok.text);
    const bad = await post({ grant_type: "refresh_token", refresh_token: "nope" });
    assert.equal(bad.status, 400); assert.ok(!bad.text.includes(SECRET), "an error echoing the request does not leak the secret: " + bad.text);
  });
});

describe("e-sec: Slack capture", () => {
  let h, now = Date.now();
  const SECRET = "0123456789abcdefABCDEF0123456789";
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLIC_URL: "https://tasks.example" }, { clock: () => new Date(now) }); });
  after(() => h.close());
  const sign = (body, ts = Math.floor(now / 1000)) => ({ "X-Slack-Request-Timestamp": String(ts), "X-Slack-Signature": "v0=" + crypto.createHmac("sha256", SECRET).update(`v0:${ts}:${body}`).digest("hex"), "Content-Type": "application/x-www-form-urlencoded" });

  test("ESEC-06 the request URL is not logged, a replay adds nothing, the reply escapes markup, the secret stays", async () => {
    for (const p of ["/slack/in/tslk_abcdefghijklmnopqrstu", "/hooks/in/thk_abcdefghijklmnopqrstu", "/push/action/abcdefghijklmnopqrstuvwx"]) assert.ok(!/abcdefghijklmnop/.test(redactPath(p)), "redacted: " + redactPath(p));
    assert.equal((await h.api("PATCH", "/v1/hooks", { body: { slack: { signingSecret: SECRET } } })).status, 200);
    const path = new URL((await h.api("POST", "/v1/hooks/slack/capture")).json.url).pathname;
    const body = new URLSearchParams({ command: "/trellis", text: "Ping &lt;!channel&gt; now", trigger_id: "13345224609.738474920.8088930838d88f008e0", user_id: "U1" }).toString();
    const r1 = await h.api("POST", path, { token: null, raw: body, headers: sign(body) });
    assert.equal(r1.status, 200, r1.text);
    assert.ok(!/<!channel>/.test(r1.json.text), "Slack markup in the echoed title is escaped: " + r1.json.text);
    const r2 = await h.api("POST", path, { token: null, raw: body, headers: sign(body) });
    assert.equal(r2.status, 200);
    const list = (await h.api("GET", "/v1/tasks")).json; const tasks = (Array.isArray(list) ? list : list.tasks).filter(t => /^Ping/.test(t.title));
    assert.equal(tasks.length, 1, "a replay of the same signed request (same trigger_id) adds one task");
    for (const p of ["/v1/hooks", "/v1/hooks/slack/capture"]) assert.ok(!(await h.api("GET", p)).text.includes(SECRET), p);
  });
});
