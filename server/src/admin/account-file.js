"use strict";
/**
 * The administrators' account file, DATA_DIR/_admin.json (its fields: src/admin.js): reading and writing it, password
 * hashing, and what an administrator's record says about their second factors. Shared with the host's command line
 * (src/admin-cli.js). No requests and no sessions here.
 *
 * Loaded by: src/admin.js and src/admin/*.js. Tests: test/admin-second-factor.test.js, test/admin-webauthn.test.js,
 * test/state-file.test.js.
 */
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("../trellis");
const { safeJsonParse } = require("../security");
const { noteWrite } = require("../ha-feed"); // replication change feed (package n-ha)
const { readState, writeState } = require("../durable-file");

const FILE = "_admin.json";
const NAME_RE = /^[A-Za-z0-9._@+-]{1,64}$/;
const PW_MIN = 10, PW_MAX = 1024;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
/** A random id of n bytes, base64url. */
const rid = (n = 9) => crypto.randomBytes(n).toString("base64url");
const isObj = j => !!j && typeof j === "object" && !Array.isArray(j);

/* ---------- passwords ---------- */
/** A password → "scrypt$N$r$p$salt$hash" (base64url). */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw).normalize("NFC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${h.toString("base64url")}`;
}
let DUMMY = null; // checked against for an unknown name, so both answers take the same work
const scryptAsync = (pw, salt, len, opts) => new Promise((ok, no) => crypto.scrypt(pw, salt, len, opts, (e, k) => e ? no(e) : ok(k)));
/** Whether pw matches stored (constant time; a missing or malformed hash is checked against a dummy and fails). The hash
 * runs on the libuv thread pool, so a sign-in does not hold the event loop for the scrypt work. */
async function checkPassword(pw, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(String(stored || ""));
  if (!m) { DUMMY = DUMMY || hashPassword("dummy password for timing"); await checkPassword(pw, DUMMY); return false; }
  const want = Buffer.from(m[5], "base64url");
  const got = await scryptAsync(String(pw).normalize("NFC"), Buffer.from(m[4], "base64url"), want.length, { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(got, want) && !!stored;
}
/** Refuse a password that is too short or too long (400). */
function checkNewPassword(pw) {
  if (typeof pw !== "string" || pw.length < PW_MIN || pw.length > PW_MAX) throw new HttpError(400, `the password must be ${PW_MIN} to ${PW_MAX} characters`, { code: "weak_password" });
}

/* ---------- the account file (shared with the host's command line, src/admin-cli.js) ---------- */
/** DATA_DIR/_admin.json, read fresh → {v, admins, sessions}. */
function loadDb(dataDir) {
  // fails closed (src/durable-file.js): only a missing file is "no administrator yet"; a damaged one throws
  const j = readState(path.join(dataDir, FILE), { missing: () => ({}), parse: safeJsonParse, valid: isObj });
  if (!j.admins || typeof j.admins !== "object" || Array.isArray(j.admins)) j.admins = {};
  if (!j.sessions || typeof j.sessions !== "object" || Array.isArray(j.sessions)) j.sessions = {};
  if (!j.settings || typeof j.settings !== "object" || Array.isArray(j.settings)) j.settings = {};
  j.v = 1; return j;
}
/** Write DATA_DIR/_admin.json (src/durable-file.js: temporary file, mode 0600, fsynced, renamed over it). */
function saveDb(dataDir, j) {
  const f = path.join(dataDir, FILE);
  writeState(f, JSON.stringify(j));
  noteWrite(f);
}
/** Whether an administrator has a confirmed TOTP authenticator. */
const totpOn = a => !!(a && a.totp && a.totp.confirmedAt);
/** An administrator's registered passkeys / security keys (always an array). */
const passkeysOf = a => (a && Array.isArray(a.passkeys) ? a.passkeys : []);
/** Whether an administrator has a second factor of this server's own (TOTP or a passkey). */
const localFactor = a => totpOn(a) || passkeysOf(a).length > 0;
/** Whether an administrator has a working second factor (TOTP, a passkey, or a single sign-on trusted for MFA). */
const hasMfa = a => !!(a && (localFactor(a) || a.oidcMfaAt));
/** Whether phishing-resistant MFA is required of a (the host's setting, the server setting, or a's own flag). */
const prRequired = (config, j, a) => !!(config.adminRequirePhishingResistant || (j && j.settings && j.settings.requirePhishingResistant) || (a && a.requirePr));
/** The amr value of a passkey: "swk" for a synced (backup-eligible) passkey, else "hwk" (a device-bound key). */
const pkKind = pk => (pk && pk.be ? "swk" : "hwk");
/** Whether any administrator with a second factor exists: then the setup key is bootstrap-only. */
const enrolledIn = j => Object.values(j.admins).some(hasMfa);
/** A new administrator record (pw: a password hash or null for single sign-on only). */
const newAdmin = (name, pw, extra = {}) => Object.assign({ id: rid(), name, pw, createdAt: new Date().toISOString(), totp: null, totpPending: null, recovery: [], oidc: [] }, extra);
/** The administrator called name (case-insensitive), or null. */
const byName = (j, name) => Object.values(j.admins).find(a => String(a.name).toLowerCase() === String(name || "").toLowerCase()) || null;

module.exports = { FILE, NAME_RE, PW_MAX, rid, hashPassword, checkPassword, checkNewPassword, loadDb, saveDb, totpOn, passkeysOf, localFactor, hasMfa, prRequired, pkKind, enrolledIn, newAdmin, byName };
