/* End-to-end encrypted shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; CONTRACT.md "End-to-end encrypted spaces";
   js/spaces-e2e.js with js/sync-delta.js encSync, js/sync.js envelope v4, lib/roster.js, js/identity.js; server/src/space-e2e.js)
   against the real sync server with TRELLIS_SYNC_SPACES=1, with a hostile server simulated by changing its answers on the
   way to the device (as sync-delta-enc.test.js DE-01…11 does).
     E2E-01 members converge through sealed v4 batches and snapshots; the server holds no readable title in data.json,
            delta.json, roster.json or comments.json; every stored envelope is v4 and signed by a roster kid
     E2E-02 a hostile server adds a member: a forged add (its own key) in the roster is ignored; another genesis is refused;
            a fake "link member" without a join proof is never given the key; a batch it injects under its own key is refused
     E2E-03 replays, gaps, withheld and moved batches are refused (replay, gap, withheld, tampered), per channel
     E2E-04 swapped wraps: a key wrap the server made (to this device's public key) is never opened; the signed wrap is used
     E2E-05 removal: remove + rotate; the removed member has no epoch-2 wrap, cannot open an epoch-2 batch the server hands it,
            and its token is refused; the others go on under epoch 2 and converge
     E2E-06 cutoff: a batch the removed member seals after its cutoff (under the old key it still holds) is skipped (content
            dropped, position taken), and later batches still arrive
     E2E-07 comments: a commenter's sealed comment op is applied by everyone; a forged field change, a comment of someone else,
            a batch from the commenter (skipped: not_editor) and a replayed op are all ignored or refused
     E2E-08 link invites: the joiner opens the key from the link, proves it, reads at once, and writes once an admin's device
            has added it (automatically, after checking the proof)
     E2E-09 sealed live messages: round trip; replay, a 30 s old message, an unsigned or viewer's op, tampering refused
     E2E-10 snapshots: a rolled-back snapshot and one signed by a removed member are refused; viewers sync read-only
   Run: node app/test/spaces-e2e.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const SM = require("../lib/sync-merge.js");
const C = require("../js/crdt.js");
const H = require("../lib/hlc.js");
const DS = require("../js/sync-delta.js");
const TS = require("../js/sync.js");
const ID = require("../js/identity.js");
const R = require("../lib/roster.js");
const E2E = require("../js/spaces-e2e.js");
const SERVER = path.join(__dirname, "..", "..", "server");
const has = fs.existsSync(path.join(SERVER, "src", "space-e2e.js")) && fs.existsSync(path.join(SERVER, "vendor", "roster.js"));
const TOKEN = "spaces-e2e-token-0123456789abcdefgh";
const COLLS = ["tasks", "projects", "pages"];
const clone = o => JSON.parse(JSON.stringify(o));
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
async function server() {
  const { loadConfig } = require(path.join(SERVER, "src", "config.js")); const { createApp } = require(path.join(SERVER, "src", "app.js")); const { createLogger } = require(path.join(SERVER, "src", "log.js"));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spaces-e2e-"));
  const app = createApp(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }), { logger: createLogger("silent") });
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, token, headers = {}) => { const res = await fetch(base + p, { method, headers: Object.assign(token ? { Authorization: "Bearer " + token } : {}, body !== undefined ? { "Content-Type": "application/json" } : {}, headers), body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; } return { status: res.status, json, text, etag: res.headers.get("etag") }; };
  return { base, call, dataDir, close: async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

/** A member device: its own store, op log, identity, and the space's E2E handle; hooks rewrite the server's answers. */
function device(srv, name, o = {}) {
  delete require.cache[require.resolve("../js/store.js")]; const Store = require("../js/store.js");
  const S = { settings: {} }; Store.bind(() => S); Store.expose(S); COLLS.forEach(c => Store.commitAtLoad(c));
  const m = { deviceId: name, hlcNode: H.newNode(() => Math.random()) };
  const meta = { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; }, all: () => Object.assign({}, m) };
  Store.on("change", cs => cs.ops.forEach(op => { if (op.kind === "delete" && op.coll !== "settings") { const tb = Object.assign({}, m.tombstones || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || Date.now()); m.tombstones = tb; } }), Store.PRIO.PERSIST);
  const ops = new Map(); const crdt = C.create({ store: Store, meta, backend: () => ({ putOps: es => es.forEach(e => ops.set(e.id, e)), delOps: ids => ids.forEach(id => ops.delete(id)), readOps: async () => [...ops.values()] }) }); crdt.install();
  const ident = ID.create({ store: ID.memoryStore() });
  const em = {}; const emeta = { get: (k, d) => (k in em ? em[k] : d), set: (k, v) => { em[k] = v; } };
  const D = { name, Store, S, m, meta, crdt, ident, em, srv, hook: null, apiHook: null, token: null, spaceId: null, memberId: null, role: o.role || "editor" };
  D.api = async (method, p, body) => {
    const r = await srv.call(method, p, body, D.token);
    if (r.status >= 300) throw { status: r.status, body: r.json, message: r.text };
    return D.apiHook ? (await D.apiHook(method, p, r.json)) || r.json : r.json;
  };
  D.attach = (spaceId, memberId, token, genesis) => {
    D.spaceId = spaceId; D.memberId = memberId; D.token = token;
    if (genesis) em.genesis = genesis;
    D.e2e = E2E.create({ spaceId, memberId, node: crdt.node, identity: ident, api: D.api, meta: emeta, role: () => D.role, Sync: TS, Roster: R });
    return D.e2e;
  };
  const state = () => ({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: {} });
  const build = () => { const r = SM.buildSnapshotFrom(state(), m, Date.now()); Object.assign(m, r.meta); return r.snapshot; };
  const apply = (merged, base) => {
    const plan = SM.planApply(state(), merged, { base, skip: SM.SYNC_KEYS.slice() }); const out = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => out.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => out.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    Store.applyRemote(out); Object.assign(m, SM.trackAfterApply(m, merged));
  };
  D.readOnly = () => !["owner", "admin", "editor"].includes(D.role);
  D.client = () => ({
    pull: async () => { const g = await srv.call("GET", "/v1/data", undefined, D.token); if (g.status !== 200) throw { status: g.status, body: g.json }; let snap = g.json; if (D.snapHook) snap = D.snapHook(snap) || snap; return { snapshot: snap, etag: g.etag }; },
    push: async (body, op = {}) => { const r = await srv.call("PUT", "/v1/data" + (op.query ? "?" + op.query : ""), body, D.token, op.ifMatch ? { "If-Match": op.ifMatch } : {}); if (r.status !== 200) throw { status: r.status, body: r.json }; return Object.assign({}, r.json, { etag: r.etag }); },
  });
  D.probe = async () => { const p = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: crdt.node }, D.token); return p.json && p.json.epoch; };
  D.engine = () => {
    const ro = D.readOnly(); const codec = D.e2e.codec({ readOnly: ro }); const client = D.client(); D.codec = codec;
    return DS.create({ store: Store, oplog: crdt.oplog, meta, node: crdt.node, key: "space|" + D.spaceId, codec, applyRemote: x => Store.applyRemote(x),
      request: async body => { const r = await srv.call("POST", "/v1/delta", body, D.token); if (r.status !== 200) throw { status: r.status, body: r.json }; let json = r.json; if (D.hook) json = await D.hook(json, body) || json; return { json, bytes: r.text.length, sent: JSON.stringify(body).length }; },
      snapshot: () => { throw new Error("no plain snapshot path in an e2e space"); },
      encSnapshot: async x => { const local = build(); const r = await E2E.runSnapshot(TS, { client, local, opts: x, codec, readOnly: ro, probe: D.probe, reseal: D.role === "owner" || D.role === "admin" }); apply(r.merged, local); await crdt.oplog.compact(crdt.oplog.mark()); return r; },
      settings: () => ({}), skip: () => SM.SYNC_KEYS.slice(), enabled: () => crdt.enabled() });
  };
  D.sync = async () => { await D.e2e.refresh(true); return D.engine().sync(); };
  D.put = (coll, rec) => Store.put(coll, rec);
  D.edit = (coll, id, f) => { const r = Store.get(coll, id); f(r); Store.put(coll, r); };
  D.records = () => { const o = {}; COLLS.forEach(c => { o[c] = clone(Store.all(c)); Object.values(o[c]).forEach(r => { delete r._clk; }); }); return o; };
  return D;
}
const same = (devs, msg) => { const ref = stable(devs[0].records()); devs.forEach(D => assert.strictEqual(stable(D.records()), ref, `${msg}: ${D.name} holds ${devs[0].name}'s records`)); };
const rejects = async (p, code, msg) => { let e = null; try { await p; } catch (x) { e = x; } assert.ok(e && e.code === code, `${msg}: expected code ${code}, got ${e ? e.code || e.message : "no error"}`); };
const settle = async devs => { for (let i = 0; i < 3; i++) for (const D of devs) await D.sync(); };

