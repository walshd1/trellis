/* App lock (prefix lk, strings lock.*; CONTRACT.md "App lock", docs/SECURITY-MODEL.md "App lock"). Clean room from the
 * documented behaviour of Anytype's PIN lock: an optional PIN asked when the app opens and after a period of inactivity.
 *
 * Loaded on first use (Settings → General → App lock, the "Lock now" command, Ctrl+Shift+L) and at start when this device
 * has a lock: the inline check in index.html sets <html data-lk> before anything paints, its CSS hides every body child
 * but the lock screen, and render() / renderBody() (js/core/ui-base.js) draw nothing while the attribute is set. This file:
 *  - the lock screen (#appLock): a modal dialog with a label, a live status line, focus kept inside, RTL by inheritance;
 *  - while locked: the content containers are emptied (and kept empty: a MutationObserver), document.title is "Trellis",
 *    scheduled redraws are held (holdRender) and notifications carry no task text (js/tasks/reminders.js sysNotify,
 *    js/platform/platform.js; Web Push: setting or removing the lock re-sends the push subscription with private previews and
 *    updates the service worker's lock flag, js/platform/web-push-settings.js). Sync and backups keep running underneath;
 *  - idle lock (no pointer, key, wheel or touch input for the chosen minutes), lock when the page is hidden;
 *  - wrong attempts: lib/applock.js back-off, the counter stored with the lock record so a reload does not reset it;
 *  - forgotten PIN: after a warning, everything Trellis keeps on this device is erased (the apps' keychain entries,
 *    localStorage, sessionStorage, every IndexedDB database, the runtime caches) and the page reloads empty. Synced copies elsewhere are untouched;
 *  - Settings section "lock" (set, change, remove, idle minutes, lock when hidden, Lock now);
 *  - biometrics in the native shells only where a plugin is already installed (Capacitor NativeBiometric); none is today;
 *  - a passkey (round 10, FULL-MINDWTR 302): in a browser with a platform authenticator (Touch ID, Windows Hello, Android
 *    screen lock) Settings can add one next to the PIN or passphrase (after the current one is typed); the lock screen then
 *    offers "Use passkey". The credential's public key is kept in the lock record and every assertion is checked here
 *    (challenge, origin, RP id hash, user present and verified flags, the signature over authenticatorData ‖ SHA-256 of the
 *    client data). It gates the screen only, exactly like the PIN, unless encryption at rest is on: then the assertion also
 *    evaluates the WebAuthn PRF extension and its output opens a second wrap of the data key (js/security/atrest.js addPrf /
 *    unlockPrf, added with the current passphrase). Without that wrap (no PRF in this browser or authenticator) the lock
 *    screen hides "Use passkey" while the data is sealed (docs/SECURITY-MODEL.md).
 * A PIN-only lock in a web page is a privacy screen, not encryption: see docs/SECURITY-MODEL.md.
 * API: AppLock = {lockNow(), lock(), unlock(secret) → Promise<"ok" | "wrong" | "wait">, fill(el), rec(), locked(), wipe({hash}), key(e),
 *   confirm(secret) / confirmPasskey() / factors() (the second factor for approving a new device, js/sync/devices-ui.js), test}
 * Tests: test/applock.test.js, test/applock.smoke.js (LK-xx). */
