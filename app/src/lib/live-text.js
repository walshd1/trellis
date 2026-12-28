/* Trellis live character merge for one block of text (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7; CONTRACT.md "Open
 * editors"), done by Yjs. Pure: no I/O, no globals besides its own name; a classic script (js/spaces/live.js loads it on
 * demand after lib/yjs.js, together with js/spaces/live-edit.js, once this device is an active member of a shared space)
 * and a CommonJS module (the server vendors it with vendor/yjs.js to check live "op" messages: server/src/live.js).
 *
 * The merge itself is the Yjs library's (lib/yjs.js, generated from the npm packages by scripts/lib-bundle.js): a block's
 * text is one Y.Text named "t" in a Y.Doc that never collects deleted characters, so a member who joins late can still
 * tell text that was removed from text the session never had. This file is the thin layer around it: the document
 * every member builds the same way, the checks on what other members send, the limits, and the join merge.
 *
 * MODEL. Every member builds the base (the block's committed text when the live session started) with the fixed Yjs
 * client id 1, so the base's characters have the same ids on every device. Each editing session of a device then types
 * as its own client id, worked out from its site name ([a-z0-9]{1,16}, js/spaces/live-edit.js newSite) with a 32-bit
 * hash. An op is one Yjs update, base64: {u: "…"}. Members that apply the same set of ops, in any order, with
 * duplicates, hold the same text: an op that names a character this device has not seen yet waits inside Yjs until the
 * insert that makes it arrives (the bytes waiting are bounded).
 *
 * WHAT AN OP MAY HOLD (validOp, run on every op by the server and again by every member that takes it): a base64 string
 * of at most MAX_UPDATE bytes that Yjs decodes; only plain text items of the text "t" (no formats, embeds, maps, other
 * types or collected items), never typed as the base client; at most MAX_INSERT characters and MAX_RANGES delete ranges;
 * something to do. A snapshot (another member's whole state) is checked the same way with the larger limits.
 *
 * Characters outside the Basic Multilingual Plane are two code units; half of such a pair cannot be encoded, so text
 * typed in is made well formed first (a lone half becomes U+FFFD), no insert is cut between the halves, and an edit
 * placed between the halves of a pair moves to the pair's edge.
 *
 * LIMITS (a block beyond them ends its live session; the block then falls back to the per-block merge): MAX_RUNS 20,000
 * items (deleted ones included); MAX_CHARS 65,536 characters of text, MAX_TOTAL 262,144 with the deleted ones; an insert
 * at most 1,024 characters; an op at most 64 delete ranges and 4,096 bytes; at most 65,536 bytes of ops waiting for a
 * character they name; a snapshot at most 1 MiB. Malformed ops are refused ("bad") without throwing.
 *
 *   TrellisLiveText.create(site, baseText) → doc | null     TrellisLiveText.load(site, snapshot) → doc | null
 *   doc.text() / doc.length() / doc.insert(pos, text) → op | null / doc.remove(pos, len) → [op…]
 *   doc.edit(pos, delLen, text, chunk?) → [op…] | null / doc.apply(op) → "ok" | "dup" | "wait" | "bad" | "full"
 *   doc.applyAll(ops) / doc.typeAfter(id, text, chunk, out) → boolean / doc.insertAfter(id, text) → op | null
 *   doc.removeIds([[site, counter, length]…]) → op | null / doc.relPos(pos, assoc) / doc.posOf(rel) → number | null
 *   doc.snapshot() → {v: 2, u} / doc.runs() → [{s, c, n, t, d}] / doc.stats()
 *   validOp(op) / validOps(ops) → a clean copy or null; diff(a, b) → {pos, del, ins}; LIMITS
 *   joinMerge(doc, text, {allow?, own?, minShare?, chunk?}) → {ok, ops, matched}: a member's own copy of the block typed
 *   into the document without losing any of its characters (see below)
 * A character id is [site, counter]: site is this document's own site name, "0" for the base, or "#" and the client id
 * in base 36 for another member's typing; ids are used on this device only and never sent.
 * Tests: app/test/live-text.test.js, app/test/sync-props.test.js (SPR-13), app/test/live-edit.smoke.js. */