/** The owner makes an e2e space and starts its roster; members join through approve-mode invites and are let in. */
async function makeSpace(srv) {
  const O = device(srv, "Owner", { role: "owner" });
  const me = await O.ident.get();
  const r = await srv.call("POST", "/v1/spaces", { name: "Sealed team", node: O.crdt.node, memberName: "Olive", e2e: true, signPub: me.signPub, dhPub: me.dhPub }, TOKEN);
  assert.strictEqual(r.status, 201, r.text);
  O.attach(r.json.spaceId, r.json.memberId, r.json.token);
  await O.e2e.genesis("Sealed team");
  return O;
}
async function invite(O, role, mode = "approve", extra = {}) { const r = await O.srv.call("POST", `/v1/spaces/${O.spaceId}/invites`, Object.assign({ role, mode }, extra), O.token); assert.strictEqual(r.status, 201, r.text); return r.json; }
async function join(O, name, role) {
  const D = device(O.srv, name, { role });
  const inv = await invite(O, role); const me = await D.ident.get();
  const j = await O.srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name, node: D.crdt.node, signPub: me.signPub, dhPub: me.dhPub });
  assert.strictEqual(j.status, 201, j.text); assert.strictEqual(j.json.status, "pending");
  D.attach(O.spaceId, j.json.memberId, j.json.token, O.em.genesis); // the genesis id travels in the invite link
  const v = await O.api("GET", `/v1/spaces/${O.spaceId}`);
  const p = v.pending.find(x => x.id === j.json.memberId); assert.strictEqual(p.kid, me.kid, "the admin sees the joiner's key fingerprint");
  await O.e2e.add(p, role);
  return D;
}
const nsDir = (srv, id) => path.join(srv.dataDir, require("node:crypto").createHash("sha256").update("space:" + id).digest("hex"));
/** An attacker's device key and a signer for it. */
async function attacker() { const a = ID.create({ store: ID.memoryStore() }); return { id: a, me: await a.get(), signer: await a.signer() }; }

