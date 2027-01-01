"use strict";
/**
 * The inbound gate (docs/SECURITY-MODEL.md "Inbound gate"). Node built-ins only, no state of its own.
 *
 * Every request from outside is checked here before any handler runs, by one mechanism: allow-list, reject by default,
 * fail closed. Two stages:
 *
 *   head(req, url)   runs first in the request pipeline (src/app.js, before cluster.preRoute and route()): the request
 *                    line and headers. Method allow-list, URL length, percent-encoding, control characters and NUL in
 *                    the decoded path and query, prototype keys in the query, header shapes (Content-Type,
 *                    Content-Length, Authorization, Cookie, the Trellis headers, If-Match …), then the route: the first
 *                    entry of src/inbound-routes.js whose method and path pattern match. No entry: 404 {code:
 *                    "route_unknown"}; a known path with another method: 405 {code: "method_not_allowed"} + Allow
 *                    (a path only the static catch-all knows: 404). Then the route's query allow-list (unknown keys
 *                    400, each value typed) and its body declaration (a body where none is declared: 400; a
 *                    Content-Type the route does not take: 415; a declared Content-Length over the route's cap: 413).
 *                    The match is kept as req.inbound ({entry, params, body}). For an authenticated /v1 entry (spec.authed) and an unknown
 *                    /v1 path, the refusal is kept as req.inbound.deferred and thrown by prepare() (or readBody), so
 *                    401 / the role gate's 403 still answer first, as before the gate.
 *   body(req)        the JSON body of the matched route: read once (src/http-util.js readBody consults req.inbound),
 *                    depth-checked before parsing, parsed with a reviver that rejects prototype keys (__proto__,
 *                    constructor, prototype) and control characters (C0 and DEL except tab, LF and CR) in every key and
 *                    string, capped in nodes / keys / array length, then checked against the route's schema (types,
 *                    required keys, string lengths, number ranges, enums, patterns, no unknown keys unless the schema
 *                    says passthrough or drop; identifiers normalised to Unicode NFC). For /v1 routes src/app.js v1()
 *                    calls prepare() right before dispatch (after authentication, the role gate and the scope check),
 *                    so a handler never runs on a bad body; for public
 *                    routes it runs on the handler's first read (after its path-secret / throttle check, so a stranger
 *                    cannot make the server read bodies it would refuse anyway) and before the handler sees a byte.
 *
 * Rejections are HttpError 400 / 413 / 415 with a stable code (input_invalid, input_too_large, input_type, or the route's
 * own code, e.g. signal_bad) plus {reason, field}: reason is one of the REASONS below, field the key path (only when it is
 * a plain name; never the value). The log line names the route id, reason and field, never the input.
 *
 * Message channels (POST /v1/live, POST /v1/signal) are checked with checkMessage(channel, body) against one schema per
 * message type (src/inbound-routes.js MESSAGES); an unknown type is refused. Their routes call it after their own rate
 * check, so a flood of malformed messages still spends the sender's budget.
 */
const { HttpError } = require("./trellis");

const REASONS = ["type", "required", "unknown_key", "prototype_key", "control_char", "length", "range", "enum", "pattern", "depth", "size", "json", "nfc", "message_type"];
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/** C0 controls and DEL, except tab, LF and CR (text fields keep their line breaks). */
const CTRL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
/** Any control character (identifiers, query values, path segments, header values). */
const CTRL_ANY = /[\u0000-\u001f\u007f]/;
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "PROPFIND", "PROPPATCH", "REPORT", "MKCALENDAR", "MKCOL", "MOVE", "COPY", "LOCK", "UNLOCK"]);
const MAX_URL = 8192, MAX_QUERY_KEYS = 64, MAX_QUERY_VALUE = 8192;
const QUERY_KEY_RE = /^[A-Za-z0-9_.\-[\]]{1,64}$/;
const FIELD_RE = /^[A-Za-z0-9_$-]{1,64}$/;

