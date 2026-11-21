/* Vendored from the Trellis app (lib/seq-text.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis live character merge for one block of text (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7; CONTRACT.md "Open
 * editors"). Pure: no I/O, no globals besides its own name; a classic script (js/live.js loads it on demand, together with
 * js/live-edit.js, once this device is an active member of a shared space) and a CommonJS module (the server vendors it to
 * check the shape of live "op" messages: server/src/live.js).
 *
 * Clean room: written from the published descriptions of replicated growable arrays (RGA: a list of characters, each with
 * a unique id and the id of the character it was typed after) only; no code from any CRDT library.
 *
 * MODEL. A block's text is a list of runs {s: site, c: counter, n: length, t: text | null (deleted), d: deleted}; run
 * (s, c, n) holds the characters with ids (s, c) … (s, c + n − 1), each one typed right after the previous one. Ids are
 * (site, counter): site [a-z0-9]{1,16} names one editing session of one device ("0" is the base: the block's committed
 * text when the live session started, one run (0, 0 … len − 1) that every member builds the same way from the same text);
 * counters are Lamport clocks: a new run starts at one past every counter the document has seen, so a character typed
 * after another always has the higher counter. Ops:
 *   insert {i: [site, counter], o: [site, counter] | null, x: text}   the run x typed right after character o (null: at
 *          the start). Placed right after o, past every run already there whose first character has a higher id
 *          (counter, then site): concurrent inserts at the same place keep a fixed order everywhere, and one run's
 *          characters stay together (no interleaving of two people's words)
 *   delete {d: [[site, counter, length], …]}   characters removed (tombstones stay, so later ops can still name them)
 * Every member that applies the same set of ops, in any order, with duplicates, holds the same text: an op whose
 * character o (or a deleted character) is not known yet waits in a bounded buffer until the insert that makes it arrives;
 * an op applied twice changes nothing; inserts and deletes commute.
 *
 * Positions that survive edits: RelPos = {id: [site, counter] | null, assoc: -1 | 1}: assoc −1 sticks to the character
 * before the position (null: the start), assoc 1 to the character after it (null: the end). A deleted character still
 * resolves (to where it was).
 *
 * LIMITS (a block beyond them ends its live session; the block then falls back to the per-block merge):
 *   MAX_RUNS 20,000 runs (deleted ones included); MAX_CHARS 65,536 characters of text; an insert at most 1,024 characters;
 *   a delete at most 256 ranges; at most 1,000 ops waiting for a character they name. Malformed ops are refused ("bad")
 *   without throwing. Lookups by id go through a per-site index (binary search), so applying n ops in order is about
 *   linear (app/test/seq-text.test.js: 20,000 runs well under a second).
 *
 *   TrellisSeqText.create(site, baseText) → doc | null      TrellisSeqText.load(site, snapshot) → doc | null
 *   doc.text() / doc.length() / doc.insert(pos, text) → op | null / doc.remove(pos, len) → [op…]
 *   doc.edit(pos, delLen, text) → [op…] / doc.apply(op) → "ok" | "dup" | "wait" | "bad" | "full" / doc.applyAll(ops)
 *   doc.relPos(pos, assoc) / doc.posOf(rel) → number | null / doc.snapshot() / doc.stats()
 *   validOp(op) / validOps(ops) → a clean copy or null; diff(a, b) → {pos, del, ins}; LIMITS */
