"use strict";
/**
 * Per-device credentials, device list and remote removal, pairing a new device, and the library's setup key
 * (package j-devices; docs/SECURITY-MODEL.md "5d. Devices: per-device credentials and remote removal"; README "Devices").
 *
 * Each device of a library signs in with a credential of its own, `tdv_` + 43 base64url characters (the app derives it:
 * app/lib/device-auth.js). The server keeps only its SHA-256, as a secret of kind "device" in DATA_DIR/_secrets.json
 * (the same hashed lookup as API tokens), with the device's public id, name, platform, how it was added, when it was
 * created and (coarsely) when and from which network it was last seen. A device credential authenticates like the library's
 * own token for that namespace (kind "full", via "device"), so every sync, REST, event and CalDAV route works with it and
 * no other namespace or space opens to it.
 *
 * Removal (DELETE /v1/devices/:id, or a key rotation that removes every other device) turns the entry into a tombstone of
 * kind "device-removed" under the same hash: the next request with the old credential gets 401 {code: "device_removed",
 * device: <its id>, wipe}, its event streams end at once (eventStream.endVia "device:<id>") and every secret the device created
 * (API, capture and member tokens, secret addresses, the phrase sign-in: tagged viaDevice by app.js) is revoked. A removed
 * id or credential is never accepted again: re-adding a device always takes a fresh id and credential through an approved
 * pairing or the recovery words (the phrase sign-in token).
 *
 * Pairing (memory only, 10 minutes): the new device posts a request with its ECDH public key and gets a lookup code to show;
 * an existing device types that code (claim, sending its own public key), then a commit / nonce / reveal exchange gives
 * both screens the same 6-digit comparison code (numeric comparison: the new device commits to its nonce before it sees
 * the approver's, so a relay that swaps keys cannot steer the two codes to match); the approver's device checks the
 * code with its user and the PIN or passkey, then posts the library key sealed to the new device's key, which the server
 * only relays. The new device then registers its own credential (complete). Every step is accepted once, in order.
 * Every pairing route is rate limited (pairLimits: per IP, per request, per library, server-wide, with an escalating
 * per-library lock after wrong codes that the library's devices are told about); every refusal is the same 429 + Retry-After.
 *
 * Device keys (docs/SECURITY-MODEL.md 5h): a device may register the public half of a non-extractable ECDSA P-256 key
 * (proofKey: SPKI DER, base64url) when it registers (POST /v1/devices, the pairing's complete step) or later, once
 * (PUT /v1/devices/:id/proof-key, itself proven with that key). From then on its credential works only with a proof made
 * by that key (src/transport-sec.js), so a credential copied off the wire is useless elsewhere; the key stays when the
 * credential is replaced, and a device that lost it is removed and paired again. The device list says which devices are
 * still bearer-only (bound: false).
 *
 * Setup key: the server-config token (TRELLIS_SYNC_TOKENS / _HASHES) stays the namespace's anchor and the admin key for
 * setup, the command line and the first device. POST /v1/setup-key (admin only) makes a new setup key (`tsk_…`, shown once)
 * and retires the configured token for that namespace (DATA_DIR/_setup.json), so it can be rotated without moving data.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { sha256, atomicWrite } = require("./store");
const { HttpError } = require("./trellis");
const { createLimiter, ipKey, safeJsonParse, coarseIp } = require("./security"); // coarseIp: IPv4 /24, IPv6 /48
const { readState } = require("./durable-file");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const { allowed: stepAllowed } = require("./pair-steps"); // which pairing step runs in which state (A7 step 7)
const { createRouteTable } = require("./route-table");

const ID_RE = /^[A-Za-z0-9_-]{22}$/; // a device's public id: 16 bytes, base64url
const CRED_RE = /^tdv_[A-Za-z0-9_-]{43}$/; // a device credential: 32 bytes, base64url
const PUB_RE = /^[A-Za-z0-9_-]{87}$/; // an uncompressed P-256 public key (65 bytes), base64url
const B64_32 = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url (commitments, nonces)
const SEEN_FLUSH_MS = 5 * 60 * 1000; // last-seen time and network are written at most this often per device
const TOMB_KEEP_MS = 400 * 24 * 3600 * 1000; // removed devices are remembered this long (their credential stays refused)
const TOMB_MAX = 500; // and at most this many per library (the oldest go first)
const MINUTE = 60 * 1000, HOUR = 60 * MINUTE;
const LOCK_RESET_MS = 24 * HOUR; // a library whose pairing was not locked for this long starts again at the first lock step
const DUMMY_HASH = "0".repeat(64);
const SPKI_RE = /^[A-Za-z0-9_-]{80,200}$/; // a P-256 SPKI public key, base64url (91 bytes → 122 characters)
/** A device key (SPKI DER, base64url) → {pk, pkid}; 400 unless it is an EC P-256 public key. */
function proofKeyOf(spki) {
  if (!SPKI_RE.test(String(spki || ""))) throw new HttpError(400, "`proofKey` must be a P-256 public key (SPKI, base64url)", { code: "bad_proof_key" });
  let k; try { k = crypto.createPublicKey({ key: Buffer.from(spki, "base64url"), format: "der", type: "spki" }); } catch (e) { k = null; }
  if (!k || k.asymmetricKeyType !== "ec" || !k.asymmetricKeyDetails || k.asymmetricKeyDetails.namedCurve !== "prime256v1") throw new HttpError(400, "`proofKey` must be a P-256 public key (SPKI, base64url)", { code: "bad_proof_key" });
  const der = k.export({ type: "spki", format: "der" });
  return { pk: der.toString("base64url"), pkid: crypto.createHash("sha256").update(der).digest().subarray(0, 16).toString("base64url") };
} // compared against when a request id is unknown, so both cases take the same work

/**
 * The pairing limits (config.js TRELLIS_SYNC_PAIR_*; server/README.md "Devices"; docs/SECURITY-MODEL.md 5d), with their
 * defaults: rate 10 new requests per IP per rate window; readd 5 "add me again" requests per IP per hour; pendingIp 5 open
 * requests per IP; pending 500 open requests server-wide; poll 30 status reads per request and side per minute (one every
 * 2 s); step 10 protocol steps per request and side per minute; secretFail 5 wrong pairing secrets cancel a request; claim
 * 20 claims per library per window; claimFail 10 wrong codes per library per window lock its pairing for lockSteps (1, 5,
 * 15, 60 minutes, escalating); libPending 3 claimed requests in progress per library; libHourly 20 claims per library per
 * hour; limiterKeys 10000 keys per limiter map. 0 turns a count limit off.
 */
