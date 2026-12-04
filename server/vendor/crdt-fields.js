/* Vendored from the Trellis app (lib/crdt-fields.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis CRDT step 2: nested arrays merged per item and text merged per block (docs/REFACTOR-PLAN.md section 5;
 * CONTRACT.md "Nested arrays and block text"). Pure: no I/O, no globals besides its own name; a classic script loaded
 * right before lib/sync-merge.js, and a CommonJS module (sync-merge.js requires it in Node and binds its Markdown block
 * splitter, pageUnits / joinUnits, into it; the server vendors it next to vendor/sync-merge.js).
 *
 * Step 1 (lib/sync-merge.js pickRecord) merges two live copies with current clocks field by field; an array field was one
 * register. Here the id-keyed arrays of tasks, projects and pages (FIELDS) merge item by item, with the clocks kept in the
 * same _clk map under extra keys of the field ("family entries"):
 *   "<field>.<itemId>"  an item: its clock (the HLC of the write that added or last changed it), for id arrays optionally
 *                       "+" its evidence (the clock of the version it was made from; joinKey), or a tombstone
 *                       "~<del>" / "~<del>~<seen>" (del: the HLC of the removal; seen: the clock of the version removed)
 *   "<field>^"          the order clock: the HLC of the last write that changed the relative order of kept items
 *   "<field>$"          digest: a hash of the value these entries describe (see "described" below)
 * Kinds: "id" arrays (steps, reminders, …) key items by item.id (an id that is not [A-Za-z0-9_-]{1,40} is keyed by its hash);
 * "set" arrays (tags, contexts, relations) key items by a hash of their value, so the same tag added on two devices is one
 * item; "log" arrays (task activity) are an append-only union ordered by time and capped (no entries).
 * "map" fields (task and page property values, cf = {propId: value}) merge per key exactly like an id array of
 * {id: key, v: value} items (same entries "<field>.<key>", evidence, tombstones), the value staying a plain object; a copy
 * without the field counts as an empty map.
 * "text" fields (task and project notes, page bodies) merge per Markdown block (sync-merge.js pageUnits: a paragraph, list
 * item, heading, fence, table, callout, toggle, column group …), the same item rules applied to blocks:
 *   "<field>#<blockId>" a block: "<clock>:<hash>" (clock "0" = none yet; hash = the block's Markdown hash), or a tombstone
 * Block ids never enter the text: a block written with a trailing " ^id" (block links) is that id ("b" + id); any other
 * block is found by its hash among its copy's entries, so its id stays the same while it is edited (the stamper moves
 * the id to the edited text) and stays invisible to the editors, export and search. Concurrent edits of different
 * blocks both survive; concurrent edits of the same block: the higher clock wins (the app keeps no conflict copy or
 * version history of notes and pages to put the other text in).
 *
 * Merge of one item (both copies' entries joined; the result never depends on argument order):
 *   live clock c = the higher of the two copies' clocks for it ("" for an item without one); tombstone = (max del, max seen);
 *   the item is kept iff some copy has it and c > seen, i.e. a removal only removes the version it saw: a concurrent add or
 *   edit (whose clock the remover never saw) wins (add-wins / update-wins); items of id arrays need their evidence to be at
 *   least seen instead (red team R5-03: a bare fresh clock does not undo a removal); the content comes from the copy with the higher
 *   clock (equal clocks: the step-1 tie rule, newer operation time, then larger JSON).
 *   Order: the kept items in the order of the copy with the higher order clock (tie: the step-1 tie rule), each item only
 *   the other copy has inserted after its nearest predecessor there.
 * A copy's entries only count when they describe its value: its digest entry equals digest(value) (or the value is empty
 * and it has no entries). Otherwise (an older client, the REST API or a migration changed the field without stamping, a
 * value with duplicate or missing ids, more than MAX_ITEMS items) the field merges by its step-1 clock as one value, and
 * its family entries follow the value they came with.
 *
 * Stamping (js/sync/crdt.js calls stamp() for each changed field of a local write): for text, the new blocks are aligned with
 * the old ones (equal blocks, then position inside each changed stretch: an edited block keeps its id, a new one gets a
 * js/core/ids.js id) and every block gets an entry (a block nobody edited yet: clock "0"); for arrays, ids for id-less items of "id" arrays
 * (an item equal to an id-less item of the previous value keeps that item's deterministic id, "h" + hash of its JSON +
 * "-" + occurrence, so two devices give a legacy item the same id; a new id-less item gets a random id from js/core/ids.js);
 * the clock of every added or changed item; a tombstone (seen = the item's previous clock) for every removed item; the
 * order clock when the relative order of kept items changed; the digest. Tombstones older than TOMB_TTL go at the next
 * stamp, at most MAX_TOMBS per field are kept (newest first), and a field needing more than MAX_FIELD_ENTRIES entries
 * keeps none (it merges as one value). fit() keeps a whole _clk within MAX_CLK_KEYS by dropping the largest families.
 *
 *   kindOf(coll, field) → "id" | "set" | "log" | null;  parseKey(k) → {f, t, id} | null (plain field) | false (malformed)
 *   cleanEntry(parsed, value, clamp) → value | undefined;  capTombs(clk, coll) → clk (copy when trimmed);  groups(clk) → Map
 *   described(group, value);  digest(value);  hash128(s) (R5-04);  mergeField(coll, f, x, y, gx, gy, side) → {value, entries} | null
 *   stamp(coll, f, prev, rec, clk, hlc, {newId, now});  fit(clk, coll);  itemCap(coll, f), fieldEntryCap(coll, f), clkCap(coll)  clocksIn(value) → [hlc];  state(coll, f, rec) (tests)
 *   contradictions(coll, rec, clk) → Map;  reconcile(coll, rec, clk) → clk;  reconcileFamily(coll, f, value, entries) (R5-01)
 *   rebaseText(base, mine, cur) → text | null: an open editor's changes since base on top of the stored text (js/sync/edit-merge.js) */
