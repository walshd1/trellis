"use strict";
/**
 * Small helpers of the hosted (SaaS) mode (src/accounts.js, src/account-orgs.js, src/account-gdpr.js, the routing proxy
 * src/cluster/proxy.js): e-mail parsing in linear time, the e-mail lookup key, signed single-use tokens, passphrase hashing
 * (scrypt, the same format and cost as the administrators' passwords in src/admin.js, but asynchronous so a sign-in never
 * blocks the event loop), and the ZIP writer of the self-service export (src/account-zip.js, re-exported here: stored entries,
 * ZIP64 past 4 GiB or 65535 entries). Node built-ins only. Tests: test/accounts.test.js, test/accounts-zip64.test.js.
 */
const crypto = require("node:crypto");

const EMAIL_MAX = 254, LOCAL_MAX = 64, LABEL_MAX = 63;
const PW_MIN = 10, PW_MAX = 1024;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha256 = s => crypto.createHash("sha256").update(String(s)).digest("hex");

/* ---------- e-mail addresses ---------- */
const LOCAL_OK = new Set("abcdefghijklmnopqrstuvwxyz0123456789!#$%&'*+-/=?^_`{|}~.");
const isAlnum = c => (c >= "a" && c <= "z") || (c >= "0" && c <= "9");
/**
 * Parse an e-mail address in one pass (no regular expression, so no backtracking: CI's no-super-linear-backtracking
 * rule): trimmed, lower-cased, at most 254 characters, one "@", a dot-atom local part of 1–64 characters (no leading,
 * trailing or double dot), a domain of two or more labels of letters, digits and inner hyphens (1–63 each), the last one
 * letters only and at least two long. Quoted local parts, IP literals and non-ASCII addresses are refused. → the
 * normalised address, or null.
 */
function parseEmail(v) {
  if (typeof v !== "string" || v.length > EMAIL_MAX + 64) return null;
  const s = v.trim().toLowerCase();
  if (!s || s.length > EMAIL_MAX) return null;
  const at = s.indexOf("@");
  if (at < 1 || at !== s.lastIndexOf("@") || at > LOCAL_MAX) return null;
  const local = s.slice(0, at), domain = s.slice(at + 1);
  if (local[0] === "." || local[local.length - 1] === ".") return null;
  for (let i = 0; i < local.length; i++) { const c = local[i]; if (!LOCAL_OK.has(c) || (c === "." && local[i + 1] === ".")) return null; }
  if (!domain || domain.length > 253) return null;
  let labels = 0, len = 0, last = "", lastAllAlpha = true;
  for (let i = 0; i <= domain.length; i++) {
    const c = i < domain.length ? domain[i] : ".";
    if (c === ".") {
      if (len === 0 || len > LABEL_MAX || last === "-") return null;
      labels++; len = 0; last = ""; if (i < domain.length) lastAllAlpha = true;
      continue;
    }
    if (!isAlnum(c) && c !== "-") return null;
    if (c === "-" && len === 0) return null;
    if (!(c >= "a" && c <= "z")) lastAllAlpha = false;
    len++; last = c;
  }
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  if (labels < 2 || !lastAllAlpha || tld.length < 2) return null;
  return s;
}
/** The secret-index key of an address (src/store.js lookupSecret: its sha256 is what is kept): a domain-separated hash, so
 * the address itself is never a secret's value; the routing proxy computes the same key to route sign-in and sign-up. */
const emailKey = email => "tae_" + sha256("trellis-account-email-v1\n" + email);

/* ---------- signed tokens ---------- */
/**
 * A token of the form <prefix><random 24 bytes, base64url>.<HMAC-SHA256 tag, 16 bytes, base64url> under the server's
 * SaaS key. The whole token is the secret kept (as its sha256) in the secret index; the tag lets a malformed or forged
 * token be refused before any lookup. Single use and expiry are the stored entry's (src/accounts.js).
 */
function signToken(key, prefix) {
  const body = prefix + crypto.randomBytes(24).toString("base64url");
  return body + "." + crypto.createHmac("sha256", key).update(body).digest().subarray(0, 16).toString("base64url");
}
/** Whether token is <prefix>…<tag> with a valid tag (constant-time comparison). */
function checkToken(key, token, prefix) {
  if (typeof token !== "string" || token.length < prefix.length + 40 || token.length > 120 || !token.startsWith(prefix)) return false;
  const dot = token.lastIndexOf(".");
  if (dot < 0) return false;
  const body = token.slice(0, dot), tag = token.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{32}$/.test(body.slice(prefix.length)) || !/^[A-Za-z0-9_-]{22}$/.test(tag)) return false;
  const want = crypto.createHmac("sha256", key).update(body).digest().subarray(0, 16);
  const got = Buffer.from(tag, "base64url");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
/** A short HMAC of parts under key (CSRF values, WebAuthn challenges) → base64url. */
const mac = (key, ...parts) => crypto.createHmac("sha256", key).update(parts.join("\n")).digest("base64url");

