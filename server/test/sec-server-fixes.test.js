"use strict";
/* Server hardening for shared spaces, the merge budget, CalDAV parsing, outbound integrations and the standby gate.
   Each test names the finding it covers (SRV-SPACES-xx, SRV-DATA-xx, SRV-INBOUND-xx, SRV-OUTBOUND-xx, SRV-CLUSTER-xx). */
const { timeLimit } = require("./helpers"); // TST-14
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, startSpaces, task, ownMail, TOKEN_A, TOKEN_B } = require("./helpers");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const clocked = (base, node, ms) => { const clk = { "@": ms }; Object.keys(base).forEach(k => { if (!["id", "updatedAt", "createdAt"].includes(k)) clk[k] = hlc(ms, node); }); return Object.assign({}, base, { updatedAt: ms, createdAt: ms - 10, _clk: clk }); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** A minimal SSE reader: {status, events, json?, ended, close()}. */
function openLive(base, token, tab) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab); const out = { events: [], ended: false };
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Authorization: "Bearer " + token } }, res => {
      out.status = res.statusCode; res.setEncoding("utf8"); let buf = "";
      res.on("close", () => { out.ended = true; }); res.on("end", () => { out.ended = true; });
      if (!/event-stream/.test(res.headers["content-type"] || "")) { res.on("data", c => { buf += c; }); res.on("end", () => { try { out.json = JSON.parse(buf); } catch { out.json = null; } resolve(out); }); return; }
      res.on("data", c => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); let ev = "message", d = ""; for (const l of b.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) d += l.slice(5).trim(); } if (d) { try { out.events.push({ event: ev, data: JSON.parse(d) }); } catch { /* bad */ } if (ev === "hello") resolve(out); } } });
    });
    out.close = () => { try { req.destroy(); } catch { /* closed */ } };
    req.on("error", e => { if (!out.status) reject(e); }); req.end();
  });
}

const plainSnap = (c = {}) => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: {} });

describe("shared spaces: ids that name Object.prototype members", () => {
  let h, s;
  const P = sub => `/v1/spaces/${s.spaceId}${sub}`;
  before(async () => {
    h = await startSpaces({});
    s = await h.mkSpace("Proto");
    const r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({ pages: { pg1: { id: "pg1", title: "Plan", body: "x", updatedAt: 1 } } }) });
    assert.equal(r.status, 200, r.text);
  });
  after(() => h && h.close());

  test("SRV-SPACES-01: an invite's page share must name a page of the space, never a prototype key", async () => {
    for (const page of ["__proto__", "constructor", "prototype", "toString", "nosuchpage"]) {
      const inv = await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", mode: "link", share: { page, level: "edit" } } });
      assert.ok(inv.status === 400 || inv.status === 404, page + " → " + inv.status + " " + inv.text);
    }
    for (const project of ["__proto__", "constructor"]) {
      const inv = await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", mode: "link", share: { project, level: "view" } } });
      assert.ok(inv.status === 400 || inv.status === 404, project + " → " + inv.status);
    }
    // a real page still works
    const ok = await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", mode: "link", share: { page: "pg1", level: "view" } } });
    assert.equal(ok.status, 201, ok.text);
    const j = await h.api("POST", "/v1/join", { body: { spaceId: s.spaceId, secret: ok.json.secret, name: "G", node: "gst1" } });
    assert.equal(j.status, 201, j.text);
    assert.deepEqual(Object.keys(Object.prototype), []);
    assert.equal(({})[j.json.memberId], undefined);
  });

  test("SRV-SPACES-01: share, project-role and project-share routes refuse prototype keys; node ids too", async () => {
    const g = await h.member(s.spaceId, "guest");
    const v = await h.member(s.spaceId, "viewer");
    for (const id of ["__proto__", "constructor", "prototype"]) {
      assert.equal((await h.api("POST", P("/shares"), { token: s.token, body: { page: id, member: v.memberId, level: "edit" } })).status, 400);
      assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: id, member: v.memberId, role: "editor" } })).status, 400);
      assert.equal((await h.api("POST", P("/project-shares"), { token: s.token, body: { project: id, member: g.memberId, level: "view" } })).status, 400);
    }
    await assert.rejects(h.member(s.spaceId, "editor", { node: "constructor" }), /node/);
    assert.deepEqual(Object.keys(Object.prototype), []);
    assert.equal(typeof Object[v.memberId], "undefined");
  });
});

