/* Markdown task names in calendar, Gantt, Plan; stripped in notifications and title (w7u).
 * Loads at start-up (an index.html script); makes W7U, the merged w7u test hook (js/calendar/week-numbers.js, which made
 *   it before, is in the calendar page's Lazy group now).
 * Registers: AFTER, Pipes: notify:text.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  /** @type {any} open namespace: other code adds members (window.W7U is any in app/types/globals.d.ts) */ const W = window.W7U = { test: {} };

  /* ======================================================================
     MARKDOWN IN TASK NAMES: CALENDAR, GANTT / TIMELINE, NOTIFICATIONS, WINDOW TITLE (Todoist #145)
     ====================================================================== */
  const mdOn = () => S.settings.mdTitles !== false;
  const mdHTML = s => (window.W6U && typeof W6U.titleHTML === "function" ? W6U.titleHTML(s) : null);
  const plainMemo = new Map();
  /** Task name without Markdown markers ("Pay **rent** [link](https://…)" → "Pay rent link"). */
  function mdPlain(s) {
    s = String(s == null ? "" : s); if (!s || !/[*_`~[]/.test(s)) return s;
    if (plainMemo.has(s)) return plainMemo.get(s);
    const h = mdHTML(s); let out = s;
    if (h) { const d = document.createElement("div"); d.innerHTML = h; out = d.textContent; }
    if (plainMemo.size > 500) plainMemo.clear(); plainMemo.set(s, out); return out;
  }
  W.mdPlain = mdPlain;
  /** Inline formatting for places inside buttons (chips, bars): links become plain styled text. */
  const mdInlineNoLink = s => { const h = mdHTML(s); return h ? h.replace(/<a\b(?<!<a\b(?:(?!<\/a>)[\s\S])*?<a\b)[^>]*>([\s\S]*?)<\/a>/g, '<span class="w7u-ln">$1</span>') : null; };
  W.mdInlineNoLink = mdInlineNoLink;
  const MD_SPOTS = [
    [".tc-chip[data-id] .tc-cn", "data-id"], [".tc-block[data-id] .tc-bt", "data-id"], [".tc-ag[data-id] .tc-ag-n", "data-id"], [".tc-pt[data-id]", "data-id"],
    [".g-bar[data-gbar] .g-lbl", "data-gbar"], [".tl-bar[data-tlbar] .g-lbl", "data-tlbar"], [".g-open[data-id]", "data-id"], [".tc-pi .tc-pt", "data-id"],
  ];
  /** Show Markdown task titles formatted in the calendar, Gantt and Plan spots under root (once per element), while Markdown names are on. */
  function decorateMd(root) {
    if (!mdOn() || !root) return;
    MD_SPOTS.forEach(([sel, attr]) => $$(sel, root).forEach(el => {
      if (el.dataset.w7uMd) return; const host = el.closest(`[${attr}]`); const t = host && S.tasks[host.getAttribute(attr)]; if (!t || !t.title) return;
      el.dataset.w7uMd = "1";
      if (el.textContent.trim() !== t.title.trim()) return;
      const h = mdInlineNoLink(t.title); if (!h) return; el.innerHTML = `<span class="w6u-md">${h}</span>`;
      const p = mdPlain(t.title); [host, el].forEach(x => ["title", "aria-label"].forEach(a => { const v = x.getAttribute(a); if (v && v.includes(t.title)) x.setAttribute(a, v.split(t.title).join(p)); }));
    }));
    // due flags in the time grid: "⚑ 9:00 Pay **rent**" (icon + text)
    $$(".tc-flag[data-id]", root).forEach(el => {
      if (el.dataset.w7uMd) return; el.dataset.w7uMd = "1"; const t = S.tasks[el.dataset.id]; if (!t || !t.title) return;
      const tn = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.includes(t.title)); if (!tn) return; const h = mdInlineNoLink(t.title); if (!h) return;
      const i = tn.nodeValue.indexOf(t.title); const before = tn.nodeValue.slice(0, i), after = tn.nodeValue.slice(i + t.title.length);
      const span = document.createElement("span"); span.className = "w6u-md"; span.innerHTML = h; tn.nodeValue = before; tn.after(span); if (after) span.after(document.createTextNode(after));
      const a = el.getAttribute("aria-label"); if (a && a.includes(t.title)) el.setAttribute("aria-label", a.split(t.title).join(mdPlain(t.title)));
    });
  }
  W.decorateMd = decorateMd;
  AFTER.push(() => { try { decorateMd($("#viewBody")); } catch (e) { console.error(e); } });
  let mdQueued = false;
  const mdObs = new MutationObserver(() => { if (mdQueued) return; mdQueued = true; Promise.resolve().then(() => { mdQueued = false; try { decorateMd($("#viewBody")); } catch (e) { /* an extra on the page: it works without */ } }); });
  (() => { const vb = $("#viewBody"); if (vb) mdObs.observe(vb, { childList: true, subtree: true }); })();
  // Notifications: plain text (no ** or link syntax) in the title and body.
  Pipes.add("notify:text", n => { try { if (mdOn()) return { title: mdPlain(n.title), body: mdPlain(n.body) }; } catch (e) { /* sent as it is written */ } return n; });
  // Window title while tracking ("▶ 0:12 Pay **rent**" → "▶ 0:12 Pay rent"); js/tasks/time-tracking.js sets it every tick.
  function plainTitle() {
    try {
      if (!mdOn()) return; const tr = S.settings.tracking; const t = tr && S.tasks[tr.taskId]; if (!t || !t.title) return;
      const raw = t.title.slice(0, 40); const pl = mdPlain(t.title); if (pl === t.title || !document.title.includes(raw)) return;
      document.title = document.title.replace(raw, pl.slice(0, 40));
    } catch (e) { /* an extra on the page: it works without */ }
  }
  W.plainTitle = plainTitle;
  try { const tEl = document.querySelector("title") || document.head.appendChild(document.createElement("title")); new MutationObserver(plainTitle).observe(tEl, { childList: true, characterData: true, subtree: true }); } catch (e) { /* no page to watch */ }

  addStyle(`
  .w7u-ln{text-decoration:underline;text-underline-offset:2px}
  .tc-chip .w6u-md code,.g-lbl .w6u-md code,.tc-bt .w6u-md code{font-family:var(--f-mono);font-size:.92em;background:var(--surface-2);padding:0 3px;border-radius:3px}
  `);
})();
