/* Vendored from the Trellis app (lib/seq-text.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/seq-text.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisSeqText = (() => {
const LIMITS = Object.freeze({ MAX_RUNS: 20000, MAX_CHARS: 65536, MAX_TOTAL: 262144, MAX_INSERT: 1024, MAX_RANGES: 256, MAX_WAIT: 1000, MAX_COUNTER: 2147483647 });
const SITE_RE = /^[a-z0-9]{1,16}$/;
const BASE = "0";
const isObj = ( v) => !!v && typeof v === "object" && !Array.isArray(v);
const ctrOk = ( c) => Number.isInteger(c) && c >= 0 && c <= LIMITS.MAX_COUNTER;
const idOk = ( id) => Array.isArray(id) && id.length === 2 && typeof id[0] === "string" && SITE_RE.test(id[0]) && ctrOk(id[1]);

function validOp(op) {
  if (!isObj(op)) return null;
  if (op.i !== undefined) {
    if (op.d !== undefined || !idOk(op.i) || op.i[0] === BASE || !(op.o === null || idOk(op.o))) return null;
    if (typeof op.x !== "string" || !op.x.length || op.x.length > LIMITS.MAX_INSERT || op.i[1] + op.x.length - 1 > LIMITS.MAX_COUNTER) return null;
    return { i: [op.i[0], op.i[1]], o: op.o === null ? null : [op.o[0], op.o[1]], x: op.x };
  }
  if (op.d !== undefined) {
    if (!Array.isArray(op.d) || !op.d.length || op.d.length > LIMITS.MAX_RANGES) return null;
    const d = [];
    for (const r of op.d) {
      if (!Array.isArray(r) || r.length !== 3 || typeof r[0] !== "string" || !SITE_RE.test(r[0]) || !ctrOk(r[1]) || !Number.isInteger(r[2]) || r[2] < 1 || r[2] > LIMITS.MAX_CHARS || r[1] + r[2] - 1 > LIMITS.MAX_COUNTER) return null;
      d.push([r[0], r[1], r[2]]);
    }
    return { d };
  }
  return null;
}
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
const isHigh = ( c) => c >= 0xd800 && c <= 0xdbff;
const isLow = ( c) => c >= 0xdc00 && c <= 0xdfff;

function make(site) {
  if (typeof site !== "string" || !SITE_RE.test(site) || site === BASE) return null;
 const head = { s: "", c: -1, n: 0, t: "", d: true, prev: null, next: null };
 const index = new Map();
 const waiting = new Map();
  const st = { clock: 0, runs: 0, chars: 0, total: 0, waits: 0, dropped: 0 };

  function bsearch(arr, c) { let lo = 0, hi = arr.length - 1, at = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid].c <= c) { at = mid; lo = mid + 1; } else hi = mid - 1; } return at; }
  function find(s, c) { const arr = index.get(s); if (!arr) return null; const k = bsearch(arr, c); if (k < 0) return null; const r = arr[k]; return c < r.c + r.n ? r : null; }
  function addIndex(r) { let arr = index.get(r.s); if (!arr) { arr = []; index.set(r.s, arr); } if (!arr.length || arr[arr.length - 1].c < r.c) arr.push(r); else arr.splice(bsearch(arr, r.c) + 1, 0, r); }
  function split(r, k) {
 const r2 = { s: r.s, c: r.c + k, n: r.n - k, t: r.t.slice(k), d: r.d, prev: r, next: r.next };
    r.t = r.t.slice(0, k);
    r.n = k; if (r.next) r.next.prev = r2; r.next = r2; st.runs++;
    addIndex(r2); return r2;
  }
  function linkAfter(left, r) { r.prev = left; r.next = left.next; if (left.next) left.next.prev = r; left.next = r; st.runs++; addIndex(r); }
  const after = ( c1, s1, c2, s2) => c1 > c2 || (c1 === c2 && s1 > s2);
  function wake(s, c, n) {
    const list = waiting.get(s); if (!list) return;
    const ready = list.filter(w => w.need >= c && w.need < c + n);
    if (!ready.length) return;
    const rest = list.filter(w => !(w.need >= c && w.need < c + n));
    if (rest.length) waiting.set(s, rest); else waiting.delete(s);
    st.waits -= ready.length;
    for (const w of ready) run(w.op);
  }
  function park(op, s, c) {
    if (st.waits >= LIMITS.MAX_WAIT) { st.dropped++; return "full"; }
    const list = waiting.get(s) || []; if (list.some(w => w.op === op)) return "wait";
    list.push({ op, need: c }); waiting.set(s, list); st.waits++; return "wait";
  }
  function run(op) {
    if (op.i) {
      const [s, c] = op.i; const x = op.x; const n = x.length;
      if (find(s, c)) return "dup";
      let left = head;
      if (op.o) {
        const r = find(op.o[0], op.o[1]); if (!r) return park(op, op.o[0], op.o[1]);
        left = op.o[1] < r.c + r.n - 1 ? (split(r, op.o[1] - r.c + 1), r) : r;
      }
      if (st.runs + 2 > LIMITS.MAX_RUNS || st.chars + n > LIMITS.MAX_CHARS || st.total + n > LIMITS.MAX_TOTAL) { st.dropped++; return "full"; }
      let p = left.next, prev = left;
      while (p && after(p.c, p.s, c, s)) { prev = p; p = p.next; }
      if (prev === left && left !== head && left.s === s && left.c + left.n === c && !left.d) { left.t += x; left.n += n; }
      else linkAfter(prev, { s, c, n, t: x, d: false, prev: null, next: null });
      st.chars += n; st.total += n; if (c + n > st.clock) st.clock = c + n;
      wake(s, c, n);
      return "ok";
    }
    for (const [s, c, n] of op.d) {
      for (let k = c; k < c + n;) { const r = find(s, k); if (!r) return park(op, s, k); k = r.c + r.n; }
    }
    let changed = false;
    for (const [s, c, n] of op.d) {
      for (let k = c; k < c + n;) {
        let r = (find(s, k));
        if (r.c < k) r = split(r, k - r.c);
        if (r.c + r.n > c + n) split(r, c + n - r.c);
        if (!r.d) { r.d = true; st.chars -= r.n; changed = true; }
        k = r.c + r.n;
      }
    }
    return changed ? "ok" : "dup";
  }
  function apply(op) {
    const v = validOp(op); if (!v) return "bad";
    try { return run(v); } catch (e) { return "bad"; }
  }
  function applyAll( ops) {
    const out = ({ ok: 0, dup: 0, wait: 0, bad: 0, full: 0 });
    if (!Array.isArray(ops)) { out.bad++; return out; }
    for (const o of ops) { const r = apply(o); out[r] = (out[r] || 0) + 1; }
    return out;
  }
  function text() { let s = ""; for (let r = head.next; r; r = r.next) if (!r.d) s += r.t; return s; }
  function at(pos) { let left = pos; for (let r = head.next; r; r = r.next) { if (r.d) continue; if (left < r.n) return { r, k: left }; left -= r.n; } return null; }
  function insert(pos, x) {
    if (typeof x !== "string" || !x.length) return null;
    if (x.length > LIMITS.MAX_INSERT) return null;
    const len = st.chars; pos = Math.max(0, Math.min(len, pos | 0));
    let o = null; if (pos > 0) { const a = at(pos - 1); if (a) o = [a.r.s, a.r.c + a.k]; }
    const op = { i: [site, st.clock], o, x };
    return run(op) === "ok" ? op : null;
  }
  function remove(pos, len) {
    pos = Math.max(0, pos | 0); len = Math.min(len | 0, st.chars - pos); if (len <= 0) return [];
 const d = []; let left = pos, need = len;
    for (let r = head.next; r && need > 0; r = r.next) {
      if (r.d) continue;
      if (left >= r.n) { left -= r.n; continue; }
      const take = Math.min(r.n - left, need); const s = r.s, c = r.c + left;
      const last = d[d.length - 1];
      if (last && last[0] === s && last[1] + last[2] === c) last[2] += take; else d.push([s, c, take]);
      need -= take; left = 0;
    }
    const ops = [];
    for (let k = 0; k < d.length; k += LIMITS.MAX_RANGES) { const op = { d: d.slice(k, k + LIMITS.MAX_RANGES) }; run(op); ops.push(op); }
    return ops;
  }
  function edit(pos, delLen, x) {
    if (x && st.chars - Math.max(0, delLen) + x.length > LIMITS.MAX_CHARS) return null;
    const out = delLen > 0 ? remove(pos, delLen) : [];
    for (let k = 0; x && k < x.length; k += LIMITS.MAX_INSERT) { const op = insert(pos + k, x.slice(k, k + LIMITS.MAX_INSERT)); if (!op) return null; out.push(op); }
    return out;
  }
  function relPos(pos, assoc) {
    pos = Math.max(0, Math.min(st.chars, pos | 0));
    if (assoc < 0) { if (pos === 0) return { id: null, assoc: -1 }; const a = at(pos - 1); return a ? { id: [a.r.s, a.r.c + a.k], assoc: -1 } : { id: null, assoc: -1 }; }
    if (pos >= st.chars) return { id: null, assoc: 1 };
    const a = at(pos); return a ? { id: [a.r.s, a.r.c + a.k], assoc: 1 } : { id: null, assoc: 1 };
  }
  function posOf(rel) {
    if (!isObj(rel)) return null;
    const assoc = rel.assoc < 0 ? -1 : 1;
    if (rel.id === null || rel.id === undefined) return assoc < 0 ? 0 : st.chars;
    if (!idOk(rel.id)) return null;
    const t = find(rel.id[0], rel.id[1]); if (!t) return null;
    let pos = 0; for (let r = head.next; r && r !== t; r = r.next) if (!r.d) pos += r.n;
    if (t.d) return pos;
    return pos + (rel.id[1] - t.c) + (assoc < 0 ? 1 : 0);
  }
  function snapshot() { const r = []; for (let x = head.next; x; x = x.next) r.push([x.s, x.c, x.n, x.t, x.d ? 1 : 0]); return { v: 1, k: st.clock, r }; }
  function runs() { const out = []; for (let x = head.next; x; x = x.next) out.push({ s: x.s, c: x.c, n: x.n, t: x.t, d: x.d }); return out; }
  function insertAfter(id, x) {
    if (typeof x !== "string" || !x.length || x.length > LIMITS.MAX_INSERT || !(id === null || idOk(id))) return null;
    const op = { i: [site, st.clock], o: id === null ? null : [id[0], id[1]], x };
    return run(op) === "ok" ? op : null;
  }
  const doc = {
    site, apply, applyAll, text, insert, insertAfter, remove, edit, relPos, posOf, snapshot, runs,
    length: () => st.chars,
    stats: () => ({ runs: st.runs, chars: st.chars, clock: st.clock, waiting: st.waits, dropped: st.dropped }),
 _: { head, find, index, st, linkAfter, overlaps: ( s, c, n) => { const arr = index.get(s); if (!arr) return false; const k = bsearch(arr, c + n - 1); return k >= 0 && arr[k].c + arr[k].n > c; } },
  };
  return doc;
}
function create(site, baseText) {
  const d = make(site); if (!d) return null;
  const b = typeof baseText === "string" ? baseText : "";
  if (b.length > LIMITS.MAX_CHARS) return null;
  if (b.length) d._.linkAfter(d._.head, { s: BASE, c: 0, n: b.length, t: b, d: false, prev: null, next: null }), (d._.st.chars = d._.st.total = b.length), (d._.st.clock = b.length);
  return d;
}
function load( site, snap) {
  const d = make(site); if (!d || !isObj(snap) || snap.v !== 1 || !Array.isArray(snap.r) || snap.r.length > LIMITS.MAX_RUNS) return null;
  const st = d._.st; let tail = d._.head;
  for (const x of snap.r) {
    if (!Array.isArray(x) || x.length !== 5 || typeof x[0] !== "string" || !SITE_RE.test(x[0]) || !ctrOk(x[1]) || !Number.isInteger(x[2]) || x[2] < 1 || x[1] + x[2] - 1 > LIMITS.MAX_COUNTER) return null;
    const t = x[3], del = x[4] === 1; if (typeof t !== "string" || t.length !== x[2] || !(x[4] === 0 || x[4] === 1)) return null;
    if (d._.overlaps(x[0], x[1], x[2])) return null;
    if ((!del && st.chars + x[2] > LIMITS.MAX_CHARS) || st.total + x[2] > LIMITS.MAX_TOTAL) return null;
 const r = { s: x[0], c: x[1], n: x[2], t, d: del, prev: null, next: null };
    d._.linkAfter(tail, r); tail = r; st.total += x[2]; if (!del) st.chars += x[2]; if (x[1] + x[2] > st.clock) st.clock = x[1] + x[2];
  }
  if (Number.isInteger(snap.k) && snap.k > st.clock && snap.k <= LIMITS.MAX_COUNTER) st.clock = snap.k;
  return d;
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
    let anchor = last >= 0 ? idAt(last) : null;
    for (let q = 0; q < chunk.length; q += size) { const op = doc.insertAfter(anchor, chunk.slice(q, q + size)); if (!op) return { ok: false, ops, matched }; ops.push(op); anchor = [op.i[0], op.i[1] + op.x.length - 1]; }
    j = k;
  }
  return { ok: true, ops, matched };
}
const MAX_CELLS = 1000000;

return { create, load, validOp, validOps, diff, joinMerge, LIMITS, SITE_RE, BASE };
})();
if (typeof module === "object" && module) module.exports = TrellisSeqText;
