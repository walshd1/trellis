"use strict";
/**
 * HTTP client of the `trellis` command-line client: the sync server's REST API with the token in the Authorization header.
 *   - https only; plain http only to a loopback host (127.0.0.0/8, ::1, localhost), unless insecureHttp (--insecure-http or
 *     "insecureHttp": true in the config), which warns on every run;
 *   - redirects are not followed (a redirect could carry the token elsewhere): a 3xx is an error;
 *   - every answer is read up to a size limit (16 MB, 80 MB for the snapshot / encrypted envelope) and parsed with the app's
 *     safe JSON parser (app/lib/sync-merge.js safeJSON through src/security.js safeJsonParse): no prototype keys, bounded depth;
 *   - error messages carry the status and the server's `error` text (cleaned of control characters), never the token or a
 *     request header;
 *   - server identity pinning (docs/SECURITY-MODEL.md 5h): on first contact the client fetches the server's identity key
 *     (GET /.well-known/trellis-server-key, signed by itself), prints its fingerprint and pins it per server address in
 *     pins.json (src/cli/config.js, mode 0600); from then on every answer must carry a valid X-Trellis-Sig by the pinned
 *     key over this request's challenge, method, path and body, or the command stops before using it. A new key is followed
 *     only through a rotation statement signed by the pinned key (inside its overlap window); otherwise the client stops
 *     with both fingerprints until it is run with --trust-new-key. A server without the key document (older versions) is
 *     used unpinned, with a warning; a pinned server is never used unsigned.
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("../security");
const TS = require("../../vendor/transport-sig.js");
const { verifyWith } = require("../server-key");
const { clean } = require("./term");
const { CliError } = require("./config");

const MAX_JSON = 16 * 1024 * 1024, MAX_DATA = 80 * 1024 * 1024, TIMEOUT_MS = 60000;

class ApiError extends CliError {
  constructor(status, message, body) { super(message, 1); this.status = status; this.body = body || null; }
}

function isLoopback(host) {
  const h = String(host || "").replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "::1" || /^127(?:\.\d{1,3}){3}$/.test(h) || h === "::ffff:127.0.0.1";
}
/** Validate a server address. Returns {base, warning}. */
function checkUrl(raw, { insecureHttp = false } = {}) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { throw new CliError("the server address is not a URL (expected https://sync.example.com)", 2); }
  if (u.username || u.password) throw new CliError("put no user name or password in the server address; the token goes in the login prompt", 2);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new CliError("the server address must start with https://", 2);
  let warning = null;
  if (u.protocol === "http:" && !isLoopback(u.hostname)) {
    if (!insecureHttp) throw new CliError(`refusing plain http to ${clean(u.hostname)}: the token would cross the network unencrypted. Use https://, or pass --insecure-http if you really mean it.`, 2);
    warning = `warning: plain http to ${clean(u.hostname)}; your token and tasks travel unencrypted`;
  }
  const base = (u.origin + u.pathname).replace(/(?<!\/)\/+$/, "");
  return { base, warning };
}

async function readCapped(res, max) {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > max) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new CliError(`the server's answer is too large (${len} bytes; limit ${max})`); }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader(); const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await reader.cancel(); } catch { /* ignore */ } throw new CliError(`the server's answer is too large (more than ${max} bytes)`); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
const sha = b => crypto.createHash("sha256").update(b).digest("base64url");
const fpOf = spki => TS.fmtFingerprint(TS.base32(crypto.createHash("sha256").update(Buffer.from(spki, "base64url")).digest()).slice(0, 24));
const kidOf = spki => crypto.createHash("sha256").update(Buffer.from(spki, "base64url")).digest().subarray(0, 16).toString("base64url");
/** Whether a signed answer verifies: X-Trellis-Sig by key {kid, publicKey} over this request (nonce, method, target) and body;
 *  v2 also over the request's credential (cred: SHA-256 of the token) and the epoch. A pin with b (its server signs v2)
 *  takes nothing else, so an answer for another credential cannot pass as a v1 one. */