class InputError extends Error {
  constructor(reason, field, status = 400, limit) { super(reason); this.reason = reason; this.field = field || ""; this.status = status; if (limit !== undefined) this.limit = limit; }
}
const fail = (reason, field, status, limit) => { throw new InputError(reason, field, status, limit); };
const fieldName = path => (path || []).map(p => (typeof p === "number" ? "[" + p + "]" : FIELD_RE.test(p) ? p : "?")).join(".").replace(/\.\[/g, "[");

/* ------------------------------------------------------------------ schema DSL ------------------------------------------------------------------ */
/**
 * str({max = 10000, min = 0, re, enum, id: true (no control characters at all, NFC), text: true (tab / LF / CR allowed:
 * the default for str), nfc}) · int({min, max}) · num({min, max}) · bool() · nul() · any() (generic checks only: a
 * declared passthrough) · obj(props, {req: [...], extra: false | true | schema (unknown keys: refused / kept / each value
 * checked), maxKeys}) · arr(item, {max, min}) · oneOf(...schemas) · maybe(schema) (null allowed) · enumOf(...values).
 * A property listed in props is optional unless named in req.
 */
// Options each builder takes. An unknown option throws at build time, so a typo can't turn a rule into a no-op.
const OPTS = { str: ["max", "min", "re", "nfc", "id", "enum"], int: ["min", "max"], num: ["min", "max"], obj: ["req", "extra", "maxKeys"], arr: ["max", "min"] };
const opts = (kind, o) => { for (const k of Object.keys(o)) if (!OPTS[kind].includes(k)) throw new Error(`inbound schema: unknown ${kind} option "${k}"`); return o; };
const S = {
  str: (o = {}) => Object.assign({ t: "str", max: 10000, min: 0 }, opts("str", o)),
  id: (re, o = {}) => Object.assign({ t: "str", max: 200, min: 1, re, id: true }, opts("str", o)),
  int: (o = {}) => Object.assign({ t: "int", min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }, opts("int", o)),
  num: (o = {}) => Object.assign({ t: "num", min: -Number.MAX_VALUE, max: Number.MAX_VALUE }, opts("num", o)),
  bool: () => ({ t: "bool" }),
  nul: () => ({ t: "nul" }),
  any: (why = "") => ({ t: "any", why }),
  // a known field the handler ignores (server-managed values a client may echo back): accepted, generic checks only, not passed on
  ignored: (why = "") => ({ t: "drop", why }),
  obj: (props = {}, o = {}) => Object.assign({ t: "obj", props, req: [], extra: false, maxKeys: 1000 }, opts("obj", o)),
  arr: (item, o = {}) => Object.assign({ t: "arr", item: item || { t: "any" }, max: 1000, min: 0 }, opts("arr", o)),
  oneOf: (...alts) => ({ t: "oneOf", alts }),
  maybe: s => ({ t: "oneOf", alts: [{ t: "nul" }, s] }),
  enumOf: (...values) => ({ t: "enum", values }),
};
/** A declared passthrough body: the generic checks only (depth, prototype keys, control characters, sizes); with
 *  o.scalars, also that those top-level fields are not objects or arrays. */
const PASS = (why, o = {}) => Object.assign({ t: "any", why, pass: true }, o);

const typeOf = v => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/* How a value is checked against each kind of schema (s.t): (s, v, path) → the value to use, or an InputError. Within a kind
   the order of the checks decides which reason a wrong value is refused with. */
/** A number of either kind: its type first, then its range. */
const numberCheck = isOne => (s, v, path) => {
  if (!isOne(v)) fail("type", fieldName(path));
  if (v < s.min || v > s.max) fail("range", fieldName(path));
  return v;
};
/** A passthrough. Its body may name the top-level fields its handler reads as text, a number or a boolean (s.scalars): an
 *  object or an array there is refused here, by name, before the handler's String() could throw on it. */
function checkAny(s, v, path) {
  if (s.scalars && v && typeof v === "object" && !Array.isArray(v)) for (const k of s.scalars) if (v[k] !== null && typeof v[k] === "object") fail("type", fieldName(path.concat(k)));
  return v;
}
function checkStr(s, v, path) {
  if (typeof v !== "string") fail("type", fieldName(path));
  if ((s.id ? CTRL_ANY : CTRL_TEXT).test(v)) fail("control_char", fieldName(path));
  let out = v;
  if (s.id || s.nfc) out = v.normalize("NFC");
  if (out.length > s.max || out.length < s.min) fail("length", fieldName(path));
  if (s.enum && !s.enum.includes(out)) fail("enum", fieldName(path));
  if (s.re && !s.re.test(out)) fail("pattern", fieldName(path));
  return out;
}
function checkArr(s, v, path) {
  if (!Array.isArray(v)) fail("type", fieldName(path));
  if (v.length > s.max || v.length < s.min) fail("size", fieldName(path));
  return v.map((x, i) => check(s.item, x, path.concat(i)));
}
/** An object: its size and required keys first, then each key in the order it was sent; rebuilt with the keys that may pass. */
function checkObj(s, v, path) {
  if (typeOf(v) !== "object") fail("type", fieldName(path));
  const keys = Object.keys(v);
  if (keys.length > s.maxKeys) fail("size", fieldName(path));
  for (const k of s.req) if (!Object.prototype.hasOwnProperty.call(v, k) || v[k] === undefined) fail("required", fieldName(path.concat(k)));
  const out = {};
  for (const k of keys) {
    if (UNSAFE_KEYS.has(k)) fail("prototype_key", fieldName(path));
    if (Object.prototype.hasOwnProperty.call(s.props, k)) { if (s.props[k].t !== "drop") out[k] = check(s.props[k], v[k], path.concat(k)); }
    else if (s.extra === "drop") continue; // unknown keys are left out of what the handler gets (third-party automation fields)
    else if (s.extra === true) out[k] = v[k];
    else if (s.extra && typeof s.extra === "object") out[k] = check(s.extra, v[k], path.concat(k));
    else fail("unknown_key", fieldName(path.concat(k)));
  }
  return out;
}
/** The first alternative that takes the value; when none does, the refusal that says most (any other than "type" first). */
function checkOneOf(s, v, path) {
  let first = null;
  for (const a of s.alts) { try { return check(a, v, path); } catch (e) { if (!(e instanceof InputError)) throw e; if (!first || (first.reason === "type" && e.reason !== "type")) first = e; } }
  throw first || new InputError("type", fieldName(path));
}
const CHECKS = {
  any: checkAny,
  nul: (s, v, path) => { if (v !== null) fail("type", fieldName(path)); return v; },
  bool: (s, v, path) => { if (typeof v !== "boolean") fail("type", fieldName(path)); return v; },
  int: numberCheck(Number.isSafeInteger),
  num: numberCheck(v => typeof v === "number" && Number.isFinite(v)),
  enum: (s, v, path) => { if (!s.values.includes(v)) fail("enum", fieldName(path)); return v; },
  str: checkStr,
  arr: checkArr,
  obj: checkObj,
  oneOf: checkOneOf,
};
/** Check value against schema s → the value to use (identifiers in NFC, objects rebuilt without prototype). */
function check(s, v, path = []) {
  if (!Object.hasOwn(CHECKS, s.t)) throw new Error("inbound: unknown schema type " + s.t);
  return CHECKS[s.t](s, v, path);
}

/* --------------------------------------------------------------- generic JSON checks --------------------------------------------------------------- */
/** Nesting depth of a JSON text (brackets outside strings), stopping once past cap. */
function depthOf(text, cap) {
  let d = 0, max = 0, str = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (str) { if (c === 92) i++; else if (c === 34) str = false; continue; }
    if (c === 34) str = true; else if (c === 123 || c === 91) { if (++d > max) { max = d; if (max > cap) return max; } } else if (c === 125 || c === 93) d--;
  }
  return max;
}
const LIMITS = { maxDepth: 64, maxNodes: 4e6, maxKeys: 200000, maxArray: 200000 };
/**
 * A JSON text → its value, with the generic checks every JSON body passes: depth (before parsing), prototype keys and
 * control characters in keys and strings (rejected, not stripped), node / key / array caps. opts overrides LIMITS.
 */
