/* Trellis inbound boundary (docs/SECURITY-MODEL.md "Client inbound boundary"; CONTRACT.md "Inbound boundary"). One shared,
 * declarative validator for every input the client receives from outside its own code: deep links and OAuth redirects,
 * native shell events, postMessage / service-worker / BroadcastChannel / storage events, push payloads, the share target,
 * imported files, sync and live-channel answers, AI and integration replies, and the address's #hash. Pure: no I/O and no
 * globals besides its own name and the page's safe JSON parser (lib/sync-merge.js, required in Node). A classic script in
 * the page (index.html, start-up), in the service worker (scripts/build-web.js SW_IMPORTS) and a CommonJS module in Node.
 *
 * Rule: allow-list, reject by default, fail closed. A value either matches its shape exactly or is rejected whole; the
 * handler behind the boundary only ever sees the cleaned copy (objects are rebuilt from the keys the shape names, so
 * getters, prototypes and unknown keys never cross).
 *
 *   TrellisInbound.check(value, spec, opts?) → {ok: true, value} | {ok: false, code, path}
 *   accept(family, value, spec, opts?) → the clean value, or undefined (the rejection is counted under family)
 *   must(family, value, spec, opts?) → the clean value; throws {code: "bad_input", message, path} when rejected
 *   guard(family, spec, fn, pick?) → listener (event) => fn(clean, event) when pick(event) (default event.data) passes
 *   json(family, text, spec, opts?) → safe-parsed JSON (size / depth capped; any __proto__ / constructor / prototype key
 *     rejects the whole text) checked against spec, or undefined
 *   answer(family, response, spec?, opts?) → promise of a fetched answer's JSON, checked the same way, or null
 *   url(u, opts?) → normalised href or "" (opts: schemes [default https:], origins, hosts, base, loopbackHttp, max, credentials)
 *   text(s, opts?) / id(s, opts?) → the clean string, or null; origin(u) → "scheme://host[:port]" or ""
 *   message(e, {origins?, source?}) → e.data when the event comes from an allowed origin / window, else undefined
 *   route(s) → a view route from location.hash / a link (ASCII route characters, ≤ 512) or null
 *   deepLink(raw, family?) → {action, params} for a trellis:// / web+trellis: link (keys allow-listed by pattern, no
 *     duplicates, ids checked, sizes capped) or null
 *   fileMeta(family, file, opts?) / fileText(family, file, opts?) → a file's checked metadata / its text (size capped;
 *     NUL or binary content refused; fileText throws {code: "bad_input"})
 *   dragId(event, types?) → a dropped record id or null; pasteText(event, opts?) → pasted text, "" or null (refused)
 *   optText(max, multiline?) → {type: "text", max, multiline, optional: true, nullable: true} (a shape helper)
 *   define(name, spec) / spec(name) / load() → named shapes; heavy ones live in lib/inbound-schemas.js (load() fetches it once)
 *   stats() → {family: rejected count}; recent() → the last 32 rejections [{family, code, path, at}] (no values: privacy)
 *
 * Spec: a type name ("text", "id", …) or {type, optional?, nullable?, …}:
 *   text {max=4096, min, multiline, pattern, enum, nfc}: a string with no NUL / C0 / DEL control characters (tab, LF, CR
 *     allowed when multiline) and no unpaired surrogates
 *   id {max=128, pattern=/^[A-Za-z0-9_.:@+-]+$/}: NFC-normalised, never __proto__ / constructor / prototype, no bidi controls
 *   number / integer {min, max}: finite (integer: safe integer); boolean; null; literal {value}; enum {values}
 *   url {schemes, origins, hosts, base, loopbackHttp, max}: as url() above, giving the normalised href
 *   bytes {max}: Uint8Array or ArrayBuffer (given as Uint8Array)
 *   array {items, min, max}; object {keys: {k: spec}, extra: "reject" (default) | "drop" | "allow", maxKeys}
 *   map {key: spec (default id-like text ≤ 256), values: spec, maxKeys}; oneOf {of: [spec]}; custom {test(v) → bool}
 *   any {}: any JSON-like value, still walked for depth, node count, string budget and prototype keys (returned as is)
 * opts: {maxDepth=32, maxNodes=100000, maxChars=16 MiB (all strings together), unsafeKeys: "reject" | "drop"}. */
