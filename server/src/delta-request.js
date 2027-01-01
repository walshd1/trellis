"use strict";
/**
 * The checks of a POST /v1/delta request (server/src/delta.js; app/CONTRACT.md "Delta sync"): the plain request field by field
 * (validate) and the shape of a sealed batch of the encrypted relay (checkBatch). Each check gives the value back or throws a
 * 400 / 413 that names the field; nothing here reads or writes a library. The limits are those of vendor/sync-delta.js.
 *
 * Loaded by: server/src/delta.js. Tests: server/test/delta.test.js, server/test/delta-refusals.test.js.
 */
const { HttpError } = require("./trellis");
const { requestContext } = require("./security");
const { isObj } = require("./obj");

let DL = null, SM = null;
try { DL = require("../vendor/sync-delta.js"); SM = require("../vendor/sync-merge.js"); } catch { DL = null; SM = null; }

const COLLS = ["tasks", "projects", "pages"];
const NODE_RE = /^(?:[0-9a-z]{1,16}|_srv)$/;
/** A device's node id: also a key of the log's per-node maps, so never an Object.prototype member name. */
const okNode = n => typeof n === "string" && DL.NODE_RE.test(n) && n !== "constructor";
const bad = (msg, extra) => new HttpError(400, msg, Object.assign({ code: "invalid_delta" }, extra || {}));

/* The fields of a request, one function each: the checked value, or a 400 / 413 that names the field. */
const isVector = v => isObj(v) && Object.keys(v).length <= 1000 && Object.entries(v).every(([k, x]) => NODE_RE.test(k) && Number.isInteger(x) && x >= 0);
/** What both modes of the request start with: the protocol version and the device's node id. */
function checkHead(body) {
  if (body.v !== 1) throw bad("unsupported delta protocol version (this server speaks v: 1)");
  if (!okNode(body.node)) throw bad("node must be this device's HLC node id");
}
function vectorOf(vector) {
  if (!isVector(vector)) throw bad("vector must be an object of {node: seq}");
  return vector;
}
function checkEpoch(epoch) {
  if (epoch !== undefined && epoch !== null && (typeof epoch !== "string" || !/^[0-9a-f]{16}$/.test(epoch))) throw bad("epoch must be the epoch the server named");
}
/** The device's own op-log entries, in sequence order, within the limits of a request. */
function entriesOf(entries, node) {
  if (!Array.isArray(entries) || entries.length > DL.MAX_REQ_ENTRIES) throw new HttpError(413, `send at most ${DL.MAX_REQ_ENTRIES} entries per request`, { code: "delta_too_large", maxEntries: DL.MAX_REQ_ENTRIES });
  let ops = 0, prev = 0;
  for (const e of entries) {
    const err = DL.checkEntry(e); if (err) throw bad(err);
    if (e.node !== node) throw bad("entries must be this device's own (entry.node = node)");
    if (e.seq <= prev) throw bad("entries must be in sequence order"); prev = e.seq;
    ops += e.ops.length;
  }
  if (ops > DL.MAX_REQ_OPS) throw new HttpError(413, `send at most ${DL.MAX_REQ_OPS} ops per request`, { code: "delta_too_large", maxOps: DL.MAX_REQ_OPS });
  return entries;
}
/** The records the device sends whole. */
function fullOf(full) {
  if (!Array.isArray(full) || full.length > DL.MAX_REQ_ENTRIES) throw bad("full must list at most 1000 records");
  for (const f of full) {
    if (!isObj(f) || !COLLS.includes(f.coll) || !DL.okId(f.id)) throw bad("full must list {coll, id, rec}");
    if (f.rec !== undefined && f.rec !== null && (!isObj(f.rec) || f.rec.id !== f.id)) throw bad("full.rec must be the record with that id");
  }
  return full;
}
const isStamps = t => isObj(t) && Object.keys(t).length <= 5000 && Object.values(t).every(x => typeof x === "number" && Number.isFinite(x));
/** The settings keys the device sends: {key: {v, m, t?}}, synced keys only. */
function settingsOf(settings) {
  if (!isObj(settings) || Object.keys(settings).length > SM.SYNC_KEYS.length) throw bad("settings must be {key: {v, m, t?}}");
  for (const [k, p] of Object.entries(settings)) {
    if (!SM.SYNC_KEYS.includes(k)) throw bad(`settings.${String(k).slice(0, 40)} is not a synced setting`);
    if (!isObj(p) || !("v" in p) || typeof p.m !== "number" || !Number.isFinite(p.m) || p.m < 0) throw bad(`settings.${k} must be {v, m, t?}`);
    if (p.t !== undefined && !isStamps(p.t)) throw bad(`settings.${k}.t must be {itemId: ms}`);
  }
  return settings;
}
function ackOf(ack) {
  if (!isVector(ack)) throw bad("ack must be an object of {node: seq}");
  return ack;
}
/** The records the device asks for whole. */
function wantOf(want) {
  if (!Array.isArray(want) || want.length > 2000 || want.some(w => !isObj(w) || !COLLS.includes(w.coll) || !DL.okId(w.id))) throw bad("want must list at most 2000 {coll, id}");
  return want;
}
const orElse = (v, d) => (v === undefined ? d : v);
/** A plain request, checked field by field (the order decides which fault of several is named). */
function validate(body) {
  if (!isObj(body)) throw bad("send a JSON object");
  checkHead(body);
  const vector = vectorOf(orElse(body.vector, {}));
  const entries = entriesOf(orElse(body.entries, []), body.node);
  const full = fullOf(orElse(body.full, []));
  const settings = settingsOf(orElse(body.settings, {}));
  const ack = ackOf(body.ack === null ? {} : orElse(body.ack, {}));
  const want = wantOf(orElse(body.want, []));
  checkEpoch(body.epoch);
  return { node: body.node, key: typeof body.key === "string" ? body.key : null, epoch: body.epoch || null, vector, ack, entries, full, settings, want, digest: body.digest === true };
}

/* ---------- an encrypted batch ---------- */
const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
/** step S8: in an end-to-end encrypted space the batches are signed v4 envelopes (shape and signer checked by src/space-e2e.js) */
const checkSpaceBatch = env => (isObj(env) && env.v === 4 && typeof env.data === "string" && typeof env.node === "string" && Number.isInteger(env.seq) ? null : "an end-to-end encrypted space takes signed v4 batches only");
/** A sealed batch's shape (the server cannot check more: the devices check the seal, node, seq and chain). */
function checkBatch(env) {
  const c = requestContext.getStore(); if (c && c.e2e) return checkSpaceBatch(env);
  if (!isObj(env) || env.format !== "trellis-sync-enc" || env.v !== 3) return "batch must be a sealed envelope {format: \"trellis-sync-enc\", v: 3, …}";
  for (const k of ["salt", "iv", "data"]) if (typeof env[k] !== "string" || !env[k] || !B64.test(env[k])) return `batch.${k} must be a base64 string`;
  if (!isObj(env.kdf) || typeof env.kdf.name !== "string") return "batch.kdf must describe the key derivation";
  if (!okNode(env.node)) return "batch.node must be the sender's node id";
  if (!Number.isInteger(env.seq) || env.seq < 1) return "batch.seq must be a positive integer";
  const extra = Object.keys(env).filter(k => !["format", "v", "kdf", "salt", "iv", "data", "node", "seq"].includes(k));
  if (extra.length) return `unexpected field ${String(extra[0]).slice(0, 40)} in a sealed batch`;
  return null;
}

module.exports = { NODE_RE, bad, checkHead, vectorOf, checkEpoch, orElse, validate, checkBatch };
