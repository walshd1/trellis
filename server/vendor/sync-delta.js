/* Vendored from the Trellis app (lib/sync-delta.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis delta sync: fine-grained record operations and how they apply (docs/REFACTOR-PLAN.md section 5, "What the delta
 * protocol step still needs"; CONTRACT.md "Delta sync"). Pure: no I/O, no globals besides its own name; a classic script
 * loaded right after lib/sync-merge.js and a CommonJS module (the server vendors it as vendor/sync-delta.js).
 *
 * An operation describes one record write as a patch from the version it was made from (b, the hash of that version's
 * JSON) to the version it made (h):
 *   {coll, id, kind: "patch", b, h, p}   p = the record patch below (the usual case: a few fields, items or blocks)
 *   {coll, id, kind: "rec", b, h, rec}   the whole record (a new record, or a patch that would not be smaller)
 *   {coll, id, kind: "purge", at}        the record was purged (a tombstone at `at`)
 *   {coll, id, kind: "full"}             the op log could not keep this write (too large): the sender must send the record
 * Record patch p (every part optional; lists of pairs keep their order):
 *   s:  [[field, value]]                 top-level fields set whole (plain fields, and nested fields sent whole)
 *   u:  [field]                          top-level fields removed
 *   a:  [[field, {put?: [[key, item]], del?: [key], ord?: [key]}]]
 *                                        an id array (steps, reminders …) or set (tags …) of lib/crdt-fields.js, per item:
 *                                        key = CF.keyOf (the item's id, or the hash of a set value); put = items added or
 *                                        changed, del = items removed, ord = the full key order when it is not "kept items in
 *                                        their old order, then the new ones"
 *   t:  [[field, at, del, ins]]          a text field (notes, page body) as one splice: at the character offset `at`, `del`
 *                                        characters replaced by `ins` (a one-block edit of a long page sends that block)
 *   c:  [[key, value]], cu: [key]        _clk entries set / removed (field clocks, item and block entries, "@")
 *   ko: [field], co: [key]               the record's / _clk's key order, only when the steps above would not give it
 * A patch is exact: diff() checks that patch(base, diff(base, next)) has next's JSON byte for byte (key order included),
 * else it answers null and the sender sends the whole record. Hashes: "h" + the first 128 bits of SHA-256 of the JSON
 * (CF.hash128), so a version is named by its exact bytes.
 *
 * Applying. A receiver holding exactly the version b turns the patch into the sender's version (h) and then merges it with
 * the snapshot merge (lib/sync-merge.js mergeSnapshots on just these records: pickRecord, tracked time, tombstones), so a
 * delta gives the same record as a snapshot exchange of the sender's version would. A receiver holding another version
 * cannot rebuild it: it asks for the whole record ("need" on the server, "want" on a client) and merges that, which is the
 * snapshot exchange of that record. reconstruct() chains a sender's ops for one record (each b must be the previous h);
 * incoming() is a client's decision for one op of the server's log against its current JSON, with planApply's rule: a
 * record that has not moved on since the server's previous version takes the server's version, one that has is merged.
 *
 * Settings travel per key as {v, m, t}: the value, its settingsMeta stamp (the edit time, refactor step 1.6) and its
 * settings tombstones; they merge with the snapshot merge's per-key rule.
 *
 *   rhash(json), diff(coll, base, next) → p | null, patch(coll, base, p) → record (throws DeltaError), checkPatch(p) → err | null
 *   opFor(coll, id, prevJson, rec, json?) → op | null, reconstruct(coll, start, ops) → {ok, rec, tomb} | {ok: false, why}
 *   incoming(coll, op, curJson, cur) → {act: "skip" | "put" | "merge" | "delete" | "unresolved", rec?}
 *   checkEntry(e, caps?) → err | null, checkOp(op) → err | null, digest(pairs) / digestAdd(d, coll, id, json)
 *   settingsSig(snap, k), MAX_* caps, NODE_RE, HASH_RE
 *
 * Loaded by a classic script tag in index.html (global TrellisSyncDelta; preloaded). No ACT handlers, hooks or settings.
 * Tests: test/sync-delta.test.js, test/sync-delta-client.test.js, test/sync-delta-enc.test.js, test/oplog.test.js,
 * test/crdt-converge.test.js, test/delta-sync.smoke.js. */
