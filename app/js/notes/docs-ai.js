/* AI for document pages, start-up part (prefix dxa; FULL-AFFINE 116, 117, 118, 121, 122, 123, 124, 125). Clean-room from the
 * auditor's spec. Reuses the AI plumbing of js/ai/ai-writer.js (AFA.ask). This file keeps what other start-up files call and
 * every entry point at its place: DXA.ask / ready (the whiteboard's AI embeds), DXA.ctxMore (js/ai/chat.js adds context
 * sources at start-up), DXA.slides (the whiteboard's "Slides on a whiteboard"), the block menu items (Describe image, Explain
 * code, Find errors), the More menu items, the slash items "Mind map (AI)" / "Slides (AI)" and the page tools' "Ask AI"
 * button. The tools themselves (the chat beside the page, the result dialogs, mind maps, slides and the HTML deck) are
 * js/notes/docs-ai-ui.js, the Lazy group "docsai" registered here (Features → Page AI tools, featDocsAI, on by default;
 * strings lzf.ai*): it loads on first use, or when the browser is idle at start-up while an AI provider is set up; off, the
 * entries hide and nothing loads. It is also off while Features → AI (featAI, js/settings/ai-switch.js) is off, and it needs
 * the "ai" group (AFA), so it loads after it.
 * Globals: DocsAI (DXA) {ask, ready, slides, ctxMore, prompts, test}; chat, describeImage, codeAction, mindmap, deckHTML,
 * toMindmap and slidesToBoard once the group is loaded.
 * Registers: AFE.registerBlockMenu, AFP.moreItems, AFE.registerSlash ×2, AFTER (the Ask AI button), ACT stubs dxa-open,
 * dxa-mind, dxa-slides, dxa-slides-board, dxa-deck, dxa-deck-md (Lazy.act). The slash items stay listed while the group is
 * off (the editor's slash menu has no visibility hook) and load it when chosen. Loads at start-up.
 * Tests: test/docs-ai.smoke.js (DXA-xx), test/ai-build.smoke.js, test/features.smoke.js. */
"use strict";
const DocsAI = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1 } = DX;
  const W = { test: {}, prompts: recentLog(), ctxMore: [] }; // ctxMore: [{id, opts(pid, chat) → html, pick(v, add, pid)}] (js/ai/ai-context.js)
  const A = () => window.AFA || null;
  const ready = () => { const a = A(); return !!(a && a.status && a.status().ok); };
  /** Ask the AI (js/ai/ai-writer.js AFA.ask, after the "ai" Lazy group has loaded) and return its answer without a surrounding Markdown fence; W.prompts keeps the prompt for the tests. @returns {Promise<string>} */
  async function ask(prompt, o) { W.prompts.push(typeof prompt === "string" ? prompt : JSON.stringify(prompt)); if (!A().ask) await Lazy.load("ai"); return String(await A().ask(prompt, o || {})).replace(/^\s*```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/, "$1").trim(); }

  /* ---------- the tools (js/notes/docs-ai-ui.js, the Lazy group "docsai": Features → Page AI tools) ---------- */
  Lazy.group("docsai", { files: ["js/notes/docs-ai-ui.js"], key: "featDocsAI", when: s => s.featAI !== false && s.featDocsAI !== false, needs: ["ai"], kb: 21, area: "notes", tools: ["affine"],
    label: () => LX("lzf.ai", "Page AI tools"), help: () => LX("lzf.aiH", "Ask AI beside a page, describe pictures, explain code, and make mind maps and slides. Made ready in the background once an AI provider is set up.") });
  const on = () => Lazy.on("docsai");
  /** Load the tools when the browser is idle while the group is on and an AI provider is set up (at start-up and after a settings change). */
  const warm = () => { if (!on() || !ready() || Lazy.loaded("docsai")) return; const go = () => Lazy.load("docsai").catch(() => {}); if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 200); };
  whenReady(warm); Hooks.on("settings:saved", warm); AiSwitch.onLoad(warm); // the AI provider is known once the "ai" group has loaded
  /** Run fn(name, …args) of the loaded group: a stub that loads js/notes/docs-ai-ui.js first, which replaces it. */
  const later = name => (...a) => Lazy.use("docsai", () => W[name](...a));
  const slides = later("slides");
  Lazy.act("docsai", "dxa-open", "dxa-mind", "dxa-slides", "dxa-slides-board", "dxa-deck", "dxa-deck-md");
  AFE.registerBlockMenu((st, blk) => {
    if (!on() || !blk.closest("#viewBody .afp-seg")) return [];
    if (blk.tagName === "FIGURE" || (blk.querySelector && blk.querySelector(":scope > img"))) return [{ icon: "✦", label: IT("ai.describe", "Describe image (AI)"), run: later("describeImage") }];
    if (blk.classList.contains("afe-code")) return [{ icon: "✦", label: IT("ai.explain", "Explain code (AI)"), run: (s, b) => W.codeAction ? W.codeAction(s, b, "explain") : later("codeAction")(s, b, "explain") }, { icon: "✦", label: IT("ai.check", "Find errors (AI)"), run: (s, b) => W.codeAction ? W.codeAction(s, b, "check") : later("codeAction")(s, b, "check") }];
    return [];
  });
  AFP.moreItems.push((p, b) => !on() ? "" : b("dxa-mind", "spark", IT("ai.mind", "Mind map (AI)")) + b("dxa-slides", "spark", IT("ai.slides", "Slides (AI)")) + b("dxa-slides-board", "spark", IT("ai.slidesBoardL", "Slides on a whiteboard (AI)")) + (p.slides || /\n(?<!\n\s*?\n)\s*---\s*\n/.test(p.body || "") ? b("dxa-deck", "copy", IT("ai.deck", "Export slides (HTML)")) + b("dxa-deck-md", "copy", IT("ai.deckMd", "Export slides (Markdown)")) : ""));
  const pidOf = st => { const d = st.wrap && st.wrap.closest("[data-afp-doc]"); const k = d && d.dataset.afpDoc; return k && !k.startsWith("t:") ? k : null; };
  AFE.registerSlash({ id: "dxa-mind", label: () => IT("ai.mind", "Mind map (AI)"), keywords: "ai mind map brainstorm mermaid outline", icon: "✦", when: on, run: st => { const pid = pidOf(st); if (!pid) return; W.mindSt = st; ACT["dxa-mind"](null, null, { v: pid }); } });
  AFE.registerSlash({ id: "dxa-slides", label: () => IT("ai.slides", "Slides (AI)"), keywords: "ai slides presentation deck", icon: "✦", when: on, run: st => { const pid = pidOf(st); if (pid) slides(pid); } });
  AFTER.push(m => {
    if (S.ui.dxaOpen && S.ui.dxaOpen !== DX.pageIdNow()) { S.ui.dxaOpen = null; if (W.draw) W.draw(); }
    if (!m || m.kind !== "afp-page" || !on()) return; const tools = $1("#viewBody .afp-tools"); if (!tools || tools.querySelector(".dxa-btn")) return;
    tools.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm dxa-btn" data-act="dxa-open">${ic("spark")}<span>${esc(IT("ai.chatBtn", "Ask AI"))}</span></button>`);
  });
  return Object.assign(W, { ask, ready, slides, afa: A });
})();
const DXA = DocsAI;
