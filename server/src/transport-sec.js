"use strict";
/**
 * The request / answer security layer (docs/SECURITY-MODEL.md "5h. Server identity, signed answers and proof of
 * possession"; formats in app/lib/transport-sig.js, vendored): what lets a device notice a man in the middle that holds a
 * valid TLS certificate (a rogue or corporate CA) or sits on a plain-http path, and what makes a bearer token stolen in
 * transit useless away from the device that owns it.
 *
 *  - signAnswers(req, res): every answer to the API (/v1/*, /health, the key document) carries X-Trellis-Sig, an ES256
 *    signature by the server's identity key (src/server-key.js) over the status, the request's method and target, the
 *    request's nonce (X-Trellis-Challenge or the proof's), a time, SHA-256 of the body and the ETag. The body is held until
 *    end() (answers are built in memory anyway); a file streamed to the client (attachments, speech models) is hashed
 *    first (res.trellisBodyHash, fileHash below); Server-Sent Events (/v1/events, /v1/live) sign the head in stream mode and
 *    then every frame (a "sig:" line over the frame, the stream's nonce and a frame counter: a dropped, reordered, replayed
 *    or altered frame fails on the client). A request with X-Trellis-Sig-Version: 2 gets a v2 signature, which also covers
 *    SHA-256 of the request's bearer token (an answer for another credential does not verify) and X-Trellis-Epoch (a
 *    cluster node drops the epoch: the routing proxy does not pass it on). A request without a bearer token that names its
 *    cookie session (X-Trellis-Session: the session's public id, src/account-util.js sessionId) gets "s:<that id>" in the
 *    credential field when its cookie is that session, else "s:-" (and src/accounts.js sessionOfRequest then ignores the
 *    cookie), so an answer made for one cookie session does not verify for another.
 *    v1 policy (TRELLIS_SYNC_SIG_V1, sigV1 below): "on" signs v1 for a request that does not ask for v2; "off" leaves
 *    such answers unsigned (the app and the CLI always ask for v2; a client that checks signatures refuses an unsigned
 *    answer, others are unaffected). Unset: decided once per data directory (DATA_DIR/_transport.json): "off" for a new
 *    one, "on" for one that already held a server key, secrets or libraries.
 *  - checkProof(req, auth, token): the device proof (X-Trellis-Proof, ES256 with the device's registered key over method,
 *    target, body hash, time, nonce and SHA-256 of the bearer token). Policy TRELLIS_SYNC_REQUIRE_PROOF: "enrolled" (the
 *    default) requires it for every credential that has a registered key; "all" also refuses full-library credentials
 *    without one (the library token, the setup key and the phrase sign-in register devices only); "off" ignores proofs.
 *    API, capture, member and connection tokens are bearer by design and never need one. Time window ±proofWindowS
 *    (default 120 s); each nonce once per key (in memory, per process: a cluster node serves a library alone, so per node is
 *    enough; a nonce replayed to another node of the same deployment would hit a node that does not hold that library).
 *    The body is checked against the signed hash as it is read: a different body ends the read with 401 before any
 *    handler acts on it.
 *  - plainPublic(req, ip): an authenticated request over plain http from a public address (no TLS, no trusted proxy
 *    saying https) → true, answered 426 unless TRELLIS_SYNC_ALLOW_HTTP=1. Loopback and private addresses (RFC 1918,
 *    CGNAT / Tailscale, link-local, IPv6 ULA) keep working, as in the app's own rule (js/sync/server-on-web.js).
 * API: createTransportSec({config, logger, clock, serverKey, sigV1}) → {wantsSig, signAnswers, checkProof, plainPublic,
 *   startupWarning, fileHash, nonces, sigV1, setSessionIdOf(fn)}; resolveSigV1(config, canWrite); isPrivateAddr(ip).
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const TS = require("../vendor/transport-sig.js");
const { HttpError } = require("./http-util");
const { overTls, safeJsonParse } = require("./security");
const { readState, writeState } = require("./durable-file");

const SIGNED = /^\/(?:v1(?:\/|$)|health\/?$|\.well-known\/trellis-server-key\/?$)/;
// bearer-only or self-authenticated: the replica feed (its own token, a long NDJSON stream), the mail webhook a mail service
// posts to (/v1/email-in/<secret>; creating and turning off that address, POST / DELETE /v1/email-in, is signed: the app
// calls it), the connect endpoint (its own HMAC); none of them is called by a device
const UNSIGNED = /^\/v1\/(?:(?:replica|connect)(?:\/|$)|email-in\/[^/])/;
const BUFFER_MAX = 80 * 1024 * 1024; // an answer held for hashing larger than this is cut (none is: files are hashed first)
const sha = b => crypto.createHash("sha256").update(b).digest("base64url");

/** Whether an address is loopback or private (RFC 1918, CGNAT 100.64/10, link-local, IPv6 loopback, ULA, link-local). */
function isPrivateAddr(ip) {
  let s = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s); if (m) s = m[1];
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) { const a = +v4[1], b = +v4[2]; return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
  if (s.includes(":")) return s === "::1" || /^f[cd][0-9a-f]{0,2}:/.test(s) || /^fe[89ab][0-9a-f]?:/.test(s);
  return s === "localhost";
}