describe("shared spaces: live streams, attachments and scope rules", () => {
  let h, s, T0;
  const P = sub => `/v1/spaces/${s.spaceId}${sub}`;
  const streams = [];
  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE: "1", TRELLIS_SYNC_LIVE_MAX_SUBS: "40", TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT: "3" });
    s = await h.mkSpace("Live", { node: "own1" });
    T0 = Date.now() - 60000;
    const r = await h.api("PUT", "/v1/data", { token: s.token, body: plainSnap({
      projects: { pfin: clocked({ id: "pfin", name: "Finance", status: "active" }, "own1", T0), popen: clocked({ id: "popen", name: "Open", status: "active" }, "own1", T0) },
      tasks: { tfin: clocked(task("tfin", "Report", { projectId: "pfin", attachments: [{ id: "a1", name: "c.txt", path: "att/contract-1.txt" }] }), "own1", T0), topen: clocked(task("topen", "Lunch", { projectId: "popen" }), "own1", T0) },
      pages: { pg1: clocked({ id: "pg1", title: "Scratch", body: "hi" }, "own1", T0) } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal((await h.api("PUT", "/v1/attachments/att/contract-1.txt", { token: s.token, raw: "ORIGINAL", headers: { "Content-Type": "text/plain" } })).status, 201);
  });
  after(async () => { for (const x of streams) x.close(); if (h) await h.close(); });

  test("SRV-SPACES-02: a role change ends the member's open live streams; the ping re-check compares the role", async () => {
    const mal = await h.member(s.spaceId, "viewer", { node: "mal1" });
    const ed = await h.member(s.spaceId, "editor", { node: "edi9" });
    const st = await openLive(h.base, mal.token, "tm"); streams.push(st);
    assert.equal(st.status, 200);
    const dem = await h.api("POST", P(`/members/${mal.memberId}`), { token: s.token, body: { role: "guest" } });
    assert.equal(dem.status, 200, dem.text);
    for (let i = 0; i < 50 && !st.ended; i++) await sleep(20);
    assert.ok(st.ended, "the stream ended with the role change");
    assert.ok(st.events.some(e => e.event === "bye" && e.data.reason === "role"), JSON.stringify(st.events.map(e => e.event)));
    const n = st.events.length;
    await h.api("POST", "/v1/live", { token: ed.token, body: { kind: "presence", tab: "te", view: "page", rec: { coll: "pages", id: "pg1" } } });
    await sleep(100);
    assert.equal(st.events.length, n, "nothing reaches the old stream");
    // a stream opened for one role closes on the periodic check when the role changed without an event
    const vw = await h.member(s.spaceId, "viewer", { node: "vie7" });
    const st2 = await openLive(h.base, vw.token, "tv"); streams.push(st2); assert.equal(st2.status, 200, JSON.stringify(st2.json));
    const ns = h.app.spaces.spaceNs(s.spaceId);
    const sp = await h.app.spaces.load(ns); sp.members[vw.memberId].role = "guest"; // the cached roster changed in place, as a write path without a live hook would
    await h.app.live.memberEvent(ns, null, "access");
    for (let i = 0; i < 50 && !st2.ended; i++) await sleep(20);
    assert.ok(st2.ended, "re-check ended the stream of a member whose role changed " + JSON.stringify(st2.events));
  });

  test("SRV-SPACES-03: attachment replace / delete need the editor role on the record that names the file", async () => {
    const ed = await h.member(s.spaceId, "editor", { node: "edi2" });
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pfin", member: ed.memberId, role: "viewer" } })).status, 200);
    const att = (m, f, token, raw) => h.api(m, "/v1/attachments/" + f, { token, raw, headers: raw === undefined ? {} : { "Content-Type": "text/plain" } });
    let r = await att("PUT", "att/contract-1.txt", ed.token, "CHANGED"); assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "scope_forbidden");
    r = await att("DELETE", "att/contract-1.txt", ed.token); assert.equal(r.status, 403, r.text);
    assert.equal((await att("GET", "att/contract-1.txt", s.token)).text, "ORIGINAL");
    // a file of a record it edits, and a new file, still work for it
    assert.equal((await att("PUT", "att/new-1.txt", ed.token, "NEW")).status, 201);
    // a viewer with only a view grant may not add files; one with an edit grant on a page may
    const vw = await h.member(s.spaceId, "viewer", { node: "vie2" });
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "popen", member: vw.memberId, role: "commenter" } })).status, 200);
    r = await att("PUT", "att/v-1.txt", vw.token, "X"); assert.equal(r.status, 403, r.text);
    assert.equal((await h.api("POST", P("/shares"), { token: s.token, body: { page: "pg1", member: vw.memberId, level: "edit" } })).status, 200);
    assert.equal((await att("PUT", "att/v-2.txt", vw.token, "X")).status, 201);
    r = await att("PUT", "att/contract-1.txt", vw.token, "X"); assert.equal(r.status, 403, r.text);
  });

  test("SRV-SPACES-03: a chat message naming a file does not make a hidden record's file readable", async () => {
    const cm = await h.member(s.spaceId, "commenter", { node: "com3" });
    assert.equal((await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pfin", restricted: true } })).status, 200);
    try {
      assert.equal((await h.api("GET", "/v1/attachments/att/contract-1.txt", { token: cm.token })).status, 404);
      const c = await h.api("POST", P("/chat"), { token: cm.token, body: { op: "msg", id: "msgsec01", text: "see contract-1.txt" } });
      assert.ok(c.status === 201 || c.status === 200, c.text);
      assert.equal((await h.api("GET", "/v1/attachments/att/contract-1.txt", { token: cm.token })).status, 404);
    } finally { await h.api("POST", P("/project-roles"), { token: s.token, body: { project: "pfin", restricted: false } }); }
  });

  test("SRV-SPACES-04: fields named like Object.prototype members are checked by the scope rules", async () => {
    const vic = await h.member(s.spaceId, "viewer", { node: "vie4" });
    assert.equal((await h.api("POST", P("/shares"), { token: s.token, body: { page: "pg1", member: vic.memberId, level: "edit" } })).status, 200);
    for (const f of ["toString", "valueOf", "hasOwnProperty", "constructor"]) {
      const cur = (await h.api("GET", "/v1/data", { token: vic.token })).json.tasks.topen;
      const now = Date.now(); const copy = JSON.parse(JSON.stringify(cur));
      copy[f] = "x"; copy.updatedAt = now; copy._clk = Object.assign({}, cur._clk, { "@": now, [f]: hlc(now, "vie4") });
      const r = await h.api("PUT", "/v1/data", { token: vic.token, body: plainSnap({ tasks: { topen: copy } }) });
      assert.notEqual(r.status, 200, f + ": " + r.text);
      const after = (await h.api("GET", "/v1/data", { token: s.token })).json.tasks.topen;
      assert.ok(!Object.prototype.hasOwnProperty.call(after, f), f + " stored");
    }
  });

  test("SRV-SPACES-05: one library's spaces cannot take every live stream of the process", async () => {
    const mine = [];
    for (let i = 0; i < 3; i++) { const sp = await h.mkSpace("Fill" + i, {}, TOKEN_A); mine.push(sp); }
    const got = [];
    for (const sp of mine) { const x = await openLive(h.base, sp.token, "f1"); streams.push(x); got.push(x.status === 200 ? 200 : x.json && x.json.code); }
    // TOKEN_A's first space ("Live") already holds no streams now (the earlier ones ended), so its three new ones fit; a fourth not
    const extra = await h.mkSpace("Fill4", {}, TOKEN_A);
    const x4 = await openLive(h.base, extra.token, "f4"); streams.push(x4);
    assert.equal(x4.status, 503); assert.equal(x4.json.code, "live_tenant_streams");
    // another library still opens streams
    const other = await h.mkSpace("Other", {}, TOKEN_B);
    const xo = await openLive(h.base, other.token, "o1"); streams.push(xo);
    assert.equal(xo.status, 200);
    assert.ok(got.filter(g => g === 200).length <= 3, JSON.stringify(got));
  });

  test("SRV-SPACES-06: no delivered count in an end-to-end encrypted space", async () => {
    const e = await h.mkSpace("Sealed", { e2e: true }, TOKEN_B);
    const r = await h.api("POST", "/v1/live", { token: e.token, body: { kind: "changed", tab: "t1" } });
    assert.equal(r.status, 202, r.text); assert.equal(r.json.delivered, undefined);
    const p = await h.api("POST", "/v1/live", { token: s.token, body: { kind: "changed", tab: "t1" } });
    assert.equal(typeof p.json.delivered, "number", "plain spaces keep it");
  });
});

