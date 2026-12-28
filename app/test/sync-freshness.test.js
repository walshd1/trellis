/* Freshness signals (js/sync/freshness.js SyncFresh.core; the keyring hook cfg.onFresh in js/sync/sync.js; the heartbeat batch
   in js/sync/sync-delta.js; docs/SECURITY-MODEL.md section 5 "Withholding and freezing"; CONTRACT.md "Freshness signals").
     SFR-01 evidence counts only when authenticated: a sealed envelope (v2) and a sealed batch give the writer's mark; a plain
            snapshot, a mark that names another writer than its envelope, a broken mark or this device's own copy give none
     SFR-02 relayed counters (another device's sealed mark) are kept as relayed, never override newer direct evidence, and a
            counter from more than a day in the future is refused
     SFR-03 the server's claims (GET /v1/devices) are kept apart from the evidence, aged against the list's own entry for this
            device (no trust in the server's clock), and mapped to devices only through their sealed marks
     SFR-04 heartbeat cadence: due after a third of the threshold (at most 12 h) without an acknowledged write; the delta engine
            seals one empty batch then (once per sync), none while not due; the batch merges nothing (no records, no conflicts)
            and the other device takes it as evidence
     SFR-05 mismatch: the server says a device synced recently while nothing authenticated came from it for longer than the
            threshold → "silent"; inside the threshold, or a device the server also reports idle → nothing; dismissing hides
            that incident only (a later one shows again)
     SFR-06 freeze without server claims: a device that beat regularly stays at one counter while this device synced 3+ times
            over half the threshold → "frozen"; an irregular device, or too few syncs → nothing
     SFR-07 own writes not reflected: another device's sealed mark says it pulled well after one of this device's acknowledged
            writes but holds an older counter for it → "own"; a pull before the write (plus the margin) → nothing
     SFR-08 end to end through the keyring and the real sync server: snapshot exchanges carry the marks, a third device learns of
            the first through the second's relayed counters, and a server that keeps serving an old copy is caught (own)
   Run: node app/test/sync-freshness.test.js */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const F = require("../js/sync/freshness.js").core;
const TS = require("../js/sync/sync.js");
const SM = require("../lib/sync-merge.js");
const C = require("../js/sync/crdt.js");
const H = require("../lib/hlc.js");
const DS = require("../js/sync/sync-delta.js");
const SERVER = path.join(__dirname, "..", "..", "server");
const hasServer = fs.existsSync(path.join(SERVER, "src", "app.js")) && fs.existsSync(path.join(SERVER, "vendor", "sync-delta.js"));
const TOKEN = "freshness-token-0123456789abcdefgh";
const SALT = "c2FsdC1mb3ItdGVzdHMtMTI=";
const COLLS = ["tasks", "projects", "pages"];
const DAY = 864e5, HOUR = 36e5;
let KEY = null;
let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

/** A device's freshness state wired to a keyring (what SyncFresh.hook does in the page), with its own clock. */
function fresh(id, o = {}) {
  const D = { id, me: { id, srv: o.srv || "", name: o.name || id }, st: F.norm(null), now: o.now || Date.now(), T: o.T || 3 * DAY };
  D.hook = (kind, info) => {
    if (kind === "seal") return F.seal(D.st, D.me, D.now).fr;
    if (kind === "ack") { F.ack(D.st, D.now); return undefined; }
    if (kind === "due") return F.beatDue(D.st, D.T, D.now);
    if (kind === "open") { F.take(D.st, D.me, info, D.now); return undefined; }
    return undefined;
  };
  D.ring = TS.Keyring({ on: true, salt: SALT, iterations: TS.ENC_ITER, seenV2: false, onFresh: D.hook }); D.ring.setKey(SALT, KEY);
  D.assess = (x = {}) => F.assess(D.st, Object.assign({ me: D.me, T: D.T, now: D.now, e2e: true }, x));
  return D;
}

