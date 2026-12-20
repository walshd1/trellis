// Generated from app/src/lib/gc-mark.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisGcMark = (() => {
const SKEW_MS = 5 * 60 * 1000, STALE_DAYS = 90, DAY = 864e5;
const NODE_RE = /^[0-9a-z]{1,16}$/;
const plain = ( o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = ( o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
const ms = ( v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const hlcMs = h => (typeof h === "string" && /^[0-9a-z]{13}/.test(h) ? parseInt(h.slice(0, 9), 36) : 0);
function fromObj(o) { const m = new Map(); if (!plain(o)) return m; for (const k of Object.keys(o)) { const v = ms(o[k]); if (NODE_RE.test(k) && v !== null) m.set(k, v); } return m; }
function toObj(m) { const o = ({}); [...m.keys()].sort().forEach(k => { o[k] = (m.get(k)); }); return o; }
function raise(a, b) { const m = fromObj(a); fromObj(b).forEach((v, k) => { if (!( (m.get(k)) >= v)) m.set(k, v); }); return toObj(m); }

function coverage(o) {
  const vec = plain(o.vector) ? o.vector : {}, hwAt = plain(o.hwAt) ? o.hwAt : {};
 const out = new Map();
  const cap = Number.isSafeInteger(o.now) ? o.now : Infinity;
 const up = (n, v) => { if (ms(v) !== null) v = Math.min(v, cap); if (ms(v) !== null && !( (out.get(n)) >= v)) out.set(n, v); };
  for (const [n, kid] of o.nodes) {
    if (n === o.own) { up(n, o.ownHw); continue; }
    const at = Number(own(vec, n) ? vec[n] : 0) || 0;
    const b = own(hwAt, n) ? hwAt[n] : null; if (plain(b) && Number(b.seq) <= at) up(n, b.hw);
    const h = o.haves && o.haves.get(kid);
    if (h && h.node === n && plain(h.low) && plain(h.vector) && at >= (Number(own(h.vector, n) ? h.vector[n] : 0) || 0)) up(n, own(h.low, n) ? h.low[n] : null);
  }
  return toObj(out);
}

function record(hist, seq, low) {
  const out = (Array.isArray(hist) ? hist : []).filter(e => Array.isArray(e) && Number.isSafeInteger(e[0]) && plain(e[1]) && e[0] < seq);
  const last = (Array.isArray(hist) ? hist : []).find(e => Array.isArray(e) && e[0] === seq);
  out.push([seq, last ? raise(last[1], low) : raise({}, low)]);
  return out.slice(-MAX_HIST);
}
const MAX_HIST = 16;

function watermark(o) {
  const staleMs = o.staleMs || STALE_DAYS * DAY; const now = o.now;
 const below = new Map(); const counted = [], stale = [];
  const nodes = ([]); const devs = ([]); const removed = ([]); let why = "";
  for (const m of o.members) {
    if (!m) continue;
    if (m.status !== "active") { if (m.status === "removed") (m.nodes || []).forEach(( n) => { const c = plain(m.cut) && own(m.cut, n) ? ms(m.cut[n]) : null; removed.push([n, c === null ? Infinity : c]); }); continue; }
    if (!(m.nodes || []).length) continue;
    m.nodes.forEach(( n) => nodes.push(n));
    let d;
    if (m.kid === o.me) d = { node: o.myNode, vector: o.myVector, hist: o.myHist, legacy: o.myLegacyAt };
    else {
      const p = o.peers && o.peers.get(m.kid); const seen = p ? Number(p.seen) || 0 : hlcMs(m.addedAt);
      if (!(now - seen <= staleMs)) { stale.push(m.kid); continue; }
      const h = p && p.have; d = h ? { node: h.node, vector: h.vector, hist: p.hist, legacy: h.legacyAt } : null;
    }
    counted.push(m.kid);
    if (d && ms(d.legacy) !== null && now - (d.legacy) <= staleMs) why = "legacy";
    devs.push(d && plain(d.vector) && Array.isArray(d.hist) && d.hist.length ? d : null);
  }
  if (why) return { below, counted, stale, why };
  if (devs.some(d => !d)) return { below, counted, stale, why: "unknown" };
 const at = (v, n) => Number(own(v, n) ? v[n] : 0) || 0;
  for (const [r, cut] of removed) { const ps = new Set(devs.map(d => Math.min(at(d.vector, r), cut))); if (ps.size > 1) return { below, counted, stale, why: "removed_lag" }; }
  const safe = [];
  for (const d of devs) {
    let G = Infinity; for (const e of devs) G = Math.min(G, at(e.vector, d.node));
    let s = null; for (const e of d.hist) if (Array.isArray(e) && Number(e[0]) <= G) s = e[1];
    if (!plain(s)) return { below, counted, stale, why: "unknown" };
    safe.push(fromObj(s));
  }
  for (const n of nodes) {
    let w = Infinity; for (const l of safe) { const v = l.get(n); if (v === undefined) { w = -1; break; } if (v < w) w = v; }
    if (w >= 0 && w !== Infinity) below.set(n, w);
  }
  return { below, counted, stale, why };
}

function bound(o, now) {
  const m = fromObj(o); if (!Number.isSafeInteger(now)) return toObj(m);
  m.forEach((v, k) => { if (v > now + SKEW_MS) m.set(k, now + SKEW_MS); }); return toObj(m);
}
function vouched(gc, cred) {
  const c = fromObj(cred); const out = (new Map());
  fromObj(gc).forEach((v, n) => { const x = c.get(n); if (x !== undefined) out.set(n, Math.min(v, x)); });
  return toObj(out);
}

function stale(peerGc, myLow) {
  const g = fromObj(peerGc), l = fromObj(myLow);
  for (const [n, w] of g) { const v = l.get(n); if (v === undefined || w - SKEW_MS > v) return true; }
  return false;
}

function filterKnown(snap, local, low, clkOf, upTo) {
  if (!plain(snap) || !plain(local)) return snap; const cov = fromObj(low); if (!cov.size) return snap;
  const HLC = /^[0-9a-z]{13}[0-9a-z]{1,16}$/; let out = null;
  const knownAll = c => Object.keys(c).every(k => { if (k === "@") return true; const v = c[k]; return typeof v === "string" && v.split(/[~+:]/).every(p => { if (!p || !HLC.test(p)) return true; const w = cov.get(p.slice(13)); return w !== undefined && (upTo ? hlcMs(p) <= w : hlcMs(p) < w - SKEW_MS); }); });
  for (const col of ["tasks", "projects", "pages"]) {
    const S = plain(snap[col]) ? snap[col] : null, L = plain(local[col]) ? local[col] : null; if (!S || !L) continue; let copy = null;
    for (const id of Object.keys(S)) { if (!own(L, id) || !plain(S[id])) continue; const x = S[id], y = L[id]; const c = clkOf(x);
      if (!c || !knownAll(c) || !plain(y) || (Number(x.updatedAt) || 0) > (Number(y.updatedAt) || 0) || (Number(x.tsdAt) || 0) > (Number(y.tsdAt) || 0) || !x.deletedAt !== !y.deletedAt) continue; copy = copy || Object.assign({}, S); copy[id] = L[id]; }
    if (copy) { out = out || Object.assign({}, snap); out[col] = copy; }
  }
  return out || snap;
}


return { coverage, watermark, record, filterKnown, stale, bound, vouched, raise, toObj, fromObj, hlcMs, SKEW_MS, STALE_DAYS };
})();
if (typeof module === "object" && module) module.exports = TrellisGcMark;
