/* Trellis end-to-end encrypted shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; CONTRACT.md
 * "Shared spaces", "End-to-end encrypted spaces"; the server: server/src/space-e2e.js). Prefix e2e. A classic script loaded
 * on demand by js/spaces/spaces.js (with lib/roster.js and js/spaces/identity.js) once this device holds or creates an e2e space, and a
 * CommonJS module (app/test/spaces-e2e.test.js). Nothing runs at load. WebCrypto only.
 *
 * One handle per space (TrellisSpacesE2E.create(env)): env {spaceId, memberId, node, genesis?, identity (js/spaces/identity.js
 * API: get, signer, unwrap, wrapFor), api(method, path, body) → JSON (throws {status, body}), meta {get(k, d), set(k, v)}
 * (this space's device meta), role() → this member's role, Sync?, Roster?, now?}.
 *
 * Keys. The space key K_s (AES-256, random, one per epoch) is made by the creator (epoch 1, wrapped to itself in the signed
 * genesis) and by whoever rotates (epoch + 1 on every removal). A device holds K_s only as wraps to its own ECDH key that an
 * admin SIGNED in the roster (genesis wrap, add wrap, rotate wraps): GET …/keys/mine is a convenience, and a wrap the roster
 * does not hold for this kid is never opened (a hostile server can wrap a key of its choosing to anyone's public key; it
 * cannot sign). The one other source is a link invite: K_s wrapped with k_inv, a random key that travels only in the link's
 * fragment (the server keeps the wrap, never k_inv); it is kept on this device as a wrap to its own key (meta "selfWraps").
 * Wrap AAD = JSON ["trellis-space-key", spaceId, epoch, kid] (the member id is server-assigned, so not bound).
 * Raw K_s stays in memory only (to derive the live and comment keys); the channel keys in the Keyring are non-extractable.
 *
 * Roster (lib/roster.js, kind "space", channel "space:<spaceId>"): pinned to the genesis id the invite link named (or this
 * device made), so a server cannot present another roster; every op verified (signature, self-certifying key, role rules).
 *
 * Sync: codec(readOnly) is the object js/sync/sync-delta.js encSync and js/sync/sync.js runEncSnapshot drive: batches are envelope v4
 * on the space's channel (js/sync/sync.js Keyring channel: replay, gap, fork, cutoff per node), opened only from roster members
 * whose role is editor or above (a removed one only up to its cutoff); snapshots are v4 "snap" envelopes signed by an
 * active editor or above, their sealed vector always present, a per-writer counter refusing rollbacks.
 *
 * Comments (commenters): signed sealed ops {coll, id, op: "put" | "del", item} posted to …/comments; every member opens
 * them in order and applies one only to the comments of that record, only to an item of the signer's own (item.kid = the
 * signing kid; a new item, or one the signer made), and only while the roster gives the signer commenter or above.
 *
 * Live (js/spaces/live.js): presence, cursors, ops and sync answers are sealed with HKDF(K_s, "trellis-live-v1") (AES-GCM, AAD
 * binds channel, epoch, kid, counter, tab, w, addressee), with a per-sender counter per tab and a 30 s window; op and sync
 * messages (w) are also signed, and taken only from roster editors and up. Cursors are not signed (spoofing a cursor is low
 * impact; signing costs about 1 ms per message).
 *
 * Attribution among editors is advisory: a batch's sender is authenticated, but a batch carries whole records that hold
 * other members' edits, so a field's clock node is not proof of who wrote it (docs/SECURITY-MODEL.md). */
