"use strict";
/* Trellis: signed key changes for the library's sync key (docs/SECURITY-MODEL.md section 5 "Signed key changes").
 *
 * The problem: a device used to follow any sealed data that named a higher key generation and that it could open. The
 * number is sealed, so a server cannot forge it, but whoever knows an OLD passphrase can: they seal data under a new salt
 * with a key from that passphrase and a higher number, and a device on which the old passphrase is typed once follows
 * it, writes its library under a key they know, and never follows the real key again.
 *
 * The rule now: a device follows a new write key only when the change is signed by a device it trusts.
 *   - Every device has a signing key (js/spaces/identity.js: ECDSA P-256, not extractable, kept in IndexedDB). Its
 *     fingerprint (26 characters, shown in Settings → Sync as four groups of four) names it.
 *   - A device that changes the key (Change sync passphrase, or the move to Argon2id) signs a record
 *     {v: 1, from, to, gen, spki, n, signers, sig}: the old and new salt, the new generation, its public key and name,
 *     and the fingerprints it trusts (itself included, at most 16). sig = ECDSA over "trellis-rot-v1\n" + the JSON of
 *     [from, to, gen, spki, signers, n]. The last three records travel in every sealed mark (js/sync/freshness.js,
 *     field `rot`), so every envelope and batch under the new key carries them.
 *   - A device trusts ("pins") fingerprints in four ways only: its own; the ones handed to it when it was paired
 *     (js/sync/devices-ui.js); the signer and the signers list of a key change it followed; a signer the person
 *     confirmed here. It never pins a key just because data sealed under its current key names one: whoever holds that
 *     key could write such data.
 *   - may() is the keyring's gate (SyncEnc's cfg.mayFollow, js/sync/sync.js learn()): data under a new salt with a
 *     higher generation is used only once the record for exactly that salt and generation verifies with a pinned
 *     signer. Until then the sync stops with a message and nothing under that salt is merged. No record, a bad
 *     signature or an unknown signer: the person is asked once (Settings → Sync), with the signer's name and
 *     fingerprint to compare on the other device: "Use the new key" pins it, "Ignore it" refuses that salt for good.
 * Residual: a device with no pins (set up by typing the passphrase, or before this version) asks at the first key
 * change it meets; the person's comparison of the fingerprint is then the check. A device that joins a library for the
 * first time takes the key its passphrase opens, as before.
 *
 * What loads it: js/sync/sync-settings.js before every sync (Layers "sync:prepare", after js/sync/freshness.js) and when
 * Settings → Sync is drawn. A classic script and a CommonJS module (the pure part: test/sync-rot.test.js).
 * State: device meta `syncRot` = {pins: {fingerprint: {n, at}}, chain: [record], next: [record] | null, ok: {salt, gen} |
 * null, pending: {salt, gen, by: {id, n} | null, chain} | null, refused: [salt]}; never synced.
 * API: SyncRot.{pinsOut() → Promise<{pins, chain}>, pinsIn(o), state(), fp(id), core: {good, bytes, walk}}; and
 *   SyncFresh.rot = {record(), statusHTML(), may(salt, gen, meta)} (what js/sync/freshness.js and the keyring ask).
 *   Actions: rot-use, rot-ignore. Strings: rot.* (lazy).
 * It also starts js/tasks/attachments-reseal.js after a sync while a large file's server copy is under an old key.
 * Tests: test/sync-rot.test.js (ROT-01 to ROT-06), test/sync-rot.smoke.js (RTS-01 to RTS-06).
 */
