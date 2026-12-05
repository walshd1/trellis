/* Trellis direct sync between devices, the device side (docs/P2P-MULTIUSER-PLAN.md 1.5 and step P4; CONTRACT.md "Peer
 * sync"). Loaded on demand by js/spaces/p2p.js (never at start-up, and only with the Labs switch on); the screens are js/spaces/p2p-ui.js.
 *
 * A group is one person's devices: a signed roster (lib/roster.js, kind "p2p") started by the group's admin key, a random
 * group key K_g per epoch, and js/spaces/peer-sync.js running sessions over WebRTC data channels (js/spaces/peer-rtc.js).
 *   - Create: gid (128 random bits), K_g for epoch 1, an admin key pair (ECDSA P-256) separate from every device key; the
 *     roster genesis is signed by the admin key, then add{this device, role "device", its HLC node, K_g wrapped to its ECDH
 *     key}. The admin private key is sealed under a recovery code shown once (128 random bits + an 8-bit check, 28 base32
 *     characters; PBKDF2-SHA256 310,000 iterations → AES-256-GCM, associated data = gid and the admin kid): device meta
 *     p2p.adminWrap, handed to every paired device, useless without the code. "Remember the admin key on this device"
 *     (chosen at creation, off by default, red team R15-05; or when the code is typed) keeps the admin key
 *     non-extractable in IndexedDB ("trellis-identity", record "p2p-admin:<gid>"); otherwise it lives in memory until the
 *     page closes. The admin key is the roster's genesis key: it can be neither rotated nor removed (no other key removes
 *     it), so a device that remembers it can pair and remove devices for as long as the group exists.
 *   - Pair (needs the admin key): the admin's device shows a pairing offer (gid, a 128-bit pairing secret, the genesis id,
 *     its own kid, its WebRTC offer); the new device answers; a session in "psk" mode (lib/peer-proto.js) authenticates both
 *     ends by the secret; the joiner sends PAIR {gid, node, name}; the admin's screen shows the joiner's fingerprint and the
 *     person confirms; the admin key signs add{kid, keys, role "device", nodes [node], wrap} and the roster goes over
 *     (ROSTER), then PAIR {ok, adminWrap}; the joiner checks the roster from the genesis named in the offer (its own entry,
 *     the offering device active with the keys the handshake proved, a key wrap for it), shows the other device's
 *     fingerprint for the person to confirm, and only then keeps the group. A sync session follows on the same connection.
 *   - Sync: either device shows a sync offer, the other answers; the session runs in "known" mode (both keys pinned in the
 *     roster as active, never anything a peer says about itself). While a session is open, local changes, records taken in
 *     from another session and roster changes are pushed within a second or two (conn.sync()).
 *   - Revoke (needs the admin key): signed remove{kid, cutoff: for each of its nodes the chain point {seq, iv, h} of its last
 *     batch this device applied} then rotate{epoch + 1, K_g' wrapped to every remaining device}; sessions with the removed
 *     device close; peers learn both ops by ROSTER gossip and refuse the removed key's sessions and its batches past the
 *     cutoff, even when another device forwards them (lib/peer-proto.js verify4, js/sync/sync.js Keyring open).
 * Keys: K_g is held raw in memory only (to wrap it for a new device) and in the channel's Keyring as non-extractable keys;
 * every start reads it again from the roster's wraps to this device's key (js/spaces/identity.js unwrap, associated data
 * ["trellis-p2p-key", gid, epoch, kid]). Persistent state: device meta "p2p" {on, gid, genesis, name, adminKid, adminWrap,
 * stun, auto}, "p2pRing" (the channel's Keyring state), "p2pSync" (js/spaces/peer-sync.js); IndexedDB database "trellis-peer" (stores
 * "roster": ops by id, "batches": envelopes by "<node>:<seq>"), so a restarted device still serves every batch it holds.
 *
 *   TrellisP2PApp.start() → app; TrellisP2PApp.current → the started app
 *   app: {conf, group(), create(name) → {code}, pairOffer() → text, syncOffer() → text, answer(text) → text, accept(text),
 *     cancel(), ask (the pending confirmation {kind, fp, name} or null), reply(ok), revoke(kid), unlockAdmin(code, remember),
 *     (create(name, {rememberAdmin}): the admin key is kept on the device only when asked, R15-05)
 *     hasAdmin(), devices(), sessions(), status(), statusLine(), leave(), on(fn) → off, setStun(url), nudge(), test,
 *     signal (step P6, js/spaces/p2p-signal.js: automatic connections; device meta p2p.auto),
 *     lan (step P7a, js/spaces/p2p-lan.js: the local network in the apps; device meta p2p.lan)} */
