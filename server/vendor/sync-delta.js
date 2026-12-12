/* Vendored from the Trellis app (lib/sync-delta.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/sync-delta.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisSyncDelta = (() => {
const SM = typeof TrellisSyncMerge !== "undefined" ? TrellisSyncMerge : typeof require === "function" ? require("./sync-merge.js") : undefined;
const CF = SM.CF;
const V = 1;
const COLLS = ["tasks", "projects", "pages"];
const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
const MAX_ENTRY_OPS = 500, MAX_REQ_ENTRIES = 1000, MAX_REQ_OPS = 5000, MAX_PATCH_PARTS = 1200, MAX_SPLICES = 16, MAX_ID = 200;
const NODE_RE = /^[0-9a-z]{1,16}$/;
const HASH_RE = /^h[0-9a-f]{32}$/;
const own = ( o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const plain = ( o) => !!o && typeof o === "object" && !Array.isArray(o);
const J = ( v) => JSON.stringify(v === undefined ? null : v);
const clone = ( v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const UNSAFE = SM.UNSAFE_KEY;
const rhash = json => "h" + CF.hash128(String(json));
class DeltaError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const bad = ( m) => { throw new DeltaError("bad_patch", m); };
const okKey = ( k) => typeof k === "string" && k.length > 0 && k.length <= 200 && !UNSAFE(k);

function keysOf(kind, arr, cap = CF.MAX_ITEMS) {
  if (!Array.isArray(arr) || arr.length > cap) return null;
  const out = [], seen = new Set();
  for (const it of arr) { const k = CF.keyOf(kind, it); if (k === null || seen.has(k)) return null; seen.add(k); out.push(k); }
  return out;
}
function arrayDiff(kind, A, N, cap) {
  const ka = keysOf(kind, A, cap), kn = keysOf(kind, N, cap); if (!ka || !kn) return null;
 const am = new Map(); ka.forEach((k, i) => am.set(k, A[i]));
  const put = ([]); kn.forEach((k, i) => { const a = am.get(k); if (a === undefined || J(a) !== J(N[i])) put.push([k, N[i]]); });
  const ns = new Set(kn); const del = ka.filter(k => !ns.has(k));
  const naive = ka.filter(k => ns.has(k)).concat(kn.filter(k => !am.has(k)));
 const d = {}; if (put.length) d.put = put; if (del.length) d.del = del;
  if (naive.join("\u0000") !== kn.join("\u0000")) d.ord = kn;
  return d;
}
function applyArray(kind, A, d, cap = CF.MAX_ITEMS) {
  const ka = keysOf(kind, A, cap); if (!ka) bad("the array is not keyed");
  if (!plain(d)) bad("array part");
 const m = new Map(); const keys = ((ka)); keys.forEach((k, i) => m.set(k, A[i]));
  const del = new Set(Array.isArray(d.del) ? d.del : []); if (d.del !== undefined && !Array.isArray(d.del)) bad("del");
  del.forEach(k => { if (!m.has(k)) bad("del of a missing item"); });
  const order = keys.filter(k => !del.has(k));
  if (d.put !== undefined && !Array.isArray(d.put)) bad("put");
  for (const pr of d.put || []) {
    if (!Array.isArray(pr) || pr.length !== 2 || !okKey(pr[0]) || del.has(pr[0])) bad("put item");
    if (CF.keyOf(kind, pr[1]) !== pr[0]) bad("put item key");
    if (!m.has(pr[0])) order.push(pr[0]);
    m.set(pr[0], clone(pr[1]));
  }
  let fin = order;
  if (d.ord !== undefined) {
    if (!Array.isArray(d.ord) || d.ord.length !== order.length) bad("ord");
    const want = new Set(order); const seen = new Set();
    for (const k of d.ord) { if (!want.has(k) || seen.has(k)) bad("ord"); seen.add(k); }
    fin = d.ord;
  }
  if (fin.length > cap) bad("too many items");
  return fin.map(k => m.get(k));
}
function splice(a, b) {
  const n = Math.min(a.length, b.length); let i = 0;
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  let j = 0; while (j < n - i && a.charCodeAt(a.length - 1 - j) === b.charCodeAt(b.length - 1 - j)) j++;
  return [i, a.length - i - j, b.slice(i, b.length - j)];
}

function diff(coll, base, next) {
  if (!plain(base) || !plain(next)) return null;
 const p = {};
  const s = [], u = [], a = [], t = [];
  for (const k of Object.keys(base)) if (!own(next, k)) u.push(k);
  for (const k of Object.keys(next)) {
    const nv = next[k];
    if (k === "_clk" && plain(base._clk) && plain(nv)) {
      const bc = base._clk, c = [], cu = [];
      for (const ck of Object.keys(bc)) if (!own(nv, ck)) cu.push(ck);
      for (const ck of Object.keys(nv)) if (!own(bc, ck) || J(bc[ck]) !== J(nv[ck])) c.push([ck, nv[ck]]);
      if (c.length) p.c = c; if (cu.length) p.cu = cu;
      continue;
    }
    if (own(base, k) && J(base[k]) === J(nv)) continue;
    const kind = own(base, k) ? CF.kindOf(coll, k) : null;
    if (kind === "text" && typeof base[k] === "string" && typeof nv === "string") {
      const sp = splice(base[k], nv);
      if (sp[2].length + 24 < J(nv).length) { t.push([k, sp[0], sp[1], sp[2]]); continue; }
    } else if ((kind === "id" || kind === "set") && Array.isArray(base[k]) && Array.isArray(nv)) {
      const d = arrayDiff(kind, base[k], nv, CF.itemCap(coll, k));
      if (d && J(d).length < J(nv).length) { a.push([k, d]); continue; }
    }
    s.push([k, nv]);
  }
  if (s.length) p.s = s; if (u.length) p.u = u; if (a.length) p.a = a; if (t.length) p.t = t;
  const want = J(next);
  let cand; try { cand = patch(coll, base, p); } catch (e) { return null; }
  if (J(cand) === want) return p;
  if (J(Object.keys(cand)) !== J(Object.keys(next))) p.ko = Object.keys(next);
  if (plain(cand._clk) && plain(next._clk) && J(Object.keys(cand._clk)) !== J(Object.keys(next._clk))) p.co = Object.keys(next._clk);
  try { return J(patch(coll, base, p)) === want ? p : null; } catch (e) { return null; }
}
function reorder(o, ko) {
  if (!Array.isArray(ko)) bad("key order");
  const ks = Object.keys(o); if (ko.length !== ks.length) bad("key order");
 const out = {}; const have = new Set(ks);
  for (const k of ko) { if (!have.has(k) || own(out, k)) bad("key order"); out[k] = o[k]; }
  return out;
}
function patch(coll, base, p) {
  if (!plain(base)) bad("no base record");
  const err = checkPatch(p); if (err) bad(err);
 const r = Object.assign({}, base);
  const touched = new Set();
  const mark = ( k) => { if (touched.has(k)) bad("field patched twice"); touched.add(k); };
  for (const k of p.u || []) { mark(k); delete r[k]; }
  for (const [k, v] of p.s || []) { mark(k); r[k] = clone(v); }
  for (const [k, d] of p.a || []) {
    mark(k); const kind = CF.kindOf(coll, k); if (kind !== "id" && kind !== "set") bad("not an array field");
    r[k] = applyArray( (kind), base[k], d, CF.itemCap(coll, k));
  }
  for (const [k, at, del, ins] of p.t || []) {
    mark(k); if (CF.kindOf(coll, k) !== "text" || typeof base[k] !== "string") bad("not a text field");
    const sv = base[k]; if (at + del > sv.length) bad("splice out of range");
    r[k] = sv.slice(0, at) + ins + sv.slice(at + del);
  }
  if (p.c || p.cu) {
    if (touched.has("_clk")) bad("_clk patched twice");
    if (!plain(base._clk)) bad("no clocks to patch");
 const c = Object.assign({}, base._clk);
    for (const k of p.cu || []) { if (!own(c, k)) bad("cu of a missing entry"); delete c[k]; }
    for (const [k, v] of p.c || []) c[k] = v;
    r._clk = p.co ? reorder(c, p.co) : c;
  } else if (p.co) {
    if (!plain(r._clk)) bad("no clocks to order"); r._clk = reorder(r._clk, p.co);
  }
  return p.ko ? reorder(r, p.ko) : r;
}
const isPairList = ( l) => Array.isArray(l) && l.every(x => Array.isArray(x) && x.length === 2 && okKey(x[0]));
const isKeyList = ( l) => Array.isArray(l) && l.every(okKey);
function checkPatch(p) {
  if (!plain(p)) return "a patch must be an object";
  for (const k of Object.keys(p)) if (!["s", "u", "a", "t", "c", "cu", "ko", "co"].includes(k)) return `unknown patch part ${String(k).slice(0, 20)}`;
  let n = 0;
  if (p.s !== undefined) { if (!isPairList(p.s)) return "s must list [field, value] pairs"; n += p.s.length; }
  if (p.u !== undefined) { if (!isKeyList(p.u)) return "u must list fields"; n += p.u.length; }
  if (p.c !== undefined) { if (!isPairList(p.c) || p.c.some(( x) => typeof x[1] !== "string" && typeof x[1] !== "number")) return "c must list [key, clock] pairs"; n += p.c.length; }
  if (p.cu !== undefined) { if (!isKeyList(p.cu)) return "cu must list keys"; n += p.cu.length; }
  for (const o of ["ko", "co"]) if (p[o] !== undefined) { if (!isKeyList(p[o]) || p[o].length > 1100) return `${o} must list keys`; }
  if (p.a !== undefined) {
    if (!Array.isArray(p.a)) return "a must list [field, items] pairs";
    for (const x of p.a) {
      if (!Array.isArray(x) || x.length !== 2 || !okKey(x[0]) || !plain(x[1])) return "a must list [field, items] pairs";
      const d = x[1];
      for (const dk of Object.keys(d)) if (!["put", "del", "ord"].includes(dk)) return "unknown array part";
      if (d.put !== undefined) { if (!isPairList(d.put)) return "put must list [key, item] pairs"; n += d.put.length; }
      if (d.del !== undefined) { if (!isKeyList(d.del)) return "del must list keys"; n += d.del.length; }
      if (d.ord !== undefined) { if (!isKeyList(d.ord)) return "ord must list keys"; n += d.ord.length; }
    }
  }
  if (p.t !== undefined) {
    if (!Array.isArray(p.t) || p.t.length > MAX_SPLICES) return "t must list splices";
    for (const x of p.t) if (!Array.isArray(x) || x.length !== 4 || !okKey(x[0]) || !Number.isInteger(x[1]) || x[1] < 0 || !Number.isInteger(x[2]) || x[2] < 0 || typeof x[3] !== "string") return "t must list [field, at, del, ins] splices";
  }
  if (n > MAX_PATCH_PARTS) return `a patch may change at most ${MAX_PATCH_PARTS} fields, items and clock entries`;
  return null;
}

function opFor(coll, id, prevJson, rec, json) {
  const nj = json || J(rec); if (prevJson === nj) return null;
  const h = rhash(nj);
  if (!prevJson) return { coll, id, kind: "rec", b: "", h, rec: JSON.parse(nj) };
  let base = null; try { base = JSON.parse(prevJson); } catch (e) { base = null; }
  const p = base ? diff(coll, base, JSON.parse(nj)) : null;
  const b = rhash(prevJson);
  if (!p || J(p).length >= nj.length) return { coll, id, kind: "rec", b, h, rec: JSON.parse(nj) };
  return { coll, id, kind: "patch", b, h, p };
}
function reconstruct(coll, start, ops) {
  let cur = start, cj = start === undefined ? undefined : J(start), tomb = 0;
  for (const op of ops) {
    if (op.kind === "rec") { cur = op.rec; cj = J(cur); if (op.h && rhash(cj) !== op.h) return { ok: false, why: "hash" }; }
    else if (op.kind === "patch") {
      if (cur === undefined || rhash( (cj)) !== op.b) return { ok: false, why: "base" };
      try { cur = patch(coll, cur, op.p); } catch (e) { return { ok: false, why: "bad_patch" }; }
      cj = J(cur); if (rhash(cj) !== op.h) return { ok: false, why: "hash" };
    } else if (op.kind === "purge") { tomb = Math.max(tomb, Number(op.at) || 0); cur = undefined; cj = undefined; }
    else return { ok: false, why: "full" };
  }
  return { ok: true, rec: cur, tomb, json: cj };
}
function incoming(coll, op, curJson, cur) {
  const ch = curJson === undefined ? "" : rhash(curJson);
  if (op.kind === "purge") {
    if (curJson === undefined) return { act: "skip" };
    const r = cur || JSON.parse(curJson); const at = Number(op.at) || 0;
    const keep = r.deletedAt ? SM.opTime(r) > at : SM.liveSurvives(r, at, null);
    return keep ? { act: "skip" } : { act: "delete", at };
  }
  if (op.h && ch === op.h) return { act: "skip" };
  if (op.kind === "rec") return curJson === undefined || ch === op.b ? { act: "put", rec: clone(op.rec) } : { act: "merge", rec: clone(op.rec) };
  if (op.kind === "patch" && ch && ch === op.b) {
    try { const rec = patch(coll, cur || JSON.parse( (curJson)), op.p); if (rhash(J(rec)) === op.h) return { act: "put", rec }; } catch (e) { }
  }
  return { act: "unresolved" };
}
const isTime = ( v) => typeof v === "number" && isFinite(v) && v >= 0;
const isHash = ( v) => typeof v === "string" && HASH_RE.test(v);
const okId = ( id) => typeof id === "string" && id.length > 0 && id.length <= MAX_ID && !/[\s\u0000-\u001f\u007f-\u009f"'`<>&]/.test(id) && !UNSAFE(id);
function checkOp(op) {
  if (!plain(op)) return "an op must be an object";
  if (!COLLS.includes(op.coll)) return "op.coll must be tasks, projects or pages";
  if (!okId(op.id)) return "op.id must be a record id";
  if (typeof op.kind !== "string" || !own(KINDS, op.kind)) return "op.kind must be patch, rec, purge or full";
  if (op.kind === "patch") { if (!isHash(op.b) || !isHash(op.h)) return "a patch needs its b and h hashes"; return checkPatch(op.p); }
  if (op.kind === "rec") { if ((op.b !== "" && !isHash(op.b)) || !isHash(op.h)) return "a record op needs its h hash"; if (!plain(op.rec) || op.rec.id !== op.id) return "op.rec must be the record with that id"; }
  if (op.kind === "purge" && !isTime(op.at)) return "a purge needs its time";
  return null;
}
function checkEntry(e, caps) {
  if (!plain(e)) return "an entry must be an object";
  if (!SM.validClock(e.id)) return "entry.id must be an HLC";
  if (typeof e.node !== "string" || !NODE_RE.test(e.node)) return "entry.node must be a node id";
  if (!Number.isInteger(e.seq) || e.seq < 1) return "entry.seq must be a positive integer";
  if (e.at !== undefined && !isTime(e.at)) return "entry.at must be epoch ms";
  const max = (caps && caps.maxOps) || MAX_ENTRY_OPS;
  if (!Array.isArray(e.ops) || e.ops.length > max) return `entry.ops must list at most ${max} ops`;
  for (const op of e.ops) { const err = checkOp(op); if (err) return err; }
  return null;
}
function settingsPart(snap, k) {
 const o = { v: snap.settings[k], m: Number((snap.settingsMeta || {})[k]) || 0 };
  const t = (snap.settingsTombstones || {})[k]; if (t && Object.keys(t).length) o.t = t;
  return o;
}
const settingsSig = part => rhash(J([part.m, part.v, part.t || null]));

function fnv64(s) {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
  return [a >>> 0, b >>> 0];
}
const hex8 = ( n) => { const s = (n >>> 0).toString(16); return "00000000".slice(s.length) + s; };
function digestAdd(d, coll, id, json) {
  const [a, b] = fnv64(coll + "/" + id + "\n" + json);
  const x = parseInt(d.slice(0, 8), 16) || 0, y = parseInt(d.slice(8, 16), 16) || 0;
  return hex8(x ^ a) + hex8(y ^ b);
}
const DIGEST0 = "0000000000000000";
function digest(recs) { let d = DIGEST0; for (const [c, id, j] of recs) d = digestAdd(d, c, id, j); return d; }


return { V, COLLS, MAX_ENTRY_OPS, MAX_REQ_ENTRIES, MAX_REQ_OPS, MAX_PATCH_PARTS, MAX_SPLICES, NODE_RE, HASH_RE, DeltaError,
  rhash, diff, patch, checkPatch, keysOf, splice, opFor, reconstruct, incoming, checkOp, checkEntry, okId, settingsPart, settingsSig,
  digest, digestAdd, DIGEST0, J };
})();
if (typeof module === "object" && module) module.exports = TrellisSyncDelta;
