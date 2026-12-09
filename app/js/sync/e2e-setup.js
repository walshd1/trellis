/* End-to-end encryption by default for remote sync providers: the dialog (prefix e2e, strings e2e.*, locales/lazy.json;
 * docs/SECURITY-MODEL.md section 5). Modes: "setup" (the first sync to a remote destination is held until a choice is made),
 * "prompt" (a plain sync from before: the offer, once), "enable" (the marker "Not end-to-end encrypted" was selected). Views:
 * a new sync passphrase (the strength rules, confirm, Generate, "Remember on this device"), the passphrase of a library that
 * is already encrypted (no rules: an older passphrase still opens), and the confirmation of "Continue without end-to-end
 * encryption", which says what that means and is recorded for this destination on this device (SyncE2E.record, js/sync/sync.js).
 * Turning encryption on is the Settings → Sync flow (pxEncRun, SyncEnc.enable, js/sync/sync-settings.js). Nothing here sends
 * the passphrase or a key anywhere. Escape or a click outside closes it without a choice: setup stays held, the offer
 * returns at the next start.
 * Loaded on first use by js/sync/sync-settings.js (pxE2EOpen: the gate, Sync now, the marker) and js/sync/dropbox-files.js.
 * Registers: E2ESetup (open, view); ACT e2e-view, e2e-skip-go; forms e2e-on, e2e-join. Tests: test/e2e-default.smoke.js. */
