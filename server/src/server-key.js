"use strict";
/**
 * The server's identity key (docs/SECURITY-MODEL.md "5h. Server identity, signed answers and proof of possession"): an
 * ECDSA P-256 key pair ("ES256", the device identity's algorithm, verified by WebCrypto in every browser and WebView the app
 * runs in) made on first start and kept in DATA_DIR/_server-key.json (mode 0600, written durably: src/durable-file.js), or
 * in TRELLIS_SYNC_SERVER_KEY_FILE (a cluster's nodes share one file: one identity per deployment). The key signs every
 * answer to the API (src/transport-sec.js); clients pin it on first use and refuse answers it did not sign.
 *
 * kid = base64url(SHA-256(SPKI DER))[0..22]; fingerprint = base32 of SHA-256(SPKI) in 6 groups of 4 (app/lib/transport-sig.js,
 * vendored). GET /.well-known/trellis-server-key → document(): {kid, publicKey, alg, createdAt, fingerprint, previous,
 * rotation}.
 *
 * Rotation (`trellis-sync-server key rotate`, rotate() below): a new key; a statement "trellis-rotate-v1 | oldKid | newKid |
 * newPublicKey | issuedAt | overlapUntil" signed by the old key AND the new one; the old key is listed as previous until
 * overlapUntil (default 30 days). A pinned client that sees the new kid follows the statement only inside that window
 * (chains of statements included); later, or after `key rotate --compromised` (no statement: the old key is not trusted to
 * vouch for anything), every client stops and asks its user to compare the new fingerprint (the admin page shows it).
 *
 * File: {v: 1, alg, current: {kid, publicKey, privateKey (PKCS#8 DER base64url), createdAt}, previous: [{kid, publicKey,
 * retiredAt, until}], rotations: [statement]}. The running server reads it again when its modification time changes
 * (checked at most every 5 s), so a rotation needs no restart; a warm standby (TRELLIS_SYNC_ROLE=standby) never makes a key:
 * it serves the primary's, replicated with the data directory, so a promotion keeps the identity.
 * A cluster node never makes a key either: it needs TRELLIS_SYNC_SERVER_KEY_FILE pointing at one file every node shares, made
 * once with `trellis-sync-server key init --file FILE`, and refuses to start without it (src/config.js, src/app.js).
 * API: createServerKey({config, logger, clock, canCreate}) → {get(), sign(text), document(), fingerprint(), kid(), file};
 *      init(file, {clock}) → {kid, fingerprint} (a new key file; refuses to overwrite one);
 *      rotate(file, {compromised, overlapDays, clock}) → {old, current, statement}; main(argv, io) (the CLI).
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { writeDurable } = require("./durable-file");
const { safeJsonParse } = require("./security");
const TS = require("../vendor/transport-sig.js");

const FILE = "_server-key.json";
const ALG = "ES256";
const DAY = 24 * 3600 * 1000;
const RECHECK_MS = 5000;

const kidOfDer = der => crypto.createHash("sha256").update(der).digest().subarray(0, 16).toString("base64url");
const fingerprintOfDer = der => TS.fmtFingerprint(TS.base32(crypto.createHash("sha256").update(der).digest()).slice(0, 24));
/** A new key pair → the file's key record. */
function newKey(now) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const der = publicKey.export({ type: "spki", format: "der" });
  return { kid: kidOfDer(der), publicKey: der.toString("base64url"), privateKey: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64url"), createdAt: new Date(now).toISOString() };
}
const privOf = rec => crypto.createPrivateKey({ key: Buffer.from(rec.privateKey, "base64url"), format: "der", type: "pkcs8" });
/** ES256 signature (P1363, base64url) of text with a private KeyObject. */
const signWith = (key, text) => crypto.sign("sha256", Buffer.from(String(text), "utf8"), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
/** Whether sig is key spki's (base64url SPKI DER) ES256 signature of text. */
function verifyWith(spki, text, sig) {
  try { return crypto.verify("sha256", Buffer.from(String(text), "utf8"), { key: crypto.createPublicKey({ key: Buffer.from(spki, "base64url"), format: "der", type: "spki" }), dsaEncoding: "ieee-p1363" }, Buffer.from(String(sig), "base64url")); } catch { return false; }
}

/** Read and check a key file → the parsed record, or null when it does not exist. Throws on a damaged file. */
function readKeyFile(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  const j = safeJsonParse(text, { maxDepth: 8 });
  const c = j && j.current;
  if (!c || typeof c.privateKey !== "string" || typeof c.publicKey !== "string") throw new Error(`${file} is not a Trellis server key file`);
  const der = Buffer.from(c.publicKey, "base64url");
  if (kidOfDer(der) !== c.kid) throw new Error(`${file}: the key id does not match the public key`);
  // the private key must belong to the public key
  const probe = "trellis-key-check";
  if (!verifyWith(c.publicKey, probe, signWith(privOf(c), probe))) throw new Error(`${file}: the private key does not match the public key`);
  return { v: 1, alg: ALG, current: c, previous: Array.isArray(j.previous) ? j.previous.filter(p => p && typeof p.kid === "string" && typeof p.publicKey === "string") : [], rotations: Array.isArray(j.rotations) ? j.rotations.filter(r => r && typeof r === "object") : [] };
}
function writeKeyFile(file, rec) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeDurable(file, JSON.stringify(rec, null, 1) + "\n");
  try { fs.chmodSync(file, 0o600); } catch { /* not every platform */ }
  require("./ha-feed").noteWrite(file); // a standby copies a new or rotated key at once (no-op without a feed; never throws)
}