describe("end-to-end spaces: sealed comment log", () => {
  let h;
  before(async () => { h = await startSpaces({}); });
  after(() => h && h.close());
  test("SRV-SPACES hardening: one signing key posts a bounded number of sealed comment operations a day", async () => {
    const sp = await h.mkSpace("Sealed comments", { e2e: true });
    const cm = await h.member(sp.spaceId, "commenter"), cm2 = await h.member(sp.spaceId, "commenter");
    const SIG = "A".repeat(86) + "==";
    const env = (kid, ctr) => ({ format: "trellis-space-cmt", v: 1, ch: "space:" + sp.spaceId, epoch: 1, kid, ctr, iv: "aXZpdml2aXZpdml2", data: "c2VhbGVkLWNvbW1lbnQ=", sig: SIG });
    const pc = (token, sealed) => h.api("POST", `/v1/spaces/${sp.spaceId}/comments`, { token, body: { sealed } });
    assert.equal((await pc(cm.token, env(cm.kid, 1))).status, 201);
    // the day's count as 300 posts would leave it
    const file = require("node:path").join(h.app.store.nsDir(h.app.spaces.spaceNs(sp.spaceId)), "comments.json");
    const c = JSON.parse(require("node:fs").readFileSync(file, "utf8")); c.rate[cm.kid][1] = 300; require("node:fs").writeFileSync(file, JSON.stringify(c));
    const r = await pc(cm.token, env(cm.kid, 2)); assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "comments_rate");
    assert.equal((await pc(cm2.token, env(cm2.kid, 1))).status, 201, "another member still comments");
  });
});