"use strict";
const TrellisSyncDelta = (() => {
  // @ts-ignore: TrellisSyncMerge is a global in the page and a module in Node
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("./sync-merge.js");
  const CF = SM.CF;
  const V = 1;
  const COLLS = ["tasks", "projects", "pages"];
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
  /* Caps on untrusted input (server validation; red team R4-01 / R5-02 for depth and merge work, which the server checks
     on the rebuilt records): per entry, per request, per patch. */
  const MAX_ENTRY_OPS = 500, MAX_REQ_ENTRIES = 1000, MAX_REQ_OPS = 5000, MAX_PATCH_PARTS = 1200, MAX_SPLICES = 16, MAX_ID = 200;
  const NODE_RE = /^[0-9a-z]{1,16}$/;
  const HASH_RE = /^h[0-9a-f]{32}$/;
  const own = (/** @type {any} */ o, /** @type {string} */ k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const plain = (/** @type {any} */ o) => !!o && typeof o === "object" && !Array.isArray(o);
  const J = (/** @type {any} */ v) => JSON.stringify(v === undefined ? null : v);
  const clone = (/** @type {any} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const UNSAFE = SM.UNSAFE_KEY;
  /** @param {string} json */
  const rhash = json => "h" + CF.hash128(String(json));
  class DeltaError extends Error {
    /** @param {string} code @param {string} message */
    constructor(code, message) { super(message); this.code = code; }
  }
  const bad = (/** @type {string} */ m) => { throw new DeltaError("bad_patch", m); };
  const okKey = (/** @type {any} */ k) => typeof k === "string" && k.length > 0 && k.length <= 200 && !UNSAFE(k);

  /* ---------- arrays (id arrays and sets of lib/crdt-fields.js) ---------- */
  /** The items' keys (CF.keyOf), or null when an item has none or two share one, or there are more than cap (CF.itemCap:
   * such a value travels whole). @param {string} kind @param {any} arr @param {number} [cap] @returns {string[] | null} */
  function keysOf(kind, arr, cap = CF.MAX_ITEMS) {
    if (!Array.isArray(arr) || arr.length > cap) return null;
    const out = [], seen = new Set();
    for (const it of arr) { const k = CF.keyOf(kind, it); if (k === null || seen.has(k)) return null; seen.add(k); out.push(k); }
    return out;
  }
  /** @param {string} kind @param {any[]} A @param {any[]} N @param {number} [cap] */
  function arrayDiff(kind, A, N, cap) {
    const ka = keysOf(kind, A, cap), kn = keysOf(kind, N, cap); if (!ka || !kn) return null;
    /** @type {Map<string, any>} */ const am = new Map(); ka.forEach((k, i) => am.set(k, A[i]));
    const put = []; kn.forEach((k, i) => { const a = am.get(k); if (a === undefined || J(a) !== J(N[i])) put.push([k, N[i]]); });
    const ns = new Set(kn); const del = ka.filter(k => !ns.has(k));
    const naive = ka.filter(k => ns.has(k)).concat(kn.filter(k => !am.has(k)));
    /** @type {any} */ const d = {}; if (put.length) d.put = put; if (del.length) d.del = del;
    if (naive.join("\u0000") !== kn.join("\u0000")) d.ord = kn;
    return d;
  }
  /** @param {string} kind @param {any} A @param {any} d @param {number} [cap] */
  function applyArray(kind, A, d, cap = CF.MAX_ITEMS) {
    const ka = keysOf(kind, A, cap); if (!ka) bad("the array is not keyed");
    if (!plain(d)) bad("array part");
    /** @type {Map<string, any>} */ const m = new Map(); /** @type {string[]} */ const keys = /** @type {string[]} */ (ka); keys.forEach((k, i) => m.set(k, A[i]));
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
  /* ---------- text ---------- */
  /** One splice turning a into b: common prefix and suffix kept. @param {string} a @param {string} b @returns {[number, number, string]} */
  function splice(a, b) {
    const n = Math.min(a.length, b.length); let i = 0;
    while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    let j = 0; while (j < n - i && a.charCodeAt(a.length - 1 - j) === b.charCodeAt(b.length - 1 - j)) j++;
    return [i, a.length - i - j, b.slice(i, b.length - j)];
  }

  /* ---------- record patches ---------- */
  /**
   * The patch from base to next (both plain records of coll), or null when only the whole record will do (it is then
   * also the smaller message). Checked: patch(coll, base, result) has next's exact JSON.
   * @param {string} coll @param {any} base @param {any} next @returns {any}
   */
  function diff(coll, base, next) {
    if (!plain(base) || !plain(next)) return null;
    /** @type {any} */ const p = {};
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
    // the same fields and entries in another key order: name the order (only where it differs)
    if (J(Object.keys(cand)) !== J(Object.keys(next))) p.ko = Object.keys(next);
    if (plain(cand._clk) && plain(next._clk) && J(Object.keys(cand._clk)) !== J(Object.keys(next._clk))) p.co = Object.keys(next._clk);
    try { return J(patch(coll, base, p)) === want ? p : null; } catch (e) { return null; }
  }
  /** A key order: a permutation of the object's own keys. @param {any} o @param {any} ko */
  function reorder(o, ko) {
    if (!Array.isArray(ko)) bad("key order");
    const ks = Object.keys(o); if (ko.length !== ks.length) bad("key order");
    /** @type {Record<string, any>} */ const out = {}; const have = new Set(ks);
    for (const k of ko) { if (!have.has(k) || own(out, k)) bad("key order"); out[k] = o[k]; }
    return out;
  }
  /**
   * Apply patch p to base (a record of coll; not changed). Throws DeltaError("bad_patch") on a malformed patch or one that
   * does not fit base (the caller then needs the whole record).
   * @param {string} coll @param {any} base @param {any} p
   */
  function patch(coll, base, p) {
    if (!plain(base)) bad("no base record");
    const err = checkPatch(p); if (err) bad(err);
    /** @type {Record<string, any>} */ const r = Object.assign({}, base);
    const touched = new Set();
    const mark = (/** @type {string} */ k) => { if (touched.has(k)) bad("field patched twice"); touched.add(k); };
    for (const k of p.u || []) { mark(k); delete r[k]; }
    for (const [k, v] of p.s || []) { mark(k); r[k] = clone(v); }
    for (const [k, d] of p.a || []) {
      mark(k); const kind = CF.kindOf(coll, k); if (kind !== "id" && kind !== "set") bad("not an array field");
      r[k] = applyArray(/** @type {string} */ (kind), base[k], d, CF.itemCap(coll, k));
    }
    for (const [k, at, del, ins] of p.t || []) {
      mark(k); if (CF.kindOf(coll, k) !== "text" || typeof base[k] !== "string") bad("not a text field");
      const sv = base[k]; if (at + del > sv.length) bad("splice out of range");
      r[k] = sv.slice(0, at) + ins + sv.slice(at + del);
    }
    if (p.c || p.cu) {
      if (touched.has("_clk")) bad("_clk patched twice");
      if (!plain(base._clk)) bad("no clocks to patch");
      /** @type {Record<string, any>} */ const c = Object.assign({}, base._clk);
      for (const k of p.cu || []) { if (!own(c, k)) bad("cu of a missing entry"); delete c[k]; }
      for (const [k, v] of p.c || []) c[k] = v;
      r._clk = p.co ? reorder(c, p.co) : c;
    } else if (p.co) {
      if (!plain(r._clk)) bad("no clocks to order"); r._clk = reorder(r._clk, p.co);
    }
    return p.ko ? reorder(r, p.ko) : r;
  }
  const isPairList = (/** @type {any} */ l) => Array.isArray(l) && l.every(x => Array.isArray(x) && x.length === 2 && okKey(x[0]));
  const isKeyList = (/** @type {any} */ l) => Array.isArray(l) && l.every(okKey);
  /** Shape check of an untrusted patch (sizes, key safety); null when it is well formed. @param {any} p @returns {string | null} */
  function checkPatch(p) {
    if (!plain(p)) return "a patch must be an object";
    for (const k of Object.keys(p)) if (!["s", "u", "a", "t", "c", "cu", "ko", "co"].includes(k)) return `unknown patch part ${String(k).slice(0, 20)}`;
    let n = 0;
    if (p.s !== undefined) { if (!isPairList(p.s)) return "s must list [field, value] pairs"; n += p.s.length; }
    if (p.u !== undefined) { if (!isKeyList(p.u)) return "u must list fields"; n += p.u.length; }
    if (p.c !== undefined) { if (!isPairList(p.c) || p.c.some((/** @type {any} */ x) => typeof x[1] !== "string" && typeof x[1] !== "number")) return "c must list [key, clock] pairs"; n += p.c.length; }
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

  /* ---------- operations ---------- */
  /**
   * The op for a local write of record (coll, id): prevJson = its JSON before (undefined: a new record), rec = the record
   * as written (json: its JSON, when known). null when nothing changed.
   * @param {string} coll @param {string} id @param {string | undefined} prevJson @param {any} rec @param {string} [json]
   */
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
  /**
   * A sender's ops for one record, in order, applied to the receiver's copy start (undefined: none): each patch's b must
   * be the version reached so far, and each result must have its h. {ok: true, rec (undefined: purged or absent), tomb (the
   * newest purge time, 0 when none), json} or {ok: false, why: "base" | "hash" | "full" | "bad_patch"}.
   * @param {string} coll @param {any} start @param {any[]} ops
   */
  function reconstruct(coll, start, ops) {
    let cur = start, cj = start === undefined ? undefined : J(start), tomb = 0;
    for (const op of ops) {
      if (op.kind === "rec") { cur = op.rec; cj = J(cur); if (op.h && rhash(cj) !== op.h) return { ok: false, why: "hash" }; }
      else if (op.kind === "patch") {
        if (cur === undefined || rhash(/** @type {string} */ (cj)) !== op.b) return { ok: false, why: "base" };
        try { cur = patch(coll, cur, op.p); } catch (e) { return { ok: false, why: "bad_patch" }; }
        cj = J(cur); if (rhash(cj) !== op.h) return { ok: false, why: "hash" };
      } else if (op.kind === "purge") { tomb = Math.max(tomb, Number(op.at) || 0); cur = undefined; cj = undefined; }
      else return { ok: false, why: "full" };
    }
    return { ok: true, rec: cur, tomb, json: cj };
  }
  /**
   * A client's decision for one op of the server's log on record (coll, id) given its current committed JSON (undefined:
   * no such record here) and that record (cur, parsed, for purges):
   *   skip        it holds the op's result already
   *   put rec     it holds the version the op was made from (or none and the op is a whole new record): take the result
   *   merge rec   it holds another version: merge the server's version with it (planApply's rule for a record that moved on)
   *   delete at   a purge its copy does not survive (lib/sync-merge.js liveSurvives, as the snapshot merge decides)
   *   unresolved  a patch for a version it does not hold: it needs the whole record
   * @param {string} coll @param {any} op @param {string | undefined} curJson @param {any} [cur]
   */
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
      try { const rec = patch(coll, cur || JSON.parse(/** @type {string} */ (curJson)), op.p); if (rhash(J(rec)) === op.h) return { act: "put", rec }; } catch (e) { /* malformed */ }
    }
    return { act: "unresolved" };
  }
  const isTime = (/** @type {any} */ v) => typeof v === "number" && isFinite(v) && v >= 0;
  // strings only: RegExp.test(v) converts v first, and {"toString": 1} from a hostile peer's JSON throws there
  const isHash = (/** @type {any} */ v) => typeof v === "string" && HASH_RE.test(v);
  const okId = (/** @type {any} */ id) => typeof id === "string" && id.length > 0 && id.length <= MAX_ID && !/[\u0000-\u001f]/.test(id) && !UNSAFE(id);
  /** Shape check of one untrusted op. @param {any} op @returns {string | null} */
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
  /**
   * Shape check of one untrusted op-log entry {id: hlc, at, node, seq, ops}. caps.maxOps (default MAX_ENTRY_OPS).
   * @param {any} e @param {{maxOps?: number}} [caps] @returns {string | null}
   */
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
  /** One settings key of a snapshot as it travels: {v, m, t?}. @param {any} snap @param {string} k */
  function settingsPart(snap, k) {
    /** @type {any} */ const o = { v: snap.settings[k], m: Number((snap.settingsMeta || {})[k]) || 0 };
    const t = (snap.settingsTombstones || {})[k]; if (t && Object.keys(t).length) o.t = t;
    return o;
  }
  /** What identifies a settings key's state for acknowledgement: its stamp, value and tombstones. @param {any} part */
  const settingsSig = part => rhash(J([part.m, part.v, part.t || null]));

  /* ---------- digest of a library (divergence check) ---------- */
  /** 64-bit FNV-1a in two lanes. @param {string} s @returns {[number, number]} */
  function fnv64(s) {
    let a = 0x811c9dc5, b = 0x9747b28c;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
    return [a >>> 0, b >>> 0];
  }
  const hex8 = (/** @type {number} */ n) => { const s = (n >>> 0).toString(16); return "00000000".slice(s.length) + s; };
  /** XOR of every record's hash: order independent, updated per record (digestAdd twice removes it). @param {string} d
   * @param {string} coll @param {string} id @param {string} json @returns {string} */
  function digestAdd(d, coll, id, json) {
    const [a, b] = fnv64(coll + "/" + id + "\n" + json);
    const x = parseInt(d.slice(0, 8), 16) || 0, y = parseInt(d.slice(8, 16), 16) || 0;
    return hex8(x ^ a) + hex8(y ^ b);
  }
  const DIGEST0 = "0000000000000000";
  /** @param {Iterable<[string, string, string]>} recs [coll, id, json] */
  function digest(recs) { let d = DIGEST0; for (const [c, id, j] of recs) d = digestAdd(d, c, id, j); return d; }

  return { V, COLLS, MAX_ENTRY_OPS, MAX_REQ_ENTRIES, MAX_REQ_OPS, MAX_PATCH_PARTS, MAX_SPLICES, NODE_RE, HASH_RE, DeltaError,
    rhash, diff, patch, checkPatch, keysOf, splice, opFor, reconstruct, incoming, checkOp, checkEntry, okId, settingsPart, settingsSig,
    digest, digestAdd, DIGEST0, J };
})();
if (typeof module === "object" && module) module.exports = TrellisSyncDelta;