"use strict";
const TrellisSpacesE2E = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const G = /** @type {any} */ (globalThis);
  /* A library by its page name, required in Node. get is a thunk (() => TrellisRoster): the page's libraries are top-level
     consts of classic scripts, so they are not properties of globalThis (a lookup there found none of them in a browser,
     and step P5 below never ran); js/spaces/spaces.js E2E_LIBS loads them before this file. */
  const lib = (get, path) => { let v = null; try { v = get(); } catch (e) { /* not loaded */ } return (typeof v === "object" && v) || (typeof module === "object" && module ? require(path) : null); };
  const subtle = () => G.crypto.subtle;
  const te = new TextEncoder(), td = new TextDecoder();
  // lib/bytes.js: a page global, loaded first by js/spaces/spaces.js E2E_LIBS; required in Node
  const { toB64, fromB64, cat, hex } = (typeof TrellisBytes === "object" && TrellisBytes) || require("../../lib/bytes.js");
  const b64u = u => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, "");
  const fromB64u = s => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); return fromB64(t + "===".slice((t.length + 3) % 4)); };
  const rand = n => { const b = new Uint8Array(n); G.crypto.getRandomValues(b); return b; };
  const sha = async b => new Uint8Array(await subtle().digest("SHA-256", b));
  /** A signer's answer as base64 text (a signer gives text or the raw signature bytes). */
  const sigText = s => (typeof s === "string" ? s : toB64(new Uint8Array(s)));
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const own = (o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const isFn = f => f instanceof Function;
  const ERR = (code, message, extra) => Object.assign({ code, message }, extra || {});
  const EDIT = { owner: 1, admin: 1, editor: 1 }, COMMENT = { owner: 1, admin: 1, editor: 1, commenter: 1 };
  /* A batch whose signer the signed member list does not hold (`unknown_signer`): dropped and its place passed, like a
     cutoff or demoted batch below, so one such batch in the relay never stops the space's sync (the invariant above).
     Its signer is in no member's position, so taking the place loses no member's own data. Integrity failures on a
     member's own node (node_not_owned, bad_signature, tampered) and ordering codes (replay/gap/fork/claim_chain) keep
     their own handling — they are refused, never silently passed, since their node has a rightful owner whose place
     must not be taken on the strength of a forged batch. Tests: test/e2e-spaces-hostile.smoke.js R13S-05. */
  const KID_RE = /^[a-z2-7]{26}$/, IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/, MID_RE = /^m[0-9a-f]{16}$/, CID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const LIVE_WINDOW = 30000, CMT_MAX_TEXT = 10000, RV = 2; // RV: the roster protocol (2: checkpoints, red team R16-07)
  const keyAad = (spaceId, epoch, kid) => JSON.stringify(["trellis-space-key", spaceId, epoch, kid]);
  const invAad = (spaceId, epoch) => te.encode(JSON.stringify(["trellis-invite-v1", spaceId, epoch]));
  /** An AES-GCM 256 key derived from raw key material with HKDF-SHA256 (zero salt) and the info string. */
  async function hkdfKey(raw, info) {
    const base = await subtle().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  /* ---------- envelope v4 snapshots (CONTRACT.md "End-to-end encrypted spaces") ----------
     {format:"trellis-sync-enc", v:4, kind:"snap", ch, epoch, iv, data, kid, sig}: a whole library sealed under the space key
     of an epoch and signed by its writer, the compaction base of the space's relay (server: PUT /v1/data, stored as it is).
     aad = JSON ["trellis-sync-enc", 4, "snap", ch, epoch, iv, kid] (also the AES-GCM associated data); sig = ECDSA P-256 /
     SHA-256 over aad || SHA-256(UTF-8 of data). Plaintext "TRELLIS-SNAP4\n" + {kid, ctr, at, vector, partial?, deviceId?} +
     "\n" + the snapshot JSON: the vector it covers is always sealed (red team R6-03). Who may write one (an active editor or
     above) and the per-writer counter (rollback) are checked by codec().decode below. */
  const PTS4 = "TRELLIS-SNAP4\n";
  const SNAP4_KEYS = ["format", "v", "kind", "ch", "epoch", "iv", "data", "kid", "sig"];
  const CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/;
  const aadS4 = e => te.encode(JSON.stringify([e.format, e.v, "snap", e.ch, e.epoch, e.iv, e.kid]));
  const sigInS4 = async e => cat(aadS4(e), await sha(te.encode(e.data)));
  const UNSAFE = k => k === "__proto__" || k === "constructor" || k === "prototype";
  /** Check the shape of a v4 encrypted snapshot envelope (only known keys, channel, epoch, IV, kid, signature formats)
   * and its size against max. Returns null when it is fine, else "bad_file" or "too_large". */
  function shapeSnap4(e, max) {
    if (!plain(e) || e.format !== "trellis-sync-enc" || e.v !== 4 || e.kind !== "snap" || !Object.keys(e).every(k => SNAP4_KEYS.includes(k))) return "bad_file";
    if (typeof e.ch !== "string" || !CH_RE.test(e.ch) || !Number.isSafeInteger(e.epoch) || e.epoch < 1) return "bad_file";
    if (typeof e.iv !== "string" || !IV_RE.test(e.iv) || typeof e.data !== "string" || typeof e.kid !== "string" || !KID_RE.test(e.kid) || typeof e.sig !== "string" || !SIG_RE.test(e.sig)) return "bad_file";
    if (e.data.length > max * 1.4) return "too_large";
    return null;
  }
  /** Seal and sign a snapshot. hdr {ch, epoch}; meta {ctr, vector, partial?, deviceId?}; signer {kid, sign(bytes)}. */
  async function encryptSnap4(text, key, hdr, meta, signer) {
    const iv = rand(12);
    const e = { format: "trellis-sync-enc", v: 4, kind: "snap", ch: hdr.ch, epoch: hdr.epoch, iv: toB64(iv), data: "", kid: signer.kid, sig: "" };
    const m = Object.assign({ kid: signer.kid, ctr: Number(meta.ctr) || 0, at: Date.now(), vector: meta.vector || {} }, meta.partial === true ? { partial: true } : {}, typeof meta.deviceId === "string" ? { deviceId: meta.deviceId } : {},
      plain(meta.ivs) ? { ivs: meta.ivs } : {}, Array.isArray(meta.rh) ? { rh: meta.rh, re: meta.re } : {});
    e.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aadS4(e) }, key, te.encode(PTS4 + JSON.stringify(m) + "\n" + text))));
    e.sig = sigText(await signer.sign(await sigInS4(e)));
    return e;
  }
  /** Check a v4 snapshot's shape and signature (signPub: the writer's key from the roster), then decrypt it → {text, meta};
      throws {code: "bad_file" | "too_large" | "bad_signature" | "tampered"}. TS: js/sync/sync.js (verifySig, maxSyncBytes). */
  async function decryptSnap4(TS, e, key, signPub) {
    const bad = shapeSnap4(e, TS.maxSyncBytes()); if (bad) throw ERR(bad, bad === "too_large" ? "The space's copy on the server is too large to open." : "Not a signed Trellis sync snapshot.");
    if (!(await TS.verifySig(signPub, await sigInS4(e), e.sig))) throw ERR("bad_signature", "The sync snapshot's signature doesn't match the member who wrote it (it was changed or forged): it was not used.", { kid: e.kid });
    let pt; try { pt = td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: aadS4(e) }, key, fromB64(e.data))); }
    catch (x) { throw ERR("tampered", "A signed sync snapshot did not decrypt under the space key: it was not used."); }
    const a = pt.indexOf("\n", PTS4.length); let meta = null;
    if (pt.startsWith(PTS4) && a > 0 && a - PTS4.length <= 1048576 && R4ok(pt.slice(PTS4.length, a))) { meta = SJ.or(pt.slice(PTS4.length, a), null, { maxDepth: 8 }); }
    if (!plain(meta) || meta.kid !== e.kid) throw ERR("tampered", "A sync snapshot's sealed writer differs from the one it was delivered under: it was not used.");
    return { text: pt.slice(a + 1), meta };
  }
  /** Nesting of a JSON text outside strings stays within 8 (red team R4-01: checked before parsing). */
  function R4ok(t) { let d = 0, s = false; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (s) { if (c === 92) i++; else if (c === 34) s = false; continue; } if (c === 34) s = true; else if (c === 123 || c === 91) { if (++d > 8) return false; } else if (c === 125 || c === 93) d--; } return true; }

  /* ---------- link invites: K_s wrapped with k_inv (the link fragment's key) ---------- */
  const ROLE_RE = /^(admin|editor|commenter|viewer)$/;
  const invAad2 = (spaceId, epoch, role) => te.encode(JSON.stringify(["trellis-invite-v2", spaceId, epoch, role]));
  /** → {keyWrap: "i2.<epoch>.<role>.<iv>.<ct>", kinv: base64url of k_inv, tag}. The invite's role is sealed with the key
      (AAD, red team R13-03): the joiner reads it from the wrap, never from the server. */
  async function inviteWrap(spaceId, epoch, raw, role) {
    if (!ROLE_RE.test(String(role))) throw ERR("bad_role", "Not a role an invite can give.");
    const kinv = rand(32); const k = await subtle().importKey("raw", kinv, { name: "AES-GCM" }, false, ["encrypt"]);
    const iv = rand(12); const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: invAad2(spaceId, epoch, role) }, k, raw));
    const keyWrap = ["i2", String(epoch), role, b64u(iv), b64u(ct)].join(".");
    return { keyWrap, kinv: b64u(kinv), tag: await inviteTag(keyWrap) };
  }
  /** An invite's tag: base64url of the first 16 bytes of SHA-256(keyWrap). The admin's device keeps a record per tag; a
      join proof names it (R13-02). */
  async function inviteTag(keyWrap) { return b64u((await sha(te.encode(String(keyWrap)))).subarray(0, 16)); }
  /** keyWrap + kinv → {epoch, raw, role}; {code: "bad_wrap"} when it does not open (the server changed it, or a wrong
      link). An "i1" wrap (spaces made at 089888a) opens without a role: its proof can no longer let anyone in by itself. */
  async function openInviteWrap(spaceId, keyWrap, kinv) {
    const p = typeof keyWrap === "string" ? keyWrap.split(".") : [];
    const v2 = p[0] === "i2", epoch = Number(p[1]), role = v2 ? p[2] : null;
    if ((v2 ? p.length !== 5 || !ROLE_RE.test(String(role)) : p.length !== 4 || p[0] !== "i1") || !Number.isSafeInteger(epoch) || epoch < 1) throw ERR("bad_wrap", "The invite's key is not readable.");
    try {
      const k = await subtle().importKey("raw", fromB64u(kinv), { name: "AES-GCM" }, false, ["decrypt"]);
      const raw = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: fromB64u(p[v2 ? 3 : 2]), additionalData: v2 ? invAad2(spaceId, epoch, role) : invAad(spaceId, epoch) }, k, fromB64u(p[v2 ? 4 : 3])));
      if (raw.length !== 32) throw new Error("len");
      return { epoch, raw, role };
    } catch (e) { throw ERR("bad_wrap", "The invite's key did not open: the link is wrong, or the server changed it."); }
  }

  /** k_inv → the key join proofs are made with (base64url of HKDF(k_inv, "trellis-join-v3")). The inviting device keeps this
      and not k_inv: it checks proofs, and cannot open the invite's key wrap (a copy of the device's storage plus the wrap
      the server holds no longer gives the space key). */
  async function proofKey(kinv) {
    const base = await subtle().importKey("raw", typeof kinv === "string" ? fromB64u(kinv) : kinv, "HKDF", false, ["deriveBits"]);
    return b64u(new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode("trellis-join-v3") }, base, 256)));
  }
  /** A link joiner's proof that it opened one invite link (the server cannot make one, nor can any member: red team
      R14-08): "p3.<epoch>.<tag>.<mac>", mac = HMAC-SHA256(pk, JSON [spaceId, epoch, kid, tag, role]), pk = proofKey(k_inv)
      = HKDF(k_inv, "trellis-join-v3"). k_inv is the link fragment's key: only the link's holder knows it, and the admin's
      device that made the link keeps pk (its invite record); K_s, which every member holds, no longer makes a proof (the "p2" format, keyed
      on K_s, is refused). Bound to the invite and its role (R13-02); an admin's device takes it only for the current
      epoch and an invite it has a record of. */
  async function joinProof(spaceId, epoch, pk, kid, tag, role) {
    const k = await subtle().importKey("raw", fromB64u(pk), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return "p3." + epoch + "." + tag + "." + b64u(new Uint8Array(await subtle().sign("HMAC", k, te.encode(JSON.stringify([spaceId, epoch, kid, tag, role])))));
  }
  const PROOF_RE = /^p3\.(\d{1,9})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;

  /** The sealed snapshot exchange of an e2e space (js/sync/sync-delta.js env.encSnapshot): js/sync/sync.js runEncSnapshot with this
      space's codec. A read-only member (viewer, commenter) never writes: its push is replaced by probe() → the relay's epoch
      (POST /v1/delta {enc: true} without a batch), so it carries on with batches from the vector the snapshot sealed. */
  async function runSnapshot(TS, o) {
    const ro = !!o.readOnly; const x = o.opts || {};
    const client = ro ? { pull: o.client.pull, push: async () => ({ delta: null }) } : o.client;
    let r;
    try { r = await TS.runEncSnapshot({ client, local: o.local, vector: x.vector, claim: x.claim, force: !!x.force && !ro, node: x.node, key: x.key, codec: o.codec }); }
    catch (e) {
      // the server's copy was sealed by someone who may no longer write it (removed, demoted): an admin's device (o.reseal)
      // seals this device's own copy in its place, sight unseen (members' batches carry what they wrote since)
      if (!(e && (e.code === "snap_signer" || e.code === "old_epoch") && o.reseal && !ro)) throw e;
      const pull = async () => { const g = await o.client.pull(); return { snapshot: null, etag: g && g.etag }; };
      r = await TS.runEncSnapshot({ client: { pull, push: o.client.push }, local: o.local, vector: x.vector, claim: x.claim, force: true, node: x.node, key: x.key, codec: o.codec });
    }
    if (ro && !(r.delta && r.delta.epoch) && isFn(o.probe)) { const ep = await o.probe(); if (ep) r.delta = { epoch: ep }; }
    return r;
  }

  /** Make the end-to-end handle of one space (env: spaceId, memberId, node, identity, api, meta, role …; see the
   * header): the signed roster, epoch keys and their rotation, invites, the snapshot / batch codec, sealed comments,
   * live messages and boxes, and garbage-collection state. Returns that API. */
  function create(env) {
    const TS = env.Sync || lib(() => TrellisSync, "../sync/sync.js");
    const R = env.Roster || lib(() => TrellisRoster, "../../lib/roster.js");
    const ID = env.identity;
    const spaceId = env.spaceId, ch = "space:" + spaceId;
    const now = () => (env.now ? env.now() : Date.now());
    const M = (k, d) => { const v = env.meta.get(k, d); return v === undefined ? d : v; };
    const MS = (k, v) => env.meta.set(k, v);
    const ring = TS.Keyring({ ch: M("ring", undefined) || undefined, onState: st => MS("ring", st.ch || {}) });
    const chan = ring.channel(ch);
    const raws = new Map(); // epoch → raw K_s (memory only)
    const derived = new Map(); // "live|e" / "cmt|e" → CryptoKey
    let roster = null, rosterAt = 0, me = null; // me: {kid, signPub, dhPub}
    const T = { liveCtr: 0, liveSeen: new Map(), liveSeenU: new Map(), start: now(), savedAt: 0 };
    /* Live replay counters (red team R13, info): per member key, per tab (at most 16 tabs a key: a member opening many tabs
       evicts only its own), kept in this space's device meta (written at most once a second), so a reload does not
       reopen the 30 s window; a message sealed before this handle started is refused too (it could only be a replay).
       Red team R14-09: signed messages (op, sync) and unsigned ones (presence, cursor: any key holder can seal one under
       another member's kid) have separate counters, "liveSeenS" and "liveSeenU", so a spoofed unsigned message with a huge
       counter never makes a member's signed edits look like replays; only a message whose signature verified advances
       the signed counter. The R13 "liveSeen" (one counter for both, maybe poisoned) is not read. */
    const loadSeen = (k, into) => { const ls = M(k, {}); if (plain(ls)) for (const kid of Object.keys(ls)) if (KID_RE.test(kid) && plain(ls[kid])) into.set(kid, new Map(Object.entries(ls[kid]).filter(([t, c]) => /^[a-z0-9]{1,16}$|^t$/.test(t) && Number.isSafeInteger(c)))); };
    loadSeen("liveSeenS", T.liveSeen); loadSeen("liveSeenU", T.liveSeenU);
    const seenOf = (kid, tab, w) => { const m = (w ? T.liveSeen : T.liveSeenU).get(kid); return (m && m.get(tab)) || 0; };
    function noteSeen(kid, tab, ctr, w) {
      const all = w ? T.liveSeen : T.liveSeenU;
      let m = all.get(kid); if (!m) { m = new Map(); all.set(kid, m); }
      m.delete(tab); m.set(tab, ctr); while (m.size > 16) m.delete(m.keys().next().value);
      if (now() - T.savedAt > 1000) { T.savedAt = now(); for (const [mk, src] of [["liveSeenS", T.liveSeen], ["liveSeenU", T.liveSeenU]]) { const o = {}; for (const [k, v] of src) o[k] = Object.fromEntries(v); MS(mk, o); } }
    }
    /* Red team R13-10: stale-epoch warnings, kept in this space's device meta "flags" {stale: [{kid, node, seq, epoch, at}],
       newer: epoch}: stale = batches a member sealed under an epoch replaced by a rotation its roster had not seen (shown
       as a warning; refused once the rotation is older than the grace period here); newer = an epoch others' signed
       batches use that this device's roster lacks (it stops sealing: it may be shown an old roster).
       Red team R14-04: who claimed it is kept, newerBy {kid: {epoch, at}} (the claim capped at this roster's epoch + 1), and
       newer is derived from it: set only by an owner's or admin's claim, or by two members' claims; a claim goes when its
       signer is no longer an active member, when this roster reaches its epoch, or (a member's, not an admin's) when an
       owner's or admin's later batch shows a roster with no newer epoch than this device's. One editor alone never stops
       anyone writing (its claim is shown, sealing goes on). A flag without newerBy (set before R14) is dropped.
       Red team R17-03: newer is set only by an owner's or admin's claim (they rotate; a lying admin is demoted by the owner),
       never by members' claims however many (two editors no longer stop every device, the owner's included), and a claim
       counts only within REACH of this roster's epoch. */
    const GRACE = env.graceMs || 48 * 3600000;
    /* Red team R17-03: the epochs past this roster's that a member's batch may name and still count as a rotation this
       device has not read yet (REACH); one further is no claim at all (R17-02: that member's bad batch, held GRACE, then
       skipped). */
    const REACH = 2;
    const CP_AT = env.checkpointAt || 1000; // R15-03: roster size at which the owner's device checkpoints
    const flags = () => { const f = M("flags", null); return plain(f) ? f : { stale: [], newer: 0 }; };
    const setFlags = patch => MS("flags", Object.assign({ stale: [], newer: 0 }, flags(), patch));
    const ADMIN = { owner: 1, admin: 1 };
    /** The claims still standing against roster s, and the newer epoch they make (0: none that stops sealing). */
    function newerOf(s, claims) {
      const out = {}; let admin = 0;
      for (const kid of Object.keys(plain(claims) ? claims : {})) {
        const c = claims[kid]; const mem = KID_RE.test(kid) ? s.member(kid) : null;
        if (!plain(c) || !Number.isSafeInteger(c.epoch) || c.epoch <= s.epoch || c.epoch > s.epoch + REACH || !mem || mem.status !== "active" || !own(EDIT, mem.role)) continue; // (R15 info: only a member who may write counts, never a viewer or commenter)
        out[kid] = { epoch: Math.min(c.epoch, s.epoch + 1), at: Number(c.at) || 0 };
        if (own(ADMIN, mem.role)) admin = s.epoch + 1;
      }
      return { claims: out, newer: admin };
    }
    /** A member's signed batch or snapshot under an epoch this roster lacks: its claim (R13-10, R14-04). */
    function claimNewer(s, kid, epoch) {
      if (epoch > s.epoch + REACH) return; // (R17-03: no rotation this device can expect: not a claim)
      const cl = Object.assign({}, plain(flags().newerBy) ? flags().newerBy : {});
      if (!(own(cl, kid) && plain(cl[kid]) && cl[kid].epoch >= epoch)) cl[kid] = { epoch: Number(epoch), at: now() };
      const n = newerOf(s, cl); setFlags({ newerBy: n.claims, newer: n.newer });
    }
    /** An owner's or admin's batch whose sealed roster is no newer than this device's (every head known, its epoch not
        past this one): members' claims of a newer epoch made before it are dropped (R14-04). */
    function adminSaw(s, meta) {
      const f = flags(); if (!plain(f.newerBy) || !Object.keys(f.newerBy).length) return;
      if (!Number.isSafeInteger(meta.re) || meta.re > s.epoch || !Array.isArray(meta.rh) || !meta.rh.length || !env.rosterOps || !meta.rh.every(h => typeof h === "string" && env.rosterOps.has(h))) return;
      const cl = {}; for (const kid of Object.keys(f.newerBy)) { const mem = s.member(kid); if (mem && own(ADMIN, mem.role)) cl[kid] = f.newerBy[kid]; }
      const n = newerOf(s, cl); setFlags({ newerBy: n.claims, newer: n.newer });
    }
    /** The lowest epoch a batch may be sealed under: the newest epoch this device has known for longer than GRACE. */
    const minEpoch = () => { const es = M("epochSeen", {}) || {}; let m = 0; for (const e of Object.keys(es)) if (now() - Number(es[e]) > GRACE && Number(e) > m) m = Number(e); return m; };

    const ident = async () => me || (me = await ID.get());
    const signer = async () => (isFn(ID.signer) ? ID.signer() : { kid: (await ident()).kid, sign: b => ID.sign(b) });
    const st = () => { if (!roster) throw ERR("no_roster", "The space's member list has not been read yet."); return roster; };
    const epochNow = () => (roster ? roster.epoch : 1);
    async function setKey(epoch, raw) { raws.set(epoch, raw); await chan.setKey(epoch, raw); }
    async function derive(kind, epoch) {
      const k = kind + "|" + epoch; if (derived.has(k)) return derived.get(k);
      const raw = raws.get(epoch); if (!raw) throw ERR("needs_key", "This device doesn't hold the space key for that epoch.", { epoch });
      const key = await hkdfKey(raw, kind === "live" ? "trellis-live-v1" : kind === "chat" ? "trellis-chat-v1" : kind === "note" ? "trellis-note-v1" : kind === "file" ? "trellis-chat-file-v1" : "trellis-comment-v1"); derived.set(k, key); return key;
    }
    const maxEpoch = () => Math.max(0, ...raws.keys());

    /* ---------- roster and keys ---------- */
    // (scripts/mutate.js preset spaces-e2e: the refusal tests pin every check between these markers)
    // mutate:begin spaces-e2e
    /** Red team R16-01: what this device has seen of the roster (meta "rosterSeen": the root, its n, the owner, the ops
        applied as 16-hex prefixes) refuses a served roster that goes back to an earlier root or leaves out an op it applied, and a
        checkpoint whose past this device does not hold unless it is signed by the owner this device knew, or its owner chain
        has that owner hand over (and names the root this device knew as prev when it is the next one). */
    function seenCheck(s, ro) {
      const P = M("rosterSeen", null), pre = id => String(id).slice(0, 16);
      let owner = null; for (const [k, m] of s.members) if (m.status === "active" && m.role === "owner") owner = k;
      if (plain(P) && typeof P.root === "string") {
        const back = () => ERR("roster_rollback", "The server sent a member list that takes back changes this device has already seen: it was not used.");
        if (!(s.rootN >= P.n)) throw back();
        if (s.root === P.root || s.rootChecked) { const has = new Set(ro.ops().map(o => pre(o.id))); /* (an op since revoked is still held; a left-out one is not) */ if ((Array.isArray(P.ap) ? P.ap : []).some(id => !has.has(id))) throw back(); }
        else {
          const cp = ro.ops().find(o => o.id === s.root);
          if (!cp || !(cp.by === P.owner || cp.op.owners.some(t => plain(t) && t.by === P.owner)) || (s.rootN === P.n + 1 && cp.op.prev !== P.root)) throw ERR("roster_checkpoint", "The server sent a member list restated by someone who is not the space's owner on this device: it was not used.");
        }
      }
      const next = { root: s.root, n: s.rootN, owner, ap: [...s.applied].map(pre).sort() };
      if (JSON.stringify(P) !== JSON.stringify(next)) MS("rosterSeen", next);
    }
    /** Read the roster (verified from the pinned genesis) and this device's signed key wraps. → the roster state. */
    async function refresh(force) {
      if (!force && roster && now() - rosterAt < 2000) return roster;
      const r = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster");
      const gid = M("genesis", null) || env.genesis || null;
      if (!gid) throw ERR("no_genesis", "This device does not know which roster the space started with.");
      const ro = R.create(ch, { genesis: gid });
      await ro.add(Array.isArray(r && r.ops) ? r.ops.slice(0, R.LIMITS.MAX_OPS + R.LIMITS.RESERVE) : []); // (the owner's reserve, R15-03)
      const s = await ro.build();
      if (s.genesis !== gid || s.ignored.has(gid)) throw ERR("roster_genesis", "The server sent a member list that does not start where this space started: it was not used.");
      if (s.diverged) throw ERR("roster_diverged", "The server sent a member list whose changes contradict each other and do not settle: it was not used. Ask the space's owner to check the members.");
      seenCheck(s, ro);
      roster = s; rosterAt = now(); env.rosterOps = ro;
      // red team R16-07: an operation of a type this version does not know (a newer app made it): "update the app"
      { const nu = (Array.isArray(r && r.ops) ? r.ops : []).some(o => plain(o) && plain(o.op) && typeof o.op.type === "string" && !R.TYPES.includes(o.op.type)); if (!!flags().update !== nu) setFlags({ update: nu || undefined }); }
      // R13-10: when this device first saw each epoch (the grace period of a rotation runs from there), and a newer epoch
      // seen in others' batches is cleared once the roster has it
      const es = Object.assign({}, M("epochSeen", {}) || {}); let esCh = false;
      for (let e = 2; e <= s.epoch; e++) if (!own(es, e)) { es[e] = now(); esCh = true; }
      if (esCh) MS("epochSeen", es);
      { const fl = flags(); const n = newerOf(s, fl.newerBy); if ((fl.newer || 0) !== n.newer || JSON.stringify(fl.newerBy || {}) !== JSON.stringify(n.claims)) setFlags({ newerBy: n.claims, newer: n.newer }); }
      { const ho = M("holds", null); if (plain(ho) && Object.keys(ho).some(k => !(Number(k.split("|")[1]) > s.epoch))) { const h2 = {}; for (const k of Object.keys(ho)) if (Number(k.split("|")[1]) > s.epoch) h2[k] = ho[k]; MS("holds", h2); } } // (R17-02: the roster reached them)
      const mine = await ident();
      // wraps: only those the signed roster holds for this kid (a server-made wrap is never opened)
      let k = null; try { k = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/keys/mine"); } catch (e) { if (e && e.status !== 404) throw e; }
      const wraps = plain(k && k.wraps) ? k.wraps : {};
      for (const e of Object.keys(wraps)) {
        const ep = Number(e); if (!Number.isSafeInteger(ep) || ep < 1 || raws.has(ep)) continue;
        if (s.wrapFor(mine.kid, ep) !== wraps[e]) continue; // not signed by an admin for this kid: ignored
        try { await setKey(ep, await ID.unwrap(wraps[e], keyAad(spaceId, ep, mine.kid))); } catch (er) { /* a wrap that does not open: no key for that epoch */ }
      }
      // wraps the roster holds that keys/mine left out (a withholding server: the roster is the source)
      for (const [ep, m] of s.wraps) if (!raws.has(ep) && m.has(mine.kid)) { try { await setKey(ep, await ID.unwrap(m.get(mine.kid), keyAad(spaceId, ep, mine.kid))); } catch (er) { /* no key */ } }
      // a link invite's key, kept as a wrap to this device's own key
      const sw = M("selfWraps", {}) || {};
      for (const e of Object.keys(sw)) { const ep = Number(e); if (!raws.has(ep)) { try { await setKey(ep, await ID.unwrap(sw[e], keyAad(spaceId, ep, mine.kid))); } catch (er) { /* gone */ } } }
      return s;
    }
    /** The current roster's heads (parents of the next op). */
    const heads = () => (env.rosterOps ? env.rosterOps.heads() : []);
    let hlcN = 0;
    const hlc = () => { const t = now(); return Math.floor(t).toString(36).padStart(9, "0").slice(-9) + (++hlcN % 1679616).toString(36).padStart(4, "0") + String(env.node || "e2e").slice(0, 16); };
    async function post(ops) { const r = await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops }); await refresh(true); return r; }
    // an op is stamped later than every parent (red team R13-01: the roster ignores one that is not)
    const atOn = parents => (env.rosterOps && env.rosterOps.atFor ? env.rosterOps.atFor(parents, hlc()) : hlc());
    async function signOp(body, parents) { const ps = parents || heads(); return R.signOp({ ch, parents: ps, at: atOn(ps), op: body }, await signer()); }
    async function wrapTo(dhPub, kid, epoch, raw) { return (ID.wrapFor || lib(() => TrellisIdentity, "./identity.js").wrapFor)(dhPub, raw, keyAad(spaceId, epoch, kid)); }

    /** The creator starts the roster: epoch 1's key, wrapped to itself in the signed genesis. */
    async function genesis(name) {
      const mine = await ident(); const raw = rand(32);
      const op = await R.signOp({ ch, parents: [], at: hlc(), op: { type: "genesis", admin: mine.kid, signPub: mine.signPub, dhPub: mine.dhPub, name: String(name || "").slice(0, 128), kind: "space", nodes: env.node ? [env.node] : undefined, wrap: await wrapTo(mine.dhPub, mine.kid, 1, raw) } }, await signer());
      MS("genesis", op.id);
      await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops: [op] });
      await setKey(1, raw); await refresh(true);
      return op.id;
    }
    /** Let a member in (approve mode) or confirm one who joined by link: signed add, the current key wrapped to it. */
    async function add(m, role) {
      await refresh(true);
      if (!m || !KID_RE.test(String(m.kid)) || typeof m.signPub !== "string" || typeof m.dhPub !== "string") throw ERR("bad_member", "That member has no device key.");
      if (await R.fingerprint(m.signPub, m.dhPub) !== m.kid) throw ERR("bad_member", "That member's keys do not match its fingerprint.");
      const ep = epochNow(); const raw = raws.get(ep); if (!raw) throw ERR("needs_key", "This device doesn't hold the current space key.");
      const op = await signOp({ type: "add", kid: m.kid, signPub: m.signPub, dhPub: m.dhPub, role, nodes: Array.isArray(m.nodes) ? m.nodes.slice(0, 8) : undefined, name: String(m.name || "").slice(0, 128) || undefined, wrap: await wrapTo(m.dhPub, m.kid, ep, raw) });
      return post([op]);
    }
    async function setRole(kid, role) { await refresh(true); return post([await signOp({ type: "role", kid, role })]); }
    async function transfer(kid) { await refresh(true); return post([await signOp({ type: "transfer", to: kid })]); }
    /** A new epoch: a fresh key wrapped to every active member (the removed are left out). */
    async function rotateOp(exclude) {
      const s = st(); const raw = rand(32); const ep = s.epoch + 1; const wraps = {};
      for (const [kid, m] of s.members) if (m.status === "active" && kid !== exclude && m.dhPub) wraps[kid] = await wrapTo(m.dhPub, kid, ep, raw);
      return { raw, ep, body: { type: "rotate", epoch: ep, wraps } };
    }
    /** Remove a member: signed remove with its nodes' cutoff (the last batch of each this device applied), then rotate so
        it cannot open anything written afterwards. Leaving (kid = own): remove only (an admin rotates, maintain()). */
    async function remove(kid) {
      await refresh(true); const s = st(); const mine = await ident(); const t = s.members.get(kid);
      if (!t) throw ERR("bad_member", "That key is not in the member list.");
      // R13-06: each node's cutoff is a chain point: the seq, IV and signature hash of the last batch this device applied
      const cs = chan.state(); const seen = cs.bseen || {}; const cutoff = {};
      for (const n of t.nodes || []) { const q = Number(own(seen, n) ? seen[n] : 0) || 0; const iv = own(cs.bseenIv, n) ? cs.bseenIv[n] : "", sg = own(cs.bseenSig, n) ? cs.bseenSig[n] : ""; cutoff[n] = q > 0 && IV_RE.test(String(iv)) && sg ? { seq: q, iv, h: await TS.sigHash(sg) } : q; }
      const rm = await signOp({ type: "remove", kid, cutoff });
      if (kid === mine.kid) return env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops: [rm] });
      const r = await rotateOp(kid);
      const rot = await R.signOp({ ch, parents: [rm.id], at: R.atAfter(hlc(), [rm.at]), op: r.body }, await signer());
      const out = await post([rm, rot]); await setKey(r.ep, r.raw); await dropInvites(); return out;
    }
    async function rotate() { await refresh(true); const r = await rotateOp(null); const out = await post([await signOp(r.body)]); await setKey(r.ep, r.raw); await dropInvites(); return out; }
    /** Red team R15-03: the owner's checkpoint, a signed snapshot of the roster on every head (lib/roster.js checkpointBody):
        the server keeps only it and what follows, so a busy space never reaches the roster's limit. */
    async function checkpoint() {
      const s = await refresh(true); const mine = await ident();
      if (s.role(mine.kid) !== "owner") throw ERR("not_owner", "Only the space's owner compacts its member list.");
      const b = await env.rosterOps.checkpointBody();
      return post([await R.signOp({ ch, parents: b.parents, at: atOn(b.parents), op: b.op }, await signer())]);
    }
    /* Link invites this device made (red team R13-02/03): device meta "invites" {tag: {epoch, role, exp, max, used, id?, pk}} (pk: the proof key made from the link key, R14-08; never the link key itself).
       Only these let a member in without a person: for the current epoch, the invite's own role, within its expiry and uses.
       A rotation drops them (the server's copies are revoked too): a link made before it no longer lets anyone in. */
    const invites = () => { const o = M("invites", {}); return plain(o) ? o : {}; };
    async function dropInvites() {
      const list = Object.values(invites()); MS("invites", {});
      for (const r of list) if (r && typeof r.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(r.id)) { try { await env.api("DELETE", "/v1/spaces/" + encodeURIComponent(spaceId) + "/invites/" + encodeURIComponent(r.id)); } catch (e) { /* gone already */ } }
    }
    /** Link-invite records made before the proof key was kept alone: k_inv is replaced by it (so every record has pk). */
    async function upgradeInvites() {
      const old = invites(); if (!Object.values(old).some(r => plain(r) && typeof r.kinv === "string")) return;
      const nu = {}; for (const [t, r] of Object.entries(old)) { nu[t] = r; if (plain(r) && typeof r.kinv === "string") { nu[t] = Object.assign({}, r, { pk: await proofKey(r.kinv) }); delete nu[t].kinv; } }
      MS("invites", nu);
    }
    /** May this device's key with `role` let in or take out a member with role r? */
    const manages = (role, r) => (role === "owner" ? r !== "owner" : r === "editor" || r === "commenter" || r === "viewer");
    /** The record of the link invite that member m proves it opened, and its tag; null without such a proof. Only a member
        that opened this device's invite's key of the current epoch can make one (a server cannot, nor can anyone holding
        only an older epoch's key); the invite must be within its expiry and uses, for a role this device may give. */
    async function provenInvite(m, s, role) {
      const pm = PROOF_RE.exec(String(m.proof || "")); if (!pm) return null;
      const ep = Number(pm[1]), tag = pm[2], all = invites(), rec = own(all, tag) && plain(all[tag]) ? all[tag] : null;
      if (ep !== s.epoch || !raws.has(ep) || !rec || rec.epoch !== ep || typeof rec.pk !== "string" || !manages(role, rec.role)) return null;
      if (now() > Number(rec.exp) || (Number(rec.used) || 0) >= (Number(rec.max) || 1)) return null;
      return (await joinProof(spaceId, ep, rec.pk, m.kid, tag, rec.role)) === m.proof ? { rec, tag } : null;
    }
    /** maintain, step 1: the signed add of each member that joined by one of this device's link invites. The add comes first,
        then the use is counted and the member listed: a failed add uses nothing up. */
    async function admitInvited(members, s, role, done) {
      for (const m of members) {
        if (!m || !KID_RE.test(String(m.kid)) || s.members.has(m.kid)) continue;
        const p = await provenInvite(m, s, role); if (!p) { done.push({ skip: m.kid, code: "no_proof" }); continue; }
        try {
          await add(m, p.rec.role); done.push({ add: m.kid, role: p.rec.role });
          const cur = invites(); if (own(cur, p.tag)) MS("invites", Object.assign({}, cur, { [p.tag]: Object.assign({}, cur[p.tag], { used: (Number(cur[p.tag].used) || 0) + 1 }) }));
          // shown on the members screen (R13-02): who this device let in by link, with the key's fingerprint
          const auto = (M("autoAdded", []) || []).slice(-19); auto.push({ kid: m.kid, name: String(m.name || "").slice(0, 80), role: p.rec.role, at: now() }); MS("autoAdded", auto);
        } catch (e) { done.push({ fail: m.kid, code: e && e.code }); }
      }
    }
    /** maintain, step 2: members a hosted organisation took out (the server revoked their tokens; view.rekey,
        server/src/space-e2e.js): the signed removal and a new key, now (the server holds no key, so only a device can); one
        this device's role can't remove (an admin) waits for the owner's device. */
    async function removeRekeyed(kids, s, role, done) {
      for (const kid of kids.slice(0, 50)) {
        if (!KID_RE.test(String(kid)) || !s.isActive(kid) || !manages(role, s.role(kid))) continue;
        try { await remove(kid); done.push({ remove: kid }, { rotate: roster.epoch }); } catch (e) { done.push({ fail: kid, code: e && e.code }); }
      }
    }
    /** Is a new key due in roster s: a removal after the last rotation (the order), or an active member without a wrap of
        the current epoch (let in concurrently with the rotation, R13-01)? */
    function rotationDue(s) {
      let lastRm = -1, lastRot = -1;
      const opOf = new Map((env.rosterOps ? env.rosterOps.ops() : []).map(o => [o.id, o])); // read once: ops() sorts the whole roster
      s.order.forEach((id, i) => { if (!s.applied.has(id)) return; const op = opOf.get(id); if (!op) return; if (op.op.type === "remove") lastRm = i; if (op.op.type === "rotate") lastRot = i; });
      const unwrapped = [...s.members.values()].some(m => m.status === "active" && m.dhPub && !s.wrapFor(m.kid, s.epoch));
      return lastRm > lastRot || unwrapped;
    }
    /** R15-03: should the owner compact the roster: it holds half of what it may, or a signer neared its limit? */
    const checkpointDue = () => !!env.rosterOps && (env.rosterOps.size >= CP_AT || [...roster.members.keys()].some(k => env.rosterOps.countOf(k) >= R.LIMITS.MAX_PER_MEMBER - 8 && roster.role(k) !== "owner" && roster.role(k) !== "admin"));
    /** Admin upkeep after reading the space (view: GET /v1/spaces/:id): a member who joined by one of this device's link
        invites and is not in the roster yet gets its signed add (the link was the admin's decision) with the invite's role;
        a removal not followed by a rotation (someone left) gets one. Never lets in an approve-mode member, nor one with a
        proof for an old epoch or an invite this device did not make: a person does that. → what it did.
        The steps keep this order: who is let in and out first, then one rotation for all of it, then the compaction of the
        roster that results; `roster` is read again after each, since every signed op refreshes it. */
    async function maintain(view) {
      const s = await refresh(); const mine = await ident(); const role = s.role(mine.kid); const done = [];
      if (role !== "owner" && role !== "admin") return done;
      await upgradeInvites();
      await admitInvited(view && Array.isArray(view.members) ? view.members : [], s, role, done);
      await removeRekeyed(view && view.rekey && Array.isArray(view.rekey.kids) ? view.rekey.kids : [], s, role, done);
      if (rotationDue(roster)) { try { await rotate(); done.push({ rotate: roster.epoch }); } catch (e) { done.push({ fail: "rotate", code: e && e.code }); } }
      if (role === "owner" && checkpointDue()) {
        try { await checkpoint(); done.push({ checkpoint: roster.rootN }); } catch (e) { done.push({ fail: "checkpoint", code: e && (e.code || (e.body && e.body.code)) }); }
      }
      return done;
    }
    /** A link invite's key wrap for the current epoch, with its role sealed in; this device keeps its record (o: {role,
        expiresIn (s), maxUses}). → {keyWrap, kinv, tag}; linkMade(tag, inviteId) once the server has made the invite. */
    async function linkWrap(o = {}) {
      await refresh(); const ep = epochNow(); const raw = raws.get(ep); if (!raw) throw ERR("needs_key", "This device doesn't hold the current space key.");
      const role = ROLE_RE.test(String(o.role)) ? o.role : "editor";
      const w = await inviteWrap(spaceId, ep, raw, role);
      const ttl = Math.min(Math.max(60, Number(o.expiresIn) || 172800), 30 * 86400);
      const all = Object.assign({}, invites()); all[w.tag] = { epoch: ep, role, exp: now() + ttl * 1000 + 60000, max: Math.min(100, Math.max(1, Number(o.maxUses) || 1)), used: 0, pk: await proofKey(w.kinv) }; // the proof key, not k_inv, kept to check join proofs (R14-08)
      const keys = Object.keys(all); if (keys.length > 50) keys.sort((a, b) => all[a].exp - all[b].exp).slice(0, keys.length - 50).forEach(k => { delete all[k]; });
      MS("invites", all); return w;
    }
    function linkMade(tag, inviteId) { const all = invites(); if (own(all, tag) && typeof inviteId === "string") MS("invites", Object.assign({}, all, { [tag]: Object.assign({}, all[tag], { id: inviteId.slice(0, 64) }) })); }
    /** Joined by a link: keep the invite's key as a wrap to this device's own key; → {epoch, role, proof}. The role is the
        one sealed in the wrap; a server that states another one (role from preview) changed the invite. */
    async function takeInvite(keyWrap, kinv, said, want) {
      const o = await openInviteWrap(spaceId, keyWrap, kinv); const mine = await ident(), tag = await inviteTag(keyWrap);
      if (o.role && said && said !== o.role) throw ERR("bad_wrap", "The server states another role than the invite's: it was not used.");
      if (want && (want.epoch !== o.epoch || want.tag !== tag)) throw ERR("bad_wrap", "The server gave another key than the one it named before the join: it was not used.");
      const sw = Object.assign({}, M("selfWraps", {}) || {}); sw[o.epoch] = await wrapTo(mine.dhPub, mine.kid, o.epoch, o.raw); MS("selfWraps", sw);
      await setKey(o.epoch, o.raw);
      return { epoch: o.epoch, role: o.role, proof: o.role ? await joinProof(spaceId, o.epoch, await proofKey(kinv), mine.kid, tag, o.role) : null };
    }

    /* ---------- the sync codec (js/sync/sync-delta.js encSync, js/sync/sync.js runEncSnapshot) ---------- */
    const roleOk = (mem, table) => !!mem && own(table, mem.role);
    /** R13-06: a removed member's batch before its cutoff is taken only if the batches after it (in the same answer) chain,
        by signature hashes, to exactly the batch the removal pins. */
    /* → true (b chains to the pinned batch), false (it does not), or "missing" (a batch between them is not in `later`: the
       chain spans more than this answer, R14-07). Red team R14-06: the chain is walked once, down from the pinned batch,
       and every batch found to chain to it is remembered (node, pin, seq, signature), so the removed member's batches of
       one answer cost one check each, not one walk each. */
    const chainMemo = new Set();
    async function toCutoff(b, later, s) {
      const mem = plain(b) ? s.member(b.kid) : null; if (!mem || mem.status !== "removed" || !isFn(s.cutoffPoint)) return false;
      const pt = s.cutoffPoint(b.node); if (!pt || !pt.h || !(b.seq < pt.seq)) return false;
      const mk = e => b.node + "|" + pt.h + "|" + e.seq + "|" + e.sig;
      if (typeof b.sig === "string" && chainMemo.has(mk(b))) return true;
      const by = new Map(); for (const e of later) if (plain(e) && e.node === b.node && e.kid === b.kid && Number.isSafeInteger(e.seq) && typeof e.sig === "string" && !by.has(e.seq)) by.set(e.seq, e);
      const end = by.get(pt.seq); if (!end) return "missing";
      if (end.iv !== pt.iv || (await TS.sigHash(end.sig)) !== pt.h) return false;
      if (chainMemo.size > 20000) chainMemo.clear();
      chainMemo.add(mk(end));
      for (let k = pt.seq; k > b.seq; k--) {
        const cur = by.get(k), prev = k - 1 === b.seq ? b : by.get(k - 1); if (!cur || !prev) return "missing";
        if (chainMemo.has(mk(prev))) continue;
        let m; try { m = await chan.peek(cur, { roster: s }); } catch (e) { return false; }
        if (typeof m.ph !== "string" || m.ph !== (await TS.sigHash(prev.sig))) return false;
        chainMemo.add(mk(prev));
      }
      return true;
    }
    /* ---------- step P5: the tombstone watermark through the relay (lib/gc-mark.js; docs/P2P-MULTIUSER-PLAN.md 1.6, 2.4) ----------
       Every member device signs a HAVE statement (lib/peer-proto.js signHave, ch = this space's channel) with its vector,
       its low per node and the watermark it collects below, and sends it with each relay request (js/sync/sync-delta.js
       encSync); the relay keeps the latest per device and returns them all (server/src/delta.js). A statement is taken
       only from an active roster member, verified with that member's own key, for this channel, with a counter above the
       last one taken. The watermark (the minimum of the signed lows of the members not stale) is what this device's merges
       collect below (codec.gcOpts, js/sync/sync-delta.js applyBatch; e2eSweep below for the records nothing touched), so the
       sealed snapshots the devices compact the relay with no longer carry those tombstones: the relay collects without
       reading anything or trusting itself. State: this space's device meta "gc" {low, hist, hwAt, ctr, peers: {kid: {have,
       seen, hist}}}. */
    const GM = lib(() => TrellisGcMark, "../../lib/gc-mark.js"), PP = lib(() => TrellisPeerProto, "../../lib/peer-proto.js"), SMx = lib(() => TrellisSyncMerge, "../../lib/sync-merge.js");
    const gcHw = new Map(); // "iv|sig" → hw sealed in a batch opened, until it is committed
    let gcCache = null;
    const gcSt = () => { const g = M("gc", null); return Object.assign({ low: {}, hist: [], hwAt: {}, ctr: 0, peers: {} }, plain(g) ? JSON.parse(JSON.stringify(g)) : {}); };
    function gcSeen(kid) { if (!GM || !KID_RE.test(String(kid))) return; const g = gcSt(); const p = plain(g.peers[kid]) ? g.peers[kid] : { have: null, seen: 0 }; if (now() - (Number(p.seen) || 0) < 60000) return; g.peers[kid] = Object.assign({}, p, { seen: now() }); MS("gc", g); }
    async function gcMark(g, s, vector) {
      const mine = await ident();
      const nodes = new Map(); for (const [kid, m] of s.members) if (m.status === "active") m.nodes.forEach(n => nodes.set(n, kid));
      const haves = new Map(); Object.entries(g.peers).forEach(([k, p]) => { if (plain(p) && p.have) haves.set(k, p.have); });
      g.low = GM.raise(g.low, GM.coverage({ nodes, own: env.node, ownHw: g.hw, vector, hwAt: g.hwAt, haves, now: now() })); // (R16-06: capped at this device's clock)
      g.hist = GM.record(g.hist, Number(vector[env.node]) || 0, g.low);
      const peers = new Map(); Object.entries(g.peers).forEach(([k, p]) => { if (plain(p)) peers.set(k, p); });
      const members = []; for (const [kid, m] of s.members) members.push({ kid, status: m.status, nodes: [...m.nodes], addedAt: m.addedAt, cut: m.status === "removed" ? Object.fromEntries([...m.nodes].map(n => [n, s.cutoffFor(n)])) : null }); // (R16-05)
      const w = GM.watermark({ members, me: mine.kid, myNode: env.node, myVector: vector, myHist: g.hist, peers, now: now() });
      gcCache = w.below.size ? { gc: { below: w.below }, view: { below: w.below } } : null;
      return w;
    }
    function codec(opts = {}) {
      const ro = !!opts.readOnly; const unchained = new Set();
      const c = {
        on: true, readOnly: ro, lastMeta: null, skipped: [], stale: [], held: [], chainClaims: true,
        /** Step P5: this device's signed HAVE for the relay (js/sync/sync-delta.js encSync): x {vector, own, hw}. */
        have: GM && PP ? async x => {
          const s = await refresh(); const mine = await ident(); const g = gcSt();
          const vector = Object.assign({}, plain(x.vector) ? x.vector : {}); if (x.own > 0) vector[env.node] = x.own; else delete vector[env.node];
          Object.keys(vector).forEach(n => { if (!(Number(vector[n]) > 0)) delete vector[n]; });
          if (Number.isSafeInteger(x.hw) && x.hw > (Number(g.hw) || 0)) { g.hw = x.hw; if (isFn(env.floor)) env.floor(x.hw); } // R16-06: the space's clock never stamps below it
          const w = await gcMark(g, s, vector); g.ctr = Math.max((Number(g.ctr) || 0) + 1, now()); MS("gc", g);
          // rv: the roster protocol this device speaks, for the server's checkpoint gate (red team R16-07), signed with the
          // statement (R17-01: the server takes it only from a statement it verified, and never lowers it)
          return PP.signHave(Object.assign({ devId: mine.kid, node: env.node, vector, low: g.low, at: now(), ctr: g.ctr, ch, rv: RV }, w.below.size ? { gc: GM.toObj(w.below), cnt: w.counted.length } : {}), await signer());
        } : undefined,
        /** Step P5: the other members' statements the relay returned: each verified against the signed roster. */
        takeHaves: GM && PP ? async list => {
          const s = await refresh(); const mine = await ident(); const g = gcSt(); let moved = false;
          for (const h of list.slice(0, 500)) {
            if (!plain(h) || h.ch !== ch || h.devId === mine.kid) continue;
            const mem = s.member(h.devId); if (!mem || mem.status !== "active") continue;
            const prev = plain(g.peers[h.devId]) ? g.peers[h.devId] : null; if (prev && prev.have && Number(prev.have.ctr) >= Number(h.ctr)) continue;
            // (a device from before R17 appended its rv unsigned: its statement is read without it)
            if (!(await PP.verifyHave(h, mem.signPub)) && !(h.rv !== undefined && (await PP.verifyHave(Object.assign({}, h, { rv: undefined }), mem.signPub)))) { c.skipped.push({ code: "bad_have", kid: h.devId }); if (c.skipped.length > 100) c.skipped.shift(); continue; }
            const seen = Math.max(prev ? Number(prev.seen) || 0 : 0, Math.min(Number(h.at) || 0, now()));
            g.peers[h.devId] = { have: h, seen, hist: plain(h.low) ? GM.record(prev && prev.hist, Number(h.vector[h.node]) || 0, h.low) : (prev && prev.hist) || [] }; moved = true;
          }
          if (moved) MS("gc", g);
        } : undefined,
        /** Step P5: {gc, view} for js/sync/sync-delta.js applyBatch (the watermark computed with the last statement). */
        gcOpts: () => gcCache,
        /** Step P5 (js/sync/sync.js runEncSnapshot): a sealed snapshot's copy of a record whose every clock this device applied
            already is not merged (lib/gc-mark.js filterKnown): a writer that had not seen a removal cannot bring back what
            this device collected (also once the watermark is gone again, a member added since). */
        gcFilter: (snap, local) => (GM && SMx ? GM.filterKnown(snap, local, gcSt().low, SMx.clkOf) : snap),
        /** js/sync/sync-delta.js: a claim found false (or past the relay's HAVE) is not passed on in this device's snapshots. */
        claimDropped(n) { if (c.lastMeta && plain(c.lastMeta.claims) && own(c.lastMeta.claims, n)) { c.lastMeta.claims = Object.assign({}, c.lastMeta.claims); delete c.lastMeta.claims[n]; } },
        async sealBatch(text, m) {
          if (ro) throw ERR("read_only", "Your role in this space does not write.");
          const s = await refresh();
          // R13-10: a newer epoch in others' signed batches that this roster lacks: this device may be shown an old roster
          // (one without a removal), so it seals nothing a removed member could read
          if (flags().newer > s.epoch) throw ERR("stale_roster", "Other members' devices use a newer space key that this device was not given, so it stopped writing to the space: the server may be showing it an old member list.", { epoch: flags().newer });
          text = await viaComments(text, "batch", true); // R13-04: this device's own comment items signed
          if (Number.isSafeInteger(m.hw) && isFn(env.floor)) env.floor(m.hw); // R16-06
          return chan.seal(text, Object.assign({ node: env.node, vector: m.vector || {}, rh: heads().slice(0, 16), re: s.epoch }, Number.isSafeInteger(m.hw) ? { hw: m.hw } : {}), await signer());
        },
        pendingBatch: () => (ro ? null : chan.pending()),
        batchAccepted: b => chan.accepted(b),
        /* A batch of a removed member past its cutoff, or of a member who may not (or no longer) edit, is skipped: its
           content is dropped and its position taken, so one such batch in the relay (sent just before a removal or a
           demotion reached it, or put there by a server) never stops the space's sync; the codes go in c.skipped. */
        async openBatch(b, expect, upTo, x) {
          const s = await refresh();
          const skip = code => { c.skipped.push({ code, kid: b && b.kid, node: b && b.node, seq: b && b.seq }); if (c.skipped.length > 100) c.skipped.shift(); if (b && (/^cutoff/.test(code) || code === "epoch_unknown")) unchained.add(b.iv + "|" + b.sig); return { text: JSON.stringify({ recs: [] }), meta: { vector: {} }, skipped: code }; };
          let o;
          const me0 = minEpoch();
          const chainOk = await toCutoff(b, x && Array.isArray(x.later) ? x.later : [], s); // R13-06
          // R14-07: the chain to the pinned batch goes on past this answer: hold the batch (js/sync/sync-delta.js asks further and
          // offers it again with the rest; only when the relay has no more is it refused)
          if (chainOk === "missing" && x && x.canDefer && !x.final) return { defer: true };
          try { o = await chan.open(b, Object.assign({ roster: s, expect, upTo }, x && x.chain ? { chain: x.chain } : {}, me0 > 1 ? { minEpoch: me0 } : {}, chainOk === true ? { chainOk } : {})); }
          catch (e) {
            if (e && (e.code === "cutoff" || e.code === "cutoff_chain")) return skip(e.code);
            if (e && e.code === "old_epoch") return skip("old_epoch"); // R13-10: past the grace period of the rotation that replaced it
            if (e && e.code === "unknown_signer") return skip("unknown_signer"); // a non-member's batch is dropped, its place passed (never a wedge)
            // R13-10: a member's signed batch under an epoch this roster does not have yet: remember it (no more sealing)
            if (e && e.code === "needs_key" && Number(e.epoch) > s.epoch && b && KID_RE.test(String(b.kid))) {
              claimNewer(s, b.kid, Number(e.epoch));
              const far = Number(e.epoch) > s.epoch + REACH;
              /* Red team R15-06: that node is held (its batch and the ones after it wait: a rotation this device has not read
                 yet comes with the roster), the others go on, so one member's batch under a made-up epoch no longer stops
                 everyone's sync. Red team R16-10: it stays held however long that takes (no position is taken: a server that
                 withholds a rotation from this device for days only delays those batches, and they open once the roster
                 shows the epoch); a member who sealed under a made-up epoch holds only her own node, until she is removed
                 (her batches past the removal's cutoff are then skipped). meta "holds": when each was first met.
                 Red team R17-02: under an epoch past REACH (no rotation this device can expect, e.g. 99) it is that member's
                 bad batch: held GRACE (this roster may be further behind), then skipped (position taken, content dropped). */
              const hk = b.kid + "|" + Number(e.epoch); const holds = Object.assign({}, plain(M("holds", null)) ? M("holds", null) : {});
              if (!own(holds, hk)) { holds[hk] = now(); const ks = Object.keys(holds); if (ks.length > 50) delete holds[ks[0]]; MS("holds", holds); }
              if (far && now() - holds[hk] > GRACE) { delete holds[hk]; MS("holds", holds); return skip("epoch_unknown"); }
              const mem = s.member(b.kid); c.held.push({ kid: b.kid, name: (mem && mem.name) || "", node: b.node, seq: b.seq, epoch: Number(e.epoch) }); if (c.held.length > 20) c.held.shift();
              if (x && x.canDefer) return { defer: true };
              throw ERR("needs_key", "A change from the member " + ((mem && mem.name) || b.kid) + " was sealed under a newer space key (" + e.epoch + ") that this device was not given: it waits until the member list shows that key.", { epoch: Number(e.epoch), kid: b.kid });
            }
            throw e;
          }
          if (o.dup) return o;
          gcSeen(b.kid); if (Number.isSafeInteger(o.meta.hw)) { gcHw.set(b.iv + "|" + b.sig, o.meta.hw); if (gcHw.size > 5000) gcHw.clear(); } // step P5
          if (!roleOk(s.member(b.kid), EDIT)) return skip("not_editor");
          if (own(ADMIN, s.member(b.kid).role)) adminSaw(s, o.meta); // R14-04
          // R13-10: sealed under an epoch a rotation replaced: refused when the writer's sealed roster heads show it knew of
          // that rotation (an honest device seals under the newest key it holds); else its roster was stale or forked:
          // taken, with a warning (within the grace period; past it, minEpoch above refuses it)
          if (b.epoch < s.epoch) {
            const rot = s.epochOps.get(b.epoch + 1);
            if (rot && Array.isArray(o.meta.rh) && o.meta.rh.some(h => typeof h === "string" && s.isAncestor(rot, h))) return skip("old_epoch");
            const f = flags(); const st0 = (Array.isArray(f.stale) ? f.stale : []).slice(-19);
            st0.push({ kid: b.kid, node: b.node, seq: b.seq, epoch: b.epoch, at: now() }); setFlags({ stale: st0 });
            c.stale.push({ kid: b.kid, node: b.node, seq: b.seq, epoch: b.epoch });
          }
          o.text = await viaComments(o.text, "batch", false, s); // R13-04: comment items checked
          return o;
        },
        // a removed member's refused batch takes its position without its IV and signature (R13-06: a forged batch
        // must not become the link its real successor is checked against; the cutoff batch itself is pinned anyway)
        commitBatch: b => {
          const k = b && b.iv + "|" + b.sig; const nc = unchained.has(k); unchained.delete(k); chan.commit(b, nc ? { noChain: true } : undefined);
          if (gcHw.has(k)) { const g = gcSt(); g.hwAt[b.node] = { seq: b.seq, hw: gcHw.get(k) }; gcHw.delete(k); MS("gc", g); } // step P5: the writer's own coverage
        },
        state: () => ({ bseq: Number(chan.state().bseq) || 0 }),
        endMigration() {}, committed() {},
        async encode(text, meta) {
          text = await viaComments(text, "snap", true); // R13-04: this device's own comment items signed
          await refresh(); const ep = maxEpoch(); const key = raws.get(ep); if (!key) throw ERR("needs_key", "This device doesn't hold the space key.");
          const seen = M("snapSeen", {}) || {}; const mine = await ident();
          const ctr = Math.max((own(seen, mine.kid) ? Number(seen[mine.kid][0]) : 0) + 1, now());
          const k = await subtle().importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt"]);
          // red team R13-05: every node's position goes with the IV of its batch there (a chain point), so a reader can check
          // the node's next batch follows it. Claims this device read and still holds (not found false) go on as they came,
          // in the sealed vector only: the relay compacts only up to what this device authenticated (meta.vector)
          const vector = Object.assign({}, (meta && meta.vector) || {}); const ivs = {}; const cs = chan.state(); const lc = (c.lastMeta && c.lastMeta.claims) || {};
          for (const n of Object.keys(vector)) { if (own(cs.bseen, n) && Number(cs.bseen[n]) === Number(vector[n]) && own(cs.bseenIv, n) && cs.bseenIv[n]) ivs[n] = cs.bseenIv[n]; else if (own(lc, n) && lc[n].seq === Number(vector[n])) ivs[n] = lc[n].iv; }
          for (const n of Object.keys(lc)) if (n !== env.node && !(Number(vector[n]) >= lc[n].seq)) { vector[n] = lc[n].seq; ivs[n] = lc[n].iv; }
          const e = await encryptSnap4(text, k, { ch, epoch: ep }, Object.assign({ ctr, vector, ivs, rh: heads().slice(0, 16), re: epochNow() }, meta && meta.partial ? { partial: true } : {}, meta && typeof meta.deviceId === "string" ? { deviceId: meta.deviceId } : {}), await signer());
          MS("snapSeen", Object.assign({}, seen, { [mine.kid]: [ctr, e.iv] }));
          return JSON.stringify(e);
        },
        async decode(text) {
          const e = typeof text === "string" ? SJ.or(text, null, { maxDepth: 1024 }) : text;
          if (!plain(e) || e.format !== "trellis-sync-enc") throw ERR("plaintext_rejected", "The space's copy on the server is not sealed: it was not used.");
          if (e.v !== 4 || e.kind !== "snap" || e.ch !== ch) throw ERR("bad_file", "The space's copy on the server is not a sealed snapshot of this space.");
          const s = await refresh(); const mem = s.member(e.kid);
          if (!mem || mem.status !== "active" || !roleOk(mem, EDIT)) throw ERR("snap_signer", "The space's copy on the server was written by someone who may not (or no longer) write it: it was not used.", { kid: e.kid });
          const raw = raws.get(e.epoch);
          if (!raw) {
            // R13-10: a member's signed snapshot under an epoch this roster does not have: remember it (no more sealing)
            if (e.epoch > s.epoch && !shapeSnap4(e, TS.maxSyncBytes()) && (await TS.verifySig(mem.signPub, await sigInS4(e), e.sig))) claimNewer(s, e.kid, e.epoch);
            throw ERR("needs_key", "The space's copy on the server was sealed by the member " + (mem.name || e.kid) + " under a space key (" + e.epoch + ") this device was not given.", { epoch: e.epoch, kid: e.kid }); // (R15-06: the signer named)
          }
          const k = await subtle().importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
          const o = await decryptSnap4(TS, e, k, mem.signPub);
          const seen = Object.assign({}, M("snapSeen", {}) || {}); const ctr = Number(o.meta.ctr) || 0; const prev = own(seen, e.kid) ? seen[e.kid] : null;
          if (prev && (ctr < prev[0] || (ctr === prev[0] && prev[1] !== e.iv))) throw ERR("rollback", "The space's copy on the server is older than one this device has seen: it may have been rolled back, so it was not used.");
          // R13-10: a snapshot under an epoch a rotation replaced, by a writer whose sealed roster had seen that rotation, or
          // older than the grace period allows: refused (an admin's device seals its own copy in its place)
          if (e.epoch < s.epoch) {
            const rot = s.epochOps.get(e.epoch + 1);
            if ((rot && Array.isArray(o.meta.rh) && o.meta.rh.some(h => typeof h === "string" && s.isAncestor(rot, h))) || e.epoch < minEpoch()) throw ERR("old_epoch", "The space's copy on the server was sealed under a key the space no longer uses: it was not used.", { epoch: e.epoch });
          }
          seen[e.kid] = [ctr, e.iv]; MS("snapSeen", seen);
          // red team R13-05: the writer vouches only for its own nodes; another member's position is a claim, a chain point
          // {seq, iv} (without an IV it is dropped): js/sync/sync-delta.js fetches from it only while the relay holds that far,
          // and only if that node's next batch follows the IV; else from what this device authenticated (never a skip)
          const vec = {}, claims = {}; const v0 = plain(o.meta.vector) ? o.meta.vector : {}, i0 = plain(o.meta.ivs) ? o.meta.ivs : {};
          for (const n of Object.keys(v0)) {
            if (!/^[0-9a-z]{1,16}$/.test(n) || !Number.isSafeInteger(v0[n]) || v0[n] <= 0 || !s.nodeOwner(n)) continue;
            if (s.nodeOwner(n) === e.kid) vec[n] = v0[n];
            else if (own(i0, n) && typeof i0[n] === "string" && IV_RE.test(i0[n])) claims[n] = { seq: v0[n], iv: i0[n] };
          }
          // the writer's own nodes: their chain points become this device's too, so a snapshot it seals later carries them
          // on (else a relay compacted past them would send this device to the snapshot exchange at every sync)
          const own0 = {}, ivs0 = {}; for (const n of Object.keys(vec)) if (own(i0, n) && typeof i0[n] === "string" && IV_RE.test(i0[n])) { own0[n] = vec[n]; ivs0[n] = i0[n]; }
          if (Object.keys(own0).length) chan.anchor(own0, ivs0);
          c.lastMeta = { vector: vec, claims, partial: false, rh: Array.isArray(o.meta.rh) ? o.meta.rh : null, re: Number.isSafeInteger(o.meta.re) ? o.meta.re : null, kid: e.kid, epoch: e.epoch };
          return viaComments(o.text, "snap", false, s); // R13-04: comment items checked
        },
      };
      return c;
    }

    // mutate:end spaces-e2e
    /* ---------- signed comment items (red team R13-04, R14-05) ----------
       A comment item in a record of an e2e space carries sig: ECDSA by item.kid over UTF-8 canon(["trellis-cmt-item-v1", ch,
       coll, record id, the item without sig, resolved and resolvedAt]) (resolving is advisory: anyone who may write it may
       set it). Batches and snapshots carry whole records, so every item is checked when a batch or snapshot is opened: one
       whose signature does not verify against the roster key it names is replaced by this device's own copy of that item,
       or dropped. This device signs its own items when it seals a batch or snapshot (the signature is cached, so the same
       item keeps the same signature). The author label (by) is the signer's own word: the key is what is checked.
       Red team R14-05: an item also carries ver, a counter its author raises at every change (signed with it), and a
       deletion is a signed tombstone {id, kid, ver, sig} over canon(["trellis-cmt-del-v1", ch, coll, record id, {id, kid,
       ver}]), carried in the record's cmtGone list (batches and snapshots) or in the sealed "del" comment op. This device
       keeps the highest version (and tombstone) it has seen of each item (device meta "cmtVer", bounded per signer: R15-02), and
       refuses an item at a lower version, or at or below a tombstone's: a replayed old text or deleted comment is replaced by
       this device's copy, or dropped. Not detected: a newer version or tombstone withheld from a device that never saw it
       (omission). */
    const COLLS3 = ["tasks", "projects", "pages"];
    const itemBody = (coll, rid, it) => { const b = {}; for (const k of Object.keys(it)) if (k !== "sig" && k !== "resolved" && k !== "resolvedAt" && !UNSAFE(k)) b[k] = it[k]; return te.encode(R.canon(["trellis-cmt-item-v1", ch, coll, String(rid), b])); };
    const delBody = (coll, rid, t) => te.encode(R.canon(["trellis-cmt-del-v1", ch, coll, String(rid), { id: t.id, kid: t.kid, ver: t.ver }]));
    const okSigs = new Set(); // verified (body hash + sig), memory only
    async function itemOk(coll, rid, it, s) {
      if (!plain(it) || !KID_RE.test(String(it.kid)) || typeof it.sig !== "string" || !SIG_RE.test(it.sig)) return false;
      if (it.ver !== undefined && !(Number.isSafeInteger(it.ver) && it.ver >= 0)) return false;
      const mem = s.member(it.kid); if (!mem) return false;
      // a member id as the author must be the signer's own (as the space lists it, when this device knows the list)
      const mid = isFn(env.memberOfKid) ? env.memberOfKid(it.kid) : null;
      if (MID_RE.test(String(it.by)) && mid && it.by !== mid) return false;
      let body; try { body = itemBody(coll, rid, it); } catch (e) { return false; }
      return sigOk(mem.signPub, body, it.sig);
    }
    async function sigOk(pub, body, sig) {
      const k = toB64(await sha(body)) + "|" + sig; if (okSigs.has(k)) return true;
      const ok = await TS.verifySig(pub, body, sig); if (ok) { okSigs.add(k); if (okSigs.size > 5000) okSigs.clear(); }
      return ok;
    }
    /** A signed tombstone that verifies against its author's roster key. */
    async function tombOk(coll, rid, t, s) {
      if (!plain(t) || typeof t.id !== "string" || !CID_RE.test(t.id) || !KID_RE.test(String(t.kid)) || !Number.isSafeInteger(t.ver) || t.ver < 1 || typeof t.sig !== "string" || !SIG_RE.test(t.sig)) return false;
      const mem = s.member(t.kid); return !!mem && sigOk(mem.signPub, delBody(coll, rid, t), t.sig);
    }
    /* the versions seen: "coll|rid|kid|id" → [ver, deleted (0 | 1), tombstone sig?] */
    /* Red team R15-02: the versions seen are bounded per signer, VKID entries a key (its own oldest go first, never another
       key's); past VMAX in all, entries of records no longer on this device go, oldest first; entries of records still here
       go only past VHARD (or within their own key's quota). A batch records at most TOMB_BATCH new tombstones of one key. */
    const CL = plain(env.cmtLimits) ? env.cmtLimits : {}; // (tests lower them)
    const VMAX = CL.max || 5000, VKID = CL.kid || 1500, VHARD = CL.hard || 20000, TOMB_BATCH = CL.batch || 100;
    const vparts = k => { const p = k.split("|"); return { coll: p[0], rid: p.slice(1, -2).join("|"), kid: p[p.length - 2] }; };
    const liveRec = k => { const v = vparts(k); return isFn(env.localRec) && !!env.localRec(v.coll, v.rid); };
    function trimVer(map) {
      let ks = Object.keys(map); /** @type {Map<string, string[]>} */ const byKid = new Map();
      for (const k of ks) { const kid = vparts(k).kid; if (!byKid.has(kid)) byKid.set(kid, []); byKid.get(kid).push(k); }
      for (const list of byKid.values()) if (list.length > VKID) { const live = new Set(list.filter(liveRec)); [...list.filter(k => !live.has(k)), ...list.filter(k => live.has(k))].slice(0, list.length - VKID).forEach(k => { delete map[k]; }); }
      ks = Object.keys(map); if (ks.length > VMAX) ks.filter(k => !liveRec(k)).slice(0, ks.length - VMAX).forEach(k => { delete map[k]; });
      ks = Object.keys(map); if (ks.length > VHARD) ks.slice(0, ks.length - VHARD).forEach(k => { delete map[k]; });
      return map;
    }
    const saveVer = map => MS("cmtVer", trimVer(map));
    const vkey = (coll, rid, kid, id) => coll + "|" + rid + "|" + kid + "|" + id;
    const vers = () => { const o = M("cmtVer", {}); return plain(o) ? o : {}; };
    function setVer(map, k, v) { delete map[k]; map[k] = v; } // (bounded when saved: trimVer, R15-02)
    /** Is item `it` older than what this device has seen of it (a replay)? */
    const stale = (map, coll, rid, it) => { const k = vkey(coll, rid, it.kid, it.id); if (!own(map, k)) return false; const [v, del] = map[k]; const iv = Number(it.ver) || 0; return del ? iv <= v : iv < v; };
    async function signItem(coll, rid, it) {
      const mine = await ident(); const out = Object.assign({}, it, { kid: mine.kid }); delete out.sig; delete out.ver;
      // the same content keeps its version and signature; a change gets the next version (R14-05)
      const h = toB64(await sha(itemBody(coll, rid, out))) + "|" + rid;
      const cache = Object.assign({}, M("cmtSigs", {}) || {});
      if (own(cache, h) && Array.isArray(cache[h]) && Number.isSafeInteger(cache[h][0]) && typeof cache[h][1] === "string") { out.ver = cache[h][0]; out.sig = cache[h][1]; return out; }
      const map = Object.assign({}, vers()); const k = vkey(coll, rid, mine.kid, String(it.id)); const prev = own(map, k) ? Number(map[k][0]) || 0 : 0;
      out.ver = Math.max(prev, Number(it.ver) || 0) + 1;
      const sg = await (await signer()).sign(itemBody(coll, rid, out)); out.sig = typeof sg === "string" ? sg : toB64(new Uint8Array(sg));
      const keys = Object.keys(cache); if (keys.length >= 500) keys.slice(0, keys.length - 499).forEach(x => { delete cache[x]; });
      cache[h] = [out.ver, out.sig]; MS("cmtSigs", cache);
      setVer(map, k, [out.ver, 0]); saveVer(map); return out;
    }
    /** A tombstone of this device's own item (the next version after the last it signed). */
    async function signTomb(coll, rid, id, map) {
      const mine = await ident(); const k = vkey(coll, rid, mine.kid, id); const prev = own(map, k) ? Number(map[k][0]) || 0 : 0;
      if (own(map, k) && map[k][1] && typeof map[k][2] === "string") return { id, kid: mine.kid, ver: prev, sig: map[k][2] };
      const t = { id, kid: mine.kid, ver: prev + 1 }; const sg = await (await signer()).sign(delBody(coll, rid, t)); t.sig = typeof sg === "string" ? sg : toB64(new Uint8Array(sg));
      setVer(map, k, [t.ver, 1, t.sig]); return t;
    }
    /** The tombstones this device knows of for one record (its own and others', for cmtGone). */
    function tombsOf(map, coll, rid) {
      const pre = coll + "|" + rid + "|"; const out = [];
      for (const k of Object.keys(map)) if (k.startsWith(pre) && map[k][1] && typeof map[k][2] === "string") { const r = k.slice(pre.length).split("|"); out.push({ id: r[1], kid: r[0], ver: map[k][0], sig: map[k][2] }); }
      return out.slice(-200);
    }
    /** Outgoing records (a batch's recs, or a snapshot's collections): this device's items get its signature (a new or
        changed item: the next version); an item of its own that it signed and that is gone gets a signed tombstone; every
        tombstone this device knows of for the record goes along (cmtGone). */
    async function signRecs(list) {
      let changed = false; const mine = (await ident()).kid; const map = Object.assign({}, vers()); const s = roster;
      for (const [coll, rec] of list) {
        if (!plain(rec)) continue;
        const items = Array.isArray(rec.comments) ? rec.comments : null; const out = []; const here = new Set();
        // (never an item naming another member's id as its author: that is not this device's to sign)
        for (const it of items || []) {
          if (plain(it) && typeof it.id === "string") here.add(it.id);
          const mineIt = plain(it) && (it.kid === undefined || it.kid === mine) && (!MID_RE.test(String(it.by)) || it.by === env.memberId);
          if (mineIt && (typeof it.sig !== "string" || !s || !(await itemOk(coll, rec.id, Object.assign({}, it, { kid: mine }), s)))) { out.push(await signItem(coll, rec.id, it)); changed = true; } else out.push(it);
        }
        if (items) rec.comments = out;
        const cur = vers(); for (const k of Object.keys(cur)) if (!own(map, k) || map[k][0] < cur[k][0]) map[k] = cur[k];
        const pre = coll + "|" + rec.id + "|" + mine + "|";
        for (const k of Object.keys(map)) if (k.startsWith(pre) && !map[k][1] && !here.has(k.slice(pre.length))) await signTomb(coll, rec.id, k.slice(pre.length), map);
        const tombs = tombsOf(map, coll, rec.id);
        if (tombs.length) { rec.cmtGone = tombs; changed = true; } else if (rec.cmtGone !== undefined) { delete rec.cmtGone; changed = true; }
      }
      saveVer(map);
      return changed;
    }
    /** Incoming records: tombstones that verify are taken; an item that does not verify, or is older than the version (or
        tombstone) this device has seen, is replaced by this device's own copy (env.localRec) when that one stands, or
        dropped; the versions seen are raised. */
    async function checkRecs(list, s) {
      let changed = false; const map = Object.assign({}, vers()); const fresh = new Map(); // R15-02: new tombstones per key in this batch
      for (const [coll, rec] of list) {
        if (!plain(rec)) continue;
        if (rec.cmtGone !== undefined) {
          const good = [];
          for (const t of Array.isArray(rec.cmtGone) ? rec.cmtGone.slice(0, 200) : []) {
            if (!(await tombOk(coll, rec.id, t, s))) { changed = true; continue; }
            const k = vkey(coll, rec.id, t.kid, t.id);
            if (!own(map, k) || map[k][0] < t.ver || (map[k][0] === t.ver && !map[k][1])) {
              const n = (fresh.get(t.kid) || 0) + 1; if (n > TOMB_BATCH) { changed = true; continue; } // (dropped: its author sends it again later)
              fresh.set(t.kid, n); setVer(map, k, [t.ver, 1, t.sig]);
            }
            good.push({ id: t.id, kid: t.kid, ver: t.ver, sig: t.sig });
          }
          if (good.length !== (Array.isArray(rec.cmtGone) ? rec.cmtGone.length : -1)) { rec.cmtGone = good; changed = true; }
        }
        if (!Array.isArray(rec.comments)) continue;
        let local = null; const out = []; let ch2 = false;
        const localOf = id => { if (local === null) { const lr = isFn(env.localRec) ? env.localRec(coll, rec.id) : null; local = lr && Array.isArray(lr.comments) ? lr.comments : []; } return local.find(x => plain(x) && x.id === id) || null; };
        for (const it of rec.comments) {
          if (await itemOk(coll, rec.id, it, s) && !stale(map, coll, rec.id, it)) {
            out.push(it); const k = vkey(coll, rec.id, it.kid, it.id); const v = Number(it.ver) || 0;
            if (!own(map, k) || map[k][0] < v) setVer(map, k, [v, 0]);
            continue;
          }
          ch2 = true;
          const mineCopy = plain(it) ? localOf(it.id) : null;
          // this device's copy stands when it is its own unsigned item, or verifies at a version not refused
          if (mineCopy && (typeof mineCopy.sig !== "string" || ((await itemOk(coll, rec.id, mineCopy, s)) && !stale(map, coll, rec.id, mineCopy)))) out.push(mineCopy);
        }
        if (ch2) { rec.comments = out; changed = true; }
      }
      saveVer(map);
      return changed;
    }
    const batchRecs = payload => (plain(payload) && Array.isArray(payload.recs) ? payload.recs.filter(x => plain(x) && COLLS3.includes(x.coll) && plain(x.rec)).map(x => [x.coll, x.rec]) : []);
    const snapRecs = snap => { const out = []; if (plain(snap)) for (const c of COLLS3) if (plain(snap[c])) for (const id of Object.keys(snap[c])) if (plain(snap[c][id])) out.push([c, snap[c][id]]); return out; };
    /** text (JSON) → text with the comments checked (incoming) or signed (outgoing). */
    async function viaComments(text, kind, out, s) {
      const pr = SJ.parse(text, { maxDepth: 1024 }); if (!pr.ok) return text; const o = pr.value;
      const list = kind === "batch" ? batchRecs(o) : snapRecs(o);
      if (!list.length) return text;
      const ch2 = out ? await signRecs(list) : await checkRecs(list, s);
      return ch2 ? JSON.stringify(o) : text;
    }
    /** A comment item as stored (the fields a sealed op may carry, bounded). */
    function cleanItem(it, kid) {
      const clean = { id: it.id, kid, by: it.by, text: typeof it.text === "string" ? it.text.slice(0, CMT_MAX_TEXT) : "", at: Number.isFinite(it.at) ? it.at : now() };
      ["parent", "bid", "quote"].forEach(k => { if (typeof it[k] === "string") clean[k] = it[k].slice(0, k === "quote" ? 500 : 80); });
      ["start", "end"].forEach(k => { if (Number.isSafeInteger(it[k]) && it[k] >= 0) clean[k] = it[k]; });
      if (it.resolved === true) { clean.resolved = true; if (Number.isFinite(it.resolvedAt)) clean.resolvedAt = it.resolvedAt; }
      if (Number.isFinite(it.editedAt)) clean.editedAt = it.editedAt;
      if (Number.isSafeInteger(it.ver) && it.ver >= 0) clean.ver = it.ver; // R14-05
      return clean;
    }

    /* ---------- sealed comment operations ---------- */
    const cmtAad = e => te.encode(JSON.stringify(["trellis-space-cmt", 1, e.ch, e.epoch, e.kid, e.ctr, e.iv]));
    /** Seal and sign a comment operation {coll, id, op: "put" | "del", item}. */
    async function sealComment(o) {
      await refresh(); const ep = maxEpoch(); const key = await derive("cmt", ep); const mine = await ident(); const sg = await signer();
      const ctr = Math.max((Number(M("cmtCtr", 0)) || 0) + 1, now()); MS("cmtCtr", ctr);
      let item;
      if (o.op === "del") { const map = Object.assign({}, vers()); const t = await signTomb(o.coll, o.id, String(o.item.id), map); saveVer(map); item = Object.assign({}, o.item, { kid: mine.kid, by: env.memberId, ver: t.ver, sig: t.sig }); } // R14-05: a signed tombstone
      else item = await signItem(o.coll, o.id, cleanItem(Object.assign({}, o.item, { by: env.memberId }), mine.kid));
      const e = { format: "trellis-space-cmt", v: 1, ch, epoch: ep, kid: mine.kid, ctr, iv: toB64(rand(12)), data: "", sig: "" };
      e.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: cmtAad(e) }, key, te.encode(JSON.stringify({ v: 1, coll: o.coll, id: o.id, op: o.op, item, at: now() })))));
      e.sig = sigText(await sg.sign(cat(cmtAad(e), await sha(te.encode(e.data)))));
      return e;
    }
    async function postComment(o) { const e = await sealComment(o); await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/comments", { sealed: e }); return e; }
    /** A sealed comment envelope of this space with well-formed fields (nothing of it is authentic yet). */
    const cmtEnvelope = e => plain(e) && e.format === "trellis-space-cmt" && e.v === 1 && e.ch === ch && KID_RE.test(String(e.kid)) && IV_RE.test(String(e.iv)) && SIG_RE.test(String(e.sig)) && typeof e.data === "string" && e.data.length <= 16384 && Number.isSafeInteger(e.ctr);
    /** The operation a comment envelope seals is well formed: {v: 1, coll, id, op: "put" | "del", item}. */
    const cmtOp = p => plain(p) && p.v === 1 && /^(tasks|projects|pages)$/.test(p.coll) && typeof p.id === "string" && !!p.id && p.id.length <= 80 && (p.op === "put" || p.op === "del") && plain(p.item);
    /** Decrypt a comment envelope whose signature was checked → {p: the operation as sealed} or {why}. */
    async function unsealComment(e) {
      try {
        const key = await derive("cmt", e.epoch);
        const p = SJ.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: cmtAad(e) }, key, fromB64(e.data))), { maxBytes: 1048576, maxDepth: 32 });
        return p.ok ? { p: p.value } : { why: "tampered" };
      } catch (x) { return { why: x && x.code === "needs_key" ? "needs_key" : "tampered" }; }
    }
    /** Is the item the signer's own: its kid, a well-formed id, and the member id the space lists for this key (the one
        shown with the comment)? */
    function ownItem(it, kid, memberOfKid) {
      if (it.kid !== kid || typeof it.id !== "string" || !CID_RE.test(it.id)) return false;
      const mid = memberOfKid ? memberOfKid(kid) : null;
      return MID_RE.test(String(it.by)) && !(mid && it.by !== mid);
    }
    /** Raise the version this device has seen of an opened op's item (R14-05) → false when the item is older than that
        version (or tombstone). A deletion's signed tombstone is kept (an op from before R14 deletes without one: kept as
        a deletion at the version seen). */
    async function seeVersion(p, clean, kid, s) {
      const it = p.item, map = Object.assign({}, vers()), vk = vkey(p.coll, p.id, kid, it.id);
      if (p.op === "put") { if (stale(map, p.coll, p.id, clean)) return false; if (!own(map, vk) || map[vk][0] < (Number(clean.ver) || 0)) setVer(map, vk, [Number(clean.ver) || 0, 0]); }
      else {
        const t = { id: it.id, kid, ver: it.ver, sig: it.sig };
        if (await tombOk(p.coll, p.id, t, s)) { if (!own(map, vk) || map[vk][0] <= t.ver) setVer(map, vk, [t.ver, 1, t.sig]); }
        else setVer(map, vk, [own(map, vk) ? map[vk][0] : 0, 1]);
      }
      saveVer(map); return true;
    }
    /** Open one sealed comment op from the log ({n, member, env}) → {coll, id, op, item, kid} or {refused: the reason}.
        The checks, in order: shape, the signer's role, its counter (a replay), its signature, the seal; only then is the
        counter taken; then what was sealed: its shape, that the item is the signer's own, the item's own signature, and its
        version. */
    async function openComment(entry, memberOfKid) {
      const e = entry && entry.env; const why = w => ({ refused: w });
      if (!cmtEnvelope(e)) return why("shape");
      const s = await refresh(); const mem = s.member(e.kid);
      if (!mem || mem.status !== "active" || !roleOk(mem, COMMENT)) return why("role");
      const seen = Object.assign({}, M("cmtSeen", {}) || {}); if (own(seen, e.kid) && e.ctr <= seen[e.kid]) return why("replay");
      if (!(await TS.verifySig(mem.signPub, cat(cmtAad(e), await sha(te.encode(e.data))), e.sig))) return why("signature");
      const o = await unsealComment(e); if (o.why) return why(o.why);
      seen[e.kid] = e.ctr; MS("cmtSeen", seen);
      const p = o.p; if (!cmtOp(p)) return why("shape");
      if (!ownItem(p.item, e.kid, memberOfKid)) return why("not_own");
      const clean = cleanItem(p.item, e.kid);
      // R13-04: the item itself is signed (it travels on in batches and snapshots, where every item is checked)
      if (p.op === "put") { if (typeof p.item.sig !== "string") return why("signature"); clean.sig = p.item.sig; if (!(await itemOk(p.coll, p.id, clean, s))) return why("signature"); }
      if (!(await seeVersion(p, clean, e.kid, s))) return why("stale");
      return { coll: p.coll, id: p.id, op: p.op, item: clean, kid: e.kid };
    }
    /** A record's comments after one opened op: only the signer's own items change; anything else → null (ignored). */
    function applyComment(rec, o) {
      if (!rec || !o) return null;
      const list = Array.isArray(rec.comments) ? rec.comments.filter(c => c && typeof c === "object") : [];
      const i = list.findIndex(c => c.id === o.item.id);
      if (i >= 0 && list[i].kid !== o.kid) return null; // someone else's comment (or one made before keys): never changed
      if (o.op === "del") { if (i < 0) return null; const out = list.slice(); out.splice(i, 1); return out; }
      if (i >= 0 && JSON.stringify(list[i]) === JSON.stringify(o.item)) return null;
      if (i < 0 && list.length >= 2000) return null;
      const out = list.slice(); if (i >= 0) out[i] = o.item; else out.push(o.item); return out;
    }
    /** Read the sealed comment ops after this device's cursor → [{coll, id, op, item, kid}] to apply (refused ones dropped). */
    async function pullComments(memberOfKid) {
      const out = []; let since = Number(M("cmtSince", 0)) || 0;
      for (let round = 0; round < 10; round++) {
        const r = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/comments?since=" + since);
        const ops = Array.isArray(r && r.ops) ? r.ops : [];
        for (const x of ops) { if (!plain(x) || !Number.isSafeInteger(x.n) || x.n <= since) continue; since = x.n; const o = await openComment(x, memberOfKid); if (o && !o.refused) out.push(o); }
        MS("cmtSince", since);
        if (!r || !r.more) break;
      }
      return out;
    }

    /* ---------- sealed boxes: chat operations and notices (round "collab"; server/src/space-collab.js) ----------
       {format: "trellis-space-box", v: 1, k: "chat" | "note", ch, epoch, kid, ctr, iv, data, sig}: AES-GCM under
       HKDF(K_s, "trellis-chat-v1" | "trellis-note-v1"), AAD = JSON ["trellis-space-box", 1, k, ch, epoch, kid, ctr, iv],
       signed by the sender's device key (aad ‖ SHA-256(data)), plaintext {v: 1, at, by, p}. Opened only when the signer is an
       active member with the commenter role or above, the signature verifies, and `by` is the member the space lists for
       the kid (and the one the server stored with it). The server sees who wrote and when, never the text.
       Security review v80: boxes are sealed under AAD version 2, which adds the recipient (a notice: the one member id it is
       for, one box per recipient; chat: "*"), so the server can't hand a notice to another member; and openBox(entry, k, seen)
       checks per-sender counter freshness (a counter seen before, or more than BOX_WIN below the newest from that kid, is a
       replay). Boxes under the old AAD still open, flagged `legacy` (the chat folds them only as messages, never as edits). */
    const boxAad = e => te.encode(JSON.stringify(["trellis-space-box", 1, e.k, e.ch, e.epoch, e.kid, e.ctr, e.iv]));
    const boxAad2 = (e, to) => te.encode(JSON.stringify(["trellis-space-box", 2, e.k, e.ch, e.epoch, e.kid, e.ctr, e.iv, to]));
    const BOX_WIN = 600000;
    function boxFresh(seen, kid, ctr) {
      const l = Array.isArray(seen[kid]) ? seen[kid].filter(Number.isSafeInteger) : []; const max = l.length ? Math.max(...l) : -Infinity;
      if (l.includes(ctr) || ctr < max - BOX_WIN) return false;
      l.push(ctr); l.sort((a, b) => a - b); seen[kid] = l.slice(-32); return true;
    }
    async function sealBox(k, payload, to, o = {}) {
      if (k !== "chat" && k !== "note") throw ERR("box_kind", "unknown box");
      await refresh(); const ep = maxEpoch(); const key = await derive(k, ep); const mine = await ident(); const sg = await signer();
      const ctr = Math.max((Number(M("boxCtr", 0)) || 0) + 1, now()); MS("boxCtr", ctr);
      const e = { format: "trellis-space-box", v: 1, k, ch, epoch: ep, kid: mine.kid, ctr, iv: toB64(rand(12)), data: "", sig: "" };
      if (k === "note" && !o.v1 && !/^m[0-9a-f]{16}$/.test(String(to))) throw ERR("box_to", "a notice names its one recipient");
      const aad = o.v1 ? boxAad(e) : boxAad2(e, k === "note" ? String(to) : "*"); // o.v1: the old AAD (compatibility tests only)
      e.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: aad }, key, te.encode(JSON.stringify({ v: 1, at: now(), by: env.memberId, p: payload })))));
      e.sig = sigText(await sg.sign(cat(aad, await sha(te.encode(e.data)))));
      return e;
    }
    /** A stored box ({n, at, by | from, sealed}) → {kid, ctr, by, at, p, legacy} or null (refused; `seen`: the caller's
        per-sender counters, {kid: [ctr…]}, updated in place). */
    async function openBox(entry, k, seen) {
      const e = entry && entry.sealed;
      if (!plain(e) || e.format !== "trellis-space-box" || e.v !== 1 || e.k !== k || e.ch !== ch || !KID_RE.test(String(e.kid)) || !IV_RE.test(String(e.iv)) || !SIG_RE.test(String(e.sig)) || typeof e.data !== "string" || e.data.length > 16384 || !Number.isSafeInteger(e.ctr) || !Number.isSafeInteger(e.epoch)) return null;
      const s = await refresh(); const mem = s.member(e.kid);
      if (!mem || mem.status !== "active" || !roleOk(mem, COMMENT)) return null;
      const hs = await sha(te.encode(e.data)); let aad = boxAad2(e, k === "note" ? String(env.memberId || "") : "*"), legacy = false;
      if (!(await TS.verifySig(mem.signPub, cat(aad, hs), e.sig))) { aad = boxAad(e); legacy = true; if (!(await TS.verifySig(mem.signPub, cat(aad, hs), e.sig))) return null; }
      let p; try { const key = await derive(k, e.epoch); p = SJ.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: aad }, key, fromB64(e.data))), { maxDepth: 1024 }); if (!p.ok) throw 0; p = p.value; } catch (x) { return null; }
      if (!plain(p) || p.v !== 1 || !/^m[0-9a-f]{16}$/.test(String(p.by)) || !plain(p.p)) return null;
      const mid = isFn(env.memberOfKid) ? env.memberOfKid(e.kid) : null; const stored = entry.by || entry.from;
      if ((mid && p.by !== mid) || (stored && stored !== p.by)) return null;
      if (seen && !boxFresh(seen, e.kid, e.ctr)) return null; // a replay
      return { kid: e.kid, ctr: e.ctr, by: p.by, at: Number(p.at) || 0, p: p.p, legacy };
    }

    /* ---------- sealed chat attachments (wave G, FULL-ANYTYPE 100 / 102) ----------
       A file attached to a chat message of an e2e space is sealed before upload: AES-256-GCM under
       HKDF(K_s[epoch], "trellis-chat-file-v1"), a random 96-bit IV, AAD = JSON ["trellis-chat-file", 1, ch, epoch, p] (p: the
       opaque store path "chat/<random>.bin", so a body moved to another path, space or epoch does not open), body
       "TRF1" ‖ IV ‖ ciphertext. The message's sealed, signed box carries {p, name, size, type, enc: {ep, h}}, h = SHA-256 of
       the body (hex): another member who holds K_s, or the server, cannot swap the file under a message. */
    const FILE_MAGIC = te.encode("TRF1");
    const fileAad = (p, ep) => te.encode(JSON.stringify(["trellis-chat-file", 1, ch, ep, String(p)]));
    /** Seal the bytes of a chat attachment for store path p → {body: Uint8Array, ep, h}. */
    async function sealFile(bytes, p) {
      await refresh(); const ep = maxEpoch(); const key = await derive("file", ep); const iv = rand(12);
      const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: fileAad(p, ep) }, key, bytes));
      const body = new Uint8Array(4 + 12 + ct.length); body.set(FILE_MAGIC, 0); body.set(iv, 4); body.set(ct, 16);
      return { body, ep, h: hex(await sha(body)) };
    }
    /** Open a sealed chat attachment body fetched from store path p, with the {ep, h} its message carried → the plain
        bytes; throws {code: "file_tampered"} when the hash, the magic or the authentication fails. */
    async function openFile(body, p, enc) {
      const b = body instanceof Uint8Array ? body : new Uint8Array(body);
      if (!plain(enc) || !Number.isSafeInteger(enc.ep) || !/^[0-9a-f]{64}$/.test(String(enc.h)) || b.length < 32 || hex(await sha(b)) !== enc.h || td.decode(b.subarray(0, 4)) !== "TRF1") throw ERR("file_tampered", "This attachment was changed or is not the one the message names.");
      const key = await derive("file", enc.ep);
      try { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: b.subarray(4, 16), additionalData: fileAad(p, enc.ep) }, key, b.subarray(16))); } catch (e) { throw ERR("file_tampered", "This attachment could not be opened."); }
    }

    /* ---------- sealed live messages (js/spaces/live.js) ---------- */
    const liveAad = d => te.encode(JSON.stringify(["trellis-live-v1", ch, d.epoch, d.kid, d.ctr, d.tab, !!d.w, d.to || ""]));
    /** A live message {kind, …} → the sealed message to POST ({kind: "sealed", tab, w, epoch, kid, ctr, iv, data, sig?, to?, toTab?}). */
    async function sealLive(msg, tab) {
      await refresh(); const ep = maxEpoch(); const key = await derive("live", ep); const mine = await ident();
      const w = msg.kind === "op" || msg.kind === "sync";
      T.liveCtr = Math.max(T.liveCtr + 1, now() * 1000);
      const inner = Object.assign({}, msg); delete inner.to; delete inner.toTab;
      const d = { kind: "sealed", tab, w, epoch: ep, kid: mine.kid, ctr: T.liveCtr, iv: toB64(rand(12)), data: "" };
      if (msg.to) { d.to = msg.to; d.toTab = msg.toTab || null; }
      d.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: fromB64(d.iv), additionalData: liveAad(d) }, key, te.encode(JSON.stringify({ at: now(), m: inner })))));
      if (w) d.sig = sigText(await (await signer()).sign(cat(liveAad(d), await sha(te.encode(d.data)))));
      return d;
    }
    /** A "sealed" event from the server → the inner message (with member, name, tab from the event) or null (refused). */
    async function openLive(d) {
      if (!plain(d) || !KID_RE.test(String(d.kid)) || !IV_RE.test(String(d.iv)) || typeof d.data !== "string" || !Number.isSafeInteger(d.ctr) || !Number.isSafeInteger(d.epoch)) return null;
      const tab = typeof d.tab === "string" ? d.tab : "t";
      const s = await refresh(); const mem = s.member(d.kid); if (!mem || mem.status !== "active") return null;
      if (seenOf(d.kid, tab, !!d.w) >= d.ctr) return null; // a replay, or older than one taken (signed and unsigned counted apart, R14-09)
      if (d.w) { if (!roleOk(mem, EDIT) || typeof d.sig !== "string" || !(await TS.verifySig(mem.signPub, cat(liveAad(d), await sha(te.encode(d.data))), d.sig))) return null; }
      let p; try { const key = await derive("live", d.epoch); p = SJ.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(d.iv), additionalData: liveAad(d) }, key, fromB64(d.data))), { maxBytes: 1048576, maxDepth: 32 }); if (!p.ok) throw 0; p = p.value; } catch (e) { return null; }
      if (!plain(p) || !plain(p.m) || !Number.isFinite(p.at) || Math.abs(now() - p.at) > LIVE_WINDOW || p.at < T.start) return null;
      const kind = p.m.kind; if (!/^(presence|cursor|op|sync)$/.test(String(kind))) return null;
      if ((kind === "op" || kind === "sync") !== !!d.w) return null; // an editing message only with its signature
      noteSeen(d.kid, tab, d.ctr, !!d.w);
      return Object.assign({}, p.m, { member: d.member, name: mem.name || d.name || "", tab, kid: d.kid }, d.to ? { to: d.to, toTab: d.toTab || null } : {});
    }

    return {
      gcOpts: () => gcCache, gcState: () => gcSt(),
      spaceId, ch, refresh, genesis, add, setRole, transfer, remove, rotate, checkpoint, maintain, linkWrap, linkMade, invites, autoAdded: () => (M("autoAdded", []) || []).slice(), takeInvite, codec,
      sealComment, postComment, openComment, applyComment, pullComments, sealLive, openLive, sealBox, openBox, sealFile, openFile,
      roster: () => roster, epoch: () => epochNow(), flags: () => Object.assign({}, flags()), clearStale: () => setFlags({ stale: [] }), hasKey: ep => raws.has(ep == null ? epochNow() : ep), channel: chan, me: ident,
      test: T,
    };
  }

  /* ---------- the app side (js/spaces/spaces.js hands in its internals; loaded with this file, so personal use pays nothing) ---------- */
  /** js/spaces/spaces.js glue for e2e spaces: handle(wsId), cached(wsId), forget(wsId), pubKeys(), join(wsId, link, node),
      prepare(wsId), snap(wsId, client, x, ro, h), after(wsId), maintain(wsId, view), act(wsId, what, a, b),
      comments(wsId, coll, id, ops, prev), seal(wsId, msg, tab), open(wsId, d). X: {meta, plain, own, get, api, call, httpErr,
      roleOf, rank, RANK, canEdit, patchSpace, stateOf, applySpace, applyPlan, refresh, schedule, sync, reseal, toastOnce, SP, myName, TS,
      T, Store, DS, SM, Identity, Sync, Roster}. */
  function app(X) {
    const { meta, plain: isPlain, own: hasOwn, get, api, call, httpErr, roleOf, rank, RANK, canEdit, patchSpace, stateOf, applySpace, applyPlan, refresh, toastOnce, SP, myName, TS, T, Store } = X;
    const plain = isPlain, own = hasOwn, sync = X.sync;
    const e2eH = new Map();
    /** This space's E2E state in device meta "ws:<id>:e2e" (genesis, channel state, counters, link-invite wraps). */
    const e2eMeta = wsId => { const k = "ws:" + wsId + ":e2e"; const cur = () => { const o = meta().get(k, null); return plain(o) ? o : {}; }; return { get: (x, d) => (own(cur(), x) ? cur()[x] : d), set: (x, v) => { const o = Object.assign({}, cur()); if (v === undefined) delete o[x]; else o[x] = v; meta().set(k, o); } }; };
    async function e2eOf(wsId) {
      const s = get(wsId); if (!s || !s.e2e) return null;
      const cur = e2eH.get(wsId); if (cur && cur.memberId === s.memberId) return cur.h;
      const h = create({ spaceId: s.spaceId, memberId: s.memberId, node: s.node, genesis: s.genesis, identity: X.Identity, api: (m, p, b) => api(wsId, m, p, b), meta: e2eMeta(wsId), role: () => roleOf(wsId), Sync: X.Sync, Roster: X.Roster,
        localRec: (coll, id) => { const r = Store.get(coll, id); return r && r.workspaceId === wsId ? r : null; },
        memberOfKid: kid => { const m = ((get(wsId) || {}).members || []).find(x => x.kid === kid); return m ? m.id : null; }, // R13-04: this device's copy of a comment item that does not verify
        floor: ms => { // red team R16-06: the space's HLC clock never stamps below a coverage this device stated (lib/hlc.js create floor)
          const h = ms.toString(36).padStart(9, "0") + "0000" + s.node, k = "ws:" + wsId + ":hlcFloor"; const C = typeof TrellisCrdt === "object" ? TrellisCrdt : null, clk = C && isFn(C.clockOf) ? C.clockOf(wsId) : null;
          if (clk) clk.recv(h, ms); if (String(meta().get(k, "") || "") < h) meta().set(k, h);
        } });
      e2eH.set(wsId, { h, memberId: s.memberId }); return h;
    }
    /** Before joining an e2e space: this device's public keys; for a link invite, the space key opened from the link (k_inv)
        and the proof that this device holds it (admins' devices let it in only with that proof). */
    async function e2eJoin(wsId, j, node) {
      const me = await X.Identity.get();
      meta().set("ws:" + wsId + ":e2e", { genesis: j.genesis });
      const out = { signPub: me.signPub, dhPub: me.dhPub };
      if (j.kinv) {
        const pv = await call(j.host, "POST", "/v1/join", { body: { spaceId: j.spaceId, secret: j.secret, preview: true } });
        const w = pv && pv.wrap;
        // the server names the wrap (epoch, role, tag) and gives it only to the join: the proof needs no more than that
        if (w && Number.isSafeInteger(w.epoch) && ROLE_RE.test(String(w.role)) && /^[A-Za-z0-9_-]{22}$/.test(String(w.tag))) {
          if (pv.role !== w.role) throw ERR("bad_wrap", "The server states another role than the invite's: it was not used.");
          joining.set(wsId, { epoch: w.epoch, role: w.role, tag: w.tag });
          out.proof = await joinProof(j.spaceId, w.epoch, await proofKey(j.kinv), me.kid, w.tag, w.role);
        } else if (pv && typeof pv.keyWrap === "string") { // a server from before that change hands the wrap to the preview
          out.proof = (await joinHandle(wsId, j, node).takeInvite(pv.keyWrap, j.kinv, pv.role)).proof || undefined;
        }
      }
      return out;
    }
    const joining = new Map(); // wsId → the wrap the preview named, until the join's answer brings it
    const joinHandle = (wsId, j, node) => create({ spaceId: j.spaceId, memberId: null, node, genesis: j.genesis, identity: X.Identity, api: () => Promise.reject(httpErr(401, null)), meta: e2eMeta(wsId), role: () => null, Sync: X.Sync, Roster: X.Roster });
    /** After the join (r: its answer): open the key wrap it brought with the link's k_inv and keep the key. It must be the
        wrap the preview named (same tag, epoch and role), or nothing is kept. */
    async function e2eJoined(wsId, j, node, r) {
      const want = joining.get(wsId); joining.delete(wsId);
      if (want && r && typeof r.keyWrap === "string") await joinHandle(wsId, j, node).takeInvite(r.keyWrap, j.kinv, want.role, want);
    }
    /** R13-10: the space's stale-epoch warnings for its record (js/spaces/spaces-ui.js shows them). */
    const warnOf = (h, st) => { const f = h.flags(); return { e2eStale: Array.isArray(f.stale) && f.stale.length ? f.stale.length : undefined, e2eNewer: st && f.newer > st.epoch ? f.newer : undefined, e2eUpdate: f.update ? true : undefined }; };
    /** Read the roster and keys; → true when this device may not write yet (its role, or its key not in the roster). */
    async function e2ePrepare(wsId) {
      const h = await e2eOf(wsId); const st = await h.refresh(true); const me = await h.me();
      const role = st.role(me.kid);
      patchSpace(wsId, Object.assign({ e2eWaiting: !role || !h.hasKey() ? true : undefined, fp: me.kid }, warnOf(h, st)));
      return rank(roleOf(wsId)) < RANK.editor || !(role === "owner" || role === "admin" || role === "editor") || !h.hasKey();
    }
    /** The sealed snapshot exchange of an e2e space (js/sync/sync-delta.js env.encSnapshot): this space's records only. */
    async function e2eSnap(wsId, client, x, ro, h) {
      const s = get(wsId); const m = meta(); const vm = X.DS.wsMeta(m, wsId); const now = Date.now();
      const local = X.SM.buildSnapshotFrom(stateOf(wsId), Object.assign(vm.all(), { deviceId: TS().deviceId(), deviceName: myName(), syncGroups: { off: X.SM.SYNC_KEYS.slice() } }), now);
      ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => vm.set(k, local.meta[k]));
      const snap = local.snapshot; snap.settings = {}; snap.settingsMeta = {}; snap.settingsTombstones = {};
      const probe = async () => { try { const p = await client.delta({ v: 1, enc: true, node: s.node }); const j = p && p.json ? p.json : p; return j && j.epoch; } catch (e) { return null; } };
      const r = await runSnapshot(X.Sync, { client, local: snap, opts: x, codec: h.codec({ readOnly: ro }), readOnly: ro, probe, reseal: rank(roleOf(wsId)) >= RANK.admin });
      const plan = X.SM.planApply(stateOf(wsId), r.merged, { base: snap, skip: X.SM.SYNC_KEYS.slice() });
      applyPlan(wsId, plan);
      vm.set("tombstones", Object.assign({}, (r.merged && r.merged.tombstones) || {}));
      return r;
    }
    /** After a sync: the sealed comment operations, each applied only to its signer's own comments (an editor's device
        writes the result, so it travels in its next batch; a reader's device takes it as it is). */
    async function e2eAfter(wsId) {
      const h = await e2eOf(wsId); if (!h) return;
      const wn = warnOf(h, h.roster()); patchSpace(wsId, wn); // R13-10: stale-epoch warnings, shown on the space's screen (and once as a toast)
      if (wn.e2eStale) toastOnce(SP("e2eStaleWarn", "A member's device wrote under the space's previous key without having seen the latest change to the member list: someone removed may be able to read what it wrote. If this keeps happening, the server may be showing that member an old member list."));
      e2eSweep(wsId, h);
      const kidMap = kid => { const m = ((get(wsId) || {}).members || []).find(x => x.kid === kid); return m ? m.id : null; };
      const list = await h.pullComments(kidMap);
      const me = await h.me(); const r = h.roster(); const ed = !!r && ["owner", "admin", "editor"].includes(r.role(me.kid)) && canEdit(wsId);
      for (const o of list) {
        const rec = Store.get(o.coll, o.id); if (!rec || rec.workspaceId !== wsId) continue;
        const next = h.applyComment(rec, o); if (!next) continue;
        const out = Object.assign({}, rec, { comments: next });
        if (ed) Store.put(o.coll, out); else applySpace(wsId, [{ coll: o.coll, rec: out }]);
      }
    }
    /** Step P5: the space's records lose the tombstones under the watermark (a remote apply: nothing logged; every member
        collects the same ones, and the next sealed snapshot compacts them out of the relay). */
    function e2eSweep(wsId, h) {
      const g = h.gcOpts(); if (!g || !g.gc) return 0; const ops = [];
      ["tasks", "projects", "pages"].forEach(c => Object.values(Store.all(c) || {}).forEach(r => { if (!r || r.workspaceId !== wsId || !r._clk) return; const r2 = X.SM.gcRecord(r, g.gc); if (r2 !== r) ops.push({ coll: c, rec: r2 }); }));
      if (ops.length) applySpace(wsId, ops);
      return ops.length;
    }
    /** Admin upkeep (js/spaces/spaces-e2e.js maintain): proven link members in; a rotation after someone left, then the snapshot is
        sealed again under the new key. */
    async function e2eMaintain(wsId, view) {
      if (T.e2eBusy) return; T.e2eBusy = true;
      // failures in a row (a {fail} entry or a throw) are counted on the space (upkeepFails, 0 after a clean run); the
      // members screen warns from the second one on (js/spaces/spaces-ui.js)
      const fails = n => X.patchSpace(wsId, { upkeepFails: n ? (Number((get(wsId) || {}).upkeepFails) || 0) + 1 : 0 });
      try { const h = await e2eOf(wsId); if (!h) return; const done = await h.maintain(view); fails(done.some(d => d.fail)); if (done.some(d => d.rotate)) X.reseal(wsId); if (done.some(d => d.add)) setTimeout(() => { refresh(wsId).catch(() => {}); }, 0); }
      catch (e) { fails(1); throw e; }
      finally { T.e2eBusy = false; }
    }
    /** Members screens (js/spaces/spaces-ui.js): signed roster operations instead of the plain management routes. */
    async function e2eAct(wsId, what, a, b) {
      const h = await e2eOf(wsId); if (!h) throw httpErr(409, { code: "not_e2e" });
      let r;
      if (what === "approve") r = await h.add(a, a.role);
      else if (what === "role") r = await h.setRole(a, b);
      else if (what === "remove") { r = await h.remove(a); X.reseal(wsId); }
      else if (what === "leave") r = await h.remove((await h.me()).kid);
      else if (what === "transfer") r = await h.transfer(a);
      else if (what === "link") return h.linkWrap(a || {});
      else if (what === "linkMade") return h.linkMade(a, b);
      else if (what === "members") return e2eMembers(wsId, h);
      return r;
    }
    /** The members screen of an e2e space from the VERIFIED roster (red team R13-09): every row is a roster key (kid, the
        name and role the roster gives, its fingerprint); the server's list only joins a kid to a member id and a display
        name. Management acts on the kid of the row. → {me, myRole, members: [{kid, name, role, mid, self}], waiting:
        [server members not in the roster yet, e.g. link joiners], auto: [link joiners this device let in]}. */
    async function e2eMembers(wsId, h) {
      const st = await h.refresh(); const me = (await h.me()).kid; const srv = (get(wsId) || {}).members || [];
      const byKid = new Map(srv.filter(x => x && typeof x.kid === "string").map(x => [x.kid, x]));
      const members = [];
      for (const [kid, m] of st.members) {
        if (m.status !== "active") continue;
        const sm = byKid.get(kid);
        members.push({ kid, role: m.role, name: String(m.name || (sm && sm.name) || "").slice(0, 80), mid: sm ? sm.id : null, self: kid === me });
      }
      const waiting = srv.filter(x => x && typeof x.kid === "string" && !st.members.has(x.kid)).map(x => ({ kid: x.kid, name: x.name, role: x.role, mid: x.id, signPub: x.signPub, dhPub: x.dhPub, nodes: x.nodes }));
      return { me, myRole: st.role(me), members, waiting, auto: h.autoAdded().filter(x => st.isActive(x.kid)) };
    }
    /** A commenter's comment changes in an e2e space: signed sealed operations (js/spaces/spaces-e2e.js postComment). */
    function sendCommentsE2E(wsId, coll, id, ops, prevList) {
      const P = new Map((Array.isArray(prevList) ? prevList : []).filter(c => c && c.id).map(c => [c.id, c]));
      T.commentQ = (T.commentQ || Promise.resolve()).then(async () => {
        const h = await e2eOf(wsId); const now = Date.now();
        for (const o of ops) {
          const c = o.comment; let item;
          if (o.op === "add") item = Object.assign({ at: now }, c);
          else if (o.op === "edit") { const p = P.get(c.id); if (!p) continue; item = Object.assign({}, p, c.text !== undefined ? { text: c.text, editedAt: now } : {}, c.resolved !== undefined ? (c.resolved ? { resolved: true, resolvedAt: now } : { resolved: false }) : {}); if (!item.resolved) delete item.resolvedAt; }
          else item = { id: c.id };
          try { await h.postComment({ coll, id, op: o.op === "delete" ? "del" : "put", item }); } catch (e) { toastOnce(SP("cmFail", "The comment was not saved: {error}", { error: String((e && e.message) || e) })); }
        }
        await sync(wsId).catch(() => {});
      });
      return T.commentQ;
    }
    /* WS4 G9: a plain space becomes end-to-end encrypted (server: src/space-convert.js). The device's per-space sync state
       starts over: the server's plain copy, delta log and graves are gone. */
    const cvPath = (wsId, sub) => "/v1/spaces/" + encodeURIComponent(get(wsId).spaceId) + sub;
    function cvReset(wsId) { e2eH.delete(wsId); T.engines.delete(wsId); meta().set("ws:" + wsId + ":e2e", undefined); meta().set("ws:" + wsId + ":deltaSync", undefined); }
    /** The owner's device: preview (what stands in the way or goes) or convert, then the signed genesis and a sealed upload. */
    async function convert(wsId, preview) {
      const s = get(wsId); if (!s || s.e2e || s.role !== "owner") throw httpErr(409, { code: "not_owner" });
      if (preview) return api(wsId, "POST", cvPath(wsId, "/convert"), { preview: true });
      const me = await X.Identity.get();
      const r = await api(wsId, "POST", cvPath(wsId, "/convert"), { signPub: me.signPub, dhPub: me.dhPub });
      cvReset(wsId); patchSpace(wsId, { e2e: true, genesis: undefined });
      const h = await e2eOf(wsId); patchSpace(wsId, { genesis: await h.genesis(s.name) }); // epoch 1's key, wrapped to this device
      X.reseal(wsId); // the next sync uploads the whole library sealed
      return r;
    }
    /** A member's device sees the space turned encrypted (js/spaces/spaces.js refresh): it pins the genesis the server shows
        (first use: the owner's fingerprint is shown to compare), registers its keys and waits to be let into the roster. Its own
        record decides from here on: the server can never turn it back to plain (R13-08). */
    async function converted(wsId, v) {
      const s = get(wsId); if (!s || s.e2e || T.cvBusy) return; T.cvBusy = true;
      try {
        const ro = await api(wsId, "GET", cvPath(wsId, "/roster")); const gid = ro && typeof ro.genesis === "string" ? ro.genesis : null;
        const owner = (Array.isArray(v.members) ? v.members : []).find(m => m && m.role === "owner");
        let g = null; try { g = gid ? X.Roster.parseOp((ro.ops || []).find(o => o && o.id === gid)) : null; } catch (e) { g = null; }
        if (!g || !owner || g.by !== owner.kid || g.op.type !== "genesis") return; // not started yet (or not the owner's): next refresh
        cvReset(wsId); meta().set("ws:" + wsId + ":e2e", { genesis: gid });
        patchSpace(wsId, { e2e: true, genesis: gid });
        const me = await X.Identity.get();
        try { await api(wsId, "POST", cvPath(wsId, "/keys"), { signPub: me.signPub, dhPub: me.dhPub }); } catch (e) { if (e.status !== 409) throw e; }
        const fp = String(owner.kid).match(/.{1,5}/g).join(" "); // (js/spaces/spaces-ui.js fpText)
        toastOnce(LX("spx.now", "{name} is now end-to-end encrypted. The owner lets this device in; compare their fingerprint: {fp}", { name: s.name, fp }));
        refresh(wsId).catch(() => {});
      } finally { T.cvBusy = false; }
    }
    return {
      handle: e2eOf, cached: wsId => e2eH.get(wsId) || null, forget: wsId => { e2eH.delete(wsId); },
      pubKeys: async () => { const me = await X.Identity.get(); return { signPub: me.signPub, dhPub: me.dhPub }; },
      convert, converted, // WS4 G9
      join: e2eJoin, joined: e2eJoined, prepare: e2ePrepare, snap: e2eSnap, after: e2eAfter, maintain: e2eMaintain, act: e2eAct, comments: sendCommentsE2E,
      seal: (wsId, msg, tab) => e2eOf(wsId).then(h => h.sealLive(msg, tab)), open: (wsId, d) => e2eOf(wsId).then(h => h.openLive(d)),
      sealBox: (wsId, k, p, to) => e2eOf(wsId).then(h => h.sealBox(k, p, to)), openBox: (wsId, entry, k, seen) => e2eOf(wsId).then(h => h.openBox(entry, k, seen)), // round "collab": chat and notices
    };
  }

  return { create, app, runSnapshot, inviteWrap, openInviteWrap, inviteTag, joinProof, proofKey, keyAad, encryptSnap4, decryptSnap4 };
})();
if (typeof module === "object" && module) module.exports = TrellisSpacesE2E;