import SyncMerge from "./sync-merge.js";
const UNSAFE_KEYS = Object.freeze(["__proto__", "constructor", "prototype"]); // never a key of anything that crosses
const UNSAFE = (/** @type {string} */ k) => UNSAFE_KEYS.indexOf(k) >= 0;
const CTRL1 = /[\u0000-\u001f\u007f]/; // eslint-disable-line no-control-regex
const CTRLM = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/; // eslint-disable-line no-control-regex
const SURR = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/;
const NUL = /\u0000/; // eslint-disable-line no-control-regex
const BIDI = /[‎‏‪-‮⁦-⁩]/;
const ID_RE = /^[A-Za-z0-9_.:@+-]+$/;
const DEF = { maxDepth: 32, maxNodes: 100000, maxChars: 16 * 1048576, unsafeKeys: "reject" };
// a plain object of any realm (a vm context, a structured clone): its prototype is null or some realm's Object.prototype
const plain = (/** @type {any} */ o) => { if (!o || typeof o !== "object" || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === null || (Object.getPrototypeOf(p) === null && Object.prototype.toString.call(o) === "[object Object]"); };
class Reject {
  /** @param {string} code @param {string} path */
  constructor(code, path) { this.code = code; this.path = path; } }

/** A clean string or null. @param {any} s @param {any} [o] */
function text(s, o) {
  o = o || {};
  if (typeof s !== "string") return null;
  if (o.nfc) s = s.normalize("NFC");
  const max = o.max === undefined ? 4096 : o.max;
  if (s.length > max || (o.min !== undefined && s.length < o.min)) return null;
  if ((o.controls === "nul" ? NUL : o.multiline ? CTRLM : CTRL1).test(s) || SURR.test(s)) return null;
  if (o.pattern && !o.pattern.test(s)) return null;
  if (o.enum && o.enum.indexOf(s) < 0) return null;
  return s;
}
/** An NFC-normalised id or null. @param {any} s @param {any} [o] */
function id(s, o) {
  o = o || {};
  if (typeof s !== "string") return null;
  const n = s.normalize("NFC");
  if (!n || n.length > (o.max || 128) || UNSAFE(n) || BIDI.test(n) || CTRL1.test(n) || SURR.test(n) || !(o.pattern || ID_RE).test(n)) return null;
  return n;
}
const LOOP = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i;
/** A normalised href or "". @param {any} u @param {any} [o] */
function url(u, o) {
  o = o || {};
  if (typeof u !== "string" || !u || u.length > (o.max || 4096) || /[\u0000- \u007f-\u009f\\]/.test(u.trim()) || SURR.test(u)) return ""; // eslint-disable-line no-control-regex
  let x; try { x = o.base ? new URL(u.trim(), o.base) : new URL(u.trim()); } catch (e) { return ""; }
  const schemes = o.schemes || ["https:"];
  const http = x.protocol === "http:" && o.loopbackHttp && LOOP.test(x.host.replace(/:\d+$/, ""));
  if (schemes.indexOf(x.protocol) < 0 && !http) return "";
  if ((x.username || x.password) && !o.credentials) return "";
  if (o.origins && o.origins.indexOf(x.origin) < 0) return "";
  if (o.hosts && o.hosts.indexOf(x.hostname.toLowerCase()) < 0) return "";
  return x.href;
}
/** "scheme://host[:port]" of an http(s) address, or "". @param {any} u */
const origin = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.origin : ""; } catch (e) { return ""; } };
/** @param {any} s */
const norm = s => (typeof s === "string" ? { type: s } : s);

/* ---------- the walk ----------
   run: {o: the options, nodes, chars: how many values and string characters were seen so far}. */