function createServerKey({ config, logger = null, clock = () => new Date(), canCreate = () => true }) {
  const file = config.serverKeyFile || path.join(config.dataDir, FILE);
  let rec = null, priv = null, mtime = -1, checkedAt = 0;
  const now = () => clock().getTime();
  function load(force) {
    const t = Date.now();
    if (!force && rec && t - checkedAt < RECHECK_MS) return rec;
    checkedAt = t;
    let st = null; try { st = fs.statSync(file); } catch { st = null; }
    if (st && rec && st.mtimeMs === mtime) return rec;
    if (!st) {
      if (!canCreate()) return rec; // a standby: the primary's key arrives with the replicated data directory
      const fresh = { v: 1, alg: ALG, current: newKey(now()), previous: [], rotations: [] };
      writeKeyFile(file, fresh);
      if (logger) logger.info("server identity key created", { kid: fresh.current.kid, fingerprint: fingerprintOfDer(Buffer.from(fresh.current.publicKey, "base64url")), file });
      st = fs.statSync(file);
    } else if (process.platform !== "win32" && (st.mode & 0o077)) {
      try { fs.chmodSync(file, 0o600); } catch { /* reported below */ }
      if (logger) logger.warn("the server key file was readable by other users; its mode is now 0600", { file });
    }
    const next = readKeyFile(file);
    if (rec && next.current.kid !== rec.current.kid && logger) logger.info("server identity key changed", { kid: next.current.kid });
    rec = next; priv = privOf(rec.current); mtime = st.mtimeMs;
    return rec;
  }
  /** The current key {kid, publicKey, createdAt} (null on a standby before the primary's key arrived). */
  function get() { const r = load(false); return r ? { kid: r.current.kid, publicKey: r.current.publicKey, createdAt: r.current.createdAt, key: priv } : null; }
  /** Sign text with the current key → {kid, sig} (null without a key). */
  function sign(text) { const k = get(); return k ? { kid: k.kid, sig: signWith(k.key, text) } : null; }
  /** The public key document (GET /.well-known/trellis-server-key). */
  function document() {
    const r = load(false); if (!r) return null;
    const t = now();
    return {
      kid: r.current.kid, publicKey: r.current.publicKey, alg: ALG, createdAt: r.current.createdAt, sig: 2, // sig: answers signed v2 (bound to the credential) on request
      fingerprint: fingerprintOfDer(Buffer.from(r.current.publicKey, "base64url")),
      previous: r.previous.filter(p => Date.parse(p.until) > t).map(p => ({ kid: p.kid, publicKey: p.publicKey, retiredAt: p.retiredAt, until: p.until })),
      rotation: r.rotations.filter(x => Date.parse(x.overlapUntil) > t).slice(-10),
    };
  }
  const fingerprint = () => { const k = get(); return k ? fingerprintOfDer(Buffer.from(k.publicKey, "base64url")) : null; };
  return { get, sign, document, fingerprint, kid: () => { const k = get(); return k ? k.kid : null; }, file, load: () => load(true) };
}

/** A new key file at file (mode 0600) → {kid, fingerprint}; refuses when one is already there (rotate it instead). */
function init(file, { clock = () => new Date() } = {}) {
  if (fs.existsSync(file)) throw new Error(`${file} already exists: use \`key rotate\` to replace its key`);
  const rec = { v: 1, alg: ALG, current: newKey(clock().getTime()), previous: [], rotations: [] };
  writeKeyFile(file, rec);
  return { kid: rec.current.kid, fingerprint: fingerprintOfDer(Buffer.from(rec.current.publicKey, "base64url")) };
}

