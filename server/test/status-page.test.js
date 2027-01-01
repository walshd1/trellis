"use strict";
/* Public status page (package p-edge; src/edge-status.js, src/edge.js, src/edge-config.js).
   ST-01  off by default: /status, /status.json, /status/feed.atom and /admin/api/status/… answer 404
   ST-02  HTML, JSON and Atom: cache headers, CSP by hash (no script, no external asset), light/dark, nothing secret
   ST-03  components: the Sync API follows /ready; a failing job shows degraded; e-mail only when configured
   ST-04  incident CRUD needs a full administrator session: none or a library token → 401; audited
   ST-05  incident and maintenance lifecycle: component states, overall state, resolve, delete, bounds and validation
   ST-06  incident text is escaped in HTML and Atom (XSS)
   ST-07  TRELLIS_SYNC_STATUS_PATH serves elsewhere; reserved or malformed paths are refused at start
   ST-08  in a cluster each node's ready state is listed by id, never by address
   Run: cd server && node --test test/status-page.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { start, get } = require("./edge-helpers");
const { TOKEN_A } = require("./helpers");
const { loadConfig } = require("../src/config");
const { createStatus, CSS_HASH } = require("../src/edge-status");

const ON = { TRELLIS_SYNC_STATUS_PAGE: "1" };

test("ST-01 off by default: every status route is absent", async () => {
  const h = await start();
  try {
    for (const p of ["/status", "/status.json", "/status/feed.atom"]) assert.equal((await get(h, p)).status, 404, p);
    const s = await h.enrol();
    assert.equal((await h.adm("GET", "status/incidents", { session: s })).status, 404);
    assert.equal(h.app.edge.enabled, false);
  } finally { await h.close(); }
});

test("ST-02 HTML, JSON and Atom answers: headers and content", async () => {
  const h = await start(ON);
  try {
    h.lock();
    const html = await get(h, "/status");
    assert.equal(html.status, 200);
    assert.match(html.headers.get("content-type"), /^text\/html/);
    assert.equal(html.headers.get("cache-control"), "public, max-age=30");
    const csp = html.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/); assert.ok(csp.includes(`style-src '${CSS_HASH}'`)); assert.doesNotMatch(csp, /script-src/);
    assert.doesNotMatch(html.text, /<script|src=|https?:\/\/(?!www\.w3)/i, "no script and no external asset");
    assert.match(html.text, /prefers-color-scheme:dark/); assert.match(html.text, /<html lang="en">/);
    assert.match(html.text, /All systems operational/);
    assert.match(html.text, /<caption/); assert.match(html.text, /scope="col"/);
    const j = await get(h, "/status.json");
    assert.equal(j.status, 200); assert.equal(j.headers.get("access-control-allow-origin"), "*"); assert.equal(j.headers.get("cache-control"), "public, max-age=30");
    const v = JSON.parse(j.text);
    assert.equal(v.status.state, "operational"); assert.equal(v.status.indicator, "none");
    assert.deepEqual(v.components.map(c => c.id), ["api", "push", "jobs"]);
    for (const c of v.components) { assert.ok("24h" in c.uptime && "7d" in c.uptime && "90d" in c.uptime); assert.equal(c.days, undefined); }
    const all = html.text + j.text;
    for (const secret of [TOKEN_A, h.dataDir, "libraries", "version", "127.0.0.1"]) assert.ok(!all.includes(secret), "nothing secret: " + secret);
    const a = await get(h, "/status/feed.atom");
    assert.equal(a.status, 200); assert.match(a.headers.get("content-type"), /^application\/atom\+xml/); assert.equal(a.headers.get("cache-control"), "public, max-age=300");
    assert.match(a.text, /^<\?xml version="1.0"/); assert.match(a.text, /<feed xmlns="http:\/\/www.w3.org\/2005\/Atom"><id>urn:uuid:[0-9a-f-]{36}<\/id>/);
    assert.equal((await get(h, "/status", { method: "POST" })).status, 405);
  } finally { await h.close(); }
});

test("ST-03 components follow readiness and job failures; e-mail only when configured", async () => {
  const h = await start(Object.assign({ TRELLIS_SYNC_SMTP_HOST: "mail.invalid", TRELLIS_SYNC_SMTP_FROM: "a@b.invalid" }, ON));
  try {
    let v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.components.find(c => c.id === "api").status, "major_outage", "no lock held: not ready");
    assert.ok(v.components.find(c => c.id === "email"), "e-mail listed with SMTP configured");
    h.lock();
    let jobs = { integrations: { fails: 3, lastOkAt: 0, lastRunAt: 1 } };
    h.app.edge.setJobSource(() => jobs);
    await h.app.edge.status.sample();
    v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.components.find(c => c.id === "api").status, "operational");
    assert.equal(v.components.find(c => c.id === "email").status, "degraded");
    assert.equal(v.components.find(c => c.id === "jobs").status, "degraded");
    assert.equal(v.status.state, "degraded");
    jobs = { integrations: { fails: 12 }, push_webhooks: { fails: 0 } };
    await h.app.edge.status.sample();
    v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.components.find(c => c.id === "jobs").status, "partial_outage");
    assert.equal(v.components.find(c => c.id === "push").status, "operational");
  } finally { await h.close(); }
});

test("ST-04 incident routes need a full administrator session; changes are audited", async () => {
  const h = await start(ON);
  try {
    const body = { title: "Sync slow", impact: "minor", components: ["api"], message: "Looking into it" };
    assert.equal((await h.adm("GET", "status/incidents")).status, 401, "no session");
    assert.equal((await h.adm("POST", "status/incidents", { body })).status, 401);
    assert.equal((await h.api("POST", "/admin/api/status/incidents", { body })).status, 401, "a library token is not an admin session");
    assert.equal((await h.adm("POST", "status/incidents", { body, session: "tads_" + "x".repeat(43) })).status, 401, "unknown session");
    const s = await h.enrol();
    const c = await h.adm("POST", "status/incidents", { body, session: s });
    assert.equal(c.status, 201, c.text);
    assert.equal((await h.adm("PATCH", "status/incidents/" + c.json.id, { body: { title: "x" } })).status, 401);
    assert.equal((await h.adm("DELETE", "status/incidents/" + c.json.id)).status, 401);
    assert.equal((await h.adm("POST", "status/incidents/" + c.json.id + "/updates", { body: { status: "resolved", message: "x" } })).status, 401);
    const ev = h.audit().filter(e => e.event.startsWith("status."));
    assert.equal(ev.length, 1); assert.equal(ev[0].event, "status.incident-create"); assert.match(ev[0].actor, /^admin:/);
  } finally { await h.close(); }
});

test("ST-05 incident and maintenance lifecycle", async () => {
  const h = await start(ON);
  try {
    h.lock();
    const s = await h.enrol();
    const mk = body => h.adm("POST", "status/incidents", { body, session: s });
    assert.equal((await mk({ title: "" })).status, 400, "title needed");
    assert.equal((await mk({ title: "x", impact: "huge" })).status, 400);
    assert.equal((await mk({ title: "x", status: "done" })).status, 400);
    assert.equal((await mk({ title: "x", kind: "maintenance", status: "scheduled" })).status, 400, "scheduled needs startsAt");
    assert.equal((await mk({ title: "x", components: "api" })).status, 400);
    const inc = await mk({ title: "Sync errors", impact: "major", components: ["api", "nope"], message: "Investigating" });
    assert.equal(inc.status, 201); assert.deepEqual(inc.json.componentStates, { api: "partial_outage" }, "unknown components dropped; major → partial outage");
    let v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.status.state, "partial_outage"); assert.equal(v.components[0].status, "partial_outage");
    assert.equal(v.incidents.length, 1); assert.equal(v.incidents[0].open, true);
    const p = await h.adm("PATCH", "status/incidents/" + inc.json.id, { body: { components: { api: "major_outage" } }, session: s });
    assert.equal(p.status, 200); assert.equal(JSON.parse((await get(h, "/status.json")).text).status.state, "major_outage");
    // a refused edit changes nothing, and a name every object inherits is no impact
    for (const more of [{ impact: "huge" }, { impact: "constructor" }, { startsAt: "never" }, { components: "api" }, { startsAt: "2026-12-02T00:00:00Z", endsAt: "2026-12-01T00:00:00Z" }]) {
      assert.equal((await h.adm("PATCH", "status/incidents/" + inc.json.id, { body: { title: "Half an edit", ...more }, session: s })).status, 400, JSON.stringify(more));
      const now = (await h.adm("GET", "status/incidents", { session: s })).json.incidents.find(x => x.id === inc.json.id);
      assert.equal(now.title, "Sync errors", JSON.stringify(more)); assert.equal(now.impact, "major"); assert.equal(now.startsAt, null);
    }
    assert.equal((await mk({ title: "x", impact: "constructor" })).status, 400);
    const u = await h.adm("POST", "status/incidents/" + inc.json.id + "/updates", { body: { status: "resolved", message: "Fixed" }, session: s });
    assert.equal(u.status, 200); assert.equal(u.json.open, false); assert.ok(u.json.resolvedAt);
    v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.status.state, "operational"); assert.equal(v.incidents[0].updates.length, 2, "still listed as a past incident");
    // maintenance: scheduled → running inside its window → completed
    const st = new Date(h.t.now + 3600e3).toISOString(), en = new Date(h.t.now + 7200e3).toISOString();
    const m = await mk({ kind: "maintenance", title: "Database upgrade", status: "scheduled", startsAt: st, endsAt: en, components: ["api"] });
    assert.equal(m.status, 201, m.text);
    v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.maintenance.length, 1); assert.equal(v.status.state, "operational", "not started yet");
    h.tick(3600e3 + 1000);
    v = JSON.parse((await get(h, "/status.json")).text);
    assert.equal(v.status.state, "maintenance"); assert.equal(v.components[0].status, "maintenance");
    assert.match((await get(h, "/status")).text, /Maintenance in progress/);
    await h.adm("POST", "status/incidents/" + m.json.id + "/updates", { body: { status: "completed", message: "Done" }, session: s });
    assert.equal(JSON.parse((await get(h, "/status.json")).text).status.state, "operational");
    assert.equal((await h.adm("PATCH", "status/incidents/" + m.json.id, { body: { endsAt: "2001-01-01T00:00:00Z" }, session: s })).status, 400, "end before start");
    const list = await h.adm("GET", "status/incidents", { session: s });
    assert.equal(list.json.incidents.length, 2);
    assert.equal((await h.adm("DELETE", "status/incidents/" + inc.json.id, { session: s })).status, 200);
    assert.equal((await h.adm("DELETE", "status/incidents/" + inc.json.id, { session: s })).status, 404);
    assert.equal((await h.adm("PATCH", "status/incidents/not-an-id", { body: {}, session: s })).status, 404);
    const big = await mk({ title: "t".repeat(500), message: "m".repeat(9000) });
    assert.equal(big.json.title.length, 200); assert.equal(big.json.updates[0].message.length, 5000);
    const ev = h.audit().map(e => e.event).filter(e => e.startsWith("status."));
    for (const e of ["status.incident-create", "status.incident-edit", "status.incident-update", "status.incident-delete"]) assert.ok(ev.includes(e), e);
    const r2 = await mk({ title: "Old one", message: "x" });
    await h.adm("POST", "status/incidents/" + r2.json.id + "/updates", { body: { status: "resolved", message: "Fixed" }, session: s });
    assert.ok(JSON.parse((await get(h, "/status.json")).text).incidents.some(e => e.id === r2.json.id));
    h.tick(15 * 86400e3);
    assert.ok(!JSON.parse((await get(h, "/status.json")).text).incidents.some(e => e.id === r2.json.id), "past incidents shown for 14 days");
  } finally { await h.close(); }
});

test("ST-06 incident text is escaped in HTML and Atom", async () => {
  const h = await start(ON);
  try {
    const s = await h.enrol();
    const evil = `<script>alert(1)</script><img src=x onerror=alert(2)>"'&`;
    const c = await h.adm("POST", "status/incidents", { body: { title: evil, message: evil + "\nline two" }, session: s });
    assert.equal(c.status, 201);
    const html = (await get(h, "/status")).text;
    assert.ok(!html.includes("<script>") && !html.includes("<img"), "no markup from incident text");
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt;&quot;&#39;&amp;"));
    const atom = (await get(h, "/status/feed.atom")).text;
    assert.ok(!atom.includes("<script>") && atom.includes("&lt;script&gt;"));
    assert.ok(atom.includes("&quot;&apos;&amp;"));
  } finally { await h.close(); }
});

test("ST-07 a different path; reserved and malformed paths refused", async () => {
  const h = await start(Object.assign({ TRELLIS_SYNC_STATUS_PATH: "/system/health-page", TRELLIS_SYNC_STATUS_TITLE: "Example <b>status</b>" }, ON));
  try {
    assert.equal((await get(h, "/status")).status, 404);
    const r = await get(h, "/system/health-page");
    assert.equal(r.status, 200); assert.match(r.text, /Example &lt;b&gt;status&lt;\/b&gt;/); assert.match(r.text, /href="\/system\/health-page\.json"/);
    assert.equal((await get(h, "/system/health-page.json")).status, 200);
    assert.equal((await get(h, "/system/health-page/feed.atom")).status, 200);
  } finally { await h.close(); }
  const env = p => ({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_STATUS_PATH: p });
  for (const bad of ["/v1/status", "/admin", "/p/x", "status", "/Status", "/a/b/c/d", "/../x", "/x?y"]) assert.throws(() => loadConfig(env(bad)), /TRELLIS_SYNC_STATUS_PATH/, bad);
  assert.equal(loadConfig(env("/status/")).statusPath, "/status");
});

test("ST-08 cluster nodes: ready state by node id, never an address", async () => {
  const ready = http.createServer((req, res) => { res.writeHead(req.url === "/ready" ? 200 : 404); res.end(); });
  await new Promise(r => ready.listen(0, "127.0.0.1", r));
  const up = `http://127.0.0.1:${ready.address().port}`;
  const map = { nodes: () => [{ id: "node-a", url: up, standby: null }, { id: "node-b", url: "http://127.0.0.1:1", standby: null }] };
  const st = createStatus({ config: { statusPath: "/status", statusTitle: "S" }, dataDir: require("node:os").tmpdir() + "/p-status-" + process.pid, probes: { api: async () => true, nodes: async () => {
    const H = require("../src/cluster/health").createHealth({ nodes: map.nodes }); await H.check(); return Object.entries(H.view()).map(([id, x]) => ({ id, ready: x.ready }));
  } } });
  try {
    const v = await st.view();
    assert.deepEqual(v.nodes.map(n => [n.id, n.ready]), [["node-a", true], ["node-b", false]]);
    assert.equal(v.status.state, "major_outage", "a node that is not ready counts");
    const out = JSON.stringify(v) + require("../src/edge-status").render(v);
    assert.ok(!out.includes("127.0.0.1") && !out.includes(String(ready.address().port)), "no address");
  } finally { ready.close(); require("node:fs").rmSync(require("node:os").tmpdir() + "/p-status-" + process.pid, { recursive: true, force: true }); }
});
