/* E-mail reminders and digest through the sync server (W5D; prefix w5d).
 * Loads at start-up (an index.html script): the Lazy group "w5d-mail" (js/tasks/email-reminders-ui.js), its Settings section
 * and ACT stubs. ACT handlers (stubs): w5d-mail-load, w5d-mail-test, w5d-mail-digest, w5d-mail-verify, w5d-mail-confirm,
 * form:w5d-mail. Registers: SETTINGS_SECTIONS. Tests: wave5-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  W5D._h.cat("w5d-mail", "reminders");
  Lazy.group("w5d-mail", { files: ["js/tasks/email-reminders-ui.js"], area: "sync", kb: 8 });
  Lazy.settings("w5d-mail", { id: "w5d-mail", title: () => LX("w5d.mailTitle", "E-mail notifications"), html: () => W5D.mailHTML() });
  Lazy.act("w5d-mail", "w5d-mail-load", "w5d-mail-test", "w5d-mail-digest", "w5d-mail-verify", "w5d-mail-confirm", "form:w5d-mail");
})();