function pairLimits(c) {
  const d = (v, def) => (v == null || !Number.isFinite(Number(v)) ? def : Number(v));
  const steps = (Array.isArray(c.pairLockSteps) ? c.pairLockSteps : [60, 300, 900, 3600]).map(Number).filter(n => n > 0);
  return {
    rate: d(c.pairRateMax, 10), readd: d(c.pairReaddMax, 5), pendingIp: d(c.pairPendingIpMax, 5), pending: d(c.pairMax, 500) || 500,
    poll: d(c.pairPollMax, 30), step: d(c.pairStepMax, 10), secretFail: d(c.pairSecretFailMax, 5),
    claim: d(c.pairClaimMax, 20), claimFail: d(c.pairClaimFailMax, 10), libPending: d(c.pairLibraryPendingMax, 3), libHourly: d(c.pairLibraryHourlyMax, 20),
    lockSteps: (steps.length ? steps : [60]).map(s => s * 1000), limiterKeys: d(c.pairLimiterKeys, 10000) || 10000,
  };
}

/* Who may use a route of /v1/devices and /v1/setup-key. Only a full sign-in of the library gets this far (src/v1.js). */
const LIBRARY = "library"; // the setup key, any device of the library, or the recovery words
const ADDER = "adder"; // the setup key or the recovery words: a device credential adds no device (pairing needs an approval)
const SETUP_KEY = "setup-key"; // the setup key (or the configured token) only
const ITSELF = "itself"; // only the device the path names

/** The rows; pairing (devices/pair/…) is pairRoute's. h: the handlers of createDevices; untied: whether src/untied-tokens.js is on. */
function deviceRoutes(h, untied) {
  const params = { id: ID_RE }, token = { tid: /^[A-Za-z0-9_-]{1,80}$/ };
  return [
    { on: "GET setup-key", access: SETUP_KEY, run: h.setupKeyState },
    { on: "POST setup-key", access: SETUP_KEY, run: h.newSetupKey },
    { on: "GET|HEAD devices", access: LIBRARY, run: h.listDevices },
    { on: "POST devices", access: ADDER, run: h.registerDevice },
    { on: "GET|HEAD devices/activity", access: LIBRARY, run: h.listActivity },
    { on: "GET devices/settings", access: LIBRARY, run: h.showSettings },
    { on: "PATCH|PUT devices/settings", access: LIBRARY, run: h.changeSettings },
    ...(untied ? [
      { on: "DELETE devices/untied", access: LIBRARY, run: h.revokeUntied },
      { on: "DELETE devices/untied/:tid", params: token, access: LIBRARY, run: h.revokeUntied },
      { on: "POST devices/untied/:tid/keep", params: token, access: LIBRARY, run: h.keepUntied },
    ] : []),
    { on: "PATCH devices/:id", params, access: LIBRARY, run: h.renameDevice },
    { on: "DELETE devices/:id", params, access: LIBRARY, run: h.removeDevice },
    { on: "PUT devices/:id/proof-key", params, access: ITSELF, no: "a device binds only its own credential", run: h.bindProofKey },
    { on: "PUT devices/:id/credential", params, access: ITSELF, no: "a device replaces only its own credential", run: h.replaceCredential },
  ];
}

/** A display string: control and bidi characters dropped, trimmed, at most max characters. */
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, "").trim().slice(0, max);
/** The pairing commitment the new device sends (app/lib/device-auth.js commit): base64url SHA-256 of the two public keys
 * and its nonce. Checked here as well as on the approving device. */
const commitOf = (pubN, pubA, nonceN) => crypto.createHash("sha256").update(`trellis-pair-commit-v1|${pubN}|${pubA}|${nonceN}`).digest("base64url");

/**
 * The device registry. opts: {store, config, clock, audit, eventStream (event streams), pushHooks (Web Push), logger, nsSet, authFails}. Returns {auth(entry, ip),
 * route(req, res, ctx), publicRoute(req, res, p, ctx), retired(ns), wipe(ns)}.
 */
