/* Vendored from the Trellis app (lib/crdt-fields.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis CRDT step 2: nested arrays merged per item (docs/REFACTOR-PLAN.md section 5; CONTRACT.md "Nested arrays and
 * block text"). Pure: no I/O, no globals besides its own name; a classic script loaded right before lib/sync-merge.js,
 * and a CommonJS module (sync-merge.js requires it in Node; the server vendors it next to vendor/sync-merge.js).
 *
 * Step 1 (lib/sync-merge.js pickRecord) merges two live copies with current clocks field by field; an array field was one
 * register. Here the id-keyed arrays of tasks, projects and pages (FIELDS) merge item by item, with the clocks kept in the
 * same _clk map under extra keys of the field ("family entries"):
 *   "<field>.<itemId>"  an item: its clock (the HLC of the write that added or last changed it), or a tombstone
 *                       "~<del>" / "~<del>~<seen>" (del: the HLC of the removal; seen: the clock of the version removed)
 *   "<field>^"          the order clock: the HLC of the last write that changed the relative order of kept items
 *   "<field>$"          digest: a hash of the value these entries describe (see "described" below)
 * Kinds: "id" arrays (steps, reminders, …) key items by item.id (an id that is not [A-Za-z0-9_-]{1,40} is keyed by its hash);
 * "set" arrays (tags, contexts, relations) key items by a hash of their value, so the same tag added on two devices is one
 * item; "log" arrays (task activity) are an append-only union ordered by time and capped (no entries).
 *
 * Merge of one item (both copies' entries joined; the result never depends on argument order):
 *   live clock c = the higher of the two copies' clocks for it ("" for an item without one); tombstone = (max del, max seen);
 *   the item is kept iff some copy has it and c > seen, i.e. a removal only removes the version it saw: a concurrent add or
 *   edit (whose clock the remover never saw) wins (add-wins / update-wins); the content comes from the copy with the higher
 *   clock (equal clocks: the step-1 tie rule, newer operation time, then larger JSON).
 *   Order: the kept items in the order of the copy with the higher order clock (tie: the step-1 tie rule), each item only
 *   the other copy has inserted after its nearest predecessor there.
 * A copy's entries only count when they describe its value: its digest entry equals digest(value) (or the value is empty
 * and it has no entries). Otherwise (an older client, the REST API or a migration changed the field without stamping, a
 * value with duplicate or missing ids, more than MAX_ITEMS items) the field merges by its step-1 clock as one value, and
 * its family entries follow the value they came with.
 *
 * Stamping (js/crdt.js calls stamp() for each changed field of a local write): ids for id-less items of "id" arrays
 * (an item equal to an id-less item of the previous value keeps that item's deterministic id, "h" + hash of its JSON +
 * "-" + occurrence, so two devices give a legacy item the same id; a new id-less item gets a random id from js/ids.js);
 * the clock of every added or changed item; a tombstone (seen = the item's previous clock) for every removed item; the
 * order clock when the relative order of kept items changed; the digest. Tombstones older than TOMB_TTL go at the next
 * stamp, at most MAX_TOMBS per field are kept (newest first), and a field needing more than MAX_FIELD_ENTRIES entries
 * keeps none (it merges as one value). fit() keeps a whole _clk within MAX_CLK_KEYS by dropping the largest families.
 *
 *   kindOf(coll, field) → "id" | "set" | "log" | null;  parseKey(k) → {f, t, id} | null (plain field) | false (malformed)
 *   cleanEntry(parsed, value, clamp) → value | undefined;  capTombs(clk) → clk (copy when trimmed);  groups(clk) → Map
 *   described(group, value);  digest(value);  mergeField(coll, f, x, y, gx, gy, side) → {value, entries} | null
 *   stamp(coll, f, prev, rec, clk, hlc, {newId, now});  fit(clk);  clocksIn(value) → [hlc];  state(coll, f, rec) (tests) */
