/* The "ai" Lazy group's start-up stubs at js/ai/chat.js's and js/ai/voice-capture.js's old place in index.html (the rest, and
 * the group itself, are in js/settings/ai-switch.js), so their registrations keep their order: the Starter space (AI) row of
 * the command palette (shown while Features → AI is on; the first use waits for the group) and the Settings → AI → Voice
 * capture section. Tests: test/ai-switch.smoke.js, test/extension-order.smoke.js XO-06. */
"use strict";
(() => {
  PALETTE_PROVIDERS.push(() => (AiSwitch.on() ? [{ group: "Create", label: () => LX("aib.st", "Starter space (AI)"), run: () => Lazy.use("ai", () => ACT["aib-start"]()) }] : []));
  Lazy.settings("ai", { id: "w10a-voice", title: () => LX("w10a.vTitle", "Voice capture"), html: () => (AiSwitch.slot("voice:settings")() || "") }); settingsCategory("w10a-voice", "ai");
})();