function parseJson(text, opts = {}) {
  const L = Object.assign({}, LIMITS, opts);
  if (depthOf(text, L.maxDepth) > L.maxDepth) fail("depth", "");
  let nodes = 0;
  let v;
  try {
    v = JSON.parse(text, function (k, x) {
      if (++nodes > L.maxNodes) throw new InputError("size", "");
      if (UNSAFE_KEYS.has(k) && !Array.isArray(this)) throw new InputError("prototype_key", "");
      if (k && CTRL_TEXT.test(k)) throw new InputError("control_char", "");
      if (typeof x === "string") { if (CTRL_TEXT.test(x)) throw new InputError("control_char", FIELD_RE.test(k) ? k : ""); }
      else if (Array.isArray(x)) { if (x.length > L.maxArray) throw new InputError("size", FIELD_RE.test(k) ? k : ""); }
      else if (x && typeof x === "object" && Object.keys(x).length > L.maxKeys) throw new InputError("size", FIELD_RE.test(k) ? k : "");
      return x;
    });
  } catch (e) { if (e instanceof InputError) throw e; fail("json", ""); }
  return v;
}

/* ----------------------------------------------------------------- request line ----------------------------------------------------------------- */
const HEADER_RULES = {
  "content-type": v => v.length <= 256 && /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+\s*(?:;.*)?$/.test(v),
  "content-length": v => /^\d{1,15}$/.test(v),
  authorization: v => v.length <= 8192 && /^[A-Za-z][A-Za-z0-9._-]{0,30}(?: +[\x21-\x7e][\x20-\x7e]*| *)$/.test(v),
  cookie: v => v.length <= 8192 && v.split(";").length <= 64,
  "x-trellis-device": v => v.length <= 200 && /^[\x20-\x7e]*$/.test(v),
  "x-trellis-min-epoch": v => /^\d{1,15}$/.test(v.trim()),
  "if-match": v => v.length <= 2048,
  "if-none-match": v => v.length <= 4096,
  "idempotency-key": v => v.length <= 255,
  "mcp-session-id": v => v.length <= 256 && /^[\x21-\x7e]*$/.test(v),
  "mcp-protocol-version": v => v.length <= 64,
  origin: v => v.length <= 1024,
  "last-event-id": v => v.length <= 64 && /^[\x21-\x7e]*$/.test(v),
  "x-request-id": v => v.length <= 200,
  "x-trellis-upstream-id": v => v.length <= 64,
  // the connect endpoint's signature (src/connect.js)
  "x-trellis-timestamp": v => /^\d{1,12}$/.test(v),
  "x-trellis-nonce": v => /^[A-Za-z0-9_-]{16,128}$/.test(v),
  "x-trellis-signature": v => /^sha256=[a-f0-9]{64}$/.test(v),
  // the device proof and the answer challenge (src/transport-sec.js, app/lib/transport-sig.js; docs/SECURITY-MODEL.md 5h)
  "x-trellis-proof": v => /^v1;k=[A-Za-z0-9_-]{22};t=\d{9,12};n=[A-Za-z0-9_-]{16,64};b=[A-Za-z0-9_-]{43};s=[A-Za-z0-9_-]{86}$/.test(v),
  "x-trellis-challenge": v => /^[A-Za-z0-9_-]{16,64}$/.test(v),
  "x-trellis-sig-version": v => /^\d$/.test(v),
  "x-trellis-session": v => /^[A-Za-z0-9_-]{22}$/.test(v), // a cookie session's public id (src/transport-sec.js)
};
/** The headers every request may carry are checked by shape (HEADER_RULES); any header value with a control character other than tab is refused. */
function checkHeaders(req) {
  const raw = req.rawHeaders || [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = String(raw[i]).toLowerCase(), v = String(raw[i + 1]);
    if (/[\u0000-\u0008\u000a-\u001f\u007f]/.test(v)) fail("control_char", "header:" + (FIELD_RE.test(name) ? name : "?"));
    const rule = HEADER_RULES[name];
    if (rule && !rule(v)) fail("pattern", "header:" + name);
  }
  if (req.headers["transfer-encoding"] && req.headers["content-length"]) fail("pattern", "header:transfer-encoding");
}
/** The request URL → {path (pathname, trailing slashes kept), segs (decoded), query: [[k, v]…]}; 400 on anything malformed. */
function checkUrl(req, url) {
  const rawUrl = String(req.url || "");
  if (rawUrl.length > MAX_URL) fail("length", "url", 414);
  if (!METHODS.has(req.method)) fail("enum", "method", 405);
  const p = url.pathname;
  if (/%(?![0-9A-Fa-f]{2})/.test(p)) fail("pattern", "path");
  const segs = p.split("/").slice(1).map(s => { let d; try { d = decodeURIComponent(s); } catch { fail("pattern", "path"); } if (CTRL_ANY.test(d)) fail("control_char", "path"); return d; });
  const query = [];
  for (const [k, v] of url.searchParams) {
    if (query.length >= MAX_QUERY_KEYS) fail("size", "query");
    if (!QUERY_KEY_RE.test(k)) fail("pattern", "query");
    if (UNSAFE_KEYS.has(k)) fail("prototype_key", "query");
    if (v.length > MAX_QUERY_VALUE) fail("length", "query." + k);
    if (CTRL_ANY.test(v)) fail("control_char", "query." + k);
    query.push([k, v]);
  }
  return { segs, query };
}