let n = 0; const tests = [];
const ok = (name, fn) => tests.push([name, fn]);

ok("E2E-01 members converge through sealed v4 batches and snapshots; the server holds nothing readable", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    for (let i = 0; i < 20; i++) O.put("tasks", { id: "t" + i, title: "Secret plan " + i, notes: "classified ".repeat(10) });
    let r = await O.sync(); assert.strictEqual(r.enc, true);
    await settle([O, A, B]); same([O, A, B], "after the first syncs");
    assert.strictEqual(A.Store.get("tasks", "t7").title, "Secret plan 7");
    A.edit("tasks", "t7", t => { t.title = "Secret plan 7 (edited)"; });
    r = await A.sync(); assert.strictEqual(r.mode, "delta"); assert.strictEqual(r.pushed, 1, "one sealed batch");
    B.edit("tasks", "t3", t => { t.due = "2026-12-01"; }); O.edit("tasks", "t3", t => { t.priority = 2; });
    await settle([O, A, B]); same([O, A, B], "after concurrent edits");
    assert.strictEqual(B.Store.get("tasks", "t7").title, "Secret plan 7 (edited)");
    assert.strictEqual(A.Store.get("tasks", "t3").due, "2026-12-01"); assert.strictEqual(A.Store.get("tasks", "t3").priority, 2);
    const dir = nsDir(srv, O.spaceId);
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".json"))) assert.ok(!/Secret plan|classified/.test(fs.readFileSync(path.join(dir, f), "utf8")), f + " holds no readable title");
    const data = JSON.parse(fs.readFileSync(path.join(dir, "data.json"), "utf8")); assert.strictEqual(data.v, 4); assert.strictEqual(data.kind, "snap");
    const relay = JSON.parse(fs.readFileSync(path.join(dir, "delta.json"), "utf8"));
    const kids = new Set([(await O.ident.get()).kid, (await A.ident.get()).kid, (await B.ident.get()).kid]);
    assert.ok(relay.batches.length && relay.batches.every(b => b.env.v === 4 && kids.has(b.env.kid) && b.env.ch === "space:" + O.spaceId), "v4 batches signed by members");
  } finally { await srv.close(); }
});

