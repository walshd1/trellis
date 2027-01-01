"use strict";
/* The reading ledger and its notices (src/access-watch.js, /v1/access; docs/ASSUMED-BREACH.md stages 1 to 3).

   AW-01  the thief's case: an API token used at home, then from another network to take the whole library: the owner's
          devices get "made", "new network" and "full copy" notices, and the audit log has them
   AW-02  the ledger and GET /v1/access hold counts and coarse networks only: no title, no secret, no full address; the
          route is for the library's own sign-in (API, capture tokens: 403)
   AW-03  a secret that reads far more than usual gives one notice a day; ordinary use gives none
   AW-04  a device, and a secret that can only add, give no network or copy notice; a second full copy is not told again
   AW-05  a secret known on five networks is taken as one that moves; at most ten notices an hour reach the devices
   AW-06  the ledger survives a restart, drops days older than 30, and a damaged file starts an empty one
   AW-07  the MCP connector and the calendar feed are counted like the REST API
   AW-08  the budget: a token that reads past it is paused (403 secret_paused on every route, MCP too), the owner is asked, a
          device goes on reading and saving; resume lets it read twice as much, revoke ends it
   AW-09  a read token can't take the whole library at once (snapshot, delta) without the library permission
   AW-10  a new token or MCP secret lasts 90 days unless its maker says otherwise (null: for good)
   AW-11  "Cut everything off": every secret refused, this device still syncs, the others signed out when asked; webhooks
          stop until the owner lets them go on
   AW-12  the counts never bring a deleted library's folder back, and are on disk once the server has closed
   Run: cd server && node --test test/access-watch.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");

const HOME = { "X-Forwarded-For": "198.51.100.7" }, AWAY = { "X-Forwarded-For": "203.0.113.9" };
const ns = require("node:crypto").createHash("sha256").update(TOKEN_A).digest("hex");
/** A server behind one trusted proxy, so a test can say where a request comes from. */
const start = (env = {}, opts) => startApp(Object.assign({ TRELLIS_SYNC_TRUST_PROXY: "1" }, env), opts);
/** The notices about secrets, oldest first, once n are there (the count follows the answer). */
async function notices(h, n, kind = null) {
  let list = [];
  for (let i = 0; i < 200; i++) { list = (await h.api("GET", "/v1/devices/activity")).json.activity.filter(e => (kind ? e.kind === kind : e.kind.startsWith("secret-"))); if (list.length >= n) return list; await new Promise(r => setTimeout(r, 10)); }
  assert.fail(`waited for ${n} notices, got ${JSON.stringify(list)}`);
}
/** Wait until the ledger has counted n requests of the secret id. */
async function counted(h, id, n) {
  for (let i = 0; i < 200; i++) { const s = (await h.api("GET", "/v1/access")).json.secrets.find(x => x.id === id); if (s && s.n >= n) return s; await new Promise(r => setTimeout(r, 10)); }
  assert.fail("not counted");
}
const makeToken = async (h, label = "Backup", extra = {}) => { const r = await h.api("POST", "/v1/api-tokens", { body: Object.assign({ label, scopes: ["read", "library"] }, extra) }); assert.equal(r.status, 201, r.text); return r.json; };
const putLibrary = async (h, n = 3) => { const r = await h.api("PUT", "/v1/data", { body: snap("dev1", Object.fromEntries(Array.from({ length: n }, (_, i) => ["t" + i, task("t" + i, "Plan the SECRETHOLIDAY " + i)]))) }); assert.equal(r.status, 200, r.text); return r; };

test("AW-01 a token taken to another network to copy the library: the owner is told", async () => {
  const h = await start();
  try {
    await putLibrary(h); const t = await makeToken(h);
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token, headers: HOME })).status, 200);
    await counted(h, t.id, 1);
    assert.equal((await h.api("GET", "/v1/data", { token: t.token, headers: AWAY })).status, 200);
    const list = await notices(h, 3);
    assert.deepEqual(list.map(e => e.kind).sort(), ["secret-copy", "secret-made", "secret-net"]);
    const net = list.find(e => e.kind === "secret-net"); assert.equal(net.net, "203.0.113.0/24"); assert.equal(net.name, "Backup"); assert.equal(net.secretId, t.id);
    assert.match(net.text, /"Backup" was used from a new network/);
    const audit = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"); for (const k of ["secret-net", "secret-copy"]) assert.ok(audit.includes(`"access.${k}"`), k);
    assert.ok(!audit.includes("203.0.113.9"), "coarse address only");
  } finally { await h.close(); }
});