/* ---------- passphrases ---------- */
const scryptAsync = (pw, salt, len, opts) => new Promise((resolve, reject) => crypto.scrypt(pw, salt, len, opts, (e, k) => (e ? reject(e) : resolve(k))));
/** A passphrase → "scrypt$N$r$p$salt$hash" (base64url), the format of src/admin/account-file.js hashPassword. */
async function hashPassphrase(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scryptAsync(String(pw).normalize("NFC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${h.toString("base64url")}`;
}
let DUMMY = null;
/** Whether pw matches stored (constant time; a missing or malformed hash costs the same work against a dummy and fails). */
async function checkPassphrase(pw, stored) {
  const m = /^scrypt\$(\d{1,7})\$(\d{1,2})\$(\d{1,2})\$([A-Za-z0-9_-]{16,64})\$([A-Za-z0-9_-]{32,128})$/.exec(String(stored || ""));
  if (!m) { DUMMY = DUMMY || await hashPassphrase("dummy passphrase for timing"); await checkPassphrase(pw, DUMMY); return false; }
  const want = Buffer.from(m[5], "base64url");
  const N = Number(m[1]), r = Number(m[2]), p = Number(m[3]);
  if (N > 1 << 20 || r > 16 || p > 4) return false;
  const got = await scryptAsync(String(pw == null ? "" : pw).normalize("NFC"), Buffer.from(m[4], "base64url"), want.length, { N, r, p, maxmem: SCRYPT.maxmem * 2 });
  return crypto.timingSafeEqual(got, want);
}
/** A new passphrase's length check → an error message, or "". */
const passphraseProblem = pw => (typeof pw !== "string" || pw.length < PW_MIN || pw.length > PW_MAX ? `the passphrase must be ${PW_MIN} to ${PW_MAX} characters` : "");

/* ---------- the app on other origins (TRELLIS_SYNC_SAAS_APP_ORIGINS, src/accounts.js) ---------- */
const BAD_SCHEMES = new Set(["file", "data", "javascript", "blob", "about", "ws", "wss", "ftp", "null"]);
/**
 * Parse TRELLIS_SYNC_SAAS_APP_ORIGINS: comma-separated exact origins (scheme://host[:port], no path) of app pages that may
 * use the account API with bearer sessions → [origin] (lower case). https:// any host; http:// only a loopback host
 * (localhost, *.localhost, 127.x, [::1]: a desktop shell); a native shell's own scheme (capacitor://localhost,
 * tauri://localhost …). "*", "null", paths and file:, data:, javascript:, blob:, ws: are refused: throws a readable Error.
 */
function appOrigins(raw) {
  const out = [];
  for (const part of String(raw || "").split(/[,\n]/).map(s => s.trim()).filter(Boolean)) {
    const o = part.toLowerCase().replace(/(?<!\/)\/+$/, "");
    const m = /^([a-z][a-z0-9+.-]{0,30}):\/\/([a-z0-9.-]{1,253}|\[[0-9a-f:.]{2,45}\])(:\d{1,5})?$/.exec(o);
    if (!m || BAD_SCHEMES.has(m[1])) throw new Error(`TRELLIS_SYNC_SAAS_APP_ORIGINS: "${part.slice(0, 60)}" is not an origin like https://app.example.com (no "*", path or file:/data: scheme)`);
    const loop = /^(localhost|[a-z0-9-]+\.localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(m[2]);
    if (m[1] === "http" && !loop) throw new Error(`TRELLIS_SYNC_SAAS_APP_ORIGINS: "${part.slice(0, 60)}": plain http only for a loopback host; use https`);
    if (!out.includes(o)) out.push(o);
  }
  return out;
}

/** "Authorization: Bearer tas_…": the account session the app on a listed origin presents (src/accounts.js presented,
 * src/cluster/proxy.js routing by session) → match[1] = the token. */
const SESSION_COOKIE_RE = /^tas_[A-Za-z0-9_.-]{40,80}$/; // a session cookie's value (src/accounts.js; the cluster proxy routes by it)
const SESSION_BEARER_RE = /^Bearer\s+(tas_[A-Za-z0-9_.-]{40,80})\s*$/;
/** A session's public id: what the app sends as X-Trellis-Session so signed answers name the session they were made for
 * (src/transport-sec.js; the session token itself never leaves the cookie). 22 base64url characters. */
const sessionId = token => require("node:crypto").createHash("sha256").update("trellis-session-id\n" + String(token)).digest("base64url").slice(0, 22);

/* ---------- the export's ZIP writer and reader (src/account-zip.js: stored entries, ZIP64 when needed) ---------- */
const { zipWriter, readZip } = require("./account-zip");

module.exports = { appOrigins, parseEmail, emailKey, signToken, checkToken, mac, hashPassphrase, checkPassphrase, passphraseProblem, zipWriter, readZip, sha256, SESSION_BEARER_RE, SESSION_COOKIE_RE, sessionId, PW_MIN, PW_MAX, EMAIL_MAX };