import Y from "../bundled/yjs.js";

const LIMITS = Object.freeze({ MAX_RUNS: 20000, MAX_CHARS: 65536, MAX_TOTAL: 262144, MAX_INSERT: 1024, MAX_RANGES: 64, MAX_UPDATE: 4096, MAX_WAIT: 65536, MAX_STATE: 1048576, MAX_COUNTER: 2147483647 });
const SITE_RE = /^[a-z0-9]{1,16}$/;
const BASE = "0";
const BASE_CLIENT = 1, MAX_CLIENT = 0xffffffff, ROOT = "t", MAX_STRUCTS = 64;
const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const b64Len = (/** @type {number} */ bytes) => Math.ceil(bytes / 3) * 4;
const isObj = (/** @type {any} */ v) => !!v && typeof v === "object" && !Array.isArray(v);
const isHigh = (/** @type {number} */ c) => c >= 0xd800 && c <= 0xdbff;
const isLow = (/** @type {number} */ c) => c >= 0xdc00 && c <= 0xdfff;
const siteOk = (/** @type {any} */ s) => typeof s === "string" && SITE_RE.test(s) && s !== BASE;
const ctrOk = (/** @type {any} */ c) => Number.isInteger(c) && c >= 0 && c <= LIMITS.MAX_COUNTER;
const clientOk = (/** @type {any} */ c) => Number.isInteger(c) && c >= 1 && c <= MAX_CLIENT;
const idOk = (/** @type {any} */ id) => Array.isArray(id) && id.length === 2 && typeof id[0] === "string" && ctrOk(id[1]);
/** The Yjs client id of a site name: a 32-bit FNV-1a hash, never 0 (nobody) or 1 (the base). @param {string} site */
function clientOf(site) { let h = 2166136261; for (let i = 0; i < site.length; i++) { h ^= site.charCodeAt(i); h = Math.imul(h, 16777619); } h >>>= 0; return h < 2 ? h + 2 : h; }
/** @param {Uint8Array} bytes */
function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + 8192))); return btoa(s); }
/** @param {string} s */
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
/** Text with every lone half of a surrogate pair replaced by U+FFFD (what an encoder would send for it). @param {any} s */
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
/** Where the piece of x that starts at k and holds at most size code units ends: never between the halves of a pair
 *  (a piece of one unit takes the whole pair). @param {string} x @param {number} k @param {number} size */
function cut(x, k, size) { let end = Math.min(x.length, k + size); if (end < x.length && isHigh(x.charCodeAt(end - 1)) && isLow(x.charCodeAt(end))) end += end - k > 1 ? -1 : 1; return end; }

/** What a Yjs update holds, when it holds only what a live session may hold (see the header); else null. `state`: a
 *  snapshot (the base client and the larger limits are allowed). @param {Uint8Array} bytes @param {boolean} state */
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
  /** @type {[number, number, number][]} */ const del = [];
  for (const [client, list] of dec.ds.clients) {
    if (!clientOk(client)) return null;
    for (const r of list) { if (!ctrOk(r.clock) || !Number.isInteger(r.len) || r.len < 1 || r.clock + r.len - 1 > LIMITS.MAX_COUNTER) return null; del.push([client, r.clock, r.len]); }
  }
  if (state ? ins > LIMITS.MAX_TOTAL || del.length > LIMITS.MAX_RUNS : ins > LIMITS.MAX_INSERT || del.length > LIMITS.MAX_RANGES || (!dec.structs.length && !del.length)) return null;
  return { ins, structs: /** @type {any[]} */ (dec.structs), del };
}
/** One op checked: {u, bytes, info}, or null. @param {any} op */
function parse(op) {
  if (!isObj(op) || typeof op.u !== "string" || !op.u.length || op.u.length > b64Len(LIMITS.MAX_UPDATE) || !B64_RE.test(op.u)) return null;
  const bytes = unb64(op.u), info = inspect(bytes, false);
  return info ? { u: op.u, bytes, info } : null;
}
/** A clean copy of one op, or null. @param {any} op */
function validOp(op) { const p = parse(op); return p ? { u: p.u } : null; }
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

