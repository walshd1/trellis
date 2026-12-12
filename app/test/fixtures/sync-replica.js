/* Simulated sync replicas for the property and model-checking tests (app/test/sync-props.test.js,
 * app/test/sync-model.test.js; docs/testing.md "Property-based and model-based tests").
 *
 * A replica is plain JSON (so a model checker can copy and hash it): {name, node, last, skew, snap}. snap is the replica's
 * whole state as a sync snapshot (lib/sync-merge.js format: tasks, projects, pages, tombstones, …); node its HLC node id and
 * last the last HLC its clock made (device meta "hlcNode" / "hlcLast"). Local writes go through the real stamper
 * (js/sync/crdt.js listener, the Store listener every device runs) exactly as a Store put would hand them over: the record
 * as written (updatedAt = the write's time, as Store.put touch does), its committed JSON before (op.prev) and the
 * top-level fields whose JSON changed (op.fields, Store diffFields). Received snapshots merge with the real
 * mergeSnapshots; received delta ops apply with the real lib/sync-delta.js incoming() (put / merge / delete / unresolved).
 * Trash = deletedAt and updatedAt set to the write's time; restore = deletedAt removed; purge = a tombstone at
 * js/core/core.js purgeStamp (the later of now and 31 s past the record's newest operation time) and the record removed.
 *
 *   replica(name, node, skew?) → replica          clone(x)    stable(x) → canonical JSON (sorted keys)
 *   create(rep, coll, id, fields, now) → op | null  edit(rep, coll, id, field, value, now) → op | null  (value undefined: removed)
 *   trash / restore(rep, coll, id, now) → op | null  purge(rep, coll, id, now) → op | null
 *   receive(rep, snap, now)                          the snapshot merge of a received snapshot (rep changed in place)
 *   applyOp(rep, op, now) → "skip" | "put" | "merge" | "delete" | "unresolved"   one delta op (sync-delta.js incoming)
 *   records(rep) → {tasks, projects, pages} (canonical JSON per collection), recordsOf(snap)
 *   EMPTY() → an empty snapshot; T0; FIELDS (the fields the generators edit, by collection)
 * Ops returned by the writers are lib/sync-delta.js ops (opFor: patch / rec / purge). */
"use strict";
const path = require("node:path");
const LIB = path.join(__dirname, "..", "..", "lib");
const SM = require(path.join(LIB, "sync-merge.js"));
const SD = require(path.join(LIB, "sync-delta.js"));
const C = require(path.join(__dirname, "..", "..", "js", "sync", "crdt.js"));

