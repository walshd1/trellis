/* Rendering while a field has focus: the body re-renders at once after a Feed post or a view setting change while a field keeps focus; go() blurs a page editor (prefix w9u; W9U is the merged test hook).
 * Loads at start-up (an index.html script). Tests: test/wave9-ui.smoke.js. */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const W = W9U;
  /** Whether el is a text field (contenteditable, a textarea or a typing input rather than a checkbox, button, range
   * …). */
  const isText = el => !!el && (el.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(el.tagName) && !["checkbox", "radio", "file", "button", "submit", "range", "color"].includes(el.type)));

  /* ======================================================================
     RENDER FIXES
     ====================================================================== */
  /** A stable selector for a form field so it can be found again after a body re-render. */
  function fieldKey(el) {
    if (!el || !el.closest) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    const f = el.closest("form[data-form]"); const nm = el.getAttribute("name");
    if (f && nm) { let s = `form[data-form="${CSS.escape(f.dataset.form)}"]`; const tail = ` [name="${CSS.escape(nm)}"]`; return f.dataset.v != null ? [`#viewBody ${s}[data-v="${CSS.escape(f.dataset.v)}"]` + tail, `#viewBody ${s}` + tail] : `#viewBody ${s}` + tail; }
    for (const a of ["data-act-change", "data-x", "data-v", "data-afd-editor"]) if (el.hasAttribute(a)) { let s = `${el.tagName.toLowerCase()}[${a}="${CSS.escape(el.getAttribute(a))}"]`; if (a === "data-act-change" && el.dataset.v != null) s += `[data-v="${CSS.escape(el.dataset.v)}"]`; return "#viewBody " + s; }
    return null;
  }
  /** Re-render the view body now even though a field in it has focus; that field keeps its text, caret and focus. */
  function forceBody() {
    const vb = $("#viewBody"); if (!vb || typeof renderBody !== "function") return;
    const ae = document.activeElement; const inBody = ae && vb.contains(ae) && isText(ae) && !ae.isContentEditable;
    const key = inBody ? fieldKey(ae) : null; const val = inBody ? ae.value : null;
    let ss = null, se = null; try { if (inBody) { ss = ae.selectionStart; se = ae.selectionEnd; } } catch (e) { /* this field has no text selection */ }
    renderBody();
    if (!key) return;
    const el = [].concat(key).map(k => $(k)).find(Boolean); if (!el) return;
    if (el.value !== val) el.value = val;
    try { el.focus({ preventScroll: true }); if (ss != null) el.setSelectionRange(ss, se); } catch (e) { /* scrolling or focus is a convenience */ }
  }
  W.forceBody = forceBody;
  // Feed view (AppFlowy row 84): the post box keeps focus, so the global render skipped the body.
  const wrapAct = (name, after) => { const o = ACT[name]; if (typeof o !== "function" || o.w9u) return false; const f = function () { const r = o.apply(this, arguments); try { after.apply(this, arguments); } catch (e) { console.error(e); } return r; }; f.w9u = true; ACT[name] = f; return true; };
  const wrapLater = (name, after) => { if (!wrapAct(name, after)) document.addEventListener("DOMContentLoaded", () => wrapAct(name, after), { once: true }); };
  wrapLater("form:afd-feed-add", () => forceBody());
  // A view setting changed (select / checkbox with data-act-change) while another text field in the body keeps focus — e.g.
  // the board's Group by while a column's "+ Add a card" box is focused (AppFlowy bug 4): render now instead of deferring.
  document.addEventListener("change", e => {
    const el = e.target; const vb = $("#viewBody"); if (!el || !vb || !vb.contains(el) || !el.matches || !el.matches("select[data-act-change], input[type=checkbox][data-act-change], input[type=radio][data-act-change]")) return;
    const check = () => { const ae = document.activeElement; if (typeof bodyDeferred !== "undefined" && bodyDeferred && ae && ae !== el && vb.contains(ae) && isText(ae) && !ae.isContentEditable) forceBody(); };
    setTimeout(check, 0); requestAnimationFrame(() => setTimeout(check, 0));
  });
  // Navigating in code while the caret is in a page editor (AppFlowy bug 8): blur first, so the body is not held back as "typing".
  Hooks.on("route:change", ({ to }) => {
    try { const ae = document.activeElement; const vb = document.getElementById("viewBody"); if (to !== S.route && ae && ae !== document.body && vb && vb.contains(ae) && ae.blur) ae.blur(); } catch (e) { /* scrolling or focus is a convenience */ }
  }); // last of the route:change listeners (js/tasks/select-mode.js -10, js/tasks/multi-select.js -20 run first)
})();