/** The document around a Y.Doc whose text "t" is already there. @param {string} site @param {any} y */
function wrap(site, y) {
  const me = clientOf(site), text = y.getText(ROOT), store = y.store;
  y.clientID = me;
  let dropped = 0;
  const siteOf = (/** @type {number} */ c) => (c === me ? site : c === BASE_CLIENT ? BASE : "#" + c.toString(36));
  const clientOfSite = (/** @type {string} */ s) => (s === site ? me : s === BASE ? BASE_CLIENT : /^#[0-9a-z]{1,7}$/.test(s) ? parseInt(s.slice(1), 36) : 0);
  /** The updates of this device's own edits while `cap` is an array. */ let cap = /** @type {Uint8Array[] | null} */ (null);
  y.on("update", (/** @type {Uint8Array} */ u, /** @type {any} */ origin, /** @type {any} */ d, /** @type {any} */ tr) => { if (cap && tr.local) cap.push(u); });
  /** Run one local change; the op that carries it, or null when it changed nothing. @param {() => void} fn */
  function local(fn) {
    /** @type {Uint8Array[]} */ const got = []; cap = got; try { y.transact(fn); } finally { cap = null; }
    return got.length ? { u: b64(got.length === 1 ? got[0] : Y.mergeUpdates(got)) } : null;
  }
  /** Items and characters held, deleted ones included. */
  function counts() { let runs = 0, total = 0; store.clients.forEach((/** @type {any[]} */ list) => { runs += list.length; const l = list[list.length - 1]; total += l.id.clock + l.length; }); return { runs, total }; }
  const waiting = () => (store.pendingStructs ? store.pendingStructs.update.length : 0) + (store.pendingDs ? store.pendingDs.length : 0);
  /** The visible position of character (client, clock): of the character itself, or right after it; a deleted one gives
   *  where it was; null when this document does not know it. @param {number} client @param {number} clock @param {number} assoc */
  function indexOf(client, clock, assoc) {
    try { const a = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON({ type: null, tname: ROOT, item: { client, clock }, assoc }), y); return a ? a.index : null; } catch (e) { return null; }
  }
  /** Position pos is between the two halves of one character (a surrogate pair): edits there move to the pair's edge,
   *  since Yjs would turn both halves into U+FFFD. @param {number} pos */
  function inPair(pos) { if (pos <= 0 || pos >= text.length) return false; const t = text.toString(); return isHigh(t.charCodeAt(pos - 1)) && isLow(t.charCodeAt(pos)); }
  /** Type text at visible position pos: the op (already applied), or null. @param {number} pos @param {any} x0 */
  function insert(pos, x0) {
    const x = wellFormed(x0); if (!x.length || x.length > LIMITS.MAX_INSERT) return null;
    const c = counts(); if (text.length + x.length > LIMITS.MAX_CHARS || c.total + x.length > LIMITS.MAX_TOTAL || c.runs + 2 > LIMITS.MAX_RUNS) return null;
    let at = Math.max(0, Math.min(text.length, pos | 0)); if (inPair(at)) at--;
    return local(() => text.insert(at, x));
  }
  /** Remove len characters at visible position pos: the ops (already applied; one for every MAX_RANGES stretches of
   *  ids). @param {number} pos @param {number} len @returns {any[]} */
  function remove(pos, len) {
    pos = Math.max(0, pos | 0); len = Math.min(len | 0, text.length - pos); if (len <= 0) return [];
    if (inPair(pos)) { pos--; len++; } if (inPair(pos + len)) len++;
    /** @type {[number, number][]} */ const cuts = []; let left = pos, need = len, at = pos, start = pos, n = 0, lastClient = 0, lastEnd = -1;
    for (let it = text._start; it && need > 0; it = it.right) {
      if (it.deleted) continue;
      if (left >= it.length) { left -= it.length; continue; }
      const take = Math.min(it.length - left, need);
      if (!(lastClient === it.id.client && lastEnd === it.id.clock + left)) { if (n === LIMITS.MAX_RANGES) { cuts.push([start, at - start]); start = at; n = 0; } n++; }
      lastClient = it.id.client; lastEnd = it.id.clock + left + take;
      at += take; need -= take; left = 0;
    }
    cuts.push([start, at - start]);
    const ops = []; // from the end, so the positions before it stay as counted
    for (let k = cuts.length - 1; k >= 0; k--) { const op = local(() => text.delete(cuts[k][0], cuts[k][1])); if (op) ops.unshift(op); }
    return ops;
  }
  /** Replace delLen characters at pos by text: the ops (deletes first, then inserts in pieces of chunk, at most MAX_INSERT,
   *  code units), or null when the text would pass the limits. @param {number} pos @param {number} delLen @param {any} x0 @param {number} [chunk] */
  function edit(pos, delLen, x0, chunk) {
    const x = wellFormed(x0);
    if (x && text.length - Math.max(0, delLen) + x.length > LIMITS.MAX_CHARS) return null;
    const out = delLen > 0 ? remove(pos, delLen) : [];
    const size = chunk && chunk > 0 ? Math.min(chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
    for (let k = 0; k < x.length;) { const end = cut(x, k, size), op = insert(pos + k, x.slice(k, end)); if (!op) return null; out.push(op); k = end; }
    return out;
  }
  /** Type text right after character id (null: at the start), even a deleted one, in pieces of chunk code units; the ops
   *  (applied) are added to out. False when the id is not known or the limits stop it. @param {any} id @param {any} x0 @param {number} chunk @param {any[]} out */
  function typeAfter(id, x0, chunk, out) {
    const x = wellFormed(x0); if (!(id === null || idOk(id))) return false;
    const client = id === null ? 0 : clientOfSite(id[0]); if (id !== null && !client) return false;
    const at = id === null ? 0 : indexOf(client, id[1], -1); if (at === null) return false;
    const size = chunk && chunk > 0 ? Math.min(chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
    for (let k = 0; k < x.length;) { const end = cut(x, k, size), op = insert(at + k, x.slice(k, end)); if (!op) return false; out.push(op); k = end; }
    return true;
  }
  /** @param {any} id @param {any} x */
  function insertAfter(id, x) {
    if (typeof x !== "string" || !x.length || x.length > LIMITS.MAX_INSERT) return null;
    /** @type {any[]} */ const out = [];
    return typeAfter(id, x, LIMITS.MAX_INSERT, out) && out.length === 1 ? out[0] : null;
  }
  /** Remove characters by id ([[site, counter, length]…]; ones already removed or not known are skipped): the op
   *  (applied), or null when nothing changed. @param {any} ranges */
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
  /** Every character of a delete range is known and already removed. @param {[number, number, number]} r */
  function removed(r) {
    if (r[1] + r[2] > Y.getState(store, r[0])) return false;
    for (let k = r[1]; k < r[1] + r[2];) { const it = Y.getItem(store, Y.createID(r[0], k)); if (!it.deleted) return false; k = it.id.clock + it.length; }
    return true;
  }
  /** Apply one op (any order, duplicates allowed); never throws. @param {any} op */
  function apply(op) {
    const p = parse(op); if (!p) return "bad";
    try {
      const info = p.info;
      if (info.structs.every(s => s.id.clock + s.length <= Y.getState(store, s.id.client)) && info.del.every(removed)) return "dup";
      const c = counts();
      if (text.length + info.ins > LIMITS.MAX_CHARS || c.total + info.ins > LIMITS.MAX_TOTAL || c.runs + 2 * (info.structs.length + info.del.length) > LIMITS.MAX_RUNS) { dropped++; return "full"; }
      const len = text.length;
      // (as nobody: Yjs takes a new client id when it is handed its own earlier typing, which a session's log holds)
      y.clientID = 0; try { Y.applyUpdate(y, p.bytes); } finally { y.clientID = me; }
      if (waiting() > LIMITS.MAX_WAIT) { dropped++; return "full"; }
      return counts().total !== c.total || text.length !== len ? "ok" : "wait";
    } catch (e) { return "bad"; }
  }
  function applyAll(/** @type {any} */ ops) {
    const out = /** @type {Record<string, number>} */ ({ ok: 0, dup: 0, wait: 0, bad: 0, full: 0 });
    if (!Array.isArray(ops)) { out.bad++; return out; }
    for (const o of ops) { const r = apply(o); out[r] = (out[r] || 0) + 1; }
    return out;
  }
  /** A position that survives remote edits: assoc below 0 sticks to the character before it, else to the one after.
   *  @param {number} pos @param {number} assoc */
  function relPos(pos, assoc) { return { p: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, Math.max(0, Math.min(text.length, pos | 0)), assoc < 0 ? -1 : 0)) }; }
  /** The visible position of a relPos() now, or null for one this document cannot place. @param {any} rel */
  function posOf(rel) {
    if (!isObj(rel) || !isObj(rel.p)) return null;
    try { const a = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(rel.p), y); return a && a.type === text ? a.index : null; } catch (e) { return null; }
  }
  /** The whole state as one Yjs update, base64: {v: 2, u} (JSON). Deleted characters keep their text. */
  function snapshot() { return { v: 2, u: b64(Y.encodeStateAsUpdate(y)) }; }
  /** Copies of the items in order, deleted ones included: [{s, c, n, t, d}]. */
  function runs() { const out = []; for (let it = text._start; it; it = it.right) out.push({ s: siteOf(it.id.client), c: it.id.clock, n: it.length, t: it.content.str, d: !!it.deleted }); return out; }
  return {
    site, apply, applyAll, insert, insertAfter, typeAfter, remove, removeIds, edit, relPos, posOf, snapshot, runs,
    text: () => /** @type {string} */ (text.toString()),
    length: () => /** @type {number} */ (text.length),
    stats: () => { const c = counts(); return { runs: c.runs, chars: text.length, total: c.total, clock: Y.getState(store, me), waiting: waiting(), dropped }; },
  };
}
/** A document holding baseText as the base (the same ids on every member). @param {string} site @param {string} baseText */
function create(site, baseText) {
  if (!siteOk(site)) return null;
  const b = wellFormed(baseText); if (b.length > LIMITS.MAX_CHARS) return null;
  const y = new Y.Doc({ gc: false }); y.clientID = BASE_CLIENT;
  if (b.length) y.getText(ROOT).insert(0, b);
  return wrap(site, y);
}
/** A document from snapshot() output (another member's state), checked like an op with the snapshot limits; a
 *  snapshot that leaves anything waiting (it names characters it does not hold) is refused. */