const T0 = Date.UTC(2026, 10, 18, 12, 0, 0);
const COLLS = ["tasks", "projects", "pages"];
/** Fields the generators write, by collection, with their merge kind (crdt-fields.js FIELDS; null: a plain field). */
const FIELDS = {
  tasks: { title: null, priority: null, status: null, due: null, tags: "set", steps: "id", notes: "text" },
  projects: { name: null, color: null, areaId: null, tags: "set", notes: "text" },
  pages: { title: null, icon: null, body: "text" },
};
const EMPTY = () => ({ format: "trellis-sync", version: 1, deviceId: "sim", deviceName: "", savedAt: 0, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
const clone = (/** @type {any} */ o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
/** Canonical JSON: keys sorted, undefined values dropped (two copies with the same content in another key order compare equal). */
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
const replica = (/** @type {string} */ name, /** @type {string} */ node, skew = 0) => ({ name, node, last: "", skew, snap: EMPTY() });
/** Store diffFields: the top-level keys (but _clk) whose JSON differs between two committed JSON texts. */
function diffFields(a, b) {
  const x = a ? JSON.parse(a) : null, y = JSON.parse(b);
  if (!x) return Object.keys(y).filter(k => k !== "_clk");
  const ks = Object.keys(y); for (const k of Object.keys(x)) if (!Object.prototype.hasOwnProperty.call(y, k)) ks.push(k);
  return ks.filter(k => k !== "_clk" && JSON.stringify(x[k]) !== JSON.stringify(y[k]));
}
const own = (/** @type {any} */ o, /** @type {string} */ k) => Object.prototype.hasOwnProperty.call(o, k);
const STORE = { recommit() {}, on: () => () => {}, PRIO: { CRDT: 0 } };
/** Stamp one local write with the real js/sync/crdt.js listener (rec changed in place; rep.last moves on). */
function stamp(rep, coll, id, prevJson, rec, now) {
  const meta = { get: (/** @type {string} */ k, /** @type {any} */ d) => (k === "hlcNode" ? rep.node : k === "hlcLast" ? rep.last : d), set() {} };
  const st = global.setTimeout; global.setTimeout = /** @type {any} */ (() => 0); // the stamper saves hlcLast a second later: kept here instead
  try {
    const inst = C.create({ store: STORE, meta, now: () => now });
    inst.listener({ ops: [{ kind: "put", coll, id, rec, prev: prevJson, fields: diffFields(prevJson, JSON.stringify(rec)) }], origins: [], at: now });
    const l = inst.clock.last(); if (l) rep.last = l;
  } finally { global.setTimeout = st; }
}
/** A local write: mutate(rec) on a copy of the stored record, updatedAt = now, stamped; returns the delta op (or null). */
function write(rep, coll, id, mutate, now) {
  const prev = own(rep.snap[coll], id) ? rep.snap[coll][id] : undefined; if (!prev) return null;
  const prevJson = JSON.stringify(prev); const rec = JSON.parse(prevJson);
  if (mutate(rec) === false) return null;
  rec.updatedAt = now;
  stamp(rep, coll, id, prevJson, rec, now);
  rep.snap[coll][id] = rec;
  return SD.opFor(coll, id, prevJson, rec);
}
function create(rep, coll, id, fields, now) {
  if (own(rep.snap[coll], id) || own(rep.snap.tombstones, id)) return null;
  const rec = Object.assign({ id, createdAt: now, updatedAt: now }, clone(fields));
  stamp(rep, coll, id, undefined, rec, now);
  rep.snap[coll][id] = rec;
  return SD.opFor(coll, id, undefined, rec);
}
/** A field write: value undefined removes the field. A trashed record is not edited (the app opens no editor on it). */
function edit(rep, coll, id, field, value, now) {
  return write(rep, coll, id, r => { if (r.deletedAt) return false; if (value === undefined) delete r[field]; else r[field] = clone(value); }, now);
}
const trash = (rep, coll, id, now) => write(rep, coll, id, r => { if (r.deletedAt) return false; r.deletedAt = now; }, now);
const restore = (rep, coll, id, now) => write(rep, coll, id, r => { if (!r.deletedAt) return false; delete r.deletedAt; }, now);
function purge(rep, coll, id, now) {
  const r = own(rep.snap[coll], id) ? rep.snap[coll][id] : undefined; if (!r) return null;
  const at = Math.max(now, SM.opTime(r) + 31000); // js/core/core.js purgeStamp
  delete rep.snap[coll][id]; rep.snap.tombstones[id] = Math.max((own(rep.snap.tombstones, id) && rep.snap.tombstones[id]) || 0, at);
  return { coll, id, kind: "purge", at };
}
/** Merge a received snapshot into the replica (both copied: mergeSnapshots prunes its inputs in place). */
function receive(rep, snap, now) { rep.snap = SM.mergeSnapshots(clone(rep.snap), clone(snap), { now }).snapshot; }
/** Apply one delta op the way a client applies the server's log (lib/sync-delta.js incoming): put, merge (the snapshot
 * merge of just this record), delete (a purge it does not survive) or unresolved (it needs the whole record). */
function applyOp(rep, op, now) {
  const S = rep.snap[op.coll]; const cur = own(S, op.id) ? S[op.id] : undefined; const curJson = cur === undefined ? undefined : JSON.stringify(cur);
  if (op.kind !== "purge" && cur === undefined && own(rep.snap.tombstones, op.id)) { // a record this replica purged: the tombstone decides
    const one = Object.assign(EMPTY(), { [op.coll]: {}, tombstones: { [op.id]: rep.snap.tombstones[op.id] } });
    const r = SD.reconstruct(op.coll, undefined, [op]); if (!r.ok) return "unresolved";
    const m = SM.mergeSnapshots(one, Object.assign(EMPTY(), { [op.coll]: r.rec ? { [op.id]: r.rec } : {} }), { now }).snapshot;
    if (m[op.coll][op.id]) S[op.id] = m[op.coll][op.id];
    return m[op.coll][op.id] ? "merge" : "skip";
  }
  const d = SD.incoming(op.coll, op, curJson, cur);
  if (d.act === "put") S[op.id] = d.rec;
  else if (d.act === "merge") {
    const a = Object.assign(EMPTY(), { [op.coll]: { [op.id]: cur } }), b = Object.assign(EMPTY(), { [op.coll]: { [op.id]: d.rec } });
    const m = SM.mergeSnapshots(a, b, { now }).snapshot; if (m[op.coll][op.id]) S[op.id] = m[op.coll][op.id]; else delete S[op.id];
  } else if (d.act === "delete") { delete S[op.id]; rep.snap.tombstones[op.id] = Math.max(rep.snap.tombstones[op.id] || 0, d.at); }
  else if (op.kind === "purge") rep.snap.tombstones[op.id] = Math.max(rep.snap.tombstones[op.id] || 0, Number(op.at) || 0);
  return d.act;
}
const recordsOf = (/** @type {any} */ s) => ({ tasks: stable(s.tasks || {}), projects: stable(s.projects || {}), pages: stable(s.pages || {}) });
const records = (/** @type {any} */ rep) => recordsOf(rep.snap);

module.exports = { T0, COLLS, FIELDS, EMPTY, clone, stable, replica, diffFields, create, edit, trash, restore, purge, receive, applyOp, records, recordsOf, SM, SD, C };