/** x, or a rejection when ok is false. @param {boolean} ok @param {any} x @param {string} code @param {string} p */
const need = (ok, x, code, p) => { if (!ok) throw new Reject(code, p); return x; };
/** Count one more value against the limits. @param {string} p @param {any} run */
const node = (p, run) => need(!(++run.nodes > run.o.maxNodes), 0, "nodes", p);
/** Count a string's characters against the budget of all strings together → x. @param {any} x @param {string} p @param {any} run */
const sized = (x, p, run) => need(typeof x !== "string" || !((run.chars += x.length) > run.o.maxChars), x, "size", p);
/** The path of key k below p. @param {string} p @param {string} k */
const at = (p, k) => (p ? p + "." + k : k);
/** Is k a key that never crosses? Then it is left out (unsafeKeys "drop") or the whole value is rejected. @param {string} k @param {string} p @param {any} run */
const dropped = (k, p, run) => UNSAFE(k) && need(run.o.unsafeKeys === "drop", true, "proto", at(p, k));
/** One key of a map: the key and the value each have a shape. @param {any} out @param {any} x @param {string} k @param {any} s @param {string} p @param {number} d @param {any} run */
function mapEntry(out, x, k, s, p, d, run) {
  const key = walk(k, s.key || { type: "text", max: 256 }, p, d, run);
  out[key] = walk(x[k], s.values || "any", p, d, run);
}
/** One key of an object: a named one by its shape, another by the spec's extra rule. @param {any} out @param {any} x @param {string} k @param {any} s @param {string} p @param {number} d @param {any} run */
function objectEntry(out, x, k, s, p, d, run) {
  if (s.keys && Object.hasOwn(s.keys, k)) { const ks = norm(s.keys[k]); if (!(x[k] === undefined && ks.optional)) out[k] = walk(x[k], ks, p, d, run); return; }
  if (s.extra === "drop") return;
  need(s.extra === "allow", 0, "unknown", p);
  need(!CTRL1.test(k) && k.length <= 256, 0, "key", p); out[k] = walk(x[k], s.extraValues || "any", p, d, run);
}
/** An object or a map, rebuilt from the keys its shape takes; then every key it must have. @param {any} x @param {any} s @param {string} p @param {number} d @param {any} run */
function record(x, s, p, d, run) {
  const map = s.type === "map", entry = map ? mapEntry : objectEntry;
  need(plain(x), 0, "type", p);
  const ks = Object.keys(x); need(!(ks.length > (s.maxKeys || (map ? 10000 : 256))), 0, "keys", p);
  /** @type {any} */ const out = {};
  for (const k of ks) if (!dropped(k, p, run)) entry(out, x, k, s, at(p, k), d + 1, run);
  if (s.keys) for (const k of Object.keys(s.keys)) if (!norm(s.keys[k]).optional && !Object.hasOwn(out, k)) throw new Reject("required", at(p, k));
  return out;
}
/** @param {any} x @param {any} s @param {string} p */
function number(x, s, p) {
  need(typeof x === "number" && Number.isFinite(x) && (s.type !== "integer" || Number.isSafeInteger(x)), 0, "type", p);
  return need(!((s.min !== undefined && x < s.min) || (s.max !== undefined && x > s.max)), x, "range", p);
}
/** @param {any} x @param {any} s @param {string} p */
function bytes(x, s, p) {
  const b = x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : null;
  if (!b || b.byteLength > (s.max || 1048576) || (s.min !== undefined && b.byteLength < s.min)) throw new Reject("bytes", p);
  return b;
}
/** The first alternative that takes x; what a refused one counted is given back. @param {any} x @param {any} s @param {string} p @param {number} d @param {any} run */
function oneOf(x, s, p, d, run) {
  for (const alt of s.of) { const { nodes, chars } = run; try { return walk(x, alt, p, d, run); } catch (e) { if (!(e instanceof Reject)) throw e; run.nodes = nodes; run.chars = chars; } }
  throw new Reject("oneOf", p);
}
/** @param {any} x @param {any} s @param {string} p @param {number} d @param {any} run */
function array(x, s, p, d, run) {
  need(Array.isArray(x), 0, "type", p);
  need(!(x.length > (s.max === undefined ? 10000 : s.max) || (s.min !== undefined && x.length < s.min)), 0, "length", p);
  const out = new Array(x.length); for (let i = 0; i < x.length; i++) out[i] = walk(x[i], s.items || "any", p + "[" + i + "]", d + 1, run);
  return out;
}
/** @param {any} x @param {any} s @param {string} p */
function custom(x, s, p) { let r = false; try { r = !!s.test(x); } catch (e) { r = false; } return need(r, x, "custom", p); }
/** One member of an unshaped value, counted. @param {any} x @param {any} k @param {string} p @param {any} run */
const member = (x, k, p, run) => { node(p, run); return sized(x[k], p, run); };
/** Walk an unshaped value: JSON-like types only, depth / nodes / chars capped, prototype keys rejected (or dropped in place). @param {any} x @param {any} s @param {string} p @param {number} d @param {any} run @returns {any} */
function any(x, s, p, d, run) {
  need(!(d > run.o.maxDepth), 0, "depth", p);
  if (x === null || typeof x === "boolean") return x;
  if (typeof x === "number") return need(Number.isFinite(x), x, "type", p);
  if (typeof x === "string") return need(!SURR.test(x) && x.indexOf("\u0000") < 0, x, "text", p);
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) any(member(x, i, p, run), s, p + "[" + i + "]", d + 1, run); return x; }
  need(plain(x), 0, "type", p);
  for (const k of Object.keys(x)) { if (dropped(k, p, run)) delete x[k]; else any(member(x, k, p, run), s, at(p, k), d + 1, run); }
  return x;
}
/** Spec type → its check: (value, spec, path, depth, run) → the clean value, or a Reject. A Map: only these names, exactly. @type {Map<any, (x: any, s: any, p: string, d: number, run: any) => any>} */
const TYPES = new Map(Object.entries({
  text: (x, s, p) => { const r = text(x, s); return need(r !== null, r, "text", p); },
  id: (x, s, p) => { const r = id(x, s); return need(r !== null, r, "id", p); },
  url: (x, s, p) => { const r = url(x, s); return need(!!r, r, "url", p); },
  number, integer: number,
  boolean: (x, s, p) => need(typeof x === "boolean", x, "type", p),
  null: (x, s, p) => need(x === null, x, "type", p),
  literal: (x, s, p) => need(x === s.value, x, "literal", p),
  enum: (x, s, p) => need(!(s.values.indexOf(x) < 0), x, "enum", p),
  bytes, custom, oneOf, array, object: record, map: record, any,
}));
/** Check x against spec s: depth, node count and string budget first, then the type's own check. @param {any} x @param {any} s @param {string} p @param {number} d @param {any} run @returns {any} */
function walk(x, s, p, d, run) {
  s = norm(s);
  need(s && s.type, 0, "spec", p);
  need(!(d > run.o.maxDepth), 0, "depth", p);
  node(p, run);
  if (x === null && s.nullable) return null;
  sized(x, p, run);
  const type = TYPES.get(s.type); if (!type) throw new Reject("spec", p);
  return type(x, s, p, d, run);
}
/** @param {any} v @param {any} spec @param {any} [opts] */
function check(v, spec, opts) {
  const run = { o: Object.assign({}, DEF, opts || {}), nodes: 0, chars: 0 };
  try { return { ok: true, value: walk(v, spec, "", 0, run) }; } catch (e) {
    if (e instanceof Reject) return { ok: false, code: e.code, path: e.path };
    return { ok: false, code: "error", path: "" }; // a throwing getter or a cyclic value: rejected, never half-accepted
  }
}