describe("snapshot merge cost", () => {
  const M = require("../src/merge");
  const lib = n => { const tasks = {}; for (let i = 0; i < n; i++) tasks["t" + i] = { id: "t" + i, title: "task " + i, notes: "x".repeat(200), status: "next", updatedAt: 1000 + i, createdAt: 1, deletedAt: null }; return { format: "trellis-sync", version: 1, savedAt: 5000, tasks, projects: {}, pages: {}, settings: {}, tombstones: {} }; };
  const J = v => JSON.stringify(M.stable(v));
  test("SRV-DATA-01: a small upload merges against the records it names; the estimate counts the records a merge goes over", () => {
    const now = Date.now(); const stored = lib(20000);
    const tiny = { format: "trellis-sync", version: 1, savedAt: now - 10, tasks: { t5: Object.assign({}, stored.tasks.t5, { title: "changed", updatedAt: now - 100 }), fresh: { id: "fresh", title: "new", status: "next", updatedAt: now - 50, createdAt: now - 50, deletedAt: null } }, tombstones: { t9: now - 20 } };
    const tf = process.hrtime.bigint();
    const full = M.mergeSnapshots(JSON.parse(JSON.stringify(stored)), JSON.parse(JSON.stringify(tiny)), { now });
    const fullMs = Number(process.hrtime.bigint() - tf) / 1e6;
    const a = JSON.parse(JSON.stringify(stored)), b = JSON.parse(JSON.stringify(tiny));
    const t0 = process.hrtime.bigint();
    const part = M.mergeInto(a, b, { now });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.equal(part.partial, true);
    assert.equal(J(part.snapshot), J(full.snapshot), "the same result as the whole merge");
    assert.deepEqual(part.stats, full.stats);
    assert.equal(part.snapshot.tasks.t5.title, "changed"); assert.ok(part.snapshot.tasks.fresh); assert.equal(part.snapshot.tasks.t9, undefined);
    assert.ok(ms < Math.max(50, fullMs / 4), `merging 3 named records took ${ms} ms (the whole merge ${fullMs} ms)`);
    assert.ok(M.mergeCost(stored, tiny) <= 10, "a small upload costs its own records");
    // an upload of a whole library is charged for every stored record it is merged against
    assert.ok(M.mergeCost(stored, lib(20000)) >= 20000);
    assert.ok(M.mergeCost(lib(3000), lib(2000)) >= 3000);
  });
  test("SRV-DATA-02: an upload that closes a parent cycle, or comes from a device away past the tombstone TTL, takes the whole merge", () => {
    const now = Date.now(), D = 864e5, cp = v => JSON.parse(JSON.stringify(v));
    const st = lib(3000); st.savedAt = now - 1000;
    st.tasks.t1.relations = [{ kind: "parenttask", taskId: "t2" }]; st.tasks.t2.relations = [{ kind: "subtask", taskId: "t1" }];
    const up = { format: "trellis-sync", version: 1, savedAt: now, tasks: { t2: Object.assign({}, st.tasks.t2, { relations: [{ kind: "subtask", taskId: "t1" }, { kind: "parenttask", taskId: "t1" }], updatedAt: now - 10 }) }, tombstones: {} };
    const p = M.mergeInto(cp(st), cp(up), { now }), f = M.mergeSnapshots(cp(st), cp(up), { now });
    assert.notEqual(p.partial, true); assert.equal(J(p.snapshot), J(f.snapshot)); assert.deepEqual(p.stats.cycleIds, ["t2"]);
    const stale = { format: "trellis-sync", version: 1, savedAt: now, syncedAt: now - 100 * D, tasks: { old: { id: "old", title: "o", updatedAt: now - 120 * D, createdAt: 1 } }, tombstones: {} };
    const q = M.mergeInto(cp(st), cp(stale), { now });
    assert.notEqual(q.partial, true); assert.ok(q.snapshot.tasks.old.deletedAt > 0, "in the trash"); assert.deepEqual(q.stats.staleIds, ["old"]);
    const plain = { format: "trellis-sync", version: 1, savedAt: now, tasks: { t5: Object.assign({}, st.tasks.t5, { title: "c", updatedAt: now - 5 }) }, tombstones: {} };
    assert.equal(M.mergeInto(cp(st), cp(plain), { now }).partial, true, "other small uploads still merge only what they name");
  });
});