function createDevices({ store, config, clock = () => new Date(), audit = () => {}, eventStream = null, pushHooks = null, logger = null, nsSet, authFails = null, adminEnrolled = () => false, untied = null }) { // untied: src/untied-tokens.js
  const now = () => clock().getTime();
  const ttl = config.pairTtlMs || 10 * 60 * 1000;
  const maxDevices = config.maxDevices || 100;
  const L = pairLimits(config);
  const lim = (ms, max) => createLimiter(ms, max, now, { maxKeys: L.limiterKeys });
  const win = config.rateWindowMs || 60000;
  const pairRate = lim(win, L.rate); // new pairing requests per IP
  const readdRate = lim(HOUR, L.readd); // requests that ask to be added again (prev), per IP
  const pollRate = lim(MINUTE, L.poll); // status reads per request and side ("n:id" new device, "a:id" approver)
  const stepRate = lim(MINUTE, L.step); // commit / reveal / complete and nonce / approve / deny per request and side
  const claimRate = lim(win, L.claim); // claims (right or wrong) per library
  const claimFails = lim(win, L.claimFail); // wrong codes per library: reaching it locks the library's pairing
  const libHourly = lim(HOUR, L.libHourly); // successful claims per library per hour
  const locks = new Map(); // ns → {level, until, at}: the library's pairing lock, escalating (L.lockSteps)
  const pairs = new Map(); // id → request (memory only)
  const seen = new Map(); // "ns:id" → {at, ip, flushed}

  /* ---------- the setup key and the retired configured tokens (DATA_DIR/_setup.json: {ns: {retiredAt}}) ---------- */
  const setupFile = path.join(config.dataDir, "_setup.json");
  // fails closed (src/durable-file.js): reading a damaged file as "none retired" would let retired tokens sign in again
  const setup = readState(setupFile, { missing: () => ({}), parse: safeJsonParse, valid: j => !!j && typeof j === "object" && !Array.isArray(j) });
  /** Whether ns's configured token was retired by a setup-key rotation (it then signs in no more). */
  const retired = ns => !!(setup[ns] && setup[ns].retiredAt);

  /* ---------- per-library settings and the device-activity log (DATA_DIR/<ns>/devices.json: {wipe, activity}) ---------- */
  const setFile = ns => path.join(store.nsDir(ns), "devices.json");
  /** ns's devices.json: {wipe, activity: [newest last]}. */
  function readFile(ns) { try { const j = safeJsonParse(fs.readFileSync(setFile(ns), "utf8")); return { wipe: j.wipe !== false, activity: Array.isArray(j.activity) ? j.activity : [] }; } catch (e) { return { wipe: true, activity: [] }; } }
  /** Change ns's devices.json under its lock (fn edits the object in place). */
  const editFile = (ns, fn) => store.withLock(lockKey("devices", ns), async () => { const j = readFile(ns); fn(j); await atomicWrite(setFile(ns), JSON.stringify(j)); return j; });
  /** ns's device settings: {wipe} ("Erase removed devices", on unless turned off). */
  const settings = ns => ({ wipe: readFile(ns).wipe });
  const ACT_MAX = 200; // activity entries kept per library
  /** The sentence of a notice about a secret (src/access-watch.js). */
  function secretSentence(ev) {
    const n = ev.name ? `"${ev.name}"` : ev.secret === "library" ? "the library's own key" : "an access secret", from = ev.net ? ` from ${ev.net}` : "";
    if (ev.kind === "secret-made") return `New access to your library was created: ${n}${ev.byName ? " by " + ev.byName : ""}.`;
    if (ev.kind === "secret-paused") return `Access ${n} was paused after reading ${ev.mb} MB in an hour. Was this you? Open Settings, Sync, Access to resume or revoke it.`;
    if (ev.kind === "secret-decoy") return `Someone used a decoy${ev.name ? ` (${n})` : ""}${from}: they have read something they should not have.`;
    if (ev.kind === "secret-cut") return `All outside access to your library was cut off${ev.byName ? " by " + ev.byName : ""}.`;
    if (ev.kind === "secret-net") return `Access ${n} was used from a new network (${ev.net}).`;
    if (ev.kind === "secret-copy") return `A full copy of your library was taken with ${n}${from}.`;
    return `Access ${n} read far more than usual (${ev.mb} MB in an hour)${from}.`;
  }
  /** The sentence a notice shows (English; the app words it from the fields itself). */
  function sentence(ev) {
    const n = ev.name || "A device", b = ev.byName ? " by " + ev.byName : "";
    if (ev.kind === "removed") return `${n} was removed from your library${b}.` + (ev.wipe ? " It will erase its Trellis data when it next connects." : "");
    if (ev.kind === "added") return `${n} was added to your library${b}.`;
    if (ev.kind === "readded") return `${n} was added to your library again${b}${ev.prev ? ` (previously removed: ${ev.prev})` : ""}.`;
    if (ev.kind === "renamed") return `A device was renamed to ${n}${b}.`;
    if (ev.kind === "rekeyed") return `${n} changed the encryption key; other devices were signed out.`;
    if (ev.kind === "signed-out") return `${n} signed out of your library.`;
    if (ev.kind === "pair-locked") return `Several wrong pairing codes were entered. Adding devices is paused for ${ev.minutes} minute${ev.minutes === 1 ? "" : "s"}.`;
    if (/^secret-/.test(ev.kind)) return secretSentence(ev);
    return `${n}: ${ev.kind}`;
  }
  /** Record a device event in ns's activity log and tell the other devices: the live event stream ("devices"), and Web
   * Push for additions and removals (names left out where a device asked for private previews). A removed device is told
   * nothing (its streams are closed and its push subscriptions dropped). ev: {kind, device, name, by, byName, wipe, prev,
   * how}. */
  const activity = async (ns, ev) => (await activities(ns, [ev]))[0];
  /** Record several events of ns with one write of its file, then tell the other devices of each → the entries. */
  async function activities(ns, evs) {
    const es = evs.map(ev => { const e = Object.assign({ id: crypto.randomBytes(6).toString("base64url"), at: new Date(now()).toISOString() }, ev); e.text = sentence(e); return e; });
    if (!es.length) return es;
    await editFile(ns, j => { j.activity.push(...es); if (j.activity.length > ACT_MAX) j.activity = j.activity.slice(-ACT_MAX); });
    for (const e of es) {
      const gone = e.kind === "removed" || e.kind === "signed-out" ? e.device : null;
      if (eventStream && eventStream.notify) eventStream.notify(ns, "devices", e, gone ? "device:" + gone : null);
      if (pushHooks && pushHooks.pushNotice && (/^secret-/.test(e.kind) || ["removed", "added", "readded"].includes(e.kind)) && e.how !== "token")
        pushHooks.pushNotice(ns, { text: e.text }, { except: gone }).catch(err => logger && logger.warn("device notice push failed", { err: String(err) }));
    }
    return es;
  }
  /** The display name of whoever made an authenticated request: its device name, or the kind of key it used. */
  async function actorName(ns, a) {
    if (a.via === "device") { const all = await store.loadSecrets(); const e = Object.values(all).find(x => x.ns === ns && x.kind === "device" && x.id === a.deviceId); return (e && e.label) || "a device"; }
    return a.via === "recovery" ? "the recovery words" : "the setup key";
  }

  /** The authentication answer for a secret of kind device / device-removed: {ns, kind: "full", via: "device", deviceId}
   * for a live device (and its last-seen time noted), {removed} for a removed one, else null. */
  function auth(e, ip) {
    if (!e || !nsSet.has(e.ns)) return null;
    if (e.kind === "device-removed") return { removed: { device: e.id, wipe: e.wipe === true, reason: e.reason || "removed" } };
    if (e.kind !== "device") return null;
    noteSeen(e, ip);
    return { ns: e.ns, kind: "full", via: "device", deviceId: e.id, proofKey: e.pk || null, proofKeyId: e.pkid || null }; // proofKey: the device key its requests must prove (5h)
  }
  /** Remember when a device was last seen (memory), and write it to its entry at most every SEEN_FLUSH_MS. */
  function noteSeen(e, ip) {
    const k = e.ns + ":" + e.id; const t = now(); const s = seen.get(k) || { flushed: Date.parse(e.lastSeenAt || "") || 0 };
    s.at = t; s.ip = coarseIp(ip); seen.set(k, s);
    if (t - s.flushed >= SEEN_FLUSH_MS) {
      s.flushed = t;
      store.updateSecret(e.ns, "device", e.id, { lastSeenAt: new Date(t).toISOString(), lastIp: s.ip }).catch(err => logger && logger.warn("device last-seen not saved", { err: String(err) }));
    }
  }
  /** A device entry as the API lists it. */
  function view(e, me) {
    const s = seen.get(e.ns + ":" + e.id);
    return { id: e.id, name: e.label || "", platform: e.platform || "", how: e.how || "token", createdAt: e.createdAt, lastSeenAt: s && s.at ? new Date(s.at).toISOString() : e.lastSeenAt || null, lastIp: (s && s.ip) || e.lastIp || null, current: !!me && e.id === me, bound: !!e.pk };
  }
  /** Who an authenticated request is, for the device rules: admin (the configured token or the setup key), recovery
   * (the phrase sign-in), device, or null (API, capture and member tokens: not allowed). */
  const role = a => (a.kind !== "full" ? null : a.via === "device" ? "device" : a.via === "recovery" ? "recovery" : "admin");
  const need = (a, ...ok) => { const r = role(a); if (!r || !ok.includes(r)) throw new HttpError(403, "only the library's own devices, its setup key or the recovery words manage devices", { code: "devices_forbidden" }); return r; };

  /** Every live device entry of ns, and the tombstones. */
  async function entries(ns) {
    const all = await store.loadSecrets();
    const live = [], dead = [];
    for (const e of Object.values(all)) if (e.ns === ns) { if (e.kind === "device") live.push(e); else if (e.kind === "device-removed") dead.push(e); }
    return { live, dead };
  }
  /** Refuse an id or credential that belongs to a removed device (409 removed) or to someone else (409). */
  async function checkFresh(ns, id, credential) {
    const all = await store.loadSecrets(); const h = sha256(credential);
    const byHash = all[h];
    if (byHash && byHash.kind === "device-removed") throw new HttpError(409, "that device credential was removed; pair again with a new one", { code: "removed" });
    if (nsSet.has(h) || (byHash && !(byHash.kind === "device" && byHash.ns === ns && byHash.id === id))) throw new HttpError(409, "that credential is in use");
    for (const e of Object.values(all)) {
      if (e.id !== id || (e.kind !== "device" && e.kind !== "device-removed")) continue;
      if (e.kind === "device-removed") throw new HttpError(409, "that device id was removed; pair again with a new one", { code: "removed" });
      if (e.ns !== ns || !byHash) throw new HttpError(409, "that device id is in use");
    }
    return byHash ? Object.assign({}, byHash) : null;
  }
  let maxFor = null; // hosted mode (src/accounts.js): async ns → the library's plan's device limit | null
  /** Create device entry {id, credential, name, platform, how, by} in ns (idempotent for the same id and credential) →
   * {entry, created}. */
  async function register(ns, d, opts = {}) {
    if (!ID_RE.test(String(d.id || ""))) throw new HttpError(400, "`id` must be a device id (22 base64url characters)");
    if (!CRED_RE.test(String(d.credential || ""))) throw new HttpError(400, "`credential` must be a device credential (tdv_ + 43 characters)");
    const pk = d.proofKey ? proofKeyOf(d.proofKey) : null;
    // the count and the creation under one lock per library: registrations in flight together cannot all pass the limit
    return store.withLock(lockKey("device-add", ns), () => register1(ns, d, pk, opts));
  }
  /** register under the library's devices lock. opts.max: a lower limit (a hosted plan's), opts.maxError(): its refusal. */
  async function register1(ns, d, pk, opts) {
    const had = await checkFresh(ns, d.id, d.credential);
    if (had) return { entry: had, created: false };
    const { live } = await entries(ns);
    if (!opts.max && maxFor) { let m = null; try { m = await maxFor(ns); } catch (e) { m = null; } if (Number.isFinite(m) && m > 0) opts = Object.assign({}, opts, { max: m }); } // a hosted plan's, whatever the route
    if (opts.max && live.length >= opts.max) throw (opts.maxError ? opts.maxError(opts.max) : new HttpError(409, `a library may have at most ${opts.max} devices; remove one first`));
    if (live.length >= maxDevices) throw new HttpError(409, `a library may have at most ${maxDevices} devices; remove one first`);
    const { entry } = await store.createSecret(ns, "device", { secret: d.credential, label: clean(d.name, 80) || "Device", extra: Object.assign({ id: d.id, platform: clean(d.platform, 40), how: d.how, by: d.by || null }, pk ? { pk: pk.pk, pkid: pk.pkid, pkAt: new Date(now()).toISOString() } : {}) });
    audit("device.add", { ns, id: d.id, how: d.how, target: "device:" + d.id, bound: !!pk });
    await activity(ns, { kind: d.prev ? "readded" : "added", device: d.id, name: entry.label, by: d.by || null, byName: d.byName || null, prev: d.prev || null, how: d.how });
    return { entry, created: true };
  }
  /** Remove device id of ns: its entry becomes a tombstone (wipe: whether it should erase itself), its streams end and the
   * secrets it created are revoked. → number of secrets revoked, or -1 when there is no such device. */
  async function remove(ns, id, o) { const n = (await removeMany(ns, [id], o)).get(id); return n === undefined ? -1 : n; }
  /** remove() for several devices of ns with one write per step (an account reset that signs every device out) →
   * Map of id → number of secrets revoked; an id that is no device of ns is left out. */
  async function removeMany(ns, ids, { wipe, reason, byName = null, by = null }) {
    const olds = await store.retireSecrets(ns, "device", ids, "device-removed", { wipe: !!wipe, reason, removedAt: new Date(now()).toISOString() });
    const out = new Map([...olds.keys()].map(id => [id, 0]));
    if (!olds.size) return out;
    for (const id of olds.keys()) { if (eventStream) eventStream.endVia(ns, "device:" + id); seen.delete(ns + ":" + id); }
    const via = new Map([...olds.keys()].map(id => [ns + ":" + id, id]));
    await store.revokeWhere(e => { const id = via.get(e.viaDevice); if (id === undefined) return false; out.set(id, out.get(id) + 1); return true; }, ns);
    await store.pruneKind(ns, "device-removed", now() - TOMB_KEEP_MS, TOMB_MAX);
    for (const id of olds.keys()) audit("device.remove", { ns, id, reason, wipe: !!wipe, revoked: out.get(id), target: "device:" + id });
    if (reason !== "rotated") await activities(ns, [...olds].map(([id, e]) => ({ kind: reason === "signed-out" ? "signed-out" : "removed", device: id, name: e.label || "", by, byName, wipe: !!wipe })));
    return out;
  }

  /* ---------- pairing (memory only) ---------- */
  /** Drop expired and finished requests, and library locks that ended LOCK_RESET_MS ago. */
  function sweep() {
    const t = now();
    for (const [id, p] of pairs) if (p.expiresAt <= t || p.state === "done") pairs.delete(id);
    for (const [ns, k] of locks) if (k.until + LOCK_RESET_MS <= t) locks.delete(ns);
  }
  /** An 8-digit lookup code not used by another open request. */
  function newCode() { for (;;) { const c = String(crypto.randomInt(0, 1e8)).padStart(8, "0"); if (![...pairs.values()].some(p => p.code === c)) return c; } }
  /** What the new device sees of its request. */
  const forNew = p => ({ id: p.id, state: p.state, expiresAt: new Date(p.expiresAt).toISOString(), pubA: p.pubA, nonceA: p.nonceA, box: p.box });
  /** What the approving device sees of a request it claimed. */
  const forApprover = p => ({ id: p.id, state: p.state, expiresAt: new Date(p.expiresAt).toISOString(), name: p.name, platform: p.platform, prev: p.prev, pub: p.pubN, commit: p.commit, nonceN: p.nonceN });
  /** The approver identity of an authenticated request (the device id, or the kind of admin access). */
  const who = a => (a.via === "device" ? "device:" + a.deviceId : a.via === "recovery" ? "recovery" : "admin");
  /** A request still in progress (not denied, cancelled or finished). */
  const pending = p => p.state !== "denied" && p.state !== "done";
  /** The requests in progress that match fn. */
  const pendingOf = fn => [...pairs.values()].filter(p => pending(p) && fn(p));
  /** ms until the soonest of these requests expires (the Retry-After of a cap on requests in progress). */
  const soonest = list => Math.min(...list.map(p => p.expiresAt - now()));
  /**
   * Every pairing refusal for too many attempts: 429 (503 for the server-wide cap), Retry-After in seconds (at least 1) and
   * one body, whichever limit it was and whether or not the request or library exists, so an answer tells nothing but when
   * to come back. Returns true.
   */
  function tooMany(res, send, ms, status = 429) {
    const secs = Math.max(1, Math.ceil(ms / 1000));
    const body = status === 429 ? { error: "too many attempts; try again later", code: "rate_limited", retryAfter: secs } : { error: "too many pairing requests are waiting; try again later", code: "busy", retryAfter: secs };
    send(res, status, body, { "Retry-After": String(secs), "Cache-Control": "no-store" });
    return true;
  }
  /** ms until ns's pairing lock ends (0: not locked). */
  const lockedFor = ns => { const k = locks.get(ns); return k ? Math.max(0, k.until - now()) : 0; };
  /** Too many wrong codes for ns: lock its pairing for the next step of L.lockSteps (back to the first after a day without a
   * lock), forget the wrong-code count and tell the library's devices (activity log and live events; the codes typed are
   * never recorded). → the lock's length in ms. */
  function lock(ns) {
    const t = now(); const prev = locks.get(ns);
    const level = prev && t - prev.until < LOCK_RESET_MS ? Math.min(prev.level + 1, L.lockSteps.length - 1) : 0;
    const ms = L.lockSteps[level];
    locks.set(ns, { level, until: t + ms, at: t });
    claimFails.reset("ns:" + ns);
    audit("device.pair.locked", { ns, level, seconds: ms / 1000 });
    activity(ns, { kind: "pair-locked", minutes: Math.ceil(ms / MINUTE), level }).catch(err => logger && logger.warn("pairing lock notice failed", { err: String(err) }));
    return ms;
  }

  /**
   * The new device's side, before it holds any credential: POST /v1/devices/pair-request {pub, name, platform, prev?} →
   * {id, secret, code, expiresAt}; GET /v1/devices/pair-request/:id and POST …/:id {step: commit | reveal | complete}
   * with header X-Pair-Secret. Limits: L.rate and L.pendingIp per IP, L.readd per IP for "add me again", L.pending in all
   * (503), and per request L.poll reads and L.step steps; L.secretFail wrong secrets cancel the request. Returns true when
   * it answered.
   */
  async function publicRoute(req, res, p, { ip, throttled, authFailed, readJson, send }) {
    const m = /^\/v1\/devices\/pair-request(?:\/([A-Za-z0-9_-]{22}))?\/?$/.exec(p);
    if (!m) return false;
    if (throttled()) return tooMany(res, send, win);
    sweep();
    const ik = ipKey(ip);
    if (!m[1]) {
      if (req.method !== "POST") throw new HttpError(405, "method not allowed");
      if (pairRate.exceeded(ik)) return tooMany(res, send, pairRate.retryAfterMs(ik));
      const mine = L.pendingIp > 0 ? pendingOf(x => x.ik === ik) : [];
      if (L.pendingIp > 0 && mine.length >= L.pendingIp) return tooMany(res, send, soonest(mine));
      if (pendingOf(() => true).length >= L.pending) return tooMany(res, send, MINUTE, 503);
      const b = await readJson(req, 4096) || {};
      if (!PUB_RE.test(String(b.pub || ""))) throw new HttpError(400, "`pub` must be a P-256 public key (raw, base64url)");
      // prev: the name this device had before it was removed, a hint the approver sees ("previously removed: …"); it grants nothing
      const prev = clean(b.prev, 80) || null;
      if (prev && readdRate.exceeded(ik)) return tooMany(res, send, readdRate.retryAfterMs(ik));
      const id = crypto.randomBytes(16).toString("base64url"); const secret = crypto.randomBytes(32).toString("base64url");
      const r = { id, secretHash: sha256(secret), code: newCode(), createdAt: now(), expiresAt: now() + ttl, state: "open", pubN: b.pub, name: clean(b.name, 80) || "New device", platform: clean(b.platform, 40), prev, ik, secretFails: 0, ns: null, approver: null, pubA: null, commit: null, nonceA: null, nonceN: null, box: null };
      pairs.set(id, r);
      send(res, 201, { id, secret, code: r.code, expiresAt: new Date(r.expiresAt).toISOString() }, { "Cache-Control": "no-store" });
      return true;
    }
    // the same work whether or not the id exists (a hash and a constant-time compare), and the same 404
    const r = pairs.get(m[1]); const sec = String(req.headers["x-pair-secret"] || "");
    const match = crypto.timingSafeEqual(Buffer.from(sha256(sec), "hex"), Buffer.from(r ? r.secretHash : DUMMY_HASH, "hex"));
    if (!match || !r || !sec) {
      authFailed();
      if (r && L.secretFail > 0 && ++r.secretFails >= L.secretFail) { pairs.delete(r.id); audit("device.pair.cancelled", { id: r.id, reason: "wrong-secret" }); }
      throw new HttpError(404, "no such pairing request (it may have expired)");
    }
    const rk = "n:" + r.id;
    if (req.method === "GET" || req.method === "HEAD") {
      if (pollRate.exceeded(rk)) return tooMany(res, send, pollRate.retryAfterMs(rk));
      send(res, 200, forNew(r), { "Cache-Control": "no-store" }); return true;
    }
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    if (stepRate.exceeded(rk)) return tooMany(res, send, stepRate.retryAfterMs(rk));
    const b = await readJson(req, 4096) || {};
    const wrong = () => { throw new HttpError(409, `this step is not expected now (the request is ${r.state})`, { code: "pair_state", state: r.state }); };
    if (b.step === "commit") {
      if (!stepAllowed("new", "commit", r.state)) wrong();
      if (!B64_32.test(String(b.commit || ""))) throw new HttpError(400, "`commit` must be 43 base64url characters");
      r.commit = b.commit; r.state = "committed";
    } else if (b.step === "reveal") {
      if (!stepAllowed("new", "reveal", r.state)) wrong();
      if (!B64_32.test(String(b.nonce || ""))) throw new HttpError(400, "`nonce` must be 43 base64url characters");
      if (commitOf(r.pubN, r.pubA, b.nonce) !== r.commit) { r.state = "denied"; throw new HttpError(400, "the nonce does not match the commitment; the request was cancelled", { code: "commit_mismatch" }); }
      r.nonceN = b.nonce; r.state = "revealed";
    } else if (b.step === "complete") {
      if (!stepAllowed("new", "complete", r.state)) wrong();
      r.state = "completing"; // one completion only, even when two arrive at once
      try {
        const { entry } = await register(r.ns, { id: b.id, credential: b.credential, proofKey: b.proofKey || null, name: r.name, platform: r.platform, how: r.via === "recovery" ? "recovery" : "paired", by: r.approver, byName: r.approverName, prev: r.prev });
        r.state = "done"; pairs.delete(r.id);
        send(res, 201, { ok: true, device: view(entry, entry.id) }, { "Cache-Control": "no-store" });
        return true;
      } catch (e) { r.state = "approved"; throw e; }
    } else throw new HttpError(400, "`step` must be commit, reveal or complete");
    send(res, 200, forNew(r), { "Cache-Control": "no-store" });
    return true;
  }

  /** The approving device's side: claim, poll, nonce, approve, deny (seg after "devices", "pair"). Claims: the library's
   * lock first, then L.claim per library, L.claimFail wrong codes (which lock it, escalating), L.libPending requests in
   * progress and L.libHourly per hour; then per request L.poll reads and L.step steps. */
  async function pairRoute(req, res, { seg, M, ns, auth, readJson, send, ip }) {
    need(auth, "admin", "device", "recovery");
    sweep();
    if (seg[2] === "claim" && seg.length === 3) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      const lk = "ns:" + ns;
      const locked = lockedFor(ns); if (locked > 0) return tooMany(res, send, locked);
      if (claimRate.exceeded(lk)) return tooMany(res, send, claimRate.retryAfterMs(lk));
      const b = await readJson(req, 4096) || {};
      const code = String(b.code || "").replace(/\D/g, "");
      if (!PUB_RE.test(String(b.pub || ""))) throw new HttpError(400, "`pub` must be a P-256 public key (raw, base64url)");
      const r = code.length === 8 ? [...pairs.values()].find(x => x.code === code && x.state === "open") : null;
      if (!r) {
        if (authFails) authFails.hit(ipKey(ip));
        if (L.claimFail > 0 && claimFails.hit(lk) >= L.claimFail) lock(ns); // this answer stays 404; the next claim gets the lock's 429
        throw new HttpError(404, "no pairing request with that code (check the code on the new device; it lasts 10 minutes)", { code: "pair_code" });
      }
      const inLib = L.libPending > 0 ? pendingOf(x => x.ns === ns) : [];
      if (L.libPending > 0 && inLib.length >= L.libPending) return tooMany(res, send, soonest(inLib));
      if (libHourly.over(lk)) return tooMany(res, send, libHourly.retryAfterMs(lk));
      libHourly.hit(lk);
      Object.assign(r, { ns, approver: who(auth), approverName: await actorName(ns, auth), via: auth.via || null, pubA: b.pub, state: "claimed" });
      return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
    }
    const r = seg.length === 3 ? pairs.get(seg[2]) : null;
    if (!r || r.ns !== ns || r.approver !== who(auth)) throw new HttpError(404, "no such pairing request");
    const rk = "a:" + r.id;
    if (M === "GET" || M === "HEAD") {
      if (pollRate.exceeded(rk)) return tooMany(res, send, pollRate.retryAfterMs(rk));
      return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
    }
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    if (stepRate.exceeded(rk)) return tooMany(res, send, stepRate.retryAfterMs(rk));
    const b = await readJson(req, 64 * 1024) || {};
    const wrong = () => { throw new HttpError(409, `this step is not expected now (the request is ${r.state})`, { code: "pair_state", state: r.state }); };
    if (b.step === "nonce") {
      if (!stepAllowed("approver", "nonce", r.state)) wrong();
      if (!B64_32.test(String(b.nonce || ""))) throw new HttpError(400, "`nonce` must be 43 base64url characters");
      r.nonceA = b.nonce; r.state = "nonce";
    } else if (b.step === "approve") {
      if (!stepAllowed("approver", "approve", r.state)) wrong();
      const box = b.box;
      if (!box || typeof box !== "object" || typeof box.iv !== "string" || typeof box.ct !== "string" || box.iv.length > 32 || box.ct.length > 48 * 1024) throw new HttpError(400, "`box` must be {iv, ct}: the key sealed to the new device");
      r.box = { iv: box.iv, ct: box.ct }; r.state = "approved";
      audit("device.pair.approve", { ns, id: r.id, approver: r.approver });
    } else if (b.step === "deny") {
      // the approver may withdraw until the new device starts completing; a denied request stays denied (src/pair-steps.js)
      if (!stepAllowed("approver", "deny", r.state)) wrong();
      r.state = "denied"; r.box = null;
      audit("device.pair.deny", { ns, id: r.id, approver: r.approver });
    } else throw new HttpError(400, "`step` must be nonce, approve or deny");
    return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
  }

  /** Make a new setup key for ns (`tsk_…`, returned once) and retire its configured token (DATA_DIR/_setup.json). */
  async function rotateSetupKey(ns) {
    const { secret } = await store.createSecret(ns, "setup", { replace: true, prefix: "tsk_", bytes: 32, label: "Setup key" });
    setup[ns] = { retiredAt: new Date(now()).toISOString() };
    await atomicWrite(setupFile, JSON.stringify(setup));
    audit("setup-key.rotate", { ns, target: "setup:" + String(ns).slice(0, 12) });
    return secret;
  }
  /** A cluster move (src/cluster/node.js): the setup-key state of these namespaces ({ns: {retiredAt}}), taking it in on the
   * destination (merged into this node's _setup.json) and dropping it from the source once its copy is deleted. */
  const exportSetup = list => Object.fromEntries(list.filter(ns => setup[ns]).map(ns => [ns, Object.assign({}, setup[ns])]));
  /** Merge a moved library's setup-key state ({ns: {retiredAt}}) into _setup.json. */
  async function importSetup(entries) {
    let n = 0;
    for (const [ns, v] of Object.entries(entries || {})) if (/^[a-f0-9]{64}$/.test(ns) && v && typeof v === "object") { setup[ns] = { retiredAt: typeof v.retiredAt === "string" ? v.retiredAt.slice(0, 40) : null }; n++; }
    if (n) await atomicWrite(setupFile, JSON.stringify(setup));
    return n;
  }
  /** Remove these namespaces' setup-key state (a moved library's old copy deleted, or an aborted move). */
  async function dropSetup(list) {
    let n = 0; for (const ns of list) if (setup[ns]) { delete setup[ns]; n++; }
    if (n) await atomicWrite(setupFile, JSON.stringify(setup));
    return n;
  }
  /** Every live device of every library (server administration, src/admin.js) → [{ns, ...view}]. */
  async function listAll() {
    const all = await store.loadSecrets();
    return Object.values(all).filter(e => e.kind === "device" && nsSet.has(e.ns)).map(e => Object.assign({ ns: e.ns }, view(e, null)));
  }
  /** A removal by the server administrator (src/admin.js): like DELETE /v1/devices/:id from elsewhere. → secrets revoked, or -1. */
  /** A removal by the library's hosted account (src/accounts.js) → revoked, or -1. wipe left out (or null): the library's
      erase setting decides; false signs the device out without asking it to erase its data (a passphrase reset that signs
      everything out). */
  /** The options of a removal asked for by the library's owner: wipe as given, else the library's setting. */
  const ownerOpts = (ns, { byName = "your account", wipe } = {}) => ({ wipe: wipe == null ? settings(ns).wipe : !!wipe, reason: "removed", byName });
  const removeFor = (ns, id, o) => remove(ns, id, ownerOpts(ns, o));
  /** removeFor for every id in one go → the number of devices removed. */
  const removeAllFor = async (ns, ids, o) => (await removeMany(ns, ids, ownerOpts(ns, o))).size;
  const removeByAdmin = (ns, id, wipe) => removeFor(ns, id, { byName: "the server administrator", wipe });

  /* ---------- /v1/devices… and /v1/setup-key: one handler per route (deviceRoutes below says who may use each) ---------- */
  const NO_STORE = { "Cache-Control": "no-store" };
  /** GET setup-key: whether the library has a setup key of its own. */
  const setupKeyState = async ({ res, ns, send }) => send(res, 200, { set: (await store.listSecrets(ns, "setup")).length > 0, retired: retired(ns) }, NO_STORE);
  /** POST setup-key: make a new one and retire the configured token. */
  async function newSetupKey({ res, ns, send }) {
    // l-auth: once a server administrator with two-factor sign-in exists, the setup key is bootstrap-only: rotating it
    // (which signs out every device still using the configured token) needs an admin session (src/admin.js)
    if (adminEnrolled()) { audit("setup-key.rotate", { ns, result: "fail", reason: "admin_required" }); throw new HttpError(403, "this server has an administrator with two-factor sign-in: rotate the setup key on the server administration page (/admin)", { code: "admin_required" }); }
    return send(res, 201, { key: await rotateSetupKey(ns), retired: true }, NO_STORE);
  }
  /** GET devices: the live devices, the last removed ones, the settings and the tokens tied to no device. */
  async function listDevices({ res, ns, auth, send }) {
    const { live, dead } = await entries(ns);
    dead.sort((a, b) => String(b.removedAt || "").localeCompare(String(a.removedAt || "")));
    return send(res, 200, { devices: live.map(e => view(e, auth.deviceId)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))), removed: dead.slice(0, 20).map(e => ({ id: e.id, name: e.label || "", removedAt: e.removedAt || null, reason: e.reason || "removed" })), settings: settings(ns), you: auth.deviceId || null, via: role(auth),
      untied: untied ? await untied.list(ns) : [], legacyDays: untied ? untied.days : 0 }, NO_STORE); // untied: tokens no device removal revokes
  }
  /** POST devices: a device registers itself directly with the setup key (first device, migration of a device that held the
   *  library token) or with the recovery words; a device credential can't add devices this way (pairing needs an approval). */
  async function registerDevice({ req, res, ns, auth, readJson, send }) {
    const byWords = role(auth) === "recovery";
    const b = await readJson(req, 4096) || {};
    const out = await register(ns, { id: b.id, credential: b.credential, proofKey: b.proofKey || null, name: b.name, platform: b.platform, how: byWords ? "recovery" : "token", byName: byWords ? "the recovery words" : null });
    return send(res, out.created ? 201 : 200, { ok: true, device: view(out.entry, out.entry.id) }, NO_STORE);
  }
  /** GET devices/activity: what happened to the library's devices since ?since=. */
  function listActivity({ res, ns, auth, send, q }) {
    const since = Date.parse(String(q && q.since || "")) || 0;
    return send(res, 200, { activity: readFile(ns).activity.filter(e => Date.parse(e.at) > since), you: auth.deviceId || null }, NO_STORE);
  }
  /** GET devices/settings. */
  const showSettings = ({ res, ns, send }) => send(res, 200, settings(ns));
  /** PATCH / PUT devices/settings: whether a removed device is asked to erase its data. */
  async function changeSettings({ req, res, ns, readJson, send }) {
    const b = await readJson(req, 4096) || {};
    if (typeof b.wipe !== "boolean") throw new HttpError(400, "`wipe` must be true or false");
    await editFile(ns, j => { j.wipe = b.wipe; });
    audit("device.settings", { ns, wipe: b.wipe });
    return send(res, 200, { wipe: b.wipe });
  }
  /** DELETE devices/untied (all) and devices/untied/:tid (one): revoke tokens tied to no device (src/untied-tokens.js). */
  async function revokeUntied({ res, ns, auth, send, params }) {
    const tid = params.tid || null;
    const n = await untied.revoke(ns, tid, who(auth)); if (tid && !n) throw new HttpError(404, "no such token");
    return send(res, 200, { ok: true, revoked: n });
  }
  /** POST devices/untied/:tid/keep: keep such a token past a legacy lifetime. */
  async function keepUntied({ res, ns, send, params }) {
    if (!(await untied.keep(ns, params.tid))) throw new HttpError(404, "no such token");
    return send(res, 200, { ok: true, kept: params.tid });
  }
  /** PUT devices/:id/proof-key: a device binds its credential to its device key (5h): once, for its own entry, proven with
   *  that very key; the same key again is a no-op, another key is refused (a credential bound to a key changes key only by
   *  pairing again). */
  async function bindProofKey({ req, res, ns, auth, readJson, send, proveKey, params: { id } }) {
    const b = await readJson(req, 4096) || {};
    const k = proofKeyOf(b.proofKey);
    if (auth.proofKey) {
      if (auth.proofKey !== k.pk) throw new HttpError(409, "this device's credential is already bound to another key; remove the device and pair it again", { code: "key_exists" });
      return send(res, 200, { ok: true, bound: true, keyId: k.pkid, already: true }, NO_STORE);
    }
    if (typeof proveKey !== "function") throw new HttpError(501, "device keys are not available");
    proveKey(k.pk, k.pkid); // the request carries a valid proof made with the key it registers (throws 401)
    const e = await store.updateSecret(ns, "device", id, { pk: k.pk, pkid: k.pkid, pkAt: new Date(now()).toISOString() });
    if (!e) throw new HttpError(404, "no such device");
    audit("device.bind", { ns, id, keyId: k.pkid, target: "device:" + id });
    return send(res, 200, { ok: true, bound: true, keyId: k.pkid }, NO_STORE);
  }
  /** Whether a credential's hash belongs to anything but device id of ns (a library token, another secret). */
  const credentialTaken = (all, h, ns, id) => nsSet.has(h) || !!(all[h] && !(all[h].kind === "device" && all[h].id === id && all[h].ns === ns));
  /** PUT devices/:id/credential: a key rotation: the device replaces its own credential (authenticated with the old one)
   *  and every other device of the library is removed (they can't derive the new credential without the new key: they are
   *  added again). */
  async function replaceCredential({ req, res, ns, auth, readJson, send, params: { id } }) {
    const b = await readJson(req, 4096) || {};
    if (!CRED_RE.test(String(b.credential || ""))) throw new HttpError(400, "`credential` must be a device credential (tdv_ + 43 characters)");
    const all = await store.loadSecrets();
    if (credentialTaken(all, sha256(b.credential), ns, id)) throw new HttpError(409, "that credential is in use");
    const ok = await store.rekeySecret(ns, "device", id, b.credential);
    if (!ok) throw new HttpError(404, "no such device");
    let removed = 0;
    if (b.others === "remove") {
      const { live } = await entries(ns);
      removed = (await removeMany(ns, live.filter(e => e.id !== id).map(e => e.id), { wipe: false, reason: "rotated" })).size;
    }
    audit("device.rekey", { ns, id, removedOthers: removed });
    await activity(ns, { kind: "rekeyed", device: id, name: await actorName(ns, auth), removed });
    return send(res, 200, { ok: true, removed });
  }
  /** PATCH devices/:id: a new name. */
  async function renameDevice({ req, res, ns, auth, readJson, send, params: { id } }) {
    const b = await readJson(req, 4096) || {};
    const name = clean(b.name, 80);
    if (!name) throw new HttpError(400, "`name` must be a non-empty name");
    const e = await store.updateSecret(ns, "device", id, { label: name });
    if (!e) throw new HttpError(404, "no such device");
    await activity(ns, { kind: "renamed", device: id, name, byName: await actorName(ns, auth) });
    return send(res, 200, { ok: true, device: view(e, auth.deviceId) });
  }
  /** DELETE devices/:id: remove a device, or sign this one out. */
  async function removeDevice({ res, ns, auth, send, q, params: { id } }) {
    const self = auth.deviceId === id;
    // a device signing itself out erases nothing (it is the one acting); a removal from elsewhere follows the library's
    // "Erase removed devices" setting, kept with the tombstone, so the setting at removal time is what the device obeys
    const n = await remove(ns, id, { wipe: !self && settings(ns).wipe, reason: self ? "signed-out" : "removed", by: who(auth), byName: await actorName(ns, auth) });
    if (n < 0) throw new HttpError(404, "no such device");
    // ?untied=1: also revoke the tokens not tied to any device (a lost device may have copied them)
    const also = untied && /^(?:1|true|yes)$/.test(String(q && q.untied || "")) ? await untied.revoke(ns, null, who(auth)) : 0;
    return send(res, 200, { ok: true, revoked: n + also, untiedRevoked: also, wipe: !self && settings(ns).wipe });
  }

  const table = createRouteTable(deviceRoutes({ setupKeyState, newSetupKey, listDevices, registerDevice, listActivity, showSettings, changeSettings, revokeUntied, keepUntied, bindProofKey, replaceCredential, renameDevice, removeDevice }, !!untied));
  /** The check of each access rule: throws 403. A rule not listed here stops the request (it has no check to call). */
  const CHECK = {
    [LIBRARY]: auth => need(auth, "admin", "device", "recovery"),
    [ADDER]: auth => need(auth, "admin", "recovery"),
    [SETUP_KEY]: auth => { if (role(auth) !== "admin") throw new HttpError(403, "only the setup key (or the server's configured token) can make a new setup key", { code: "devices_forbidden" }); },
    [ITSELF]: (auth, { no }, { id }) => { if (role(auth) !== "device" || auth.deviceId !== id) throw new HttpError(403, no, { code: "devices_forbidden" }); },
  };
  /** /v1/devices… and /v1/setup-key for an authenticated request (ctx from src/handlers/services.js). */
  async function route(req, res, ctx) {
    const { seg, M, auth } = ctx;
    if (seg[0] === "devices" && seg[1] === "pair") return pairRoute(req, res, ctx);
    const hit = table.find(M, seg), row = hit ? hit.route : table.at(seg);
    if (!row) throw new HttpError(404, "not found");
    if (!hit) {
      if (row.access === SETUP_KEY) CHECK[SETUP_KEY](auth); // (on any other path everyone is told that the method is wrong)
      throw new HttpError(405, "method not allowed");
    }
    CHECK[row.access](auth, row, hit.params);
    return row.run(Object.assign({ req, res, params: hit.params }, ctx));
  }

  /** The live devices of ns that were added with the recovery words (how "recovery": they signed in with the phrase
   * sign-in token and registered, or a phrase sign-in approved their pairing), except the device making the request →
   * [{id, name}]. */
  async function addedByWords(ns, a) {
    const { live } = await entries(ns);
    return live.filter(e => e.how === "recovery" && e.id !== (a && a.deviceId)).map(e => ({ id: e.id, name: e.label || "" }));
  }
  /** Phrase sign-in turned off (DELETE /v1/recovery; package k-data): the devices the words added are removed too, since
   * the words that authorised them are revoked. Devices added by approval or with the setup key stay; so does the device
   * asking (it is the one acting). Each removal follows the library's "Erase removed devices" setting, reason
   * "phrase-off". → the removed devices [{id, name}]. */
  async function removeAddedByWords(ns, a) {
    const list = await addedByWords(ns, a);
    const gone = await removeMany(ns, list.map(d => d.id), { wipe: settings(ns).wipe, reason: "phrase-off", by: who(a), byName: await actorName(ns, a) });
    return list.filter(d => gone.has(d.id));
  }

  /** The pairing 429 for a client the server-wide failed-authentication limit stopped (app.js, before authentication). */
  const throttledAnswer = (res, send) => tooMany(res, send, win);
  /* a cluster pairing hand-over (src/cluster/node.js): a request made on one node, claimed by a library on another, moves
     whole to that node (its secret's hash, keys and state: never the secret) */
  const exportPair = (q) => { const r = q.id ? pairs.get(q.id) : [...pairs.values()].find(x => x.code === q.code && x.state === "open"); if (!r || r.state !== "open" || r.expiresAt <= now()) return null; pairs.delete(r.id); return Object.assign({}, r); };
  /** Take in a pairing request handed over by another node (validated: id, hash, code, key, open, not expired). */
  function importPair(r) {
    if (!r || !ID_RE.test(String(r.id)) || !/^[a-f0-9]{64}$/.test(String(r.secretHash)) || !/^\d{8}$/.test(String(r.code)) || !PUB_RE.test(String(r.pubN)) || r.state !== "open" || !(Number(r.expiresAt) > now())) return false;
    if (pairs.has(r.id)) return false;
    pairs.set(r.id, { id: r.id, secretHash: r.secretHash, code: r.code, createdAt: Number(r.createdAt) || now(), expiresAt: Number(r.expiresAt), state: "open", pubN: r.pubN, name: clean(r.name, 80) || "New device", platform: clean(r.platform, 40), prev: clean(r.prev, 80) || null, ik: String(r.ik || "").slice(0, 64), secretFails: 0, ns: null, approver: null, pubA: null, commit: null, nonceA: null, nonceN: null, box: null });
    return true;
  }
  return { auth, route, publicRoute, activity, actorName, throttledAnswer, retired, settings, coarseIp, rotateSetupKey, listAll, removeByAdmin, removeFor, removeAllFor, register, setMaxFor: fn => { maxFor = typeof fn === "function" ? fn : null; }, entries, commitOf, addedByWords, removeAddedByWords, exportSetup, importSetup, dropSetup, exportPair, importPair, limits: L, _pairs: pairs, _locks: locks, _limiters: { pairRate, readdRate, pollRate, stepRate, claimRate, claimFails, libHourly } };
}

module.exports = { createDevices, deviceRoutes, pairLimits, commitOf, coarseIp, ID_RE, CRED_RE, proofKeyOf };
