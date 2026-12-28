/* A main landmark and a skip link to the content (spv).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Accessibility: main landmark and skip link
     ====================================================================== */
  function a11y() {
    const sc = $("#scroll"); if (sc && !sc.getAttribute("role")) { sc.setAttribute("role", "main"); sc.setAttribute("aria-label", T("skip").replace(/^Skip to /, "") || "Content"); sc.id = sc.id || "scroll"; }
    if (!$(".spv-skip")) { const a = document.createElement("a"); a.className = "spv-skip"; a.href = "#scroll"; a.dataset.act = "spv-skip"; a.textContent = T("skip"); document.body.insertBefore(a, document.body.firstChild); }
  }
  ACT["spv-skip"] = () => { const v = $("#view"); if (!v) return; v.setAttribute("tabindex", "-1"); v.focus(); };
  if (document.body) a11y(); else document.addEventListener("DOMContentLoaded", a11y);

  addStyle(`
  .spv-skip{position:absolute;left:8px;top:-60px;z-index:1000;background:var(--accent);color:var(--accent-ink);padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:600}
  .spv-skip:focus{top:8px}
  `);
})();
