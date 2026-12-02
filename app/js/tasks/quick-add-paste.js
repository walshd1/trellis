/* Quick add: pasting several lines offers "Add N tasks", one per line (W9U.pasteLines; prefix w9u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w9u-paste.
 * Tests: wave9-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const W = W9U;
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     11. QUICK ADD: PASTE SEVERAL LINES → "ADD N TASKS" (TickTick #119, Things #69)
     ====================================================================== */
  // Pasting text with two or more non-empty lines into the quick-add box asks first (as Things and TickTick do): Add N tasks
  // (one per line; list markers such as "- ", "* ", "• ", "1." and "[ ]" are dropped, quick-add syntax works per line,
  // indented lines become subtasks), Add as one task, or Edit in the box (pastes the text as is).
  const PASTE_MARK = /^(\s*)(?:[-*+•▪◦]\s+)?(?:\[[ xX]?\]\s+)?(?:\d{1,3}[.)]\s+)?/;
  /** Pasted text as task lines: blank lines and list markers removed, indentation kept. */
  function pasteLines(text) {
    return String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim()).map(l => { const m = PASTE_MARK.exec(l); return (m[1] || "") + l.slice(m[0].length).trim(); }).filter(l => l.trim());
  }
  W.pasteLines = pasteLines;
  let PASTE = null;
  document.addEventListener("paste", e => {
    const el = e.target; if (!el || el.id !== "qa") return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain"); const lines = pasteLines(text); if (lines.length < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    PASTE = { raw: text, lines, start: el.selectionStart, end: el.selectionEnd, before: el.value };
    if (S.settings.pasteLinesDirect) { ACT["w9u-paste"](null, null, { v: "many" }); return; } // Settings → Choose how Trellis works (C08; Vikunja preset): one task per line, no question
    const prev = lines.slice(0, 12).map(l => { const pq = typeof parseQuick === "function" ? parseQuick(l.trim()) : { title: l }; return `<li style="margin-inline-start:${Math.min(4, Math.floor(/^\s*/.exec(l)[0].length / 2)) * 16}px"><span>${esc(pq.title || l.trim())}</span> <span class="qa-preview">${typeof previewChips === "function" ? previewChips(pq) : ""}</span></li>`; }).join("") + (lines.length > 12 ? `<li class="muted">${esc(IT("pasteMore", "{count, plural, one {and # more} other {and # more}}", { count: lines.length - 12 }))}</li>` : "");
    openModal(`<div class="w9u-paste"><h2>${esc(IT("pasteT", "{count, plural, one {Add # task?} other {Add # tasks?}}", { count: lines.length }))}</h2><p class="sub">${esc(IT("pasteSub", "{count, plural, one {You pasted # line.} other {You pasted # lines.}} Each line can become its own task; quick-add words such as dates and #tags work on every line.", { count: lines.length }))}</p><ul class="w9u-paste-list">${prev}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="w9u-paste" data-v="edit">${esc(IT("pasteEdit", "Edit in the box"))}</button><button type="button" class="btn" data-act="w9u-paste" data-v="one">${esc(IT("pasteOne", "Add as one task"))}</button><button type="button" class="btn primary" data-act="w9u-paste" data-v="many">${esc(IT("pasteMany", "{count, plural, one {Add # task} other {Add # tasks}}", { count: lines.length }))}</button></div></div>`);
    setTimeout(() => { const b = $1('#modalWrap [data-act="w9u-paste"][data-v="many"]'); if (b) b.focus(); }, 0);
  }, true);
  ACT["w9u-paste"] = (el, e, c) => {
    const P = PASTE; PASTE = null; if (typeof closeModal === "function") closeModal(); if (!P) return;
    const qa = $1("#qa"); const m = typeof routeMeta === "function" ? routeMeta(S.route) : null; const defaults = m && m.defaults ? Object.assign({}, m.defaults) : { status: "inbox" };
    if (c.v === "edit") { if (qa) { qa.value = P.before.slice(0, P.start) + P.raw + P.before.slice(P.end); qa.focus(); const at = P.start + P.raw.length; try { qa.setSelectionRange(at, at); } catch (x) {} qa.dispatchEvent(new Event("input", { bubbles: true })); } return; }
    if (c.v === "one") { quickAdd(P.lines.map(l => l.trim()).join(" "), defaults); }
    else quickAdd(P.lines.join("\n"), defaults);
    if (qa) { qa.focus(); }
  };

  addStyle(`
  /* 11. Paste lines */
  .w9u-paste-list{max-height:40vh;overflow:auto;margin:0 0 10px;padding-inline-start:18px;overflow-wrap:anywhere}
  .w9u-paste-list li{margin:3px 0}
  `);
})();