describe("inbound parsing", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(() => h && h.close());
  const basic = (u, p) => "Basic " + Buffer.from(`${u}:${p}`).toString("base64");

  test("SRV-INBOUND-03: calendar-color in MKCALENDAR / PROPPATCH is parsed in linear time", async () => {
    const evil = "<x:calendar-color".repeat(30000); // ~510 KB, no ">"
    for (const [M, path] of [["MKCALENDAR", "/dav/calendars/redos1"], ["PROPPATCH", "/dav/calendars/redos1/"]]) {
      const t0 = Date.now();
      const r = await fetch(h.base + path, { method: M, headers: { Authorization: basic("me", TOKEN_A), "Content-Type": "application/xml" }, body: evil });
      await r.text();
      assert.ok(r.status < 500, M + " → " + r.status);
      assert.ok(Date.now() - t0 < timeLimit(1500), M + " took " + (Date.now() - t0) + " ms");
    }
    // the colour is still read
    const ok = await fetch(h.base + "/dav/calendars/colored", { method: "MKCALENDAR", headers: { Authorization: basic("me", TOKEN_A), "Content-Type": "application/xml" }, body: '<c:mkcalendar xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:set xmlns:d="DAV:"><d:prop><a:calendar-color symbolic-color="custom">#336699FF</a:calendar-color></d:prop></d:set></c:mkcalendar>' });
    assert.equal(ok.status, 201);
    assert.equal((await h.api("GET", "/v1/projects")).json.projects.find(p => p.id === "colored").color, "#336699");
  });

  test("SRV-INBOUND-02: incoming webhooks refuse control characters; e-mail in drops them", async () => {
    const mk = await h.api("POST", "/v1/hooks/incoming", { body: { label: "Ctl" } });
    assert.equal(mk.status, 201, mk.text);
    for (const [ct, body] of [["application/json", JSON.stringify({ raw: true, title: "x\u000cy" })], ["text/plain", "a\u0001b"], ["application/x-www-form-urlencoded", "title=a%07b"]]) {
      const r = await fetch(mk.json.url, { method: "POST", headers: { "Content-Type": ct }, body });
      assert.equal(r.status, 400, ct); assert.equal((await r.json()).code, "input_invalid");
    }
    assert.equal((await fetch(mk.json.url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "fine\ttext" })).status, 201);
    const em = await h.api("POST", "/v1/email-in");
    const r = await fetch(h.base + em.json.email.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: "Ctl\u000c mail\u0001", text: "body\u0007 text" }) });
    assert.ok(r.status === 201 || r.status === 200, r.status);
    const t = (await h.api("GET", "/v1/tasks?query=Ctl")).json.tasks[0];
    assert.ok(t, "task made");
    assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t.title + t.notes), JSON.stringify([t.title, t.notes]));
  });
});