ok("SFR-01 evidence counts only when authenticated (sealed envelope or batch), never from plain data or a mismatched mark", async () => {
  const A = fresh("devA", { srv: "srvA" }), B = fresh("devB");
  const env = await A.ring.encode(JSON.stringify({ format: "trellis-sync", version: 1, tasks: {} }), { deviceId: "devA", savedAt: A.now });
  assert.ok(JSON.parse(env).data && !/devA|srvA/.test(env), "the mark travels sealed (no device id in the clear)");
  await B.ring.decode(env);
  assert.ok(B.st.ev.devA && B.st.ev.devA.via === "d" && B.st.ev.devA.s === "srvA" && B.st.ev.devA.c >= A.now, "B holds A's direct, authenticated mark with its server id");
  // a plain snapshot, as a server could write one: refused while encryption is on, and never evidence
  const B2 = fresh("devB2");
  await assert.rejects(B2.ring.decode(JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "devA", savedAt: Date.now(), tasks: {} })), e => e.code === "plaintext_rejected");
  assert.deepStrictEqual(B2.st.ev, {}, "a plain snapshot gives no evidence");
  // with encryption off, a plain snapshot opens but the keyring's hook is never asked
  const off = TS.Keyring({ on: false, onFresh: B2.hook }); await off.decode(JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "devA", savedAt: Date.now() }));
  assert.deepStrictEqual(B2.st.ev, {}, "nothing from an unencrypted library");
  // a mark naming another writer than the envelope's sealed deviceId, a broken mark, this device's own copy
  const st = F.norm(null), me = { id: "devB" };
  assert.strictEqual(F.take(st, me, { deviceId: "devA", ctr: 5, fr: { v: 1, d: "devC", c: 9, k: { devD: 7 } } }, 10), true);
  assert.ok(st.ev.devA && st.ev.devA.c === 5 && !st.ev.devC && !st.ev.devD, "the mismatched mark is dropped (only the envelope's own counter counts)");
  assert.strictEqual(F.take(st, me, { fr: { v: 2, d: "devE", c: 9 } }, 10), false, "an unknown mark version");
  assert.strictEqual(F.take(st, me, { fr: { v: 1, d: "bad id!", c: 9 } }, 10), false, "a malformed device id");
  assert.strictEqual(F.take(st, me, { deviceId: "devB", ctr: 99 }, 10), false, "this device's own copy");
  // a sealed batch
  const A3 = fresh("devA3"), B3 = fresh("devB3");
  const bt = await A3.ring.sealBatch(JSON.stringify({ recs: [], settings: {} }), { node: "n1", vector: {} });
  await B3.ring.openBatch(bt, 0, 0);
  assert.ok(B3.st.ev.devA3 && B3.st.ev.devA3.via === "d", "a sealed batch's mark is direct evidence of its writer");
  const tampered = Object.assign({}, bt, { data: bt.data.slice(0, -4) + "AAAA" });
  const B4 = fresh("devB4"); await assert.rejects(B4.ring.openBatch(tampered, 0, 0)); assert.deepStrictEqual(B4.st.ev, {}, "a tampered batch gives nothing");
});

ok("SFR-02 relayed counters stay relayed, never override newer direct evidence; far-future counters are refused", () => {
  const st = F.norm(null), me = { id: "me" }, now = 1e12;
  F.take(st, me, { fr: { v: 1, d: "x", c: now - 5000, k: { y: now - 100, me: now - 50 } } }, now);
  assert.strictEqual(st.ev.y.via, "r"); assert.strictEqual(st.ev.y.c, now - 100);
  assert.ok(!st.ev.me, "this device's own counter is not stored as evidence");
  F.take(st, me, { fr: { v: 1, d: "y", c: now - 10, k: {} } }, now);
  assert.strictEqual(st.ev.y.via, "d", "newer direct evidence replaces it");
  F.take(st, me, { fr: { v: 1, d: "x", c: now - 4000, k: { y: now - 1000 } } }, now);
  assert.strictEqual(st.ev.y.c, now - 10, "an older relayed counter does not move it back"); assert.strictEqual(st.ev.y.via, "d");
  assert.strictEqual(F.bump(st, "z", now + 2 * DAY, "d", now), false, "a counter two days ahead is refused");
  const s2 = F.seal(st, me, now); assert.ok(s2.fr.k.x && s2.fr.k.y && !s2.fr.k.me && Object.keys(s2.fr.k).length <= 32, "this device relays what it holds");
});

