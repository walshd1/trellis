/* Vendored from the Trellis app (lib/live-text.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/live-text.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisLiveText = (() => {
const Y = typeof TrellisY !== "undefined" ? TrellisY : typeof require === "function" ? require("./yjs.js") : undefined;

const LIMITS = Object.freeze({ MAX_RUNS: 20000, MAX_CHARS: 65536, MAX_TOTAL: 262144, MAX_INSERT: 1024, MAX_RANGES: 64, MAX_UPDATE: 4096, MAX_WAIT: 65536, MAX_STATE: 1048576, MAX_COUNTER: 2147483647 });
const SITE_RE = /^[a-z0-9]{1,16}$/;
const BASE = "0";
const BASE_CLIENT = 1, MAX_CLIENT = 0xffffffff, ROOT = "t", MAX_STRUCTS = 64;
const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const b64Len = ( bytes) => Math.ceil(bytes / 3) * 4;
const isObj = ( v) => !!v && typeof v === "object" && !Array.isArray(v);
const isHigh = ( c) => c >= 0xd800 && c <= 0xdbff;
const isLow = ( c) => c >= 0xdc00 && c <= 0xdfff;
const siteOk = ( s) => typeof s === "string" && SITE_RE.test(s) && s !== BASE;
const ctrOk = ( c) => Number.isInteger(c) && c >= 0 && c <= LIMITS.MAX_COUNTER;
const clientOk = ( c) => Number.isInteger(c) && c >= 1 && c <= MAX_CLIENT;
const idOk = ( id) => Array.isArray(id) && id.length === 2 && typeof id[0] === "string" && ctrOk(id[1]);
function clientOf(site) { let h = 2166136261; for (let i = 0; i < site.length; i++) { h ^= site.charCodeAt(i); h = Math.imul(h, 16777619); } h >>>= 0; return h < 2 ? h + 2 : h; }
function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, (bytes.subarray(i, i + 8192))); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function wellFormed(s) {
  if (typeof s !== "string") return "";
  if (!/[\ud800-\udfff]/.test(s)) return s;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (isHigh(c) && isLow(s.charCodeAt(i + 1))) { out += s[i] + s[i + 1]; i++; } else out += isHigh(c) || isLow(c) ? "\ufffd" : s[i];
  }
  return out;
}
function cut(x, k, size) { let end = Math.min(x.length, k + size); if (end < x.length && isHigh(x.charCodeAt(end - 1)) && isLow(x.charCodeAt(end))) end += end - k > 1 ? -1 : 1; return end; }

function inspect(bytes, state) {
  let dec; try { dec = Y.decodeUpdate(bytes); } catch (e) { return null; }
  if (!dec || !Array.isArray(dec.structs) || dec.structs.length > (state ? LIMITS.MAX_RUNS : MAX_STRUCTS)) return null;
  let ins = 0;
  for (const s of dec.structs) {
    if (!(s instanceof Y.Item) || !(s.content instanceof Y.ContentString) || s.parentSub !== null) return null;
    if (!(s.parent === ROOT || (s.parent === null && (s.origin !== null || s.rightOrigin !== null)))) return null;
    if (!clientOk(s.id.client) || (s.id.client === BASE_CLIENT && !state) || !ctrOk(s.id.clock) || s.length < 1 || s.id.clock + s.length - 1 > LIMITS.MAX_COUNTER) return null;
    ins += s.length;
  }
 const del = [];
  for (const [client, list] of dec.ds.clients) {
    if (!clientOk(client)) return null;
    for (const r of list) { if (!ctrOk(r.clock) || !Number.isInteger(r.len) || r.len < 1 || r.clock + r.len - 1 > LIMITS.MAX_COUNTER) return null; del.push([client, r.clock, r.len]); }
  }
  if (state ? ins > LIMITS.MAX_TOTAL || del.length > LIMITS.MAX_RUNS : ins > LIMITS.MAX_INSERT || del.length > LIMITS.MAX_RANGES || (!dec.structs.length && !del.length)) return null;
  return { ins, structs: (dec.structs), del };
}
function parse(op) {
  if (!isObj(op) || typeof op.u !== "string" || !op.u.length || op.u.length > b64Len(LIMITS.MAX_UPDATE) || !B64_RE.test(op.u)) return null;
  const bytes = unb64(op.u), info = inspect(bytes, false);
  return info ? { u: op.u, bytes, info } : null;
}
function validOp(op) { const p = parse(op); return p ? { u: p.u } : null; }
function validOps(ops) {
  if (!Array.isArray(ops)) return null;
  const out = []; for (const o of ops) { const v = validOp(o); if (!v) return null; out.push(v); }
  return out;
}
function diff(a, b) {
  const m = Math.min(a.length, b.length);
  let p = 0; while (p < m && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  if (p > 0 && isHigh(a.charCodeAt(p - 1))) p--;
  let s = 0; while (s < m - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  if (s > 0 && isLow(a.charCodeAt(a.length - s))) s--;
  return { pos: p, del: a.length - p - s, ins: b.slice(p, b.length - s) };
}

function wrap(site, y) {
  const me = clientOf(site), text = y.getText(ROOT), store = y.store;
  y.clientID = me;
  let dropped = 0;
  const siteOf = ( c) => (c === me ? site : c === BASE_CLIENT ? BASE : "#" + c.toString(36));
  const clientOfSite = ( s) => (s === site ? me : s === BASE ? BASE_CLIENT : /^#[0-9a-z]{1,7}$/.test(s) ? parseInt(s.slice(1), 36) : 0);
 let cap = (null);
  y.on("update", ( u, origin, d, tr) => { if (cap && tr.local) cap.push(u); });
  function local(fn) {
 const got = []; cap = got; try { y.transact(fn); } finally { cap = null; }
    return got.length ? { u: b64(got.length === 1 ? got[0] : Y.mergeUpdates(got)) } : null;
  }
  function counts() { let runs = 0, total = 0; store.clients.forEach(( list) => { runs += list.length; const l = list[list.length - 1]; total += l.id.clock + l.length; }); return { runs, total }; }
  const waiting = () => (store.pendingStructs ? store.pendingStructs.update.length : 0) + (store.pendingDs ? store.pendingDs.length : 0);
  function indexOf(client, clock, assoc) {
    try { const a = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON({ type: null, tname: ROOT, item: { client, clock }, assoc }), y); return a ? a.index : null; } catch (e) { return null; }
  }
  function inPair(pos) { if (pos <= 0 || pos >= text.length) return false; const t = text.toString(); return isHigh(t.charCodeAt(pos - 1)) && isLow(t.charCodeAt(pos)); }
  function insert(pos, x0) {
    const x = wellFormed(x0); if (!x.length || x.length > LIMITS.MAX_INSERT) return null;
    const c = counts(); if (text.length + x.length > LIMITS.MAX_CHARS || c.total + x.length > LIMITS.MAX_TOTAL || c.runs + 2 > LIMITS.MAX_RUNS) return null;
    let at = Math.max(0, Math.min(text.length, pos | 0)); if (inPair(at)) at--;
    return local(() => text.insert(at, x));
  }
  function remove(pos, len) {
    pos = Math.max(0, pos | 0); len = Math.min(len | 0, text.length - pos); if (len <= 0) return [];
    if (inPair(pos)) { pos--; len++; } if (inPair(pos + len)) len++;
 const cuts = []; let left = pos, need = len, at = pos, start = pos, n = 0, lastClient = 0, lastEnd = -1;
    for (let it = text._start; it && need > 0; it = it.right) {
      if (it.deleted) continue;
      if (left >= it.length) { left -= it.length; continue; }
      const take = Math.min(it.length - left, need);
      if (!(lastClient === it.id.client && lastEnd === it.id.clock + left)) { if (n === LIMITS.MAX_RANGES) { cuts.push([start, at - start]); start = at; n = 0; } n++; }
      lastClient = it.id.client; lastEnd = it.id.clock + left + take;
      at += take; need -= take; left = 0;
    }
    cuts.push([start, at - start]);
    const ops = [];
    for (let k = cuts.length - 1; k >= 0; k--) { const op = local(() => text.delete(cuts[k][0], cuts[k][1])); if (op) ops.unshift(op); }
    return ops;
  }
  function edit(pos, delLen, x0, chunk) {
    const x = wellFormed(x0);
    if (x && text.length - Math.max(0, delLen) + x.length > LIMITS.MAX_CHARS) return null;
    const out = delLen > 0 ? remove(pos, delLen) : [];
    const size = chunk && chunk > 0 ? Math.min(chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
    for (let k = 0; k < x.length;) { const end = cut(x, k, size), op = insert(pos + k, x.slice(k, end)); if (!op) return null; out.push(op); k = end; }
    return out;
  }
  function typeAfter(id, x0, chunk, out) {
    const x = wellFormed(x0); if (!(id === null || idOk(id))) return false;
    const client = id === null ? 0 : clientOfSite(id[0]); if (id !== null && !client) return false;
    const at = id === null ? 0 : indexOf(client, id[1], -1); if (at === null) return false;
    const size = chunk && chunk > 0 ? Math.min(chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
    for (let k = 0; k < x.length;) { const end = cut(x, k, size), op = insert(at + k, x.slice(k, end)); if (!op) return false; out.push(op); k = end; }
    return true;
  }
  function insertAfter(id, x) {
    if (typeof x !== "string" || !x.length || x.length > LIMITS.MAX_INSERT) return null;
 const out = [];
    return typeAfter(id, x, LIMITS.MAX_INSERT, out) && out.length === 1 ? out[0] : null;
  }
  function removeIds(ranges) {
    if (!Array.isArray(ranges) || ranges.length > LIMITS.MAX_RANGES) return null;
    try {
      return local(() => {
        for (const r of ranges) {
          if (!Array.isArray(r) || r.length !== 3 || !idOk([r[0], r[1]]) || !Number.isInteger(r[2]) || r[2] < 1) continue;
          const client = clientOfSite(r[0]); if (!client) continue;
          const last = Math.min(r[1] + r[2], Y.getState(store, client));
          for (let k = r[1]; k < last;) {
            const it = Y.getItem(store, Y.createID(client, k)), end = Math.min(last, it.id.clock + it.length);
            if (!it.deleted) { const at = indexOf(client, k, 0); if (at === null) break; text.delete(at, end - k); }
            k = end;
          }
        }
      });
    } catch (e) { return null; }
  }
  function removed(r) {
    if (r[1] + r[2] > Y.getState(store, r[0])) return false;
    for (let k = r[1]; k < r[1] + r[2];) { const it = Y.getItem(store, Y.createID(r[0], k)); if (!it.deleted) return false; k = it.id.clock + it.length; }
    return true;
  }
  function apply(op) {
    const p = parse(op); if (!p) return "bad";
    try {
      const info = p.info;
      if (info.structs.every(s => s.id.clock + s.length <= Y.getState(store, s.id.client)) && info.del.every(removed)) return "dup";
      const c = counts();
      if (text.length + info.ins > LIMITS.MAX_CHARS || c.total + info.ins > LIMITS.MAX_TOTAL || c.runs + 2 * (info.structs.length + info.del.length) > LIMITS.MAX_RUNS) { dropped++; return "full"; }
      const len = text.length;
      y.clientID = 0; try { Y.applyUpdate(y, p.bytes); } finally { y.clientID = me; }
      if (waiting() > LIMITS.MAX_WAIT) { dropped++; return "full"; }
      return counts().total !== c.total || text.length !== len ? "ok" : "wait";
    } catch (e) { return "bad"; }
  }
  function applyAll( ops) {
    const out = ({ ok: 0, dup: 0, wait: 0, bad: 0, full: 0 });
    if (!Array.isArray(ops)) { out.bad++; return out; }
    for (const o of ops) { const r = apply(o); out[r] = (out[r] || 0) + 1; }
    return out;
  }
  function relPos(pos, assoc) { return { p: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, Math.max(0, Math.min(text.length, pos | 0)), assoc < 0 ? -1 : 0)) }; }
  function posOf(rel) {
    if (!isObj(rel) || !isObj(rel.p)) return null;
    try { const a = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(rel.p), y); return a && a.type === text ? a.index : null; } catch (e) { return null; }
  }
  function snapshot() { return { v: 2, u: b64(Y.encodeStateAsUpdate(y)) }; }
  function runs() { const out = []; for (let it = text._start; it; it = it.right) out.push({ s: siteOf(it.id.client), c: it.id.clock, n: it.length, t: it.content.str, d: !!it.deleted }); return out; }
  return {
    site, apply, applyAll, insert, insertAfter, typeAfter, remove, removeIds, edit, relPos, posOf, snapshot, runs,
    text: () => (text.toString()),
    length: () => (text.length),
    stats: () => { const c = counts(); return { runs: c.runs, chars: text.length, total: c.total, clock: Y.getState(store, me), waiting: waiting(), dropped }; },
  };
}
function create(site, baseText) {
  if (!siteOk(site)) return null;
  const b = wellFormed(baseText); if (b.length > LIMITS.MAX_CHARS) return null;
  const y = new Y.Doc({ gc: false }); y.clientID = BASE_CLIENT;
  if (b.length) y.getText(ROOT).insert(0, b);
  return wrap(site, y);
}
function load( site, snap) {
  if (!siteOk(site) || !isObj(snap) || snap.v !== 2 || typeof snap.u !== "string" || snap.u.length > b64Len(LIMITS.MAX_STATE) || !B64_RE.test(snap.u)) return null;
  const bytes = unb64(snap.u); if (!inspect(bytes, true)) return null;
  const y = new Y.Doc({ gc: false }); y.clientID = 0;
  try { Y.applyUpdate(y, bytes); } catch (e) { return null; }
  if (y.store.pendingStructs || y.store.pendingDs) return null;
  const d = wrap(site, y), st = d.stats();
  return st.chars > LIMITS.MAX_CHARS || st.total > LIMITS.MAX_TOTAL || st.runs > LIMITS.MAX_RUNS ? null : d;
}
function joinMerge(doc, text, o) {
  const opts = o || {}; const M = typeof text === "string" ? text : "";
  const rs = doc.runs(); let F = ""; const ids = ([]);
  for (const r of rs) { F += r.t; ids.push(r); }
  const idAt = k => { let left = k; for (const r of ids) { if (left < r.n) return [r.s, r.c + left]; left -= r.n; } return null; };
  const own = opts.own || (() => false);
  let p = 0; while (p < F.length && p < M.length && !own(p) && F.charCodeAt(p) === M.charCodeAt(p)) p++;
  let s = 0; while (s < F.length - p && s < M.length - p && !own(M.length - 1 - s) && F.charCodeAt(F.length - 1 - s) === M.charCodeAt(M.length - 1 - s)) s++;
  const fm = F.slice(p, F.length - s), mm = M.slice(p, M.length - s), n = fm.length, m = mm.length;
  if (n * m > MAX_CELLS) return { ok: false, ops: [], matched: 0 };
 const at = new Int32Array(m).fill(-1);
  let common = 0;
  if (n && m) {
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    const same = ( i, j) => fm.charCodeAt(i) === mm.charCodeAt(j) && !own(p + j);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = same(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) { if (same(i, j)) { at[j] = i; common++; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  }
  const matched = p + s + common;
  if (opts.minShare && M.length > 8 && matched < opts.minShare * M.length) return { ok: false, ops: [], matched };
  const allow = opts.allow || (() => true); const size = opts.chunk && opts.chunk > 0 ? Math.min(opts.chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
 const ops = []; let last = p > 0 ? p - 1 : -1;
  for (let j = 0; j < m;) {
    if (at[j] >= 0) { last = p + at[j]; j++; continue; }
    let k = j, chunk = ""; while (k < m && at[k] < 0) { if (allow(p + k)) chunk += mm[k]; k++; }
    if (chunk && !doc.typeAfter(last >= 0 ? idAt(last) : null, chunk, size, ops)) return { ok: false, ops, matched };
    j = k;
  }
  return { ok: true, ops, matched };
}
const MAX_CELLS = 1000000;

return { create, load, validOp, validOps, diff, joinMerge, LIMITS, SITE_RE, BASE };
})();
if (typeof module === "object" && module) module.exports = TrellisLiveText;