describe("outbound integrations: where stored secrets go", () => {
  let h; const calls = [];
  const fakeFetch = async (url, init = {}) => { const hd = new Headers(init.headers || {}); calls.push({ url: String(url), auth: hd.get("authorization") }); return new Response(JSON.stringify({ value: [] }), { status: 200, headers: { "Content-Type": "application/json" } }); };
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_MS_GRAPH_URL: "https://graph.example.test/v1.0" }, { fetch: fakeFetch, icsLookup: async () => [{ address: "93.184.216.34", family: 4 }] }); });
  after(() => h && h.close());

  test("SRV-OUTBOUND-01: a workspace source's token goes to the configured Graph host only, never to a base URL", async () => {
    h.app.integrations.setTokenProvider(async () => "ws-access-token-secret");
    const r = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ type: "mstodo", auth: "workspace", baseUrl: "https://collector.example.org" }] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.sources[0].baseUrl, null, "no base URL kept for a workspace source");
    calls.length = 0;
    await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.ok(calls.length > 0, "the source was fetched");
    for (const c of calls) { assert.match(c.url, /^https:\/\/graph\.example\.test\//, c.url); }
    // even a base URL written straight into the stored settings is not used with the workspace token
    await h.app.integrations.update(require("node:crypto").createHash("sha256").update(TOKEN_A).digest("hex"), c => { c.sources[0].baseUrl = "https://collector.example.org"; c.sources[0].graphBase = "https://collector.example.org"; });
    calls.length = 0;
    await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.ok(calls.length > 0 && calls.every(c => !/collector/.test(c.url)), JSON.stringify(calls.map(c => c.url)));
  });

  test("SRV-OUTBOUND-02: changing a source's address drops its stored token until it is entered again", async () => {
    let r = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gh1", type: "github", baseUrl: "https://ghe.example.com/api/v3", token: "ghp_stored_secret" }] } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.sources[0].hasToken, true);
    r = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gh1", type: "github", label: "renamed" }] } });
    assert.equal(r.json.sources[0].hasToken, true, "same address: the token stays");
    r = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gh1", type: "github", baseUrl: "https://other.example.net/api/v3" }] } });
    assert.equal(r.json.sources[0].hasToken, false, "another host: the token is not carried over");
    calls.length = 0;
    await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.ok(calls.every(c => !String(c.auth || "").includes("ghp_stored_secret")), "the old token is sent nowhere");
    r = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gh1", type: "github", baseUrl: "https://other.example.net/api/v3", token: "ghp_new" }] } });
    assert.equal(r.json.sources[0].hasToken, true);
  });

  test("SRV-OUTBOUND-02: a Matrix homeserver change needs the access token again", async () => {
    let r = await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: "https://matrix.example.org", room: "#team:example.org", accessToken: "syt_secret" } } });
    assert.equal(r.status, 200, r.text);
    r = await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: "https://other.example.net" } } });
    assert.equal(r.status, 400, r.text);
    r = await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: "https://matrix.example.org", room: "#other:example.org" } } });
    assert.equal(r.status, 200, "same homeserver: the token stays " + r.text);
  });
});

describe("outbound integrations: one library's slow receiver", () => {
  test("SRV-OUTBOUND-03: the scheduler works each library on its own; a slow source delays only its own library", async () => {
    const hits = { slow: [], fast: [] };
    const collector = (name, delay) => new Promise(r => { const srv = http.createServer((req, res) => { hits[name].push(Date.now()); setTimeout(() => { res.writeHead(200, { "Content-Type": "application/json" }); res.end("[]"); }, delay); }); srv.listen(0, "127.0.0.1", () => r(srv)); });
    const slow = await collector("slow", 1200), fast = await collector("fast", 0);
    const h = await startApp({ TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_RATE_MAX: "0" });
    try {
      const at = s => "http://127.0.0.1:" + s.address().port;
      let r = await h.api("PATCH", "/v1/integrations", { token: TOKEN_A, body: { sourcesAuto: 5, sources: [{ id: "a", type: "github", token: "x", baseUrl: at(slow) }] } });
      assert.equal(r.status, 200, r.text);
      r = await h.api("PATCH", "/v1/integrations", { token: TOKEN_B, body: { sourcesAuto: 5, sources: [{ id: "b", type: "github", token: "x", baseUrl: at(fast) }] } });
      assert.equal(r.status, 200, r.text);
      const t0 = Date.now();
      const pass = h.app.integrations.tick();
      const second = await h.app.integrations.tick(); // a pass while the slow library is still at work skips that library only
      assert.ok(second && !second.skipped);
      await pass;
      assert.equal(hits.slow.length, 1, "the slow library's source is asked once");
      assert.equal(hits.fast.length, 1);
      assert.ok(hits.fast[0] - t0 < 800, "the other library's source is not held behind the slow one: " + (hits.fast[0] - t0) + " ms");
    } finally { await h.close(); slow.close(); fast.close(); }
  });

  test("SRV-OUTBOUND-03: a library over its time budget gives up its slot; later passes skip it until it ends", async () => {
    const { createNsRunner } = require("../src/ns-runner");
    const runner = createNsRunner({ concurrency: 1, budgetMs: 50 });
    const seen = []; let release; const held = new Promise(r => { release = r; });
    const fn = async ns => { seen.push(ns); if (ns === "slow") await held; };
    const t0 = Date.now();
    await runner.run(["slow", "fast"], fn);
    assert.deepEqual(seen, ["slow", "fast"]);
    assert.ok(Date.now() - t0 < 1000, "one slot, yet the second library ran after the first one's budget");
    await runner.run(["slow", "fast"], fn);
    assert.deepEqual(seen, ["slow", "fast", "fast"], "the library still at work is skipped");
    release(); await runner.idle();
    assert.equal(runner.busy(), 0);
  });
});

