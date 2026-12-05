"use strict";
/**
 * HTTP client of the `trellis` command-line client: the sync server's REST API with the token in the Authorization header.
 *   - https only; plain http only to a loopback host (127.0.0.0/8, ::1, localhost), unless insecureHttp (--insecure-http or
 *     "insecureHttp": true in the config), which warns on every run;
 *   - redirects are not followed (a redirect could carry the token elsewhere): a 3xx is an error;
 *   - every answer is read up to a size limit (16 MB, 80 MB for the snapshot / encrypted envelope) and parsed with the app's
 *     safe JSON parser (app/lib/sync-merge.js safeJSON through src/security.js safeJsonParse): no prototype keys, bounded depth;
 *   - error messages carry the status and the server's `error` text (cleaned of control characters), never the token or a
 *     request header.
 */
const { safeJsonParse } = require("../security");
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
  const base = (u.origin + u.pathname).replace(/\/+$/, "");
  return { base, warning };
}

async function readCapped(res, max) {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > max) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new CliError(`the server's answer is too large (${len} bytes; limit ${max})`); }
  if (!res.body) return "";
  const reader = res.body.getReader(); const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await reader.cancel(); } catch { /* ignore */ } throw new CliError(`the server's answer is too large (more than ${max} bytes)`); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** A REST client. token is kept in this closure only. */
function createClient({ url, token, insecureHttp = false, fetchImpl = globalThis.fetch, warn = () => {} }) {
  const { base, warning } = checkUrl(url, { insecureHttp });
  if (warning) warn(warning);
  if (!token) throw new CliError("no token: run `trellis login`, or set TRELLIS_TOKEN", 2);
  async function request(method, p, { body, ifMatch, max = MAX_JSON, raw = false } = {}) {
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json", "X-Trellis-Device": "trellis-cli" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (ifMatch) headers["If-Match"] = ifMatch;
    let res;
    try { res = await fetchImpl(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }); }
    catch (e) { throw new CliError(`can't reach the server at ${clean(base)}: ${clean((e && e.cause && e.cause.code) || (e && e.name === "TimeoutError" ? "timed out" : e && e.message) || "network error")}`); }
    if (res.status >= 300 && res.status < 400 && res.status !== 304) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new ApiError(res.status, `the server answered with a redirect (${res.status}); use its final https address`); }
    const text = res.status === 304 ? "" : await readCapped(res, max);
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
  return { base, request, MAX_DATA };
}

module.exports = { createClient, checkUrl, isLoopback, ApiError, MAX_JSON, MAX_DATA };
