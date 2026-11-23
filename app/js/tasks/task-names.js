/* Markdown in task names, with its Settings section (w6u). */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const W = W6U;
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };

  /* ======================================================================
     1. MARKDOWN IN TASK NAMES (Todoist #145)
     ====================================================================== */
  const MD_HINT = /\*\*?[^*\s]|__[^_]|(^|[\s(])_[^_\s]|`[^`]+`|~~[^~]|\[[^\]]+\]\((?:https?:|mailto:)/;
  /** Inline Markdown → safe HTML (mdInline escapes first). Links get their own action so a click doesn't open the task. */
  function titleHTML(title) {
    const s = String(title || "");
    if (!MD_HINT.test(s) || typeof mdInline !== "function") return null;
    const h = mdInline(s);
    if (h === esc(s)) return null;
    return h.replace(/<a href="([^"]*)">/g, (m, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer" class="w6u-tl" data-act="w6u-link">`);
  }
  W.titleHTML = titleHTML;
  const mdTitlesOn = () => S.settings.mdTitles !== false;
  wrapGlobal("rowHTML", orig => function (t, o) {
    const h = orig.apply(this, arguments);
    try {
      if (!t || !t.title || !mdTitlesOn()) return h; const md = titleHTML(t.title); if (!md) return h;
      const at = h.indexOf('class="row-title">'); if (at < 0) return h; const raw = esc(t.title); const i = h.indexOf(raw, at); if (i < 0) return h;
      return h.slice(0, i) + `<span class="w6u-md">${md}</span>` + h.slice(i + raw.length);
    } catch (e) { return h; }
  });
  ACT["w6u-link"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); const u = el.getAttribute("href") || ""; if (/^(https?:|mailto:)/i.test(u)) { try { window.open(u, "_blank", "noopener"); } catch (err) {} } };

  SETTINGS_SECTIONS.push({ id: "w6u-md", title: () => IT("mdTitle", "Formatting in task names"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="mdTitles" data-def="1" ${mdTitlesOn() ? "checked" : ""}><span>${esc(IT("mdOn", "Show Markdown in task names formatted"))}</span></label><p class="muted w6u-small">${esc(IT("mdSub", "**bold**, *italic*, `code`, ~~strikethrough~~ and [links](https://…) show formatted in lists; the task editor keeps the text as typed."))}</p>` });
  cat("w6u-md", "appearance");

  addStyle(`
  .w6u-md a.w6u-tl{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
  .w6u-md code{font-family:var(--f-mono);font-size:.92em;background:var(--surface-2);padding:0 4px;border-radius:4px}
  `);
})();
