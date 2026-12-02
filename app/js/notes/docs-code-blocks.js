/* Docs code blocks (prefix dxr): line numbers, wrapping and an HTML preview per code block (toggles on the block, defaults in Settings → Editor,
 * section dxr-editor). Works on the rendered blocks of the page editor after each render (AFTER), so the Markdown is unchanged.
 * Registers: ACT dxr-code, dxr-code-pv, dxr-set; AFTER; SETTINGS_SECTIONS dxr-editor (category). Loads at start-up.
 * Tests: test/r2-affine.smoke.js, test/r10-notes.smoke.js. */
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
      barEl && barEl.querySelectorAll(".dxr-cbtn:not(.dxr-pvbtn)").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === "ln" ? ln : wrap)));
      if (barEl && box.dataset.lang === "html" && !barEl.querySelector(".dxr-pvbtn")) barEl.insertAdjacentHTML("beforeend", `<button type="button" class="dxr-cbtn dxr-pvbtn afe-ui" data-act="dxr-code-pv" contenteditable="false" aria-pressed="false" title="${esc(IT("code.pvTip", "Preview the HTML (scripts do not run)"))}">${esc(IT("code.pv", "Preview"))}</button>`);
      if (box.dataset.lang === "html") htmlPreview(box, !!(S.ui.dxrPv || {})[pvKey(box)]);
      let g = box.querySelector(":scope > .dxr-gut"); const pre = box.querySelector("pre");
      if (!ln || !pre) { if (g) g.remove(); return; }
      const n = Math.max(1, String(pre.textContent || "").replace(/\n$/, "").split("\n").length);
      if (!g) { g = document.createElement("div"); g.className = "dxr-gut afe-ui"; g.contentEditable = "false"; g.setAttribute("aria-hidden", "true"); pre.before(g); }
      if (g.dataset.n !== String(n)) { g.dataset.n = String(n); g.textContent = Array.from({ length: n }, (x, i) => i + 1).join("\n"); }
    });
  }
  /* HTML preview (AFFiNE row 9): an html code block shows its rendering in a sandboxed frame under the code: no scripts, no
     same origin, a CSP that loads nothing from the network (inline styles and data: pictures only). Not saved. */
  const PV_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";
  const PV_HEAD = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PV_CSP}">`;
  const MINE = new WeakSet();
  /* the DOM safety net (js/security/sanitizer.js) removes every iframe it is not told about: these frames are vouched for
     only while made here, fully sandboxed (no token at all), without a src and with the CSP above leading the document */
  try { W11X.frameOk.push(el => MINE.has(el) && el.getAttribute("sandbox") === "" && !el.hasAttribute("src") && String(el.getAttribute("srcdoc") || "").startsWith(PV_HEAD)); } catch (e) { /* no safety net */ }
  /** The key of an html code block's preview state (the editor re-draws its own UI parts, so the state lives in S.ui): page and position. */
  const pvKey = box => { const d = box.closest("[data-afp-page]"); const all = d ? [...d.querySelectorAll('.afe-code[data-lang="html"]')] : [box]; return (d ? d.dataset.afpPage : "") + "#" + all.indexOf(box); };
  /** Show (on) or remove the preview frame of an html code block; an open frame follows the code. @param {Element} box .afe-code */
  function htmlPreview(box, on) {
    let f = box.querySelector(":scope > .dxr-pv"); const btn = box.querySelector(".dxr-pvbtn");
    if (btn) btn.setAttribute("aria-pressed", String(!!on));
    if (!on) { if (f) f.remove(); return null; }
    const pre = box.querySelector("pre"); const src = PV_HEAD + String(pre ? pre.textContent : "");
    if (!f) { f = document.createElement("iframe"); MINE.add(f); f.className = "dxr-pv afe-ui"; f.setAttribute("sandbox", ""); f.setAttribute("referrerpolicy", "no-referrer"); f.setAttribute("contenteditable", "false"); f.title = IT("code.pv", "Preview"); f.srcdoc = src; box.appendChild(f); }
    else if (f.srcdoc !== src) f.srcdoc = src;
    return f;
  }
  ACT["dxr-code-pv"] = el => { const box = el.closest(".afe-code"); if (!box) return; const k = pvKey(box); const u = (S.ui.dxrPv = S.ui.dxrPv || {}); u[k] = !u[k]; htmlPreview(box, u[k]); };
  ACT["dxr-code"] = (el, e, c) => { const k = c.v; S.ui.dxrCode = Object.assign({}, S.ui.dxrCode, { [k]: !codeOpt(k, k === "ln" ? S.settings.codeLn === true : S.settings.codeWrap === true) }); decorateCode(); };
  let codeT = 0; document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#viewBody .afp-seg") && document.querySelector("#viewBody .afe-code.dxr-ln, #viewBody .afe-code > .dxr-pv")) { clearTimeout(codeT); codeT = setTimeout(decorateCode, 150); } });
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
  .dxr-pv{display:block;width:100%;min-height:160px;border:0;border-top:1px solid var(--line);background:#fff;border-radius:0 0 8px 8px}
  `);
})();
