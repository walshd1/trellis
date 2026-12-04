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
 * device: <its id>, wipe}, its event streams end at once (w10d.endVia "device:<id>") and every secret the device created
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
const { createLimiter, ipKey, safeJsonParse } = require("./security");

const ID_RE = /^[A-Za-z0-9_-]{22}$/; // a device's public id: 16 bytes, base64url
const CRED_RE = /^tdv_[A-Za-z0-9_-]{43}$/; // a device credential: 32 bytes, base64url
const PUB_RE = /^[A-Za-z0-9_-]{87}$/; // an uncompressed P-256 public key (65 bytes), base64url
const B64_32 = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url (commitments, nonces)
const SEEN_FLUSH_MS = 5 * 60 * 1000; // last-seen time and network are written at most this often per device
const TOMB_KEEP_MS = 400 * 24 * 3600 * 1000; // removed devices are remembered this long (their credential stays refused)
const TOMB_MAX = 500; // and at most this many per library (the oldest go first)

/** A display string: control and bidi characters dropped, trimmed, at most max characters. */
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, "").trim().slice(0, max);
/** The address kept as "last seen from": IPv4 to its /24, IPv6 to its /48 (no geolocation, no full address). */
function coarseIp(ip) {
  const s = String(ip || "").replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split(".").slice(0, 3).join(".") + ".0/24";
  if (s.includes(":")) return s.split(":").slice(0, 3).join(":") + "::/48";
  return null;
}
/** The pairing commitment the new device sends (app/lib/device-auth.js commit): base64url SHA-256 of the two public keys
 * and its nonce. Checked here as well as on the approving device. */
const commitOf = (pubN, pubA, nonceN) => crypto.createHash("sha256").update(`trellis-pair-commit-v1|${pubN}|${pubA}|${nonceN}`).digest("base64url");

/**
 * The device registry. opts: {store, config, clock, audit, w10d (event streams), w10i (Web Push), logger, nsSet, authFails}. Returns {auth(entry, ip),
 * route(req, res, ctx), publicRoute(req, res, p, ctx), retired(ns), wipe(ns)}.
 */