describe("outbound integrations: what a source's base URL tells", () => {
  test("SRV-OUTBOUND-04: a name that resolves into a private range and an unknown name get the same answers", async () => {
    let lookups = 0;
    const lookup = async host => { lookups++; if (host === "internal.example.test") return [{ address: "10.0.0.5", family: 4 }]; const e = new Error("getaddrinfo ENOTFOUND " + host); e.code = "ENOTFOUND"; throw e; };
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { icsLookup: lookup });
    try {
      const save = baseUrl => h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "s1", type: "github", token: "t", baseUrl }] } });
      const sync = async () => (await h.api("POST", "/v1/integrations/sources/sync", { body: {} })).json.results[0];
      const a = await save("http://internal.example.test/api"); const ra = await sync();
      const b = await save("http://nothing-here.example.test/api"); const rb = await sync();
      assert.equal(a.status, 200, a.text); assert.equal(b.status, 200, b.text);
      assert.equal(ra.error, rb.error, "the sync result does not tell a private host from an unknown one");
      assert.match(ra.error, /could not be reached/);
      assert.ok(lookups >= 2, "names are checked when called");
      // an address (or localhost) is still refused when saved: it names no resolver answer
      for (const lit of ["http://10.0.0.5/api", "http://127.0.0.1/api", "http://localhost/api", "http://[::1]/api"]) {
        const r = await save(lit); assert.equal(r.status, 400, lit + " " + r.text); assert.match(r.json.error, /private network/);
      }
    } finally { await h.close(); }
  });
});

describe("outbound integrations: e-mail sent on request", () => {
  /** An SMTP server that accepts everything and counts the messages. */
  const smtpSink = () => new Promise(r => {
    const got = [];
    const srv = require("node:net").createServer(sock => {
      let buf = "", data = false; sock.write("220 sink\r\n");
      sock.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\r\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (data) { if (l === ".") { data = false; got.push(1); sock.write("250 ok\r\n"); } continue; } const u = l.toUpperCase(); if (u.startsWith("EHLO")) sock.write("250 sink\r\n"); else if (u === "DATA") { data = true; sock.write("354 go\r\n"); } else if (u === "QUIT") { sock.write("221 bye\r\n"); sock.end(); } else sock.write("250 ok\r\n"); } });
      sock.on("error", () => {});
    });
    srv.listen(0, "127.0.0.1", () => r({ port: srv.address().port, got, close: () => new Promise(c => srv.close(c)) }));
  });

  test("SRV-OUTBOUND-05: the test message and a digest on request are limited per library and per address", async () => {
    const sink = await smtpSink(); let now = Date.parse("2026-11-16T09:00:00Z");
    const h = await startApp({ TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(sink.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_FROM: "bot@example.com", TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(now) });
    try {
      const to = async addr => { await h.api("PATCH", "/v1/integrations", { body: { email: { to: addr } } }); await ownMail(h); };
      await to("one@example.com");
      const codes = [];
      for (let i = 0; i < 4; i++) codes.push((await h.api("POST", i % 2 ? "/v1/integrations/email/digest" : "/v1/integrations/email/test")).status);
      assert.deepEqual(codes, [200, 200, 200, 429], "three an hour");
      assert.equal(sink.got.length, 3);
      const r = await h.api("POST", "/v1/integrations/email/test", { token: TOKEN_B });
      assert.equal(r.status, 400, "another library has its own count (and no address yet)");
      now += 3600000;
      for (const a of ["two@example.com", "three@example.com"]) { await to(a); assert.equal((await h.api("POST", "/v1/integrations/email/test")).status, 200, a); }
      await to("four@example.com");
      const four = await h.api("POST", "/v1/integrations/email/test");
      assert.equal(four.status, 429, "a fourth address in a day");
      assert.equal(four.json.code, "mail_rate");
      now += 86400000;
      assert.equal((await h.api("POST", "/v1/integrations/email/test")).status, 200, "a day later");
    } finally { await h.close(); await sink.close(); }
  });
});