ok("E2E-02 a hostile server adds a member: forged adds, another genesis, a fake link member and its batches go nowhere", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A]);
    const X = await attacker();
    // 1. a forged add signed by the attacker's key, slipped into the roster the server serves
    const heads = O.e2e.roster().order.slice(-1);
    const forged = await R.signOp({ ch: "space:" + O.spaceId, parents: heads, at: "0000000000000zzzz", op: { type: "add", kid: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub, role: "admin" } }, X.signer);
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p)) json.ops = json.ops.concat([forged]); return json; };
    const st = await A.e2e.refresh(true);
    assert.strictEqual(st.member(X.me.kid), null, "the forged add is not applied"); assert.ok(st.ignored.has(forged.id));
    // 2. a whole other roster (the attacker's genesis)
    const g2 = await R.signOp({ ch: "space:" + O.spaceId, parents: [], at: "0000000000000zzzz", op: { type: "genesis", admin: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub, name: "evil", kind: "space" } }, X.signer);
    A.apiHook = (m, p, json) => { if (/\/roster$/.test(p)) json.ops = [g2]; return json; };
    await rejects(A.e2e.refresh(true), "roster_genesis", "a roster from another genesis");
    A.apiHook = null;
    // 3. a fake "link member" in the space's member list (the attacker's key, no join proof): the owner's device gives it nothing
    O.apiHook = (m, p, json) => { if (/\/spaces\/[^/]+$/.test(p) && json && Array.isArray(json.members)) json.members.push({ id: "m0123456789abcdef", name: "Mallory", role: "editor", kid: X.me.kid, signPub: X.me.signPub, dhPub: X.me.dhPub }); return json; };
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done, [{ skip: X.me.kid, code: "no_proof" }]);
    O.apiHook = null;
    // 4. a batch sealed and signed by the attacker (it has no space key: it uses a key of its own) is refused before decryption
    const ring = TS.Keyring({}); const chn = ring.channel("space:" + O.spaceId); await chn.setKey(1, new Uint8Array(32).fill(7));
    const evil = await chn.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: { id: "base", title: "pwned", updatedAt: Date.now() + 1e6 } }] }), { node: "evil1", vector: {} }, X.signer);
    A.hook = json => { json.batches = [evil].concat(json.batches || []); return json; };
    await rejects(A.engine().sync(), "unknown_signer", "a batch of a key the roster does not hold");
    A.hook = null; assert.strictEqual(A.Store.get("tasks", "base").title, "base");
  } finally { await srv.close(); }
});

ok("E2E-03 replays, gaps, withheld and moved batches are refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    for (let i = 0; i < 3; i++) { O.put("tasks", { id: "o" + i, title: "o" + i }); assert.strictEqual((await O.sync()).pushed, 1); }
    let seen = null; A.hook = json => { if (json.batches && json.batches.length) seen = clone(json.batches); };
    await A.sync(); assert.ok(seen && seen.length === 3);
    O.put("tasks", { id: "o3", title: "o3" }); await O.sync();
    A.hook = json => { json.batches = seen.slice(0, 1).concat(json.batches); return json; };
    await rejects(A.engine().sync(), "replay", "an old batch again");
    B.hook = json => { json.batches = json.batches.filter((b, i) => i !== 1); return json; };
    await rejects(B.engine().sync(), "gap", "the middle batch dropped");
    B.hook = json => { json.batches = json.batches.map(b => Object.assign({}, b, { node: (A.crdt.node) })); return json; };
    await rejects(B.engine().sync(), "node_not_owned", "a batch moved to another member's node");
    B.hook = json => { json.batches = json.batches.map(b => { const x = Buffer.from(b.data, "base64"); x[5] ^= 1; return Object.assign({}, b, { data: x.toString("base64") }); }); return json; };
    await rejects(B.engine().sync(), "bad_signature", "changed in transit");
    B.hook = null; await B.sync(); assert.ok(B.Store.get("tasks", "o3"), "an honest answer is used");
    // withheld: A's batch held back while B's later batch says B had applied it
    A.hook = null; await A.sync();
    A.put("tasks", { id: "a1", title: "a1" }); await A.sync();
    await B.sync(); B.edit("tasks", "a1", t => { t.due = "2026-12-01"; }); await B.sync();
    O.hook = json => { json.batches = (json.batches || []).filter(b => b.node !== A.crdt.node); json.vector = Object.assign({}, json.vector, { [A.crdt.node]: 0 }); return json; };
    await rejects(O.engine().sync(), "withheld", "A's batch held back");
    O.hook = null; await settle([O, A, B]); same([O, A, B], "after honest answers");
  } finally { await srv.close(); }
});