"use strict";
const TrellisSeqText = (() => {
  const LIMITS = Object.freeze({ MAX_RUNS: 20000, MAX_CHARS: 65536, MAX_INSERT: 1024, MAX_RANGES: 256, MAX_WAIT: 1000, MAX_COUNTER: 2147483647 });
  const SITE_RE = /^[a-z0-9]{1,16}$/;
  const BASE = "0";
  const isObj = (/** @type {any} */ v) => !!v && typeof v === "object" && !Array.isArray(v);
  const ctrOk = (/** @type {any} */ c) => Number.isInteger(c) && c >= 0 && c <= LIMITS.MAX_COUNTER;
  const idOk = (/** @type {any} */ id) => Array.isArray(id) && id.length === 2 && typeof id[0] === "string" && SITE_RE.test(id[0]) && ctrOk(id[1]);

  /** A clean copy of one op, or null (shape only: whether its ids exist is the document's business). @param {any} op */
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
  /** Clean copies of a list of ops, or null when any is malformed. @param {any} ops */
  function validOps(ops) {
    if (!Array.isArray(ops)) return null;
    const out = []; for (const o of ops) { const v = validOp(o); if (!v) return null; out.push(v); }
    return out;
  }
  /** The one replacement that turns a into b: common prefix and suffix (never splitting a surrogate pair).
   *  @param {string} a @param {string} b @returns {{pos: number, del: number, ins: string}} */
  function diff(a, b) {
    const m = Math.min(a.length, b.length);
    let p = 0; while (p < m && a.charCodeAt(p) === b.charCodeAt(p)) p++;
    if (p > 0 && isHigh(a.charCodeAt(p - 1))) p--; // the pair's second half may differ
    let s = 0; while (s < m - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
    if (s > 0 && isLow(a.charCodeAt(a.length - s))) s--;
    return { pos: p, del: a.length - p - s, ins: b.slice(p, b.length - s) };
  }
  const isHigh = (/** @type {number} */ c) => c >= 0xd800 && c <= 0xdbff;
  const isLow = (/** @type {number} */ c) => c >= 0xdc00 && c <= 0xdfff;

  /**
   * @typedef {{s: string, c: number, n: number, t: string | null, d: boolean, prev: Run | null, next: Run | null}} Run
   */
  /** @param {string} site */
  function make(site) {
    if (typeof site !== "string" || !SITE_RE.test(site) || site === BASE) return null;
    /** @type {Run} */ const head = { s: "", c: -1, n: 0, t: "", d: true, prev: null, next: null };
    /** @type {Map<string, Run[]>} site → its runs sorted by counter */ const index = new Map();
    /** @type {Map<string, any[]>} site → ops waiting for one of its characters */ const waiting = new Map();
    const st = { clock: 0, runs: 0, chars: 0, waits: 0, dropped: 0 };

    /** The index position of the last run of site s starting at or before c. @param {Run[]} arr @param {number} c */
    function bsearch(arr, c) { let lo = 0, hi = arr.length - 1, at = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid].c <= c) { at = mid; lo = mid + 1; } else hi = mid - 1; } return at; }
    /** The run holding character (s, c), or null. @param {string} s @param {number} c */
    function find(s, c) { const arr = index.get(s); if (!arr) return null; const k = bsearch(arr, c); if (k < 0) return null; const r = arr[k]; return c < r.c + r.n ? r : null; }
    /** @param {Run} r */
    function addIndex(r) { let arr = index.get(r.s); if (!arr) { arr = []; index.set(r.s, arr); } if (!arr.length || arr[arr.length - 1].c < r.c) arr.push(r); else arr.splice(bsearch(arr, r.c) + 1, 0, r); }
    /** Split run r so that its first k characters stay in r; returns the rest. @param {Run} r @param {number} k */
    function split(r, k) {
      /** @type {Run} */ const r2 = { s: r.s, c: r.c + k, n: r.n - k, t: r.t === null ? null : r.t.slice(k), d: r.d, prev: r, next: r.next };
      if (r.t !== null) r.t = r.t.slice(0, k);
      r.n = k; if (r.next) r.next.prev = r2; r.next = r2; st.runs++;
      addIndex(r2); return r2;
    }
    /** @param {Run} left @param {Run} r */
    function linkAfter(left, r) { r.prev = left; r.next = left.next; if (left.next) left.next.prev = r; left.next = r; st.runs++; addIndex(r); }
    /** (c1, s1) sorts after (c2, s2): the higher counter, then the higher site, comes first among concurrent inserts. */
    const after = (/** @type {number} */ c1, /** @type {string} */ s1, /** @type {number} */ c2, /** @type {string} */ s2) => c1 > c2 || (c1 === c2 && s1 > s2);
    /** Ops waiting for site s's characters c … c + n − 1 get another chance. @param {string} s @param {number} c @param {number} n */
    function wake(s, c, n) {
      const list = waiting.get(s); if (!list) return;
      const ready = list.filter(w => w.need >= c && w.need < c + n);
      if (!ready.length) return;
      const rest = list.filter(w => !(w.need >= c && w.need < c + n));
      if (rest.length) waiting.set(s, rest); else waiting.delete(s);
      st.waits -= ready.length;
      for (const w of ready) run(w.op);
    }
    /** @param {any} op @param {string} s @param {number} c @returns {string} */
    function park(op, s, c) {
      if (st.waits >= LIMITS.MAX_WAIT) { st.dropped++; return "full"; }
      const list = waiting.get(s) || []; if (list.some(w => w.op === op)) return "wait";
      list.push({ op, need: c }); waiting.set(s, list); st.waits++; return "wait";
    }
    /** @param {any} op a validated op @returns {string} */
    function run(op) {
      if (op.i) {
        const [s, c] = op.i; const x = op.x; const n = x.length;
        if (find(s, c)) return "dup";
        let left = head;
        if (op.o) {
          const r = find(op.o[0], op.o[1]); if (!r) return park(op, op.o[0], op.o[1]);
          left = op.o[1] < r.c + r.n - 1 ? (split(r, op.o[1] - r.c + 1), r) : r;
        }
        if (st.runs + 2 > LIMITS.MAX_RUNS || st.chars + n > LIMITS.MAX_CHARS) { st.dropped++; return "full"; }
        let p = left.next, prev = left;
        while (p && after(p.c, p.s, c, s)) { prev = p; p = p.next; }
        if (prev === left && left !== head && left.s === s && left.c + left.n === c && !left.d) { left.t += x; left.n += n; }
        else linkAfter(prev, { s, c, n, t: x, d: false, prev: null, next: null });
        st.chars += n; if (c + n > st.clock) st.clock = c + n;
        wake(s, c, n);
        return "ok";
      }
      // delete: every character must be known first (else the whole op waits for the first one missing)
      for (const [s, c, n] of op.d) {
        for (let k = c; k < c + n;) { const r = find(s, k); if (!r) return park(op, s, k); k = r.c + r.n; }
      }
      let changed = false;
      for (const [s, c, n] of op.d) {
        for (let k = c; k < c + n;) {
          let r = /** @type {Run} */ (find(s, k));
          if (r.c < k) r = split(r, k - r.c);
          if (r.c + r.n > c + n) split(r, c + n - r.c);
          if (!r.d) { r.d = true; st.chars -= r.n; r.t = null; changed = true; }
          k = r.c + r.n;
        }
      }
      return changed ? "ok" : "dup";
    }
    /** Apply one op (any order, duplicates allowed); never throws. @param {any} op */
    function apply(op) {
      const v = validOp(op); if (!v) return "bad";
      try { return run(v); } catch (e) { return "bad"; }
    }
    function applyAll(/** @type {any} */ ops) {
      const out = { ok: 0, dup: 0, wait: 0, bad: 0, full: 0 };
      if (!Array.isArray(ops)) { out.bad++; return out; }
      for (const o of ops) { const r = apply(o); out[r] = (out[r] || 0) + 1; }
      return out;
    }
    function text() { let s = ""; for (let r = head.next; r; r = r.next) if (!r.d) s += r.t; return s; }
    /** The run and offset of visible position pos (0 ≤ pos < length), or null. @param {number} pos */
    function at(pos) { let left = pos; for (let r = head.next; r; r = r.next) { if (r.d) continue; if (left < r.n) return { r, k: left }; left -= r.n; } return null; }
    /** Type text at visible position pos: the op (already applied), or null. @param {number} pos @param {string} x */
    function insert(pos, x) {
      if (typeof x !== "string" || !x.length) return null;
      if (x.length > LIMITS.MAX_INSERT) return null;
      const len = st.chars; pos = Math.max(0, Math.min(len, pos | 0));
      let o = null; if (pos > 0) { const a = at(pos - 1); if (a) o = [a.r.s, a.r.c + a.k]; }
      const op = { i: [site, st.clock], o, x };
      return run(op) === "ok" ? op : null;
    }
    /** Remove len characters at visible position pos: the ops (already applied; several past MAX_RANGES ranges).
     *  @param {number} pos @param {number} len @returns {any[]} */
    function remove(pos, len) {
      pos = Math.max(0, pos | 0); len = Math.min(len | 0, st.chars - pos); if (len <= 0) return [];
      /** @type {any[]} */ const d = []; let left = pos, need = len;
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
    /** Replace delLen characters at pos by text: the ops (deletes first, then inserts in pieces of MAX_INSERT), or null
     *  when the text would pass the limits. @param {number} pos @param {number} delLen @param {string} x */
    function edit(pos, delLen, x) {
      if (x && st.chars - Math.max(0, delLen) + x.length > LIMITS.MAX_CHARS) return null;
      const out = delLen > 0 ? remove(pos, delLen) : [];
      for (let k = 0; x && k < x.length; k += LIMITS.MAX_INSERT) { const op = insert(pos + k, x.slice(k, k + LIMITS.MAX_INSERT)); if (!op) return null; out.push(op); }
      return out;
    }
    /** A position that survives remote edits. @param {number} pos @param {number} assoc */
    function relPos(pos, assoc) {
      pos = Math.max(0, Math.min(st.chars, pos | 0));
      if (assoc < 0) { if (pos === 0) return { id: null, assoc: -1 }; const a = at(pos - 1); return a ? { id: [a.r.s, a.r.c + a.k], assoc: -1 } : { id: null, assoc: -1 }; }
      if (pos >= st.chars) return { id: null, assoc: 1 };
      const a = at(pos); return a ? { id: [a.r.s, a.r.c + a.k], assoc: 1 } : { id: null, assoc: 1 };
    }
    /** The visible position of a RelPos now, or null for an id this document does not know. @param {any} rel */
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
    /** Every run in order: {v: 1, k: clock, r: [[site, counter, length, text | null]…]} (JSON; deleted runs carry no text). */
    function snapshot() { const r = []; for (let x = head.next; x; x = x.next) r.push([x.s, x.c, x.n, x.d ? null : x.t]); return { v: 1, k: st.clock, r }; }
    const doc = {
      site, apply, applyAll, text, insert, remove, edit, relPos, posOf, snapshot,
      length: () => st.chars,
      stats: () => ({ runs: st.runs, chars: st.chars, clock: st.clock, waiting: st.waits, dropped: st.dropped }),
      /** @internal */ _: { head, find, index, st, linkAfter, overlaps: (/** @type {string} */ s, /** @type {number} */ c, /** @type {number} */ n) => { const arr = index.get(s); if (!arr) return false; const k = bsearch(arr, c + n - 1); return k >= 0 && arr[k].c + arr[k].n > c; } },
    };
    return doc;
  }
  /** A document holding baseText as the base run (the same ids on every member). @param {string} site @param {string} baseText */
  function create(site, baseText) {
    const d = make(site); if (!d) return null;
    const b = typeof baseText === "string" ? baseText : "";
    if (b.length > LIMITS.MAX_CHARS) return null;
    if (b.length) d._.linkAfter(d._.head, { s: BASE, c: 0, n: b.length, t: b, d: false, prev: null, next: null }), (d._.st.chars = b.length), (d._.st.clock = b.length);
    return d;
  }
  /** A document from snapshot() output (another member's state), checked: shapes, no overlapping ids, the limits. */
  function load(/** @type {string} */ site, /** @type {any} */ snap) {
    const d = make(site); if (!d || !isObj(snap) || snap.v !== 1 || !Array.isArray(snap.r) || snap.r.length > LIMITS.MAX_RUNS) return null;
    const st = d._.st; let tail = d._.head;
    for (const x of snap.r) {
      if (!Array.isArray(x) || x.length !== 4 || typeof x[0] !== "string" || !SITE_RE.test(x[0]) || !ctrOk(x[1]) || !Number.isInteger(x[2]) || x[2] < 1 || x[1] + x[2] - 1 > LIMITS.MAX_COUNTER) return null;
      const t = x[3]; if (!(t === null || (typeof t === "string" && t.length === x[2]))) return null;
      if (d._.overlaps(x[0], x[1], x[2])) return null;
      if (t !== null && st.chars + x[2] > LIMITS.MAX_CHARS) return null;
      /** @type {any} */ const r = { s: x[0], c: x[1], n: x[2], t, d: t === null, prev: null, next: null };
      d._.linkAfter(tail, r); tail = r; if (t !== null) st.chars += x[2]; if (x[1] + x[2] > st.clock) st.clock = x[1] + x[2];
    }
    if (Number.isInteger(snap.k) && snap.k > st.clock && snap.k <= LIMITS.MAX_COUNTER) st.clock = snap.k;
    return d;
  }
  return { create, load, validOp, validOps, diff, LIMITS, SITE_RE, BASE };
})();
if (typeof module === "object" && module) module.exports = TrellisSeqText;