test("AW-02 counts and coarse networks only, for the library's own sign-in", async () => {
  const h = await start();
  try {
    await putLibrary(h); const t = await makeToken(h); const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "Phone" } })).json;
    assert.ok((await h.api("GET", "/v1/data", { token: t.token, headers: AWAY })).text.includes("SECRETHOLIDAY"));
    const s = await counted(h, t.id, 1);
    assert.equal(s.f, 1); assert.ok(s.b > 200, "bytes sent: " + s.b); assert.equal(s.nets, 1); assert.equal(s.reads, true);
    await h.app.accessWatch.stop();
    const file = fs.readFileSync(path.join(h.app.store.nsDir(ns), "access.json"), "utf8");
    for (const no of ["SECRETHOLIDAY", t.token, "203.0.113.9", "Backup"]) assert.ok(!file.includes(no), no);
    assert.ok(file.includes("203.0.113.0/24"));
    for (const token of [t.token, cap.token]) assert.equal((await h.api("GET", "/v1/access", { token })).status, 403);
    assert.equal((await h.api("GET", "/v1/access", { token: null })).status, 401);
  } finally { await h.close(); }
});

test("AW-03 far more than usual: one notice a day", async () => {
  let at = Date.parse("2027-01-05T10:00:00Z"); const h = await start({ TRELLIS_SYNC_READ_NOTICE_MB: "1" }, { clock: () => new Date(at) });
  try {
    await putLibrary(h, 1500); const t = await makeToken(h); const size = (await h.api("GET", "/v1/tasks?limit=5", { token: t.token })).text.length; assert.ok(size > 0);
    await counted(h, t.id, 1); assert.equal((await notices(h, 1)).length, 1, "only the notice that it was made");
    const one = (await h.api("GET", "/v1/data", { token: t.token })).text.length; const times = Math.ceil(1048576 / one) + 2;
    for (let i = 0; i < times * 2; i++) await h.api("GET", "/v1/data", { token: t.token });
    await counted(h, t.id, times * 2 + 1);
    assert.equal((await notices(h, 1, "secret-heavy")).length, 1);
    at += 864e5; await h.api("GET", "/v1/tasks?limit=5", { token: t.token }); await counted(h, t.id, times * 2 + 2);
    assert.equal((await notices(h, 1, "secret-heavy")).length, 1, "a quiet day");
  } finally { await h.close(); }
});

test("AW-04 devices and secrets that only add are not told of; the second copy is not either", async () => {
  const h = await start();
  try {
    await putLibrary(h);
    const cred = "tdv_" + "a".repeat(43); await h.api("POST", "/v1/devices", { body: { id: "B".repeat(22), credential: cred, name: "Laptop", platform: "test" } });
    for (const headers of [HOME, AWAY]) assert.equal((await h.api("GET", "/v1/data", { token: cred, headers })).status, 200);
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "Phone" } })).json;
    for (const headers of [HOME, AWAY]) assert.ok((await h.api("POST", "/v1/capture", { token: cap.token, headers, body: { text: "milk" } })).status < 300);
    await counted(h, cap.id, 2);
    const t = await makeToken(h); for (let i = 0; i < 3; i++) await h.api("GET", "/v1/data", { token: t.token, headers: HOME });
    await counted(h, t.id, 3);
    assert.deepEqual((await notices(h, 3)).map(e => e.kind), ["secret-made", "secret-made", "secret-copy"]);
  } finally { await h.close(); }
});

test("AW-05 a secret that moves by nature goes quiet; ten notices an hour", async () => {
  let at = Date.parse("2027-01-05T10:00:00Z"); const h = await start({}, { clock: () => new Date(at) });
  try {
    const t = await makeToken(h);
    for (let i = 1; i <= 8; i++) { await h.api("GET", "/v1/tasks", { token: t.token, headers: { "X-Forwarded-For": `203.0.${i}.9` } }); await counted(h, t.id, i); at += 864e5; }
    assert.equal((await notices(h, 4, "secret-net")).length, 4, "the first is its own, four were new, then it is known to move");
    for (let i = 0; i < 15; i++) await makeToken(h, "T" + i);
    assert.equal((await notices(h, 11, "secret-made")).length, 11, "one before, ten in this hour");
    assert.equal(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split('"access.secret-made"').length - 1, 16, "the audit log has them all");
  } finally { await h.close(); }
});

