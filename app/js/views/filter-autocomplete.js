/* Filter query autocomplete (spv): field names, operators and values (labels, projects, people) under filter inputs.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Filter-query autocomplete (fields, operators, labels, projects, people)
     ====================================================================== */
  const VK_FIELDS = ["done", "priority", "percentDone", "dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders", "labels", "project", "assignees", "title", "description"];
  const OPS = ["=", "!=", ">", ">=", "<", "<=", "like", "in", "not in"];
  const quoteV = s => (/[\s,&|()]/.test(s) ? `"${s}"` : s);
  /** Filter query autocomplete at the caret: field names, operators, or values (labels, projects, assignees) matching the typed part. → {list, from, kind} or null */
  function acSuggest(text, caret) {
    const before = text.slice(0, caret);
    const m = /("(?<!"[^"]*?")[^"]*|"[^"]*|(?<![\w./-])[\w./-]*)$/.exec(before); const part = m ? m[1] : ""; const head = before.slice(0, before.length - part.length);
    const p = part.replace(/^"/, "").toLowerCase();
    const val = /(labels|project|assignees)\s*(not in|in|\?=|!=|=)(?:[^&|()]*,)?\s*$/i.exec(head.slice(-2000)); // (the part at the caret: a long query stays fast)
    let pool = [], kind = "";
    if (val) {
      const f = val[1].toLowerCase(); kind = "value";
      pool = f === "labels" ? allTags() : f === "project" ? activeProjects().map(x => x.name) : (S.settings.people || []).map(x => x.name);
      pool = pool.map(quoteV);
    } else if (/(^|&&|\|\||\()\s*(?:!\s*)?$/.test(head)) { kind = "field"; pool = VK_FIELDS; }
    else if (/\b(\w+)\s+$/.test(head) && VK_FIELDS.some(f => new RegExp("\\b" + f + "\\s+$", "i").test(head))) { kind = "op"; pool = OPS; }
    else return null;
    const list = pool.filter(x => x.replace(/^"/, "").toLowerCase().startsWith(p) && x.toLowerCase() !== p).slice(0, 8);
    return list.length ? { list, from: caret - part.length, kind } : null;
  }
  let AC = null; // {el, box, list, from, kind, sel}
  function acClose() { if (AC && AC.box) AC.box.remove(); AC = null; }
  /** Show (or update) the autocomplete list under the filter input el, or close it when there is nothing to suggest. */
  function acRender(el) {
    const s = acSuggest(el.value, el.selectionStart == null ? el.value.length : el.selectionStart);
    if (!s) { acClose(); return; }
    if (!AC || AC.el !== el) { acClose(); const box = document.createElement("div"); box.className = "spv-ac"; box.setAttribute("role", "listbox"); box.setAttribute("aria-label", T("acLabel")); el.insertAdjacentElement("afterend", box); AC = { el, box }; }
    Object.assign(AC, s, { sel: Math.min(AC.sel || 0, s.list.length - 1) });
    el.setAttribute("aria-autocomplete", "list");
    AC.box.innerHTML = s.list.map((x, i) => `<button type="button" class="spv-ac-o ${i === AC.sel ? "on" : ""}" role="option" aria-selected="${i === AC.sel}" data-i="${i}" tabindex="-1">${esc(x)}<span class="muted spv-small">${esc(s.kind)}</span></button>`).join("");
  }
  /** Insert the i-th suggestion at the caret (a space after names and operators), close the list and keep focus. */
  function acAccept(i) {
    if (!AC) return; const el = AC.el; const v = AC.list[i]; if (v == null) return;
    const caret = el.selectionStart == null ? el.value.length : el.selectionStart;
    const ins = v + (AC.kind === "value" ? "" : " ");
    el.value = el.value.slice(0, AC.from) + ins + el.value.slice(caret);
    const pos = AC.from + ins.length; try { el.setSelectionRange(pos, pos); } catch (e) { /* this field has no text selection */ }
    acClose(); el.focus(); el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const acTarget = el => el && el.matches && el.matches("[data-pj-fq], [data-pj-validate], [data-spv-fq]");
  document.addEventListener("input", e => { if (acTarget(e.target)) acRender(e.target); });
  document.addEventListener("focusin", e => { if (acTarget(e.target)) acRender(e.target); });
  document.addEventListener("focusout", e => { if (AC && e.target === AC.el) setTimeout(() => { if (AC && document.activeElement !== AC.el) acClose(); }, 120); });
  document.addEventListener("mousedown", e => { const o = e.target.closest && e.target.closest(".spv-ac-o"); if (o && AC) { e.preventDefault(); acAccept(+o.dataset.i); } }, true);
  window.addEventListener("keydown", e => {
    if (!AC || e.target !== AC.el) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); AC.sel = (AC.sel + (e.key === "ArrowDown" ? 1 : AC.list.length - 1)) % AC.list.length; acRender(AC.el); }
    else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); acAccept(AC.sel); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); acClose(); }
  }, true);
  window.spvFilterSuggest = acSuggest;

  addStyle(`
  .spv-ac{display:flex;flex-direction:column;margin-top:4px;border:1px solid var(--line);border-radius:10px;background:var(--surface);box-shadow:var(--shadow);max-height:220px;overflow:auto;position:relative;z-index:5}
  .spv-ac-o{display:flex;justify-content:space-between;gap:12px;border:0;background:none;text-align:left;padding:6px 10px;color:var(--fg);font-family:var(--f-mono);font-size:13px;cursor:pointer}
  .spv-ac-o.on,.spv-ac-o:hover{background:var(--accent-soft)}
  `);
})();