ok("SFR-03 server claims are kept apart, aged against the list's own entry for this device, mapped only by sealed marks", () => {
  const st = F.norm(null), me = { id: "me", srv: "sMe" }, now = 2e12;
  const iso = t => new Date(t).toISOString();
  const srvNow = 5e11; // the server's clock is far off; only ages count
  F.server(st, [{ id: "sMe", name: "Me", current: true, lastSeenAt: iso(srvNow) }, { id: "sX", name: "Laptop", lastSeenAt: iso(srvNow - HOUR), createdAt: iso(srvNow - 30 * DAY) }, { id: "sY", name: "Phone", lastSeenAt: iso(srvNow - 2 * HOUR) }], now);
  assert.deepStrictEqual(st.ev, {}, "the server's list adds no evidence");
  assert.strictEqual(st.srv.list.find(d => d.id === "sX").seen, now - HOUR, "claims are in this device's time");
  F.take(st, me, { fr: { v: 1, d: "devX", s: "sX", c: now - 2 * HOUR, k: {} } }, now);
  const A = F.assess(st, { me, T: 3 * DAY, now, e2e: true });
  const x = A.rows.find(r => r.srv === "sX"), y = A.rows.find(r => r.srv === "sY");
  assert.ok(x.id === "devX" && x.auth === now - 2 * HOUR && x.claim === now - HOUR, "the laptop: its authenticated write and the server's claim, separately");
  assert.ok(y.id === "" && y.auth === 0 && y.claim === now - 2 * HOUR, "the phone: a claim only, no authenticated write");
  assert.ok(!A.rows.some(r => r.srv === "sMe"), "this device is not listed");
  const P = F.assess(st, { me, T: 3 * DAY, now, e2e: false, plainDevs: [{ deviceId: "devZ", deviceName: "Old", savedAt: now - DAY }] });
  assert.strictEqual(P.incidents.length, 0, "no warnings without end-to-end encryption"); assert.strictEqual(P.rows.find(r => r.id === "devZ").plainAt, now - DAY, "the plain write time is shown as the server's word");
});

ok("SFR-04 heartbeat cadence: due after T/3 (at most 12 h) without an acknowledged write", () => {
  const T = 3 * DAY, st = F.norm(null), me = { id: "me" }; let now = 1e12;
  assert.strictEqual(F.beatEvery(T), 12 * HOUR); assert.strictEqual(F.beatEvery(60000), 20000);
  assert.strictEqual(F.beatDue(st, T, now), true, "due before the first write");
  F.seal(st, me, now); assert.strictEqual(F.beatDue(st, T, now), true, "a sealed but unacknowledged write is not enough");
  F.ack(st, now); assert.strictEqual(F.beatDue(st, T, now + 11 * HOUR), false, "not due 11 h after an acknowledged write");
  assert.strictEqual(F.beatDue(st, T, now + 12 * HOUR), true, "due after 12 h");
  const a = F.seal(st, me, now).fr.c, b = F.seal(st, me, now).fr.c; assert.ok(b > a, "the counter moves on even within one millisecond");
});