const SyncRot = (() => {
  const MAX_CHAIN = 3, MAX_SIGNERS = 16, MAX_PINS = 64, PRE = "trellis-rot-v1\n";
  const SALT = /^[A-Za-z0-9+/=]{8,64}$/, SPKI = /^[A-Za-z0-9+/=]{80,200}$/, FP = /^[a-z2-7]{26}$/, SIG = /^[A-Za-z0-9+/=]{80,100}$/;
  const name = n => String(n == null ? "" : n).slice(0, 40);
  /** Whether r has the shape of a key change record (nothing about its signature). */
  const good = r => !!r && typeof r === "object" && !Array.isArray(r) && r.v === 1 && SALT.test(r.from) && SALT.test(r.to) && r.from !== r.to
    && Number.isSafeInteger(r.gen) && r.gen > 0 && r.gen <= 1e6 && SPKI.test(r.spki) && SIG.test(r.sig)
    && Array.isArray(r.signers) && r.signers.length <= MAX_SIGNERS && r.signers.every(s => FP.test(s)) && (r.n === undefined || typeof r.n === "string");
  /** The bytes a record's signature covers. */
  const bytes = r => new TextEncoder().encode(PRE + JSON.stringify([r.from, r.to, r.gen, r.spki, r.signers, name(r.n)]));
  /** Read a chain of records with the fingerprints in `pins` as the trust to start from. A record counts when its
   *  signature verifies and its signer is trusted at that point; it then adds its signers to the trust. → {ok: a record
   *  for exactly (to, gen) counts; pins: the trust after the chain (only what counted); by: {id, n} the
   *  signer of a record for (to, gen) whose signature verifies, trusted or not, else null; chain: the usable records}.
   *  I = {verify(spki, bytes, sig as base64) → Promise<boolean>, fingerprint(spki) → Promise<string>} (js/spaces/identity.js). */
  async function walk(chain, to, gen, pins, I) {
    const list = (Array.isArray(chain) ? chain.slice(-MAX_CHAIN) : []).filter(good), trust = new Set(pins);
    let ok = false, by = null;
    for (const r of list) {
      let id = "", valid = false;
      try { id = await I.fingerprint(r.spki); valid = FP.test(id) && await I.verify(r.spki, bytes(r), r.sig); } catch (e) { valid = false; }
      if (!valid) continue;
      const here = r.to === to && r.gen === gen, counts = trust.has(id);
      if (counts) r.signers.forEach(s => trust.add(s));
      if (here && (counts || !ok)) { by = { id, n: name(r.n) }; ok = counts; }
    }
    return { ok, pins: [...trust], by, chain: list };
  }
  const core = { good, bytes, walk };
  if (!globalThis.document) return { core }; // Node: the pure part only

  /* ---------- the device's state ---------- */
  const M = () => TrellisStorage.meta, T = LXP("rot.");
  const recs = a => (Array.isArray(a) ? a.filter(good).slice(-MAX_CHAIN) : []);
  /** The saved state, every field checked (device meta can be edited by hand). */
  function load() {
    const o = M().get("syncRot", null) || {}, pins = {};
    if (o.pins && typeof o.pins === "object") Object.keys(o.pins).filter(k => FP.test(k)).slice(-MAX_PINS).forEach(k => { pins[k] = { n: name(o.pins[k] && o.pins[k].n), at: Number(o.pins[k] && o.pins[k].at) || 0 }; });
    const sg = x => (x && SALT.test(x.salt) && Number.isSafeInteger(x.gen) ? x : null), p = sg(o.pending);
    return { pins, chain: recs(o.chain), next: o.next ? recs(o.next) : null, ok: sg(o.ok) ? { salt: o.ok.salt, gen: o.ok.gen } : null,
      pending: p ? { salt: p.salt, gen: p.gen, by: p.by && FP.test(p.by.id) ? { id: p.by.id, n: name(p.by.n) } : null, chain: recs(p.chain) } : null,
      refused: (Array.isArray(o.refused) ? o.refused : []).filter(s => SALT.test(s)).slice(-32) };
  }
  let st = load(), mine = null, busy = null;
  /** Load script src unless its global is there (f reads it; the global of a script not loaded yet throws). */
  const need = async (f, src) => { try { f(); } catch (e) { await lzSrc(src); } };
  const save = () => M().set("syncRot", st);
  /** Trust fingerprint id (named n) from now on, while there is room. */
  const pin = (id, n) => { if (FP.test(id) && (st.pins[id] || Object.keys(st.pins).length < MAX_PINS)) st.pins[id] = { n: name(n) || (st.pins[id] || {}).n || "", at: (st.pins[id] || {}).at || Date.now() }; };
  /** The identity library and this device's own key (made on first use), pinned here. */
  async function ident() {
    await need(() => TrellisBytes, "lib/bytes.js"); await need(() => TrellisIdentity, "js/spaces/identity.js");
    if (!mine) { const g = await TrellisIdentity.get(); mine = { id: await TrellisIdentity.fingerprint(g.signPub), spki: g.signPub }; if (!st.pins[mine.id]) { pin(mine.id, devName()); save(); } }
    return TrellisIdentity;
  }
  const devName = () => name(ServerFeatures._h.deviceName()); // js/tasks/date-only-reminders.js (start-up)
  const redraw = () => { try { window.refreshSettings(); } catch (e) { /* not drawn */ } };
  const again = () => { try { Promise.resolve(syncNow()).catch(() => {}); } catch (e) { /* the next sync */ } };
  const fp = id => String(id).slice(0, 16).replace(/(.{4})(?=.)/g, "$1-");

  /* ---------- reading a key change ---------- */
  /** Check the records that came with data under (salt, gen): trusted → note it and sync again; else ask the person. */
  async function check(salt, gen, chain) {
    const I = await ident(), r = await walk(chain, salt, gen, Object.keys(st.pins), I);
    if (r.ok) { r.pins.forEach(id => pin(id, "")); if (r.by) pin(r.by.id, r.by.n); st.ok = { salt, gen }; st.next = r.chain; st.pending = null; save(); again(); return; }
    st.pending = { salt, gen, by: r.by, chain: r.by ? r.chain : [] }; save();
    try { toast(T("pendT", "Check this key change")); } catch (e) { /* no page */ }
    redraw();
  }
  const stop = (code, key, text) => ({ code, old: code === "bad_file", message: T(key, text) });
  /** The keyring's gate (SyncEnc cfg.mayFollow): true once (salt, gen) was checked; else it throws, so nothing sealed
   *  under that salt is used, and starts the check. */
  function may(salt, gen, meta) {
    if (st.ok && st.ok.salt === salt && st.ok.gen === gen) return true;
    if (st.refused.includes(salt)) throw stop("bad_file", "errRefused", "Sync data under a key you chose to ignore was not used.");
    const chain = meta && meta.fr && Array.isArray(meta.fr.rot) ? meta.fr.rot : null, p = st.pending;
    const waits = p && p.salt === salt && p.gen === gen && (p.by || !chain); // an unsigned change is read again once a record arrives
    if (!waits && !busy) busy = check(salt, gen, chain).catch(() => { st.pending = { salt, gen, by: null, chain: [] }; save(); redraw(); }).then(() => { busy = null; }); // no signing library here: ask
    throw waits ? stop("key_change", "errPending", "The sync key was changed by a device this device does not know. Open Settings → Sync to check it.")
      : stop("key_change", "errChecking", "The sync key was changed on another device. Trellis is checking who changed it: sync again in a moment.");
  }
  /** The records to seal in this device's mark: its chain, while it ends at the key this device writes with. */
  function record() { const c = st.chain, s = SyncEnc.state(); return s.on && c.length && c[c.length - 1].to === s.salt ? c : undefined; }

  /* ---------- making and following key changes ---------- */
  /** Sign the change from salt `from` to the key this device writes with now, and keep it at the end of the chain. */
  async function sign(from) {
    const s = SyncEnc.state(); if (!s.on || !SALT.test(String(from)) || from === s.salt || !(s.gen > 0)) return;
    const I = await ident(), signers = [...new Set(Object.keys(st.pins).filter(k => k !== mine.id).slice(-(MAX_SIGNERS - 1)).concat(mine.id))];
    const r = { v: 1, from, to: s.salt, gen: s.gen, spki: mine.spki, n: devName(), signers, sig: "" };
    r.sig = TrellisBytes.toB64(await I.sign(bytes(r)));
    st.chain = st.chain.filter(x => x.to !== r.to).concat(r).slice(-MAX_CHAIN); st.ok = null; st.next = null; st.pending = null; save();
  }
  // Change sync passphrase: the record is signed as soon as the new key is in place, before the next sync seals with it
  Layers.add("syncEnc.rotate", async (args, inner) => { const from = SyncEnc.state().salt, r = await inner(args); try { await sign(from); } catch (e) { console.error(e); } return r; });
  Hooks.on("syncEnc:switched", sw => {
    if (!sw) return;
    if (sw.via === "upgrade") { const old = (SyncEnc.ring.state().retired || []).slice(-1)[0]; sign(old).catch(e => console.error(e)); return; } // this device moved the key to Argon2id
    if (st.next && st.next.length && st.next[st.next.length - 1].to === sw.salt) st.chain = st.next; // followed: carry the records on
    st.next = null; st.ok = null; save();
  });

  /* ---------- files after a key change ---------- */
  /** Whether a file's server copy is in the clear or sealed under another key than this device writes with, or an old copy
   *  waits to be deleted (js/tasks/attachments-reseal.js does both). */
  function stale() {
    const s = SyncEnc.state(); if (!s.on || !s.unlocked) return false;
    const old = (M().get("blobReseal", null) || {}).old, now = Date.now();
    if (Array.isArray(old) && old.some(x => x && x.at + 3 * 864e5 <= now)) return true; // an old copy's time to go has come (GRACE in that file)
    const other = e => !e || e.salt !== s.salt; // under another key, or in the clear: from before encryption was turned on
    return [S.tasks, S.projects].some(c => Object.values(c || {}).some(o => o && !o.deletedAt && (o.attachments || []).some(a => a && !a.dbx && (a.blob ? other(a.blobEnc) : /^\/v1\/attachments\/capture\//.test(a.url || "")))))
      || Object.values(S.pages || {}).some(p => p && !p.deletedAt && Array.isArray(p.hist) && p.hist.some(v => v && v.blob && other(v.enc)));
  }
  Hooks.on("sync:after", c => { Promise.resolve(c && c.result).then(() => { if (stale()) return lzJS("tasks/attachments-reseal").then(() => ServerFeatures.reseal.pass()); }).catch(() => {}); });

  /* ---------- pairing ---------- */
  /** What a device being paired takes from this one: the fingerprints it trusts (itself included) and its chain. */
  async function pinsOut() { await ident(); return { pins: Object.keys(st.pins).map(id => ({ id, n: st.pins[id].n })), chain: st.chain }; }
  /** A paired device takes them (the box came from a device the person approved with the comparison code). */
  function pinsIn(o) {
    if (!o || typeof o !== "object") return;
    (Array.isArray(o.pins) ? o.pins : []).slice(0, MAX_PINS).forEach(p => { if (p && typeof p === "object") pin(p.id, p.n); });
    const c = recs(o.chain); if (c.length && c[c.length - 1].to === SyncEnc.state().salt) st.chain = c;
    save();
  }

  /* ---------- Settings → Sync ---------- */
  /** The status area's part: the key change that waits for an answer, and this device's fingerprint. */
  function statusHTML() {
    if (!SyncEnc.state().on) return "";
    if (!mine) { ident().then(redraw, () => {}); }
    const p = st.pending; let h = "";
    if (p) h += `<div class="px-msg rot-pend" role="alert" data-rot-pending="${esc(p.salt)}"><b>${esc(T("pendT", "Check this key change"))}</b><p>${esc(p.by
      ? T("pendBy", "{name} (fingerprint {fp}) changed this library's sync key. This device has not trusted that device before. Compare the fingerprint with the one in Settings → Sync on that device.", { name: p.by.n || "?", fp: fp(p.by.id) })
      : T("pendOld", "A device changed this library's sync key without signing the change: an older version of Trellis, or someone who only knows a passphrase."))}</p>
      <div class="fl-inline"><button type="button" class="btn sm" data-act="rot-ignore">${esc(T("ignore", "Ignore it"))}</button><button type="button" class="btn sm primary" data-act="rot-use">${esc(T("use", "Use the new key"))}</button></div></div>`;
    if (mine) h += `<p class="muted rot-me" data-rot-fp="${esc(mine.id)}">${esc(T("mine", "This device's fingerprint for key changes: {fp}", { fp: fp(mine.id) }))} · ${esc(T("trusted", "Trusted devices: {count}", { count: Object.keys(st.pins).length }))}</p>`;
    return h;
  }
  ACT["rot-use"] = () => { const p = st.pending; if (!p) return;
    if (p.by) { pin(p.by.id, p.by.n); const last = p.chain[p.chain.length - 1]; if (last) last.signers.forEach(s => pin(s, "")); }
    st.ok = { salt: p.salt, gen: p.gen }; st.next = p.chain.length ? p.chain : null; st.pending = null; save(); toast(T("done", "This device now uses the new key.")); redraw(); again(); };
  ACT["rot-ignore"] = () => { const p = st.pending; if (!p) return; st.refused = st.refused.filter(s => s !== p.salt).concat(p.salt).slice(-32); st.pending = null; save(); toast(T("ignored", "The key change was ignored.")); redraw(); };

  SyncFresh.rot = { record, statusHTML, may }; // js/sync/freshness.js seals the records in its mark and draws the question; js/sync/sync.js asks may
  return { core, pinsOut, pinsIn, state: () => structuredClone(st), fp };
})();
if (typeof module === "object" && module) module.exports = SyncRot;