ok("E2E-04 swapped wraps: a wrap the server made is never opened; the signed wrap is used", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A]);
    // the server answers keys/mine with a key of its own choosing, wrapped to A's public key (anyone can wrap to it)
    const fake = new Uint8Array(32).fill(9); const am = await A.ident.get();
    const swapped = await ID.wrapFor(am.dhPub, fake, E2E.keyAad(O.spaceId, 2, am.kid));
    await O.e2e.rotate();
    const A2 = device(srv, "Ann2", { role: "editor" }); A2.crdt = A.crdt; // a fresh handle of A (no keys in memory)
    const h = E2E.create({ spaceId: O.spaceId, memberId: A.memberId, node: A.crdt.node, identity: A.ident, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, api: async (m, p, b) => { const j = await A.api(m, p, b); if (/keys\/mine$/.test(p)) j.wraps = Object.assign({}, j.wraps, { 2: swapped }); return j; }, Sync: TS, Roster: R });
    await h.refresh(true);
    assert.ok(h.hasKey(2), "epoch 2's key came from the signed rotate wrap");
    // the key it holds is the owner's: an owner batch of epoch 2 opens
    O.put("tasks", { id: "e2", title: "under epoch 2" }); await O.sync();
    await A.sync(); assert.strictEqual(A.Store.get("tasks", "e2").title, "under epoch 2");
    // with the signed wrap withheld too, only the server's wrap is left: it is never used (no key for epoch 2)
    const h2 = E2E.create({ spaceId: O.spaceId, memberId: A.memberId, node: A.crdt.node, identity: A.ident, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, api: async (m, p, b) => { const j = await A.api(m, p, b); if (/keys\/mine$/.test(p)) j.wraps = { 2: swapped }; if (/\/roster$/.test(p)) j.ops = j.ops.filter(op => op.op.type !== "rotate"); return j; }, Sync: TS, Roster: R });
    await h2.refresh(true); assert.strictEqual(h2.hasKey(2), false, "a wrap the roster does not hold is not opened");
  } finally { await srv.close(); }
});

ok("E2E-05 removal: remove + rotate; the removed member cannot open epoch 2, and its token is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    await O.e2e.remove((await B.ident.get()).kid);
    assert.strictEqual(O.e2e.epoch(), 2);
    const rot = O.e2e.roster(); assert.strictEqual(rot.wrapFor((await B.ident.get()).kid, 2), null, "no epoch-2 wrap for the removed member");
    O.put("tasks", { id: "after", title: "Written after the removal" }); const r = await O.sync(); assert.strictEqual(r.pushed, 1);
    // the server (or a copy) hands B the epoch-2 batch: B has no key for it
    let after = null; A.hook = json => { const b = (json.batches || []).find(x => x.epoch === 2); if (b) after = clone(b); };
    await A.sync(); A.hook = null; assert.ok(after, "A received an epoch-2 batch"); assert.strictEqual(A.Store.get("tasks", "after").title, "Written after the removal");
    assert.strictEqual(B.e2e.hasKey(2), false);
    const bro = B.e2e.roster(); // B's last roster (before its token went)
    await rejects(B.e2e.channel.open(after, { roster: bro, expect: 0 }), "needs_key", "an epoch-2 batch handed to the removed member");
    let e = null; try { await B.e2e.refresh(true); } catch (x) { e = x; } assert.strictEqual(e && e.status, 401, "the removed member's token is refused");
    await settle([O, A]); same([O, A], "the others converge under epoch 2");
  } finally { await srv.close(); }
});

