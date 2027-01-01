/* Encryption of this device's data by default: the first-start dialog (prefix ars, strings ars.*, locales/lazy.json;
 * docs/SECURITY-MODEL.md "App lock"; CONTRACT.md "Encryption at rest" → First start). It asks for a passphrase, sets it as
 * the app lock (js/security/applock.js setLock) and encrypts the library and the stores beside it (js/security/atrest.js
 * enable). Going without is possible and has to be confirmed. Views: new (a passphrase: strength rules, repeat, Generate),
 * have (this device already has a passphrase lock: type it), skip (what going without means), done (offers a passkey).
 * The choice, "on" or "skip", stays on this device (localStorage "trellis-atrest-ask-v1"; never synced). Escape or a click
 * outside is no choice: the question returns at the next start. Not asked where encryption isn't available (the claude.ai
 * host, the sandbox) or with a PIN lock (changing that needs the PIN: Settings → General → App lock).
 * Loaded on first use by js/core/ui-render.js (atRestAsk at start; the button in Settings → App lock).
 * Registers: AtRestSetup (ask, open); ACT ars-view, ars-skip-go, ars-pk, ars-done; forms ars-on, ars-have.
 * Tests: test/atrest-default.smoke.js. */
"use strict";
const AtRestSetup = (() => {
  const T = LXP("ars.");
  const V = { view: "new", msg: "", err: false, busy: false, pass: "" };
  /** @type {null | (() => void)} */ let answered = null;
  /** Keep the answer and let the start go on (the quick tour waits for it). @param {"on" | "skip"} v */
  const record = v => { lsSetJSON("trellis-atrest-ask-v1", v); if (answered) answered(); };
  /** The message line (polite live region, so a screen reader hears refusals and progress). */
  const msgHTML = () => `<p class="ars-msg ${V.err ? "ars-err" : ""}" role="status" aria-live="polite" data-ars-msg>${esc(V.msg)}</p>`;
  const field = (name, label, more) => `<label>${esc(label)}<input class="ctl" type="password" name="${name}" required ${more}></label>`;
  /** What both passphrase views end with: no recovery (to be ticked), the message, the button, and the way to go without. */
  const endHTML = () => `<p>${esc(T("lost", "There is no way to recover the passphrase. If you forget it, this device's copy is lost; only what you have synced or backed up elsewhere can come back."))}</p>
      <label class="switch"><input type="checkbox" name="ack"><span>${esc(T("ack", "I have saved the passphrase somewhere safe."))}</span></label>${msgHTML()}
      <div class="row-btns"><button type="submit" class="btn primary">${ic("lock")}${esc(T("go", "Encrypt this device's data"))}</button></div>
      <div class="row-btns ars-skip"><button type="button" class="btn" data-act="ars-view" data-v="skip">${esc(T("skip", "Continue without encryption"))}</button></div>`;
  const VIEWS = {
    new: () => `<h2>${esc(T("title", "Protect the data on this device"))}</h2>
      <p>${esc(T("intro", "Trellis encrypts your tasks, notes and files on this device with a passphrase only you know. Someone who takes or copies this device's storage then can't read them. You enter the passphrase when Trellis opens, and after 15 minutes without use."))}</p>
      <form data-form="ars-on" autocomplete="off"><div class="fl-grid">${field("pass", T("pass", "Passphrase"), 'autocomplete="new-password" minlength="12" data-pw')}${field("pass2", T("again", "Repeat the passphrase"), 'autocomplete="new-password" minlength="12" data-pw2')}</div>
      ${pxPwExtras()}${endHTML()}</form>`,
    have: () => `<h2>${esc(T("title", "Protect the data on this device"))}</h2>
      <p>${esc(T("have", "Trellis is locked with a passphrase, but the data behind the lock is not encrypted yet. Enter the lock's passphrase to encrypt it."))}</p>
      <form data-form="ars-have" autocomplete="off"><div class="fl-grid">${field("pass", T("pass", "Passphrase"), 'autocomplete="current-password"')}</div>${endHTML()}</form>`,
    skip: () => `<h2>${esc(T("titleSkip", "Keep this device's data unencrypted?"))}</h2>
      <p data-ars-consequence>${esc(T("skipText", "Anyone who can use this device's account, or who takes or copies its storage, can then read your tasks, notes and files. A PIN or passphrase lock alone hides them on the screen only."))}</p>
      <p class="muted">${esc(T("skipLater", "You can turn encryption on at any time in Settings → General → App lock, which shows “Not encrypted” until then."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="ars-view" data-v="back">${esc(T("back", "Go back"))}</button><button type="button" class="btn danger" data-act="ars-skip-go">${esc(T("skipGo", "Keep it unencrypted"))}</button></div>`,
    done: () => `<h2>${esc(T("titleDone", "This device's data is encrypted"))}</h2>
      <p>${esc(T("pkText", "You can add a passkey to open Trellis with your fingerprint, face or this device's PIN. The passphrase keeps working."))}</p>${msgHTML()}
      <div class="row-btns"><button type="button" class="btn primary" data-act="ars-pk">${esc(T("pkAdd", "Add a passkey"))}</button><button type="button" class="btn" data-act="ars-done">${esc(T("pkNo", "Not now"))}</button></div>`,
  };
  /** Draw the current view in the dialog (openModal: role dialog, named by the heading, focus inside, Tab kept in); nothing in it
   * can be used while the data is being encrypted. */
  const draw = () => openModal(`<div class="ars-dlg" data-ars="${V.view}"><fieldset ${V.busy ? "disabled" : ""}>${VIEWS[V.view]()}</fieldset></div>`);
  const shown = () => !!document.querySelector("#modalWrap:not([hidden]) .ars-dlg");
  /** Show a message in the open view without redrawing it, so what was typed stays. @param {string} m */
  const refuse = m => { V.msg = m; V.err = true; const p = document.querySelector("[data-ars-msg]"); if (p) { p.textContent = m; p.classList.add("ars-err"); } };
  const first = () => (AppLock.rec() ? "have" : "new");
  /** Open the dialog (js/security/applock.js and atrest.js are loaded) → false when there is nothing to choose here. */
  function open() {
    const lock = AppLock.rec(); if (TrellisAtRest.on() || !TrellisAtRest.available() || (lock && lock.kind !== "pass")) return false;
    if (!V.busy) Object.assign(V, { view: first(), msg: "", err: false }); draw(); return true;
  }
  /** At start: ask once no other dialog is open. Resolves when there is an answer, or nothing to ask. */
  async function ask() {
    await appLock(); if (TrellisAtRest.on()) return record("on");
    while (!document.getElementById("modalWrap").hidden || isLocked()) await new Promise(r => setTimeout(r, 500));
    if (open()) await new Promise(r => { answered = () => r(undefined); });
  }
  /** Encrypt with pass. fresh: set it as the lock first, and take that lock away again when encrypting fails.
   * @param {string} pass @param {boolean} fresh */
  async function run(pass, fresh) {
    Object.assign(V, { busy: true, err: false, msg: LX("atrest.busyOn", "Encrypting this device's data… Keep Trellis open.") }); draw();
    let mine = false;
    try {
      if (fresh && !(mine = await AppLock.setLock("pass", pass, { idle: 15, hide: false }))) throw Error(T("other", "a lock was set in another tab"));
      await TrellisAtRest.enable(pass);
    } catch (/** @type {any} */ e) {
      if (mine) AppLock.clearLock();
      Object.assign(V, { busy: false, view: first(), err: true, msg: LX("atrest.err", "Encryption wasn't turned on: {msg}. Your data is unchanged.", { msg: String((e && (e.code || e.message)) || e).slice(0, 120) }) }); return draw();
    }
    V.busy = false; V.msg = ""; record("on"); AppLock.fill();
    if (shown() && !(AppLock.rec() || {}).pk && await AppLock.pkAvailable()) { V.view = "done"; V.pass = pass; return draw(); }
    if (shown()) closeModal(); toast(LX("atrest.done", "This device's data is now encrypted."));
  }
  const unticked = f => { if (!f.ack.checked) refuse(T("ackNeeded", "Save the passphrase somewhere safe, then tick the box.")); return !f.ack.checked; };
  ACT["form:ars-on"] = async f => {
    const pass = f.pass.value;
    if (V.busy) return; if (pass !== f.pass2.value) return refuse(T("mismatch", "The two passphrases are different."));
    const weak = await pxPwBlock(pass); // 12+ characters, not common, no names Trellis knows (lib/pass-strength.js)
    if (weak) return refuse(weak);
    if (!unticked(f) && !V.busy) await run(pass, true);
  };
  ACT["form:ars-have"] = async f => {
    const pass = f.pass.value; if (V.busy || unticked(f)) return;
    const v = await AppLock.confirm(pass); // the lock's own counter and back-off
    if (v !== "ok") return refuse(v === "wait" ? T("wait", "Too many wrong attempts. Wait a little, then try again.") : T("wrong", "That passphrase is wrong."));
    await run(pass, false);
  };
  ACT["ars-view"] = el => { Object.assign(V, { view: el.dataset.v === "skip" ? "skip" : first(), msg: "", err: false }); draw(); };
  ACT["ars-skip-go"] = () => { closeModal(); record("skip"); AppLock.fill(); };
  ACT["ars-done"] = () => { V.pass = ""; closeModal(); };
  ACT["ars-pk"] = async () => {
    if (V.busy) return; V.busy = true; const r = await AppLock.addPasskey(V.pass); V.busy = false;
    if (!r.ok) return refuse(r.msg);
    V.pass = ""; closeModal(); AppLock.fill(); toast(r.msg);
  };
  addStyle(`.ars-dlg fieldset,.ars-dlg form{display:flex;flex-direction:column;gap:10px;min-width:0;margin:0;padding:0;border:0}.ars-dlg{max-width:560px}.ars-dlg p{margin:0}.ars-err{color:var(--p1)}.ars-dlg .ars-skip{justify-content:flex-start;border-top:1px solid var(--line);padding-top:8px}`);
  return { ask, open };
})();