test("AW-06 restart, old days, a damaged file", async () => {
  let at = Date.parse("2027-01-05T10:00:00Z"); const h = await start({}, { clock: () => new Date(at) });
  const again = async () => { await h.app.accessWatch.stop(); const app = createApp(h.config, { logger: createLogger("silent"), clock: () => new Date(at) }); return app.accessWatch.list(ns); };
  try {
    const t = await makeToken(h); await h.api("GET", "/v1/tasks", { token: t.token, headers: HOME }); await counted(h, t.id, 1);
    assert.equal((await again()).find(x => x.id === t.id).n, 1);
    const file = path.join(h.app.store.nsDir(ns), "access.json"), good = fs.readFileSync(file, "utf8");
    at += 31 * 864e5; assert.equal((await again()).find(x => x.id === t.id).n, 0, "31 days later");
    for (const bad of ["{", "[]", '{"v":1,"s":7}']) { fs.writeFileSync(file, bad); const s = (await again()).find(x => x.id === t.id); assert.equal(s && s.n, 0, bad); }
    assert.ok(good.length > 10);
  } finally { await h.close(); }
});

test("AW-07 MCP and the calendar feed are counted", async () => {
  const h = await start();
  try {
    await putLibrary(h); const key = (await h.api("POST", "/v1/mcp-keys", { body: { name: "Assistant" } })).json;
    const call = headers => h.api("POST", "/mcp", { token: key.token, headers: Object.assign({ Accept: "application/json, text/event-stream" }, headers), body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    assert.equal((await call(HOME)).status, 200); await counted(h, key.id, 1); await call(AWAY);
    const cal = new URL((await h.api("POST", "/v1/calendar-feed", { body: {} })).json.calendar.url).pathname;
    await h.api("GET", cal, { token: null, headers: HOME }); await notices(h, 3); await h.api("GET", cal, { token: null, headers: AWAY });
    assert.deepEqual((await notices(h, 2, "secret-net")).map(e => e.secret).sort(), ["calendar", "mcpkey"]);
  } finally { await h.close(); }
});

test("AW-08 past its budget a secret is paused; the owner's device is not", async () => {
  const h = await start({ TRELLIS_SYNC_READ_BUDGET_MB: "1", TRELLIS_SYNC_READ_NOTICE_MB: "0" });
  try {
    await putLibrary(h, 1500); const t = await makeToken(h); let r, n = 0;
    do { r = await h.api("GET", "/v1/data", { token: t.token }); } while (r.status === 200 && ++n < 40);
    assert.equal(r.status, 403); assert.equal(r.json.code, "secret_paused"); assert.ok(n >= 2 && n < 40, "answers before the pause: " + n); assert.ok(!r.text.includes("SECRETHOLIDAY"));
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 403);
    const [note] = await notices(h, 1, "secret-paused"); assert.equal(note.secretId, t.id); assert.match(note.text, /Was this you/);
    for (let i = 0; i < n + 3; i++) assert.equal((await h.api("GET", "/v1/data")).status, 200, "the library's own key");
    assert.equal((await putLibrary(h, 3)).status, 200);
    const list = (await h.api("GET", "/v1/access")).json.secrets; assert.ok(list.find(s => s.id === t.id).pausedAt);
    const act = (action, id = t.id) => h.api("POST", `/v1/access/api/${id}`, { body: { action } });
    assert.equal((await act("resume")).status, 200); await putLibrary(h, 1500);
    let again = 0; while (again < 60 && (await h.api("GET", "/v1/data", { token: t.token })).status === 200) again++;
    assert.ok(again > n, `it may read more now: ${again} after ${n}`);
    assert.equal((await act("revoke")).status, 200); assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 401);
    assert.equal((await act("resume")).status, 404); assert.equal((await act("steal")).status, 400);
    const key = (await h.api("POST", "/v1/mcp-keys", { body: { name: "Assistant" } })).json; await h.api("POST", `/v1/access/mcpkey/${key.id}`, { body: { action: "pause" } });
    const m = await h.api("POST", "/mcp", { token: key.token, headers: { Accept: "application/json, text/event-stream" }, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } }); assert.equal(m.status, 403);
  } finally { await h.close(); }
});

test("AW-09 reading is not copying: the library permission", async () => {
  const h = await start();
  try {
    await putLibrary(h); const t = await makeToken(h, "Reader", { scopes: ["read", "write"] });
    assert.equal((await h.api("GET", "/v1/tasks", { token: t.token })).status, 200);
    for (const [M, p, body] of [["GET", "/v1/data"], ["HEAD", "/v1/data"], ["PUT", "/v1/data", snap("x", {})], ["POST", "/v1/delta", { node: "n1", vector: {} }]]) assert.equal((await h.api(M, p, { token: t.token, body })).status, 403, M + p);
    const c = await makeToken(h, "Copier"); assert.equal((await h.api("GET", "/v1/data", { token: c.token })).status, 200);
  } finally { await h.close(); }
});

