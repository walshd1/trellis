/* Markdown checklists in notes (spv): x/y progress on rows, tick items, check all / uncheck all / clear completed; with
 * the Super Productivity key preset, Ctrl+C copies the highlighted tasks and their subtasks as a checklist.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Markdown checklist in notes.
     Adapted from Super Productivity (MIT, Copyright (c) Johannes Millan):
     src/app/features/markdown-checklist/checklist-operations.ts and get-checklist-progress.ts
     ====================================================================== */
  const CK_ITEM = /^\s*[-*+] \[[ xX]\]\s+\S/;
  const CK_DONE = /^\s*[-*+] \[[xX]\]\s+\S/;
  /** Checkbox progress of Markdown notes ({done, total} of "- [ ]" items); null when there are none. */
  const ckProgress = notes => { if (!notes) return null; let total = 0, done = 0; for (const l of String(notes).split("\n")) if (CK_ITEM.test(l)) { total++; if (CK_DONE.test(l)) done++; } return total ? { done, total } : null; };
  /** Notes with every checklist item ticked (on) or unticked. */
  const ckSetAll = (notes, on) => String(notes).split("\n").map(l => !CK_ITEM.test(l) ? l : on ? l.replace(/([-*+]) \[ \]/, "$1 [x]") : l.replace(/([-*+]) \[[xX]\]/, "$1 [ ]")).join("\n");
  const ckClear = notes => String(notes).split("\n").filter(l => !CK_DONE.test(l)).join("\n");
  /** Notes with the n-th checklist item (0-based) toggled. */
  function ckToggle(notes, n) { const ls = String(notes).split("\n"); let seen = -1; for (let i = 0; i < ls.length; i++) { if (!CK_ITEM.test(ls[i])) continue; if (++seen === n) { ls[i] = CK_DONE.test(ls[i]) ? ls[i].replace(/([-*+]) \[[xX]\]/, "$1 [ ]") : ls[i].replace(/([-*+]) \[ \]/, "$1 [x]"); break; } } return ls.join("\n"); }
  Object.assign(spvChecklist, { progress: ckProgress, setAll: ckSetAll, clear: ckClear, toggle: ckToggle });
  ROW_META.push(t => { const p = ckProgress(t.notes); return p ? `<span class="spv-ck ${p.done === p.total ? "m-today" : ""}" title="${esc(T("ckProgress", p))}">${ic("check")}${p.done}/${p.total}</span>` : ""; });
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return ""; const p = ckProgress(t.notes); if (!p) return "";
    const items = String(t.notes).split("\n").filter(l => CK_ITEM.test(l));
    return `<div class="spv-ckd"><div class="section-t">${esc(T("ckTitle"))} <span class="muted">${p.done}/${p.total}</span></div>
      <div class="spv-ck-items">${items.map((l, i) => `<label class="spv-ck-item"><input type="checkbox" data-act-change="spv-ck" data-id="${esc(t.id)}" data-v="${i}" ${CK_DONE.test(l) ? "checked" : ""}><span>${esc(l.replace(/^\s*[-*+] \[[ xX]\]\s+/, ""))}</span></label>`).join("")}</div>
      <div class="hstack"><button type="button" class="btn sm" data-act="spv-ck-all" data-id="${esc(t.id)}" data-v="1">${esc(T("ckAll"))}</button><button type="button" class="btn sm" data-act="spv-ck-all" data-id="${esc(t.id)}" data-v="0">${esc(T("ckNone"))}</button><button type="button" class="btn sm" data-act="spv-ck-clear" data-id="${esc(t.id)}">${esc(T("ckClear"))}</button></div></div>`;
  });
  const ckSave = (t, notes) => { updateTask(t.id, { notes }); if (S.openId === t.id) renderDrawer(); };
  ACT["spv-ck"] = (el, e, c) => c.task && ckSave(c.task, ckToggle(c.task.notes, +c.v));
  ACT["spv-ck-all"] = (el, e, c) => c.task && ckSave(c.task, ckSetAll(c.task.notes, c.v === "1"));
  ACT["spv-ck-clear"] = (el, e, c) => c.task && ckSave(c.task, ckClear(c.task.notes));
  // Super Productivity preset: Ctrl+C copies the highlighted (or selected) tasks and their subtasks as a markdown checklist.
  function mdChecklist(ids) {
    const seen = new Set(); const out = [];
    const walk = (t, d) => { if (!t || seen.has(t.id)) return; seen.add(t.id); out.push(`${"  ".repeat(d)}- [${isDoneStatus(t) ? "x" : " "}] ${t.title || ""}`); Engine.childrenOf(t, S.tasks).forEach(k => walk(k, d + 1)); };
    ids.map(id => S.tasks[id]).filter(Boolean).forEach(t => walk(t, 0));
    return out.join("\n");
  }
  window.spvMdChecklist = mdChecklist;
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) {
    KP.P.superprod.keys["Ctrl+c"] = () => {
      if (String(window.getSelection ? getSelection() : "")) return false; // copying selected text stays normal
      const ids = S.sel.size ? [...S.sel] : (typeof kbTask === "function" && kbTask() ? [kbTask().id] : []); if (!ids.length) return false;
      const txt = mdChecklist(ids); if (typeof copyText === "function") copyText(txt, T("mdCopied")); else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast(T("mdCopied")), () => {});
    };
    KP.P.superprod.help.push(["Ctrl+C", T("mdCopyHelp")]);
  }

  addStyle(`
  .spv-ckd{margin-top:6px}
  .spv-ck-items{display:flex;flex-direction:column;gap:4px;margin:6px 0}
  .spv-ck-item{display:flex;gap:8px;align-items:flex-start;font-size:14px}
  `);
})();