"use strict";
const TrellisP2PApp = (() => {
  const PS = TrellisPeerSync, P = TrellisPeerProto, R = TrellisRoster, ID = TrellisIdentity, RTC = TrellisPeerRtc, TS = TrellisSync;
  const meta = () => TrellisStorage.meta;
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const own = (o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const ERR = (code, message) => ({ code, message });
  const T = (k, fb, v) => LX("p2p." + k, fb, v);
  const subtle = () => crypto.subtle;
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  const ITER = 310000, ASK_MS = 300000, NEXT_MS = 60000, NUDGE_MS = 3000, CP_AT = 1000; // CP_AT: roster size at which the admin key checkpoints (R15-03)
  const IV_RE = /^[A-Za-z0-9+/]{16}$/;
  const SIGN = { name: "ECDSA", namedCurve: "P-256" }, SIGALG = { name: "ECDSA", hash: "SHA-256" };
  const keyAad = (gid, epoch, kid) => JSON.stringify(["trellis-p2p-key", gid, epoch, kid]);
  const adminAad = (gid, kid) => new TextEncoder().encode("trellis-p2p-admin\n" + gid + "\n" + kid);
  const conf = () => { const c = meta().get("p2p", null); return plain(c) ? c : { on: false }; };
  const saveConf = patch => meta().set("p2p", Object.assign({}, conf(), patch));
  const deviceName = () => String(meta().get("deviceName", "") || (S.settings && S.settings.myName) || "").slice(0, 64);
  const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; p.forEach(x => { o.set(x, i); i += x.length; }); return o; };
  const B32U = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  /* ---------- the recovery code and the sealed admin key ---------- */
  function b32(u) { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32U[(val >>> (bits - 5)) & 31]; bits -= 5; } val &= (1 << bits) - 1; } if (bits) out += B32U[(val << (5 - bits)) & 31]; return out; }
  /** A new admin recovery code: 16 random bytes plus one check byte (the first byte of their SHA-256), as base32 in
   * groups of four; returns {secret, text}. */
  async function newCode() { const r = rand(16); const h = new Uint8Array(await subtle().digest("SHA-256", r)); const t = b32(cat(r, h.subarray(0, 1))); return { secret: r, text: t.match(/.{1,4}/g).join("-") }; }
  /** The 16 secret bytes of a typed recovery code (its check byte must match). */
  async function codeSecret(text) {
    if (String(text || "").trim().split(/\s+/).length >= 12) { // the same 16 bytes as 12 recovery words (js/security/recovery-phrase.js, FULL-ANYTYPE 103)
      const RP = globalThis.RecoveryPhrase || (await lzJS("security/recovery-phrase"), globalThis.RecoveryPhrase);
      try { return await RP.wordsToBytes(text); } catch (e) { throw ERR("bad_code", e.message); }
    }
    const t = String(text || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    if (t.length !== 28) throw ERR("bad_code", T("badCode", "That recovery code is not complete."));
    const out = new Uint8Array(17); let bits = 0, val = 0, o = 0;
    for (const ch of t) { val = (val << 5) | B32U.indexOf(ch); bits += 5; if (bits >= 8 && o < 17) { out[o++] = (val >>> (bits - 8)) & 255; bits -= 8; } val &= (1 << bits) - 1; }
    const sec = out.slice(0, 16); const h = new Uint8Array(await subtle().digest("SHA-256", sec));
    if (h[0] !== out[16]) throw ERR("bad_code", T("badCode", "That recovery code is not complete."));
    return sec;
  }
  const b64u = RTC.b64u, fromB64u = RTC.fromB64u;
  /** The AES-GCM key that seals the admin key under a recovery code's secret: PBKDF2-SHA256 (ITER iterations) with
   * salt. */
  async function codeKey(secret, salt) {
    const base = await subtle().importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  /** Seal the admin private key (PKCS#8) under the recovery code: "a1.<salt>.<iv>.<ciphertext>", AES-GCM with the group
   * id and admin kid as associated data. */
  async function sealAdmin(pkcs8, secret, gid, kid) {
    const salt = rand(16), iv = rand(12); const k = await codeKey(secret, salt);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: adminAad(gid, kid) }, k, pkcs8));
    return ["a1", b64u(salt), b64u(iv), b64u(ct)].join(".");
  }
  /** Open a sealed admin key (sealAdmin's format) with the recovery code's secret. Throws no_admin for a missing or
   * malformed wrap and bad_code when the code does not open it. */
  async function openAdmin(wrap, secret, gid, kid) {
    const p = String(wrap || "").split("."); if (p.length !== 4 || p[0] !== "a1") throw ERR("no_admin", T("noAdminWrap", "This device has no sealed admin key for the group."));
    const k = await codeKey(secret, fromB64u(p[1]));
    try { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: fromB64u(p[2]), additionalData: adminAad(gid, kid) }, k, fromB64u(p[3]))); }
    catch (e) { throw ERR("bad_code", T("wrongCode", "That recovery code does not open this group's admin key.")); }
  }

  /* ---------- IndexedDB "trellis-peer" (memory when there is none) ---------- */
  function peerDb(name = "trellis-peer") {
    const idb = typeof indexedDB === "object" && indexedDB ? indexedDB : null;
    const mem = { roster: new Map(), batches: new Map() };
    let dbP = null;
    const db = () => dbP || (dbP = new Promise((res, rej) => { const r = idb.open(name, 1); r.onupgradeneeded = () => { ["roster", "batches"].forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    let q = Promise.resolve();
    const tx = (store, mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction(store, mode); const rq = fn(t.objectStore(store)); let out; if (rq) rq.onsuccess = () => { out = rq.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
    const write = (store, fn) => { if (!idb) return Promise.resolve(); q = q.then(() => tx(store, "readwrite", fn)).catch(() => {}); return q; };
    return {
      all: store => (idb ? tx(store, "readonly", s => s.getAll()).catch(() => []) : Promise.resolve([...mem[store].values()])),
      put: (store, key, val) => { if (!idb) { mem[store].set(key, val); return Promise.resolve(); } return write(store, s => s.put(val, key)); },
      del: (store, key) => { if (!idb) { mem[store].delete(key); return Promise.resolve(); } return write(store, s => s.delete(key)); },
      clear: () => { mem.roster.clear(); mem.batches.clear(); if (!idb) return Promise.resolve(); return write("roster", s => s.clear()).then(() => write("batches", s => s.clear())); },
      flush: () => q,
    };
  }

  /** Start (or return) the direct-sync app for this device: opens the group from device meta and IndexedDB and returns
   * the app handle (status, devices, create / pair / join / remove, ask, nudge, on(listener) …; see the header).
   * app.ready resolves once the group is open, also after an error (kept as lastErr). */
  function start() {
    if (api.current) return api.current;
    const listeners = new Set();
    const emit = () => { listeners.forEach(f => { try { f(); } catch (e) { /* a closed screen */ } }); try { if (S.ready) scheduleRender(); } catch (e) { /* no view */ } };
    const db = peerDb();
    const X = { test: { hooks: {} } };
    let G = null; // the open group: {gid, ch, roster, ring, ps, raws, keys}
    let me = null, ident = null, admin = null, pending = null, ask = null, lastErr = null, nudgeT = null, tick = null;
    const conns = new Map(); let nextId = 1;
    async function identity() {
      if (ident) return ident;
      me = await ID.get(); const s = await ID.signer();
      ident = { kid: me.kid, signPub: me.signPub, dhPub: me.dhPub, sign: s.sign }; return ident;
    }
    let hlcN = 0;
    const hlc = () => Math.floor(Date.now()).toString(36).padStart(9, "0").slice(-9) + (++hlcN % 1679616).toString(36).padStart(4, "0") + String(TrellisCrdt.node || "p2p").slice(0, 16);
    const syncProv = () => { const id = (meta().get("sync", {}) || {}).provider; if (!id) return null; const list = typeof TrellisSync === "object" && Array.isArray(TrellisSync.providers) ? TrellisSync.providers : []; return list.find(p => p.id === id) || { id }; };
    const iceOpts = () => { const u = String(conf().stun || "").trim(); return u ? { iceServers: [{ urls: u }] } : {}; };

    /* ---------- the group ---------- */
    async function takeKeys() {
      const s = await G.roster.build(); const id = await identity();
      for (const [ep, m] of s.wraps) {
        if (G.raws.has(ep) || !m.has(id.kid)) continue;
        try { const raw = await ID.unwrap(m.get(id.kid), keyAad(G.gid, ep, id.kid)); G.raws.set(ep, raw); await G.ring.channel(G.ch).setKey(ep, raw); G.keys.set(ep, await subtle().importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])); }
        catch (e) { /* a wrap that does not open with this device's key: no key for that epoch */ }
      }
      return s;
    }
    async function addOps(ops) { const r = await (G.roster.addSettled ? G.roster.addSettled(ops) : G.roster.add(ops)); for (const id of r.added) { const op = G.roster.ops().find(o => o.id === id); if (op) await db.put("roster", id, op); } if (r.added.length) { await pruneRoster(); if (G.ps) G.ps.rosterChanged(); } return r; }
    /** Red team R15-03: what a checkpoint in use makes useless goes from the roster and from storage. */
    async function pruneRoster() { for (const id of await G.roster.prune()) await db.del("roster", id); }
    /** Red team R15-03: with the admin key at hand, a roster past CP_AT ops gets a checkpoint (a signed snapshot on every head). */
    async function maybeCheckpoint() {
      if (!G || G.roster.size < CP_AT || !(await loadAdmin())) return false;
      const b = await G.roster.checkpointBody();
      const cp = await R.signOp({ ch: G.ch, parents: b.parents, at: G.roster.atFor(b.parents, hlc()), op: b.op }, adminSigner());
      return (await addOps([cp])).added.length > 0;
    }
    async function openGroup() {
      const c = conf(); if (!c.gid || !c.genesis) return null;
      const id = await identity();
      const ch = "p2p:" + c.gid;
      const roster = R.create(ch, { genesis: c.genesis });
      // red team R15-01: ops stored before they were verified on arrival (unsigned junk a paired device passed on) are dropped
      const held = (await db.all("roster")).slice(0, R.LIMITS.MAX_OPS + R.LIMITS.RESERVE); await roster.add(held);
      const kept = new Set(roster.ops().map(o => o.id));
      for (const op of held) if (op && typeof op.id === "string" && !kept.has(op.id)) await db.del("roster", op.id);
      const ring = TS.Keyring({ ch: meta().get("p2pRing", undefined) || undefined, onState: st => meta().set("p2pRing", st.ch || {}) });
      G = { gid: c.gid, ch, roster, ring, raws: new Map(), keys: new Map(), ps: null };
      for (const id of await roster.prune()) await db.del("roster", id); // (R15-03)
      if ((await roster.build()).diverged) lastErr = "roster_diverged"; // (refused by every session's checks; shown on the screen)
      await takeKeys();
      const batches = PS.memoryBatches({ onPut: e => { db.put("batches", e.node + ":" + e.seq, e); }, onDel: (n, s) => { db.del("batches", n + ":" + s); } });
      batches.load(await db.all("batches"));
      const SPC = () => (typeof TrellisSpaces === "object" && TrellisSpaces.any() ? TrellisSpaces : null);
      G.ps = PS.create({ ch, gid: c.gid, store: Store, oplog: TrellisCrdt.oplog, meta: meta(), node: TrellisCrdt.node, identity: id, ring, roster, batches,
        key: async ep => G.keys.get(ep) || null,
        buildSnapshot: () => buildSnapshot(),
        mergeSnapshot: snap => { const local = buildSnapshot(); const merged = TrellisSyncMerge.mergeSnapshots(local, Object.assign({ format: "trellis-sync", version: 1 }, snap), { now: Date.now() }).snapshot; Store.withOrigin("remote", () => applySnapshot(merged, local)); },
        applyRemote: ops => { Store.withOrigin("remote", () => Store.applyRemote(ops)); emit(); },
        settings: () => syncLiveState().settings, skip: () => TS.skippedKeys(meta().get("syncGroups", null)),
        keep: (cl, rid) => { const sp = SPC(); return !sp || !sp.isSpaceRec(Store.get(cl, rid)); },
        onApplied: keys => { try { syncChannelsFeed("p2p", keys); } catch (e) { /* no other channel */ } nudgeSoon(); },
        // step P5 (docs/P2P-MULTIUSER-PLAN.md 1.6): this device collects tombstones under the group watermark only while
        // direct sync is its only channel (with a sync provider it bridges the library elsewhere and keeps them); a file
        // provider's folder holds devices that state nothing (legacy participants): its last run freezes the watermark
        gc: () => !syncProv(), legacyAt: () => { const p = syncProv(); return p && !p.deltaClient ? Number((meta().get("sync", {}) || {}).lastSyncAt) || Date.now() : 0; },
        onSig: (m, from) => (app.signal ? app.signal.onSig(m, from) : null), // step P6: relayed signalling (js/spaces/p2p-signal.js)
        onRoster: async added => { for (const rid of added) { const op = roster.ops().find(o => o.id === rid); if (op) await db.put("roster", rid, op); } await pruneRoster(); await takeKeys(); setTimeout(afterRoster, 0); },
      });
      syncRegisterChannel("p2p", { cursor: () => G.ps.cursor(), markFull: keys => G.ps.markFull(keys), enabled: () => !!G, run: async () => { await G.ps.produce(); nudgeAll(); return status(); } });
      if (app.lan) app.lan.resume(); // step P7a: the local network, when its switch is on (a group created or joined now, or at start)
      return G;
    }
    /** After a roster change: sessions with keys that are no longer active close; the others carry the change on. */
    async function afterRoster() {
      if (!G) return; const s = await G.roster.build();
      if (s.diverged) { lastErr = "roster_diverged"; emit(); return; } // R15 (info): a roster that does not settle is not acted on
      conns.forEach(c => { const pk = c.conn.session && c.conn.session.peer && c.conn.session.peer.kid; if (pk && !s.isActive(pk)) c.conn.close("revoked"); });
      nudgeAll(); emit();
    }
    const nudgeAll = () => { conns.forEach(c => { if (c.conn.sync) c.conn.sync(); }); };
    const nudgeSoon = () => { if (nudgeT) return; nudgeT = setTimeout(() => { nudgeT = null; nudgeAll(); }, 600); };
    Store.on("change", cs => { if (!G || !conns.size || Store.from(cs, "remote")) return; nudgeSoon(); });

    /** Create a group with this device in it; opts.rememberAdmin keeps the admin key on this device (off by default, red
        team R15-05: else it lives in memory until the page closes). → {code} (the recovery code, shown once). */
    async function create(name, opts = {}) {
      if (conf().gid) throw ERR("in_group", T("inGroup", "This device is already in a direct-sync group."));
      const id = await identity(); const gid = b64u(rand(16)); const ch = "p2p:" + gid; const raw = rand(32);
      const kp = await subtle().generateKey(SIGN, true, ["sign", "verify"]);
      const spki = new Uint8Array(await subtle().exportKey("spki", kp.publicKey)); const adminPub = P.toB64(spki);
      const adminKid = await ID.fingerprint(adminPub);
      const pkcs8 = new Uint8Array(await subtle().exportKey("pkcs8", kp.privateKey));
      const code = await newCode(); const adminWrap = await sealAdmin(pkcs8, code.secret, gid, adminKid);
      const priv = await subtle().importKey("pkcs8", pkcs8, SIGN, false, ["sign"]); pkcs8.fill(0);
      admin = { gid, kid: adminKid, key: priv };
      const sg = adminSigner();
      const gen = await R.signOp({ ch, parents: [], at: hlc(), op: { type: "genesis", admin: adminKid, signPub: adminPub, name: String(name || "").slice(0, 128), kind: "p2p" } }, sg);
      const add = await R.signOp({ ch, parents: [gen.id], at: R.atAfter(hlc(), [gen.at]), op: { type: "add", kid: id.kid, signPub: id.signPub, dhPub: id.dhPub, role: "device", nodes: [TrellisCrdt.node], name: deviceName() || undefined, wrap: await ID.wrapFor(id.dhPub, raw, keyAad(gid, 1, id.kid)) } }, sg);
      await db.clear();
      saveConf({ on: true, gid, genesis: gen.id, name: String(name || "").slice(0, 128), adminKid, adminWrap });
      await db.put("roster", gen.id, gen); await db.put("roster", add.id, add);
      await rememberAdmin(!!(opts && opts.rememberAdmin === true));
      await openGroup(); emit();
      return { code: code.text };
    }
    const adminSigner = () => ({ kid: admin.kid, sign: async b => new Uint8Array(await subtle().sign(SIGALG, admin.key, b)) });
    async function rememberAdmin(on) { if (!admin) return; const st = ID.idbStore(); const k = "p2p-admin:" + admin.gid; try { await st.del(k); } catch (e) { /* none */ } if (on) { try { await st.add(k, { v: 1, kid: admin.kid, key: admin.key }); } catch (e) { /* memory only */ } } }
    async function loadAdmin() {
      const c = conf(); if (admin && admin.gid === c.gid) return admin; admin = null;
      try { const r = await ID.idbStore().get("p2p-admin:" + c.gid); if (r && r.key && r.kid === c.adminKid) admin = { gid: c.gid, kid: r.kid, key: r.key }; } catch (e) { /* none */ }
      return admin;
    }
    async function requireAdmin() { if (!(await loadAdmin())) throw ERR("needs_admin", T("needsAdmin", "Enter the group's recovery code first: pairing and removing devices need it.")); return adminSigner(); }
    /** Unlock the admin key with the recovery code (checked against the roster's admin key). */
    async function unlockAdmin(code, remember) {
      const c = conf(); if (!G) throw ERR("no_group", T("noGroup", "This device isn't in a direct-sync group yet."));
      const pkcs8 = await openAdmin(c.adminWrap, await codeSecret(code), c.gid, c.adminKid);
      const priv = await subtle().importKey("pkcs8", pkcs8, SIGN, false, ["sign"]); pkcs8.fill(0);
      const gen = G.roster.ops().find(o => o.id === c.genesis); if (!gen) throw ERR("no_group", "The group's first entry is missing.");
      const probe = rand(32); const sig = new Uint8Array(await subtle().sign(SIGALG, priv, probe));
      if (!(await ID.verify(gen.op.signPub, probe, sig))) throw ERR("bad_code", T("wrongCode", "That recovery code does not open this group's admin key."));
      admin = { gid: c.gid, kid: c.adminKid, key: priv }; await rememberAdmin(!!remember); emit(); return true;
    }

    /* ---------- sessions over WebRTC ---------- */
    function track(conn, pcx, kind) {
      const id = nextId++; const c = { id, conn, pcx, kind, at: Date.now() }; conns.set(id, c);
      if (!tick) tick = setInterval(() => { if (!conns.size) { clearInterval(tick); tick = null; return; } nudgeAll(); }, NUDGE_MS);
      conn.done.then(r => { conns.delete(id); lastErr = r && !r.ok && r.code !== "done" ? r.code : null; try { pcx.close(); } catch (e) { /* closed */ } if (G) G.ps.compactStore().catch(() => {}); emit(); });
      emit(); return c;
    }
    async function startSync(pcx, role) {
      const end = await RTC.opened(pcx, 1);
      const conn = G.ps.connect(end, { role, mode: "known", hooks: X.test.hooks });
      track(conn, pcx, "sync"); return conn;
    }
    /** Step P7a: a sync session on a link of another transport (js/spaces/p2p-lan.js: o.bind, the group's binding secret). */
    function startOn(end, role, o = {}) {
      if (!G) { end.close(); throw ERR("no_group", T("noGroup", "This device isn't in a direct-sync group yet.")); }
      const conn = G.ps.connect(end, { role, mode: "known", bind: o.bind, hooks: X.test.hooks });
      track(conn, { close: () => end.close() }, o.kind || "lan"); return conn;
    }
    /** Run a raw lib/peer-proto.js session on a link (the pairing exchange): {start(), opened, next(type), send(msg), close()}. */
    function drive(end, sess) {
      const q = [], waiters = []; let failure = null; let chain = Promise.resolve(); let openRes; const opened = new Promise(r => { openRes = r; });
      const out = frames => frames.forEach(f => end.send(f));
      const wake = () => { for (let i = waiters.length - 1; i >= 0; i--) { const w = waiters[i]; const at = q.findIndex(m => m.t === w.t); if (at >= 0) { waiters.splice(i, 1); w.res(q.splice(at, 1)[0]); continue; } const bye = q.find(m => m.t === "BYE"); if (bye || failure) { waiters.splice(i, 1); w.rej(failure || ERR("peer_" + bye.code, T("pairFail", "The connection to the other device ended before it finished; start again with a new code."))); } } };
      const fail = e => { if (!failure) failure = e && e.code ? e : ERR("error", String(e)); openRes(); wake(); };
      end.onmessage = bytes => (chain = chain.then(async () => { const r = await sess.receive(bytes); out(r.send); if (sess.state === "open") openRes(); r.msgs.forEach(m => q.push(m)); wake(); }).catch(fail));
      end.onclose = () => fail(ERR("link_closed", T("pairFail", "The connection to the other device ended before it finished; start again with a new code.")));
      return {
        opened,
        start: async () => out(await sess.start()),
        next: (t, ms = NEXT_MS) => new Promise((res, rej) => { const w = { t, res, rej }; waiters.push(w); wake(); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); rej(ERR("timeout", T("pairFail", "The connection to the other device ended before it finished; start again with a new code."))); } }, ms); }),
        send: async m => out(await sess.send(m)),
        close: () => { try { end.close(); } catch (e) { /* closed */ } },
        get failure() { return failure; },
      };
    }
    /** Wait for the person's answer to a confirmation ({kind: "add" | "join", fp, name}). */
    const confirm = what => new Promise(res => { ask = Object.assign({}, what, { res }); emit(); setTimeout(() => { if (ask && ask.res === res) { ask = null; res(false); emit(); } }, ASK_MS); });
    function reply(ok) { const a = ask; ask = null; if (a) a.res(!!ok); emit(); }

    /** The admin's device: a pairing offer (needs the admin key). → the text to show. */
    async function pairOffer() {
      if (!G) throw ERR("no_group", T("noGroup", "This device isn't in a direct-sync group yet."));
      await requireAdmin(); const id = await identity(); cancel();
      const psk = rand(16); const pcx = await RTC.offer(iceOpts());
      pending = { pcx, kind: "pair", psk };
      return RTC.encodeText({ kind: RTC.KINDS.pairOffer, gid: G.gid, psk, genesis: conf().genesis, kid: id.kid, sdp: pcx.sdpBytes });
    }
    async function syncOffer() {
      if (!G) throw ERR("no_group", T("noGroup", "This device isn't in a direct-sync group yet."));
      const id = await identity(); cancel();
      const pcx = await RTC.offer(iceOpts()); pending = { pcx, kind: "sync" };
      return RTC.encodeText({ kind: RTC.KINDS.syncOffer, gid: G.gid, kid: id.kid, sdp: pcx.sdpBytes });
    }
    function cancel() { if (pending) { try { pending.pcx.close(); } catch (e) { /* closed */ } pending = null; } }
    /** The answer to this device's offer: the connection starts (a pairing, or a sync session). */
    async function accept(text) {
      const d = RTC.decodeText(text); const p = pending;
      if (!p) throw ERR("no_offer", T("noOffer", "Show an offer on this device first."));
      if (d.kind !== (p.kind === "pair" ? RTC.KINDS.pairAnswer : RTC.KINDS.syncAnswer)) throw ERR("wrong_kind", T("wrongKind", "That code is for another step: check which code the other device shows."));
      await p.pcx.accept(d.sdp); pending = null;
      const run = p.kind === "pair" ? pairAsAdmin(p) : startSync(p.pcx, "R");
      run.catch(e => { lastErr = (e && e.code) || "error"; try { p.pcx.close(); } catch (x) { /* closed */ } emit(); });
      emit(); return true;
    }
    /** Answer another device's offer (a pairing offer on a new device, or a sync offer from a device of this group). → the answer text. */
    async function answer(text) {
      const d = RTC.decodeText(text); const c = conf();
      if (d.kind === RTC.KINDS.syncOffer) {
        if (!G || d.gid !== G.gid) throw ERR("wrong_group", T("wrongGroup", "That offer is from a device of another group."));
        const s = await G.roster.build(); if (!s.isActive(d.kid)) throw ERR("unknown_peer", T("unknownPeer", "That device is not (or no longer) in this group."));
        const pcx = await RTC.answer(d.sdp, iceOpts());
        startSync(pcx, "I").catch(e => { lastErr = (e && e.code) || "error"; try { pcx.close(); } catch (x) { /* closed */ } emit(); });
        return RTC.encodeText({ kind: RTC.KINDS.syncAnswer, sdp: pcx.sdpBytes });
      }
      if (d.kind === RTC.KINDS.pairOffer) {
        if (c.gid) throw ERR("in_group", T("inGroup", "This device is already in a direct-sync group."));
        const pcx = await RTC.answer(d.sdp, iceOpts());
        joinAsNew(pcx, d).catch(e => { lastErr = (e && e.code) || "error"; ask = null; try { pcx.close(); } catch (x) { /* closed */ } emit(); });
        return RTC.encodeText({ kind: RTC.KINDS.pairAnswer, sdp: pcx.sdpBytes });
      }
      if (d.kind === RTC.KINDS.lanPair) { // step P7a: pairing on the local network (no answer to show)
        if (c.gid) throw ERR("in_group", T("inGroup", "This device is already in a direct-sync group."));
        if (!app.lan || !app.lan.available) throw ERR("lan_unavailable", T("lanUnavailable", "Sync on the local network needs the Trellis desktop app."));
        app.lan.join(d).catch(e => { lastErr = (e && e.code) || "error"; ask = null; emit(); });
        return null;
      }
      throw ERR("wrong_kind", T("wrongKind", "That code is for another step: check which code the other device shows."));
    }
    async function pairAsAdmin(p) {
      await pairOn(await RTC.opened(p.pcx, 0), p.psk);
      return startSync(p.pcx, "R");
    }
    /** The admin's side of the pairing exchange on a link (WebRTC channel 0, or a local-network connection: o.hsMs, the
        time the handshake has before the link closes). Resolves once the new device is in the roster and has it. */
    async function pairOn(end, psk, o = {}) {
      const id = await identity();
      const sess = P.session({ role: "R", mode: "psk", me: id, gid: G.gid, psk });
      const drv = drive(end, sess);
      if (o.hsMs) setTimeout(() => { if (sess.state !== "open") drv.close(); }, o.hsMs);
      const j = await drv.next("PAIR", ASK_MS);
      if (j.gid !== G.gid || !j.node) { await drv.send({ t: "BYE", code: "wrong_group" }); throw ERR("wrong_group", T("wrongGroup", "That offer is from a device of another group.")); }
      const peer = sess.peer;
      const ok = await confirm({ kind: "add", fp: peer.kid, name: String(j.name || "").slice(0, 64), mine: id.kid });
      if (!ok) { await drv.send({ t: "BYE", code: "refused" }); drv.close(); throw ERR("refused", T("refused", "Pairing was cancelled.")); }
      const sg = await requireAdmin(); const s0 = await G.roster.build(); const ep = s0.epoch; const raw = G.raws.get(ep);
      if (!raw) throw ERR("needs_key", "This device doesn't hold the current group key.");
      const parents = G.roster.heads();
      const add = await R.signOp({ ch: G.ch, parents, at: G.roster.atFor(parents, hlc()), op: { type: "add", kid: peer.kid, signPub: peer.signPub, dhPub: peer.dhPub, role: "device", nodes: [j.node], name: String(j.name || "").slice(0, 64) || undefined, wrap: await ID.wrapFor(peer.dhPub, raw, keyAad(G.gid, ep, peer.kid)) } }, sg);
      await addOps([add]); const s = await G.roster.build();
      if (!s.isActive(peer.kid)) { await drv.send({ t: "BYE", code: "refused" }); throw ERR("pair_refused", T("pairRefused", "That device could not be added (it was removed from this group before, or its node is taken).")); }
      await drv.send({ t: "ROSTER", ops: G.roster.ops() });
      await drv.send({ t: "PAIR", gid: G.gid, ok: true, adminWrap: conf().adminWrap || undefined });
      await drv.next("BYE", ASK_MS).catch(e => { if (!(e && /^peer_done$/.test(e.code))) throw e; });
      drv.close(); emit();
    }
    async function joinAsNew(pcx, d) {
      await joinOn(await RTC.opened(pcx, 0), d);
      return startSync(pcx, "I");
    }
    /** The new device's side of the pairing exchange on a link (see pairOn). Resolves once the group is kept here. */
    async function joinOn(end, d, o = {}) {
      const id = await identity();
      const sess = P.session({ role: "I", mode: "psk", me: id, gid: d.gid, psk: d.psk });
      const drv = drive(end, sess);
      if (o.hsMs) setTimeout(() => { if (sess.state !== "open") drv.close(); }, o.hsMs);
      await drv.start(); await drv.opened;
      if (drv.failure) throw drv.failure;
      const peer = sess.peer;
      if (!peer || peer.kid !== d.kid) { drv.close(); throw ERR("wrong_device", T("wrongDevice", "The device that answered is not the one that showed the code.")); }
      await drv.send({ t: "PAIR", gid: d.gid, node: TrellisCrdt.node, name: deviceName() || undefined });
      const ro = await drv.next("ROSTER", ASK_MS); const ans = await drv.next("PAIR", ASK_MS);
      if (!ans.ok || ans.gid !== d.gid) throw ERR("refused", T("refused", "Pairing was cancelled."));
      const ch = "p2p:" + d.gid; const r2 = R.create(ch, { genesis: d.genesis }); await r2.add((ro.ops || []).slice(0, R.LIMITS.MAX_OPS)); const s = await r2.build();
      const mine = s.member(id.kid), theirs = s.member(peer.kid);
      const okRoster = s.genesis === d.genesis && !s.ignored.has(d.genesis) && s.kind === "p2p" && mine && mine.status === "active" && mine.nodes.includes(TrellisCrdt.node) &&
        theirs && theirs.status === "active" && theirs.signPub === peer.signPub && theirs.dhPub === peer.dhPub && !!s.wrapFor(id.kid);
      if (!okRoster) { await drv.send({ t: "BYE", code: "bad_roster" }); throw ERR("bad_roster", T("badRoster", "The other device sent a device list that does not hold this device: nothing was kept.")); }
      const ok = await confirm({ kind: "join", fp: peer.kid, name: s.name || "", mine: id.kid });
      if (!ok) { await drv.send({ t: "BYE", code: "refused" }); drv.close(); throw ERR("refused", T("refused", "Pairing was cancelled.")); }
      const gen = r2.ops().find(o => o.id === d.genesis);
      await db.clear(); for (const op of r2.ops()) await db.put("roster", op.id, op);
      saveConf({ on: true, gid: d.gid, genesis: d.genesis, name: s.name || "", adminKid: gen ? gen.op.admin : "", adminWrap: typeof ans.adminWrap === "string" ? ans.adminWrap : "" });
      await openGroup();
      await drv.send({ t: "BYE", code: "done" }); drv.close(); emit();
    }

    /** Remove a device (needs the admin key): signed remove with chain-point cutoffs, then a rotation to the rest. */
    async function revoke(kid) {
      if (!G) throw ERR("no_group", T("noGroup", "This device isn't in a direct-sync group yet."));
      const sg = await requireAdmin(); const id = await identity(); const s = await G.roster.build(); const t = s.member(kid);
      if (!t || t.status !== "active" || t.role !== "device") throw ERR("bad_member", T("badMember", "That device is not in the group."));
      if (kid === id.kid) throw ERR("bad_member", T("notSelf", "This device can't remove itself; leave the group instead."));
      const cs = G.ring.channel(G.ch).state(); const cutoff = {};
      for (const n of t.nodes || []) {
        const q = Number(own(cs.bseen, n) ? cs.bseen[n] : 0) || 0; const iv = own(cs.bseenIv, n) ? cs.bseenIv[n] : "", sgv = own(cs.bseenSig, n) ? cs.bseenSig[n] : "";
        cutoff[n] = q > 0 && IV_RE.test(String(iv)) && sgv ? { seq: q, iv, h: await TS.sigHash(sgv) } : q; // red team R13-06: a chain point
      }
      const parents = G.roster.heads(undefined, kid); // (R16-02: not on the removed device's own ops)
      const rm =await R.signOp({ ch: G.ch, parents, at: G.roster.atFor(parents, hlc()), op: { type: "remove", kid, cutoff } }, sg);
      const ep = s.epoch + 1; const raw = rand(32); const wraps = {};
      for (const [k, m] of s.members) if (m.status === "active" && k !== kid && m.dhPub) wraps[k] = await ID.wrapFor(m.dhPub, raw, keyAad(G.gid, ep, k));
      const rot = await R.signOp({ ch: G.ch, parents: [rm.id], at: R.atAfter(hlc(), [rm.at]), op: { type: "rotate", epoch: ep, wraps } }, sg);
      await addOps([rm, rot]); const s2 = await takeKeys();
      if (s2.isActive(kid) || s2.epoch !== ep) throw ERR("revoke_failed", T("revokeFailed", "The removal did not take effect."));
      try { await maybeCheckpoint(); } catch (e) { /* the next revoke or pairing tries again */ }
      await afterRoster(); return { epoch: ep };
    }
    /** Leave the group on this device (its data stays; nothing is sent). */
    async function leave() {
      if (app.signal) app.signal.stop();
      if (app.lan) await app.lan.stop().catch(() => {});
      conns.forEach(c => c.conn.close("left")); cancel();
      try { syncRegisterChannel("p2p", null); } catch (e) { /* none */ }
      if (admin) { const g = admin.gid; admin = null; try { await ID.idbStore().del("p2p-admin:" + g); } catch (e) { /* none */ } }
      const c = conf(); await db.clear(); meta().set("p2pRing", {});
      const ps = Object.assign({}, meta().get("p2pSync", {}) || {}); if (G) delete ps[G.ch]; meta().set("p2pSync", ps);
      meta().set("p2p", { on: c.on === true }); G = null; emit();
    }

    /* ---------- what the screens show ---------- */
    async function devices() {
      if (!G) return [];
      const s = await G.roster.build(); const id = await identity(); const seen = ((meta().get("p2pSync", {}) || {})[G.ch] || {}).peers || {};
      const live = new Set(); conns.forEach(c => { const pk = c.conn.session && c.conn.session.peer && c.conn.session.peer.kid; if (pk) live.add(pk); });
      return [...s.members.values()].filter(m => m.role === "device").map(m => ({ kid: m.kid, name: m.name || "", status: m.status, me: m.kid === id.kid, connected: live.has(m.kid), seen: own(seen, m.kid) ? Number(seen[m.kid].seen) || 0 : 0, nodes: [...m.nodes] }))
        .sort((a, b) => (b.me - a.me) || (a.status === b.status ? 0 : a.status === "active" ? -1 : 1) || a.name.localeCompare(b.name));
    }
    function status() {
      const st = G ? G.ps.status() : null;
      return { group: !!G, gid: G ? G.gid : null, sessions: conns.size, epoch: G ? Math.max(0, ...G.raws.keys()) : 0, withheld: st ? st.withheld : {}, vector: st ? st.vector : {}, store: st ? st.store : null, lastError: lastErr, admin: !!(admin && G && admin.gid === G.gid), pending: pending ? pending.kind : null };
    }
    function statusLine() {
      if (!G) return "";
      const st = status(); const parts = [st.sessions ? T("connected", "Connected to {n} device(s).", { n: st.sessions }) : T("idle", "Paired; not connected right now.")];
      if (Object.keys(st.withheld).length) parts.push(T("withheld", "Some changes another device holds back have not arrived yet; connect to more of your devices."));
      return parts.join(" ");
    }
    const app = {
      conf, group: () => G, create, pairOffer, syncOffer, answer, accept, cancel, reply, revoke, unlockAdmin, leave, devices, status, statusLine,
      get ask() { return ask ? { kind: ask.kind, fp: ask.fp, name: ask.name, mine: ask.mine } : null; },
      hasAdmin: async () => !!(await loadAdmin()),
      rememberAdmin, sessions: () => [...conns.values()].map(c => ({ id: c.id, kind: c.kind, peer: c.conn.session && c.conn.session.peer ? c.conn.session.peer.kid : null })),
      setStun: url => { const u = String(url || "").trim().slice(0, 200); if (u && !/^(stun|turns?):[^\s]+$/.test(u)) throw ERR("bad_stun", T("badStun", "A STUN address starts with stun:")); saveConf({ stun: u }); emit(); },
      nudge: nudgeAll, on: fn => { listeners.add(fn); return () => listeners.delete(fn); },
      test: X.test, peerSync: () => (G ? G.ps : null), roster: () => (G ? G.roster : null),
      ready: null,
    };
    // step P6 (js/spaces/p2p-signal.js): automatic connections through the sync server's relay or a connected device (p2p.auto)
    const peerOf = c => (c.conn.session && c.conn.session.peer ? c.conn.session.peer.kid : null);
    app.signal = typeof TrellisP2PSignal === "object" ? TrellisP2PSignal.attach(app, { group: () => G, identity, iceOpts, startSync, conf, save: saveConf, emit,
      peers: () => new Set([...conns.values()].map(peerOf).filter(Boolean)),
      relay: (to, blob, except) => { const list = [...conns.values()].filter(c => c.conn.sig && peerOf(c)); const direct = list.find(c => peerOf(c) === to); (direct ? [direct] : list.filter(c => peerOf(c) !== except)).forEach(c => c.conn.sig(to, blob)); } }) : null;
    // step P7a (js/spaces/p2p-lan.js): the local network, in the desktop app (device meta p2p.lan)
    app.lan = typeof TrellisP2PLan === "object" ? TrellisP2PLan.attach(app, { group: () => G, identity, conf, save: saveConf, emit, startOn, pairOn, joinOn, requireAdmin,
      peers: () => new Set([...conns.values()].map(peerOf).filter(Boolean)) }) : null;
    app.ready = openGroup().then(() => app, e => { lastErr = (e && e.code) || "error"; return app; });
    api.current = app;
    return app;
  }
  const api = { start: () => { const a = start(); return a.ready; }, current: null, peerDb, newCode, codeSecret };
  return api;
})();
if (typeof module === "object" && module) module.exports = TrellisP2PApp;