function answerOk(res, body, key, { method, target, nonce, cred }) {
  const s = TS.parseSig(res.headers.get("x-trellis-sig"));
  if (!s || s.kid !== key.kid || s.mode !== "b" || s.nonce !== nonce || (key.b && s.v !== 2)) return false;
  return verifyWith(key.publicKey, TS.respText({ v: s.v, kid: s.kid, status: res.status, method, target, nonce, t: s.t, mode: "b", bodyHash: sha(body), etag: res.headers.get("etag") || "", cred, epoch: res.headers.get("x-trellis-epoch") }), s.sig);
}

/** A REST client. token is kept in this closure only. pins: {get(base), set(base, pin)} (src/cli/config.js; none: no
 * pinning, for tests of other parts); trustNewKey: accept a changed server key once (--trust-new-key); info: messages. */
function createClient({ url, token, insecureHttp = false, fetchImpl = globalThis.fetch, warn = () => {}, pins = null, trustNewKey = false, info = warn }) {
  const { base, warning } = checkUrl(url, { insecureHttp });
  if (warning) warn(warning);
  if (!token) throw new CliError("no token: run `trellis login`, or set TRELLIS_TOKEN", 2);
  const basePath = new URL(base).pathname.replace(/(?<!\/)\/+$/, "");
  const reach = e => new CliError(`can't reach the server at ${clean(base)}: ${clean((e && e.cause && e.cause.code) || (e && e.name === "TimeoutError" ? "timed out" : e && e.message) || "network error")}`);
  const stop = msg => new CliError(`${msg}\nThe answer was not used. Someone may be intercepting the connection to ${clean(base)}.`, 3);
  /** The server's key document, checked against its own signature → {kid, publicKey, rotation} or null (no document). */
  async function keyDoc() {
    const nonce = TS.nonce(); const target = "/.well-known/trellis-server-key";
    // v2 asked for always: a server with TRELLIS_SYNC_SIG_V1=off signs nothing else; an older one answers v1, still checked
    let res; try { res = await fetchImpl(base + target, { headers: { Accept: "application/json", "X-Trellis-Challenge": nonce, "X-Trellis-Sig-Version": "2" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch (e) { throw reach(e); }
    if (!res.ok) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      if ([404, 405, 410].includes(res.status) || (res.status >= 300 && res.status < 400)) return null; // no such route (an older server, used unpinned); a redirect: the request itself refuses it below
      throw new ApiError(res.status, `the server is unavailable (HTTP ${res.status}); try again`); // a standby, a restart: never unpinned for it
    }
    const body = await readCapped(res, 256 * 1024);
    let d = null; try { d = safeJsonParse(body.toString("utf8"), { maxDepth: 8 }); } catch { d = null; }
    // Not a key document at all (an older server, a proxy page): unpinned, as with a 404. This is first contact either
    // way, so an interceptor gains nothing over presenting a key of its own; a pinned server never takes this path.
    if (!d || typeof d !== "object" || !("publicKey" in d)) return null;
    if (typeof d.publicKey !== "string" || !TS.RE.spki.test(d.publicKey) || kidOf(d.publicKey) !== d.kid) throw stop("the server's identity key document is malformed.");
    if (!answerOk(res, body, { kid: d.kid, publicKey: d.publicKey }, { method: "GET", target, nonce })) throw stop("the server's identity key document is not signed by its own key.");
    return { kid: d.kid, publicKey: d.publicKey, rotation: Array.isArray(d.rotation) ? d.rotation : [], b: d.sig === 2 };
  }
  const pinOf = (d, extra) => Object.assign({ kid: d.kid, publicKey: d.publicKey }, d.b ? { b: true } : {}, extra || {});
  let pin = null; // {kid, publicKey} once known; {none: true} for a server without a key document (unpinned)
  async function ensurePin() {
    if (pin || !pins) return pin;
    const had = pins.get(base);
    if (had && had.kid && had.publicKey) {
      pin = pinOf(had);
      // a pin made before its server signed v2: the key document (signed, so the offer can't be stripped) says whether it does now
      if (!pin.b) { const d = await keyDoc().catch(() => null); if (d && d.kid === pin.kid && d.b) { pins.set(base, Object.assign({}, had, { b: true })); pin.b = true; } }
      return pin;
    }
    const d = await keyDoc();
    if (!d) { warn(`warning: ${clean(base)} does not sign its answers (an older server): its identity can't be checked`); return (pin = { none: true }); }
    pins.set(base, pinOf(d, { pinnedAt: new Date().toISOString() }));
    info(`Pinned the server's identity key for ${clean(base)}: ${fpOf(d.publicKey)}\nCompare it with the fingerprint on the server's admin page (/admin) or in the app (Settings → Sync).`);
    return (pin = pinOf(d));
  }
  /** A signature by another kid than the pinned one: follow a rotation statement, or --trust-new-key, or stop. */
  async function newKey(kid) {
    const d = await keyDoc();
    if (!d) throw stop("the server stopped publishing its identity key.");
    const reached = await TS.checkRotation(pin, d.rotation, Date.now());
    if (reached.kid === d.kid && d.kid === kid) { pins.set(base, pinOf(d, { pinnedAt: new Date().toISOString(), rotatedFrom: pin.kid })); info(`The server rotated its identity key (signed by the old key): now ${fpOf(d.publicKey)}`); pin = pinOf(d); return; }
    if (trustNewKey && d.kid === kid) { pins.set(base, pinOf(d, { pinnedAt: new Date().toISOString(), trustedOver: pin.kid })); info(`Trusting the server's new identity key ${fpOf(d.publicKey)} (was ${fpOf(pin.publicKey)}), as asked with --trust-new-key.`); pin = pinOf(d); return; }
    throw stop(`the server's identity key changed.\n  pinned:  ${fpOf(pin.publicKey)}\n  now:     ${fpOf(d.publicKey)}\nNo rotation statement signed by the pinned key vouches for the new one. If the server's operator replaced the key (compare the new fingerprint with the admin page), run the command again with --trust-new-key.`);
  }
  async function request(method, p, { body, ifMatch, max = MAX_JSON, raw = false } = {}) {
    await ensurePin();
    const nonce = TS.nonce();
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json", "X-Trellis-Device": "trellis-cli", "X-Trellis-Challenge": nonce, "X-Trellis-Sig-Version": "2" }; // a pin with b takes v2 only (answerOk)
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (ifMatch) headers["If-Match"] = ifMatch;
    let res;
    try { res = await fetchImpl(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }); }
    catch (e) { throw reach(e); }
    if (res.status >= 300 && res.status < 400 && res.status !== 304) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new ApiError(res.status, `the server answered with a redirect (${res.status}); use its final https address`); }
    const bytes = res.status === 304 ? Buffer.alloc(0) : await readCapped(res, max);
    if (pin && !pin.none) {
      const u = new URL(base + p); const target = u.pathname.slice(basePath.length) + u.search;
      const s = TS.parseSig(res.headers.get("x-trellis-sig"));
      // a cluster proxy's own busy / moving / no-node answer is unsigned: an outage (its body is not used), not a stop
      if (!s && [429, 502, 503, 504].includes(res.status)) throw new ApiError(res.status, `the server is busy or unavailable (HTTP ${res.status}); try again`);
      if (!s) throw stop("the server's answer is not signed.");
      if (s.kid !== pin.kid) await newKey(s.kid);
      if (!answerOk(res, bytes, pin, { method, target, nonce, cred: sha(Buffer.from(String(token), "utf8")) })) throw stop("the server's answer does not match its signature (it was changed on the way, or replayed).");
    }
    const text = bytes.toString("utf8");
    let json = null;
    if (text) { try { json = safeJsonParse(text); } catch { json = null; } }
    if (!res.ok && res.status !== 304) {
      const code = json && typeof json.error === "string" ? json.error : "";
      const msg = code ? clean(/\s/.test(code) || typeof json.message !== "string" ? code : json.message).slice(0, 500) : `HTTP ${res.status}`; // {error: "task_version_conflict", message: "…"}: the sentence
      const hint = res.status === 401 ? " (the token was refused: run `trellis login` again)" : "";
      throw new ApiError(res.status, `${msg}${hint}`, json);
    }
    if (text && json === null && !raw) throw new CliError("the server's answer is not valid JSON");
    return { status: res.status, json, etag: res.headers.get("etag"), headers: res.headers };
  }
  return { base, request, MAX_DATA, ensurePin, fingerprint: () => (pin && !pin.none ? fpOf(pin.publicKey) : null) };
}

module.exports = { createClient, checkUrl, isLoopback, ApiError, MAX_JSON, MAX_DATA, fpOf };
