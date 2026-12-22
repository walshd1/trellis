/* Settings → Notes → Editor: the section's HTML (section dxr-editor), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/notes/docs-png-export.js, which hands the names it needs over in Lazy.ctx("dxr-editor"). Loads lazily: the Lazy group
 * "dxr-editor" (js/notes/docs-png-export.js), when Settings first draws the section. Tests: test/r2-affine.smoke.js, test/r3-affine.smoke.js, test/extension-order.smoke.js, test/notes-lazy.smoke.js. */
"use strict";
(function () {
  const { IT, esc } = DX;
  const C = Lazy.ctx("dxr-editor");
  const { LANGS } = C;
  C["dxr-editor"] = () => `<label class="lbl">${esc(IT("ed.lang", "Default code language"))}<select class="ctl" data-act-change="dxr-set" data-k="codeLang">${LANGS.map(l => `<option value="${l}" ${l ? 'lang="zxx"' : ""} ${(S.settings.codeLang || "") === l ? "selected" : ""}>${esc(l || LX("afe.plainText", "Plain text"))}</option>`).join("")}</select></label>`
    + `<label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeLn" ${S.settings.codeLn ? "checked" : ""}><span>${esc(IT("ed.ln", "Line numbers in code blocks"))}</span></label><label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeWrap" ${S.settings.codeWrap ? "checked" : ""}><span>${esc(IT("ed.wrap", "Wrap long lines in code blocks"))}</span></label>`
    + `<label class="lbl">${esc(IT("ed.width", "Width of new pages"))}<select class="ctl" data-act-change="dxr-set" data-k="pageFull"><option value="" ${S.settings.pageFull ? "" : "selected"}>${esc(IT("ed.wNormal", "Standard"))}</option><option value="1" ${S.settings.pageFull ? "selected" : ""}>${esc(LX("afp.fullWidth", "Full width"))}</option></select></label>`;
})();