"use strict";
const TrellisCrdtFields = (() => {
  /** Array fields merged per item, by collection. */
  const FIELDS = {
    tasks: { steps: "id", reminders: "id", attachments: "id", comments: "id", links: "id", relations: "set", tags: "set", contexts: "set", activity: "log" },
    projects: { sections: "id", views: "id", bookmarks: "id", comments: "id", links: "id", attachments: "id", fields: "id", states: "id", tags: "set", contexts: "set" },
    pages: { attachments: "id" },
  };
  const MAX_ITEMS = 500, MAX_TOMBS = 100, MAX_FIELD_ENTRIES = MAX_ITEMS + MAX_TOMBS + 2, MAX_CLK_KEYS = 1024, LOG_CAP = 200;
  const TOMB_TTL = 90 * 864e5;
  const HLC = "[0-9a-z]{13}[0-9a-z]{1,16}";
  const HLC_RE = new RegExp("^" + HLC + "$");
  const TOMB_RE = new RegExp("^~(" + HLC + ")(?:~(" + HLC + "))?$");
  const DIGEST_RE = /^[0-9a-z]{1,16}$/;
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
  /** @param {string} s @param {number} h @param {number} m */
  const h32 = (s, h, m) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, m) >>> 0; } return (h >>> 0).toString(36); };
  /** Two 32-bit FNV-style hashes, base 36 (at most 14 characters). @param {string} s */
  const hash = s => h32(s, 0x811c9dc5, 0x01000193) + h32(s, 0x9747b28c, 0x5bd1e995);
  /** @param {string} coll @param {string} f @returns {string | null} */
  const kindOf = (coll, f) => (own(FIELDS, coll) && own(FIELDS[coll], f) ? FIELDS[coll][f] : null);
  const isEmpty = (/** @type {any} */ v) => v === "" || (Array.isArray(v) && !v.length);
  /** The digest of a value its entries describe. @param {any} v */
  const digest = v => (typeof v === "string" ? "t" + hash(v) : "a" + hash(J(v)));
  /** @param {string} d @param {string} s */
  const fmtTomb = (d, s) => "~" + d + (s ? "~" + s : "");
  const msOf = (/** @type {string} */ h) => parseInt(h.slice(0, 9), 36) || 0;
  const maxS = (/** @type {string} */ a, /** @type {string} */ b) => (a >= b ? a : b);

  /* ---------- keys and values (untrusted input: lib/sync-merge.js cleanClk) ---------- */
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
    if (p.t === "^" || p.t === ".") return HLC_RE.test(v) ? clamp(v) : undefined;
    return undefined;
  }
  /** At most MAX_TOMBS tombstones per field: the newest kept (by removal clock, then key). The same object when nothing
   * goes. @param {Record<string, any>} c */
  function capTombs(c) {
    const per = new Map();
    for (const k of Object.keys(c)) { const v = c[k]; if (typeof v !== "string" || v[0] !== "~") continue; const p = parseKey(k); if (!p) continue; const l = per.get(p.f); if (l) l.push(k); else per.set(p.f, [k]); }
    let o = null;
    per.forEach(list => {
      if (list.length <= MAX_TOMBS) return;
      list.sort((a, b) => (c[a] < c[b] ? 1 : c[a] > c[b] ? -1 : a < b ? -1 : 1));
      o = o || Object.assign({}, c); const out = o; list.slice(MAX_TOMBS).forEach(k => { delete out[k]; });
    });
    return o || c;
  }
  /** Every HLC inside a _clk value (for the device clock to receive). @param {any} v @returns {string[]} */
  function clocksIn(v) {
    if (typeof v !== "string") return [];
    if (HLC_RE.test(v)) return [v];
    const m = TOMB_RE.exec(v); if (m) return m[2] ? [m[1], m[2]] : [m[1]];
    return [];
  }

  /** @typedef {{live: Map<string, string>, tombs: Map<string, {d: string, s: string}>}} Entries */
  /** @typedef {{i: Entries, b: Entries & {hash: Map<string, string>}, digest: string, order: string, keys: string[]}} Group */
  /** _clk → Map field → its family entries. @param {any} clk @returns {Map<string, Group>} */
  function groups(clk) {
    /** @type {Map<string, Group>} */ const out = new Map(); if (!plain(clk)) return out;
    for (const k of Object.keys(clk)) {
      const p = parseKey(k); if (!p) continue;
      let g = out.get(p.f);
      if (!g) out.set(p.f, (g = { i: { live: new Map(), tombs: new Map() }, b: { live: new Map(), tombs: new Map(), hash: new Map() }, digest: "", order: "", keys: [] }));
      g.keys.push(k);
      const v = clk[k]; if (typeof v !== "string") continue;
      if (p.t === "$") { g.digest = v; continue; }
      if (p.t === "^") { if (HLC_RE.test(v)) g.order = v; continue; }
      const e = p.t === "." ? g.i : g.b;
      if (v[0] === "~") { const m = TOMB_RE.exec(v); if (m) e.tombs.set(p.id, { d: m[1], s: m[2] || "" }); }
      else if (p.t === "." && HLC_RE.test(v)) e.live.set(p.id, v);
    }
    return out;
  }
  /** Whether a copy's family entries describe its value (see the header). @param {Group | undefined} g @param {any} v */
  const described = (g, v) => (g ? !!g.digest && g.digest === digest(v) : isEmpty(v));

  /* ---------- arrays ---------- */
  /** @param {any} it @returns {string | null} */
  function idOf(it) { const id = plain(it) ? it.id : undefined; return typeof id === "string" && id ? id : typeof id === "number" && isFinite(id) ? String(id) : null; }
  const idKey = (/** @type {string} */ id) => (ID_RE.test(id) && !UNSAFE(id) ? id : "x" + hash(id));
  /** @param {string} kind @param {any} it @returns {string | null} */
  function keyOf(kind, it) {
    if (kind === "id") { const id = idOf(it); return id === null ? null : idKey(id); }
    return "v" + hash(typeof it === "string" ? it : stable(it));
  }
  /** @typedef {{keys: string[], items: Map<string, any>, vals: Map<string, string>, live: Map<string, string>, tombs: Map<string, {d: string, s: string}>, order: string}} State */
  /** @param {string} kind @param {any} arr @param {Group | undefined | null} g @returns {State | null} */
  function arrayState(kind, arr, g) {
    if (!Array.isArray(arr) || arr.length > MAX_ITEMS) return null;
    const keys = [], items = new Map(), vals = new Map();
    for (const it of arr) { const k = keyOf(kind, it); if (k === null || items.has(k)) return null; keys.push(k); items.set(k, it); vals.set(k, J(it)); }
    return { keys, items, vals, live: g ? g.i.live : new Map(), tombs: g ? g.i.tombs : new Map(), order: g ? g.order : "" };
  }
  /** One key's merged state. @param {string} k @param {State} sx @param {State} sy @param {(a: string, b: string) => "x" | "y"} side */
  function joinKey(k, sx, sy, side) {
    const px = sx.items.has(k), py = sy.items.has(k);
    const tx = sx.tombs.get(k), ty = sy.tombs.get(k);
    const tomb = tx && ty ? { d: maxS(tx.d, ty.d), s: maxS(tx.s, ty.s) } : tx || ty || null;
    /** @type {"x" | "y" | null} */ let from = null; let c = "";
    if (px && py) {
      const cx = sx.live.get(k) || "", cy = sy.live.get(k) || "";
      from = cx !== cy ? (cx > cy ? "x" : "y") : sx.vals.get(k) === sy.vals.get(k) ? "x" : side(sx.vals.get(k), sy.vals.get(k));
      c = from === "x" ? cx : cy;
    } else if (px) { from = "x"; c = sx.live.get(k) || ""; } else if (py) { from = "y"; c = sy.live.get(k) || ""; }
    const keep = from !== null && (!tomb || c > tomb.s);
    return { keep, from, c, tomb: keep ? null : tomb };
  }
  /** Kept keys in the base copy's order, the other copy's own keys after their nearest kept predecessor there.
   * @param {string[]} kx @param {string[]} ky @param {Map<string, any>} keep @param {boolean} baseIsX */
  function orderMerge(kx, ky, keep, baseIsX) {
    const bk = baseIsX ? kx : ky, ok = baseIsX ? ky : kx;
    const res = bk.filter(k => keep.has(k)); const inRes = new Set(res);
    ok.forEach((k, i) => {
      if (!keep.has(k) || inRes.has(k)) return;
      let at = 0; for (let j = i - 1; j >= 0; j--) { const p = res.indexOf(ok[j]); if (p >= 0) { at = p + 1; break; } }
      res.splice(at, 0, k); inRes.add(k);
    });
    return res;
  }
  /** Join two described states. @param {string} prefix "<field>." @param {State} sx @param {State} sy @param {(a: string, b: string) => "x" | "y"} side @param {string} jx @param {string} jy */
  function mergeStates(prefix, sx, sy, side, jx, jy) {
    const all = new Set([...sx.keys, ...sy.keys, ...sx.tombs.keys(), ...sy.tombs.keys()]);
    /** @type {Map<string, {from: "x" | "y", c: string}>} */ const keep = new Map(); /** @type {[string, {d: string, s: string}][]} */ const tombs = [];
    /** @type {Record<string, string>} */ const entries = {};
    all.forEach(k => { const r = joinKey(k, sx, sy, side); if (r.keep && r.from) keep.set(k, { from: r.from, c: r.c }); else if (r.tomb) tombs.push([k, r.tomb]); });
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
  /** @param {string} f @param {string} kind @param {any} vx @param {any} vy @param {Group | undefined} ex @param {Group | undefined} ey @param {(a: string, b: string) => "x" | "y"} side */
  function mergeArray(f, kind, vx, vy, ex, ey, side) {
    const sx = arrayState(kind, vx, ex), sy = arrayState(kind, vy, ey); if (!sx || !sy) return null;
    const r = mergeStates(f + ".", sx, sy, side, J(vx), J(vy));
    const value = r.keys.map(k => { const w = /** @type {{from: "x" | "y", c: string}} */ (r.keep.get(k)); if (w.c) r.entries[f + "." + k] = w.c; return (w.from === "x" ? sx : sy).items.get(k); });
    return finish(f, value, r.entries, r.order);
  }
  /** Order clock and digest of a merged value. @param {string} f @param {any} value @param {Record<string, string>} entries @param {string} order */
  function finish(f, value, entries, order) {
    if (order) entries[f + "^"] = order;
    if (!isEmpty(value) || Object.keys(entries).length) entries[f + "$"] = digest(value);
    return { value, entries };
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
    return mergeArray(f, kind, vx, vy, ex, ey, side);
  }

  /* ---------- stamping (js/crdt.js) ---------- */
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
    if (!Array.isArray(val)) { dropFamily(clk, g); return; }
    // "diff": the entries describe the previous value; "claim": they do not (an unstamped change): every item takes this
    // write's clock, like a step-1 write of the whole field; "legacy": no entries yet, unchanged items stay without a clock
    const mode = prev === undefined || described(g, prev) ? "diff" : g && g.digest ? "claim" : "legacy";
    const pv = Array.isArray(prev) ? prev : [];
    let pa = pv;
    if (kind === "id") {
      const lp = legacyIds(pv); const pool = new Map();
      lp.forEach((id, it) => { const j = J(it); const l = pool.get(j); if (l) l.push(id); else pool.set(j, [id]); });
      pa = pv.map(it => (lp.has(it) ? Object.assign({}, it, { id: lp.get(it) }) : it));
      val.forEach(it => { if (plain(it) && idOf(it) === null) { const l = pool.get(J(it)); it.id = l && l.length ? l.shift() : o.newId(); } });
    }
    const ns = arrayState(kind, val, null);
    if (!ns) { dropFamily(clk, g); return; }
    const ps = arrayState(kind, pa, null) || arrayState(kind, [], null);
    const oldLive = g ? g.i.live : new Map();
    /** @type {Map<string, string>} */ const live = new Map(); const tombs = new Map(g ? g.i.tombs : []);
    ns.keys.forEach(k => {
      const changed = !ps.vals.has(k) || ps.vals.get(k) !== ns.vals.get(k);
      if (changed || mode === "claim") live.set(k, hlc); else if (mode === "diff" && oldLive.has(k)) live.set(k, /** @type {string} */ (oldLive.get(k)));
      tombs.delete(k);
    });
    ps.keys.forEach(k => { if (!ns.items.has(k)) tombs.set(k, { d: hlc, s: oldLive.get(k) || "" }); });
    const kept = ps.keys.filter(k => ns.items.has(k)), now2 = ns.keys.filter(k => ps.items.has(k));
    const order = mode === "claim" || kept.join("\u0000") !== now2.join("\u0000") ? hlc : g ? g.order : "";
    dropFamily(clk, g);
    /** @type {Record<string, string>} */ const entries = {};
    live.forEach((c, k) => { entries[f + "." + k] = c; });
    gcTombs(tombs, o.now).forEach(([k, t]) => { entries[f + "." + k] = fmtTomb(t.d, t.s); });
    finish(f, val, entries, order);
    if (Object.keys(entries).length > MAX_FIELD_ENTRIES) return; // too many: the field merges as one value
    Object.assign(clk, entries);
  }
  /** Keep a whole _clk within MAX_CLK_KEYS entries (plus "@"): drop the largest families first (those fields then merge
   * as one value). @param {Record<string, any>} clk */
  function fit(clk) {
    let n = Object.keys(clk).filter(k => k !== "@").length; if (n <= MAX_CLK_KEYS) return clk;
    const gs = [...groups(clk).entries()].sort((a, b) => b[1].keys.length - a[1].keys.length || (a[0] < b[0] ? -1 : 1));
    for (const [, g] of gs) { if (n <= MAX_CLK_KEYS) break; dropFamily(clk, g); n -= g.keys.length; }
    return clk;
  }
  /** Tests: a field's items as the merge sees them: Map key → {v: JSON, c: clock, tomb}; null when not described.
   * @param {string} coll @param {string} f @param {any} rec */
  function state(coll, f, rec) {
    const kind = kindOf(coll, f); if (!kind || kind === "log") return null;
    const g = groups(rec && rec._clk).get(f); if (!described(g, rec[f])) return null;
    const s = arrayState(kind, rec[f], g); if (!s) return null;
    const out = new Map(); s.keys.forEach(k => out.set(k, { v: s.vals.get(k), c: s.live.get(k) || "", tomb: null }));
    s.tombs.forEach((t, k) => { if (!out.has(k)) out.set(k, { v: null, c: "", tomb: t }); });
    return out;
  }
  return { FIELDS, MAX_ITEMS, MAX_TOMBS, MAX_FIELD_ENTRIES, MAX_CLK_KEYS, LOG_CAP, TOMB_TTL, kindOf, parseKey, cleanEntry, capTombs, clocksIn, groups, described,
    digest, hash, keyOf, mergeField, stamp, fit, state };
})();
if (typeof module === "object" && module) module.exports = TrellisCrdtFields;
