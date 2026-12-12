"use strict";
/**
 * A minimal Stripe client and the webhook signature check (package p-billing; src/billing.js), written from Stripe's
 * public API reference with Node built-ins only (no SDK). Tests: test/p-billing.test.js against a local fake Stripe server.
 *
 * Requests: form-encoded bodies (nested keys as a[b][0][c]), "Authorization: Bearer <key>", an Idempotency-Key on every
 * POST (one per logical operation, reused by the single retry after a network error, a 409 lock, a 429 or a 5xx), a
 * 20 s time-out, answers of at most 1 MB. Errors carry Stripe's error type, code and message, and the HTTP status; the key
 * never appears in an error, a log line or an answer.
 *
 * Webhooks (Stripe's "Check the webhook signatures"): the Stripe-Signature header is "t=<unix seconds>,v1=<hex>[,v1=…]";
 * the signed payload is "<t>.<raw body>" and v1 is its HMAC-SHA256 under the endpoint's secret. verifySignature compares
 * every v1 against every configured secret in constant time and refuses a timestamp more than the tolerance away from now.
 *
 * API: createStripe({key, base, timeoutMs, retryDelayMs}) → {request(method, path, params, {idempotencyKey}), post(path,
 * params, idemKey), get(path), del(path)}; formEncode(obj); verifySignature(raw, header, secrets, toleranceSec,
 * nowSec) → {ok, reason, t}; sign(raw, secret, t) (tests and docs: the header Stripe would send).
 */
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");

const MAX_ANSWER = 1024 * 1024;

/** Stripe's form encoding of a nested object: {a: {b: [1, {c: 2}]}} → "a[b][0]=1&a[b][1][c]=2" (null / undefined left out). */
function formEncode(obj, prefix = "", out = []) {
  if (obj === null || obj === undefined) return out;
  if (typeof obj !== "object") { out.push(encodeURIComponent(prefix) + "=" + encodeURIComponent(typeof obj === "boolean" ? String(obj) : String(obj))); return out; }
  const entries = Array.isArray(obj) ? obj.map((v, i) => [String(i), v]) : Object.entries(obj);
  for (const [k, v] of entries) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  return out;
}

/** An error from Stripe or the network: message, status (0: no answer), type, code; never the key or the request body. */
class StripeError extends Error {
  constructor(message, { status = 0, type = "", code = "" } = {}) { super(message); this.name = "StripeError"; this.status = status; this.type = type; this.code = code; }
}