/* ---------------------------------------------------------------- route matching ---------------------------------------------------------------- */
/**
 * A route entry [methods, pattern, spec]: methods "GET POST" ("*" any; GET implies HEAD; OPTIONS is always allowed, its
 * answer is the CORS preflight or DAV header in src/app.js); pattern "/v1/tasks/:id" ("/"-separated; ":name" one segment
 * checked with spec.params[name] or PARAMS[name] (default ID); "**" any number of segments, also none, each checked with
 * spec.rest or SEG); spec {id, q: {key: schema} | "*" (any key, generic checks), body: NONE | json(schema, opts) |
 * raw({ct, max}) | message(channel), code: the route's own error code, why: what the entry covers}.
 */
const PARAMS = {
  id: /^[A-Za-z0-9_.:-]{1,200}$/,
  secret: /^[A-Za-z0-9_-]{16,200}$/,
};
const SEG = /^[^\u0000-\u001f\u007f]{0,1024}$/;
function compile(entries) {
  return entries.map(([m, pattern, spec = {}], i) => {
    const methods = m === "*" ? null : new Set(m.split(" "));
    if (methods && methods.has("GET")) methods.add("HEAD");
    const parts = pattern === "/" ? [""] : pattern.split("/").slice(1);
    return Object.freeze(Object.assign({ index: i, id: spec.id || (m + " " + pattern), methods, pattern, parts, q: spec.q || {}, body: spec.body || null }, spec, { methods, parts, pattern }));
  });
}
function matchParts(e, segs) {
  if (e.exclude && e.exclude.test("/" + segs.join("/"))) return null;
  const params = {};
  for (let i = 0; i < e.parts.length; i++) {
    const p = e.parts[i];
    if (p === "**") { const rest = segs.slice(i); if (rest.every(s => (e.rest || SEG).test(s))) { params["**"] = rest; return params; } return null; }
    if (i >= segs.length) return null;
    if (p[0] === ":") {
      const name = p.slice(1); const re = (e.params && e.params[name]) || PARAMS[name] || PARAMS.id;
      if (!re.test(segs[i])) return null;
      params[name] = segs[i];
    } else if (p !== segs[i]) return null;
  }
  return e.parts.length === segs.length ? params : null;
}
/** The first entry whose path and method match → {entry, params}, else {allowed: Set} (a known path) or null. */
function matchRoute(table, method, segs) {
  const s = segs.length > 1 && segs[segs.length - 1] === "" ? segs.slice(0, segs.length - (segs.length > 1 ? 1 : 0)) : segs; // one trailing slash
  let allowed = null, authed = true, specific = false;
  for (const e of table) {
    const params = matchParts(e, s);
    if (!params) continue;
    if (!e.methods || e.methods.has(method) || method === "OPTIONS") return { entry: e, params };
    allowed = allowed || new Set(); for (const x of e.methods) allowed.add(x);
    if (!e.authed) authed = false;
    const all = e.parts.length === 1 && e.parts[0] === "**";
    if (!all) specific = true;
    else return { allowed, authed: false, catchAll: !specific }; // only the static catch-all knows the path: an unknown route
  }
  return allowed ? { allowed, authed } : null; // authed: every entry of this path is served after authentication only
}