function load(/** @type {string} */ site, /** @type {any} */ snap) {
  if (!siteOk(site) || !isObj(snap) || snap.v !== 2 || typeof snap.u !== "string" || snap.u.length > b64Len(LIMITS.MAX_STATE) || !B64_RE.test(snap.u)) return null;
  const bytes = unb64(snap.u); if (!inspect(bytes, true)) return null;
  const y = new Y.Doc({ gc: false }); y.clientID = 0;
  try { Y.applyUpdate(y, bytes); } catch (e) { return null; }
  if (y.store.pendingStructs || y.store.pendingDs) return null;
  const d = wrap(site, y), st = d.stats();
  return st.chars > LIMITS.MAX_CHARS || st.total > LIMITS.MAX_TOTAL || st.runs > LIMITS.MAX_RUNS ? null : d;
}
/**
 * A member's own copy of a block, text, taken into a live session's document without losing any of its characters
 * (js/spaces/live-edit.js: a member who joins a session late, or whose own session for the block gives way to another one).
 * The text is lined up with every character the document ever held, deleted ones included (a longest common
 * subsequence after the common prefix and suffix): characters of text found there are already accounted for (removed
 * ones stay removed); each stretch of text found nowhere is typed into the document right after the character it
 * follows. Text the document has and the copy lacks stays. Returns {ok, ops (applied to doc), matched}; ok is false,
 * and nothing changes, when the stretch to line up is too large (MAX_CELLS) or, with minShare, when less than that share
 * of text lines up (a different block). allow(i) → false skips character i of text (default: all). own(i) → true marks
 * character i as this member's own typing that the document cannot hold yet (another session's document): it never lines
 * up with any character there, not in the common prefix or suffix either, so it is typed in whole, after the character it
 * follows (round 10, FULL-PLANE bug 3: two people's words typed at one spot from two sessions were lined up letter by
 * letter, "Middle line a betlpha", and a shared letter was lost).
 * @param {any} doc @param {string} text @param {{allow?: (i: number) => boolean, own?: (i: number) => boolean, minShare?: number, chunk?: number}} [o]
 */