"use strict";
const TrellisCrdtFields = (() => {
  /** Array fields merged per item and text fields merged per block, by collection. */
  const FIELDS = {
    tasks: { steps: "id", reminders: "id", attachments: "id", comments: "id", links: "id", relations: "set", tags: "set", contexts: "set", assignees: "set", activity: "log", notes: "text", cf: "map", lprops: "set", uda: "map" }, // uda: plug-in attributes {"<plug-in>.<name>": value} merged per attribute (lib/uda.js)
    projects: { sections: "id", views: "id", bookmarks: "id", comments: "id", links: "id", attachments: "id", fields: "id", states: "id", tags: "set", contexts: "set", notes: "text" },
    pages: { attachments: "id", hist: "id", comments: "id", members: "set", body: "text", edgeless: "id", cf: "map", lprops: "set", props: "set", options: "id", views: "id" }, // cf: property values {propId: value} merged per property ("map"); lprops: an object's own extra properties; props / options / views: object types', properties' and sets' lists (js/objects/objects.js, object-model wave); hist: synced version history (js/notes/docs-history.js); comments: page comments (js/notes/docs-comments.js); members: a collection\'s or folder\'s object ids (js/notes/docs-org.js); edgeless: whiteboard elements (js/whiteboard/edgeless.js)
  };
  const MAX_ITEMS = 500, MAX_TOMBS = 100, MAX_FIELD_ENTRIES = MAX_ITEMS + MAX_TOMBS + 2, MAX_CLK_KEYS = 1024, LOG_CAP = 200;
  /* Fields allowed more than MAX_ITEMS items: edgeless whiteboards (page.edgeless, lib/edgeless-model.js MAX_ELEMENTS), so a
     board of up to 2,000 elements merges element by element. Every other field keeps MAX_ITEMS. A record of a collection
     with such a field may hold more clock entries (CLK_CAPS; pages: the 1,024 of every record, plus 2,102 for a full board
     and headroom for a full body and attachment list), still bounded so the merge work per record stays linear and small
     (red team R5-02; the server's merge budget counts these items too). */
  const ITEM_CAPS = { pages: { edgeless: 2000 } };
  const CLK_CAPS = { pages: 4096 };
  /** The most items field f of coll merges per item (more: it merges as one value). @param {string | undefined} coll @param {string} f */
  const itemCap = (coll, f) => (coll && own(ITEM_CAPS, coll) && own(ITEM_CAPS[coll], f) ? ITEM_CAPS[coll][f] : MAX_ITEMS);
  /** The most family entries field f of coll may carry (items, tombstones, order clock, digest). @param {string | undefined} coll @param {string} f */
  const fieldEntryCap = (coll, f) => itemCap(coll, f) + MAX_TOMBS + 2;
  /** The most entries a whole _clk of a coll record may hold (besides "@"). @param {string | undefined} coll */
  const clkCap = coll => (coll && own(CLK_CAPS, coll) ? CLK_CAPS[coll] : MAX_CLK_KEYS);
  const TOMB_TTL = 90 * 864e5;
  const HLC = "[0-9a-z]{13}[0-9a-z]{1,16}";
  const HLC_RE = new RegExp("^" + HLC + "$");
  const TOMB_RE = new RegExp("^~(" + HLC + ")(?:~(" + HLC + "))?$");
  /** An item entry: its clock, then "+" and its evidence (red team R5-03: see joinKey). */
  const LIVE_RE = new RegExp("^(" + HLC + ")(?:\\+(" + HLC + "))?$");
  const BLOCK_RE = new RegExp("^(" + HLC + "|0):([0-9a-z]{1,16})$");
  const DIGEST_RE = /^[0-9a-z]{1,40}$/;
  const FAMILY_RE = /^([A-Za-z][A-Za-z0-9_]{0,39})(?:([.#])([A-Za-z0-9_-]{1,40})|([$^]))$/;
  const SEP_RE = /[.#$^]/;
  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const UNSAFE = (/** @type {string} */ k) => k === "__proto__" || k === "constructor" || k === "prototype";
  const own = (/** @type {any} */ o, /** @type {string} */ k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const plain = (/** @type {any} */ o) => !!o && typeof o === "object" && !Array.isArray(o);
  const J = (/** @type {any} */ v) => JSON.stringify(v === undefined ? null : v);
  /** JSON with sorted object keys; nesting past 64 levels (the merge prunes it: sync-merge.js MAX_DEPTH) reads as null.
   * @param {any} v @param {number} [d] @returns {string} */
  function stable(v, d = 0) {
    if (d > 64) return "null";
    if (Array.isArray(v)) return "[" + v.map(x => stable(x, d + 1)).join(",") + "]";
    if (plain(v)) return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + stable(v[k], d + 1)).join(",") + "}";
    return J(v);
  }
  /** Two 32-bit FNV-style hashes, base 36 (at most 14 characters), in one pass: block content hashes and the deterministic
   * ids of legacy items and blocks ("h…-n"; ids already issued stay as they are). @param {string} s */
  const hash = s => {
    let a = 0x811c9dc5, b = 0x9747b28c;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  };
  /* SHA-256 (FIPS 180-4) of a string's UTF-8 bytes (lone surrogates as U+FFFD, as TextEncoder does), in pure JS so it runs
     synchronously in the page, workers and Node alike. Red team R5-04: identity of set items, of ids that are not plain,
     and the digest use its first 128 bits (32 hex characters) instead of the 64-bit FNV pair above, so two values cannot
     be made to share a key or a digest. About 1 µs for a short tag, 15 µs per KB (see test CF-13). */
  const SHA_K = new Int32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
    0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const SHA_W = new Int32Array(64);
  /** The string's UTF-8 bytes with SHA-256 padding. @param {string} s @returns {[Uint8Array, number]} */
  function shaPad(s) {
    const n = s.length; const buf = new Uint8Array(((n * 3 + 72) >> 6) << 6); let p = 0;
    for (let i = 0; i < n; i++) {
      let c = s.charCodeAt(i);
      if (c < 0x80) { buf[p++] = c; continue; }
      if (c < 0x800) { buf[p++] = 0xc0 | (c >> 6); buf[p++] = 0x80 | (c & 63); continue; }
      if (c >= 0xd800 && c <= 0xdfff) {
        const d = i + 1 < n ? s.charCodeAt(i + 1) : 0;
        if (c <= 0xdbff && d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; buf[p++] = 0xf0 | (c >> 18); buf[p++] = 0x80 | ((c >> 12) & 63); buf[p++] = 0x80 | ((c >> 6) & 63); buf[p++] = 0x80 | (c & 63); continue; }
        c = 0xfffd;
      }
      buf[p++] = 0xe0 | (c >> 12); buf[p++] = 0x80 | ((c >> 6) & 63); buf[p++] = 0x80 | (c & 63);
    }
    const len = p; buf[p++] = 0x80; const total = ((len + 72) >> 6) << 6;
    const bits = len * 8, hi = Math.floor(bits / 4294967296);
    buf[total - 8] = hi >>> 24; buf[total - 7] = (hi >>> 16) & 255; buf[total - 6] = (hi >>> 8) & 255; buf[total - 5] = hi & 255;
    buf[total - 4] = bits >>> 24; buf[total - 3] = (bits >>> 16) & 255; buf[total - 2] = (bits >>> 8) & 255; buf[total - 1] = bits & 255;
    return [buf, total];
  }
  /** The first 128 bits of SHA-256(s) as 32 hex characters. @param {string} s */
  function hash128(s) {
    const [buf, total] = shaPad(s); const W = SHA_W, K = SHA_K;
    let h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0, h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
    for (let off = 0; off < total; off += 64) {
      for (let t = 0; t < 16; t++) { const q = off + t * 4; W[t] = (buf[q] << 24) | (buf[q + 1] << 16) | (buf[q + 2] << 8) | buf[q + 3]; }
      for (let t = 16; t < 64; t++) {
        const x = W[t - 15], y = W[t - 2];
        W[t] = (W[t - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + W[t - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const hx = (/** @type {number} */ v) => { const x = (v >>> 0).toString(16); return "00000000".slice(x.length) + x; };
    return hx(h0) + hx(h1) + hx(h2) + hx(h3);
  }
  /** "id" | "set" | "log" | "text" | "map" | null. @param {string} coll @param {string} f @returns {string | null} */
  const kindOf = (coll, f) => (own(FIELDS, coll) && own(FIELDS[coll], f) ? FIELDS[coll][f] : null);
  const isEmpty = (/** @type {any} */ v) => v === "" || (Array.isArray(v) && !v.length) || (plain(v) && !Object.keys(v).length);
  /** A "map" field as id-array items {id: key, v: value} (key order kept; a missing map is empty), null when not a map. @param {any} m @returns {any[] | null} */
  const mapItems = m => (m === undefined ? [] : plain(m) ? Object.keys(m).filter(k => m[k] !== undefined).map(k => ({ id: k, v: m[k] })) : null);
  /** Items back to a map. @param {any[]} items */
  const itemsMap = items => { /** @type {Record<string, any>} */ const o = {}; items.forEach(it => { o[it.id] = it.v; }); return o; };
  /** The digest of a value its entries describe: "t" (text) or "a" (array) and 128 bits of SHA-256 (R5-04). @param {any} v */
  const digest = v => (typeof v === "string" ? "t" + hash128(v) : "a" + hash128(J(v)));
  /** @param {string} d @param {string} s */
  const fmtTomb = (d, s) => "~" + d + (s ? "~" + s : "");
  const msOf = (/** @type {string} */ h) => parseInt(h.slice(0, 9), 36) || 0;
  const maxS = (/** @type {string} */ a, /** @type {string} */ b) => (a >= b ? a : b);

  /* ---------- keys and values (untrusted input: lib/sync-merge.js cleanClk) ---------- */
  /** Whether k is a family entry's key, well formed or not (parseKey(k) !== null). @param {string} k */
  const isFamilyKey = k => SEP_RE.test(k);
  /** "steps.k" → {f: "steps", t: ".", id: "k"}; "steps^" → {f, t: "^", id: ""}; a plain field name → null; a key that looks
   * like a family entry but breaks the strict pattern (or names a prototype key) → false. @param {string} k */
  function parseKey(k) {
    if (!SEP_RE.test(k)) return null;
    const m = FAMILY_RE.exec(k); if (!m || UNSAFE(m[1]) || (m[3] && UNSAFE(m[3]))) return false;
    return m[2] ? { f: m[1], t: m[2], id: m[3] } : { f: m[1], t: m[4], id: "" };
  }
  /** A family entry's value, cleaned: HLCs more than the skew limit ahead clamped (clamp), anything malformed undefined.
   * @param {{f: string, t: string, id: string}} p @param {any} v @param {(h: string) => string} clamp */
  function cleanEntry(p, v, clamp) {
    if (typeof v !== "string" || v.length > 64) return undefined;
    if (p.t === "$") return DIGEST_RE.test(v) ? v : undefined;
    if (v[0] === "~") { if (p.t !== "." && p.t !== "#") return undefined; const m = TOMB_RE.exec(v); return m ? fmtTomb(clamp(m[1]), m[2] ? clamp(m[2]) : "") : undefined; }
    if (p.t === "^") return HLC_RE.test(v) ? clamp(v) : undefined;
    if (p.t === ".") { const l = LIVE_RE.exec(v); if (!l) return undefined; const c = clamp(l[1]), e = l[2] ? clamp(l[2]) : ""; return e && e < c ? c + "+" + e : c; } // evidence below the clock
    const m = BLOCK_RE.exec(v); return m ? (m[1] === "0" ? "0" : clamp(m[1])) + ":" + m[2] : undefined;
  }
  /** Bounds on untrusted family entries (lib/sync-merge.js cleanClk, after each entry was cleaned): a field with more
   * than MAX_FIELD_ENTRIES entries loses them all (it merges as one value); at most MAX_TOMBS tombstones per field are
   * kept, the newest (by removal clock, then key). The same object when nothing goes. coll: the record's collection
   * (fieldEntryCap; without it every field keeps MAX_FIELD_ENTRIES). @param {Record<string, any>} c @param {string} [coll] */
  function capTombs(c, coll) {
    /** @type {Map<string, {all: string[], tombs: string[]}>} */ const per = new Map();
    for (const k of Object.keys(c)) {
      const p = parseKey(k); if (!p) continue;
      let l = per.get(p.f); if (!l) per.set(p.f, (l = { all: [], tombs: [] }));
      l.all.push(k); const v = c[k]; if (typeof v === "string" && v[0] === "~") l.tombs.push(k);
    }
    let o = null;
    per.forEach((l, f) => {
      if (l.all.length > fieldEntryCap(coll, f)) { o = o || Object.assign({}, c); const out = o; l.all.forEach(k => { delete out[k]; }); return; }
      if (l.tombs.length <= MAX_TOMBS) return;
      l.tombs.sort((a, b) => (c[a] < c[b] ? 1 : c[a] > c[b] ? -1 : a < b ? -1 : 1));
      o = o || Object.assign({}, c); const out = o; l.tombs.slice(MAX_TOMBS).forEach(k => { delete out[k]; });
    });
    return o || c;
  }
  /** Every HLC inside a _clk value (for the device clock to receive). @param {any} v @returns {string[]} */
  function clocksIn(v) {
    if (typeof v !== "string") return [];
    const l = LIVE_RE.exec(v); if (l) return l[2] ? [l[1], l[2]] : [l[1]];
    const m = TOMB_RE.exec(v); if (m) return m[2] ? [m[1], m[2]] : [m[1]];
    const b = BLOCK_RE.exec(v); return b && b[1] !== "0" ? [b[1]] : [];
  }

  /** @typedef {{live: Map<string, string>, tombs: Map<string, {d: string, s: string}>, ev: Map<string, string>}} Entries */
  /** @typedef {{i: Entries, b: Entries & {hash: Map<string, string>}, digest: string, order: string, keys: string[]}} Group */
  /** _clk → Map field → its family entries. @param {any} clk @returns {Map<string, Group>} */
  function groups(clk) {
    /** @type {Map<string, Group>} */ const out = new Map(); if (!plain(clk)) return out;
    for (const k of Object.keys(clk)) {
      const p = parseKey(k); if (!p) continue;
      let g = out.get(p.f);
      if (!g) out.set(p.f, (g = { i: { live: new Map(), tombs: new Map(), ev: new Map() }, b: { live: new Map(), tombs: new Map(), ev: new Map(), hash: new Map() }, digest: "", order: "", keys: [] }));
      g.keys.push(k);
      const v = clk[k]; if (typeof v !== "string") continue;
      if (p.t === "$") { g.digest = v; continue; }
      if (p.t === "^") { if (HLC_RE.test(v)) g.order = v; continue; }
      const e = p.t === "." ? g.i : g.b;
      if (v[0] === "~") { const m = TOMB_RE.exec(v); if (m) e.tombs.set(p.id, { d: m[1], s: m[2] || "" }); }
      else if (p.t === ".") { const l = LIVE_RE.exec(v); if (l) { e.live.set(p.id, l[1]); if (l[2] && l[2] < l[1]) e.ev.set(p.id, l[2]); } }
      else if (p.t === "#") { const m = BLOCK_RE.exec(v); if (m) { g.b.live.set(p.id, m[1] === "0" ? "" : m[1]); g.b.hash.set(p.id, m[2]); } }
    }
    return out;
  }
  /** Whether a copy's family entries describe its value (see the header). @param {Group | undefined} g @param {any} v */
  const described = (g, v) => (g ? !!g.digest && (g.digest === digest(v) || (v === undefined && g.digest === digest({}))) : v === undefined || isEmpty(v));

  /* ---------- arrays ---------- */
  /** @param {any} it @returns {string | null} */
  function idOf(it) { const id = plain(it) ? it.id : undefined; return typeof id === "string" && id ? id : typeof id === "number" && isFinite(id) ? String(id) : null; }
  const idKey = (/** @type {string} */ id) => (ID_RE.test(id) && !UNSAFE(id) ? id : "x" + hash128(id));
  /** @param {string} kind @param {any} it @returns {string | null} */
  function keyOf(kind, it) {
    if (kind === "id") { const id = idOf(it); return id === null ? null : idKey(id); }
    return "v" + hash128(typeof it === "string" ? it : stable(it));
  }
  /** @typedef {{keys: string[], items: Map<string, any>, vals: Map<string, string>, live: Map<string, string>, ev: Map<string, string>, tombs: Map<string, {d: string, s: string}>, order: string}} State */
  /** A copy's tombstones without those of items its value holds (R5-01: within one copy the value outranks a tombstone for
   * an item it holds, which no stamp writes; the merge must not read it as "removed").
   * @param {Map<string, {d: string, s: string}>} tombs @param {string[]} keys */
  function ownTombs(tombs, keys) {
    let o = null; for (const k of keys) if (tombs.has(k)) { o = o || new Map(tombs); o.delete(k); }
    return o || tombs;
  }
  /** @param {string} kind @param {any} arr @param {Group | undefined | null} g @param {number} [cap] itemCap @returns {State | null} */
  function arrayState(kind, arr, g, cap = MAX_ITEMS) {
    if (!Array.isArray(arr) || arr.length > cap) return null;
    const keys = [], items = new Map(), vals = new Map();
    for (const it of arr) { const k = keyOf(kind, it); if (k === null || items.has(k)) return null; keys.push(k); items.set(k, it); vals.set(k, J(it)); }
    return { keys, items, vals, live: g ? g.i.live : new Map(), ev: g ? g.i.ev : new Map(), tombs: g ? ownTombs(g.i.tombs, keys) : new Map(), order: g ? g.order : "" };
  }
  /** The keys a value holds for a family field: item keys (id / set arrays) or the ids of explicit " ^id" blocks (text: any
   * other block takes an id no tombstone has), null when the value is not of the field's type.
   * @param {string} kind @param {any} v @returns {Set<string> | null} */
  function presentKeys(kind, v) {
    /** @type {Set<string>} */ const s = new Set();
    if (kind === "text") { if (typeof v !== "string") return null; if (v.indexOf("^") >= 0) U.pageUnits(v).forEach(u => { if (u.explicit) s.add(u.id); }); return s; }
    if (kind === "map") { const its = mapItems(v); if (!its) return null; its.forEach(it => s.add(idKey(it.id))); return s; }
    if (!Array.isArray(v)) return null;
    for (const it of v) { const k = keyOf(kind, it); if (k !== null) s.add(k); }
    return s;
  }
  /**
   * R5-01: a record's family entries that contradict its own value: a tombstone for an item (block) the value holds. Neither
   * stamp() nor mergeField() writes one; left in place it deletes that item at a later merge (a copy that takes the family
   * whole, then merges per item, loses the item: the merge would not be idempotent). Returns Map field → {keys: the
   * contradicting entry keys, described: whether the family describes the value, which no honest client writes}; empty
   * when none. Only fields with a tombstone are looked at, so most records cost one pass over their clock keys.
   * @param {string} coll @param {any} rec @param {any} clk @returns {Map<string, {keys: string[], described: boolean}>}
   */
  function contradictions(coll, rec, clk) {
    /** @type {Map<string, {keys: string[], described: boolean}>} */ const out = new Map();
    if (!plain(rec) || !plain(clk)) return out;
    /** @type {Map<string, string[]>} */ const tombs = new Map();
    for (const k of Object.keys(clk)) {
      const v = clk[k]; if (typeof v !== "string" || v[0] !== "~") continue;
      const p = parseKey(k); if (!p || (p.t !== "." && p.t !== "#")) continue;
      const kind = kindOf(coll, p.f); if (!kind || kind === "log" || (kind === "text") !== (p.t === "#")) continue;
      const l = tombs.get(p.f); if (l) l.push(p.id); else tombs.set(p.f, [p.id]);
    }
    tombs.forEach((ids, f) => {
      const kind = /** @type {string} */ (kindOf(coll, f)); const keys = presentKeys(kind, rec[f]); if (!keys) return;
      const t = kind === "text" ? "#" : "."; const bad = ids.filter(id => keys.has(id)).map(id => f + t + id);
      if (bad.length) out.set(f, { keys: bad, described: typeof clk[f + "$"] === "string" && clk[f + "$"] === digest(rec[f]) });
    });
    return out;
  }
  /** lib/sync-merge.js cleanClk: clk without the entries that contradict rec's value (the same object when none).
   * @param {string} coll @param {any} rec @param {Record<string, any>} clk */
  function reconcile(coll, rec, clk) {
    const bad = contradictions(coll, rec, clk); if (!bad.size) return clk;
    const o = Object.assign({}, clk); bad.forEach(b => b.keys.forEach(k => { delete o[k]; }));
    return o;
  }
  /** pickRecord's whole-value fallback: field f's entries (copied from one copy) without a tombstone for an item the kept
   * value holds. (Nothing else goes: dropping entries must never turn entries that do not describe the value into an
   * empty, "described" family.) @param {string} coll @param {string} f @param {any} value @param {Record<string, string>} entries */
  function reconcileFamily(coll, f, value, entries) {
    const kind = kindOf(coll, f); if (!kind || kind === "log") return entries;
    const t = kind === "text" ? "#" : "."; let keys = null; let o = null;
    for (const k of Object.keys(entries)) {
      if (entries[k][0] !== "~") continue;
      const p = parseKey(k); if (!p || p.f !== f || p.t !== t) continue;
      if (!keys) keys = presentKeys(kind, value); if (!keys) return entries;
      if (keys.has(p.id)) { o = o || Object.assign({}, entries); delete o[k]; }
    }
    return o || entries;
  }
  /**
   * One key's merged state. Kept iff some copy holds the item and no removal outranks it:
   *   blocks and set items (tags …): its clock c is above the removal's seen (add-wins / update-wins: a removal only removes
   *   the version it saw);
   *   items of id arrays (strict; red team R5-03): its evidence is at least the removal's seen. An item's evidence e is the
   *   clock of the version it was made from (an edit: the previous version's clock; a re-add over a removal its device
   *   knew: that removal's clock; a fresh add: ""; none at all for an item without a clock), carried as "<c>+<e>". A
   *   concurrent edit of the version a removal saw (or of a later one) still wins, but a copy that just shows the item with
   *   a fresh clock (a clock clamped to "now" is no evidence) does not bring back an item the removal took. Joined as the
   *   maximum over the copies that hold the item, so the rule is one comparison of two joins (order independent).
   * @param {string} k @param {State} sx @param {State} sy @param {(a: string, b: string) => "x" | "y"} side @param {boolean} strict
   */
  function joinKey(k, sx, sy, side, strict) {
    const px = sx.items.has(k), py = sy.items.has(k);
    const tx = sx.tombs.get(k), ty = sy.tombs.get(k);
    const tomb = tx && ty ? { d: maxS(tx.d, ty.d), s: maxS(tx.s, ty.s) } : tx || ty || null;
    /** @type {"x" | "y" | null} */ let from = null; let c = "";
    if (px && py) {
      const cx = sx.live.get(k) || "", cy = sy.live.get(k) || "";
      from = cx !== cy ? (cx > cy ? "x" : "y") : sx.vals.get(k) === sy.vals.get(k) ? "x" : side(sx.vals.get(k), sy.vals.get(k));
      c = from === "x" ? cx : cy;
    } else if (px) { from = "x"; c = sx.live.get(k) || ""; } else if (py) { from = "y"; c = sy.live.get(k) || ""; }
    /** @type {string | null} */ let e = null; // the strongest evidence of a copy holding the item with a clock (null: none)
    if (strict) for (const [p, st] of /** @type {[boolean, State][]} */ ([[px, sx], [py, sy]])) if (p && st.live.has(k)) { const v = st.ev.get(k) || ""; if (e === null || v > e) e = v; }
    const keep = from !== null && (!tomb || (strict ? e !== null && e >= tomb.s : c > tomb.s));
    return { keep, from, c, e: e || "", tomb: keep ? null : tomb };
  }
  /** Kept keys in the base copy's order, the other copy's own keys after their nearest kept predecessor there.
   * @param {string[]} kx @param {string[]} ky @param {Map<string, any>} keep @param {boolean} baseIsX */
  function orderMerge(kx, ky, keep, baseIsX) {
    const bk = baseIsX ? kx : ky, ok = baseIsX ? ky : kx;
    const base = bk.filter(k => keep.has(k)); const inRes = new Set(base);
    // Linear (red team R5-02): an inserted key goes right after the nearest earlier key of its copy already placed (a base
    // key or a key inserted before it), so each placed key is followed by at most one inserted key: a chain per anchor.
    /** @type {Map<string, string>} */ const after = new Map(); const FRONT = "\u0000"; let last = FRONT;
    for (const k of ok) {
      if (keep.has(k) && !inRes.has(k)) { after.set(last, k); inRes.add(k); }
      if (inRes.has(k)) last = k;
    }
    /** @type {string[]} */ const res = [];
    const chain = (/** @type {string} */ a) => { for (let n = after.get(a); n !== undefined; n = after.get(n)) res.push(n); };
    chain(FRONT); for (const k of base) { res.push(k); chain(k); }
    return res;
  }
  /** Join two described states. @param {string} prefix "<field>." @param {State} sx @param {State} sy @param {(a: string, b: string) => "x" | "y"} side @param {string} jx @param {string} jy @param {boolean} [strict] id-array items (joinKey) */
  function mergeStates(prefix, sx, sy, side, jx, jy, strict = false) {
    const all = new Set([...sx.keys, ...sy.keys, ...sx.tombs.keys(), ...sy.tombs.keys()]);
    /** @type {Map<string, {from: "x" | "y", c: string, e: string}>} */ const keep = new Map(); /** @type {[string, {d: string, s: string}][]} */ const tombs = [];
    /** @type {Record<string, string>} */ const entries = {};
    all.forEach(k => { const r = joinKey(k, sx, sy, side, strict); if (r.keep && r.from) keep.set(k, { from: r.from, c: r.c, e: r.e }); else if (r.tomb) tombs.push([k, r.tomb]); });
    tombs.sort((a, b) => (a[1].d < b[1].d ? 1 : a[1].d > b[1].d ? -1 : a[0] < b[0] ? -1 : 1)).slice(0, MAX_TOMBS).forEach(([k, t]) => { entries[prefix + k] = fmtTomb(t.d, t.s); });
    const baseIsX = sx.order !== sy.order ? sx.order > sy.order : side(jx, jy) === "x";
    return { keys: orderMerge(sx.keys, sy.keys, keep, baseIsX), keep, entries, order: maxS(sx.order, sy.order) };
  }
  /** Task activity: the union of both logs (by JSON), ordered by time (then JSON), the newest LOG_CAP. @param {any} vx @param {any} vy */
  function mergeLog(vx, vy) {
    if (!Array.isArray(vx) || !Array.isArray(vy) || vx.length > 5 * LOG_CAP || vy.length > 5 * LOG_CAP) return null;
    if (J(vx) === J(vy)) return { value: vx, entries: {} };
    const m = new Map(); vx.concat(vy).forEach(e => { const j = J(e); if (!m.has(j)) m.set(j, e); });
    const at = (/** @type {any} */ e) => (plain(e) && typeof e.at === "number" && isFinite(e.at) ? e.at : 0);
    const list = [...m.entries()].sort((a, b) => at(a[1]) - at(b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(e => e[1]);
    return { value: list.slice(-LOG_CAP), entries: {} };
  }
  /** @param {string} f @param {string} kind @param {any} vx @param {any} vy @param {Group | undefined} ex @param {Group | undefined} ey @param {(a: string, b: string) => "x" | "y"} side @param {number} [cap] */
  function mergeArray(f, kind, vx, vy, ex, ey, side, cap = MAX_ITEMS) {
    const sx = arrayState(kind, vx, ex, cap), sy = arrayState(kind, vy, ey, cap); if (!sx || !sy) return null;
    const r = mergeStates(f + ".", sx, sy, side, J(vx), J(vy), kind === "id");
    const value = r.keys.map(k => { const w = /** @type {{from: "x" | "y", c: string, e: string}} */ (r.keep.get(k)); if (w.c) r.entries[f + "." + k] = w.e && w.e < w.c ? w.c + "+" + w.e : w.c; return (w.from === "x" ? sx : sy).items.get(k); });
    return finish(f, value, r.entries, r.order);
  }
  /** Order clock and digest of a merged value. @param {string} f @param {any} value @param {Record<string, string>} entries @param {string} order */
  function finish(f, value, entries, order) {
    if (order) entries[f + "^"] = order;
    if (!isEmpty(value) || Object.keys(entries).length) entries[f + "$"] = digest(value);
    return { value, entries };
  }
  /* ---------- text (per Markdown block) ---------- */
  /** The Markdown block splitter of lib/sync-merge.js (bound at its load). */
  /** @type {{pageUnits: (s: any) => {id: string, md: string, sep: string, explicit: boolean}[], joinUnits: (us: any[]) => string}} */
  const U = { pageUnits: () => [], joinUnits: () => "" };
  /** A text's blocks with their ids (see the header): explicit " ^id" blocks by that id, others by their hash among the
   * entries (sorted ids first), else a deterministic id "h" + hash + "-" + occurrence. @param {any} text @param {Group | undefined | null} g @returns {State | null} */
  function textState(text, g) {
    if (typeof text !== "string") return null;
    const us = U.pageUnits(text); if (us.length > MAX_ITEMS) return null;
    const e = g ? g.b : null;
    const explicit = new Set(us.filter(u => u.explicit).map(u => u.id));
    /** @type {Map<string, string[] & {i: number}>} */ const byHash = new Map(); /** @type {(string[] & {i: number})[]} */ const multi = [];
    if (e) e.hash.forEach((h, id) => { if (explicit.has(id)) return; const l = byHash.get(h); if (l) { if (l.length === 1) multi.push(l); l.push(id); } else byHash.set(h, Object.assign([id], { i: 0 })); });
    multi.forEach(l => l.sort()); // ids sharing a hash: sorted, so every device pairs them with the blocks alike
    const taken = new Set(explicit); if (e) { e.hash.forEach((_, id) => taken.add(id)); e.tombs.forEach((_, id) => taken.add(id)); }
    const keys = [], items = new Map(), vals = new Map(), seen = new Map();
    for (const u of us) {
      const h = hash(u.md); let id = null;
      if (u.explicit) id = u.id;
      else { const l = byHash.get(h); if (l && l.i < l.length) id = l[l.i++]; else { let k = seen.get(h) || 0; while (taken.has((id = "h" + h + "-" + k))) k++; seen.set(h, k + 1); taken.add(id); } }
      if (items.has(id)) return null;
      keys.push(id); items.set(id, { id, md: u.md, sep: u.sep, explicit: u.explicit, h }); vals.set(id, u.md);
    }
    return { keys, items, vals, live: e ? e.live : new Map(), ev: new Map(), tombs: e ? ownTombs(e.tombs, keys) : new Map(), order: g ? g.order : "" };
  }
  /** @param {string} f @param {string} vx @param {string} vy @param {Group | undefined} ex @param {Group | undefined} ey @param {(a: string, b: string) => "x" | "y"} side */
  function mergeText(f, vx, vy, ex, ey, side) {
    const sx = textState(vx, ex), sy = textState(vy, ey); if (!sx || !sy) return null;
    const r = mergeStates(f + "#", sx, sy, side, vx, vy);
    const units = r.keys.map(k => { const w = /** @type {{from: "x" | "y", c: string}} */ (r.keep.get(k)); return { w, u: (w.from === "x" ? sx : sy).items.get(k) }; });
    // the result is one copy's text when it has that copy's blocks (ids and Markdown) in that copy's order: kept verbatim
    const same = (/** @type {State} */ s) => s.keys.length === units.length && units.every(({ u }, i) => s.keys[i] === u.id && s.vals.get(u.id) === u.md);
    let text;
    // both: the copies differ only in blank lines between blocks: the larger text, so merge(x, y) = merge(y, x) (fuzzing: each
    // device kept its own spacing and two devices never converged)
    if (same(sx) && same(sy)) text = vx >= vy ? vx : vy;
    else if (same(sx)) text = vx;
    else if (same(sy)) text = vy;
    else {
      // a block placed after a different block than in its copy is separated by a blank line, so it stays a block
      /** @type {Map<string, number>} */ const px = new Map(), py = new Map(); sx.keys.forEach((k, i) => px.set(k, i)); sy.keys.forEach((k, i) => py.set(k, i));
      // the separator before a block both copies hold alike comes from either copy by the same rule (the larger one), not from
      // the copy that happened to be x: blank lines carry no clock (fuzzing: merge(x, y) ≠ merge(y, x) on a page body)
      const sepOf = (/** @type {State} */ src, /** @type {Map<string, number>} */ pos, /** @type {any} */ u, /** @type {number} */ i) => {
        const v = src.items.get(u.id); if (!v || v.md !== u.md) return null;
        const j = /** @type {number} */ (pos.get(u.id));
        return j > 0 && src.keys[j - 1] === r.keys[i - 1] && v.sep ? { sep: v.sep, kept: true } : { sep: v.sep && v.sep.length >= 2 ? v.sep : "\n\n", kept: false };
      };
      const out = units.map(({ u }, i) => {
        if (i === 0) return Object.assign({}, u, { sep: "" });
        const c = [sepOf(sx, px, u, i), sepOf(sy, py, u, i)].filter(Boolean);
        const best = c.filter(x => x && x.kept).length ? c.filter(x => x && x.kept) : c;
        const sep = best.map(x => /** @type {any} */ (x).sep).reduce((a, b) => (b > a ? b : a), "");
        return sep === u.sep ? u : Object.assign({}, u, { sep });
      });
      text = U.joinUnits(out);
      const back = U.pageUnits(text); if (back.length !== out.length || back.some((b, i) => b.md !== out[i].md)) return null; // cannot be written block for block
    }
    units.forEach(({ w, u }) => { if (w.c || !u.explicit) r.entries[f + "#" + u.id] = (w.c || "0") + ":" + u.h; });
    return finish(f, text, r.entries, r.order);
  }
  /**
   * Merge field f of two live copies with current clocks (lib/sync-merge.js pickRecord). gx / gy: groups() of their clocks;
   * side(a, b): the step-1 tie rule between two values' JSON. Returns {value, entries} (entries: the result's family
   * entries for f), or null when this field merges as one value (not a family field, or a copy's entries do not describe it).
   * @param {string} coll @param {string} f @param {any} x @param {any} y @param {Map<string, Group>} gx @param {Map<string, Group>} gy @param {(a: string, b: string) => "x" | "y"} side
   */
  function mergeField(coll, f, x, y, gx, gy, side) {
    const kind = kindOf(coll, f); if (!kind) return null;
    const vx = x[f], vy = y[f];
    if (kind === "log") return mergeLog(vx, vy);
    const ex = gx.get(f), ey = gy.get(f);
    if (!described(ex, vx) || !described(ey, vy)) return null;
    if (kind === "map") return mergeMap(f, vx, vy, ex, ey, side);
    return kind === "text" ? mergeText(f, vx, vy, ex, ey, side) : mergeArray(f, kind, vx, vy, ex, ey, side, itemCap(coll, f));
  }
  /** A "map" field: per key, as an id array of {id: key, v} items (strict evidence); the result is a plain object again (left
   * out when it is empty, carries no entries and a copy had no such field). @param {string} f @param {any} vx @param {any} vy @param {Group | undefined} ex @param {Group | undefined} ey @param {(a: string, b: string) => "x" | "y"} side */
  function mergeMap(f, vx, vy, ex, ey, side) {
    const ax = mapItems(vx), ay = mapItems(vy); if (!ax || !ay) return null;
    const sx = arrayState("id", ax, ex), sy = arrayState("id", ay, ey); if (!sx || !sy) return null;
    const r = mergeStates(f + ".", sx, sy, side, J(vx), J(vy), true);
    const items = r.keys.map(k => { const w = /** @type {{from: "x" | "y", c: string, e: string}} */ (r.keep.get(k)); if (w.c) r.entries[f + "." + k] = w.e && w.e < w.c ? w.c + "+" + w.e : w.c; return (w.from === "x" ? sx : sy).items.get(k); });
    const res = finish(f, itemsMap(items), r.entries, r.order);
    if (!items.length && !Object.keys(res.entries).length && (vx === undefined || vy === undefined)) return { value: undefined, entries: {} };
    return res;
  }

  /* ---------- stamping (js/sync/crdt.js) ---------- */
  /** Deterministic ids for the id-less items of an array: "h" + hash of the item's JSON + "-" + its occurrence, skipping
   * ids already taken. @param {any[]} arr @returns {Map<any, string>} item → id */
  function legacyIds(arr) {
    const taken = new Set(arr.map(idOf).filter(Boolean)); const seen = new Map(); const out = new Map();
    arr.forEach(it => {
      if (!plain(it) || idOf(it) !== null) return;
      const j = J(it); const h = "h" + hash(j); let k = seen.get(h) || 0; let id;
      while (taken.has((id = h + "-" + k))) k++;
      seen.set(h, k + 1); taken.add(id); out.set(it, id);
    });
    return out;
  }
  /** Drop every family entry of f. @param {Record<string, any>} clk @param {Group | undefined} g */
  const dropFamily = (clk, g) => { if (g) g.keys.forEach(k => { delete clk[k]; }); };
  /** Tombstones: those older than TOMB_TTL go, then at most MAX_TOMBS (newest). @param {Map<string, {d: string, s: string}>} tombs @param {number} now */
  function gcTombs(tombs, now) {
    return [...tombs.entries()].filter(([, t]) => !(now - msOf(t.d) > TOMB_TTL)).sort((a, b) => (a[1].d < b[1].d ? 1 : a[1].d > b[1].d ? -1 : a[0] < b[0] ? -1 : 1)).slice(0, MAX_TOMBS);
  }
  /**
   * Bring field f's family entries in clk up to date after a local write changed rec[f] (see the header). prev: the field
   * as last committed (undefined for a new record or field); hlc: the change set's clock (greater than every clock clk
   * holds); o.newId(): a random id for a new id-less item; o.now: wall-clock ms (tombstone age). Mutates rec[f] (ids) and clk.
   * @param {string} coll @param {string} f @param {any} prev @param {any} rec @param {Record<string, any>} clk @param {string} hlc @param {{newId: () => string, now: number}} o
   */
  function stamp(coll, f, prev, rec, clk, hlc, o) {
    const kind = kindOf(coll, f); if (!kind || kind === "log") return;
    const g = groups(clk).get(f); const val = rec[f];
    if (kind === "map") { stampMap(coll, f, prev, val, g, clk, hlc, o); return; }
    if (kind === "text" ? typeof val !== "string" : !Array.isArray(val)) { dropFamily(clk, g); return; }
    // "diff": the entries describe the previous value; "claim": they do not (an unstamped change): every item takes this
    // write's clock, like a step-1 write of the whole field; "legacy": no entries yet, unchanged items stay without a clock
    const mode = prev === undefined || described(g, prev) ? "diff" : g && g.digest ? "claim" : "legacy";
    if (kind === "text") { stampText(f, prev, val, g, mode, clk, hlc, o); return; }
    const pv = Array.isArray(prev) ? prev : [];
    let pa = pv;
    if (kind === "id") {
      const lp = legacyIds(pv); const pool = new Map();
      lp.forEach((id, it) => { const j = J(it); const l = pool.get(j); if (l) l.push(id); else pool.set(j, [id]); });
      pa = pv.map(it => (lp.has(it) ? Object.assign({}, it, { id: lp.get(it) }) : it));
      val.forEach(it => { if (plain(it) && idOf(it) === null) { const l = pool.get(J(it)); it.id = l && l.length ? l.shift() : o.newId(); } });
    }
    const cap = itemCap(coll, f);
    const ns = arrayState(kind, val, null, cap);
    if (!ns) { dropFamily(clk, g); return; }
    const ps = arrayState(kind, pa, null, cap) || arrayState(kind, [], null);
    const oldLive = g ? g.i.live : new Map(), oldEv = g ? g.i.ev : new Map();
    /** @type {Map<string, string>} */ const live = new Map(); /** @type {Map<string, string>} */ const ev = new Map(); const tombs = new Map(g ? g.i.tombs : []);
    ns.keys.forEach(k => {
      const changed = !ps.vals.has(k) || ps.vals.get(k) !== ns.vals.get(k);
      if (changed || mode === "claim") {
        live.set(k, hlc);
        // evidence (joinKey, id arrays): an edit names the version it changed, a re-add the removal it overrides
        const t = tombs.get(k); const e = kind !== "id" ? "" : ps.items.has(k) ? oldLive.get(k) || "" : t ? t.d : "";
        if (e) ev.set(k, e);
      } else if (mode === "diff" && oldLive.has(k)) { live.set(k, /** @type {string} */ (oldLive.get(k))); if (oldEv.has(k)) ev.set(k, /** @type {string} */ (oldEv.get(k))); }
      tombs.delete(k);
    });
    ps.keys.forEach(k => { if (!ns.items.has(k)) tombs.set(k, { d: hlc, s: oldLive.get(k) || "" }); });
    const kept = ps.keys.filter(k => ns.items.has(k)), now2 = ns.keys.filter(k => ps.items.has(k));
    const order = mode === "claim" || kept.join("\u0000") !== now2.join("\u0000") ? hlc : g ? g.order : "";
    /** @type {Record<string, string>} */ const entries = {};
    live.forEach((c, k) => { const e = ev.get(k); entries[f + "." + k] = e && e < c ? c + "+" + e : c; });
    gcTombs(tombs, o.now).forEach(([k, t]) => { entries[f + "." + k] = fmtTomb(t.d, t.s); });
    finish(f, val, entries, order);
    putFamily(clk, g, Object.keys(entries).length > fieldEntryCap(coll, f) ? {} : entries); // too many: the field merges as one value
  }
  /** stamp() for a "map" field: the id-array rules on its {id: key, v} items, the digest of the map itself. A missing map is
   * empty (its keys' removals become tombstones). @param {string} coll @param {string} f @param {any} prev @param {any} val @param {Group | undefined} g @param {Record<string, any>} clk @param {string} hlc @param {{newId: () => string, now: number}} o */
  function stampMap(coll, f, prev, val, g, clk, hlc, o) {
    const nv = mapItems(val); if (!nv) { dropFamily(clk, g); return; }
    const pv = mapItems(prev) || [];
    const mode = prev === undefined || described(g, prev) ? "diff" : g && g.digest ? "claim" : "legacy";
    const ns = arrayState("id", nv, null, itemCap(coll, f)); if (!ns) { dropFamily(clk, g); return; }
    const ps = arrayState("id", pv, null, itemCap(coll, f)) || arrayState("id", [], null);
    const entries = itemEntries(f, ps, ns, g, mode, hlc, o.now, true);
    finish(f, val === undefined ? {} : val, entries.entries, entries.order);
    putFamily(clk, g, Object.keys(entries.entries).length > fieldEntryCap(coll, f) ? {} : entries.entries);
  }
  /** Item clocks, evidence, tombstones and the order clock of an array (or map) write: ps / ns the previous / new states.
   * @param {string} f @param {State} ps @param {State} ns @param {Group | undefined} g @param {string} mode @param {string} hlc @param {number} now @param {boolean} strict */
  function itemEntries(f, ps, ns, g, mode, hlc, now, strict) {
    const oldLive = g ? g.i.live : new Map(), oldEv = g ? g.i.ev : new Map();
    /** @type {Map<string, string>} */ const live = new Map(); /** @type {Map<string, string>} */ const ev = new Map(); const tombs = new Map(g ? g.i.tombs : []);
    ns.keys.forEach(k => {
      const changed = !ps.vals.has(k) || ps.vals.get(k) !== ns.vals.get(k);
      if (changed || mode === "claim") {
        live.set(k, hlc);
        const t = tombs.get(k); const e = !strict ? "" : ps.items.has(k) ? oldLive.get(k) || "" : t ? t.d : "";
        if (e) ev.set(k, e);
      } else if (mode === "diff" && oldLive.has(k)) { live.set(k, /** @type {string} */ (oldLive.get(k))); if (oldEv.has(k)) ev.set(k, /** @type {string} */ (oldEv.get(k))); }
      tombs.delete(k);
    });
    ps.keys.forEach(k => { if (!ns.items.has(k)) tombs.set(k, { d: hlc, s: oldLive.get(k) || "" }); });
    const kept = ps.keys.filter(k => ns.items.has(k)), now2 = ns.keys.filter(k => ps.items.has(k));
    const order = mode === "claim" || kept.join("\u0000") !== now2.join("\u0000") ? hlc : g ? g.order : "";
    /** @type {Record<string, string>} */ const entries = {};
    live.forEach((c, k) => { const e = ev.get(k); entries[f + "." + k] = e && e < c ? c + "+" + e : c; });
    gcTombs(tombs, now).forEach(([k, t]) => { entries[f + "." + k] = fmtTomb(t.d, t.s); });
    return { entries, order };
  }
  /** Replace f's family entries in clk with entries, keeping the place of every key that stays (a delta patch of _clk,
   * lib/sync-delta.js, then names only what changed). @param {Record<string, any>} clk @param {Group | undefined} g @param {Record<string, string>} entries */
  function putFamily(clk, g, entries) {
    if (g) g.keys.forEach(k => { if (!own(entries, k)) delete clk[k]; });
    Object.assign(clk, entries);
  }
  /** Old blocks → ids for the new blocks: equal blocks (common prefix and suffix, then a longest common subsequence)
   * keep their ids; inside each changed stretch, new blocks take the old blocks' ids in order (an edited block keeps its
   * id); the rest get o.newId(). Explicit " ^id" blocks keep their own id. @param {State} ps @param {{id: string, md: string, explicit: boolean}[]} nus @param {() => string} newId */
  function align(ps, nus, newId) {
    const P = ps.keys.map(k => ps.items.get(k)); const tok = (/** @type {any} */ u) => (u.explicit ? "\u0001" + u.id : u.md);
    const a = P.map(tok), b = nus.map(tok); const match = new Array(b.length).fill(-1);
    let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) { match[s] = s; s++; }
    let ea = a.length, eb = b.length; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; match[eb] = ea; }
    const n = ea - s, m = eb - s;
    if (n && m && n * m <= 250000) {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[s + i] === b[s + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      for (let i = 0, j = 0; i < n && j < m;) { if (a[s + i] === b[s + j]) { match[s + j] = s + i; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    }
    const usedP = new Set(match.filter(x => x >= 0)); const newExplicit = new Set(nus.filter(u => u.explicit).map(u => u.id));
    const ids = new Array(b.length); const fresh = () => { let id; do id = newId(); while (newExplicit.has(id)); return id; };
    for (let j = 0, pi = 0; j < b.length;) {
      if (match[j] >= 0) { const id = P[match[j]].id; ids[j] = nus[j].explicit || !newExplicit.has(id) ? id : fresh(); pi = match[j] + 1; j++; continue; }
      let j2 = j; while (j2 < b.length && match[j2] < 0) j2++;
      const pEnd = j2 < b.length ? match[j2] : P.length; const pool = [];
      for (let q = pi; q < pEnd; q++) if (!usedP.has(q) && !P[q].explicit && !newExplicit.has(P[q].id)) pool.push(P[q].id);
      for (let q = j; q < j2; q++) ids[q] = nus[q].explicit ? nus[q].id : pool.shift() || fresh();
      j = j2;
    }
    return ids;
  }
  /** stamp() for a text field (see the header). @param {string} f @param {any} prev @param {string} val @param {Group | undefined} g @param {string} mode @param {Record<string, any>} clk @param {string} hlc @param {{newId: () => string, now: number}} o */
  function stampText(f, prev, val, g, mode, clk, hlc, o) {
    const ps = textState(typeof prev === "string" ? prev : "", mode === "legacy" ? null : g); const nus = U.pageUnits(val);
    if (!ps || nus.length > MAX_ITEMS) { dropFamily(clk, g); return; }
    const ids = align(ps, nus, o.newId); const now = new Set(ids);
    const oldLive = g ? g.b.live : new Map(); const tombs = new Map(g ? g.b.tombs : []);
    /** @type {Record<string, string>} */ const entries = {};
    nus.forEach((u, i) => {
      const id = ids[i]; const pm = ps.vals.get(id); const changed = pm === undefined || pm !== u.md;
      const c = changed || mode === "claim" ? hlc : mode === "diff" ? oldLive.get(id) || "" : "";
      if (c || !u.explicit) entries[f + "#" + id] = (c || "0") + ":" + hash(u.md);
      tombs.delete(id);
    });
    ps.keys.forEach(id => { if (!now.has(id)) tombs.set(id, { d: hlc, s: oldLive.get(id) || "" }); });
    const kept = ps.keys.filter(k => now.has(k)), keptNew = ids.filter(k => ps.items.has(k));
    const order = mode === "claim" || kept.join("\u0000") !== keptNew.join("\u0000") ? hlc : g ? g.order : "";
    gcTombs(tombs, o.now).forEach(([k, t]) => { entries[f + "#" + k] = fmtTomb(t.d, t.s); });
    finish(f, val, entries, order);
    putFamily(clk, g, Object.keys(entries).length > MAX_FIELD_ENTRIES ? {} : entries);
  }
  /** Keep a whole _clk within clkCap(coll) entries (plus "@"; MAX_CLK_KEYS without coll): drop the largest families first
   * (those fields then merge as one value). @param {Record<string, any>} clk @param {string} [coll] */
  function fit(clk, coll) {
    const cap = clkCap(coll);
    let n = Object.keys(clk).filter(k => k !== "@").length; if (n <= cap) return clk;
    const gs = [...groups(clk).entries()].sort((a, b) => b[1].keys.length - a[1].keys.length || (a[0] < b[0] ? -1 : 1));
    for (const [, g] of gs) { if (n <= cap) break; dropFamily(clk, g); n -= g.keys.length; }
    return clk;
  }
  /** Tests: a field's items (or blocks) as the merge sees them: Map key → {v: JSON, c: clock, tomb}; null when not described.
   * @param {string} coll @param {string} f @param {any} rec */
  function state(coll, f, rec) {
    const kind = kindOf(coll, f); if (!kind || kind === "log") return null;
    const g = groups(rec && rec._clk).get(f); if (!described(g, rec[f])) return null;
    const s = kind === "text" ? textState(rec[f], g) : kind === "map" ? arrayState("id", mapItems(rec[f]), g, itemCap(coll, f)) : arrayState(kind, rec[f], g, itemCap(coll, f)); if (!s) return null;
    const out = new Map(); s.keys.forEach(k => out.set(k, { v: s.vals.get(k), c: s.live.get(k) || "", tomb: null }));
    s.tombs.forEach((t, k) => { if (!out.has(k)) out.set(k, { v: null, c: "", tomb: t }); });
    return out;
  }
  /**
   * Rebase an open editor's text on the stored one (round-3 audit fix, FULL-PLANE bug 2: an open editor saved its stale
   * text over merged remote edits). base: the stored text the editor's content derives from (what it last took in);
   * mine: the editor's text now; cur: the stored text now (remote merges since base). Returns mine's block changes since
   * base on top of cur, by the block merge of mergeText over three stampings with synthetic clocks (base at 1, cur from
   * base at 2, mine from base at 3): a block only cur changed keeps cur's version, a block only mine changed takes mine's,
   * a block both changed takes mine's (the editor's write is the later one: once stamped it holds the higher clock, the
   * same per-block last-writer rule as the sync merge; character-level merge inside a block is plan step S7), a block one
   * side removed and the other edited stays (update-wins), blocks either side added stay in place, and a block both sides
   * added with the same Markdown at once is kept once. null when the texts cannot be merged block for block (more than
   * MAX_ITEMS blocks). @param {any} base @param {any} mine @param {any} cur @returns {string | null}
   */
  function rebaseText(base, mine, cur) {
    const b = typeof base === "string" ? base : "", m = typeof mine === "string" ? mine : "", c = typeof cur === "string" ? cur : "";
    if (m === b || m === c) return c;
    if (c === b) return m;
    let n = 0; const o = { newId: () => "r" + (++n).toString(36), now: 0 };
    const C = (/** @type {number} */ k) => "000000000000" + k + "rb";
    /** @type {Record<string, any>} */ const cb = {}; stamp("pages", "body", undefined, { body: b }, cb, C(1), o);
    const cm = Object.assign({}, cb), cc = Object.assign({}, cb);
    stamp("pages", "body", b, { body: m }, cm, C(3), o);
    stamp("pages", "body", b, { body: c }, cc, C(2), o);
    const g0 = groups(cb).get("body"), gm0 = groups(cm).get("body"), gc0 = groups(cc).get("body");
    if (!gm0 || !gc0) return null;
    // a block both sides added with the same Markdown is one block: cur's new block takes the id of mine's
    const was = g0 ? g0.b.hash : new Map(); /** @type {Map<string, string[]>} */ const addedM = new Map();
    gm0.b.hash.forEach((h, id) => { if (!was.has(id)) { const l = addedM.get(h); if (l) l.push(id); else addedM.set(h, [id]); } });
    gc0.b.hash.forEach((h, id) => { if (was.has(id)) return; const l = addedM.get(h); const to = l && l.shift(); if (!to) return; cc["body#" + to] = cc["body#" + id]; delete cc["body#" + id]; });
    const gm = groups(cm).get("body"), gc = groups(cc).get("body");
    if (!described(gm, m) || !described(gc, c)) return null;
    const r = mergeText("body", m, c, gm, gc, () => "x");
    return r && typeof r.value === "string" ? r.value : null;
  }
  /** lib/sync-merge.js hands in its Markdown block splitter. @param {{pageUnits: any, joinUnits: any}} d */
  const bind = d => { U.pageUnits = d.pageUnits; U.joinUnits = d.joinUnits; };
  return { bind, FIELDS, MAX_ITEMS, MAX_TOMBS, MAX_FIELD_ENTRIES, MAX_CLK_KEYS, ITEM_CAPS, CLK_CAPS, itemCap, fieldEntryCap, clkCap, LOG_CAP, TOMB_TTL, kindOf, parseKey, isFamilyKey, cleanEntry, capTombs, clocksIn, groups, described,
    digest, hash, hash128, keyOf, mergeField, stamp, fit, state, contradictions, reconcile, reconcileFamily, rebaseText };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdtFields;