/** The v1 policy for this data directory: config.sigV1 ("on" / "off"), else DATA_DIR/_transport.json, else decided now:
 *  "on" for a directory that already holds data (nothing is written: it stays so), "off" for a new one (written there
 *  when canWrite(), so it stays off once data arrives) → true when v1 is signed. */
function resolveSigV1(config, canWrite = () => true) {
  if (config.sigV1 === "on" || config.sigV1 === "off") return config.sigV1 === "on";
  const dir = config.dataDir; if (!dir) return true;
  const file = path.join(dir, "_transport.json");
  // none yet when missing; a damaged file throws (src/durable-file.js) rather than deciding the policy again
  const j = readState(file, { missing: null, parse: safeJsonParse, valid: x => !!x && typeof x === "object" && typeof x.sigV1 === "boolean" });
  if (j) return j.sigV1;
  let had = false;
  try { had = ["_server-key.json", "_secrets.json", "_secrets.journal"].some(f => fs.existsSync(path.join(dir, f))) || fs.readdirSync(dir).some(n => /^[a-f0-9]{64}$/.test(n)); } catch (e) { had = false; }
  if (!had && canWrite()) { try { writeState(file, JSON.stringify({ sigV1: had, decidedAt: new Date().toISOString() })); } catch (e) { /* read-only: decided again next start */ } }
  return had;
}

