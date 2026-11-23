/* A visible Select button for multi-select: rows show checkboxes, a click selects, the bulk bar offers Select all and Done (prefix w9u). */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const W = W9U;
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];

  /* ======================================================================
     10. A VISIBLE "SELECT" BUTTON FOR MULTI-SELECT (Mindwtr A15)
     ====================================================================== */
  // Lists with tasks get a Select button in their header. In select mode every row shows a checkbox, a click (or tap) on a row
  // selects it instead of opening it, and the bulk bar offers Select all and Done. Esc, Done, the bar's × or leaving the list
  // ends select mode. (x, Ctrl/Cmd-click, Shift-click and long-press keep working as before.)
  const selOn = () => !!S.ui.w9uSel;
  function setSel(on) { S.ui.w9uSel = !!on; if (!on && S.sel) S.sel.clear(); if (typeof render === "function") render(); const b = $1("#viewHead .w9u-selbtn"); if (b && on) b.focus(); }
  W.setSelectMode = setSel;
  ACT["w9u-select"] = () => setSel(!selOn());
  ACT["w9u-sel-all"] = () => { $all("#viewBody .row[data-id]").forEach(r => S.sel.add(r.dataset.id)); render(); };
  const oOpen = ACT.open; ACT.open = function (el, e, c) { if (selOn() && c && c.task) { togglePick(c.id); return; } return oOpen.apply(this, arguments); };
  const oClear = ACT["bulk-clear"]; if (oClear) ACT["bulk-clear"] = function () { S.ui.w9uSel = false; return oClear.apply(this, arguments); };
  if (typeof go === "function") go = (orig => { const f = function (route) { if (route !== S.route) S.ui.w9uSel = false; return orig.apply(this, arguments); }; f.w9u = true; return f; })(go); // eslint-disable-line no-global-assign
  window.addEventListener("keydown", e => { if (e.key === "Escape" && selOn() && !(S.sel && S.sel.size) && $1("#modalWrap") && $1("#modalWrap").hidden && !S.openId) { e.preventDefault(); setSel(false); } });
  if (typeof AFTER !== "undefined") AFTER.push(() => {
    const acts = $1("#viewHead .vh-actions"); const rows = $all("#viewBody .row[data-id]");
    let btn = acts && acts.querySelector(".w9u-selbtn");
    if (acts && !btn && (rows.length || selOn()) && S.route !== "trash") { acts.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm w9u-selbtn" data-act="w9u-select" aria-pressed="false" title="${esc(IT("selT", "Select several tasks for bulk actions (x, Ctrl/Cmd-click or long-press also select)"))}">${typeof ic === "function" ? ic("check") : ""}<span>${esc(IT("select", "Select"))}</span></button>`); btn = acts.querySelector(".w9u-selbtn"); }
    if (btn) { btn.setAttribute("aria-pressed", String(selOn())); btn.classList.toggle("on", selOn()); const sp = btn.querySelector("span"); if (sp) sp.textContent = selOn() ? IT("selDone", "Done") : IT("select", "Select"); }
    document.body.classList.toggle("w9u-selmode", selOn());
    if (selOn() && !S.sel.size) rows.forEach(r => { if (r.querySelector(".pick")) return; const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "pick"; cb.dataset.act = "pick"; cb.dataset.id = r.dataset.id; cb.setAttribute("aria-label", IT("selTask", "Select task")); r.insertBefore(cb, r.firstChild); });
  });
  if (typeof renderBulkBar === "function") renderBulkBar = (orig => function () { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments); const el = document.getElementById("bulkbar"); if (!el || !selOn()) return r;
    const extra = `<button type="button" class="btn sm" data-act="w9u-sel-all">${esc(IT("selAll", "Select all"))}</button><button type="button" class="btn sm primary" data-act="w9u-select">${esc(IT("selDone", "Done"))}</button>`;
    if (!S.sel.size) el.innerHTML = `<div class="bulkbar w9u-selbar"><b>${esc(IT("selHint", "Click tasks to select them"))}</b>${extra}</div>`;
    else { const bar = el.querySelector(".bulkbar"); if (bar && !bar.querySelector('[data-act="w9u-sel-all"]')) bar.insertAdjacentHTML("beforeend", extra); }
    return r;
  })(renderBulkBar);

  addStyle(`
  /* 10. Select mode */
  .w9u-selbtn.on{background:var(--accent-soft);border-color:var(--accent)}
  `);
})();