function createDevices({ store, config, clock = () => new Date(), audit = () => {}, w10d = null, w10i = null, logger = null, nsSet, authFails = null }) {
  const now = () => clock().getTime();
  const ttl = config.pairTtlMs || 10 * 60 * 1000;
  const maxDevices = config.maxDevices || 100;
  const pairRate = createLimiter(config.rateWindowMs || 60000, config.pairRateMax == null ? 10 : config.pairRateMax); // pairing requests per IP
  const claimFails = createLimiter(config.rateWindowMs || 60000, config.pairClaimFailMax == null ? 10 : config.pairClaimFailMax); // wrong codes per library
  const pairs = new Map(); // id → request (memory only)
  const seen = new Map(); // "ns:id" → {at, ip, flushed}

  /* ---------- the setup key and the retired configured tokens (DATA_DIR/_setup.json: {ns: {retiredAt}}) ---------- */
  const setupFile = path.join(config.dataDir, "_setup.json");
  let setup = {};
  try { setup = safeJsonParse(fs.readFileSync(setupFile, "utf8")) || {}; } catch (e) { setup = {}; }
  /** Whether ns's configured token was retired by a setup-key rotation (it then signs in no more). */
  const retired = ns => !!(setup[ns] && setup[ns].retiredAt);

  /* ---------- per-library settings and the device-activity log (DATA_DIR/<ns>/devices.json: {wipe, activity}) ---------- */
  const setFile = ns => path.join(store.nsDir(ns), "devices.json");
  /** ns's devices.json: {wipe, activity: [newest last]}. */
  function readFile(ns) { try { const j = safeJsonParse(fs.readFileSync(setFile(ns), "utf8")); return { wipe: j.wipe !== false, activity: Array.isArray(j.activity) ? j.activity : [] }; } catch (e) { return { wipe: true, activity: [] }; } }
  /** Change ns's devices.json under its lock (fn edits the object in place). */
  const editFile = (ns, fn) => store.withLock("devices:" + ns, async () => { const j = readFile(ns); fn(j); await atomicWrite(setFile(ns), JSON.stringify(j)); return j; });
  /** ns's device settings: {wipe} ("Erase removed devices", on unless turned off). */
  const settings = ns => ({ wipe: readFile(ns).wipe });
  const ACT_MAX = 100; // activity entries kept per library
  /** The sentence a notice shows (English; the app words it from the fields itself). */
  function sentence(ev) {
    const n = ev.name || "A device", b = ev.byName ? " by " + ev.byName : "";
    if (ev.kind === "removed") return `${n} was removed from your library${b}.` + (ev.wipe ? " It will erase its Trellis data when it next connects." : "");
    if (ev.kind === "added") return `${n} was added to your library${b}.`;
    if (ev.kind === "readded") return `${n} was added to your library again${b}${ev.prev ? ` (previously removed: ${ev.prev})` : ""}.`;
    if (ev.kind === "renamed") return `A device was renamed to ${n}${b}.`;
    if (ev.kind === "rekeyed") return `${n} changed the encryption key; other devices were signed out.`;
    if (ev.kind === "signed-out") return `${n} signed out of your library.`;
    return `${n}: ${ev.kind}`;
  }
  /** Record a device event in ns's activity log and tell the other devices: the live event stream ("devices"), and Web
   * Push for additions and removals (names left out where a device asked for private previews). A removed device is told
   * nothing (its streams are closed and its push subscriptions dropped). ev: {kind, device, name, by, byName, wipe, prev,
   * how}. */
  async function activity(ns, ev) {
    const e = Object.assign({ id: crypto.randomBytes(6).toString("base64url"), at: new Date(now()).toISOString() }, ev);
    e.text = sentence(e);
    await editFile(ns, j => { j.activity.push(e); if (j.activity.length > ACT_MAX) j.activity = j.activity.slice(-ACT_MAX); });
    const gone = e.kind === "removed" || e.kind === "signed-out" ? e.device : null;
    if (w10d && w10d.notify) w10d.notify(ns, "devices", e, gone ? "device:" + gone : null);
    if (w10i && w10i.pushNotice && ["removed", "added", "readded"].includes(e.kind) && e.how !== "token")
      w10i.pushNotice(ns, { text: e.text }, { except: gone }).catch(err => logger && logger.warn("device notice push failed", { err: String(err) }));
    return e;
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
    return { ns: e.ns, kind: "full", via: "device", deviceId: e.id };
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
    return { id: e.id, name: e.label || "", platform: e.platform || "", how: e.how || "token", createdAt: e.createdAt, lastSeenAt: s && s.at ? new Date(s.at).toISOString() : e.lastSeenAt || null, lastIp: (s && s.ip) || e.lastIp || null, current: !!me && e.id === me };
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
  /** Create device entry {id, credential, name, platform, how, by} in ns (idempotent for the same id and credential) →
   * {entry, created}. */
  async function register(ns, d) {
    if (!ID_RE.test(String(d.id || ""))) throw new HttpError(400, "`id` must be a device id (22 base64url characters)");
    if (!CRED_RE.test(String(d.credential || ""))) throw new HttpError(400, "`credential` must be a device credential (tdv_ + 43 characters)");
    const had = await checkFresh(ns, d.id, d.credential);
    if (had) return { entry: had, created: false };
    const { live } = await entries(ns);
    if (live.length >= maxDevices) throw new HttpError(409, `a library may have at most ${maxDevices} devices; remove one first`);
    const { entry } = await store.createSecret(ns, "device", { secret: d.credential, label: clean(d.name, 80) || "Device", extra: { id: d.id, platform: clean(d.platform, 40), how: d.how, by: d.by || null } });
    audit("device.add", { ns, id: d.id, how: d.how });
    await activity(ns, { kind: d.prev ? "readded" : "added", device: d.id, name: entry.label, by: d.by || null, byName: d.byName || null, prev: d.prev || null, how: d.how });
    return { entry, created: true };
  }
  /** Remove device id of ns: its entry becomes a tombstone (wipe: whether it should erase itself), its streams end and the
   * secrets it created are revoked. → number of secrets revoked, or -1 when there is no such device. */
  async function remove(ns, id, { wipe, reason, byName = null, by = null }) {
    const e = await store.retireSecret(ns, "device", id, "device-removed", { wipe: !!wipe, reason, removedAt: new Date(now()).toISOString() });
    if (!e) return -1;
    if (w10d) w10d.endVia(ns, "device:" + id);
    seen.delete(ns + ":" + id);
    const n = await store.revokeVia("viaDevice", ns + ":" + id);
    await store.pruneKind(ns, "device-removed", now() - TOMB_KEEP_MS, TOMB_MAX);
    audit("device.remove", { ns, id, reason, wipe: !!wipe, revoked: n });
    if (reason !== "rotated") await activity(ns, { kind: reason === "signed-out" ? "signed-out" : "removed", device: id, name: e.label || "", by, byName, wipe: !!wipe });
    return n;
  }

  /* ---------- pairing (memory only) ---------- */
  /** Drop expired and finished requests. */
  function sweep() { const t = now(); for (const [id, p] of pairs) if (p.expiresAt <= t || p.state === "done") pairs.delete(id); }
  /** An 8-digit lookup code not used by another open request. */
  function newCode() { for (;;) { const c = String(crypto.randomInt(0, 1e8)).padStart(8, "0"); if (![...pairs.values()].some(p => p.code === c)) return c; } }
  /** What the new device sees of its request. */
  const forNew = p => ({ id: p.id, state: p.state, expiresAt: new Date(p.expiresAt).toISOString(), pubA: p.pubA, nonceA: p.nonceA, box: p.box });
  /** What the approving device sees of a request it claimed. */
  const forApprover = p => ({ id: p.id, state: p.state, expiresAt: new Date(p.expiresAt).toISOString(), name: p.name, platform: p.platform, prev: p.prev, pub: p.pubN, commit: p.commit, nonceN: p.nonceN });
  /** The approver identity of an authenticated request (the device id, or the kind of admin access). */
  const who = a => (a.via === "device" ? "device:" + a.deviceId : a.via === "recovery" ? "recovery" : "admin");

  /**
   * The new device's side, before it holds any credential: POST /v1/devices/pair-request {pub, name, platform, prev?} →
   * {id, secret, code, expiresAt}; GET /v1/devices/pair-request/:id and POST …/:id {step: commit | reveal | complete}
   * with header X-Pair-Secret. Returns true when it answered.
   */
  async function publicRoute(req, res, p, { ip, throttled, authFailed, readJson, send }) {
    const m = /^\/v1\/devices\/pair-request(?:\/([A-Za-z0-9_-]{22}))?\/?$/.exec(p);
    if (!m) return false;
    if (throttled()) { send(res, 429, { error: "too many failed attempts; try again later" }); return true; }
    sweep();
    if (!m[1]) {
      if (req.method !== "POST") throw new HttpError(405, "method not allowed");
      if (pairRate.exceeded(ipKey(ip))) { send(res, 429, { error: "too many pairing requests from this address; try again later" }, { "Retry-After": String(Math.ceil((config.rateWindowMs || 60000) / 1000)) }); return true; }
      if (pairs.size >= (config.pairMax || 500)) throw new HttpError(503, "too many pairing requests are waiting; try again in a few minutes");
      const b = await readJson(req, 4096) || {};
      if (!PUB_RE.test(String(b.pub || ""))) throw new HttpError(400, "`pub` must be a P-256 public key (raw, base64url)");
      const id = crypto.randomBytes(16).toString("base64url"); const secret = crypto.randomBytes(32).toString("base64url");
      // prev: the name this device had before it was removed, a hint the approver sees ("previously removed: …"); it grants nothing
      const r = { id, secretHash: sha256(secret), code: newCode(), createdAt: now(), expiresAt: now() + ttl, state: "open", pubN: b.pub, name: clean(b.name, 80) || "New device", platform: clean(b.platform, 40), prev: clean(b.prev, 80) || null, ns: null, approver: null, pubA: null, commit: null, nonceA: null, nonceN: null, box: null };
      pairs.set(id, r);
      send(res, 201, { id, secret, code: r.code, expiresAt: new Date(r.expiresAt).toISOString() }, { "Cache-Control": "no-store" });
      return true;
    }
    const r = pairs.get(m[1]); const sec = String(req.headers["x-pair-secret"] || "");
    if (!r || !sec || sha256(sec) !== r.secretHash) { authFailed(); throw new HttpError(404, "no such pairing request (it may have expired)"); }
    if (req.method === "GET" || req.method === "HEAD") { send(res, 200, forNew(r), { "Cache-Control": "no-store" }); return true; }
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    const b = await readJson(req, 4096) || {};
    const wrong = () => { throw new HttpError(409, `this step is not expected now (the request is ${r.state})`, { code: "pair_state", state: r.state }); };
    if (b.step === "commit") {
      if (r.state !== "claimed") wrong();
      if (!B64_32.test(String(b.commit || ""))) throw new HttpError(400, "`commit` must be 43 base64url characters");
      r.commit = b.commit; r.state = "committed";
    } else if (b.step === "reveal") {
      if (r.state !== "nonce") wrong();
      if (!B64_32.test(String(b.nonce || ""))) throw new HttpError(400, "`nonce` must be 43 base64url characters");
      if (commitOf(r.pubN, r.pubA, b.nonce) !== r.commit) { r.state = "denied"; throw new HttpError(400, "the nonce does not match the commitment; the request was cancelled", { code: "commit_mismatch" }); }
      r.nonceN = b.nonce; r.state = "revealed";
    } else if (b.step === "complete") {
      if (r.state !== "approved") wrong();
      r.state = "completing"; // one completion only, even when two arrive at once
      try {
        const { entry } = await register(r.ns, { id: b.id, credential: b.credential, name: r.name, platform: r.platform, how: r.via === "recovery" ? "recovery" : "paired", by: r.approver, byName: r.approverName, prev: r.prev });
        r.state = "done"; pairs.delete(r.id);
        send(res, 201, { ok: true, device: view(entry, entry.id) }, { "Cache-Control": "no-store" });
        return true;
      } catch (e) { r.state = "approved"; throw e; }
    } else throw new HttpError(400, "`step` must be commit, reveal or complete");
    send(res, 200, forNew(r), { "Cache-Control": "no-store" });
    return true;
  }

  /** The approving device's side: claim, poll, nonce, approve, deny (seg after "devices", "pair"). */
  async function pairRoute(req, res, { seg, M, ns, auth, readJson, send, ip }) {
    need(auth, "admin", "device", "recovery");
    sweep();
    if (seg[2] === "claim" && seg.length === 3) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      if (claimFails.over("ns:" + ns)) throw new HttpError(429, "too many wrong pairing codes for this library; try again later");
      const b = await readJson(req, 4096) || {};
      const code = String(b.code || "").replace(/\D/g, "");
      if (!PUB_RE.test(String(b.pub || ""))) throw new HttpError(400, "`pub` must be a P-256 public key (raw, base64url)");
      const r = code.length === 8 ? [...pairs.values()].find(x => x.code === code && x.state === "open") : null;
      if (!r) { claimFails.hit("ns:" + ns); if (authFails) authFails.hit(ipKey(ip)); throw new HttpError(404, "no pairing request with that code (check the code on the new device; it lasts 10 minutes)", { code: "pair_code" }); }
      Object.assign(r, { ns, approver: who(auth), approverName: await actorName(ns, auth), via: auth.via || null, pubA: b.pub, state: "claimed" });
      return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
    }
    const r = seg.length === 3 ? pairs.get(seg[2]) : null;
    if (!r || r.ns !== ns || r.approver !== who(auth)) throw new HttpError(404, "no such pairing request");
    if (M === "GET" || M === "HEAD") return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    const b = await readJson(req, 64 * 1024) || {};
    const wrong = () => { throw new HttpError(409, `this step is not expected now (the request is ${r.state})`, { code: "pair_state", state: r.state }); };
    if (b.step === "nonce") {
      if (r.state !== "committed") wrong();
      if (!B64_32.test(String(b.nonce || ""))) throw new HttpError(400, "`nonce` must be 43 base64url characters");
      r.nonceA = b.nonce; r.state = "nonce";
    } else if (b.step === "approve") {
      if (r.state !== "revealed") wrong();
      const box = b.box;
      if (!box || typeof box !== "object" || typeof box.iv !== "string" || typeof box.ct !== "string" || box.iv.length > 32 || box.ct.length > 48 * 1024) throw new HttpError(400, "`box` must be {iv, ct}: the key sealed to the new device");
      r.box = { iv: box.iv, ct: box.ct }; r.state = "approved";
      audit("device.pair.approve", { ns, id: r.id, approver: r.approver });
    } else if (b.step === "deny") {
      r.state = "denied"; r.box = null;
      audit("device.pair.deny", { ns, id: r.id, approver: r.approver });
    } else throw new HttpError(400, "`step` must be nonce, approve or deny");
    return send(res, 200, forApprover(r), { "Cache-Control": "no-store" });
  }

  /** /v1/devices… and /v1/setup-key for an authenticated request (ctx from app.js v1). */
  async function route(req, res, ctx) {
    const { seg, M, ns, auth, readJson, send } = ctx;
    if (seg[0] === "setup-key") {
      if (seg.length !== 1) throw new HttpError(404, "not found");
      if (role(auth) !== "admin") throw new HttpError(403, "only the setup key (or the server's configured token) can make a new setup key", { code: "devices_forbidden" });
      if (M === "GET") return send(res, 200, { set: (await store.listSecrets(ns, "setup")).length > 0, retired: retired(ns) }, { "Cache-Control": "no-store" });
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      const { secret } = await store.createSecret(ns, "setup", { replace: true, prefix: "tsk_", bytes: 32, label: "Setup key" });
      setup[ns] = { retiredAt: new Date(now()).toISOString() };
      await atomicWrite(setupFile, JSON.stringify(setup));
      audit("setup-key.rotate", { ns });
      return send(res, 201, { key: secret, retired: true }, { "Cache-Control": "no-store" });
    }
    if (seg[1] === "pair") return pairRoute(req, res, ctx);
    if (seg.length === 1) {
      if (M === "GET" || M === "HEAD") {
        need(auth, "admin", "device", "recovery");
        const { live, dead } = await entries(ns);
        dead.sort((a, b) => String(b.removedAt || "").localeCompare(String(a.removedAt || "")));
        return send(res, 200, { devices: live.map(e => view(e, auth.deviceId)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))), removed: dead.slice(0, 20).map(e => ({ id: e.id, name: e.label || "", removedAt: e.removedAt || null, reason: e.reason || "removed" })), settings: settings(ns), you: auth.deviceId || null, via: role(auth) }, { "Cache-Control": "no-store" });
      }
      if (M === "POST") {
        // a device registers itself directly with the setup key (first device, migration of a device that held the library
        // token) or with the recovery words; a device credential can't add devices this way (pairing needs an approval)
        const r = need(auth, "admin", "recovery");
        const b = await readJson(req, 4096) || {};
        const out = await register(ns, { id: b.id, credential: b.credential, name: b.name, platform: b.platform, how: r === "recovery" ? "recovery" : "token", byName: r === "recovery" ? "the recovery words" : null });
        return send(res, out.created ? 201 : 200, { ok: true, device: view(out.entry, out.entry.id) }, { "Cache-Control": "no-store" });
      }
      throw new HttpError(405, "method not allowed");
    }
    if (seg[1] === "activity" && seg.length === 2) {
      need(auth, "admin", "device", "recovery");
      if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "method not allowed");
      const since = Date.parse(String(ctx.q && ctx.q.since || "")) || 0;
      return send(res, 200, { activity: readFile(ns).activity.filter(e => Date.parse(e.at) > since), you: auth.deviceId || null }, { "Cache-Control": "no-store" });
    }
    if (seg[1] === "settings" && seg.length === 2) {
      need(auth, "admin", "device", "recovery");
      if (M === "GET") return send(res, 200, settings(ns));
      if (M !== "PATCH" && M !== "PUT") throw new HttpError(405, "method not allowed");
      const b = await readJson(req, 4096) || {};
      if (typeof b.wipe !== "boolean") throw new HttpError(400, "`wipe` must be true or false");
      await editFile(ns, j => { j.wipe = b.wipe; });
      audit("device.settings", { ns, wipe: b.wipe });
      return send(res, 200, { wipe: b.wipe });
    }
    const id = seg[1];
    if (!ID_RE.test(String(id || ""))) throw new HttpError(404, "not found");
    if (seg.length === 3 && seg[2] === "credential") {
      // a key rotation: the device replaces its own credential (authenticated with the old one) and every other device of
      // the library is removed (they can't derive the new credential without the new key: they are added again)
      if (M !== "PUT") throw new HttpError(405, "method not allowed");
      if (role(auth) !== "device" || auth.deviceId !== id) throw new HttpError(403, "a device replaces only its own credential", { code: "devices_forbidden" });
      const b = await readJson(req, 4096) || {};
      if (!CRED_RE.test(String(b.credential || ""))) throw new HttpError(400, "`credential` must be a device credential (tdv_ + 43 characters)");
      const all = await store.loadSecrets(); const h = sha256(b.credential);
      if (nsSet.has(h) || (all[h] && !(all[h].kind === "device" && all[h].id === id && all[h].ns === ns))) throw new HttpError(409, "that credential is in use");
      const ok = await store.rekeySecret(ns, "device", id, b.credential);
      if (!ok) throw new HttpError(404, "no such device");
      let removed = 0;
      if (b.others === "remove") {
        const { live } = await entries(ns);
        for (const e of live) if (e.id !== id && (await remove(ns, e.id, { wipe: false, reason: "rotated" })) >= 0) removed++;
      }
      audit("device.rekey", { ns, id, removedOthers: removed });
      await activity(ns, { kind: "rekeyed", device: id, name: await actorName(ns, auth), removed });
      return send(res, 200, { ok: true, removed });
    }
    if (seg.length !== 2) throw new HttpError(404, "not found");
    if (M === "PATCH") {
      need(auth, "admin", "device", "recovery");
      const b = await readJson(req, 4096) || {};
      const name = clean(b.name, 80);
      if (!name) throw new HttpError(400, "`name` must be a non-empty name");
      const e = await store.updateSecret(ns, "device", id, { label: name });
      if (!e) throw new HttpError(404, "no such device");
      await activity(ns, { kind: "renamed", device: id, name, byName: await actorName(ns, auth) });
      return send(res, 200, { ok: true, device: view(e, auth.deviceId) });
    }
    if (M === "DELETE") {
      need(auth, "admin", "device", "recovery");
      const self = auth.deviceId === id;
      // a device signing itself out erases nothing (it is the one acting); a removal from elsewhere follows the library's
      // "Erase removed devices" setting, kept with the tombstone, so the setting at removal time is what the device obeys
      const n = await remove(ns, id, { wipe: !self && settings(ns).wipe, reason: self ? "signed-out" : "removed", by: who(auth), byName: await actorName(ns, auth) });
      if (n < 0) throw new HttpError(404, "no such device");
      return send(res, 200, { ok: true, revoked: n, wipe: !self && settings(ns).wipe });
    }
    throw new HttpError(405, "method not allowed");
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
    const list = await addedByWords(ns, a); const wipe = settings(ns).wipe; const out = [];
    const byName = await actorName(ns, a);
    for (const d of list) if ((await remove(ns, d.id, { wipe, reason: "phrase-off", by: who(a), byName })) >= 0) out.push(d);
    return out;
  }

  return { auth, route, publicRoute, retired, settings, coarseIp, commitOf, addedByWords, removeAddedByWords, _pairs: pairs };
}

module.exports = { createDevices, commitOf, coarseIp, ID_RE, CRED_RE };