function createTransportSec({ config, logger = null, clock = () => new Date(), serverKey, sigV1 = true }) {
  const policy = config.requireProof || "enrolled";
  let sessionIdOf = () => null; // req → the public id of the cookie session it carries (src/accounts.js sessionIdOf)
  const windowS = config.proofWindowS > 0 ? config.proofWindowS : 120;
  const nowS = () => Math.floor(clock().getTime() / 1000);

  /* ---------- answers ---------- */
  const wantsSig = p => SIGNED.test(p) && !UNSIGNED.test(p);
  /** The nonce an answer echoes: the proof's, else X-Trellis-Challenge (when well formed), else none. */
  function nonceOf(req) {
    const p = TS.parseProof(req.headers["x-trellis-proof"]); if (p) return p.nonce;
    const c = String(req.headers["x-trellis-challenge"] || "");
    return TS.RE.nonce.test(c) ? c : null;
  }
  const headerOf = (headers, name) => {
    if (!headers || typeof headers !== "object") return undefined;
    if (Array.isArray(headers)) { for (let i = 0; i + 1 < headers.length; i += 2) if (String(headers[i]).toLowerCase() === name) return headers[i + 1]; return undefined; }
    for (const k of Object.keys(headers)) if (k.toLowerCase() === name) return headers[k];
    return undefined;
  };
  /** Sign every answer res gives to req (see the header). Call before any handler writes. */
  function signAnswers(req, res) {
    if (res.trellisSigning) return;
    res.trellisSigning = true;
    const nonce = nonceOf(req);
    const v2 = req.headers["x-trellis-sig-version"] === "2";
    const bearer = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ""));
    const named = !bearer && v2 ? String(req.headers["x-trellis-session"] || "") : "";
    let cred = bearer ? sha(Buffer.from(bearer[1], "utf8")) : null;
    if (named && /^[A-Za-z0-9_-]{22}$/.test(named)) { let mine = null; try { mine = sessionIdOf(req); } catch (e) { mine = null; } cred = "s:" + (mine && mine === named ? named : "-"); }
    const ow = res.writeHead, owrite = res.write, oend = res.end;
    let head = null, mode = null, sseBuf = "", seq = 0, key = null; const chunks = []; let size = 0;
    const hdr = name => { const v = head ? headerOf(head[head.length - 1], name) : undefined; return v !== undefined ? v : res.getHeader(name); };
    const status = () => (head && typeof head[0] === "number" ? head[0] : res.statusCode);
    function flushHead(m, bodyHash) {
      key = v2 || sigV1 ? serverKey.get() : null; // TRELLIS_SYNC_SIG_V1=off: v1 is not signed
      if (key) {
        const t = nowS(); const etag = hdr("etag");
        const hh = head && head[head.length - 1];
        if (v2 && config.cluster) { res.removeHeader("X-Trellis-Epoch"); if (hh && typeof hh === "object" && !Array.isArray(hh)) for (const k of Object.keys(hh)) if (k.toLowerCase() === "x-trellis-epoch") delete hh[k]; }
        const epoch = v2 && !config.cluster ? hdr("x-trellis-epoch") : null;
        const text = TS.respText({ v: v2 ? 2 : 1, kid: key.kid, status: status(), method: req.method, target: String(req.url), nonce, t, mode: m, bodyHash, etag: etag == null ? "" : String(etag), cred, epoch: epoch == null ? null : String(epoch) });
        res.setHeader("X-Trellis-Sig", TS.fmtSig({ v: v2 ? 2 : 1, kid: key.kid, t, nonce, mode: m, sig: crypto.sign("sha256", Buffer.from(text), { key: key.key, dsaEncoding: "ieee-p1363" }).toString("base64url") }));
      }
      if (head) ow.apply(res, head);
    }
    const isSse = () => /^text\/event-stream/i.test(String(hdr("content-type") || ""));
    function sseFrames(text) {
      sseBuf += text; const { frames, rest } = TS.splitFrames(sseBuf); sseBuf = rest;
      let out = "";
      for (const f of frames) {
        if (!f) continue;
        if (!key) { out += f + "\n\n"; continue; }
        seq++;
        const sig = crypto.sign("sha256", Buffer.from(TS.sseText({ kid: key.kid, nonce, seq, frameHash: sha(Buffer.from(f, "utf8")) })), { key: key.key, dsaEncoding: "ieee-p1363" }).toString("base64url");
        out += f + "\nsig: " + sig + "\n\n";
      }
      return out;
    }
    function start() {
      if (mode) return;
      if (isSse()) { mode = "sse"; flushHead("s", "-"); }
      else if (res.trellisBodyHash) { mode = "stream"; flushHead("b", res.trellisBodyHash); }
      else mode = "buffer";
    }
    res.writeHead = function (st, a, b) { head = [st, a, b].filter(x => x !== undefined); if (typeof st === "number") res.statusCode = st; return res; };
    res.flushHeaders = function () { start(); };
    res.write = function (chunk, enc, cb) {
      start();
      if (typeof enc === "function") { cb = enc; enc = undefined; }
      const buf = chunk == null ? Buffer.alloc(0) : Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === "string" ? enc : "utf8");
      if (mode === "sse") { const o = sseFrames(buf.toString("utf8")); return o ? owrite.call(res, o, "utf8", cb) : (cb && process.nextTick(cb), true); }
      if (mode === "stream") return owrite.call(res, buf, cb);
      size += buf.length; if (size > BUFFER_MAX) { res.destroy(new Error("answer too large to sign")); return false; }
      chunks.push(buf); if (cb) process.nextTick(cb); return true;
    };
    res.end = function (chunk, enc, cb) {
      if (typeof chunk === "function") { cb = chunk; chunk = undefined; } else if (typeof enc === "function") { cb = enc; enc = undefined; }
      if (!mode) start();
      const buf = chunk == null ? null : Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === "string" ? enc : "utf8");
      if (mode === "sse") { const o = (buf ? sseFrames(buf.toString("utf8")) : "") + (sseBuf ? sseFrames("\n\n") : ""); return oend.call(res, o || undefined, cb); }
      if (mode === "stream") return oend.call(res, buf || undefined, cb);
      if (buf) chunks.push(buf);
      const body = Buffer.concat(chunks);
      flushHead("b", sha(body));
      return oend.call(res, body.length ? body : undefined, cb);
    };
  }
  /** SHA-256 (base64url) of a file, cached by path, inode, size, modification and change time (attachments and models are
   *  streamed; a stale hash would make the answer fail its signature check on the device). */
  const fileHashes = new Map();
  async function fileHash(full, st, fh) {
    const k = `${full}|${st.ino}|${st.size}|${st.mtimeMs}|${st.ctimeMs}`; const hit = fileHashes.get(k); if (hit) return hit;
    const h = crypto.createHash("sha256");
    // fh (an open FileHandle): hash the first st.size bytes of the file that is then streamed, not whatever the path names now
    const src = () => fh ? fh.createReadStream({ start: 0, end: st.size - 1, autoClose: false }) : fs.createReadStream(full);
    if (!fh || st.size > 0) await new Promise((resolve, reject) => src().on("data", d => h.update(d)).on("error", reject).on("end", resolve));
    const v = h.digest("base64url"); if (fileHashes.size > 2000) fileHashes.clear(); fileHashes.set(k, v); return v;
  }

  /* ---------- device proofs ---------- */
  // each nonce once per key within the window: key id → Map(nonce → expiry s); bounded per key and overall
  const nonces = new Map(); let nonceCount = 0;
  const PER_KEY = 5000, ALL = 200000;
  function sweep(t) { for (const [k, m] of nonces) { for (const [n, exp] of m) if (exp < t) { m.delete(n); nonceCount--; } if (!m.size) nonces.delete(k); } }
  /** Record nonce for key id → false when it was seen inside the window (a replay). */
  function freshNonce(keyId, nonce, t) {
    let m = nonces.get(keyId);
    if (m && m.has(nonce) && m.get(nonce) >= t) return false;
    if (nonceCount >= ALL) sweep(t);
    if (!m) { m = new Map(); nonces.set(keyId, m); }
    if (m.size >= PER_KEY) { for (const [n, exp] of m) if (exp < t) { m.delete(n); nonceCount--; } }
    if (m.size >= PER_KEY) throw new HttpError(429, "too many signed requests for this device; try again in a minute", { code: "proof_rate" });
    if (nonceCount >= ALL) { const first = nonces.keys().next().value; const fm = nonces.get(first); nonceCount -= fm.size; nonces.delete(first); if (logger) logger.warn("proof nonce cache full; the oldest key's nonces were dropped"); }
    m.set(nonce, t + windowS + 5); nonceCount++;
    return true;
  }
  const keyObjs = new Map();
  function pubKey(spki) {
    let k = keyObjs.get(spki);
    if (!k) { k = crypto.createPublicKey({ key: Buffer.from(spki, "base64url"), format: "der", type: "spki" }); if (keyObjs.size > 5000) keyObjs.clear(); keyObjs.set(spki, k); }
    return k;
  }
  const refuse = (code, msg, extra) => new HttpError(401, msg, Object.assign({ code }, extra || {}));
  /** Whether a request may carry a body (a declared length above 0 or chunked). */
  const hasBody = req => (Number(req.headers["content-length"]) > 0) || !!req.headers["transfer-encoding"];
  /** Check that the body read later hashes to bodyHash: a mismatch ends the read with an error (401) instead of "end". */
  function bindBody(req, bodyHash) {
    if (!hasBody(req)) { if (bodyHash !== TS.EMPTY) throw refuse("proof_invalid", "the request proof covers a body this request does not have"); return; }
    const h = crypto.createHash("sha256"); const emit = req.emit;
    req.emit = function (ev, ...a) {
      if (ev === "data" && a[0]) h.update(a[0]);
      else if (ev === "end") {
        req.emit = emit;
        if (h.digest("base64url") !== bodyHash) { req.trellisBodyRefused = true; return emit.call(this, "error", refuse("proof_body", "the request body is not the one the device signed")); }
      }
      return emit.call(this, ev, ...a);
    };
  }
  /**
   * The proof rule for an authenticated request (see the header). auth from app.js authenticate (proofKey / proofKeyId for
   * a device with a registered key), token: the bearer token it presented. opts.bootstrap: a route a credential without a
   * key may still use under "all" (device registration, key enrolment). → {bound, legacy}; throws 401 {code} when refused.
   */
  function checkProof(req, auth, token, opts = {}) {
    if (policy === "off" || !auth || auth.removed) return { bound: false, legacy: false };
    const raw = req.headers["x-trellis-proof"];
    if (!auth.proofKey) {
      const full = auth.kind === "full";
      if (policy === "all" && full && !opts.bootstrap) throw refuse("proof_required", "this server requires every library credential to be bound to a device key (TRELLIS_SYNC_REQUIRE_PROOF=all): pair this device again");
      return { bound: false, legacy: full };
    }
    if (!raw) throw refuse("proof_required", "this device's credential is bound to its device key: the request must carry a proof (X-Trellis-Proof)");
    return verifyProof(req, auth.proofKey, auth.proofKeyId, token);
  }
  /** Verify X-Trellis-Proof against key spki (key id keyId) and token; record the nonce; bind the body. */
  function verifyProof(req, spki, keyId, token) {
    const p = TS.parseProof(req.headers["x-trellis-proof"]);
    if (!p) throw refuse("proof_invalid", "the request proof is malformed");
    if (p.keyId !== keyId) throw refuse("proof_invalid", "the request proof was made with another key than this device's");
    const t = nowS();
    if (Math.abs(p.t - t) > windowS) throw refuse("proof_stale", "the request proof is too old or from the future: check this device's clock", { serverTime: t });
    const ch = req.headers["x-trellis-challenge"];
    if (ch !== undefined && ch !== p.nonce) throw refuse("proof_invalid", "the request's challenge and proof nonce differ");
    const text = TS.proofText({ method: req.method, target: String(req.url), bodyHash: p.bodyHash, t: p.t, nonce: p.nonce, tokenHash: sha(Buffer.from(String(token), "utf8")) });
    let ok = false;
    try { ok = crypto.verify("sha256", Buffer.from(text), { key: pubKey(spki), dsaEncoding: "ieee-p1363" }, Buffer.from(p.sig, "base64url")); } catch { ok = false; }
    if (!ok) throw refuse("proof_invalid", "the request proof does not verify with this device's key");
    if (!freshNonce(keyId, p.nonce, t)) throw refuse("proof_replayed", "this request proof was already used");
    bindBody(req, p.bodyHash);
    return { bound: true, legacy: false };
  }

  /* ---------- transport ---------- */
  /** An authenticated request on plain http from a public address (see the header) → true (answer 426). */
  function plainPublic(req, ip) {
    if (config.allowHttp || overTls(req, config)) return false;
    if (config.trustProxy || req.trellisProxied) {
      const xfp = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
      if (!xfp || xfp !== "http") return false; // a trusted proxy that says nothing: it may terminate TLS without saying so
    }
    return !isPrivateAddr(ip);
  }
  /** The start-up warning for a listener that would refuse public plain-http clients (or allow them with ALLOW_HTTP). */
  function startupWarning() {
    const loop = /^(127\.|::1$|localhost$)/.test(String(config.host || ""));
    if (loop || config.trustProxy || /^https:/i.test(config.publicUrl || "")) return null;
    return config.allowHttp
      ? "TRELLIS_SYNC_ALLOW_HTTP=1: authenticated requests over plain http from public addresses are accepted; tokens and data cross the network unencrypted (signed answers still show tampering). Use it only in a lab"
      : "this server listens on plain http on a non-loopback address without a trusted TLS proxy: authenticated requests from public addresses are refused (426); private and loopback addresses work. Put a TLS proxy in front (TRELLIS_SYNC_TRUST_PROXY) or set TRELLIS_SYNC_PUBLIC_URL=https://…";
  }
  return { wantsSig, signAnswers, checkProof, verifyProof, plainPublic, startupWarning, fileHash, nonces, policy, windowS, sigV1, setSessionIdOf: fn => { sessionIdOf = typeof fn === "function" ? fn : () => null; } };
}

module.exports = { createTransportSec, resolveSigV1, isPrivateAddr };
