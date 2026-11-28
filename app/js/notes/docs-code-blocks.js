/* Docs code blocks (prefix dxr): line numbers and wrapping per code block (toggles on the block, defaults in Settings → Editor,
 * section dxr-editor). Works on the rendered blocks of the page editor after each render (AFTER), so the Markdown is unchanged.
 * Registers: ACT dxr-code, dxr-set; AFTER; SETTINGS_SECTIONS dxr-editor (category). Loads at start-up.
 * Tests: test/r2-affine.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const { IT, esc, $all } = DX;
  const W = DocsViews;

  /* ---------- code blocks: line numbers and wrap ---------- */
  const codeOpt = (k, def) => { const u = (S.ui.dxrCode = S.ui.dxrCode || {}); return u[k] != null ? u[k] : def; };
  /** Apply line numbers and wrapping (per block, else the Settings default) to every code block on the open page. */
  function decorateCode() {
    const ln = codeOpt("ln", S.settings.codeLn === true), wrap = codeOpt("wrap", S.settings.codeWrap === true);
    $all("#viewBody .afp-seg .afe-code, #viewBody .md-notes .afe-code").forEach(box => {
      box.classList.toggle("dxr-ln", ln); box.classList.toggle("dxr-wrap", wrap);
      const barEl = box.querySelector(".afe-code-bar"); if (barEl && !barEl.querySelector(".dxr-cbtn")) barEl.insertAdjacentHTML("beforeend", `<button type="button" class="dxr-cbtn afe-ui" data-act="dxr-code" data-v="ln" contenteditable="false" aria-pressed="${ln}" title="${esc(IT("code.ln", "Line numbers"))}">#</button><button type="button" class="dxr-cbtn afe-ui" data-act="dxr-code" data-v="wrap" contenteditable="false" aria-pressed="${wrap}" title="${esc(IT("code.wrap", "Wrap long lines"))}">↵</button>`);
      barEl && barEl.querySelectorAll(".dxr-cbtn").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === "ln" ? ln : wrap)));
      let g = box.querySelector(":scope > .dxr-gut"); const pre = box.querySelector("pre");
      if (!ln || !pre) { if (g) g.remove(); return; }
      const n = Math.max(1, String(pre.textContent || "").replace(/\n$/, "").split("\n").length);
      if (!g) { g = document.createElement("div"); g.className = "dxr-gut afe-ui"; g.contentEditable = "false"; g.setAttribute("aria-hidden", "true"); pre.before(g); }
      if (g.dataset.n !== String(n)) { g.dataset.n = String(n); g.textContent = Array.from({ length: n }, (x, i) => i + 1).join("\n"); }
    });
  }
  ACT["dxr-code"] = (el, e, c) => { const k = c.v; S.ui.dxrCode = Object.assign({}, S.ui.dxrCode, { [k]: !codeOpt(k, k === "ln" ? S.settings.codeLn === true : S.settings.codeWrap === true) }); decorateCode(); };
  let codeT = 0; document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#viewBody .afp-seg") && document.querySelector("#viewBody .afe-code.dxr-ln")) { clearTimeout(codeT); codeT = setTimeout(decorateCode, 150); } });
  AFTER.push(() => setTimeout(() => { decorateCode(); W.decorateEmbeds(); }, 0));
  // embeds and code blocks also appear after the render (live embeds, pasted or typed blocks): decorate them as they come
  let decoQ = false; const vb = document.getElementById("viewBody");
  if (vb) new MutationObserver(ms => { if (decoQ || !ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains("dxr-gut") && !n.classList.contains("dxr-cbtn") && (n.matches(".w11n-embed, .afe-code") || n.querySelector(".w11n-embed, .afe-code"))))) return; decoQ = true; requestAnimationFrame(() => { decoQ = false; W.decorateEmbeds(); decorateCode(); }); }).observe(vb, { childList: true, subtree: true });
  const LANGS = ["", "bash", "c", "cpp", "csharp", "css", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "yaml"];
  SETTINGS_SECTIONS.push({ id: "dxr-editor", title: () => IT("ed.title", "Editor"), html: () => `<label class="lbl">${esc(IT("ed.lang", "Default code language"))}<select class="ctl" data-act-change="dxr-set" data-k="codeLang">${LANGS.map(l => `<option value="${l}" ${l ? 'lang="zxx"' : ""} ${(S.settings.codeLang || "") === l ? "selected" : ""}>${esc(l || LX("afe.plainText", "Plain text"))}</option>`).join("")}</select></label>`
    + `<label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeLn" ${S.settings.codeLn ? "checked" : ""}><span>${esc(IT("ed.ln", "Line numbers in code blocks"))}</span></label><label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeWrap" ${S.settings.codeWrap ? "checked" : ""}><span>${esc(IT("ed.wrap", "Wrap long lines in code blocks"))}</span></label>`
    + `<label class="lbl">${esc(IT("ed.width", "Width of new pages"))}<select class="ctl" data-act-change="dxr-set" data-k="pageFull"><option value="" ${S.settings.pageFull ? "" : "selected"}>${esc(IT("ed.wNormal", "Standard"))}</option><option value="1" ${S.settings.pageFull ? "selected" : ""}>${esc(LX("afp.fullWidth", "Full width"))}</option></select></label>` });
  try { SETTINGS_CATEGORY_OF["dxr-editor"] = "appearance"; } catch (e) { /* older settings layout */ }
  ACT["dxr-set"] = el => { const k = el.dataset.k; const v = el.type === "checkbox" ? el.checked : k === "pageFull" ? el.value === "1" : el.value; if (v === false || v === "") delete S.settings[k]; else S.settings[k] = v; saveSettings(); S.ui.dxrCode = {}; };

  addStyle(`
  .afe-code{position:relative}.afe-code.dxr-ln pre{padding-left:3.2em}.dxr-gut{position:absolute;left:0;width:2.6em;text-align:right;padding-right:.4em;color:var(--muted);font:12.5px/1.5 var(--f-mono);white-space:pre;user-select:none;pointer-events:none;margin-top:10px}
  .afe-code.dxr-wrap pre,.afe-code.dxr-wrap code{white-space:pre-wrap;overflow-wrap:anywhere}.dxr-cbtn{border:1px solid var(--line);background:none;border-radius:5px;padding:0 6px;margin-left:4px;color:var(--muted);cursor:pointer;font-size:12px}.dxr-cbtn[aria-pressed="true"]{color:var(--accent);border-color:var(--accent)}
  `);
})();