function joinMerge(doc, text, o) {
  const opts = o || {}; const M = typeof text === "string" ? text : "";
  const rs = doc.runs(); let F = ""; const ids = /** @type {any[]} */ ([]);
  for (const r of rs) { F += r.t; ids.push(r); }
  /** The id of character k of F. @param {number} k */
  const idAt = k => { let left = k; for (const r of ids) { if (left < r.n) return [r.s, r.c + left]; left -= r.n; } return null; };
  const own = opts.own || (() => false);
  let p = 0; while (p < F.length && p < M.length && !own(p) && F.charCodeAt(p) === M.charCodeAt(p)) p++;
  let s = 0; while (s < F.length - p && s < M.length - p && !own(M.length - 1 - s) && F.charCodeAt(F.length - 1 - s) === M.charCodeAt(M.length - 1 - s)) s++;
  const fm = F.slice(p, F.length - s), mm = M.slice(p, M.length - s), n = fm.length, m = mm.length;
  if (n * m > MAX_CELLS) return { ok: false, ops: [], matched: 0 };
  /** for each character of mm: the index in fm it lines up with, or -1 */ const at = new Int32Array(m).fill(-1);
  let common = 0;
  if (n && m) {
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    const same = (/** @type {number} */ i, /** @type {number} */ j) => fm.charCodeAt(i) === mm.charCodeAt(j) && !own(p + j);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = same(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) { if (same(i, j)) { at[j] = i; common++; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  }
  const matched = p + s + common;
  if (opts.minShare && M.length > 8 && matched < opts.minShare * M.length) return { ok: false, ops: [], matched };
  const allow = opts.allow || (() => true); const size = opts.chunk && opts.chunk > 0 ? Math.min(opts.chunk, LIMITS.MAX_INSERT) : LIMITS.MAX_INSERT;
  /** @type {any[]} */ const ops = []; let last = p > 0 ? p - 1 : -1; // the F index of the last character lined up
  for (let j = 0; j < m;) {
    if (at[j] >= 0) { last = p + at[j]; j++; continue; }
    let k = j, chunk = ""; while (k < m && at[k] < 0) { if (allow(p + k)) chunk += mm[k]; k++; }
    if (chunk && !doc.typeAfter(last >= 0 ? idAt(last) : null, chunk, size, ops)) return { ok: false, ops, matched };
    j = k;
  }
  return { ok: true, ops, matched };
}
const MAX_CELLS = 1000000;
export { create, load, validOp, validOps, diff, joinMerge, LIMITS, SITE_RE, BASE };
export default { create, load, validOp, validOps, diff, joinMerge, LIMITS, SITE_RE, BASE };