ok("SFR-05 mismatch: server says recently synced, nothing authenticated for longer than the threshold → silent; dismiss per incident", () => {
  const T = 3 * DAY, me = { id: "me", srv: "sMe" }; const now = 1e12;
  const mk = (authAge, seenAge) => { const st = F.norm(null); st.since = now - 30 * DAY; F.take(st, me, { fr: { v: 1, d: "devX", s: "sX", c: now - authAge, k: {} } }, now - authAge); F.server(st, [{ id: "sMe", current: true, lastSeenAt: new Date(now).toISOString() }, { id: "sX", name: "Laptop", lastSeenAt: new Date(now - seenAge).toISOString() }], now); return st; };
  let st = mk(4 * DAY, HOUR); let A = F.assess(st, { me, T, now, e2e: true });
  assert.strictEqual(A.incidents.length, 1); assert.strictEqual(A.incidents[0].kind, "silent"); assert.strictEqual(A.incidents[0].name, "Laptop");
  assert.strictEqual(F.assess(mk(2 * DAY, HOUR), { me, T, now, e2e: true }).incidents.length, 0, "within the threshold: nothing");
  assert.strictEqual(F.assess(mk(10 * DAY, 4 * DAY), { me, T, now, e2e: true }).incidents.length, 0, "the server also reports it idle (switched off): nothing");
  assert.strictEqual(F.assess(mk(4 * DAY, HOUR), { me, T: 7 * DAY, now, e2e: true }).incidents.length, 0, "a longer threshold: nothing yet");
  st.dismissed[A.incidents[0].id] = now; assert.strictEqual(F.assess(st, { me, T, now, e2e: true }).incidents.length, 0, "dismissed");
  F.take(st, me, { fr: { v: 1, d: "devX", s: "sX", c: now - 3.5 * DAY, k: {} } }, now);
  A = F.assess(st, { me, T, now, e2e: true }); assert.strictEqual(A.incidents.length, 1, "a new incident (new evidence, still stale) shows again");
  F.take(st, me, { fr: { v: 1, d: "devX", s: "sX", c: now - HOUR, k: {} } }, now);
  assert.strictEqual(F.assess(st, { me, T, now, e2e: true }).incidents.length, 0, "resolved by a fresh authenticated write");
  // a device the server lists but that never wrote a mark: only once both it and this device's tracking are older than T
  const st2 = F.norm(null); st2.since = now - 10 * DAY; F.server(st2, [{ id: "sMe", current: true, lastSeenAt: new Date(now).toISOString() }, { id: "sQ", name: "Tablet", lastSeenAt: new Date(now - HOUR).toISOString(), createdAt: new Date(now - 9 * DAY).toISOString() }], now);
  assert.strictEqual(F.assess(st2, { me, T, now, e2e: true }).incidents.length, 1, "an old device with no authenticated write ever");
  st2.since = now - DAY; assert.strictEqual(F.assess(st2, { me, T, now, e2e: true }).incidents.length, 0, "not while this device has tracked for less than T");
});

ok("SFR-06 freeze without server claims: a regular device stays at one counter while this one keeps syncing → frozen", () => {
  const T = 3 * DAY, me = { id: "me" }, t0 = 1e12;
  const st = F.norm(null);
  [0, 6, 12, 18].forEach(h => F.take(st, me, { fr: { v: 1, d: "devX", n: "Laptop", c: t0 + h * HOUR, k: {} } }, t0 + h * HOUR));
  const last = t0 + 18 * HOUR; let now = last + 4 * DAY;
  assert.strictEqual(F.assess(st, { me, T, now, e2e: true }).incidents.length, 0, "no syncs since: nothing");
  [1, 2, 3, 4].forEach(d => F.synced(st, last + d * DAY - HOUR));
  const A = F.assess(st, { me, T, now, e2e: true }); assert.strictEqual(A.incidents.length, 1); assert.strictEqual(A.incidents[0].kind, "frozen"); assert.strictEqual(A.incidents[0].syncs, 4);
  const st2 = F.norm(null); [0, 2].forEach(d => F.take(st2, me, { fr: { v: 1, d: "devY", c: t0 + d * DAY, k: {} } }, t0 + d * DAY));
  [3, 4, 5, 6].forEach(d => F.synced(st2, t0 + d * DAY)); now = t0 + 6 * DAY;
  assert.strictEqual(F.assess(st2, { me, T, now, e2e: true }).incidents.length, 0, "a device seen only every two days (no regular heartbeat): nothing");
  const st3 = F.norm(null); st3.srv = { at: now, list: [] };
  [0, 6, 12].forEach(h => F.take(st3, me, { fr: { v: 1, d: "devZ", c: t0 + h * HOUR, k: {} } }, t0 + h * HOUR)); [1, 2, 3, 4].forEach(d => F.synced(st3, t0 + d * DAY));
  assert.strictEqual(F.assess(st3, { me, T, now: t0 + 5 * DAY, e2e: true }).incidents.length, 0, "with a fresh server list the claim rule decides (no claim: off)");
});

