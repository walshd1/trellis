/* Sync warnings (files left out: plain while encryption is on, or rolled back) and Settings → Sync: change the sync
 * passphrase (strings w11x.*).
 * Loads at start-up (index.html). Registers: SETTINGS_SECTIONS w11x-rot; ACT form:w11x-rot. Tests: test/wave11-sec.smoke.js. */
"use strict";
(function () {
  const W = W11X;
  const L = (k, fb, v) => (typeof LX === "function" ? LX("w11x." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const escH = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ======================================================================
     4. SYNC WARNINGS (files left out: plain while encryption is on, or rolled back)
     ====================================================================== */
  if (typeof TrellisSync !== "undefined" && TrellisSync.setWarningHook) {
    TrellisSync.setWarningHook(info => {
      W.lastSyncWarning = info;
      // a plain copy on the sync server while encryption is on (red team CRY-R2-01): never merged, replaced by the sealed copy
      if (info && info.kind === "rejected" && info.server && typeof window.toast === "function") { window.toast(L("syncServerPlain", "The sync server's copy was not encrypted, so it was not used. This device replaced it with its encrypted copy. Turn encryption on with the same passphrase on every device.")); return; }
      if (info && info.kind === "rejected" && typeof window.toast === "function") window.toast(L("syncRejected", "Sync left out {count} sync file(s) that were not encrypted or were older than data already seen. Turn encryption on on every device.", { count: info.files.length }));
    });
  }

  /* ======================================================================
     5. CHANGE SYNC PASSPHRASE (key rotation)
     ====================================================================== */
  const R = W.rot = { msg: "", kind: "" };
  if (typeof SETTINGS_SECTIONS !== "undefined" && typeof SyncEnc !== "undefined") {
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF["w11x-rot"] = "sync";
    SETTINGS_SECTIONS.push({ id: "w11x-rot", title: () => L("rotTitle", "Change sync passphrase"), html: () => {
      const st = SyncEnc.state(); if (!st.on || !st.unlocked) return "";
      return `<p class="muted">${escH(L("rotHelp", "Encrypts your sync data with a new passphrase from the next sync on. Other devices then ask for the new passphrase."))}</p>${typeof TrellisDevices === "object" && TrellisDevices.active() ? `<p class="muted" data-dv-rotwarn>${escH(LX("dev.rotWarn", "Your other devices will be signed out of the sync server and need to be added again (Settings → Sync → Devices). This device stays signed in."))}</p>` : ""}
        <form class="fl-inline" data-form="w11x-rot" autocomplete="off"><label class="lbl">${escH(L("rotNew", "New passphrase"))}<input class="ctl" type="password" name="pass" minlength="12" autocomplete="new-password" data-pw></label><button class="btn">${escH(L("rotBtn", "Change passphrase"))}</button>${pxPwExtras()}</form>
        ${R.msg ? `<p class="px-msg ${R.kind}" role="status" data-w11x-msg>${escH(R.msg)}</p>` : ""}`;
    } });
    if (typeof ACT !== "undefined") ACT["form:w11x-rot"] = async f => {
      const pass = f.pass.value;
      // a new passphrase (package l-crypto): 12+ characters, not common, no names Trellis knows (lib/pass-strength.js)
      const weak = await pxPwBlock(pass); // js/sync/sync-settings.js, which loads first
      if (!weak) f.reset();
      if (weak) { R.msg = weak; R.kind = "err"; }
      else { try {
 await SyncEnc.rotate(pass); R.msg = L("rotDone", "Passphrase changed. Sync now, then enter the new passphrase on your other devices."); R.kind = "ok"; } catch (e) { R.msg = Redaction.redact(String((e && e.message) || e)); R.kind = "err"; } }
      if (typeof window.refreshSettings === "function") window.refreshSettings();
    };
  }
})();
