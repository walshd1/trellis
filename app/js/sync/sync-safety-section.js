/* Settings → Sync → Key rotation: the section's HTML (section w11x-rot), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/sync/sync-safety.js, which hands the names it needs over in Lazy.ctx("w11x-rot"). Loads lazily: the Lazy group
 * "w11x-rot" (js/sync/sync-safety.js), when Settings first draws the section. Tests: test/render-safety.smoke.js. */
"use strict";
(function () {
  const L = LXP("w11x.");
  const C = Lazy.ctx("w11x-rot");
  const { R } = C;
    C["w11x-rot"] = () => {
      const st = SyncEnc.state(); if (!st.on || !st.unlocked) return "";
      return `<p class="muted">${esc(L("rotHelp", "Encrypts your sync data with a new passphrase from the next sync on. Other devices then ask for the new passphrase."))}</p>${typeof TrellisDevices === "object" && TrellisDevices.active() ? `<p class="muted" data-dv-rotwarn>${esc(LX("dev.rotWarn", "Your other devices will be signed out of the sync server and need to be added again (Settings → Sync → Devices). This device stays signed in."))}</p>` : ""}
        <form class="fl-inline" data-form="w11x-rot" autocomplete="off"><label class="lbl">${esc(L("rotNew", "New passphrase"))}<input class="ctl" type="password" name="pass" minlength="12" autocomplete="new-password" data-pw></label><button class="btn">${esc(L("rotBtn", "Change passphrase"))}</button>${pxPwExtras()}</form>
        ${R.msg ? `<p class="px-msg ${R.kind}" role="status" data-w11x-msg>${esc(R.msg)}</p>` : ""}`;
    };
})();
