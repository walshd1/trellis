// Generated from app/src/lib/inbound.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisInbound = (() => {
const SyncMerge = typeof TrellisSyncMerge !== "undefined" ? TrellisSyncMerge : typeof require === "function" ? require("./sync-merge.js") : undefined;
const UNSAFE_KEYS = Object.freeze(["__proto__", "constructor", "prototype"]);
const UNSAFE = ( k) => UNSAFE_KEYS.indexOf(k) >= 0;
const CTRL1 = /[\u0000-\u001f\u007f]/;
const CTRLM = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SURR = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/;
const NUL = /\u0000/;
const BIDI = /[‎‏‪-‮⁦-⁩]/;
const ID_RE = /^[A-Za-z0-9_.:@+-]+$/;
const DEF = { maxDepth: 32, maxNodes: 100000, maxChars: 16 * 1048576, unsafeKeys: "reject" };
const plain = ( o) => { if (!o || typeof o !== "object" || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === null || (Object.getPrototypeOf(p) === null && Object.prototype.toString.call(o) === "[object Object]"); };
class Reject {
  constructor(code, path) { this.code = code; this.path = path; } }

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
function id(s, o) {
  o = o || {};
  if (typeof s !== "string") return null;
  const n = s.normalize("NFC");
  if (!n || n.length > (o.max || 128) || UNSAFE(n) || BIDI.test(n) || CTRL1.test(n) || SURR.test(n) || !(o.pattern || ID_RE).test(n)) return null;
  return n;
}
const LOOP = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i;
function url(u, o) {
  o = o || {};
  if (typeof u !== "string" || !u || u.length > (o.max || 4096) || /[\u0000- \u007f-\u009f\\]/.test(u.trim()) || SURR.test(u)) return "";
  let x; try { x = o.base ? new URL(u.trim(), o.base) : new URL(u.trim()); } catch (e) { return ""; }
  const schemes = o.schemes || ["https:"];
  const http = x.protocol === "http:" && o.loopbackHttp && LOOP.test(x.host.replace(/:\d+$/, ""));
  if (schemes.indexOf(x.protocol) < 0 && !http) return "";
  if ((x.username || x.password) && !o.credentials) return "";
  if (o.origins && o.origins.indexOf(x.origin) < 0) return "";
  if (o.hosts && o.hosts.indexOf(x.hostname.toLowerCase()) < 0) return "";
  return x.href;
}
const origin = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.origin : ""; } catch (e) { return ""; } };
const norm = s => (typeof s === "string" ? { type: s } : s);

function check(v, spec, opts) {
  const o = Object.assign({}, DEF, opts || {});
  const st = { nodes: 0, chars: 0 };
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
 const out = {};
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
    return { ok: false, code: "error", path: "" };
  }
}

 const counts = Object.create(null);
 const ring = [];
 let hook = null;
function rejected(family, code, path) {
  const f = String(family || "unknown").slice(0, 64); counts[f] = (counts[f] || 0) + 1;
  ring.push({ family: f, code, path: String(path || "").slice(0, 128), at: Date.now() }); if (ring.length > 32) ring.shift();
  if (hook) { try { hook(f, code, path); } catch (e) { } }
}
function accept(family, v, spec, opts) { const r = check(v, spec, opts); if (r.ok) return r.value; rejected(family, r.code || "", r.path || ""); return undefined; }
function must(family, v, spec, opts) {
  const r = check(v, spec, opts); if (r.ok) return r.value;
  rejected(family, r.code || "", r.path || "");
  throw { code: "bad_input", message: "Trellis refused data it received (" + family + (r.path ? ": " + r.path : "") + ").", path: r.path, reason: r.code };
}
function guard(family, spec, fn, pick) {
  return ( e) => { let raw; try { raw = pick ? pick(e) : e && e.data; } catch (x) { rejected(family, "error", ""); return undefined; } const v = accept(family, raw, spec); return v === undefined ? undefined : fn(v, e); };
}
function message(e, opts) {
  opts = opts || {};
  if (!e) return undefined;
  if (opts.source !== undefined && e.source !== opts.source) return undefined;
  if (opts.origins && opts.origins.indexOf(e.origin) < 0) return undefined;
  return e.data;
}
const safeJSON = () => (SyncMerge ? SyncMerge.safeJSON : null);
function json(family, t, spec, opts) {
  opts = opts || {};
  const SJ = safeJSON(); if (!SJ) { rejected(family, "no_parser", ""); return undefined; }
  if (typeof t !== "string" || t.length > (opts.maxBytes || 16777216) || t.indexOf("\u0000") >= 0) { rejected(family, "json", ""); return undefined; }
  const r = SJ.parse(t, { maxBytes: opts.maxBytes || 16777216, maxDepth: opts.maxDepth || DEF.maxDepth });
  if (!r.ok) { rejected(family, "json", ""); return undefined; }
  if (r.dropped && r.dropped.length && opts.unsafeKeys !== "drop") { rejected(family, "proto", r.dropped[0]); return undefined; }
  return accept(family, r.value, spec, opts);
}

