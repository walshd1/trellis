/* A seeded world for the delta log (server/src/delta.js): one sync space on the real store (src/store.js) and the real merge
   (src/merge.js), three devices that push, pull, exchange snapshots and misbehave, a token that only reads, other writers of
   data.json, restarts and edits behind the log's back. Small bounds (entries, nodes, batches) so that every fallback is
   reached. Everything random comes from the seed, so a history is the same on every run.
     run(src, dir, seed, mode) → {trace, seen}: trace = one line per step (the answer or the error) with the state files
     after it; seen = how often each outcome came. src: the folder of the server code under test (so two versions can be
     compared); mode: "plain" or "enc" (the encrypted relay).
   Loaded by test/delta-histories.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const R = require("../../scripts/fuzz/lib/records.js");
const { rngFor } = require("../../scripts/fuzz/lib/rng.js");

const NS = "a".repeat(64), DAY = 864e5;
const J = JSON.stringify;
const STATE = ["data.json", "delta.json", "haves.json", "grave.json", "seen.json"];
const IV = "A".repeat(16);

/** The bounds of a history: small ones, so that logs trim, nodes are evicted and the relay fills up. */
const settingsOf = r => ({ maxItems: r.chance(0.2) ? 3 : 1000, maxMergeItems: r.chance(0.1) ? 4 : r.chance(0.2) ? 0 : 5000, deltaMaxEntries: r.pick([3, 10, 0]), deltaMaxResponse: r.pick([900, 0]), deltaMaxNodes: r.pick([2, 0]), deltaMaxLogNodes: r.pick([2, 0]), relayMaxBatches: r.pick([3, 6, 0]), deltaStaleDays: r.pick([30, null]), deltaMaxKeys: r.pick([2, 0]), deltaMaxBody: r.chance(0.1) ? 20 : 0 });

/** Runs fn with the random bytes of the process replaced by a counter (epochs, temporary file names). */
async function withCounter(fn) {
  const real = crypto.randomBytes; let n = 0;
  crypto.randomBytes = size => { const b = Buffer.alloc(size); b.writeUInt32BE(++n, 0); return b; };
  try { return await fn(); } finally { crypto.randomBytes = real; }
}

/** What a restricted member may see: nothing with "hidden" in its title, nor what else the history lists. */
const viewOf = extra => ({
  epoch: e => crypto.createHash("sha256").update(e + extra.join()).digest("hex").slice(0, 16),
  hidden: snap => { const s = new Set(extra); for (const c of ["tasks", "projects", "pages"]) for (const [id, rec] of Object.entries(snap[c] || {})) if (/gamma/.test(String(rec.title || rec.name))) s.add(c + "/" + id); return s; },
  recHidden: (coll, id, rec) => /gamma/.test(String(rec.title || rec.name)),
});