/* ------------------------------------------------------------------ body kinds ------------------------------------------------------------------ */
const JSON_CT = /^(?:application\/(?:[\w.+-]+\+)?json|text\/plain)\b/i;
const NONE = Object.freeze({ kind: "none" });
/** A JSON body checked against schema. opts: {max (bytes; a number or a config key), optional (an empty body is fine; default true), limits, ct}. */
const json = (schema, opts = {}) => Object.freeze(Object.assign({ kind: "json", schema }, opts));
/** A body the handler reads raw (a file, a signed webhook, a MIME message, a form): Content-Type allow-list and size cap only. */
const raw = (opts = {}) => Object.freeze(Object.assign({ kind: "raw", ct: ["*"] }, opts));
/** A message channel (src/live.js, src/signal.js): the route checks each message with checkMessage. */
const message = (channel, opts = {}) => Object.freeze(Object.assign({ kind: "message", channel, ct: "json" }, opts));
/** Several body kinds by Content-Type: alt({json: …, multipart: raw(…), text: raw(…)}). */
const alt = map => Object.freeze({ kind: "alt", map });

function ctMatches(list, ct) {
  if (list === "json") return !ct || JSON_CT.test(ct);
  return list.some(x => x === "*" || (x === "none" ? !ct : ct.toLowerCase().startsWith(x)));
}
const bodyPresent = req => !!req.headers["transfer-encoding"] || (Number(req.headers["content-length"]) > 0);

