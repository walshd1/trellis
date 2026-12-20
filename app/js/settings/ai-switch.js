/* The AI Features switch (Settings → Choose how Trellis works → Features → AI, featAI, on by default) and the start-up stubs
 * of the "ai" Lazy group (CONTRACT.md section 5 "Lazy groups"). The group is the whole js/ai/ folder that used to load at
 * start-up: js/ai/speech-and-suggestions.js, dictation.js, ai-writer.js, copilot.js, ramble.js, chat.js and voice-capture.js
 * (ai-build.js, ai-canvas.js, ai-context.js, stt-offline.js, stt-local.js, stt-native.js and the stt-whisper-worker.js worker stay
 * loaded on first use by those files). It loads
 * when the browser is idle while the switch is on (at once when an own AI provider is set up or inside claude.ai, so the
 * provider is there from the start), on first use (the AI chat page, its Settings sections, Ask AI in the slash menu), and not
 * at all while the switch is off.
 * Here, at js/ai/ai-writer.js's old place in index.html, so every registration keeps its order:
 * - the namespaces the group fills in: AFA (the theme files of js/settings/theme-files.js and the mentions of
 *   js/notes/mentions-page.js stay at start-up; the AI part is added by js/ai/ai-writer.js) and W10A (its test hook, used by
 *   js/io/pdf-unicode.js, js/notes/app-link-previews.js and the template gallery too);
 * - AiSwitch: slots (AiSwitch.slot(name), a function that runs what the group put under that name with AiSwitch.set while
 *   the switch is on, and does nothing before), AiSwitch.onLoad(fn) (runs once the group has loaded) and AiSwitch.on();
 * - the group's entry points: the AI chat route and sidebar entry, the Settings → AI sections (AI provider, Voice capture),
 *   Ask AI in the slash menu, and slots for the page and drawer AI buttons, the copilot chips, the meeting notes section and
 *   the AI overview in search. js/settings/ai-switch-tail.js keeps js/ai/chat.js's place (the Starter space palette row).
 * Globals: AFA, W10A, AiSwitch. Tests: test/ai-switch.smoke.js (DAI-xx), test/features.smoke.js, test/features.test.js. */
"use strict";
/* it(k, fb, v): an "afa.*" string (the key itself while the catalogue lacks it), shared by the AFA files */
const AFA = { test: { prompts: recentLog() }, it: (k, fb, v) => LX("afa." + k, fb || k, v) };
const W10A = { test: {} };
const AiSwitch = (() => {
  const W = window;
  W.AFA = AFA; W.W10A = W10A;
  const SLOTS = {}, LOADED = []; let isIn = false;
  const IT = AFA.it;
  /* The group: on unless Features → AI is off; loaded at boot when an own provider is set up or inside claude.ai, else when idle. */
  Lazy.group("ai", { files: ["js/ai/speech-and-suggestions.js", "js/ai/dictation.js", "js/ai/ai-writer.js", "js/ai/copilot.js", "js/ai/ramble.js", "js/ai/chat.js", "js/ai/voice-capture.js"],
    key: "featAI", eager: "idle", eagerWhen: () => isClaudeHost() || !!(lsGetJSON("trellis-afa-ai-v1", {}) || {}).enabled, kb: 118, area: "ai",
    label: () => LX("lzf.aiAll", "AI"), help: () => LX("lzf.aiAllH", "The AI writer, AI chat, copilot, AI fields, the AI overview in search, dictation, Ramble and voice capture. Turning it off hides every AI button and page, and the Page AI tools too.") });
  const on = () => Lazy.on("ai");
  /** A slot for a registry entry of the group: runs what the group set under name (with the same arguments) while the switch is on, else returns undefined. */
  const slot = name => (...a) => (SLOTS[name] && on() ? SLOTS[name](...a) : undefined);
  /** What the group puts in slot name (called by the group's files when they load). */
  const set = (name, fn) => { SLOTS[name] = fn; };
  /** Run fn once the group has loaded (at once when it already has). */
  const onLoad = fn => { if (isIn) fn(); else LOADED.push(fn); };
  /** Called by the group's last file: run the onLoad callbacks and add what the group shows on the screen as it is (the page's
   *  AI button, the quick-add microphone and Ramble buttons, the drawer's AI button and copilot) without redrawing anything, so a load in the
   *  middle of something (a file being picked, a form being filled) changes nothing under the user; the next render does the rest. */
  function ready() {
    isIn = true; LOADED.splice(0).forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
    if (!S.ready || !on()) return;
    try {
      if (!S.search) slot("writer:after")(routeMeta(S.route));
      pxDictInject(); W9A.rambleInject();
      const dr = document.getElementById("drawer"); if (S.openId && dr && !dr.hidden) { slot("writer:drawer")(); slot("copilot:drawer")(); } // meeting notes: at the next drawer render
    } catch (e) { console.error(e); }
  }

  /* js/ai/ai-writer.js's registrations, in its order */
  AFTER.push(slot("writer:after")); // the AI button on a page's tool row
  DRAWER_AFTER.push(slot("writer:drawer"), slot("copilot:drawer")); // the AI button on the notes heading; the copilot chips (js/ai/copilot.js)
  ROUTES.push(r => (r === "ai-chat" && on() ? { kind: "afa-chat", title: IT("chatTitle"), sub: IT("chatSub"), noQuickAdd: true } : null));
  Lazy.body("ai", "afa-chat");
  Lazy.nav("ai", { group: "extras", route: "ai-chat", label: IT("chatTitle"), icon: "spark" });
  lazyLayer("ai", "body:search", (a, inner) => (SLOTS["writer:search"] ? SLOTS["writer:search"](a, inner) : inner(a)), () => { if (S.search) renderBody(); });
  DRAWER_SECTIONS.push(t => slot("writer:meet")(t) || ""); // meeting notes: transcript → notes and action items
  Lazy.settings("ai", { id: "afa-ai", title: () => IT("setTitle"), html: () => (SLOTS["writer:settings"] ? SLOTS["writer:settings"]() : "") }); settingsCategory("afa-ai", "ai");
  // Ask AI in the block editor's slash menu (shown while the switch is on; the first use waits for the group)
  try { AFE.registerSlash({ id: "ask-ai", label: IT("act.ask"), keywords: "ai ask write assistant", icon: "spark", when: on, run: () => Lazy.use("ai", () => AFA.slashAsk && AFA.slashAsk()) }); } catch (e) { console.error(e); }

  addStyle(`
.afa-err{color:var(--p1);font-size:13px;margin:8px 0}
.afa-small{font-size:12px;margin:0}
`);
  return Object.freeze({ slot, set, onLoad, ready, on });
})();