"use strict";
const AppLock = (() => {
  const /** @type {any} the page (Capacitor, TrellisAtRest, …) */ W = globalThis; const D = document; const H = D.documentElement;
  const C = AppLockCore; // lib/applock.js, loaded first
  const T = /** @param {string} k @param {any} [v] */ (k, v) => L("lock." + k, v);
  /* passkey (PRF) strings: lazy (locales/lazy.json), the English inline */
  const PRF_ON = () => LX("lock.pkPrfOn", "The passkey also opens this device's encrypted data.");
  const NO_PRF = () => LX("lock.pkNoPrf", "The passkey doesn't open the encrypted data yet, so the lock screen asks for the passphrase.");
  /** @type {{ wiped: number, noReload?: boolean, remote?: number }} */
  const test = { wiped: 0 };
  let locked = false, /** @type {any} */ release = null, /** @type {MutationObserver | null} */ obs = null, /** @type {MutationObserver | null} */ titleObs = null, /** @type {Element[][]} */ parked = [], last = Date.now(), busy = false, mode = "enter", /** @type {any} */ relabel = null;
  const AR = () => W.TrellisAtRest || null; // js/security/atrest.js (encryption at rest), loaded with this file
  /* The lock record; while the library is sealed (encryption at rest) and the record is missing, a passphrase lock stands in
     for it, so the start still asks for the passphrase that opens the data key. */
  const read = () => { let r = null; try { r = C.norm(SafeJSON.or(localStorage.getItem(C.KEY), null)); } catch (e) { r = null; } return r || (AR() && AR().on() ? { v: 1, kind: "pass", kdf: { name: "PBKDF2", hash: "SHA-256", iter: C.ITER }, salt: "", hash: "", idle: 5, hide: true, fails: 0, until: 0 } : null); };
  const sealedNow = () => !!(AR() && AR().waiting()); // the library is sealed and not open yet: only the passphrase opens it
  /** Store the lock record in localStorage (null removes it), then re-send the Web Push preferences so private previews
   * and the service worker's lock flag follow the lock. */
  const write = /** @param {any} r */ r => {
    try { if (r) localStorage.setItem(C.KEY, JSON.stringify(r)); else localStorage.removeItem(C.KEY); } catch (e) { /* storage blocked */ }
    try { W10IUI.pushPrefsSync(); } catch (e) { /* no Web Push here */ } // private push previews and the service worker's lock flag follow the lock
  };
  const CONTAINERS = ["#side", "#viewHead", "#viewBody", "#drawer", "#modalWrap", "#toasts", "#alerts", "#bulkbar", "#tabbar", "#topTitle"];
  /* "Trellis", or "Trellis — <workspace>" (js/projects/workspace-isolation.js fixTitle adds the workspace from its own title observer): accepting
     it keeps the two observers from undoing each other forever. */
  const neutral = () => { if (!/^Trellis( —|$)/.test(D.title)) D.title = "Trellis"; };
  const scrub = () => { parked.forEach(([, ph]) => { if (ph.firstChild) ph.textContent = ""; }); neutral(); };

  /* ---------------------------------------------------------------- locking */
  function lock() {
    if (!read()) { H.removeAttribute("data-lk"); return false; }
    if (locked) return true;
    locked = true; mode = "enter";
    try { const ae = D.activeElement; if (ae && ae !== D.body) ae.blur(); } catch (e) { /* */ }
    try { W9P.flush(); } catch (e) { /* pages not loaded */ }
    H.setAttribute("data-lk", "");
    try { release = holdRender(); } catch (e) { release = null; }
    /* Each content container leaves the document whole and an empty copy (same id and classes) takes its place: what was drawn
       is no longer in the DOM, code that holds the original keeps writing into a detached node, and observers bound to the
       originals (sidebar groups that re-insert themselves) see nothing to repair. Anything written into a copy is removed. */
    parked = CONTAINERS.map(s => D.querySelector(s)).filter(Boolean).map(/** @param {any} el */ el => { const ph = el.cloneNode(false); el.replaceWith(ph); return [el, ph]; });
    scrub();
    [...D.body.children].forEach(/** @param {any} el */ el => { if (el.id !== "appLock") el.inert = true; });
    obs = new MutationObserver(() => { if (locked) scrub(); });
    parked.forEach(([, ph]) => /** @type {MutationObserver} */ (obs).observe(ph, { childList: true, subtree: true, characterData: true }));
    const tEl = D.querySelector("title"); if (tEl) { titleObs = new MutationObserver(() => { if (locked) neutral(); }); titleObs.observe(tEl, { childList: true, characterData: true, subtree: true }); }
    screen();
    try { if (AR() && AR().active()) AR().drop(); } catch (e) { /* encryption at rest: flush, then reload without the key */ }
    let sig = LX("lock.locked", "Trellis is locked"); relabel = setInterval(() => { const s = LX("lock.locked", "Trellis is locked"); if (s !== sig) { sig = s; screen(true); } }, 1000); // the language catalogue arrives after start
    return true;
  }
  /** Unlock the screen: stop the observers, remove the lock screen, put the parked content back, un-inert the body,
   * clear <html data-lk>, release held renders and redraw. */
  function open() {
    locked = false;
    if (obs) obs.disconnect(); if (titleObs) titleObs.disconnect(); obs = titleObs = null; clearInterval(relabel);
    const el = D.getElementById("appLock"); if (el) el.remove();
    parked.forEach(([orig, ph]) => { if (ph.isConnected) ph.replaceWith(orig); }); parked = [];
    [...D.body.children].forEach(/** @param {any} x */ x => { x.inert = false; });
    H.removeAttribute("data-lk"); last = Date.now();
    try { invalidateHeader(); } catch (e) { /* */ }
    const r = release; release = null; if (r) r();
    try { render(); } catch (e) { console.error(e); }
  }
  /* The record went away while this page was locked: erased ("Forgot it?") or removed in another tab. Never open on that: this
     page still holds the library in memory. Reload instead, which starts from what storage now holds (R19-03). */
  const gone = () => { if (!test.noReload) location.reload(); return "wait"; };
  /** Try to unlock with secret: "wait" during the back-off, "wrong" for a bad secret, "ok" after opening. The attempt
   * is counted as failed before the slow check so parallel attempts see the wait (R19-08); success resets the counter.
   * With no lock record it opens, or reloads when the record vanished while locked (gone()). */
  /** @param {string} secret */
  async function unlock(secret) {
    let r = read(); if (!r) return locked ? gone() : (open(), "ok");
    if (C.waitLeft(r, Date.now()) > 0) return "wait";
    /* counted as wrong before the slow check, so attempts made meanwhile (other tabs, parallel calls) see the wait (R19-08) */
    write(C.afterFail(r, Date.now()));
    const sealed = sealedNow(); // encryption at rest: the passphrase must open the data key (no other check)
    const good = sealed ? await AR().unlock(secret).then(() => true, () => false) : await C.verify(r, secret).catch(() => false);
    if (!good) return "wrong";
    let ok = C.afterOk(read() || r);
    if (sealed && !ok.hash) ok = Object.assign(ok, await C.hashSecret(secret)); // the lock record had gone: made again
    write(ok); open(); return "ok";
  }
  /** Approving a new device (js/sync/devices-ui.js): check secret against the lock at that moment, without opening or
   * locking anything. The same counter and back-off as the lock screen: "wait" during a back-off, "wrong" (counted),
   * "ok" (resets it), "none" when this device has no lock. An earlier unlock counts for nothing. */
  /** @param {string} secret */
  async function confirm(secret) {
    const r = read(); if (!r) return "none";
    if (C.waitLeft(r, Date.now()) > 0) return "wait";
    write(C.afterFail(r, Date.now()));
    const good = await C.verify(r, secret).catch(() => false);
    if (!good) return "wrong";
    write(C.afterOk(read() || r)); return "ok";
  }
  /** Approving a new device with the lock's passkey: a fresh assertion (new challenge, user verification required) checked
   * against the stored key (pkVerify) → true; false when there is no passkey, it was cancelled or it does not verify. */
  async function confirmPasskey() { const r = read(); if (!r || !r.pk) return false; try { return (await pkVerify(r.pk)) === true; } catch (e) { return false; } }
  /** What this device can approve with: {pin: lock set ("pin" | "pass"), passkey: a passkey registered}. */
  const factors = () => { const r = read(); return { pin: r ? r.kind : null, passkey: !!(r && r.pk) }; };
  /* "Lock now" locks every open tab of the app (idle and hidden locks stay per tab) */
  // another tab's "Lock now" (inbound boundary, lib/inbound.js): the literal "lock" only
  /** @type {any} */
  let bc = null; try { bc = new BroadcastChannel("trellis-lock"); bc.onmessage = TrellisInbound.guard("bc.lock", { type: "literal", value: "lock" }, () => lock()); } catch (e) { /* no BroadcastChannel */ }
  /** Lock this tab and tell the other tabs (BroadcastChannel). Without a lock set, toasts and opens Settings → General
   * instead. Returns whether it locked. */
  function lockNow() {
    if (lock()) { try { bc.postMessage("lock"); } catch (e) { /* */ } return true; }
    toast(LX("lock.noPin", "Set a PIN first under Settings → General → App lock.")); try { go("settings/general"); } catch (e) { /* */ }
    return false;
  }

  /* ---------------------------------------------------------------- the lock screen */
  const fmtWait = /** @param {number} ms */ ms => { const s = Math.ceil(ms / 1000); return s < 60 ? s + " s" : Math.ceil(s / 60) + " min"; };
  /** @type {any} */
  let tick = null;
  /** @param {string} msg @param {boolean} [err] */
  function status(msg, err) { const st = D.getElementById("lkSt"); if (st) { st.textContent = msg || ""; st.classList.toggle("lk-err", !!err); } }
  /** Show the back-off countdown on the lock screen (status line updated every second, Unlock disabled) while the
   * wrong-attempt wait lasts. Returns false when there is no wait. */
  function waitStatus() {
    clearInterval(tick); const r = read(); const left = r ? C.waitLeft(r, Date.now()) : 0;
    const btn = /** @type {HTMLButtonElement | null} */ (D.getElementById("lkGo")); if (btn) btn.disabled = left > 0;
    if (left <= 0) return false;
    const show = () => { const l = C.waitLeft(read() || {}, Date.now()); if (l <= 0) { clearInterval(tick); status(""); const b = /** @type {HTMLButtonElement | null} */ (D.getElementById("lkGo")); if (b) b.disabled = false; return; } status(LX("lock.wait", "Too many wrong attempts. Try again in {time}.", { time: fmtWait(l) }), true); };
    show(); tick = setInterval(show, 1000); return true;
  }
  /* ---------------------------------------------------------------- passkey (WebAuthn, platform authenticator) */
  const b64 = /** @param {any} u */ u => C.b64(new Uint8Array(u)); // lib/applock.js
  const b64u = /** @param {any} u */ u => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = /** @param {string} s */ s => C.unb64(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4));
  const rnd = /** @param {number} n */ n => { const u = new Uint8Array(n); W.crypto.getRandomValues(u); return u; };
  const sha = /** @param {BufferSource} u */ async u => new Uint8Array(await W.crypto.subtle.digest("SHA-256", u));
  /** A platform authenticator that verifies the user is there (a secure page: https or localhost). */
  async function pkAvailable() {
    try { return !!(W.isSecureContext && W.PublicKeyCredential && navigator.credentials && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
  }
  /** Make a passkey for this device's lock (asking for the PRF extension, used with encryption at rest): {id, spki, alg},
   * or throws (cancelled, unsupported). */
  async function pkCreate() {
    const cred = /** @type {any} */ (await navigator.credentials.create({ publicKey: { rp: { name: "Trellis" }, user: { id: rnd(16), name: "Trellis app lock", displayName: LX("lock.pkUser", "App lock on this device") }, challenge: rnd(32), pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none", extensions: { prf: {} } } }));
    const res = cred && cred.response; const spki = res && res.getPublicKey ? res.getPublicKey() : null; const alg = res && res.getPublicKeyAlgorithm ? res.getPublicKeyAlgorithm() : 0;
    if (!spki || (alg !== -7 && alg !== -257)) throw new Error(LX("lock.pkNoKey", "This browser can't use a passkey for the lock."));
    return { id: b64u(cred.rawId), spki: b64(spki), alg };
  }
  /** An ECDSA signature in DER (what authenticators give) → the raw r ‖ s WebCrypto checks (32 bytes each for P-256). */
  /** @param {ArrayBuffer} der */
  function derToRaw(der) {
    const d = new Uint8Array(der); let i = 2; if (d[1] & 0x80) i += d[1] & 0x7f;
    const part = () => { if (d[i] !== 2) throw new Error("bad sig"); const len = d[i + 1]; let v = d.slice(i + 2, i + 2 + len); i += 2 + len; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
    const r = part(), s = part(); const out = new Uint8Array(64); out.set(r, 0); out.set(s, 32); return out;
  }
  /** Ask for the lock's passkey and check the assertion against its stored public key → true when it opens the lock.
   * o.prf (a PRF input, base64): the assertion also evaluates the PRF extension and o.out receives its output (bytes),
   * when the authenticator gave one. */
  /** @param {any} pk @param {any} [o] */
  async function pkVerify(pk, o) {
    const challenge = rnd(32);
    const a = /** @type {any} */ (await navigator.credentials.get(/** @type {any} */ ({ publicKey: Object.assign({ challenge, allowCredentials: [{ type: "public-key", id: unb64u(pk.id) }], userVerification: "required", timeout: 60000 }, o && o.prf ? { extensions: { prf: { eval: { first: C.unb64(o.prf) } } } } : {}) })));
    if (!a || b64u(a.rawId) !== pk.id) return false;
    const r = a.response; const cdj = new Uint8Array(r.clientDataJSON); const ad = new Uint8Array(r.authenticatorData);
    const cd = SafeJSON.or(new TextDecoder().decode(cdj), null);
    if (!cd || cd.type !== "webauthn.get" || cd.challenge !== b64u(challenge) || cd.origin !== location.origin) return false;
    if (ad.length < 37 || b64(ad.slice(0, 32)) !== b64(await sha(new TextEncoder().encode(location.hostname)))) return false; // the RP id hash
    if ((ad[32] & 0x05) !== 0x05) return false; // user present (0x01) and verified (0x04)
    const data = new Uint8Array(ad.length + 32); data.set(ad, 0); data.set(await sha(cdj), ad.length);
    const ec = pk.alg === -7;
    const key = await W.crypto.subtle.importKey("spki", C.unb64(pk.spki), ec ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const good = await W.crypto.subtle.verify(ec ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" }, key, ec ? derToRaw(r.signature) : r.signature, data);
    if (good && o && o.prf) { try { const f = a.getClientExtensionResults().prf.results.first; if (f) o.out = new Uint8Array(f); } catch (e) { /* no PRF output */ } }
    return good;
  }
  /** Encryption at rest: let passkey pk open the data key too. A fresh PRF input, an assertion that evaluates it, and the
   * data key (opened with pass, which must be right) wrapped under a key derived from the output → true; false when this
   * browser or authenticator gives no PRF output (then the passkey stays hidden while the data is sealed). */
  /** @param {any} pk @param {string} pass */
  async function pkPrf(pk, pass) {
    const o = { prf: AR().newPrfSalt(), out: null };
    if (!(await pkVerify(pk, o)) || !o.out) return false;
    return AR().addPrf(pass, pk.id, o.prf, o.out);
  }
  /** pkPrf, then say whether the passkey opens the encrypted data now (any failure: it does not). */
  /** @param {any} pk @param {string} pass */
  async function pkPrfSay(pk, pass) {
    let prf = false; try { prf = await pkPrf(pk, pass); } catch (e) { prf = false; }
    say(prf ? PRF_ON() : NO_PRF(), !prf);
  }
  /** The lock screen's "Use passkey": a verified assertion opens the screen; while the data is sealed it must also give the
   * PRF output that opens the data key (never the screen alone). → true when it opened. */
  /** @param {any} r */
  async function pkUnlock(r) {
    if (!sealedNow()) return (await pkVerify(r.pk)) === true;
    const o = { prf: AR().prfSalt(r.pk.id), out: null };
    if (!o.prf || !(await pkVerify(r.pk, o)) || !o.out) return false;
    return AR().unlockPrf(r.pk.id, o.out).then(() => true, () => false);
  }
  /** "Use passkey" is offered: a passkey is set and, while the data is sealed, it has a wrap of the data key. */
  const pkShown = /** @param {any} r */ r => !!r.pk && (!sealedNow() || !!AR().prfSalt(r.pk.id));
  function bio() { try { const P = W.Capacitor && W.Capacitor.Plugins; return (P && P.NativeBiometric) || null; } catch (e) { return null; } }
  /** Draw the lock screen dialog (#appLock): the forgotten-PIN wipe warning, or the PIN / passphrase form with Unlock,
   * passkey and biometric buttons where available and Forgot. keep keeps the typed value across a redraw. */
  /** @param {boolean} [keep] */
  function screen(keep) {
    const r = read(); if (!r) return;
    let el = D.getElementById("appLock"); const prev = keep && el && D.getElementById("lkIn") ? /** @type {HTMLInputElement} */ (D.getElementById("lkIn")).value : "";
    if (!el) { el = D.createElement("div"); el.id = "appLock"; D.body.appendChild(el); }
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "lkT"); el.dir = H.dir || "auto";
    if (mode === "forgot") {
      el.setAttribute("aria-describedby", "lkWb");
      el.innerHTML = `<div class="lk-box"><h1 id="lkT">${esc(LX("lock.wipeT", "Erase this device's data?"))}</h1><p id="lkWb">${esc(LX("lock.wipeBody", "Without the PIN, the only way back in is to erase everything Trellis keeps on this device: tasks, pages, files, settings and the sync setup. Copies on your sync server, in your sync folder or on other devices stay; set up sync again to get them back. This can't be undone."))}</p>
        <div class="lk-row"><button type="button" class="btn" id="lkBack">${esc(L("common.cancel"))}</button><button type="button" class="btn danger" id="lkWipe">${esc(LX("lock.wipeGo", "Erase and start over"))}</button></div></div>`;
      /** @type {HTMLElement} */ (D.getElementById("lkBack")).onclick = () => { mode = "enter"; screen(); };
      /** @type {HTMLElement} */ (D.getElementById("lkWipe")).onclick = () => wipe();
      /** @type {HTMLElement} */ (D.getElementById("lkBack")).focus();
    } else {
      el.removeAttribute("aria-describedby");
      const pin = r.kind === "pin";
      el.innerHTML = `<form class="lk-box" id="lkForm" autocomplete="off" novalidate><div class="lk-ic" aria-hidden="true">🔒</div><h1 id="lkT">${esc(LX("lock.locked", "Trellis is locked"))}</h1>
        <label for="lkIn">${esc((pin ? LX("lock.enterPin", "Enter your PIN") : LX("lock.enterPass", "Enter your passphrase")))}</label>
        <input class="ctl" id="lkIn" type="password" ${pin ? 'inputmode="numeric" pattern="[0-9]*"' : ""} autocomplete="off" spellcheck="false" required aria-describedby="lkSt">
        <p id="lkSt" class="lk-st" role="status" aria-live="polite"></p>
        <div class="lk-row"><button type="submit" class="btn primary" id="lkGo">${esc(L("p2p.unlock"))}</button>${bio() && !sealedNow() ? `<button type="button" class="btn" id="lkBio">${esc(LX("lock.bio", "Use biometrics"))}</button>` : ""}${pkShown(r) ? `<button type="button" class="btn" id="lkPk">${esc(T("pkUse"))}</button>` : ""}</div>
        <button type="button" class="btn sm afp-ghost lk-forgot" id="lkForgot">${esc(LX("lock.forgot", "Forgot it?"))}</button></form>`;
      const inp = /** @type {HTMLInputElement} */ (D.getElementById("lkIn")); inp.value = prev;
      /** @type {HTMLElement} */ (D.getElementById("lkForm")).addEventListener("submit", async e => {
        e.preventDefault(); e.stopPropagation(); if (busy) return; const v = inp.value; if (!v) return;
        busy = true; const res = await unlock(v); busy = false;
        if (res === "ok") return;
        inp.value = ""; inp.focus();
        if (!waitStatus()) status(T("wrong", { count: (read() || {}).fails || 0 }), true);
      });
      /** @type {HTMLElement} */ (D.getElementById("lkForgot")).onclick = () => { mode = "forgot"; screen(); };
      const pkb = D.getElementById("lkPk"); if (pkb) pkb.onclick = async () => { const r0 = read(); if (!r0 || !r0.pk || busy) return; busy = true; let ok = false; try { ok = await pkUnlock(r0); } catch (e) { ok = false; } busy = false; if (ok) { write(C.afterOk(read() || r0)); open(); } else status(LX("lock.pkFail", "The passkey didn't open the lock. Try again or enter your PIN or passphrase."), true); };
      const b = D.getElementById("lkBio"); if (b) b.onclick = () => { const P = bio(); if (!P) return; Promise.resolve(P.verifyIdentity({ reason: LX("lock.locked", "Trellis is locked"), title: "Trellis" })).then(() => { const r = read(); if (r) write(C.afterOk(r)); open(); }, () => {}); };
      waitStatus(); inp.focus();
    }
  }
  /* focus stays inside the lock screen; called by js/core/ui-base.js's window guard, which stops every app key listener while locked */
  /** @param {Event & { key?: string, shiftKey?: boolean }} e any event while locked (js/core/ui-base.js window guard) */
  function key(e) {
    if (!locked) return;
    const el = D.getElementById("appLock"); if (!el) return;
    e.stopImmediatePropagation(); // no shortcut of the app runs while locked
    if (e.key === "Escape") { e.preventDefault(); if (mode === "forgot") { mode = "enter"; screen(); } return; }
    if (e.key !== "Tab") { if (!el.contains(/** @type {Node} */ (e.target))) { const i = D.getElementById("lkIn") || el.querySelector("button"); if (i) i.focus(); } return; }
    const f = [...el.querySelectorAll("button:not([disabled]),input")]; if (!f.length) return;
    const i = f.indexOf(/** @type {HTMLElement} */ (D.activeElement)); e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
  D.addEventListener("focusin", e => { if (!locked) return; const el = D.getElementById("appLock"); if (el && !el.contains(/** @type {Node} */ (e.target))) { const i = D.getElementById("lkIn") || el.querySelector("button"); if (i) i.focus(); } }, true);

  /* ---------------------------------------------------------------- forgotten PIN: erase this device */
  /** @param {{ hash?: string }} [o] */
  async function wipe(o = {}) {
    test.wiped++;
    const names = new Set(["trellis-web", "trellis-atrest", "trellis-vault", "trellis-w7d-files", "trellis-afa", "trellis-dochist", "trellis-autobackup-v1", "w5b-obs", "trellis-lockflag"]);
    try { (await indexedDB.databases()).forEach(d => d && d.name && names.add(d.name)); } catch (e) { /* older browsers: the known names */ }
    try { await W.TrellisVault.wipeNative(); } catch (e) { /* the browser: no keychain (js/platform/platform.js in the apps) */ }
    neuter();
    try { localStorage.clear(); } catch (e) { /* */ }
    try { sessionStorage.clear(); } catch (e) { /* */ }
    await Promise.all([...names].map(n => new Promise(/** @param {(v?: any) => void} res */ res => { try { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch (e) { res(); } })));
    try { for (const k of await caches.keys()) if (/^trellis-rt/.test(k)) await caches.delete(k); } catch (e) { /* no Cache API */ }
    if (o.hash) { try { history.replaceState(null, "", location.pathname + location.search + "#" + o.hash); } catch (e) { /* keep the address */ } } // a removed device's notice after the reload (js/sync/devices.js)
    if (!test.noReload) location.reload();
  }
  /* this page must not write anything back while it unloads (pagehide flushes, open IndexedDB connections) */
  function neuter() {
    const no = () => { throw new Error("wiped"); };
    try { Storage.prototype.setItem = function () {}; IDBObjectStore.prototype.put = no; IDBObjectStore.prototype.add = no; IDBFactory.prototype.open = no; } catch (e) { /* */ }
  }
  /* Another tab erased this device (localStorage.clear()): every tab, locked or not, writes nothing back from memory and reloads
     (R19-03, R19-11). The lock removed in another tab while this one is locked: this one reloads. */
  W.addEventListener("storage", /** @param {StorageEvent} e */ e => {
    if (e.key === null) { test.remote = (test.remote || 0) + 1; neuter(); gone(); return; }
    if (!locked || e.key !== C.KEY || e.newValue) return;
    test.remote = (test.remote || 0) + 1;
    gone();
  });

  /* ---------------------------------------------------------------- idle and hidden */
  /* The 5 s tick is throttled or frozen in a background tab, a frozen page, the back/forward cache or a suspended app, so the
     idle time is also checked the moment the page is back (visible, pageshow, resume, focus) and before input counts: the
     first input after the idle time locks rather than restarting the timer. Locking never waits for a reload. */
  const idleCheck = () => { if (locked) return false; const r = read(); if (r && r.idle && Date.now() - last >= r.idle * 60000) return lock(); return false; };
  const hideCheck = () => { if (locked) return; const r = read(); if (r && r.hide) lock(); };
  const touch = () => { const n = Date.now(); if (n - last >= 60000 && idleCheck()) return; last = n; }; // 1 minute: the shortest idle choice
  ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"].forEach(n => W.addEventListener(n, touch, { capture: true, passive: true }));
  setInterval(idleCheck, 5000);
  D.addEventListener("visibilitychange", () => { if (D.visibilityState === "hidden") hideCheck(); else idleCheck(); });
  // leaving into the back/forward cache: locked first when "lock when hidden" is on, so the kept page is the lock screen
  W.addEventListener("pagehide", hideCheck);
  W.addEventListener("pageshow", /** @param {PageTransitionEvent} e */ e => { if (e && e.persisted) { hideCheck(); idleCheck(); } });
  D.addEventListener("resume", idleCheck); // Page Lifecycle: a frozen tab thawed
  W.addEventListener("focus", idleCheck);
  try { if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.onResume) TrellisPlatform.onResume(idleCheck); } catch (e) { /* the native apps' resume */ }

  /* ---------------------------------------------------------------- Settings → General → App lock */
  let msg = "", msgErr = false;
  const kindOf = /** @param {any} f */ f => (f.k && f.k.value === "pass" ? "pass" : "pin");
  /** The form error for a new PIN or passphrase and its repeat: too short or weak, or the two differ; "" when fine. */
  const errOf = /** @param {string} kind @param {string} a @param {string} b */ (kind, a, b) => { const c = C.check(kind, a); return c ? (c === "pin" ? LX("lock.errPin", "A PIN is 4 to 12 digits.") : LX("lock.errPass", "Use a passphrase of at least 6 characters.")) : a !== b ? LX("lock.errMatch", "The two entries don't match.") : ""; };
  /** Settings → General → App lock: without a lock, the form to set a PIN or passphrase; with one, idle minutes, lock
   * when hidden, Lock now, passkey add / remove, change and remove forms, and the current message. */
  function setHTML() {
    const r = read(); const note = msg ? `<p class="lk-note ${msgErr ? "lk-err" : ""}" role="status">${esc(msg)}</p>` : "";
    // a/b: the new secret and its repeat (data-pw / data-pw2: the strength meter for a passphrase, package l-crypto)
    const pw = /** @param {string} n @param {string} label @param {string} ac */ (n, label, ac) => `<label>${esc(label)}<input class="ctl" type="password" name="${n}" autocomplete="${ac}"${n === "a" ? " data-pw" : n === "b" ? " data-pw2" : ""} required></label>`;
    const meter = `<div class="pw-meter" data-pw-meter aria-live="polite"></div>`;
    const atr = AR() && AR().on(); const priv = `<p class="muted lk-privacy">${esc(atr ? LX("atrest.privacyOn", "Your data on this device is encrypted with the lock passphrase. Sync and backups wait while Trellis is locked.") : LX("lock.privacy", "It hides Trellis on this device but doesn't encrypt your data on disk. Sync and backups keep running while it's locked."))}</p>`;
    if (!r) return `<p class="muted">${esc(LX("lock.intro", "Ask for a PIN or passphrase when Trellis opens and after a time without use. It hides your data from other people using this device, but does not encrypt it."))}</p><p class="muted lk-privacy">${esc(LX("lock.privacy", "It hides Trellis on this device but doesn't encrypt your data on disk. Sync and backups keep running while it's locked."))}</p>${note}<form data-form="lk-on" autocomplete="off"><div class="fl-field" role="radiogroup" aria-label="${esc(T("title"))}"><label class="switch"><input type="radio" name="k" value="pin" checked><span>${esc(LX("lock.kindPin", "PIN (4–12 digits)"))}</span></label><label class="switch"><input type="radio" name="k" value="pass"><span>${esc(LX("lock.kindPass", "Passphrase (6 or more characters)"))}</span></label></div>
      <div class="fl-grid">${pw("a", LX("lock.new", "New PIN or passphrase"), "new-password")}${pw("b", LX("lock.repeat", "Repeat it"), "new-password")}</div>${meter}<div class="fl-inline"><button type="submit" class="btn primary">${esc(LX("lock.turnOn", "Turn on app lock"))}</button></div></form>`;
    const opt = /** @param {number} m */ m => `<option value="${m}" ${r.idle === m ? "selected" : ""}>${esc(m ? T("min", { count: m }) : LX("ix.lit.never", "Never"))}</option>`;
    return `<p class="muted">${esc(LX("lock.intro", "Ask for a PIN or passphrase when Trellis opens and after a time without use. It hides your data from other people using this device, but does not encrypt it."))}</p>${priv}<p>${esc(LX("lock.on", "App lock is on for this device."))}</p>${note}
      <div class="fl-grid"><label>${esc(LX("lock.idle", "Lock after inactivity"))}<select class="ctl" data-act-change="lk-idle">${C.IDLE_CHOICES.map(opt).join("")}</select></label></div>
      <label class="switch"><input type="checkbox" data-act-change="lk-hide" ${r.hide ? "checked" : ""}><span>${esc(LX("lock.hide", "Lock when Trellis is hidden or minimised"))}</span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="lk-now">${esc(T("now"))} <span class="muted">Ctrl+Shift+L</span></button></div>
      ${r.pk ? `<div class="lk-pk" data-lk-pk="on"><p>${esc(LX("lock.pkOn", "Passkey unlock is on: the lock screen offers your fingerprint, face or device PIN. Your PIN or passphrase still works."))}</p>${atr ? (AR().prfSalt(r.pk.id) ? `<p class="muted" data-lk-prf="on">${esc(PRF_ON())}</p>` : `<form data-form="lk-pk-prf" autocomplete="off"><p class="muted">${esc(NO_PRF())}</p><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"), "current-password")}</div><div class="fl-inline"><button type="submit" class="btn sm">${esc(LX("lock.pkPrf", "Let the passkey open it"))}</button></div></form>`) : ""}<div class="fl-inline"><button type="button" class="btn sm" data-act="lk-pk-off">${esc(LX("lock.pkRemove", "Remove the passkey"))}</button></div></div>` : pkOk ? `<form data-form="lk-pk-add" class="lk-pk" autocomplete="off"><p class="muted">${esc(LX("lock.pkIntro", "Unlock with a passkey (fingerprint, face or device PIN) as well as your PIN or passphrase. Like the PIN, it hides Trellis; it doesn't encrypt anything. Type your current PIN or passphrase to add one."))}</p><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"), "current-password")}</div><div class="fl-inline"><button type="submit" class="btn">${esc(LX("lock.pkAdd", "Add a passkey"))}</button></div></form>` : ""}
      <form data-form="lk-chg" autocomplete="off"><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"), "current-password")}${pw("a", LX("lock.new", "New PIN or passphrase"), "new-password")}${pw("b", LX("lock.repeat", "Repeat it"), "new-password")}</div>
      <div class="fl-field" role="radiogroup" aria-label="${esc(T("title"))}"><label class="switch"><input type="radio" name="k" value="pin" ${r.kind === "pin" ? "checked" : ""}><span>${esc(LX("lock.kindPin", "PIN (4–12 digits)"))}</span></label><label class="switch"><input type="radio" name="k" value="pass" ${r.kind === "pass" ? "checked" : ""}><span>${esc(LX("lock.kindPass", "Passphrase (6 or more characters)"))}</span></label></div>
      ${meter}<div class="fl-inline"><button type="submit" class="btn">${esc(LX("lock.change", "Change PIN or passphrase"))}</button></div></form>
      <form data-form="lk-off" autocomplete="off"><div class="fl-grid">${pw("c", LX("lock.current", "Current PIN or passphrase"), "current-password")}</div><div class="fl-inline"><button type="submit" class="btn danger">${esc(LX("lock.remove", "Remove app lock"))}</button></div></form>${AR() ? AR().html(r) : ""}`;
  }
  let pkOk = false; // a platform authenticator is there (checked once, then the section is drawn again)
  /** @param {HTMLElement | null} [el] */
  function fill(el) { el = el || D.getElementById("lkSet"); if (el) el.innerHTML = setHTML(); }
  pkAvailable().then(v => { if (v !== pkOk) { pkOk = v; fill(); } });
  const say = /** @param {string} m @param {boolean} [err] */ (m, err) => { msg = m; msgErr = !!err; fill(); setTimeout(() => { msg = ""; }, 0); };
  /** Check the current PIN typed in a settings form f (field c) with the same back-off and count-first rule as the lock
   * screen. Returns the reset lock record when it is right, else null (with the message shown). */
  /** @param {any} f */
  async function checkCur(f) {
    const r = read(); if (!r) return null;
    if (C.waitLeft(r, Date.now()) > 0) { say(LX("lock.wait", "Too many wrong attempts. Try again in {time}.", { time: fmtWait(C.waitLeft(r, Date.now())) }), true); return null; }
    write(C.afterFail(r, Date.now())); // counted first, as on the lock screen (R19-08)
    if (!(await C.verify(r, f.c.value))) { say(LX("lock.errWrong", "The current PIN or passphrase is wrong."), true); return null; }
    return C.afterOk(read() || r);
  }
  /** A new passphrase (not a PIN) must pass the sync passphrase rules (lib/pass-strength.js through js/security/pass-ui.js,
   * Lazy group "passcheck"): 12+ characters, not common, no names Trellis knows. → message or "". */
  const weakPass = /** @param {string} kind @param {string} v */ (kind, v) => (kind !== "pass" ? Promise.resolve("") : Lazy.load("passcheck").then(() => PassUI.block(v), () => (String(v).length < 12 ? LX("pwq.short", "Use at least {n} characters.", { n: 12 }) : "")));
  Object.assign(ACT, {
    "form:lk-on": /** @param {any} f */ async f => {
      if (read()) return fill(); // a lock set meanwhile (another tab): replacing it needs the current secret (lk-chg)
      const kind = kindOf(f); const e = errOf(kind, f.a.value, f.b.value); if (e) return say(e, true);
      const w = await weakPass(kind, f.a.value); if (w) return say(w, true);
      const h = await C.hashSecret(f.a.value);
      if (read()) return fill();
      write(Object.assign({ v: 1, kind, idle: 5, hide: true, fails: 0, until: 0 }, h)); last = Date.now(); say(LX("lock.changed", "App lock saved."));
    },
    "form:lk-chg": /** @param {any} f */ async f => {
      const kind = kindOf(f); const e = errOf(kind, f.a.value, f.b.value); if (e) return say(e, true);
      const w = await weakPass(kind, f.a.value); if (w) return say(w, true);
      if (AR() && AR().on() && kind !== "pass") return say(LX("atrest.keepPass", "While this device's data is encrypted, the lock must stay a passphrase."), true); // the data key needs a passphrase
      const r = await checkCur(f); if (!r) return;
      if (AR() && AR().on()) { try { await AR().rewrap(f.c.value, f.a.value); } catch (x) { write(r); return say(LX("lock.errWrong", "The current PIN or passphrase is wrong."), true); } } // the same data key, wrapped for the new passphrase
      write(Object.assign(r, { kind }, await C.hashSecret(f.a.value))); say(LX("lock.changed", "App lock saved."));
    },
    "form:lk-off": /** @param {any} f */ async f => { if (AR() && AR().on()) return say(LX("atrest.offFirst", "Stop encrypting this device's data first."), true); const r = await checkCur(f); if (!r) return; write(null); say(LX("lock.removed", "App lock removed.")); },
    "lk-idle": /** @param {any} el */ el => { const r = read(); if (!r) return; r.idle = +el.value; write(C.norm(r)); },
    "lk-hide": /** @param {any} el */ el => { const r = read(); if (!r) return; r.hide = !!el.checked; write(r); },
    "lk-now": () => lockNow(),
    /* round 10: a passkey next to the PIN or passphrase (the current one first: adding a way in is a change to the lock) */
    "form:lk-pk-add": /** @param {any} f */ async f => {
      const r = await checkCur(f); if (!r) return;
      let pk; try { pk = await pkCreate(); } catch (/** @type {any} */ e) { write(r); return say(LX("lock.pkErr", "No passkey was added: {msg}", { msg: String((e && e.message) || e).slice(0, 120) }), true); }
      write(Object.assign({}, read() || r, { pk }));
      if (!(AR() && AR().on())) return say(LX("lock.pkDone", "Passkey added."));
      await pkPrfSay(pk, f.c.value); // encryption at rest: a wrap of the data key for it
    },
    /* encryption at rest: let the passkey open the data key too (the current passphrase opens it for the new wrap) */
    "form:lk-pk-prf": /** @param {any} f */ async f => {
      const r = await checkCur(f); if (!r) return; write(r); if (!r.pk || !AR()) return fill();
      await pkPrfSay(r.pk, f.c.value);
    },
    "lk-pk-off": () => { const r = read(); if (!r) return; delete r.pk; try { if (AR()) AR().dropPrf(); } catch (e) { /* */ } write(r); say(LX("lock.pkRemoved", "Passkey removed.")); },
  });

  addStyle(`#appLock{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--bg);color:var(--fg)}
  #appLock .lk-box{display:flex;flex-direction:column;gap:10px;width:min(360px,100%);text-align:center}
  #appLock h1{font-size:1.3rem;margin:0}#appLock .lk-ic{font-size:2rem}#appLock .ctl{text-align:center;font-size:1.2rem;letter-spacing:.2em}
  #appLock .lk-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}#appLock .lk-st{min-height:1.4em;margin:0}
  .lk-err{color:var(--p1)}#appLock .lk-forgot{align-self:center}#appLock p{margin:0;text-align:start}`);
  return { lockNow, lock, unlock, fill, html: setHTML, wipe, rec: read, locked: () => locked, key, test, pkVerify, pkAvailable, confirm, confirmPasskey, factors };
})();
/* Locked at start: lock once every page script has run, so modules that keep a container they found at load keep the original. */
if (document.documentElement.hasAttribute("data-lk")) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => AppLock.lock()); else AppLock.lock(); }
