/* Round 10 wave A (prefix w13a, strings w13a.*), loaded on first use by InlineRename (js/tasks/interact.js):
 *   - rename(id): in-place rename of a list row (task menu "Rename", F2 when Settings → Keyboard → "F2 renames" is "In the
 *     row"). The row's .row-title is swapped for <input class="w13a-rename"> with the whole title selected; Enter or blur
 *     saves the trimmed text through updateTask (undoable, syncs like any title edit; an empty text keeps the old title),
 *     Esc restores it. Quick-add tokens are not parsed. Rows without a .row-title (board cards, table cells) open the
 *     editor with the title focused, as before.
 *   - font(): Settings → Appearance → Font family → "A font on this device…". With the Local Font Access API
 *     (window.queryLocalFonts; or the desktop shell's TrellisPlatform.fontsList when it has one) the family names are
 *     listed (deduplicated, sorted) under the "Font name" field, which narrows the list as you type; picking one applies
 *     it (js/ai/ai-writer.js applyLook, the theme font behind it). Without the API, or when permission is refused, the
 *     field alone applies the name. The font list stays in memory on this page: it is never stored, sent or logged.
 * Tests: test/w13-tasks.smoke.js (W13A-xx). */
"use strict";
globalThis.InlineRenameParts = (() => {
  /* ---------- in-place rename ---------- */
  function rename(id) {
    const t = S.tasks[id]; if (!t) return;
    const row = document.querySelector(`#viewBody .row[data-id="${CSS.escape(String(id))}"]`); const title = row && row.querySelector(".row-title");
    if (!title) { openDrawer(id); setTimeout(() => { const x = document.getElementById("d-title"); if (x) x.focus(); }, 0); return; }
    if (row.querySelector(".w13a-rename")) return;
    const inp = document.createElement("input");
    inp.type = "text"; inp.className = "ctl w13a-rename"; inp.value = t.title || ""; inp.autocomplete = "off"; inp.spellcheck = true;
    inp.setAttribute("aria-label", LX("tpl.rename", "Rename"));
    const drag = row.getAttribute("draggable"); row.setAttribute("draggable", "false");
    title.style.display = "none"; title.after(inp);
    let done = false;
    const end = save => {
      if (done) return; done = true;
      const v = inp.value.trim(); inp.remove(); title.style.display = "";
      if (drag === null) row.removeAttribute("draggable"); else row.setAttribute("draggable", drag);
      if (save && v && S.tasks[id] && v !== S.tasks[id].title) updateTask(id, { title: v });
      scheduleRender();
    };
    inp.addEventListener("keydown", e => {
      e.stopPropagation(); // list keys (j/k, letters, Esc closing the drawer) stay out of it
      if (e.isComposing) return;
      if (e.key === "Enter") { e.preventDefault(); end(true); } else if (e.key === "Escape") { e.preventDefault(); end(false); }
    });
    inp.addEventListener("blur", () => end(true));
    ["click", "dblclick", "pointerdown", "mousedown", "touchstart", "contextmenu", "dragstart"].forEach(k => inp.addEventListener(k, e => e.stopPropagation()));
    inp.focus(); inp.select();
  }

  /* ---------- a font installed on this device ---------- */
  let fams = null;
  const clean = s => String(s || "").replace(/[^\p{L}\p{N} _-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 100);
  async function font() {
    if (!fams) {
      try {
        const P = typeof TrellisPlatform === "object" ? TrellisPlatform : null;
        const src = window.queryLocalFonts ? await window.queryLocalFonts() : P && P.fontsList ? await P.fontsList() : null;
        if (Array.isArray(src)) fams = [...new Set(src.map(f => (typeof f === "string" ? f : f && f.family)).filter(f => typeof f === "string" && f.trim()))].sort((a, b) => a.localeCompare(b));
      } catch (e) { fams = null; } // permission refused or no API: the "Font name" field alone
    }
    fill();
  }
  function fill() {
    const box = document.querySelector("#viewBody .w13a-fonts"); if (!box || !fams) return;
    const q = document.querySelector("#viewBody .w13a-fontq"); const n = q ? q.value.trim().toLowerCase() : ""; const cur = lpGet("afaFontName", "");
    const list = fams.filter(f => !n || f === cur || f.toLowerCase().includes(n));
    box.innerHTML = list.slice(0, 300).map(f => `<button type="button" role="option" class="w13a-font-item ${f === cur ? "on" : ""}" aria-selected="${f === cur}" data-act="w13a-font-pick" data-v="${esc(f)}" style="font-family:&quot;${esc(clean(f))}&quot;,inherit">${esc(f)}</button>`).join("");
  }
  ACT["w13a-font-pick"] = el => { const q = document.querySelector("#viewBody .w13a-fontq"); if (!q) return; q.value = clean(el.dataset.v); ACT["afa-font-name"](q); fill(); };
  document.addEventListener("input", e => { if (e.target && e.target.classList && e.target.classList.contains("w13a-fontq")) fill(); });
  AFTER.push(() => fill());
  addStyle(`.w13a-rename{flex:1;min-width:0;font:inherit;padding:2px 6px;margin:-3px 0}
.w13a-fonts{display:flex;flex-direction:column;max-height:220px;overflow-y:auto;border:1px solid var(--line);border-radius:8px}
.w13a-fonts:empty{display:none}
.w13a-font-item{text-align:left;border:0;background:none;color:var(--fg);padding:6px 10px;font-size:14px;cursor:pointer}
.w13a-font-item:hover,.w13a-font-item:focus-visible{background:var(--surface-2)}.w13a-font-item.on{color:var(--accent);font-weight:600}`);

  return { rename, font, fill, families: () => (fams ? fams.slice() : null) };
})();
