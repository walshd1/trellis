/* WS4 G10 (Anytype 103; docs/P2P-MULTIUSER-PLAN.md 2.12 item 2; docs/SECURITY-MODEL.md "WS4: spaces and people"): the
 * shared spaces this person belongs to, kept in the personal library so that a device restored with the recovery phrase
 * re-joins them. Lazy: js/spaces/spaces.js loads it after its space list changes (save) and the phrase sign-in
 * (js/security/recovery-phrase.js) and the spaces screen load it to restore.
 *
 * Synced setting spaceAccounts = {"<spaceId>|<memberId>": {h: server, s: spaceId, m: memberId, n: name, e: e2e, g: genesis
 * id, salt, t: sealed member token, at}}. The token is sealed on this device with AES-256-GCM under a key derived (HKDF-SHA256,
 * info "trellis-space-accounts-v1") from the personal end-to-end sync key of `salt` (js/sync/sync.js SyncEnc; the same
 * derivation as sealed attachment blobs), associated data "<server>|<spaceId>|<memberId>". Nothing is written while sync
 * encryption is off or locked, so a member token never leaves the device readable: the sync server stores only the sealed
 * form, and a device that has the sync key (the recovery phrase gives it) opens it.
 *
 * save(): this device's active memberships go in (re-sealed under the current key), removed ones go out; entries of other
 * devices stay. restore(): each entry for a space this device is not in re-joins it (POST /v1/spaces/:id/rejoin,
 * server/src/space-convert.js; on the library's own server with the library credential too, so the new token is tied to this
 * library and device): a plain space continues the same member with a new token (the old one stops working: the
 * other device that used it must restore again), an encrypted space adds this device as a pending member that an admin's
 * device lets in after comparing fingerprints. An entry the server refuses (401: removed, or replaced) is dropped.
 * API: TrellisSpaceAccounts = {save(), soon(), restore(), missing(), open(entry), seal(entry, token, salt), test}.
 * Tests: test/spaces-people.smoke.js WS4-03 (a fresh context restores with the recovery phrase), server/test/space-convert.test.js
 * CV-04, CV-05 (the rejoin route). */