/* ---------- rejection accounting (no values kept: they may be private or hostile) ---------- */
/** @type {Record<string, number>} */ const counts = Object.create(null);
/** @type {any[]} */ const ring = [];
/** @type {any} */ let hook = null;
/** @param {string} family @param {string} code @param {string} path */
function rejected(family, code, path) {
  const f = String(family || "unknown").slice(0, 64); counts[f] = (counts[f] || 0) + 1;
  ring.push({ family: f, code, path: String(path || "").slice(0, 128), at: Date.now() }); if (ring.length > 32) ring.shift();
  if (hook) { try { hook(f, code, path); } catch (e) { /* a broken hook never lets the value through */ } }
}
/** @param {string} family @param {any} v @param {any} spec @param {any} [opts] */
function accept(family, v, spec, opts) { const r = check(v, spec, opts); if (r.ok) return r.value; rejected(family, r.code || "", r.path || ""); return undefined; }
/** @param {string} family @param {any} v @param {any} spec @param {any} [opts] */
function must(family, v, spec, opts) {
  const r = check(v, spec, opts); if (r.ok) return r.value;
  rejected(family, r.code || "", r.path || "");
  throw { code: "bad_input", message: "Trellis refused data it received (" + family + (r.path ? ": " + r.path : "") + ").", path: r.path, reason: r.code };
}
/* Who may send on each channel. "page": a page of this app, to its service worker; "worker": this app's service worker, to
   its pages (other apps can share the origin on a shared host, so the folder counts too); "tab": a page of this origin (a
   BroadcastChannel reaches no other, and names no sender: what it says is acted on only as far as its listener explains);
   "shell": the desktop or phone shell (desktop/src-tauri/capabilities says which window may emit). A channel that is not
   listed takes nothing. Every channel and its senders: docs/SECURITY-MODEL.md "Known senders". */