/** The body declaration that applies to this request's Content-Type (alt), or null when none does. */
function pickBody(body, ct) {
  if (!body || body.kind !== "alt") return body;
  if (body.map.json && (ct ? /^application\/(?:[\w.+-]+\+)?json\b/i.test(ct) : !body.map.other)) return body.map.json;
  if (body.map.multipart && /^multipart\/form-data\b/i.test(ct)) return body.map.multipart;
  if (body.map.form && /^application\/x-www-form-urlencoded\b/i.test(ct)) return body.map.form;
  if (body.map.text && /^text\/plain\b/i.test(ct)) return body.map.text;
  if (body.map.other) return body.map.other;
  return null;
}

/* --------------------------------------------------------------------- gate --------------------------------------------------------------------- */
function toHttp(e, entry) {
  const code = e.status === 413 ? "input_too_large" : e.status === 415 ? "input_type" : e.status === 405 ? "method_not_allowed" : (entry && entry.code) || "input_invalid";
  const msg = e.status === 413 ? "request body too large" : e.status === 415 ? "unsupported content type for this route" : e.status === 405 ? "method not allowed" : e.status === 414 ? "request URL too long" : `invalid request (${e.reason}${e.field ? " at " + e.field : ""})`;
  return new HttpError(e.status, msg, Object.assign({ code, reason: e.reason }, e.field ? { field: e.field } : {}, e.limit !== undefined ? { limitBytes: e.limit } : {}));
}