ok("SFR-07 own writes not reflected: another device pulled after an acknowledged write but lacks it → own", () => {
  const T = 3 * DAY, me = { id: "me" }; const t0 = 1e12; const st = F.norm(null);
  const w1 = F.seal(st, me, t0).fr.c; F.ack(st, t0);
  const w2 = F.seal(st, me, t0 + DAY).fr.c; F.ack(st, t0 + DAY);
  F.take(st, me, { fr: { v: 1, d: "devX", n: "Laptop", c: t0 + DAY + 10 * 60000, p: t0 + DAY + 5 * 60000, k: { me: w1 } } }, t0 + DAY + 20 * 60000);
  assert.strictEqual(F.assess(st, { me, T, now: t0 + DAY + HOUR, e2e: true }).incidents.length, 0, "it pulled within the margin after the write: nothing yet");
  F.take(st, me, { fr: { v: 1, d: "devX", n: "Laptop", c: t0 + DAY + 3 * HOUR, p: t0 + DAY + 2 * HOUR, k: { me: w1 } } }, t0 + DAY + 3 * HOUR);
  const A = F.assess(st, { me, T, now: t0 + DAY + 3 * HOUR, e2e: true });
  assert.strictEqual(A.incidents.length, 1); assert.strictEqual(A.incidents[0].kind, "own"); assert.strictEqual(A.incidents[0].name, "Laptop");
  F.take(st, me, { fr: { v: 1, d: "devX", c: t0 + DAY + 4 * HOUR, p: t0 + DAY + 4 * HOUR, k: { me: w2 } } }, t0 + DAY + 4 * HOUR);
  assert.strictEqual(F.assess(st, { me, T, now: t0 + DAY + 4 * HOUR, e2e: true }).incidents.length, 0, "it holds the write now: resolved");
});