/** The world of one seed: the store, the delta log under test, and what each step does. */
function create(src, dir, seed, mode) {
  const r = rngFor(seed, "delta-world-" + mode, 0);
  const { Store, onWrite } = require(path.join(src, "store.js")); const merge = require(path.join(src, "merge.js"));
  const { createDelta } = require(path.join(src, "delta.js")); const DL = require(path.join(src, "../vendor/sync-delta.js"));
  const config = settingsOf(r), space = r.chance(0.3), view = mode === "plain" && r.chance(0.3) ? viewOf(r.chance(0.5) ? ["tasks/t2"] : []) : null;
  let now = R.NOW, n = 0; const notes = [];
  const note = (...a) => notes.push(a.map(x => (typeof x === "string" ? x : J(x))).join(" "));
  const logger = r.chance(0.8) ? { info: m => note("info", m), warn: m => note("warn", m) } : null;
  const store = new Store(dir, { libraryCacheBytes: r.chance(0.5) ? 8e6 : 0 }); // with and without the library kept in memory
  const content = r.chance(0.3) ? { check: (A, B, keys, o) => note("content", A, B, keys, o), reference: A => { note("reference"); return A; }, verify: M => { note("verify", M); if (r.chance(0.05)) throw Object.assign(new Error("content rule"), { status: 403 }); } } : null;
  const api = { mergeSnapshots: merge.mergeSnapshots, validateSnapshot: merge.validateSnapshot, mergeWork: merge.mergeWork, content: () => content, grave: () => space };
  if (r.chance(0.5)) api.claim = (ns, M) => { note("claim"); for (const t of Object.values(M.tasks)) t.workspaceId = "w"; };
  const make = () => { const d = createDelta({ store, config, clock: () => new Date(now), merge: api, logger }); store.deltaHook = d; return d; };
  let delta = make();
  const devices = ["aa", "bb", "cc"].map((node, i) => ({ node, key: i === 2 && r.chance(0.5) ? undefined : node.repeat(12), seq: 0, recs: R.snap(R.baseRecs()), vector: {}, epoch: null, queue: [], ack: {} }));

  /** Puts a record below another one (or moves it between projects): what a restricted member sees goes by it. */
  function under(coll, rec) {
    if (coll === "pages" && rec.id !== "g1") rec.parentId = r.pick(["g1", "pn1"]);
    if (coll === "tasks") { if (r.chance(0.5)) rec.projectId = "p1"; else if (rec.id !== "t1") rec.relations = [{ kind: "parenttask", taskId: r.pick(["t1", "tn1"]) }]; }
  }
  /** A device's local edit: the record, and its op in the queue. */
  function localEdit(d) {
    const coll = r.pick(["tasks", "tasks", "projects", "pages"]), id = r.chance(0.2) ? coll[0] + "n" + r.int(4) : r.pick(Object.keys(d.recs[coll]).concat(coll[0] + "n9"));
    const old = d.recs[coll][id]; let op;
    if (old && r.chance(0.08)) { delete d.recs[coll][id]; op = { coll, id, kind: "purge", at: now }; }
    else {
      const rec = R.edit(coll, old || { id, createdAt: now - 1000 }, R.change(r, coll), now + r.int(1000), d.node); if (r.chance(0.2)) under(coll, rec);
      op = DL.opFor(coll, id, old && J(old), rec, J(rec)); d.recs[coll][id] = rec;
    }
    if (op) d.queue.push({ id: (now + d.seq).toString(36).padStart(9, "0") + "0000" + d.node, at: now, node: d.node, seq: ++d.seq, ops: [op] });
  }
  /** A device takes an answer in: what it was sent whole, its position, and a fallback's epoch. */
  function take(d, a, body) {
    if (a.fallback) d.lost = true; // its next step is the snapshot exchange, mostly
    if (!a.ok) return;
    // what was applied is sent once more now and then (plainBody), as after a lost answer
    if (!a.need || !a.need.length) { d.sent = (body.entries || []).slice(-2); d.queue = d.queue.filter(e => !(body.entries || []).includes(e)); }
    for (const m of (a.merged || []).concat(a.wanted || [])) { if (m.rec) d.recs[m.coll][m.id] = R.clone(m.rec); else delete d.recs[m.coll][m.id]; }
    if (a.vector && r.chance(0.9)) { d.vector = a.vector; if (r.chance(0.7)) d.ack = a.vector; }
  }
  const settingsPush = () => ({ weekStart: { v: r.int(3), m: now - r.int(1000) }, areas: { v: [{ id: "a1", name: "x" }], m: now, t: r.chance(0.5) ? { a0: now } : undefined } });
  const whole = d => { const coll = r.pick(["tasks", "pages"]), id = r.pick(Object.keys(d.recs[coll]).concat("zz")); return Object.assign({ coll, id }, d.recs[coll][id] ? { rec: d.recs[coll][id] } : { rec: null, tomb: now }); };
  /** POST /v1/delta of a plain library, now and then with something wrong. */
  function plainBody(d) {
    const b = { v: 1, node: d.node, epoch: d.epoch, vector: d.vector, ack: d.ack, entries: d.queue.slice(0, 1 + r.int(4)), digest: r.chance(0.5) }; if (d.key) b.key = d.key;
    if (r.chance(0.1) && d.sent) b.entries = d.sent.concat(b.entries.filter(e => !d.sent.includes(e))); if (r.chance(0.25)) b.entries = []; if (r.chance(0.15)) b.settings = settingsPush(); if (r.chance(0.15)) b.full = [whole(d)]; if (r.chance(0.15)) b.want = [{ coll: "tasks", id: r.pick(["t1", "t2", "nope"]) }];
    if (r.chance(0.15) && b.entries.length > 1) b.entries = b.entries.slice(1); if (r.chance(0.04)) b.key = "other".repeat(5); if (r.chance(0.02)) b.epoch = null; if (r.chance(0.02)) b.vector = {}; if (r.chance(0.02)) b.node = "zz9";
    if (r.chance(0.02)) b.full = [{ coll: "tasks", id: "t1", rec: { id: "t1", title: 5, tags: "x" } }];
    return b;
  }
  /** POST /v1/delta of an encrypted library: a sealed batch (its content is nothing the server reads) and a HAVE. */
  function encBody(d) {
    const b = { v: 1, enc: true, node: d.node, epoch: d.epoch, vector: d.vector }; if (d.key) b.key = d.key;
    if (r.chance(0.6)) { const seq = r.chance(0.9) ? d.seq + 1 : 1 + r.int(5); b.batch = { format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2" }, salt: IV, iv: IV, data: Buffer.from("x" + seq + (r.chance(0.97) ? "" : "y") + "z".repeat(9)).toString("base64"), node: d.node, seq }; }
    if (r.chance(0.3)) b.have = { devId: d.node[0].repeat(26), ctr: r.int(50), vector: { x: r.int(3) }, low: {} };
    if (r.chance(0.04)) b.key = "other".repeat(5); if (r.chance(0.03)) b.epoch = null; if (r.chance(0.03)) b.vector = {}; if (r.chance(0.03)) b.node = "zz9"; if (r.chance(0.02)) b.vector = { "?": 1 };
    return b;
  }
  const opts = () => Object.assign({ canWrite: r.chance(0.93), haves: mode === "enc" && r.chance(0.8), view }, r.chance(0.2) ? { check: async (A, M, at) => { note("check", A, M, at.getTime()); if (r.chance(0.1)) throw Object.assign(new Error("refused by the hook"), { status: 422 }); } } : {});
  async function push(d) {
    const b = mode === "enc" ? encBody(d) : plainBody(d), a = await delta.handle(NS, R.clone(b), opts());
    if (mode === "enc" && a.ok && b.batch && a.applied) d.seq = b.batch.seq;
    take(d, a, b); return a;
  }
  const sealed = () => ({ format: "trellis-sync-enc", v: 3, data: "s" + (++n) });
  /** The snapshot exchange of a device (or of an older client, without ack): the merged library and what onWrite answers. */
  async function exchange(d, old) {
    const q = d.node + ":" + (mode === "enc" ? 0 : d.seq), vq = r.chance(0.6) ? Buffer.from(J(d.vector)).toString("base64url") : null;
    const ack = old ? null : delta.snapshotAck(q, mode === "enc" ? vq : null, r.chance(0.9) ? d.key : "other".repeat(5));
    const res = await store.update(NS, async cur => ({ snapshot: mode === "enc" ? sealed() : merge.mergeSnapshots(cur.snapshot.format === "trellis-sync" ? cur.snapshot : R.snap({}), d.recs, { now }).snapshot, result: {}, ...(ack || { legacyUpload: true }) }));
    if (mode !== "enc") { d.recs = R.clone(res.snapshot); d.queue = []; } if (res.delta && !old) { d.epoch = view ? view.epoch(res.delta.epoch) : res.delta.epoch; d.vector = mode === "enc" && res.delta.snap ? res.delta.snap : res.delta.vector; if (mode !== "enc") d.ack = d.vector; }
    return { delta: res.delta };
  }
  /** Another writer (REST, capture): one record changed or gone, a setting, no word about the log. */
  const otherWriter = () => store.update(NS, async cur => {
    const s = cur.snapshot; if (s.format !== "trellis-sync") return { write: false, result: {} };
    const ids = Object.keys(s.tasks), id = r.pick(ids.concat("t1")); if (r.chance(0.2) && s.tasks[id]) { delete s.tasks[id]; if (r.chance(0.5)) s.tombstones[id] = now; } else s.tasks[id] = R.edit("tasks", s.tasks[id] || { id, createdAt: now }, R.change(r, "tasks"), now, "srv");
    if (r.chance(0.3)) { s.settings = { ...s.settings, weekStart: r.int(3) }; s.settingsMeta = { ...s.settingsMeta, weekStart: now }; }
    return { snapshot: s, result: {} };
  }).then(x => ({ delta: x.delta }));
  /** What a crash, an edit by hand or an older server leaves: the log or the library changed behind the other's back. */
  async function disturb() {
    const f = path.join(dir, NS, r.pick(["delta.json", "delta.json", "data.json"])); if (!fs.existsSync(f)) return "none";
    const o = JSON.parse(fs.readFileSync(f, "utf8")), how = r.int(5); store.forgetLibrary(NS);
    if (f.endsWith("data.json")) { if (mode === "enc") return "none"; delete o[r.pick(["settings", "tombstones", "pages", "settingsMeta"])]; fs.writeFileSync(f, J(o)); return "data.json"; }
    if (how === 0) o.etag = "other"; else if (how === 1) { delete o.digest; delete o.bytes; o.bytes = 0; } else if (how === 2) { o.haves = { ["a".repeat(26)]: { h: { devId: "a".repeat(26), ctr: 1 }, at: now } }; } else if (how === 3) { delete o.keys; } else { fs.writeFileSync(f, "{broken"); return "broken"; }
    fs.writeFileSync(f, J(o)); return "log" + how;
  }
  /** One step of the history → [what it was, its answer]. */
  async function step() {
    const d = r.pick(devices); now += r.pick([1000, 1000, 60000, 2 * 3600e3, r.chance(0.08) ? 40 * DAY : 5000]);
    const x = r.next();
    if (d.lost && r.chance(0.75)) { d.lost = false; return ["exchange", await exchange(d, false)]; }
    if (x < 0.25 && mode !== "enc") { localEdit(d); return ["edit", null]; }
    if (x < 0.75) return ["push", await push(d)];
    if (x < 0.87) return ["exchange", await exchange(d, false)];
    if (x < 0.89) return ["legacy", await exchange(d, true)];
    if (x < 0.95) return ["writer", await otherWriter()];
    if (x < 0.97) return ["drop", await delta.dropNodes(NS, [d.node])];
    if (x < 0.985) return ["disturb", await disturb()];
    delta = make(); store.forgetLibrary(NS); return ["restart", null];
  }
  const files = () => STATE.map(f => { try { return fs.readFileSync(path.join(dir, NS, f), "utf8"); } catch (e) { return "-"; } });
  const unhook = onWrite(file => note("wrote", path.basename(file))); // the order of the writes, as they happen
  return { step, files, notes, close: unhook };
}

/** The name of an outcome, for the counts that show a history reached it. */
const outcome = (what, a, err) => what + (err ? "!" + (err.extra && err.extra.code || err.status || "error:" + err.message) : a && a.fallback ? ":" + a.fallback : a && a.need ? ":need" : a && a.changed ? ":changed" : "");

/** One history of `steps` steps (see the header). */
function run(src, dir, seed, mode, steps = 40) {
  return withCounter(async () => {
    fs.mkdirSync(path.join(dir, NS), { recursive: true });
    const w = create(src, dir, seed, mode), trace = [], seen = {};
    for (let i = 0; i < steps; i++) {
      let what = "step", a = null, err = null;
      try { [what, a] = await w.step(); } catch (e) { err = e; }
      const k = outcome(what, a, err); seen[k] = (seen[k] || 0) + 1;
      trace.push(k + " " + J(err ? [err.status, err.message, err.extra] : a) + "\n" + w.notes.splice(0).join("\n") + "\n" + w.files().join("\n"));
    }
    w.close();
    return { trace, seen };
  });
}

module.exports = { run };