/** @type {Record<string, string>} */
const SENDERS = { "sw.message": "page", "sw.control": "page", "sw.pwa": "worker", "sw.openTask": "worker", "bc.changes": "tab", "bc.lock": "tab", "bc.atrest": "tab", "bc.trello": "tab",
  "native.capture": "shell", "native.activity": "shell", "native.deeplink": "shell", "native.oauth": "shell" };
/** Whether the event e of a channel comes from its known sender. @param {string} family @param {any} e */
function known(family, e) {
  const G = /** @type {any} */ (globalThis), who = Object.hasOwn(SENDERS, family) ? SENDERS[family] : "";
  if (who === "shell") return true;
  if (who === "tab") return !!e && (e.origin === G.location.origin || (G.location.protocol === "file:" && /^(?:null|file:\/\/)$/.test(e.origin)));
  const s = who && e && e.source, u = s && (who === "page" ? s.url : s.scriptURL);
  return typeof u === "string" && u.startsWith(new URL(".", G.registration ? G.registration.scope : G.document.baseURI).href);
}
/** A listener that hands fn only the validated value, and only from the channel's known sender (SENDERS). @param {string} family @param {any} spec @param {(v: any, e: any) => any} fn @param {(e: any) => any} [pick] */
function guard(family, spec, fn, pick) {
  return (/** @type {any} */ e) => { let raw; try { if (!known(family, e)) { rejected(family, "sender", ""); return undefined; } raw = pick ? pick(e) : e && e.data; } catch (x) { rejected(family, "error", ""); return undefined; } const v = accept(family, raw, spec); return v === undefined ? undefined : fn(v, e); };
}
/** e.data when e comes from an allowed origin (opts.origins) and window (opts.source), else undefined. @param {any} e @param {any} [opts] */
function message(e, opts) {
  opts = opts || {};
  if (!e) return undefined;
  if (opts.source !== undefined && e.source !== opts.source) return undefined;
  if (opts.origins && opts.origins.indexOf(e.origin) < 0) return undefined;
  return e.data;
}
/** @returns {any} */
// null where lib/sync-merge.js is not loaded: the service worker imports this file alone (scripts/build-web.js SW_IMPORTS)
const safeJSON = () => (SyncMerge ? SyncMerge.safeJSON : null);
/** @param {string} family @param {any} t @param {any} spec @param {any} [opts] */
function json(family, t, spec, opts) {
  opts = opts || {};
  const SJ = safeJSON(); if (!SJ) { rejected(family, "no_parser", ""); return undefined; }
  if (typeof t !== "string" || t.length > (opts.maxBytes || 16777216) || t.indexOf("\u0000") >= 0) { rejected(family, "json", ""); return undefined; }
  const r = SJ.parse(t, { maxBytes: opts.maxBytes || 16777216, maxDepth: opts.maxDepth || DEF.maxDepth });
  if (!r.ok) { rejected(family, "json", ""); return undefined; }
  if (r.dropped && r.dropped.length && opts.unsafeKeys !== "drop") { rejected(family, "proto", r.dropped[0]); return undefined; }
  return accept(family, r.value, spec, opts);
}

/** The JSON body of a fetched answer: read as text, then json() (16 MiB, depth 64, no prototype keys; spec: by default any plain
 *  JSON, for callers that check each field they use) → the value, or null when it is none of that (also when the connection broke).
 *  opts.must: throw {code: "bad_reply"} instead, where an unreadable answer must not pass for an empty one (a list of files).
 *  Every answer from a server or service goes through this; r.json() would take any size, depth and key.
 *  @param {string} family @param {any} r the Response @param {any} [spec] @param {any} [opts] @returns {Promise<any>} */