ok("E2E-06 cutoff: a batch the removed member seals after its cutoff (old key) is refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const B = await join(O, "Bo", "editor");
    O.put("tasks", { id: "base", title: "base" }); await settle([O, A, B]);
    B.edit("tasks", "base", t => { t.notes = "B before"; }); await B.sync();
    await settle([O, A]);
    await O.e2e.remove((await B.ident.get()).kid); await A.e2e.refresh(true);
    const bk = (await B.ident.get()).kid; assert.strictEqual(A.e2e.roster().cutoffFor(B.crdt.node), 1, "the cutoff is the batch the owner had");
    // B (removed, still holding epoch 1) seals its next batch; a colluding server hands it to A
    const late = await B.e2e.channel.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "base", rec: Object.assign(clone(B.Store.get("tasks", "base")), { title: "late", updatedAt: Date.now() + 5000 }) }] }), { node: B.crdt.node, vector: {}, epoch: 1 }, await B.ident.signer());
    assert.strictEqual(late.seq, 2); assert.strictEqual(late.kid, bk);
    A.hook = json => { json.batches = [late].concat(json.batches || []); return json; };
    await A.engine().sync(); // the batch is skipped (content dropped, position taken): the space's sync goes on
    assert.deepStrictEqual(A.codec.skipped.map(x => [x.code, x.seq]), [["cutoff", 2]], "refused for its cutoff");
    A.hook = null; assert.notStrictEqual(A.Store.get("tasks", "base").title, "late");
    O.put("tasks", { id: "next", title: "next" }); await O.sync(); await A.sync(); assert.ok(A.Store.get("tasks", "next"), "and later batches still arrive");
  } finally { await srv.close(); }
});

ok("E2E-07 comments: a commenter's sealed op is applied by all; forged field changes, others' comments, its batches and replays are not", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const Cm = await join(O, "Cy", "commenter");
    O.put("tasks", { id: "t1", title: "Plan", comments: [{ id: "c-own", text: "owner's", at: 1, by: O.memberId, kid: (await O.ident.get()).kid }] }); await settle([O, A, Cm]);
    assert.strictEqual(Cm.Store.get("tasks", "t1").title, "Plan", "the commenter reads");
    const view = await O.api("GET", `/v1/spaces/${O.spaceId}`); const kidMap = kid => { const m = view.members.find(x => x.kid === kid); return m ? m.id : null; };
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c1", text: "Looks good", at: Date.now() } });
    // forged: a title in the op (only comments are ever touched), someone else's comment, a comment under another member's id
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c-own", text: "hijacked", at: Date.now() } });
    await Cm.e2e.postComment({ coll: "tasks", id: "t1", op: "del", item: { id: "c-own" } });
    const raw = await Cm.e2e.sealComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c2", text: "as Ann" } }); // by = Cy
    void raw;
    const applyAll = async D => { const list = await D.e2e.pullComments(kidMap); for (const o of list) { const rec = D.Store.get(o.coll, o.id); const next = D.e2e.applyComment(rec, o); if (next) D.Store.put(o.coll, Object.assign({}, rec, { comments: next })); } return list; };
    const got = await applyAll(A);
    assert.strictEqual(got.length, 3, "three ops open (validly signed by a commenter)");
    const cs = A.Store.get("tasks", "t1").comments;
    assert.deepStrictEqual(cs.map(c => [c.id, c.text]), [["c-own", "owner's"], ["c1", "Looks good"]], "only the commenter's own new comment is applied");
    assert.strictEqual(A.Store.get("tasks", "t1").title, "Plan");
    // a forged by: the item names another member's id
    const evilBy = await Cm.e2e.openComment({ n: 99, env: await (async () => { const e = await Cm.e2e.sealComment({ coll: "tasks", id: "t1", op: "put", item: { id: "c3", text: "x" } }); return e; })() }, kid => (kid === (view.members.find(m => m.id === Cm.memberId) || {}).kid ? A.memberId : null));
    assert.deepStrictEqual(evilBy, { refused: "not_own" }, "a comment shown under another member's name is refused");
    // a replayed op (the same counter again)
    const log = await A.api("GET", `/v1/spaces/${O.spaceId}/comments?since=0`);
    const again = await A.e2e.openComment(log.ops[0], kidMap); assert.deepStrictEqual(again, { refused: "replay" });
    // the commenter's own sealed batch (it holds the key): the server refuses it; a colluding server's delivery is refused by members
    const cb = await Cm.e2e.channel.seal(JSON.stringify({ recs: [{ coll: "tasks", id: "t1", rec: Object.assign(clone(Cm.Store.get("tasks", "t1")), { title: "Commenter's title", updatedAt: Date.now() + 9000 }) }] }), { node: Cm.crdt.node, vector: {} }, await Cm.ident.signer());
    const pr = await srv.call("POST", "/v1/delta", { v: 1, enc: true, node: Cm.crdt.node, batch: cb }, Cm.token); assert.strictEqual(pr.status, 403, "the server refuses a commenter's batch");
    A.hook = json => { json.batches = [cb].concat(json.batches || []); return json; };
    await A.engine().sync(); assert.deepStrictEqual(A.codec.skipped.map(x => x.code), ["not_editor"], "a commenter's batch handed over by the server is not applied");
    A.hook = null; assert.strictEqual(A.Store.get("tasks", "t1").title, "Plan");
    await A.sync(); await settle([O, A, Cm]);
    assert.deepStrictEqual(O.Store.get("tasks", "t1").comments.map(c => c.id), ["c-own", "c1"], "the comment reached the others through A's batch");
    assert.strictEqual(O.Store.get("tasks", "t1").title, "Plan");
  } finally { await srv.close(); }
});

