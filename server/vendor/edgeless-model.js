/* Vendored from the Trellis app (lib/edgeless-model.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis edgeless whiteboards: the element model (CONTRACT.md "Edgeless whiteboards"). Pure: no I/O, no DOM, no globals
 * besides its own name; a classic script in the page and a CommonJS module (the sync server vendors it as
 * vendor/edgeless-model.js and validates uploaded boards with it). Clean-room: AFFiNE's edgeless mode was studied for its
 * behaviour only (its public docs and UI strings); nothing of its code (blocksuite or the editor) is used.
 *
 * A page may be a whiteboard: page.mode = "doc" | "edgeless" (absent = "doc") and page.edgeless = [element, …], an "id"
 * array of lib/crdt-fields.js (registered there with an item cap of MAX_ELEMENTS), so every element merges on its own:
 * concurrent edits of different elements both survive, the newer edit of one element wins. page.edgelessTheme =
 * "auto" | "light" | "dark" (absent = auto) is the board's own theme.
 *
 * Element (every key optional unless noted; anything else is invalid):
 *   id (required, [A-Za-z0-9_-]{1,40}), type (required, TYPES), x, y, w, h (world units, finite; w, h >= 0), r (rotation in
 *   degrees), z (stacking order: a fractional order key, keyBetween; ties by id), locked (true: no move, resize or delete),
 *   group (the id of a "group" element it belongs to), style {fill, stroke, color, sw, dash, fs, font, align, op},
 *   text (plain text, never HTML)
 *   shape:     kind (SHAPES)
 *   connector: from / to: {id?, a?} attached to element id at anchor a ("auto" or [fx, fy] in 0..1 of its box) or {x, y} free;
 *              mode (straight | elbow | curve), sa / ea (arrowheads: ARROWS), lp (label position along the line, 0..1)
 *   stroke:    tool (pen | highlighter), pts [x0, y0, x1, y1, …] relative to x, y (at most MAX_POINTS points)
 *   text, sticky: text;  image: att (an attachment id of the page), alt
 *   frame:     title, fo (presentation order key);  group: title
 *   note:      md (its own Markdown) or doc (a page id: that page's body, e.g. the page itself after a switch to edgeless)
 *   embed:     doc (a page id: a linked-doc card)
 *   mindmap:   text, layout (LAYOUTS), ms (style 0..3): the root node of a mind map at x, y
 *   mmnode:    text, map (its mindmap root's id), parent (a node or the root), ord (sibling order key), collapsed
 *
 * validateElement(el) → null | error;  validateBoard(arr) → null | error;  validatePage(rec) → null | error (server)
 * keyBetween(a, b);  sortByZ(list);  framesToSlides(list) → [{id, title, x, y, w, h, elementIds}] (ODP / presentation)
 * mindChildren(list, mapId);  toOutline(list, mapId) → Markdown bullets;  fromOutline(md) → [{text, children}]
 * remap(elements, newId) → copies with fresh ids (paste, duplicate, templates);  TEMPLATES / template(name, o)
 * pdf(pages) → Uint8Array (a PDF of JPEG pages with titles: canvas PDF export)
 * Loaded at start-up (the whiteboard canvas, the Lazy group "whiteboard", builds on it) and vendored to the server.
 * Tests: test/edgeless-model.test.js, test/edgeless-merge.test.js, test/edgeless.smoke.js. */