async function answer(family, r, spec, opts) {
  let t; try { t = await r.text(); } catch (e) { t = ""; }
  const v = json(family, t, spec || { type: "any" }, Object.assign({ maxDepth: 64, maxNodes: 1e6 }, opts)) ?? null;
  if (v === null && opts && opts.must) throw Object.assign(new Error("The answer could not be read."), { code: "bad_reply" });
  return v;
}

/* ---------- files the user imports, drops or pastes in ---------- */
const FILE_MAX = 64 * 1048576;
/** A file's metadata as {name, size, type} when it is within limits (name ≤ 1024 characters of text, size ≤ opts.max,
 *  default 64 MB; opts.ext: a pattern the name must match), else undefined (counted under family). @param {string} family @param {any} f @param {any} [opts] */
function fileMeta(family, f, opts) {
  opts = opts || {};
  if (!f || typeof f !== "object") { rejected(family, "type", ""); return undefined; }
  const m = accept(family, { name: String(f.name == null ? "" : f.name), size: f.size, type: String(f.type || "") }, { type: "object", keys: { name: { type: "text", max: 1024, pattern: opts.ext }, size: { type: "integer", min: 0, max: opts.max || FILE_MAX }, type: { type: "text", max: 256 } } });
  return m;
}
/** A file's text when the file is within limits (fileMeta) and its text holds no NUL and no unpaired surrogate (a binary
 *  file read as text); other control characters stay: file formats carry them as data, and what is made from the text is
 *  checked again where it is stored or shown. Throws {code: "bad_input", message} otherwise. @param {string} family @param {any} f @param {any} [opts] */
async function fileText(family, f, opts) {
  const m = fileMeta(family, f, opts);
  if (!m) throw { code: "bad_input", message: "Trellis refused this file: it is too large or its name is not plain text." };
  const t = await f.text();
  if (text(t, { max: Math.max(opts && opts.max || FILE_MAX, 1), controls: "nul" }) === null) { rejected(family, "text", m.name.slice(0, 64)); throw { code: "bad_input", message: "Trellis refused " + m.name + ": it isn't a text file." }; }
  return t;
}

/** The record id a drop carries (the first non-empty of types, default the app's own task type then text/plain), checked as
 *  id(); null when there is none or it is not an id (another app can drop any text). @param {any} e @param {string[]} [types] */
function dragId(e, types) {
  for (const t of types || ["application/x-trellis-task", "text/plain"]) {
    let v = ""; try { v = e && e.dataTransfer ? e.dataTransfer.getData(t) : ""; } catch (x) { v = ""; }
    if (v) { const r = id(v, { max: 256 }); if (r === null) rejected("drop", "id", t); return r; }
  }
  return null;
}
/** Pasted text (clipboardData, type text/plain by default) within opts.max (default 1 MB) and with no NUL / unpaired
 *  surrogate: "" when there is none, null when it is refused. @param {any} e @param {any} [o] */
function pasteText(e, o) {
  o = o || {};
  let t = ""; try { t = e && e.clipboardData ? e.clipboardData.getData(o.type || "text/plain") : ""; } catch (x) { t = ""; }
  if (!t) return "";
  const r = text(t, { max: o.max || 1048576, controls: "nul" }); if (r === null) rejected("paste", "text", o.type || "text/plain");
  return r;
}

