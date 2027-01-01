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

const need = (ok, x, code, p) => { if (!ok) throw new Reject(code, p); return x; };
const node = (p, run) => need(!(++run.nodes > run.o.maxNodes), 0, "nodes", p);
const sized = (x, p, run) => need(typeof x !== "string" || !((run.chars += x.length) > run.o.maxChars), x, "size", p);
const at = (p, k) => (p ? p + "." + k : k);
const dropped = (k, p, run) => UNSAFE(k) && need(run.o.unsafeKeys === "drop", true, "proto", at(p, k));
function mapEntry(out, x, k, s, p, d, run) {
  const key = walk(k, s.key || { type: "text", max: 256 }, p, d, run);
  out[key] = walk(x[k], s.values || "any", p, d, run);
}
function objectEntry(out, x, k, s, p, d, run) {
  if (s.keys && Object.hasOwn(s.keys, k)) { const ks = norm(s.keys[k]); if (!(x[k] === undefined && ks.optional)) out[k] = walk(x[k], ks, p, d, run); return; }
  if (s.extra === "drop") return;
  need(s.extra === "allow", 0, "unknown", p);
  need(!CTRL1.test(k) && k.length <= 256, 0, "key", p); out[k] = walk(x[k], s.extraValues || "any", p, d, run);
}
function record(x, s, p, d, run) {
  const map = s.type === "map", entry = map ? mapEntry : objectEntry;
  need(plain(x), 0, "type", p);
  const ks = Object.keys(x); need(!(ks.length > (s.maxKeys || (map ? 10000 : 256))), 0, "keys", p);
 const out = {};
  for (const k of ks) if (!dropped(k, p, run)) entry(out, x, k, s, at(p, k), d + 1, run);
  if (s.keys) for (const k of Object.keys(s.keys)) if (!norm(s.keys[k]).optional && !Object.hasOwn(out, k)) throw new Reject("required", at(p, k));
  return out;
}
function number(x, s, p) {
  need(typeof x === "number" && Number.isFinite(x) && (s.type !== "integer" || Number.isSafeInteger(x)), 0, "type", p);
  return need(!((s.min !== undefined && x < s.min) || (s.max !== undefined && x > s.max)), x, "range", p);
}
function bytes(x, s, p) {
  const b = x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : null;
  if (!b || b.byteLength > (s.max || 1048576) || (s.min !== undefined && b.byteLength < s.min)) throw new Reject("bytes", p);
  return b;
}
function oneOf(x, s, p, d, run) {
  for (const alt of s.of) { const { nodes, chars } = run; try { return walk(x, alt, p, d, run); } catch (e) { if (!(e instanceof Reject)) throw e; run.nodes = nodes; run.chars = chars; } }
  throw new Reject("oneOf", p);
}
function array(x, s, p, d, run) {
  need(Array.isArray(x), 0, "type", p);
  need(!(x.length > (s.max === undefined ? 10000 : s.max) || (s.min !== undefined && x.length < s.min)), 0, "length", p);
  const out = new Array(x.length); for (let i = 0; i < x.length; i++) out[i] = walk(x[i], s.items || "any", p + "[" + i + "]", d + 1, run);
  return out;
}
function custom(x, s, p) { let r = false; try { r = !!s.test(x); } catch (e) { r = false; } return need(r, x, "custom", p); }
const member = (x, k, p, run) => { node(p, run); return sized(x[k], p, run); };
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
function check(v, spec, opts) {
  const run = { o: Object.assign({}, DEF, opts || {}), nodes: 0, chars: 0 };
  try { return { ok: true, value: walk(v, spec, "", 0, run) }; } catch (e) {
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
const SENDERS = { "sw.message": "page", "sw.control": "page", "sw.pwa": "worker", "sw.openTask": "worker", "bc.changes": "tab", "bc.lock": "tab", "bc.atrest": "tab", "bc.trello": "tab",
  "native.capture": "shell", "native.activity": "shell", "native.deeplink": "shell", "native.oauth": "shell" };
function known(family, e) {
  const G = (globalThis), who = Object.hasOwn(SENDERS, family) ? SENDERS[family] : "";
  if (who === "shell") return true;
  if (who === "tab") return !!e && (e.origin === G.location.origin || (G.location.protocol === "file:" && /^(?:null|file:\/\/)$/.test(e.origin)));
  const s = who && e && e.source, u = s && (who === "page" ? s.url : s.scriptURL);
  return typeof u === "string" && u.startsWith(new URL(".", G.registration ? G.registration.scope : G.document.baseURI).href);
}
function guard(family, spec, fn, pick) {
  return ( e) => { let raw; try { if (!known(family, e)) { rejected(family, "sender", ""); return undefined; } raw = pick ? pick(e) : e && e.data; } catch (x) { rejected(family, "error", ""); return undefined; } const v = accept(family, raw, spec); return v === undefined ? undefined : fn(v, e); };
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

async function answer(family, r, spec, opts) {
  let t; try { t = await r.text(); } catch (e) { t = ""; }
  const v = json(family, t, spec || { type: "any" }, Object.assign({ maxDepth: 64, maxNodes: 1e6 }, opts)) ?? null;
  if (v === null && opts && opts.must) throw Object.assign(new Error("The answer could not be read."), { code: "bad_reply" });
  return v;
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
  check, accept, must, guard, SENDERS, json, answer, url, text, id, origin, message, route, deepLink, fileMeta, fileText, dragId, pasteText, define, spec, load, UNSAFE, UNSAFE_KEYS, optText,
  stats, recent, onReject, reset,
};

return Object.freeze(API);
})();
if (typeof module === "object" && module) module.exports = TrellisInbound;