/** A Stripe client for key at base (https://api.stripe.com, or a loopback http fake in tests). */
function createStripe({ key, base = "https://api.stripe.com", timeoutMs = 20000, retryDelayMs = 300 }) {
  const root = new URL(base);
  const lib = root.protocol === "http:" ? http : https;
  /** One HTTP exchange → {status, json}; rejects StripeError(status 0) on a network error or time-out. */
  function once(method, path, body, idem) {
    return new Promise((resolve, reject) => {
      const headers = { Authorization: "Bearer " + key, Accept: "application/json", "User-Agent": "TrellisSync-billing" };
      if (body !== null) { headers["Content-Type"] = "application/x-www-form-urlencoded"; headers["Content-Length"] = String(Buffer.byteLength(body)); }
      if (idem) headers["Idempotency-Key"] = idem;
      const req = lib.request({ protocol: root.protocol, hostname: root.hostname, port: root.port || undefined, method, path, headers, timeout: timeoutMs }, res => {
        const chunks = []; let n = 0;
        res.on("data", c => { n += c.length; if (n > MAX_ANSWER) { req.destroy(new Error("answer too large")); return; } chunks.push(c); });
        res.on("end", () => {
          let json = null; try { json = safeJsonParse(Buffer.concat(chunks).toString("utf8"), { maxBytes: MAX_ANSWER, maxDepth: 32 }); } catch (e) { json = null; }
          resolve({ status: res.statusCode || 0, json });
        });
        res.on("error", e => reject(new StripeError("Stripe answer interrupted: " + String(e.code || e.message).slice(0, 60))));
      });
      req.on("timeout", () => req.destroy(new Error("timed out")));
      req.on("error", e => reject(new StripeError("Stripe could not be reached: " + String(e.code || e.message).slice(0, 60))));
      if (body !== null) req.write(body);
      req.end();
    });
  }
  /**
   * Call the API: method, path (/v1/…), params (form-encoded for POST, query for GET) → the answer's JSON. A POST gets
   * opts.idempotencyKey (else a random one); network errors, 409 (idempotency lock), 429 and 5xx are retried once with the
   * same key. Throws StripeError on anything but 2xx.
   */
  async function request(method, path, params = null, { idempotencyKey = null } = {}) {
    if (!/^\/v1\/[A-Za-z0-9_/.-]{1,200}$/.test(path.split("?")[0])) throw new StripeError("bad Stripe path");
    const form = params ? formEncode(params).join("&") : "";
    const isPost = method === "POST";
    const fullPath = !isPost && form ? path + (path.includes("?") ? "&" : "?") + form : path;
    const idem = isPost ? idempotencyKey || crypto.randomUUID() : null; // GET and DELETE are idempotent already
    let r, last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { r = await once(method, fullPath, isPost ? form : null, idem); } catch (e) { last = e; r = null; }
      if (r && !(r.status === 409 || r.status === 429 || r.status >= 500)) break;
      if (attempt === 0) await new Promise(res => setTimeout(res, retryDelayMs));
    }
    if (!r) throw last || new StripeError("Stripe could not be reached");
    if (r.status >= 200 && r.status < 300 && r.json && typeof r.json === "object") return r.json;
    const err = r.json && r.json.error && typeof r.json.error === "object" ? r.json.error : {};
    throw new StripeError("Stripe: " + String(err.message || "error " + r.status).slice(0, 300), { status: r.status, type: String(err.type || "").slice(0, 60), code: String(err.code || "").slice(0, 60) });
  }
  return {
    request,
    post: (path, params, idempotencyKey) => request("POST", path, params, { idempotencyKey }),
    get: (path, params) => request("GET", path, params || null),
    del: path => request("DELETE", path, null),
  };
}

/** The Stripe-Signature header for raw (Buffer | string) under secret at unix time t (tests; the fake Stripe server). */
function sign(raw, secret, t) {
  const v1 = crypto.createHmac("sha256", secret).update(String(t) + ".").update(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw))).digest("hex");
  return `t=${t},v1=${v1}`;
}

/**
 * Check a webhook's Stripe-Signature header against the raw body (Buffer) → {ok: true, t} or {ok: false, reason:
 * "missing" | "malformed" | "stale" | "mismatch"}. secrets: the endpoint's signing secrets (any may match); toleranceSec:
 * the largest allowed distance between t and nowSec. Every comparison is constant-time.
 */
function verifySignature(raw, header, secrets, toleranceSec, nowSec) {
  const h = String(header || "");
  if (!h) return { ok: false, reason: "missing" };
  if (h.length > 2048) return { ok: false, reason: "malformed" };
  let t = null; const v1 = [];
  for (const part of h.split(",")) {
    const i = part.indexOf("="); if (i < 1) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t" && /^\d{1,12}$/.test(v)) t = Number(v);
    else if (k === "v1" && /^[a-f0-9]{64}$/.test(v)) v1.push(Buffer.from(v, "hex"));
  }
  if (t === null || !v1.length) return { ok: false, reason: "malformed" };
  if (Math.abs(nowSec - t) > toleranceSec) return { ok: false, reason: "stale", t };
  let match = false;
  for (const s of secrets) {
    const want = crypto.createHmac("sha256", s).update(String(t) + ".").update(raw).digest();
    for (const got of v1) if (got.length === want.length && crypto.timingSafeEqual(got, want)) match = true; // no early exit
  }
  return match ? { ok: true, t } : { ok: false, reason: "mismatch", t };
}

module.exports = { createStripe, formEncode, verifySignature, sign, StripeError };