/* ---------- shared start-up shapes: the address's route and trellis:// links ---------- */
// A route from location.hash (already percent-encoded by the browser): ASCII, no quotes, angle brackets, spaces or backslash.
const ROUTE_RE = /^[A-Za-z0-9_%@.:+~!$*,;=&()/-]*$/;
/** A view route (#hash without the #, or a link's route parameter), or null. @param {any} s */
const route = s => { if (typeof s !== "string") return null; if (s.charAt(0) === "#") s = s.slice(1); return s.length <= 512 && ROUTE_RE.test(s) ? s : null; };
const LINK_RE = /^(?:web\+)?trellis:(?:\/\/)?([a-z-]{0,40})\/?(?:\?([^#]*))?$/i;
const PARAM_KEY = /^[a-z][a-z0-9_-]{0,40}$/i;
const LINK_IDS = ["id", "list-id", "area-id"];
/** Parse and check a trellis:// or web+trellis: link: {action, params} with params a plain {key: string} map (keys
 *  [a-z][a-z0-9_-]{0,40}, each at most once; ids NFC; route checked as route(); data ≤ 256 KB; other values ≤ 64 KB, text
 *  with line breaks allowed), or null when the link is malformed in any way. js/platform/platform.js calls it before
 *  anything acts on a native deep link; js/core/url-scheme.js can call it for ?link= too. @param {any} raw @param {string} [family] */
function deepLink(raw, family) {
  const f = family || "deeplink";
  const s = text(raw, { max: 300000 }); if (s === null) { rejected(f, "text", ""); return null; }
  const m = LINK_RE.exec(s.trim()); if (!m) { rejected(f, "scheme", ""); return null; }
  /** @type {Record<string, string>} */ const params = Object.create(null);
  let bad = "";
  try {
    new URLSearchParams(m[2] || "").forEach((v, k) => {
      if (bad) return;
      if (!PARAM_KEY.test(k) || UNSAFE(k)) { bad = "key"; return; }
      if (Object.hasOwn(params, k)) { bad = "duplicate"; return; } // two values for one key: ambiguous, so refused
      const isId = LINK_IDS.indexOf(k) >= 0;
      const c = isId ? (v === "" ? "" : id(v, { max: 256 })) : k === "route" ? route(v) : text(v, { max: k === "data" ? 262144 : 65536, multiline: true });
      if (c === null) { bad = k; return; }
      params[k] = c;
    });
  } catch (e) { bad = "parse"; }
  if (bad) { rejected(f, "param", bad); return null; }
  return { action: (m[1] || "add").toLowerCase(), params: Object.assign({}, params) };
}

/* ---------- named shapes ---------- */
/** @type {Record<string, any>} */ const named = Object.create(null);
/** @param {string} name @param {any} spec */
const define = (name, spec) => { named[name] = spec; return spec; };
/** @param {string} name */
const spec = name => { if (!Object.hasOwn(named, name)) throw new Error("No inbound shape named " + name); return named[name]; };
/** @type {Promise<any> | null} */ let loading = null;
/** Load lib/inbound-schemas.js once (lzSrc in the page, require in Node); resolves with the API. A failed load rejects (callers fail closed). */
function load() {
  if (Object.hasOwn(named, "__schemas")) return Promise.resolve(API);
  if (loading) return loading;
  // lzSrc is a top-level const of js/core/ui-base.js (the shared script scope, not a property of the global object)
  if (typeof lzSrc === "function") loading = lzSrc("lib/inbound-schemas.js").then(() => API, (/** @type {any} */ e) => { loading = null; throw e; }); // eslint-disable-line no-undef
  // @ts-ignore: Node only
  else if (typeof require === "function") { require("./inbound-schemas.js"); loading = Promise.resolve(API); }
  else loading = Promise.reject(new Error("inbound shapes unavailable"));
  return loading;
}

/** An optional, nullable text spec of at most max characters (multiline: tab / LF / CR allowed). @param {number} max @param {boolean} [multiline] */
const optText = (max, multiline) => ({ type: "text", max, multiline: !!multiline, optional: true, nullable: true });

const stats = () => Object.assign({}, counts), recent = () => ring.slice();
const onReject = (/** @type {any} */ fn) => { hook = typeof fn === "function" ? fn : null; };
/** Reset the counters (tests). */
const reset = () => { Object.keys(counts).forEach(k => delete counts[k]); ring.length = 0; };

const API = {
  check, accept, must, guard, SENDERS, json, answer, url, text, id, origin, message, route, deepLink, fileMeta, fileText, dragId, pasteText, define, spec, load, UNSAFE, UNSAFE_KEYS, optText,
  stats, recent, onReject, reset,
};
export { check, accept, must, guard, SENDERS, json, answer, url, text, id, origin, message, route, deepLink, fileMeta, fileText, dragId, pasteText, define, spec, load, UNSAFE, UNSAFE_KEYS, optText, stats, recent, onReject, reset };
export default Object.freeze(API);