ok("E2E-08 link invites: the joiner opens the link's key, proves it, reads at once; an admin's device adds it", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); O.put("tasks", { id: "base", title: "Shared base" }); await O.sync();
    const w = await O.e2e.linkWrap();
    const inv = await invite(O, "editor", "link", { keyWrap: w.keyWrap });
    // the joiner: preview (the wrap) → open with k_inv from the link fragment → proof → join
    const L = device(srv, "Lee", { role: "editor" }); const me = await L.ident.get();
    const pv = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, preview: true });
    assert.strictEqual(pv.json.keyWrap, w.keyWrap); assert.strictEqual(pv.json.e2e, true);
    L.attach(O.spaceId, null, null, O.em.genesis);
    await rejects(E2E.openInviteWrap(O.spaceId, pv.json.keyWrap, Buffer.from(new Uint8Array(32)).toString("base64url")), "bad_wrap", "a wrong k_inv");
    const t = await L.e2e.takeInvite(pv.json.keyWrap, w.kinv);
    const j = await srv.call("POST", "/v1/join", { spaceId: O.spaceId, secret: inv.secret, name: "Lee", node: L.crdt.node, signPub: me.signPub, dhPub: me.dhPub, proof: t.proof });
    assert.strictEqual(j.status, 201, j.text); assert.strictEqual(j.json.status, "active");
    L.attach(O.spaceId, j.json.memberId, j.json.token, O.em.genesis); L.em.selfWraps = Object.assign({}, L.em.selfWraps);
    L.role = "viewer"; await L.sync(); L.role = "editor"; // reads before it is in the roster (read-only until then)
    assert.strictEqual(L.Store.get("tasks", "base").title, "Shared base");
    const done = await O.e2e.maintain(await O.api("GET", `/v1/spaces/${O.spaceId}`));
    assert.deepStrictEqual(done, [{ add: me.kid }], "the owner's device adds the proven link member");
    L.put("tasks", { id: "lee1", title: "From Lee" }); await L.sync();
    await O.sync(); assert.strictEqual(O.Store.get("tasks", "lee1").title, "From Lee");
  } finally { await srv.close(); }
});

ok("E2E-09 sealed live messages: round trip; replay, stale, unsigned or viewer ops, tampering refused", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const V = await join(O, "Vi", "viewer");
    await O.e2e.refresh(true); await A.e2e.refresh(true); await V.e2e.refresh(true);
    const op = { kind: "op", rec: { coll: "pages", id: "p1" }, field: "body", seg: 0, block: "o1", base: "abc", q: 1, ops: [{ i: [1, 1], o: null, x: "h" }] };
    const s = await O.e2e.sealLive(op, "t1"); assert.strictEqual(s.w, true); assert.ok(s.sig);
    assert.ok(!JSON.stringify(s).includes("pages"), "nothing readable");
    const ev = Object.assign({ member: O.memberId, name: "Olive", at: Date.now() }, s);
    const got = await A.e2e.openLive(ev); assert.strictEqual(got.kind, "op"); assert.deepStrictEqual(got.ops, op.ops); assert.strictEqual(got.member, O.memberId);
    assert.strictEqual(await A.e2e.openLive(ev), null, "a replay");
    const cur = await V.e2e.sealLive({ kind: "cursor", rec: { coll: "pages", id: "p1" }, field: "body", seg: 0, a: null, h: null }, "t2"); assert.strictEqual(cur.w, false, "cursors are not editing messages"); assert.ok(!cur.sig);
    assert.strictEqual((await A.e2e.openLive(Object.assign({ member: V.memberId }, cur))).kind, "cursor", "a viewer's cursor is taken");
    const vop = await V.e2e.sealLive(op, "t2"); assert.strictEqual(await A.e2e.openLive(Object.assign({ member: V.memberId }, vop)), null, "a viewer's op");
    const uns = Object.assign({}, await O.e2e.sealLive(op, "t3")); delete uns.sig; assert.strictEqual(await A.e2e.openLive(uns), null, "an unsigned op");
    const flip = await O.e2e.sealLive({ kind: "presence", view: "app", rec: null }, "t4"); const x = Buffer.from(flip.data, "base64"); x[3] ^= 1;
    assert.strictEqual(await A.e2e.openLive(Object.assign({}, flip, { data: x.toString("base64") })), null, "tampered");
    const old = E2E.create({ spaceId: O.spaceId, memberId: O.memberId, node: O.crdt.node, identity: O.ident, api: O.api, meta: { get: (k, d) => (k === "genesis" ? O.em.genesis : d), set: () => {} }, now: () => Date.now() - 31000, Sync: TS, Roster: R });
    await old.refresh(true);
    assert.strictEqual(await A.e2e.openLive(await old.sealLive({ kind: "presence", view: "app" }, "t5")), null, "older than 30 s");
    const pres = await O.e2e.sealLive({ kind: "presence", view: "app", rec: null }, "t6"); assert.strictEqual((await V.e2e.openLive(pres)).kind, "presence");
  } finally { await srv.close(); }
});