"use strict";
const TrellisSpaceAccounts = (() => {
  const W = typeof window === "object" ? window : globalThis;
  const X = () => (typeof TrellisSpaces === "object" ? TrellisSpaces : null);
  const KEY = "spaceAccounts", INFO = "trellis-space-accounts-v1";
  const te = new TextEncoder(), td = new TextDecoder();
  const plain = isPlainObj; // js/core/core.js
  const ID = /^[A-Za-z0-9_-]{22}$/, MID = /^m[0-9a-f]{16}$/;
  const T = { test: {}, timer: null, busy: false };
  const enc = () => (typeof SyncEnc === "object" && SyncEnc ? SyncEnc : null);
  const meta = () => TrellisStorage.meta;
  /** The sync encryption state: {salt, key} when on and unlocked, else null. */
  function current() { const E = enc(); if (!E) return null; const st = E.state(); return st.on && st.unlocked && st.salt ? st : null; }
  /** The AES-GCM key that seals member tokens, derived from the sync key of salt (null when this device lacks it). */
  async function keyOf(salt) {
    const E = enc(); const k = E && E.ring && E.ring.getKey(salt); if (!k) return null;
    const raw = await crypto.subtle.exportKey("raw", k);
    const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(INFO) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const aad = e => te.encode(e.h + "|" + e.s + "|" + e.m);
  /** Seal token for entry e under the key of salt → base64(iv ‖ ciphertext), or null. */
  async function seal(e, token, salt) {
    const key = await keyOf(salt); if (!key) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(e) }, key, te.encode(token)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64FromBytes(out);
  }
  /** Open entry e's sealed token → the token, or null (no key, or tampered). */
  async function open(e) {
    const key = await keyOf(e.salt); if (!key) return null;
    try { const u = bytesFromB64(e.t); return td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12), additionalData: aad(e) }, key, u.slice(12))); } catch (err) { return null; }
  }
  const list = () => { const v = S.settings && S.settings[KEY]; return plain(v) ? v : {}; };
  const valid = e => plain(e) && ID.test(e.s) && MID.test(e.m) && typeof e.h === "string" && /^https?:\/\//.test(e.h) && typeof e.t === "string" && typeof e.salt === "string";
  /** Store the record when it changed (saveSettings: it syncs with the personal library). */
  function write(next) { if (JSON.stringify(next) === JSON.stringify(list())) return false; S.settings[KEY] = next; saveSettings(); return true; }

  /** This device's memberships into the record (sealed); removed ones out. → whether it changed. */
  async function save() {
    const st = current(); const SP = X(); if (!st || !SP) return false;
    const next = Object.assign({}, list());
    for (const s of SP.list()) {
      if (!s || !ID.test(String(s.spaceId)) || !MID.test(String(s.memberId))) continue;
      const k = s.spaceId + "|" + s.memberId;
      if (s.status === "removed" || s.role === "guest") { delete next[k]; continue; }
      if (s.status !== "active" && s.status !== "pending") continue;
      const token = W.TrellisVault ? W.TrellisVault.peek("space:" + s.wsId) : null; if (!token) continue;
      const e = { h: String(s.host), s: s.spaceId, m: s.memberId, n: String(s.name || "").slice(0, 100), e: s.e2e ? true : undefined, g: s.e2e && s.genesis ? String(s.genesis) : undefined };
      const cur = next[k];
      if (cur && cur.salt === st.salt && cur.n === e.n && (await open(cur)) === token) continue; // unchanged
      const t = await seal(e, token, st.salt); if (!t) continue;
      if (!e.e) delete e.e; if (!e.g) delete e.g;
      next[k] = Object.assign(e, { salt: st.salt, t, at: Date.now() });
    }
    return write(next);
  }
  /** After the space list changed: save once things settle. */
  function soon() { clearTimeout(T.timer); T.timer = setTimeout(() => { save().catch(() => {}); }, T.test.ms ?? 1500); }

  /** The entries for spaces this device is not in. */
  function missing() { const SP = X(); if (!SP) return []; return Object.entries(list()).filter(([, e]) => valid(e) && !(SP.get(SP.wsIdOf(e.s)) && SP.get(SP.wsIdOf(e.s)).status !== "removed")).map(([k, e]) => Object.assign({ key: k }, e)); }
  /** POST …/rejoin on entry e's server with credential cred → {status, json}. */
  async function send(e, cred, body) {
    const r = await fetch(e.h + "/v1/spaces/" + encodeURIComponent(e.s) + "/rejoin", { method: "POST", headers: { Authorization: "Bearer " + cred, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (err) { j = null; }
    return { status: r.status, json: j };
  }
  /** This device's own library credential when its library lives on server h (W6D.syncServer, as js/spaces/collab.js
      linkLibrary), else null. */
  async function libCred(h) {
    try { const sv = W.W6D && W6D.syncServer ? await W6D.syncServer() : null; const SP = X(); return sv && sv.token && SP && SP.cleanBase(sv.base) === h ? sv.token : null; } catch (err) { return null; }
  }
  /** Re-join with entry e's member token. On the library's own server the library credential goes along (memberToken in the
      body), so the new token is tied to this library and device as a join is (server/src/space-convert.js
      rejoinWithLibrary); an older server, a refused credential or a membership tied to another library falls back to the
      member token alone (the new token then keeps the old one's ties). */
  async function post(e, token, body) {
    const lib = await libCred(e.h);
    if (lib) {
      const r = await send(e, lib, Object.assign({ memberToken: token }, body));
      const back = r.status === 401 || r.status === 400 || (r.json && ["member_token_needed", "member_linked"].includes(r.json.code));
      if (!back) return r;
    }
    return send(e, token, body);
  }
  /** Re-join every space of the record this device is not in. → [{name, status: "active" | "pending" | "gone" | "error"}]. */
  async function restore() {
    if (T.busy || !current()) return []; T.busy = true; const out = [];
    try {
      const SP = X(); const next = Object.assign({}, list());
      for (const e of missing()) {
        const token = await open(e); if (!token) { out.push({ name: e.n, status: "error" }); continue; }
        const wsId = SP.wsIdOf(e.s); const node = TrellisCrdt.wsNode(wsId);
        const body = { node, name: SP.myName() };
        if (e.e) { const keys = await SP.e2eKeys(); body.signPub = keys.signPub; body.dhPub = keys.dhPub; }
        let r; try { r = await post(e, token, body); } catch (err) { out.push({ name: e.n, status: "error" }); continue; }
        if (r.status === 401 || r.status === 403 || (r.status === 404 && r.json && r.json.code === "member_unknown")) { delete next[e.key]; out.push({ name: e.n, status: "gone" }); continue; }
        if (r.status !== 201 || !r.json || typeof r.json.token !== "string") { out.push({ name: e.n, status: "error" }); continue; }
        const j = r.json;
        if (e.e) { meta().set("ws:" + wsId + ":e2e", { genesis: e.g }); delete next[e.key]; } // a new member: saved under its own id next
        await W.TrellisVault.set("space:" + wsId, j.token);
        const c = Object.assign({}, SP.conf(), { on: true }); c.list = Object.assign({}, c.list || {});
        c.list[wsId] = Object.assign({ host: e.h, spaceId: e.s, name: String(j.name || e.n || ""), memberId: j.memberId, role: j.role, status: j.status, node, joinedAt: Date.now(), restored: true }, e.e ? { e2e: true, genesis: e.g } : {});
        SP.saveConf(c); SP.restored(wsId, String(j.name || e.n || ""), e.h, e.s);
        out.push({ name: e.n, status: j.status });
      }
      write(next);
    } finally { T.busy = false; }
    if (out.length) { const a = out.filter(x => x.status === "active").length, p = out.filter(x => x.status === "pending").length; if (a || p) toast(LX("rsp.done", "Shared spaces restored: {a} ready, {p} waiting for an admin to let this device in.", { a, p })); }
    soon();
    return out;
  }
  return { save, soon, restore, missing, open, seal, test: T.test };
})();