/** Rotate the key in file: a new current key, the old one listed as previous until the overlap ends and (unless
 * compromised) a rotation statement signed by both. → {old, current, statement}. */
function rotate(file, { compromised = false, overlapDays = 30, clock = () => new Date() } = {}) {
  const rec = readKeyFile(file);
  if (!rec) throw new Error(`no server key at ${file} yet (it is made when the server first starts)`);
  const t = clock().getTime();
  const old = rec.current, cur = newKey(t);
  const until = new Date(t + Math.max(0, overlapDays) * DAY).toISOString();
  let statement = null;
  if (!compromised) {
    statement = { v: 1, alg: ALG, oldKid: old.kid, newKid: cur.kid, newPublicKey: cur.publicKey, issuedAt: new Date(t).toISOString(), overlapUntil: until };
    const text = TS.rotationText(statement);
    statement.sigOld = signWith(privOf(old), text);
    statement.sigNew = signWith(privOf(cur), text);
  }
  const previous = [{ kid: old.kid, publicKey: old.publicKey, retiredAt: new Date(t).toISOString(), until: compromised ? new Date(t).toISOString() : until, compromised: compromised || undefined }].concat(rec.previous.filter(p => Date.parse(p.until) > t)).slice(0, 10);
  // a compromised key's statements are no longer served: the old key must not vouch for anything any more
  const rotations = (compromised ? rec.rotations.filter(r => r.newKid !== old.kid && r.oldKid !== old.kid) : rec.rotations).filter(r => Date.parse(r.overlapUntil) > t).concat(statement ? [statement] : []).slice(-10);
  writeKeyFile(file, { v: 1, alg: ALG, current: cur, previous, rotations });
  return { old: { kid: old.kid, fingerprint: fingerprintOfDer(Buffer.from(old.publicKey, "base64url")) }, current: { kid: cur.kid, fingerprint: fingerprintOfDer(Buffer.from(cur.publicKey, "base64url")) }, statement };
}

/** `trellis-sync-server key init | show | rotate [--compromised] [--overlap-days N] [--data DIR] [--file FILE]`. → exit code. */
function main(argv, io = {}) {
  const out = io.out || (s => process.stdout.write(s + "\n")), err = io.err || (s => process.stderr.write(s + "\n"));
  const env = io.env || process.env;
  const args = argv.slice(); const cmd = args.shift();
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const dataDir = path.resolve(opt("--data") || opt("--data-dir") || env.TRELLIS_SYNC_DATA_DIR || "./data");
  const file = path.resolve(opt("--file") || env.TRELLIS_SYNC_SERVER_KEY_FILE || path.join(dataDir, FILE));
  if (cmd === "init") {
    try { const r = init(file); out(`kid ${r.kid}\nfingerprint ${r.fingerprint}\nfile ${file}`); out("Give every node of the cluster this same file (TRELLIS_SYNC_SERVER_KEY_FILE)."); return 0; }
    catch (e) { err(e.message); return 1; }
  }
  if (cmd === "show") {
    const rec = readKeyFile(file);
    if (!rec) { err(`no server key at ${file} yet (it is made when the server first starts)`); return 1; }
    out(`kid ${rec.current.kid}\nfingerprint ${fingerprintOfDer(Buffer.from(rec.current.publicKey, "base64url"))}\ncreated ${rec.current.createdAt}\nfile ${file}`);
    return 0;
  }
  if (cmd === "rotate") {
    const days = opt("--overlap-days"); const overlapDays = days == null ? 30 : Number(days);
    if (!Number.isFinite(overlapDays) || overlapDays < 0 || overlapDays > 365) { err("--overlap-days must be 0 to 365"); return 2; }
    const compromised = args.includes("--compromised");
    const r = rotate(file, { compromised, overlapDays });
    out(`old key ${r.old.kid} (${r.old.fingerprint})\nnew key ${r.current.kid} (${r.current.fingerprint})`);
    out(compromised ? "Rotated as compromised: no rotation statement. Every device and the command-line client will stop and ask to compare the new fingerprint." : `Devices follow the signed rotation statement until ${r.statement.overlapUntil}; after that a device still on the old key asks its user to compare the new fingerprint.`);
    out("A running server picks the new key up within a few seconds.");
    return 0;
  }
  err("usage: trellis-sync-server key init | show | rotate [--compromised] [--overlap-days N] [--data DIR] [--file FILE]");
  return 2;
}

module.exports = { createServerKey, init, rotate, main, readKeyFile, signWith, verifyWith, kidOfDer, fingerprintOfDer, FILE, ALG };
