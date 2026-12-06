"use strict";
/**
 * Small helpers of the hosted (SaaS) mode (src/accounts.js, src/account-orgs.js, src/account-gdpr.js, the routing proxy
 * src/cluster/proxy.js): e-mail parsing in linear time, the e-mail lookup key, signed single-use tokens, passphrase hashing
 * (scrypt, the same format and cost as the administrators' passwords in src/admin.js, but asynchronous so a sign-in never
 * blocks the event loop), and a minimal ZIP writer (stored entries) for the self-service export. Node built-ins only.
 * Tests: test/p-accounts.test.js.
 */
const crypto = require("node:crypto");
const zlib = require("node:zlib");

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
/** A passphrase → "scrypt$N$r$p$salt$hash" (base64url), the format of src/admin.js hashPassword. */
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

/* ---------- a minimal ZIP writer (stored, no compression; files under 4 GB, fewer than 65535 entries) ---------- */
/** A ZIP writer onto a writable stream: add(name, Buffer) (awaits back-pressure), finish(). Names are forward-slash paths. */
function zipWriter(out) {
  const central = []; let offset = 0;
  const write = buf => new Promise((resolve, reject) => { offset += buf.length; if (out.write(buf)) resolve(); else { out.once("drain", resolve); out.once("error", reject); } });
  const dosTime = d => ({ time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2), date: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() });
  async function add(name, data, when = new Date()) {
    if (central.length >= 65534) throw new Error("too many files for one export");
    const nameBuf = Buffer.from(String(name).replace(/^\/+/, ""), "utf8");
    const body = Buffer.isBuffer(data) ? data : Buffer.from(String(data), "utf8");
    if (body.length >= 0xffffffff || offset >= 0xffffffff - body.length - 1024) throw new Error("the export is larger than 4 GB");
    const crc = zlib.crc32(body) >>> 0; const { time, date } = dosTime(when);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(body.length, 22);
    h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    central.push({ nameBuf, crc, size: body.length, offset, time, date });
    await write(Buffer.concat([h, nameBuf])); await write(body);
  }
  async function finish() {
    const start = offset; const parts = [];
    for (const e of central) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.time, 12); c.writeUInt16LE(e.date, 14); c.writeUInt32LE(e.crc, 16); c.writeUInt32LE(e.size, 20); c.writeUInt32LE(e.size, 24);
      c.writeUInt16LE(e.nameBuf.length, 28); c.writeUInt32LE(e.offset, 42);
      parts.push(c, e.nameBuf);
    }
    const cd = Buffer.concat(parts);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(start, 16);
    await write(Buffer.concat([cd, end]));
  }
  return { add, finish, get count() { return central.length; } };
}
/** Read a stored ZIP (what zipWriter makes) → [{name, data}] (tests, the operator CLI's self-check). */
function readZip(buf) {
  const out = []; let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18), n = buf.readUInt16LE(i + 26), x = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + n).toString("utf8"); const s = i + 30 + n + x;
    out.push({ name, data: buf.subarray(s, s + size) }); i = s + size;
  }
  return out;
}

module.exports = { parseEmail, emailKey, signToken, checkToken, mac, hashPassphrase, checkPassphrase, passphraseProblem, zipWriter, readZip, sha256, PW_MIN, PW_MAX, EMAIL_MAX };