/**
 * createGate({routes, messages, config, logger}) → {head(req, url) (throws), body(req, buf) → value | undefined (throws),
 * checkMessage(channel, value, code?) → value (throws), table}.
 */
function createGate({ routes, messages = {}, config = {}, logger = null }) {
  const table = compile(routes);
  const log = (entry, e, req) => { if (logger && logger.info) logger.info("inbound rejected", { route: entry ? entry.id : null, method: String(req && req.method || "").slice(0, 12), status: e.status, reason: e.reason, field: e.field || undefined }); };
  const maxOf = (m, dflt) => (typeof m === "number" ? m : typeof m === "string" ? Number(config[m]) || dflt : dflt);

  function head(req, url) {
    let entry = null;
    try {
      checkHeaders(req);
      const { segs, query } = checkUrl(req, url);
      const hit = matchRoute(table, req.method, segs);
      // only the static app's catch-all knows the path: not a method question, an unknown route (404, as before the gate)
      const miss = !hit || (hit.allowed && hit.catchAll);
      const unknown = miss ? new HttpError(404, "not found", { code: "route_unknown" }) : hit.allowed ? toHttp(new InputError("enum", "method", 405), null) : null;
      if (unknown && !miss) unknown.headers = { Allow: [...hit.allowed].filter(m => m !== "OPTIONS").sort().join(", ") };
      if (unknown) {
        // /v1: authentication, the shared-space role gate and the scope check answer first (401 / 403, as before the gate);
        // prepare() then refuses it, before any handler runs. Everywhere else: refused here.
        // (a wrong method on a public /v1 entry, such as an e-mail-in address, is refused here: no handler of it may run)
        if (segs[0] === "v1" && segs.length > 1 && (!hit || hit.authed)) { req.inbound = { entry: null, body: null, deferred: unknown }; return null; }
        if (logger && logger.debug) logger.debug("inbound: no route", { method: req.method, status: unknown.status });
        throw unknown;
      }
      entry = hit.entry;
      // the path parameters the match found stay with the entry (SRV-01): a handler of the registry reads them, never re-splits
      try { const r = headEntry(req, entry, query); req.inbound.params = Object.freeze(Object.assign({}, hit.params)); return r; }
      catch (e) {
        // an authenticated /v1 route: the refusal waits for authentication, the role gate and the scope check (prepare)
        if (entry.authed && e instanceof InputError) { log(entry, e, req); req.inbound = { entry: null, body: null, deferred: toHttp(e, entry) }; return null; }
        throw e;
      }
    } catch (e) {
      if (e instanceof InputError) { log(entry, e, req); req.resume(); throw toHttp(e, entry); }
      if (e && e.status) req.resume();
      throw e;
    }
  }
  /** The matched entry's own checks: its query allow-list and its body declaration. */
  function headEntry(req, entry, query) {
    {
      // query: the route's allow-list
      if (entry.q !== "*") {
        const seen = new Set();
        for (const [k, v] of query) {
          const s = entry.q[k];
          if (!s) fail("unknown_key", "query." + (FIELD_RE.test(k) ? k : "?"));
          if (seen.has(k) && !s.multi) fail("pattern", "query." + k);
          seen.add(k);
          check(s.t ? s : S.str(), v, ["query", k]);
        }
      }
      // body: declared or refused
      const ct = String(req.headers["content-type"] || "").trim();
      if (req.method === "OPTIONS") { req.inbound = { entry, body: NONE }; return entry; }
      // GET and HEAD never take a body, whatever the entry declares for its other methods
      const body = pickBody((req.method === "GET" || req.method === "HEAD") ? NONE : entry.body || null, ct);
      if (!body) { if (bodyPresent(req) || ct) fail("type", "body", entry.body && entry.body.kind === "alt" ? 415 : 400); req.inbound = { entry, body: NONE }; return entry; }
      if (body.kind === "none") { if (bodyPresent(req)) fail("type", "body"); }
      else if (bodyPresent(req) || ct) {
        if (!ctMatches(body.ct || "json", ct)) fail("type", "content-type", 415);
        const declared = Number(req.headers["content-length"]);
        if (body.max && Number.isFinite(declared) && declared > maxOf(body.max, Infinity)) fail("size", "body", 413, maxOf(body.max, Infinity));
      }
      req.inbound = { entry, body, done: false, validate: buf => gateBody(req, buf) };
      return entry;
    }
  }

  /** The JSON body of the matched route (buf: its bytes) → the checked value (undefined: not a JSON route). Runs once. */
  function gateBody(req, buf) {
    const ib = req.inbound;
    if (!ib || ib.done || !ib.body || ib.body.kind !== "json") return ib && ib.done ? ib.value : undefined;
    ib.done = true;
    try {
      const text = buf.toString("utf8");
      const b = ib.body;
      if (!buf.length) { if (b.optional === false) fail("required", "body"); ib.value = b.schema.t === "obj" ? check(b.schema, {}, []) : undefined; return ib.value; }
      const v = parseJson(text, b.limits || {});
      ib.value = b.schema ? check(b.schema, v, []) : v;
      return ib.value;
    } catch (e) {
      if (e instanceof InputError && e.reason === "json" && ib.body.ownParseError) { ib.value = undefined; return undefined; } // the route answers a parse error in its own protocol (JSON-RPC, problem+json)
      if (e instanceof InputError) { log(ib.entry, e, req); throw toHttp(e, ib.entry); }
      throw e;
    }
  }

  /** One message of a channel → the checked message; an unknown type (the schema's discriminator) is refused. */
  function checkMessage(channel, value, code) {
    const ch = messages[channel];
    if (!ch) throw new Error("inbound: unknown message channel " + channel);
    try {
      let s = ch.schema;
      if (ch.by) {
        const t = value && typeof value === "object" && !Array.isArray(value) ? value[ch.by] : undefined;
        if (typeof t !== "string" || !Object.prototype.hasOwnProperty.call(ch.types, t)) fail("message_type", ch.by);
        s = ch.types[t];
      }
      return check(s, value, []);
    } catch (e) {
      if (e instanceof InputError) { if (logger && logger.info) logger.info("inbound rejected", { channel, reason: e.reason, field: e.field || undefined }); throw toHttp(e, { code: code || ch.code }); }
      throw e;
    }
  }
  /** Read and check a JSON route's body now (src/app.js: right before a /v1 handler runs, after authentication). */
  async function prepare(req) {
    const ib = req.inbound;
    if (ib && ib.deferred) { req.resume(); throw ib.deferred; }
    if (!ib || !ib.body || ib.body.kind !== "json" || ib.buf) return;
    await require("./http-util").readBody(req, maxOf(ib.body.max, Number(config.maxBody) || 50 * 1024 * 1024));
  }
  return { head, body: gateBody, prepare, checkMessage, table };
}

/** Check a value against a schema outside a route's JSON body (a multipart form's fields) → the value; HttpError 400. */
function validate(schema, value, code) {
  try { return check(schema, value, []); } catch (e) { if (e instanceof InputError) throw toHttp(e, { code }); throw e; }
}

/**
 * The checks of head() without a route table, for the processes that keep their own small routers (the cluster's control
 * node and routing proxy, the witness): method allow-list, URL, percent-encoding, control characters, query keys,
 * header shapes. Throws HttpError.
 */
function checkRequest(req, url) {
  try { checkHeaders(req); checkUrl(req, url || new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url))); }
  catch (e) { if (e instanceof InputError) throw toHttp(e, null); throw e; }
}

module.exports = { validate, S, PASS, NONE, json, raw, message, alt, check, parseJson, depthOf, createGate, checkRequest, compile, matchRoute, InputError, REASONS, UNSAFE_KEYS, CTRL_TEXT, CTRL_ANY, LIMITS };