const FILE_MAX = 64 * 1048576;
function fileMeta(family, f, opts) {
  opts = opts || {};
  if (!f || typeof f !== "object") { rejected(family, "type", ""); return undefined; }
  const m = accept(family, { name: String(f.name == null ? "" : f.name), size: f.size, type: String(f.type || "") }, { type: "object", keys: { name: { type: "text", max: 1024, pattern: opts.ext }, size: { type: "integer", min: 0, max: opts.max || FILE_MAX }, type: { type: "text", max: 256 } } });
  return m;
}
async function fileText(family, f, opts) {
  const m = fileMeta(family, f, opts);
  if (!m) throw { code: "bad_input", message: "Trellis refused this file: it is too large or its name is not plain text." };
  const t = await f.text();
  if (text(t, { max: Math.max(opts && opts.max || FILE_MAX, 1), controls: "nul" }) === null) { rejected(family, "text", m.name.slice(0, 64)); throw { code: "bad_input", message: "Trellis refused " + m.name + ": it isn't a text file." }; }
  return t;
}

function dragId(e, types) {
  for (const t of types || ["application/x-trellis-task", "text/plain"]) {
    let v = ""; try { v = e && e.dataTransfer ? e.dataTransfer.getData(t) : ""; } catch (x) { v = ""; }
    if (v) { const r = id(v, { max: 256 }); if (r === null) rejected("drop", "id", t); return r; }
  }
  return null;
}
function pasteText(e, o) {
  o = o || {};
  let t = ""; try { t = e && e.clipboardData ? e.clipboardData.getData(o.type || "text/plain") : ""; } catch (x) { t = ""; }
  if (!t) return "";
  const r = text(t, { max: o.max || 1048576, controls: "nul" }); if (r === null) rejected("paste", "text", o.type || "text/plain");
  return r;
}

const ROUTE_RE = /^[A-Za-z0-9_%@.:+~!$*,;=&()/-]*$/;
const route = s => { if (typeof s !== "string") return null; if (s.charAt(0) === "#") s = s.slice(1); return s.length <= 512 && ROUTE_RE.test(s) ? s : null; };
const LINK_RE = /^(?:web\+)?trellis:(?:\/\/)?([a-z-]{0,40})\/?(?:\?([^#]*))?$/i;
const PARAM_KEY = /^[a-z][a-z0-9_-]{0,40}$/i;
const LINK_IDS = ["id", "list-id", "area-id"];
function deepLink(raw, family) {
  const f = family || "deeplink";
  const s = text(raw, { max: 300000 }); if (s === null) { rejected(f, "text", ""); return null; }
  const m = LINK_RE.exec(s.trim()); if (!m) { rejected(f, "scheme", ""); return null; }
 const params = Object.create(null);
  let bad = "";
  try {
    new URLSearchParams(m[2] || "").forEach((v, k) => {
      if (bad) return;
      if (!PARAM_KEY.test(k) || UNSAFE(k)) { bad = "key"; return; }
      if (Object.hasOwn(params, k)) { bad = "duplicate"; return; }
      const isId = LINK_IDS.indexOf(k) >= 0;
      const c = isId ? (v === "" ? "" : id(v, { max: 256 })) : k === "route" ? route(v) : text(v, { max: k === "data" ? 262144 : 65536, multiline: true });
      if (c === null) { bad = k; return; }
      params[k] = c;
    });
  } catch (e) { bad = "parse"; }
  if (bad) { rejected(f, "param", bad); return null; }
  return { action: (m[1] || "add").toLowerCase(), params: Object.assign({}, params) };
}

 const named = Object.create(null);
const define = (name, spec) => { named[name] = spec; return spec; };
const spec = name => { if (!Object.hasOwn(named, name)) throw new Error("No inbound shape named " + name); return named[name]; };
 let loading = null;
function load() {
  if (Object.hasOwn(named, "__schemas")) return Promise.resolve(API);
  if (loading) return loading;
  if (typeof lzSrc === "function") loading = lzSrc("lib/inbound-schemas.js").then(() => API, ( e) => { loading = null; throw e; });
  else if (typeof require === "function") { require("./inbound-schemas.js"); loading = Promise.resolve(API); }
  else loading = Promise.reject(new Error("inbound shapes unavailable"));
  return loading;
}

const optText = (max, multiline) => ({ type: "text", max, multiline: !!multiline, optional: true, nullable: true });

const stats = () => Object.assign({}, counts), recent = () => ring.slice();
const onReject = ( fn) => { hook = typeof fn === "function" ? fn : null; };
const reset = () => { Object.keys(counts).forEach(k => delete counts[k]); ring.length = 0; };

const API = {
  check, accept, must, guard, json, url, text, id, origin, message, route, deepLink, fileMeta, fileText, dragId, pasteText, define, spec, load, UNSAFE, UNSAFE_KEYS, optText,
  stats, recent, onReject, reset,
};

return Object.freeze(API);
})();
if (typeof module === "object" && module) module.exports = TrellisInbound;