"use strict";
const E2ESetup = (() => {
  const T = (k, fb, v) => LX("e2e." + k, fb, v);
  const V = { mode: "setup", view: "new", msg: "", kind: "", busy: false, st: null };
  /** The message line (polite live region, so a screen reader hears refusals and progress). */
  const msgHTML = () => `<p class="px-msg ${V.kind}" role="status" aria-live="polite" data-e2e-msg>${esc(V.msg)}</p>`;
  const where = () => V.st.where || T("server", "The sync server");
  const dis = () => (V.busy ? "disabled" : "");
  const remember = () => pxRememberHTML(false); // js/sync/sync-settings.js
  /** The view to set a new sync passphrase. */
  function newHTML() {
    const server = /^(selfhosted|trellis-connector)/.test(V.st.id);
    const title = V.mode === "setup" ? T("titleSetup", "Protect your sync with end-to-end encryption") : T("titleOn", "Turn on end-to-end encryption");
    const lead = V.mode === "setup" ? "" : `<p data-e2e-lead><b>${esc(T("leadOff", "Your sync with {where} is not end-to-end encrypted.", { where: where() }))}</b></p>`;
    const skip = V.mode === "enable" ? `<button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button>` : `<button type="button" class="btn" data-act="e2e-view" data-v="skip" data-e2e-skip ${dis()}>${esc(V.mode === "setup" ? T("skip", "Continue without end-to-end encryption") : T("keep", "Keep syncing without end-to-end encryption"))}</button>`;
    return `<h2>${esc(title)}</h2>${lead}
      <p>${esc(T("intro", "Trellis encrypts your tasks on this device with a passphrase only you know, before they are sent. {where}, and anyone who intercepts the connection, then sees only sealed data: they can't read it or change it unnoticed.", { where: where() }))}${server ? " " + esc(pxT("enc.serverNote")) : ""}</p>
      <form class="px-enc-form" data-form="e2e-on" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" minlength="12" autocomplete="new-password" data-pw required></label><label>${esc(pxT("enc.confirm"))}<input class="ctl" type="password" name="pass2" minlength="12" autocomplete="new-password" data-pw2 required></label></div>
      ${pxPwExtras()}${remember()}<p class="muted px-note">${esc(pxT("enc.lostWarn"))}</p>${msgHTML()}
      <div class="row-btns e2e-btns"><button type="submit" class="btn primary" ${dis()}>${ic("lock")}${esc(V.mode === "setup" ? T("onSync", "Turn on encryption and sync") : T("on", "Turn on encryption"))}</button></div>
      <p class="e2e-alt"><button type="button" class="btn sm" data-act="e2e-view" data-v="join" ${dis()}>${esc(T("haveOne", "This library already has a sync passphrase"))}</button></p>
      <div class="row-btns e2e-skip">${skip}</div></form>`;
  }
  /** The view for a library that is already end-to-end encrypted (a passphrase set on another device). */
  function joinHTML() {
    return `<h2>${esc(T("titleJoin", "Enter your sync passphrase"))}</h2><p>${esc(T("joinText", "Enter the sync passphrase you set on your other device. This device then reads and writes only encrypted data."))}</p>
      <form class="px-enc-form" data-form="e2e-join" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" autocomplete="current-password" required></label></div>${remember()}${msgHTML()}
      <div class="row-btns e2e-btns"><button type="submit" class="btn primary" ${dis()}>${esc(pxT("enc.unlock"))}</button><button type="button" class="btn sm" data-act="rp-open" data-v="restore" ${dis()}>${esc(pxT("rp.restore"))}</button></div>
      <p class="e2e-alt"><button type="button" class="btn sm" data-act="e2e-view" data-v="new" ${dis()}>${esc(T("setNew", "Set a new passphrase instead"))}</button></p></form>`;
  }
  /** The confirmation of going without end-to-end encryption: what it means, in plain words. */
  function skipHTML() {
    return `<h2>${esc(T("titleSkip", "Sync without end-to-end encryption?"))}</h2>
      <p data-e2e-consequence>${esc(T("skipText", "Your tasks are then protected only by the connection's encryption (HTTPS). {where} can read and change them, and so can anyone who breaks or intercepts that connection: for example a network proxy that inspects encrypted traffic, or someone with a forged certificate.", { where: where() }))}</p>
      <p class="muted">${esc(T("skipLater", "You can turn encryption on at any time in Settings → Sync. Until then Trellis shows “Not end-to-end encrypted” next to the sync status."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="e2e-view" data-v="new">${esc(T("back", "Go back"))}</button><button type="button" class="btn danger" data-act="e2e-skip-go" data-e2e-skip-go>${esc(V.mode === "setup" ? T("skipGo", "Sync without encryption") : T("keepGo", "Keep it unencrypted"))}</button></div>`;
  }
  /** Draw the current view in the dialog (openModal: role dialog, named by the heading, focus inside, Tab kept in). */
  function draw() { openModal(`<div class="e2e-dlg" data-e2e="${esc(V.mode)}" data-e2e-view="${esc(V.view)}">${V.view === "join" ? joinHTML() : V.view === "skip" ? skipHTML() : newHTML()}</div>`); }
  /** Open the dialog for the chosen provider in mode (setup, prompt, enable); nothing when that destination needs no choice
   * any more (encryption on, a choice recorded, not remote), or when it is already open in the same mode. */
  function open(mode) {
    const st = SyncE2E.status();
    if (!st.key || st.marker !== "plain" || (mode !== "enable" && st.gate !== mode)) return false;
    const mw = document.getElementById("modalWrap"); const cur = mw && !mw.hidden && mw.querySelector(".e2e-dlg");
    if (cur && cur.dataset.e2e === mode) return true;
    Object.assign(V, { mode, view: "new", msg: "", kind: "", busy: false, st }); draw(); return true;
  }
  /** Switch to view v (new, join, skip), keeping the mode. */
  function view(v) { V.view = v; V.msg = ""; V.kind = ""; draw(); }
  /** Turn encryption on with pass (prep: SyncEnc.enable through pxEncRun, which syncs right away). On success the dialog
   * closes. A new passphrase meeting data sealed under another one: encryption is turned off again here and the passphrase
   * view asks for the library's passphrase. */
  async function run(pass, rem, fresh) {
    V.busy = true; V.msg = LX("pwq.deriving", "Deriving the encryption key from the passphrase (this takes a moment)…"); V.kind = ""; draw();
    const r = await pxEncRun(pass, derive => SyncEnc.enable(pass, { remember: rem, derive }));
    V.busy = false; const st = SyncEnc.state();
    if (r.ok || (st.on && st.unlocked)) { closeModal(); if (!r.ok) toast(PX.encMsg); scheduleRender(); return; }
    const c = r.error && r.error.code;
    if (fresh && (c === "bad_passphrase" || c === "needs_passphrase")) { await SyncEnc.disable(); V.view = "join"; V.msg = T("otherPass", "This sync location is already end-to-end encrypted with another passphrase. Enter that passphrase."); V.kind = "err"; draw(); return; }
    V.msg = PX.encMsg; V.kind = "err"; draw();
  }
  ACT["e2e-view"] = el => view(el.dataset.v);
  ACT["form:e2e-on"] = async f => {
    const pass = f.pass.value, pass2 = f.pass2.value, rem = f.remember.checked;
    if (pass !== pass2) { V.msg = pxT("enc.mismatch"); V.kind = "err"; draw(); return; }
    const weak = await pxPwBlock(pass); // 12+ characters, not common, no names Trellis knows (lib/pass-strength.js)
    if (weak) { V.msg = weak; V.kind = "err"; draw(); return; }
    run(pass, rem, true);
  };
  ACT["form:e2e-join"] = f => { const pass = f.pass.value, rem = f.remember.checked; if (pass) run(pass, rem, false); };
  ACT["e2e-skip-go"] = () => {
    SyncE2E.record(V.st.key, "skip"); closeModal(); scheduleRender();
    if (V.mode === "setup") pxRunSync(true); // the sync the gate held
  };
  addStyle(`.e2e-dlg{display:flex;flex-direction:column;gap:8px;max-width:560px}.e2e-dlg p{margin:0}.e2e-dlg .e2e-alt{margin:0}.e2e-dlg .e2e-skip{justify-content:flex-start;border-top:1px solid var(--line);padding-top:8px}`);
  return { open, view };
})();