ok("E2E-10 snapshots: rollback and a removed writer's snapshot refused; viewers sync read-only", async () => {
  const srv = await server();
  try {
    const O = await makeSpace(srv); const A = await join(O, "Ann", "editor"); const V = await join(O, "Vi", "viewer");
    const data = () => fs.readFileSync(path.join(nsDir(srv, O.spaceId), "data.json"), "utf8");
    const compact = async D => { D.hook = json => Object.assign(json, { compact: true }); await D.engine().sync(); D.hook = null; };
    O.put("tasks", { id: "v1", title: "one" }); await O.sync();
    const first = JSON.parse(data()); assert.strictEqual(first.kid, (await O.ident.get()).kid);
    await V.sync(); assert.strictEqual(V.Store.get("tasks", "v1").title, "one", "a viewer reads through the sealed snapshot");
    O.put("tasks", { id: "v2", title: "two" }); await O.sync();
    await V.sync(); assert.strictEqual(V.Store.get("tasks", "v2").title, "two", "and through batches");
    await compact(O); assert.notStrictEqual(JSON.parse(data()).iv, first.iv, "the owner wrote a newer snapshot");
    V.m.deltaSync = undefined; await V.sync(); // V reads the owner's newer snapshot
    V.snapHook = () => first; V.m.deltaSync = undefined;
    await rejects(V.sync(), "rollback", "the older snapshot of a writer whose newer one was seen");
    V.snapHook = null;
    // a viewer never writes
    const before = data(); V.m.deltaSync = undefined; await V.sync(); await V.sync(); assert.strictEqual(data(), before, "a viewer's syncs leave the server's copy alone");
    // a snapshot whose writer has since been removed is not used
    await A.sync(); A.put("tasks", { id: "a1", title: "from A" }); await A.sync(); await compact(A);
    const asnap = JSON.parse(data()); assert.strictEqual(asnap.kid, (await A.ident.get()).kid, "A wrote the latest snapshot");
    await O.sync(); // the owner reads the latest (A's snapshot) before removing A
    await O.e2e.remove((await A.ident.get()).kid);
    const W = await join(O, "Wy", "viewer");
    W.snapHook = () => asnap; // a server serving the removed member's snapshot
    await rejects(W.sync(), "snap_signer", "the removed writer's snapshot");
    W.snapHook = null; W.m.deltaSync = undefined;
    // the owner's device, handed that snapshot, seals its own copy in its place
    O.snapHook = () => asnap; await compact(O); O.snapHook = null;
    assert.strictEqual(JSON.parse(data()).kid, (await O.ident.get()).kid, "re-sealed by the owner");
    await W.sync(); assert.strictEqual(W.Store.get("tasks", "a1").title, "from A", "what A wrote while a member is kept");
  } finally { await srv.close(); }
});

(async () => {
  if (!has) { console.log("spaces-e2e.test.js: no server/ checkout: skipped"); return; }
  const only = process.argv[2];
  for (const [name, fn] of tests) { if (only && !name.startsWith(only)) continue; const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); }
  console.log(`spaces-e2e.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