"use strict";
const TrellisEdgeless = (() => {
  const TYPES = ["shape", "connector", "stroke", "text", "sticky", "image", "frame", "group", "note", "embed", "mindmap", "mmnode"];
  const SHAPES = ["rect", "rounded", "ellipse", "triangle", "diamond"];
  const MODES = ["straight", "elbow", "curve"];
  const ARROWS = ["none", "arrow", "triangle", "circle", "diamond"];
  const LAYOUTS = ["right", "left", "balanced", "radial"];
  const DASHES = ["solid", "dash", "dot", "none"];
  const FONTS = ["sans", "serif", "mono", "hand"];
  const ALIGNS = ["left", "center", "right"];
  /** Palette names (rendered through theme-aware CSS variables) — any other colour must be #rgb / #rrggbb. */
  const PALETTE = ["black", "white", "grey", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "brown", "none"];
  /* Caps (client and server). MAX_ELEMENTS equals lib/crdt-fields.js ITEM_CAPS.pages.edgeless. */
  const MAX_ELEMENTS = 2000, MAX_POINTS = 2000, MAX_BOARD_POINTS = 200000, MAX_TEXT = 10000, MAX_MD = 50000, MAX_TITLE = 200;
  const MAX_COORD = 1e7, MAX_SIZE = 1e6, MAX_KEY = 64;
  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const KEY_RE = /^[0-9A-Za-z]{1,64}$/;
  const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  const COMMON = ["id", "type", "x", "y", "w", "h", "r", "z", "locked", "group", "style", "text"];
  const EXTRA = {
    shape: ["kind"], connector: ["from", "to", "mode", "sa", "ea", "lp"], stroke: ["tool", "pts"], text: [], sticky: [], image: ["att", "alt"],
    frame: ["title", "fo"], group: ["title"], note: ["md", "doc", "po", "ph"], embed: ["doc", "url"], mindmap: ["layout", "ms"], mmnode: ["map", "parent", "ord", "collapsed"],
  };
  const STYLE = ["fill", "stroke", "color", "sw", "dash", "fs", "font", "align", "op"];
  // dup-ok: lib/ module vendored to the server, self-contained (core.js hasOwn is the page's copy)
  const own = (/** @type {any} */ o, /** @type {string} */ k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const plain = (/** @type {any} */ o) => !!o && typeof o === "object" && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype;
  const fin = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  // no C0 controls except tab and line feed, no DEL / C1, no unpaired surrogate tricks: plain text only
  const CTRL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
  const str = (/** @type {any} */ v, /** @type {number} */ max) => typeof v === "string" && v.length <= max && !CTRL.test(v);
  const pageId = (/** @type {any} */ v) => typeof v === "string" && v.length > 0 && v.length <= 200 && !/[\u0000-\u001f\u007f]/.test(v);
  const colour = (/** @type {any} */ v) => typeof v === "string" && (PALETTE.includes(v) || HEX_RE.test(v));

  /** @param {any} s @returns {string | null} */
  function styleError(s) {
    if (!plain(s)) return "style must be an object";
    for (const k of Object.keys(s)) {
      if (!STYLE.includes(k)) return "unknown style key " + k.slice(0, 20);
      const v = s[k];
      if ((k === "fill" || k === "stroke" || k === "color") && !colour(v)) return "bad colour " + k;
      if (k === "sw" && !fin(v, 0, 50)) return "bad stroke width";
      if (k === "fs" && !fin(v, 4, 400)) return "bad font size";
      if (k === "op" && !fin(v, 0, 1)) return "bad opacity";
      if (k === "dash" && !DASHES.includes(v)) return "bad dash";
      if (k === "font" && !FONTS.includes(v)) return "bad font";
      if (k === "align" && !ALIGNS.includes(v)) return "bad align";
    }
    return null;
  }
  /** @param {any} e @returns {string | null} */
  function endError(e) {
    if (!plain(e)) return "connector end must be an object";
    for (const k of Object.keys(e)) if (!["id", "a", "x", "y"].includes(k)) return "unknown connector end key";
    if (own(e, "id")) {
      if (typeof e.id !== "string" || !ID_RE.test(e.id)) return "bad connector target";
      if (own(e, "a") && e.a !== "auto" && !(Array.isArray(e.a) && e.a.length === 2 && fin(e.a[0], 0, 1) && fin(e.a[1], 0, 1))) return "bad anchor";
      if (own(e, "x") || own(e, "y")) { if (!fin(e.x, -MAX_COORD, MAX_COORD) || !fin(e.y, -MAX_COORD, MAX_COORD)) return "bad connector point"; } // last known point (optional)
      return null;
    }
    if (own(e, "a")) return "anchor without a target";
    return fin(e.x, -MAX_COORD, MAX_COORD) && fin(e.y, -MAX_COORD, MAX_COORD) ? null : "bad connector point";
  }
  /**
   * Why an element is invalid, or null (strict: unknown types and keys, non-finite or out-of-range numbers, over-long text,
   * too many stroke points are all errors). @param {any} el @returns {string | null}
   */
  function validateElement(el) {
    if (!plain(el)) return "element must be an object";
    if (typeof el.id !== "string" || !ID_RE.test(el.id)) return "bad element id";
    if (typeof el.type !== "string" || !TYPES.includes(el.type)) return "unknown element type";
    const allowed = COMMON.concat(EXTRA[el.type]);
    for (const k of Object.keys(el)) if (!allowed.includes(k)) return "unknown key " + k.slice(0, 20) + " on " + el.type;
    for (const k of ["x", "y"]) if (own(el, k) && !fin(el[k], -MAX_COORD, MAX_COORD)) return "bad " + k;
    for (const k of ["w", "h"]) if (own(el, k) && !fin(el[k], 0, MAX_SIZE)) return "bad " + k;
    if (own(el, "r") && !fin(el.r, -3600, 3600)) return "bad rotation";
    if (own(el, "z") && !(typeof el.z === "string" && KEY_RE.test(el.z))) return "bad z order key";
    if (own(el, "locked") && typeof el.locked !== "boolean") return "bad locked";
    if (own(el, "group") && !(typeof el.group === "string" && ID_RE.test(el.group))) return "bad group";
    if (own(el, "style")) { const e = styleError(el.style); if (e) return e; }
    if (own(el, "text") && !str(el.text, MAX_TEXT)) return "bad text";
    switch (el.type) {
      case "shape": if (own(el, "kind") && !SHAPES.includes(el.kind)) return "bad shape kind"; break;
      case "connector":
        for (const k of ["from", "to"]) if (own(el, k)) { const e = endError(el[k]); if (e) return e; }
        if (own(el, "mode") && !MODES.includes(el.mode)) return "bad connector mode";
        for (const k of ["sa", "ea"]) if (own(el, k) && !ARROWS.includes(el[k])) return "bad arrowhead";
        if (own(el, "lp") && !fin(el.lp, 0, 1)) return "bad label position";
        break;
      case "stroke":
        if (own(el, "tool") && el.tool !== "pen" && el.tool !== "highlighter") return "bad stroke tool";
        if (own(el, "pts")) {
          const p = el.pts; if (!Array.isArray(p) || p.length % 2 || p.length > MAX_POINTS * 2) return "bad stroke points";
          for (let i = 0; i < p.length; i++) if (!fin(p[i], -MAX_SIZE, MAX_SIZE)) return "bad stroke point";
        }
        break;
      case "image": if (own(el, "att") && !pageId(el.att)) return "bad image attachment"; if (own(el, "alt") && !str(el.alt, MAX_TITLE)) return "bad alt text"; break;
      case "frame": case "group":
        if (own(el, "title") && !str(el.title, MAX_TITLE)) return "bad title";
        if (own(el, "fo") && !(typeof el.fo === "string" && KEY_RE.test(el.fo))) return "bad frame order";
        break;
      case "note": if (own(el, "md") && !str(el.md, MAX_MD)) return "bad note text"; if (own(el, "doc") && !pageId(el.doc)) return "bad note page"; if (own(el, "po") && !(Number.isInteger(el.po) && el.po >= 1 && el.po <= 9999)) return "bad page order"; if (own(el, "ph") && typeof el.ph !== "boolean") return "bad page-mode flag"; break; // ph: hidden from Page mode (js/whiteboard/edgeless-note-order.js)
      case "embed": if (own(el, "doc") && !pageId(el.doc)) return "bad linked page"; if (own(el, "url") && !(typeof el.url === "string" && el.url.length <= 2000 && /^https:\/\/[^\s"'<>]+$/.test(el.url))) return "bad web address"; break;
      case "mindmap": if (own(el, "layout") && !LAYOUTS.includes(el.layout)) return "bad layout"; if (own(el, "ms") && !(Number.isInteger(el.ms) && el.ms >= 0 && el.ms <= 3)) return "bad mind map style"; break;
      case "mmnode":
        for (const k of ["map", "parent"]) if (own(el, k) && !(typeof el[k] === "string" && ID_RE.test(el[k]))) return "bad " + k;
        if (own(el, "ord") && !(typeof el.ord === "string" && KEY_RE.test(el.ord))) return "bad sibling order";
        if (own(el, "collapsed") && typeof el.collapsed !== "boolean") return "bad collapsed";
        break;
    }
    return null;
  }
  /** Why a whole board is invalid, or null: an array of at most MAX_ELEMENTS valid elements with distinct ids and at most
   * MAX_BOARD_POINTS stroke points in all. @param {any} arr @returns {string | null} */
  function validateBoard(arr) {
    if (!Array.isArray(arr)) return "edgeless must be an array";
    if (arr.length > MAX_ELEMENTS) return "edgeless has more than " + MAX_ELEMENTS + " elements";
    const ids = new Set(); let pts = 0;
    for (let i = 0; i < arr.length; i++) {
      const e = validateElement(arr[i]); if (e) return "element " + i + ": " + e;
      if (ids.has(arr[i].id)) return "element " + i + ": duplicate id"; ids.add(arr[i].id);
      if (Array.isArray(arr[i].pts)) { pts += arr[i].pts.length / 2; if (pts > MAX_BOARD_POINTS) return "edgeless has more than " + MAX_BOARD_POINTS + " stroke points"; }
    }
    return null;
  }
  /** The whiteboard fields of a page record (server validateSnapshot). @param {any} rec @returns {string | null} */
  function validatePage(rec) {
    if (!plain(rec)) return null;
    if (own(rec, "mode") && rec.mode !== null && rec.mode !== "doc" && rec.mode !== "edgeless") return "mode must be \"doc\" or \"edgeless\"";
    if (own(rec, "edgelessTheme") && rec.edgelessTheme !== null && !["auto", "light", "dark"].includes(rec.edgelessTheme)) return "edgelessTheme must be auto, light or dark";
    if (own(rec, "edgeless") && rec.edgeless !== null) return validateBoard(rec.edgeless);
    return null;
  }
  /** The renderable elements of a board: valid ones only (others stay stored untouched, never drawn), first of each id,
   * within the caps. Never throws. @param {any} arr @returns {any[]} */
  function usable(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [], ids = new Set(); let pts = 0;
    for (let i = 0; i < arr.length && out.length < MAX_ELEMENTS; i++) {
      const el = arr[i]; if (validateElement(el) || ids.has(el.id)) continue;
      if (Array.isArray(el.pts)) { if (pts + el.pts.length / 2 > MAX_BOARD_POINTS) continue; pts += el.pts.length / 2; }
      ids.add(el.id); out.push(el);
    }
    return out;
  }

  /* ---------- order keys (fractional indexing over base-62 digits; string order = numeric order) ---------- */
  const DIG = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const di = (/** @type {string} */ c) => DIG.indexOf(c);
  const DIGITS_RE = /^[0-9A-Za-z]{1,2000}$/;
  /**
   * A key strictly between a and b ("" / null: open end). Keys never end in "0", so there is always room below.
   * @param {string | null | undefined} a @param {string | null | undefined} b @returns {string}
   */
  function keyBetween(a, b) {
    a = a && DIGITS_RE.test(a) ? a : ""; let hi = b && DIGITS_RE.test(b) ? b : null;
    if (hi !== null && a >= hi) hi = null; // bad bounds: go above a
    if (hi === null) {
      // after a: the first digit below "z" goes up by one and the rest is dropped (keys grow by one character only every
      // 30 or so appends); all "z": one more digit
      for (let i = 0; i < a.length; i++) if (di(a[i]) < 61) return a.slice(0, i) + DIG[di(a[i]) + 1];
      return a + "V";
    }
    let out = "";
    for (let i = 0; i < 2100; i++) {
      const da = i < a.length ? di(a[i]) : 0;
      const db = hi !== null ? (i < hi.length ? di(hi[i]) : 0) : 62;
      if (da === db) { out += DIG[da]; continue; }
      if (db - da > 1) return out + DIG[(da + db) >> 1];
      out += DIG[da]; hi = null; // db = da + 1: take da, then anything above the rest of a
    }
    return out + "V";
  }
  /** n keys after a, in order. @param {string} a @param {number} n */
  function keysAfter(a, n) { const out = []; let k = a; for (let i = 0; i < n; i++) { k = keyBetween(k, null); out.push(k); } return out; }
  /** n short, evenly spaced keys in order (re-numbering a board whose keys grew long: inserting again and again at one
   * spot halves the gap each time, and keys are capped at MAX_KEY characters). @param {number} n @returns {string[]} */
  function spread(n) {
    let L = 1; while (Math.pow(62, L) < (n + 1) * 4) L++;
    const out = [];
    for (let i = 1; i <= n; i++) {
      // i / (n + 1) as L base-62 digits (exact in doubles while 62^L < 2^53: L <= 8 covers any board)
      let v = Math.floor((i * Math.pow(62, L)) / (n + 1)); let s = "";
      for (let d = 0; d < L; d++) { s = DIG[v % 62] + s; v = Math.floor(v / 62); }
      out.push(s.replace(/0+$/, "") || "V");
    }
    return out;
  }
  const cmpZ = (/** @type {any} */ p, /** @type {any} */ q) => { const a = p.z || "", b = q.z || ""; return a < b ? -1 : a > b ? 1 : p.id < q.id ? -1 : p.id > q.id ? 1 : 0; };
  /** Drawing order: frames first (they sit behind what they hold), then by z, then id. @param {any[]} list */
  const sortByZ = list => list.slice().sort((p, q) => (p.type === "frame") !== (q.type === "frame") ? (p.type === "frame" ? -1 : 1) : cmpZ(p, q));
  const topZ = (/** @type {any[]} */ list) => list.reduce((m, e) => (e.z && e.z > m ? e.z : m), "");

  /* ---------- frames → slides ---------- */
  const centreIn = (/** @type {any} */ e, /** @type {any} */ f) => { const cx = (e.x || 0) + (e.w || 0) / 2, cy = (e.y || 0) + (e.h || 0) / 2; return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h; };
  /** Frames in presentation order (fo, then z, then id). @param {any[]} list */
  const frames = list => list.filter(e => e && e.type === "frame").sort((p, q) => { const a = p.fo || p.z || "", b = q.fo || q.z || ""; return a < b ? -1 : a > b ? 1 : cmpZ(p, q); });
  /**
   * The board's frames as slides, in presentation order: [{id, title, x, y, w, h, elementIds}] with the ids of the elements
   * whose centre lies inside each frame (frames excluded), in drawing order. The model for presentation mode and a future
   * ODP export (each slide = one frame's area). @param {any[]} list
   */
  function framesToSlides(list) {
    const els = sortByZ(usable(list));
    return frames(els).map((f, i) => ({ id: f.id, title: typeof f.title === "string" && f.title ? f.title : "Frame " + (i + 1), x: f.x || 0, y: f.y || 0, w: f.w || 0, h: f.h || 0,
      elementIds: els.filter(e => e.type !== "frame" && e.type !== "group" && e.type !== "mmnode" && centreIn(e, { x: f.x || 0, y: f.y || 0, w: f.w || 0, h: f.h || 0 })).map(e => e.id) }));
  }

  /* ---------- mind maps ---------- */
  /** Map parent id → its children (in sibling order) for the mind map rooted at mapId; nodes whose parent is missing or
   * that form a cycle hang off the root. @param {any[]} list @param {string} mapId @returns {Map<string, any[]>} */
  function mindChildren(list, mapId) {
    const nodes = list.filter(e => e && e.type === "mmnode" && e.map === mapId);
    const byId = new Map(nodes.map(n => [n.id, n]));
    const parentOf = (/** @type {any} */ n) => {
      // walk up: a parent that is not in this map, or a cycle, means "the root"
      const seen = new Set([n.id]); let p = n.parent;
      while (p && p !== mapId) { if (seen.has(p) || !byId.has(p)) return mapId; seen.add(p); p = byId.get(p).parent; }
      return n.parent && byId.has(n.parent) ? n.parent : mapId;
    };
    /** @type {Map<string, any[]>} */ const out = new Map();
    nodes.forEach(n => { const p = parentOf(n); const l = out.get(p); if (l) l.push(n); else out.set(p, [n]); });
    out.forEach(l => l.sort((p, q) => { const a = p.ord || "", b = q.ord || ""; return a < b ? -1 : a > b ? 1 : p.id < q.id ? -1 : 1; }));
    return out;
  }
  /** The ids of a node and everything below it. @param {Map<string, any[]>} kids @param {string} id */
  function subtree(kids, id) { const out = [id]; for (let i = 0; i < out.length && out.length < MAX_ELEMENTS + 1; i++) (kids.get(out[i]) || []).forEach(c => out.push(c.id)); return out; }
  /** A mind map as a Markdown bulleted outline (two spaces per level). @param {any[]} list @param {string} mapId */
  function toOutline(list, mapId) {
    const root = list.find(e => e && e.id === mapId); if (!root) return "";
    const kids = mindChildren(list, mapId); const lines = [];
    const one = (/** @type {string} */ s) => String(s || "").replace(/\s*\n\s*/g, " ").trim();
    const walk = (/** @type {string} */ id, /** @type {number} */ d) => { (kids.get(id) || []).forEach(n => { if (lines.length < MAX_ELEMENTS) { lines.push("  ".repeat(d) + "- " + one(n.text)); if (d < 60) walk(n.id, d + 1); } }); };
    lines.push("- " + one(root.text)); walk(mapId, 1);
    return lines.join("\n");
  }
  /** A bulleted (or numbered, or indented plain) outline as a tree [{text, children}] (several top-level items: several
   * roots). Depth comes from indentation (tabs = 4 spaces). @param {string} md @returns {{text: string, children: any[]}[]} */
  function fromOutline(md) {
    const roots = []; const stack = [{ ind: -1, node: { text: "", children: roots } }]; let n = 0;
    for (const raw of String(md || "").split(/\r?\n/)) {
      if (!raw.trim() || n >= MAX_ELEMENTS) continue;
      const line = raw.replace(/\t/g, "    "); const ind = line.length - line.trimStart().length;
      const text = line.trim().replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "").slice(0, 500);
      while (stack.length > 1 && stack[stack.length - 1].ind >= ind) stack.pop();
      const node = { text, children: [] }; stack[stack.length - 1].node.children.push(node);
      if (stack.length < 60) stack.push({ ind, node }); n++;
    }
    return roots;
  }

  /* ---------- copies with fresh ids (paste, duplicate, templates) ---------- */
  /**
   * Copies of elements with new ids (newId()), references inside the set remapped (connector ends, group, mind-map map /
   * parent); references to elements outside the set are dropped (a connector end becomes a free point, a group is left).
   * @param {any[]} els @param {() => string} newId @param {{dx?: number, dy?: number}} [o] @returns {any[]}
   */
  function remap(els, newId, o = {}) {
    const dx = o.dx || 0, dy = o.dy || 0; const ids = new Map(els.map(e => [e.id, newId()]));
    // a mind-map node travels only with its root
    return els.filter(e => e.type !== "mmnode" || ids.has(e.map)).map(e => {
      const c = JSON.parse(JSON.stringify(e)); c.id = ids.get(e.id);
      if (typeof c.x === "number") c.x += dx; if (typeof c.y === "number") c.y += dy;
      if (c.group) { if (ids.has(c.group)) c.group = ids.get(c.group); else delete c.group; }
      if (c.type === "mmnode") { c.map = ids.get(e.map); c.parent = ids.get(e.parent) || c.map; }
      ["from", "to"].forEach(k => {
        const end = c[k]; if (!end || typeof end !== "object") return;
        if (end.id && ids.has(end.id)) { end.id = ids.get(end.id); if (typeof end.x === "number") { end.x += dx; end.y += dy; } }
        else if (end.id) c[k] = { x: (end.x || 0) + dx, y: (end.y || 0) + dy };
        else { end.x = (end.x || 0) + dx; end.y = (end.y || 0) + dy; }
      });
      return c;
    });
  }

  /* ---------- templates (kanban, flowchart, mind map, retrospective) ---------- */
  /** @typedef {{newId: () => string, z: string, x: number, y: number, t?: (k: string, fb: string) => string}} TplOpts */
  const T = (/** @type {TplOpts} */ o, /** @type {string} */ k, /** @type {string} */ fb) => (o.t ? o.t(k, fb) : fb);
  const TEMPLATES = {
    /** @param {TplOpts} o */
    kanban: o => {
      const out = []; let z = o.z; const nz = () => (z = keyBetween(z, null));
      const cols = [["todo", "To do", "blue"], ["doing", "Doing", "yellow"], ["done", "Done", "green"]];
      cols.forEach(([k, label, c], i) => {
        const fx = o.x + i * 340;
        out.push({ id: o.newId(), type: "frame", x: fx, y: o.y, w: 320, h: 520, z: nz(), title: T(o, "tpl." + k, label), fo: nz() });
        for (let j = 0; j < 2; j++) out.push({ id: o.newId(), type: "sticky", x: fx + 20, y: o.y + 50 + j * 150, w: 280, h: 120, z: nz(), text: T(o, "tpl.card", "Card"), style: { fill: c } });
      });
      return out;
    },
    /** @param {TplOpts} o */
    flowchart: o => {
      let z = o.z; const nz = () => (z = keyBetween(z, null));
      const a = { id: o.newId(), type: "shape", kind: "ellipse", x: o.x, y: o.y, w: 180, h: 70, z: nz(), text: T(o, "tpl.start", "Start"), style: { fill: "green" } };
      const b = { id: o.newId(), type: "shape", kind: "rounded", x: o.x, y: o.y + 140, w: 180, h: 80, z: nz(), text: T(o, "tpl.step", "Step"), style: { fill: "blue" } };
      const c = { id: o.newId(), type: "shape", kind: "diamond", x: o.x - 10, y: o.y + 290, w: 200, h: 120, z: nz(), text: T(o, "tpl.decide", "Decision?"), style: { fill: "yellow" } };
      const d = { id: o.newId(), type: "shape", kind: "ellipse", x: o.x, y: o.y + 480, w: 180, h: 70, z: nz(), text: T(o, "tpl.end", "End"), style: { fill: "red" } };
      const e = { id: o.newId(), type: "shape", kind: "rounded", x: o.x + 300, y: o.y + 310, w: 180, h: 80, z: nz(), text: T(o, "tpl.other", "Other step"), style: { fill: "purple" } };
      const con = (/** @type {any} */ p, /** @type {any} */ q, /** @type {string} */ label) => ({ id: o.newId(), type: "connector", from: { id: p.id, a: "auto" }, to: { id: q.id, a: "auto" }, mode: "elbow", ea: "arrow", z: nz(), x: 0, y: 0, w: 0, h: 0, ...(label ? { text: label } : {}) });
      return [a, b, c, d, e, con(a, b, ""), con(b, c, ""), con(c, d, T(o, "tpl.yes", "Yes")), con(c, e, T(o, "tpl.no", "No"))];
    },
    /** @param {TplOpts} o */
    mindmap: o => {
      let z = o.z; const nz = () => (z = keyBetween(z, null));
      const root = { id: o.newId(), type: "mindmap", x: o.x, y: o.y, w: 160, h: 50, z: nz(), text: T(o, "tpl.topic", "Main topic"), layout: "balanced", ms: 0 };
      /** @type {any[]} */ const out = [root]; let ord = "";
      ["Idea 1", "Idea 2", "Idea 3", "Idea 4"].forEach((label, i) => { ord = keyBetween(ord, null); out.push({ id: o.newId(), type: "mmnode", map: root.id, parent: root.id, ord, z: root.z, x: 0, y: 0, w: 0, h: 0, text: T(o, "tpl.idea", "Idea") + " " + (i + 1) }); });
      return out;
    },
    /** @param {TplOpts} o */
    retro: o => {
      const out = []; let z = o.z; const nz = () => (z = keyBetween(z, null));
      const cols = [["well", "Went well", "green"], ["improve", "To improve", "orange"], ["actions", "Actions", "blue"]];
      cols.forEach(([k, label, c], i) => {
        const fx = o.x + i * 340;
        out.push({ id: o.newId(), type: "frame", x: fx, y: o.y, w: 320, h: 460, z: nz(), title: T(o, "tpl." + k, label), fo: nz() });
        out.push({ id: o.newId(), type: "sticky", x: fx + 20, y: o.y + 50, w: 280, h: 120, z: nz(), text: "", style: { fill: c } });
      });
      return out;
    },
  };
  /** A template's elements at (o.x, o.y) above o.z. @param {string} name @param {TplOpts} o */
  const template = (name, o) => (own(TEMPLATES, name) ? TEMPLATES[/** @type {keyof typeof TEMPLATES} */ (name)](o) : []);

  /* ---------- PDF of JPEG pages (canvas export) ---------- */
  /**
   * A PDF 1.4 with one page per entry: a JPEG (DCTDecode) filling the page and, when given, a title in Helvetica at the top
   * (WinAnsi; other characters become "?"), so the file is searchable by frame title.
   * @param {{jpeg: Uint8Array, px: number, py: number, w: number, h: number, title?: string}[]} pages px/py: image pixels, w/h: page points
   * @returns {Uint8Array}
   */
  function pdf(pages) {
    const enc = (/** @type {string} */ s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
    const chunks = []; let len = 0; const offs = [];
    const push = (/** @type {Uint8Array} */ b) => { chunks.push(b); len += b.length; };
    const text = (/** @type {string} */ s) => push(enc(s));
    const pdfStr = (/** @type {string} */ s) => "(" + String(s).replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&").slice(0, 200) + ")";
    text("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    const n = pages.length; // objects: 1 catalog, 2 pages, 3 font, then per page: page, content, image
    const obj = (/** @type {number} */ id, /** @type {string} */ body) => { offs[id] = len; text(id + " 0 obj\n" + body + "\nendobj\n"); };
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [" + pages.map((_, i) => (4 + i * 3) + " 0 R").join(" ") + "] /Count " + n + " >>");
    obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    pages.forEach((p, i) => {
      const pid = 4 + i * 3, cid = pid + 1, iid = pid + 2;
      const W = Math.max(1, Math.round(p.w)), H = Math.max(1, Math.round(p.h)); const head = p.title ? 28 : 0;
      obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H + head}] /Resources << /XObject << /Im${i} ${iid} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${cid} 0 R >>`);
      const content = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q` + (p.title ? `\nBT /F1 14 Tf 12 ${H + 9} Td ${pdfStr(p.title)} Tj ET` : "");
      obj(cid, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      offs[iid] = len; text(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(p.px)} /Height ${Math.round(p.py)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg); text("\nendstream\nendobj\n");
    });
    const total = 4 + n * 3; const xref = len;
    let x = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, "0") + " 00000 n \n";
    text(x + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    const out = new Uint8Array(len); let o = 0; chunks.forEach(c => { out.set(c, o); o += c.length; });
    return out;
  }

  return { TYPES, SHAPES, MODES, ARROWS, LAYOUTS, DASHES, FONTS, ALIGNS, PALETTE, MAX_ELEMENTS, MAX_POINTS, MAX_BOARD_POINTS, MAX_TEXT, MAX_MD, MAX_TITLE, MAX_COORD, MAX_SIZE, MAX_KEY, ID_RE,
    validateElement, validateBoard, validatePage, usable, keyBetween, keysAfter, spread, sortByZ, topZ, cmpZ, frames, framesToSlides, centreIn,
    mindChildren, subtree, toOutline, fromOutline, remap, TEMPLATES, template, pdf };
})();
if (typeof module === "object" && module) module.exports = TrellisEdgeless;
