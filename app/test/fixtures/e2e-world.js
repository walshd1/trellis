/* The end-to-end encrypted spaces harness (app/test/spaces-e2e.test.js, app/test/r13.test.js): the real sync server with
   TRELLIS_SYNC_SPACES=1 and member devices, each with its own store, op log, identity and E2E handle; hooks on a device
   rewrite the server's answers on the way to it (a hostile server). */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const SM = require("../../lib/sync-merge.js");
const C = require("../../js/sync/crdt.js");
const H = require("../../lib/hlc.js");
const DS = require("../../js/sync/sync-delta.js");
const TS = require("../../js/sync/sync.js");
const ID = require("../../js/spaces/identity.js");
const R = require("../../lib/roster.js");
const E2E = require("../../js/spaces/spaces-e2e.js");
const SERVER = path.join(__dirname, "..", "..", "..", "server");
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
  delete require.cache[require.resolve("../../js/core/store.js")]; const Store = require("../../js/core/store.js");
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
module.exports = { assert, fs, os, path, SM, C, H, DS, TS, ID, R, E2E, SERVER, has, TOKEN, COLLS, clone, stable, server, device, same, rejects, settle, makeSpace, invite, join, nsDir, attacker };
