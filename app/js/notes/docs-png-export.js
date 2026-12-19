/* Docs views, start-up part (DocsViews / DXR; prefix dxr): the peek view, synced docs, the linked-doc switch and page info
 * (js/notes/docs-views.js) and the code-block tools (js/notes/docs-code-blocks.js) are in the Lazy group "editor" of
 * js/notes/editor-core.js, which a page waits for. What stays here keeps its place: the journal placeholder in a daily page's
 * header (AFP.headExtras), Ctrl+click on a page chip opens the peek (after the group loads), rendered notes with code blocks
 * or embeds load the group (its files decorate them as they load), Settings → Editor (dxr-editor, ACT dxr-set).
 * Docs: More → Export as PNG, the page drawn on a canvas at 2×. The drawing, js/notes/docs-png-render.js, loads on the first
 * export (start-up weight); DXR.exportPng(pid) → Promise loads it, then runs it.
 * Globals: DocsViews (DocsR2, DXR). Registers: ACT dxr-png, dxr-set, AFP.moreItems (its menu entry), AFP.headExtras, AFTER,
 * SETTINGS_SECTIONS dxr-editor (category). Loads at start-up.
 * Tests: test/r2-affine.smoke.js, test/r3-affine.smoke.js, test/extension-order.smoke.js, test/notes-lazy.smoke.js. */
"use strict";
const DocsViews = (() => {
  const W = { test: {} };
  if (!globalThis.document) return W;
  const { IT, esc } = DX;
  AFP.headExtras.push((rec, coll) => {
    if (coll !== "pages" || rec.deletedAt || rec.otype) return "";
    return rec.daily && /^\d{4}-\d{2}-\d{2}$/.test(rec.daily) ? `<div class="dxr-journal" data-dxr-j="${esc(rec.id)}"></div>` : "";
  });
  /** The page id a page chip or wiki-link chip points at, or null. */
  const pageOfChip = W.pageOfChip = el => { const r = el && (el.dataset.route || ""); const m = /^page-([A-Za-z0-9_-]+)$/.exec(r); return m ? m[1] : el && el.classList.contains("w11n-link") ? el.dataset.v || null : null; };
  document.addEventListener("click", e => {
    if (!(e.ctrlKey || e.metaKey)) return; const chip = e.target.closest && e.target.closest(".afp-mention[data-route^='page-'], .w11n-link[data-v]"); if (!chip) return;
    const pid = pageOfChip(chip); if (!pid || !DX.page(pid)) return; e.preventDefault(); e.stopPropagation(); Lazy.use("editor", () => W.peek(pid));
  }, true);
  AFTER.push(() => { if (!Lazy.loaded("editor") && document.querySelector("#viewBody .md-notes .afe-code, #viewBody .w11n-embed[data-w11n-src]")) Lazy.load("editor").catch(() => {}); });
  const LANGS = ["", "bash", "c", "cpp", "csharp", "css", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "yaml"];
  SETTINGS_SECTIONS.push({ id: "dxr-editor", title: () => IT("ed.title", "Editor"), html: () => `<label class="lbl">${esc(IT("ed.lang", "Default code language"))}<select class="ctl" data-act-change="dxr-set" data-k="codeLang">${LANGS.map(l => `<option value="${l}" ${l ? 'lang="zxx"' : ""} ${(S.settings.codeLang || "") === l ? "selected" : ""}>${esc(l || LX("afe.plainText", "Plain text"))}</option>`).join("")}</select></label>`
    + `<label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeLn" ${S.settings.codeLn ? "checked" : ""}><span>${esc(IT("ed.ln", "Line numbers in code blocks"))}</span></label><label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeWrap" ${S.settings.codeWrap ? "checked" : ""}><span>${esc(IT("ed.wrap", "Wrap long lines in code blocks"))}</span></label>`
    + `<label class="lbl">${esc(IT("ed.width", "Width of new pages"))}<select class="ctl" data-act-change="dxr-set" data-k="pageFull"><option value="" ${S.settings.pageFull ? "" : "selected"}>${esc(IT("ed.wNormal", "Standard"))}</option><option value="1" ${S.settings.pageFull ? "selected" : ""}>${esc(LX("afp.fullWidth", "Full width"))}</option></select></label>` });
  try { SETTINGS_CATEGORY_OF["dxr-editor"] = "appearance"; } catch (e) { /* older settings layout */ }
  ACT["dxr-set"] = el => { const k = el.dataset.k; const v = el.type === "checkbox" ? el.checked : k === "pageFull" ? el.value === "1" : el.value; if (v === false || v === "") delete S.settings[k]; else S.settings[k] = v; saveSettings(); S.ui.dxrCode = {}; };

  return W;
})();
const DocsR2 = DocsViews;
(() => {
  if (!globalThis.document) return;
  const { IT } = DX;
  const W = DocsViews;

  /* ---------- export as PNG ---------- */
  AFP.moreItems.push((p, b) => b("dxr-png", "edgExport", IT("png.menu", "Export as PNG")));
  ACT["dxr-png"] = (el, e, c) => { closeModal(); W.exportPng(c.v); };
  W.exportPng = pid => lzJS("notes/docs-png-render").then(() => W.exportPng(pid));
})();
const DXR = DocsR2;
