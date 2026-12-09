// @ts-check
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
"use strict";
const TrellisInbound = (() => {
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
  class Reject { /** @param {string} code @param {string} path */ constructor(code, path) { this.code = code; this.path = path; } }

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

  /** @param {any} v @param {any} spec @param {any} [opts] */
  function check(v, spec, opts) {
    const o = Object.assign({}, DEF, opts || {});
    const st = { nodes: 0, chars: 0 };
    /** @param {any} x @param {any} s @param {string} p @param {number} d @returns {any} */
    const walk = (x, s, p, d) => {
      s = norm(s);
      if (!s || !s.type) throw new Reject("spec", p);
      if (d > o.maxDepth) throw new Reject("depth", p);
      if (++st.nodes > o.maxNodes) throw new Reject("nodes", p);
      if (x === null && s.nullable) return null;
      if (typeof x === "string" && (st.chars += x.length) > o.maxChars) throw new Reject("size", p);
      const t = s.type;
      switch (t) {
        case "text": { const r = text(x, s); if (r === null) throw new Reject("text", p); return r; }
        case "id": { const r = id(x, s); if (r === null) throw new Reject("id", p); return r; }
        case "url": { const r = url(x, s); if (!r) throw new Reject("url", p); return r; }
        case "number": case "integer": {
          if (typeof x !== "number" || !Number.isFinite(x) || (t === "integer" && !Number.isSafeInteger(x))) throw new Reject("type", p);
          if ((s.min !== undefined && x < s.min) || (s.max !== undefined && x > s.max)) throw new Reject("range", p);
          return x;
        }
        case "boolean": if (typeof x !== "boolean") throw new Reject("type", p); return x;
        case "null": if (x !== null) throw new Reject("type", p); return null;
        case "literal": if (x !== s.value) throw new Reject("literal", p); return x;
        case "enum": if (s.values.indexOf(x) < 0) throw new Reject("enum", p); return x;
        case "bytes": {
          const b = x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : null;
          if (!b || b.byteLength > (s.max || 1048576) || (s.min !== undefined && b.byteLength < s.min)) throw new Reject("bytes", p);
          return b;
        }
        case "custom": { let r = false; try { r = !!s.test(x); } catch (e) { r = false; } if (!r) throw new Reject("custom", p); return x; }
        case "oneOf": {
          for (const alt of s.of) { const save = st.nodes, saveC = st.chars; try { return walk(x, alt, p, d); } catch (e) { if (!(e instanceof Reject)) throw e; st.nodes = save; st.chars = saveC; } }
          throw new Reject("oneOf", p);
        }
        case "array": {
          if (!Array.isArray(x)) throw new Reject("type", p);
          if (x.length > (s.max === undefined ? 10000 : s.max) || (s.min !== undefined && x.length < s.min)) throw new Reject("length", p);
          const out = new Array(x.length); for (let i = 0; i < x.length; i++) out[i] = walk(x[i], s.items || "any", p + "[" + i + "]", d + 1);
          return out;
        }
        case "object": case "map": {
          if (!plain(x)) throw new Reject("type", p);
          const ks = Object.keys(x); if (ks.length > (s.maxKeys || (t === "map" ? 10000 : 256))) throw new Reject("keys", p);
          /** @type {any} */ const out = {};
          for (const k of ks) {
            const kp = p ? p + "." + k : k;
            if (UNSAFE(k)) { if (o.unsafeKeys === "drop") continue; throw new Reject("proto", kp); }
            if (t === "map") {
              const kk = walk(k, s.key || { type: "text", max: 256 }, kp, d + 1);
              out[kk] = walk(x[k], s.values || "any", kp, d + 1); continue;
            }
            if (s.keys && Object.hasOwn(s.keys, k)) { const ksp = norm(s.keys[k]); if (x[k] === undefined && ksp.optional) continue; out[k] = walk(x[k], ksp, kp, d + 1); continue; }
            if (s.extra === "drop") continue;
            if (s.extra === "allow") { if (CTRL1.test(k) || k.length > 256) throw new Reject("key", kp); out[k] = walk(x[k], s.extraValues || "any", kp, d + 1); continue; }
            throw new Reject("unknown", kp);
          }
          if (s.keys) for (const k of Object.keys(s.keys)) { const ksp = norm(s.keys[k]); if (!ksp.optional && !Object.hasOwn(out, k)) throw new Reject("required", p ? p + "." + k : k); }
          return out;
        }
        case "any": return any(x, p, d);
        default: throw new Reject("spec", p);
      }
    };
    /** Walk an unshaped value: JSON-like types only, depth / nodes / chars capped, prototype keys rejected (or dropped in place). @param {any} x @param {string} p @param {number} d @returns {any} */
    const any = (x, p, d) => {
      if (d > o.maxDepth) throw new Reject("depth", p);
      if (x === null || typeof x === "boolean") return x;
      if (typeof x === "number") { if (!Number.isFinite(x)) throw new Reject("type", p); return x; }
      if (typeof x === "string") { if (SURR.test(x) || x.indexOf("\u0000") >= 0) throw new Reject("text", p); return x; }
      if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) { if (++st.nodes > o.maxNodes) throw new Reject("nodes", p); const y = x[i]; if (typeof y === "string" && (st.chars += y.length) > o.maxChars) throw new Reject("size", p); any(y, p + "[" + i + "]", d + 1); } return x; }
      if (!plain(x)) throw new Reject("type", p);
      for (const k of Object.keys(x)) {
        if (UNSAFE(k)) { if (o.unsafeKeys === "drop") { delete x[k]; continue; } throw new Reject("proto", p ? p + "." + k : k); }
        if (++st.nodes > o.maxNodes) throw new Reject("nodes", p);
        const y = x[k]; if (typeof y === "string" && (st.chars += y.length) > o.maxChars) throw new Reject("size", p);
        any(y, p ? p + "." + k : k, d + 1);
      }
      return x;
    };
    try { return { ok: true, value: walk(v, spec, "", 0) }; } catch (e) {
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
  /** A listener that hands fn only the validated value. @param {string} family @param {any} spec @param {(v: any, e: any) => any} fn @param {(e: any) => any} [pick] */
  function guard(family, spec, fn, pick) {
    return (/** @type {any} */ e) => { let raw; try { raw = pick ? pick(e) : e && e.data; } catch (x) { rejected(family, "error", ""); return undefined; } const v = accept(family, raw, spec); return v === undefined ? undefined : fn(v, e); };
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
  // @ts-ignore: a page global (lib/sync-merge.js loads first), required in Node
  const safeJSON = () => (typeof TrellisSyncMerge === "object" && TrellisSyncMerge ? TrellisSyncMerge.safeJSON : typeof require === "function" ? require("./sync-merge.js").safeJSON : null);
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

  const API = {
    check, accept, must, guard, json, url, text, id, origin, message, route, deepLink, fileMeta, fileText, dragId, pasteText, define, spec, load, UNSAFE, UNSAFE_KEYS, optText,
    stats: () => Object.assign({}, counts), recent: () => ring.slice(),
    onReject: (/** @type {any} */ fn) => { hook = typeof fn === "function" ? fn : null; },
    /** Reset the counters (tests). */ reset: () => { Object.keys(counts).forEach(k => delete counts[k]); ring.length = 0; },
  };
  return Object.freeze(API);
})();
if (typeof module === "object" && module) module.exports = TrellisInbound;