/* ---------- with the real sync server ---------- */
async function server() {
  const { loadConfig } = require(path.join(SERVER, "src", "config.js")); const { createApp } = require(path.join(SERVER, "src", "app.js")); const { createLogger } = require(path.join(SERVER, "src", "log.js"));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshness-"));
  const app = createApp(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0" }), { logger: createLogger("silent") });
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, headers = {}) => { const res = await fetch(base + p, { method, headers: Object.assign({ Authorization: "Bearer " + TOKEN }, body !== undefined ? { "Content-Type": "application/json" } : {}, headers), body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; } return { status: res.status, json, text, etag: res.headers.get("etag") }; };
  return { base, call, close: async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** A device (as test/sync-delta-enc.test.js's) whose keyring is wired to its own freshness state. */
function device(srv, name, T = 3 * DAY) {
  delete require.cache[require.resolve("../js/core/store.js")]; const Store = require("../js/core/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name, hlcNode: H.newNode(() => Math.random()) }; const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; }, all: () => Object.assign({}, m) };
  const ops = new Map(); const crdt = C.create({ store: Store, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); crdt.install();
  const D = fresh(name, { T }); Object.assign(D, { name, Store, S, m, crdt, srv, sent: [], serve: null });
  D.now = 0; const clock = () => D.now || Date.now(); const h0 = D.hook; D.hook = (k, i) => { const keep = D.now; D.now = clock(); try { return h0(k, i); } finally { D.now = keep; } };
  D.ring.configure({ onFresh: D.hook });
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings });
  const build = () => { const r = SM.buildSnapshotFrom(state(), m, Date.now()); Object.assign(m, r.meta); return Object.assign(r.snapshot, { deviceId: name }); };
  const apply = (merged, base) => {
    const plan = SM.planApply(state(), merged, { base }); const out = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => out.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => out.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    if (Object.keys(plan.settings).length) out.push({ coll: "settings", patch: plan.settings });
    Store.applyRemote(out); Object.assign(m, SM.trackAfterApply(m, merged));
  };
  const client = {
    pull: async () => { if (D.serve) return D.serve(); const g = await srv.call("GET", "/v1/data"); return { snapshot: g.json, etag: g.etag }; },
    push: async (body, o = {}) => { if (D.serve) return { etag: "frozen" }; const r = await srv.call("PUT", "/v1/data" + (o.query ? "?" + o.query : ""), body, o.ifMatch ? { "If-Match": o.ifMatch } : {}); if (r.status !== 200) throw { status: r.status, body: r.json }; return Object.assign({}, r.json, { etag: r.etag }); },
  };
  D.snapSync = async () => { const local = build(); const r = await TS.runServerSync({ client, local, codec: D.ring }); apply(r.merged, local); };
  D.encSnapshot = async ({ force, vector, claim, node, key }) => { const local = build(); const r = await TS.runEncSnapshot({ client, local, vector, claim, force, node, key, codec: D.ring }); apply(r.merged, local); await crdt.oplog.compact(crdt.oplog.mark()); return r; };
  D.engine = () => DS.create({ store: Store, oplog: crdt.oplog, meta, node: crdt.node, key: "srv|" + srv.base, codec: D.ring, applyRemote: o => Store.applyRemote(o),
    request: async body => { if (body.batch) D.sent.push(body.batch); const r = await srv.call("POST", "/v1/delta", body); if (r.status !== 200) throw { status: r.status, body: r.json }; return { json: r.json, bytes: r.text.length, sent: JSON.stringify(body).length }; },
    snapshot: () => D.snapSync(), encSnapshot: o => D.encSnapshot(o), settings: () => S.settings, skip: () => [], enabled: () => crdt.enabled() });
  D.sync = async () => { D.sent = []; const r = await D.engine().sync(); F.synced(D.st, clock()); return r; };
  return D;
}

ok("SFR-04b the delta engine seals one empty heartbeat batch when due, none otherwise; it merges nothing and is evidence for the other device", async () => {
  if (!hasServer) { return skip("sync-freshness.test.js", "no server/ checkout"); }
  const srv = await server();
  try {
    const A = device(srv, "devA"), B = device(srv, "devB");
    A.Store.put("tasks", { id: "t1", title: "one" });
    for (let i = 0; i < 3; i++) { await A.sync(); await B.sync(); }
    assert.ok(B.Store.get("tasks", "t1"), "B has A's task");
    let r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(A.sent.length, 0, "nothing changed and the heartbeat is not due: no batch");
    A.now = Date.now() + 13 * HOUR; r = await A.sync();
    assert.strictEqual(A.sent.length, 1, "13 h later the idle device seals one batch (its heartbeat)"); assert.strictEqual(r.pushed, 1, "and the server stored it");
    const beatC = A.st.acks[A.st.acks.length - 1].c;
    r = await A.sync(); assert.strictEqual(A.sent.length, 0, "acknowledged: not due again at once");
    const before = JSON.stringify(B.Store.all("tasks"));
    r = await B.sync(); assert.strictEqual(r.mode, "delta");
    assert.strictEqual(JSON.stringify(B.Store.all("tasks")), before, "the heartbeat changes no record");
    assert.ok(B.st.ev.devA && B.st.ev.devA.c === beatC && B.st.ev.devA.via === "d", "B takes the heartbeat as A's authenticated write");
  } finally { await srv.close(); }
});

ok("SFR-08 snapshot exchanges carry the marks, a third device learns of the first by relay, a server serving an old copy is caught", async () => {
  if (!hasServer) { return skip("sync-freshness.test.js", "no server/ checkout"); }
  const srv = await server();
  try {
    const A = device(srv, "devA"), B = device(srv, "devB"), Cd = device(srv, "devC");
    A.Store.put("tasks", { id: "t1", title: "one" });
    await A.snapSync(); await B.snapSync(); await Cd.snapSync();
    assert.strictEqual(Cd.st.ev.devA && Cd.st.ev.devA.via, "r", "C never opened A's copy but holds A's counter, relayed in B's sealed mark");
    assert.ok(Cd.st.ev.devB && Cd.st.ev.devB.via === "d", "and B's own");
    // the server freezes: from now on it serves A the copy it holds now and drops A's uploads
    const g = await srv.call("GET", "/v1/data"); const frozen = { snapshot: g.json, etag: g.etag };
    A.serve = () => frozen;
    A.now = Date.now() + HOUR; await A.snapSync(); // A's write is "acknowledged" and silently dropped
    // B, an hour after that, pulls the real copy (without A's write) and writes its mark; A is shown it
    B.now = Date.now() + 3 * HOUR; await B.snapSync();
    const g2 = await srv.call("GET", "/v1/data"); A.serve = () => ({ snapshot: g2.json, etag: g2.etag });
    A.now = Date.now() + 4 * HOUR; await A.snapSync();
    const inc = A.assess({ now: A.now }).incidents;
    assert.ok(inc.some(i => i.kind === "own" && i.name === "devB"), "A sees its write never reached B: " + JSON.stringify(inc));
  } finally { await srv.close(); }
});

(async () => {
  KEY = await TS.deriveKey("correct horse battery staple", SALT, TS.ENC_ITER);
  for (const [name, fn] of tests) { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`sync-freshness.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