test("AW-10 new secrets expire unless their maker says otherwise", async () => {
  const at = Date.parse("2027-01-05T10:00:00Z"); const h = await start({}, { clock: () => new Date(at) });
  try {
    for (const [p, base] of [["/v1/api-tokens", { label: "x", scopes: ["read"] }], ["/v1/mcp-keys", { name: "x" }]]) {
      const exp = async more => (await h.api("POST", p, { body: Object.assign({}, base, more) })).json.expiresAt;
      assert.equal(await exp({}), new Date(at + 90 * 864e5).toISOString()); assert.equal(await exp({ expiresInDays: null }), null); assert.equal(await exp({ expiresInDays: 7 }), new Date(at + 7 * 864e5).toISOString());
    }
  } finally { await h.close(); }
});

test("AW-11 cut everything off", async () => {
  const calls = []; const hook = require("node:http").createServer((q, s) => { calls.push(q.url); q.resume(); s.end("ok"); }); await new Promise(r => hook.listen(0, "127.0.0.1", r));
  const h = await start({ TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  try {
    await putLibrary(h); const dev = async (c, name) => { const credential = "tdv_" + c.repeat(43); const r = await h.api("POST", "/v1/devices", { body: { id: c.repeat(22), credential, name, platform: "test" } }); assert.equal(r.status, 201, r.text); return credential; };
    const mine = await dev("A", "Laptop"), other = await dev("Q", "Old phone");
    const t = await makeToken(h), cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "Phone" } })).json, key = (await h.api("POST", "/v1/mcp-keys", { body: { name: "A" } })).json;
    const cal = new URL((await h.api("POST", "/v1/calendar-feed", { body: {} })).json.calendar.url).pathname;
    const set = await h.api("PUT", "/v1/hooks", { body: { outgoing: [{ url: `http://127.0.0.1:${hook.address().port}/h`, events: ["task.created"] }] } }); assert.ok(set.status < 300, set.text);
    await h.api("POST", "/v1/tasks", { token: mine, body: { title: "one" } }); await h.api("POST", "/v1/tasks", { token: mine, body: { title: "two" } }); for (let i = 0; i < 200 && calls.length < 2; i++) await new Promise(r => setTimeout(r, 10)); const before = calls.length; assert.equal(before, 2, "the webhook works");
    assert.equal((await h.api("POST", "/v1/access/cut-off", { token: t.token, body: {} })).status, 403);
    const r = await h.api("POST", "/v1/access/cut-off", { token: mine, body: { devices: true } });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.revoked, { api: 1, mcpkey: 1, calendar: 1, capture: 1 }); assert.equal(r.json.devices, 1);
    for (const token of [t.token, cap.token, other]) assert.equal((await h.api("GET", "/v1/tasks", { token })).status, 401);
    assert.equal((await h.api("GET", cal, { token: null })).status, 404); assert.equal((await h.api("POST", "/mcp", { token: key.token, body: {} })).status, 401);
    assert.equal((await h.api("GET", "/v1/data", { token: mine })).status, 200); assert.equal((await h.api("POST", "/v1/tasks", { token: mine, body: { title: "three" } })).status, 201);
    await h.app.pushHooks.idle(); // the event of "three" is queued after the answer: without this wait both checks could run before it was
    await h.app.pushHooks.tick(); assert.equal(calls.length, before, "nothing sent out"); assert.equal((await h.app.pushHooks.load(ns)).hooks.queue.length, 1, "held back, not lost");
    const a = (await h.api("GET", "/v1/access", { token: mine })).json; assert.deepEqual([a.secrets.length, a.outgoingPaused], [0, true]);
    assert.equal((await notices(h, 1, "secret-cut"))[0].byName, "Laptop");
    assert.equal((await h.api("POST", "/v1/access/outgoing", { token: mine, body: {} })).status, 200); await h.app.pushHooks.tick(); assert.ok(calls.length > before, "sent again");
  } finally { await h.close(); await new Promise(r => hook.close(r)); }
});

test("AW-12 a deleted library stays deleted, and nothing is written once the server has closed", async () => {
  const h = await start(), dir = h.app.store.nsDir(ns); let shut = false;
  try {
    await putLibrary(h); const t = await makeToken(h); await h.api("GET", "/v1/tasks", { token: t.token, headers: HOME }); await counted(h, t.id, 1);
    fs.rmSync(dir, { recursive: true }); await h.app.accessWatch.stop(); assert.equal(fs.existsSync(dir), false, "the counts did not bring its folder back");
    await putLibrary(h); await h.api("GET", "/v1/tasks", { token: t.token, headers: HOME }); await counted(h, t.id, 1);
    await new Promise(r => h.app.server.close(r)); shut = true;
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, "access.json"), "utf8")).s["api:" + t.id], "the last counts are on disk when close() calls back"); assert.ok(!fs.readdirSync(dir).some(f => f.endsWith(".tmp")));
  } finally { if (shut) fs.rmSync(h.dataDir, { recursive: true, force: true }); else await h.close(); }
});