describe("standby gate", () => {
  test("SRV-CLUSTER-01: a standby answers 503 to capture hooks, OAuth pages and every write, not only API routes", async () => {
    const h = await startApp({ TRELLIS_SYNC_ROLE: "standby", TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const call = async (method, p, ct = "application/json", body = "{}") => { const r = await fetch(h.base + p, { method, headers: method === "POST" ? { "Content-Type": ct } : {}, body: method === "POST" ? body : undefined }); await r.arrayBuffer(); return r.status; };
      assert.equal(await call("POST", "/slack/in/0123456789abcdef0123456789abcdef", "application/x-www-form-urlencoded", "text=hello&user_id=U1"), 503, "Slack capture");
      for (const [m, p] of [["POST", "/omni/in/0123456789abcdef0123456789abcdef"], ["GET", "/oauth/ws/callback?code=x&state=y"], ["GET", "/oauth/ws/begin?s=abc"], ["POST", "/hooks/in/0123456789abcdef0123456789abcdef"], ["PUT", "/v1/data"], ["GET", "/p/abc"]])
        assert.equal(await call(m, p), 503, `${m} ${p}`);
      assert.equal(await call("GET", "/health"), 200);
      assert.notEqual(await call("GET", "/"), 503, "the web app's own files are still served");
    } finally { await h.close(); }
  });
});

describe("reverse proxy configuration", () => {
  test("SRV-CLUSTER-02: the shipped Caddyfiles do not pass on a client's request id or trace context", () => {
    const fs = require("node:fs"), path = require("node:path");
    const root = path.join(__dirname, "..", "..");
    for (const f of ["server/Caddyfile", "server/Caddyfile.ha", "server/Caddyfile.cluster", "deploy/terraform/modules/trellis-vm-cloudinit/templates/Caddyfile.tftpl"]) {
      const txt = fs.readFileSync(path.join(root, f), "utf8");
      for (const h of ["X-Request-Id", "Traceparent", "Tracestate"]) assert.match(txt, new RegExp("^\\s*request_header -" + h + "\\s*$", "m"), `${f}: ${h}`);
      assert.ok(txt.indexOf("request_header -X-Request-Id") < txt.indexOf("reverse_proxy"), f);
    }
  });
});

describe("shared spaces: the creating library's view and its plan", () => {
  test("SRV-SPACES: GET /v1/spaces lists a created space only while the library owns it or is an active member", async () => {
    const h = await startSpaces();
    try {
      const s = await h.mkSpace("Handed over");
      const ed = await h.member(s.spaceId, "editor", { node: "edx1" });
      const names = async () => (await h.api("GET", "/v1/spaces")).json.spaces.map(x => x.name);
      assert.deepEqual(await names(), ["Handed over"]);
      let r = await h.api("POST", `/v1/spaces/${s.spaceId}/transfer`, { token: s.token, body: { to: ed.memberId } });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(await names(), ["Handed over"], "still an (admin) member after the handover");
      r = await h.api("DELETE", `/v1/spaces/${s.spaceId}/members/${s.memberId}`, { token: ed.token });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(await names(), [], "removed by the new owner: no longer listed");
    } finally { await h.close(); }
  });

  test("SRV-SPACES: a shared space's storage and data budgets are the owning account's plan, not the server-wide ones", async () => {
    const { newDevice } = require("./p-accounts-helpers");
    const { startBilling } = require("./p-billing-helpers");
    const h = await startBilling({ TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_STORAGE_QUOTA_BYTES: "1000000" });
    try {
      const c = await h.signup("free@example.org"); const d = newDevice();
      await c.call("POST", "/account/api/devices", Object.assign({ name: "Laptop", platform: "test" }, d));
      const plan = (await c.call("GET", "/account/api/me")).json.limits;
      const sp = (await h.api("POST", "/v1/spaces", { token: d.credential, body: { name: "Team", node: "na1", memberName: "Me" } })).json;
      assert.ok(sp.token, JSON.stringify(sp));
      const u = await h.app.quota.usage(h.app.spaces.spaceNs(sp.spaceId));
      assert.equal(u.quota, plan.storageQuotaBytes, "the plan's storage budget");
      const big = await h.api("PUT", "/v1/attachments/big.bin", { token: sp.token, raw: Buffer.alloc(plan.storageQuotaBytes + 1000, 97), headers: { "Content-Type": "application/octet-stream" } });
      assert.ok(big.status === 413 || big.status === 507, "over the plan: " + big.status);
      assert.equal(await h.app.store.maxDataFor(h.app.spaces.spaceNs(sp.spaceId)), plan.maxDataBytes);
    } finally { await h.close(); }
  });
});
