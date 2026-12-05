/* Checklist item menu and keys; Alt+Enter empty items dropped on close (w7u, w9u).
 * Loads at start-up (an index.html script), main global W9U.
 * ACT handlers: w7u-step-menu, w7u-step-do. Registers: DRAWER_BEFORE, DRAWER_AFTER, Hooks: drawer:close, drawer:open.
 * Tests: extension-order.smoke.js, globals.smoke.js, wave7-ui.smoke.js, wave9-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W7U;

  /* ======================================================================
     4. CHECKLIST ITEMS: MOVE TO TOP / BOTTOM, ADD ITEM BELOW (Mindwtr A23)
     ====================================================================== */
  const stepsOf = () => { const t = S.tasks[S.openId]; return t ? t.steps || [] : []; };
  const newStepIds = new Set(); W.newSteps = newStepIds; // js/tasks/checklist.js drops an empty one when the drawer closes (Esc)
  /** Focus checklist step sid's text field (or its grip), retrying after the drawer redraws. */
  function focusStep(sid, grip) {
    const f = () => { const el = $1(grip ? `#drawer .w6u-grip[data-v="${CSS.escape(sid)}"]` : `#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (el && document.activeElement !== el) el.focus(); };
    f(); setTimeout(f, 0); setTimeout(f, 60);
  }
  const say = msg => { const l = $1("#w6uLive") || $1("#w7uLive"); if (l) l.textContent = msg; };
  /** Run a step action on the open task (move up / down, indent, delete, convert to task…), keeping typed text and the focus. → whether it ran */
  function stepAction(sid, what, focusGrip) {
    const t = S.tasks[S.openId]; if (!t) return false; const st = t.steps || []; const i = st.findIndex(s => s.id === sid); if (i < 0) return false;
    // keep text typed but not yet saved
    const inp = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (inp && inp.value !== st[i].text) t.steps[i] = Object.assign({}, st[i], { text: inp.value });
    closeStepMenu();
    if (what === "below") {
      const id = newId(); const ns = t.steps.slice(); ns.splice(i + 1, 0, { id, text: "", done: false }); newStepIds.add(id);
      updateTask(t.id, { steps: ns }); if (typeof renderDrawer === "function") renderDrawer(); focusStep(id, false);
      say(IT("stepAdded", "New item added below")); return true;
    }
    const to = what === "top" ? 0 : st.length - 1; if (to === i) { focusStep(sid, focusGrip); return false; }
    const moved = window.W6U && W6U.moveStep ? W6U.moveStep(t.id, sid, to) : false;
    if (moved) { focusStep(sid, focusGrip); say(what === "top" ? IT("stepTop", "Moved to the top") : IT("stepBottom", "Moved to the bottom")); }
    return moved;
  }
  W.stepAction = stepAction;
  let menuSid = null; // open menu survives drawer re-renders (debounced saves re-render the drawer)
  /** Close the open step menu, its button collapsed and optionally focused again. */
  function closeStepMenu(refocus) { menuSid = null; const m = $1("#drawer .w7u-stepmenu"); if (!m) return; const sid = m.dataset.sid; m.remove(); const b = sid && $1(`#drawer .w7u-stepmore[data-v="${CSS.escape(sid)}"]`); if (b) { b.setAttribute("aria-expanded", "false"); if (refocus) b.focus(); } }
  /** Open (or toggle) the ⋯ menu of a checklist step: move, indent, convert to task, delete; arrow keys move through it. */
  function openStepMenu(btn, keep) {
    const sid = btn.dataset.v; const was = $1("#drawer .w7u-stepmenu"); const same = was && was.dataset.sid === sid; if (!keep) { closeStepMenu(); if (same) return; }
    const st = stepsOf(); const i = st.findIndex(s => s.id === sid); if (i < 0) return;
    const item = (v, label, key, dis) => `<button type="button" role="menuitem" class="w7u-smi" data-act="w7u-step-do" data-v="${v}" data-sid="${esc(sid)}" ${dis ? 'aria-disabled="true" disabled' : ""}><span>${esc(label)}</span><span class="muted mono w7u-key">${esc(key)}</span></button>`;
    btn.insertAdjacentHTML("afterend", `<div class="w7u-stepmenu" role="menu" data-sid="${esc(sid)}" aria-label="${esc(IT("stepMenu", "Checklist item actions"))}">${item("top", IT("mTop", "Move to top"), "Alt+Shift+↑", i === 0)}${item("bottom", IT("mBottom", "Move to bottom"), "Alt+Shift+↓", i === st.length - 1)}${item("below", IT("mBelow", "Add item below"), "Alt+Enter")}</div>`);
    btn.setAttribute("aria-expanded", "true"); menuSid = sid;
    const items = $all("#drawer .w7u-stepmenu .w7u-smi:not([disabled])"); const f = items[keep && keep.idx >= 0 ? Math.min(keep.idx, items.length - 1) : 0]; if (f && (!keep || keep.focus)) f.focus();
  }
  ACT["w7u-step-menu"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); openStepMenu(el); };
  ACT["w7u-step-do"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); stepAction(el.dataset.sid, el.dataset.v, false); };
  /** Add a ⋯ menu button to every checklist step of the drawer (once), before its delete button. */
  function decorateStepMenus() {
    $all("#drawer .steps > .step[data-w6u-sid]").forEach(el => {
      if (el.querySelector(".w7u-stepmore")) return; const sid = el.dataset.w6uSid; const del = el.querySelector('[data-act="del-step"]');
      const b = `<button type="button" class="icon-btn sm w7u-stepmore" data-act="w7u-step-menu" data-v="${esc(sid)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(IT("stepMore", "More actions for this item"))}" title="${esc(IT("stepMoreT", "Move to top or bottom, add an item below"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg></button>`;
      if (del) del.insertAdjacentHTML("beforebegin", b); else el.insertAdjacentHTML("beforeend", b);
    });
  }
  // The open item menu survives a re-render: noted before the drawer is drawn (one slot per renderDrawer level, so a render
  // inside a render, even one that throws, keeps the outer level's state), reopened after.
  const menuKeep = [];
  DRAWER_BEFORE.push(() => {
    const ae = document.activeElement; const inMenu = !!(ae && ae.closest && ae.closest("#drawer .w7u-stepmenu")); const idx = inMenu ? $all("#drawer .w7u-stepmenu .w7u-smi:not([disabled])").indexOf(ae) : -1;
    menuKeep.length = drawerDepth; menuKeep[drawerDepth - 1] = { inMenu, idx, sid: menuSid };
  });
  DRAWER_AFTER.push(() => {
    const { inMenu, idx, sid } = menuKeep[drawerDepth - 1] || {}; menuKeep.length = Math.max(0, drawerDepth - 1);
    decorateStepMenus(); if (sid && !$1("#drawer .w7u-stepmenu")) { const b = $1(`#drawer .w7u-stepmore[data-v="${CSS.escape(sid)}"]`); if (b) openStepMenu(b, { idx, focus: inMenu }); else menuSid = null; }
  });
  // Keys (window capture: before the one-step Alt+↑/↓ move in js/tasks/checklist-drag.js)
  window.addEventListener("keydown", e => {
    const el = e.target; if (!S.openId || !el || !el.closest) return;
    const menu = el.closest("#drawer .w7u-stepmenu");
    if (menu) {
      const items = $all(".w7u-smi:not([disabled])", menu); const k = items.indexOf(el);
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeStepMenu(true); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const n = items[(k + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); return; }
      if (e.key === "Tab") { closeStepMenu(); return; }
      return;
    }
    if (!el.closest("#drawer .steps")) return;
    const grip = el.classList && el.classList.contains("w6u-grip"); const inStep = el.dataset && el.dataset.f === "stepText";
    if (!grip && !inStep) return; const sid = grip ? el.dataset.v : el.dataset.sid;
    if (e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); e.stopImmediatePropagation(); stepAction(sid, e.key === "ArrowUp" ? "top" : "bottom", grip); return; }
    if (inStep && e.altKey && !e.shiftKey && e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); stepAction(sid, "below"); }
  }, true);
  document.addEventListener("click", e => { const m = $1("#drawer .w7u-stepmenu"); if (m && !e.target.closest(".w7u-stepmenu, .w7u-stepmore")) closeStepMenu(); }, true);
  // An item added with "Add item below" and left empty goes away again.
  document.addEventListener("focusout", e => {
    const el = e.target; if (!el || !el.dataset || el.dataset.f !== "stepText" || !newStepIds.has(el.dataset.sid)) return;
    const sid = el.dataset.sid; setTimeout(() => {
      const t = S.tasks[S.openId]; if (!t) return; const cur = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (cur && document.activeElement === cur) return;
      const s = (t.steps || []).find(x => x.id === sid); newStepIds.delete(sid);
      if (s && !String((cur ? cur.value : s.text) || "").trim()) { updateTask(t.id, { steps: t.steps.filter(x => x.id !== sid) }); if (typeof renderDrawer === "function") renderDrawer(); }
    }, 0);
  });

  /** Add the polite live region used to announce checklist moves (once). */
  const live = () => { if ($1("#w7uLive") || !document.body) return; const d = document.createElement("div"); d.id = "w7uLive"; d.className = "w6u-sr"; d.setAttribute("aria-live", "polite"); document.body.appendChild(d); };
  live();

  addStyle(`
  #drawer .steps > .step{position:relative}
  .w7u-stepmore{flex:none;color:var(--muted)}
  .w7u-stepmenu{position:absolute;z-index:30;top:100%;inset-inline-end:0;min-width:200px;max-width:calc(100vw - 32px);background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;display:flex;flex-direction:column}
  .w7u-smi{display:flex;justify-content:space-between;gap:12px;align-items:center;background:none;border:0;color:var(--fg);font:inherit;padding:7px 9px;border-radius:7px;text-align:start;cursor:pointer}
  .w7u-smi:hover,.w7u-smi:focus-visible{background:var(--accent-soft)} .w7u-smi[disabled]{opacity:.45;cursor:default}
  .w7u-key{font-size:11px}
  `);
})();
(() => {
  const W = window.W9U = { test: {} }; // the merged test hook: wave9-ui.js's other files add to it
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     9. CHECKLIST: Alt+Enter THEN Esc LEAVES NO EMPTY ITEM (Mindwtr A23)
     ====================================================================== */
  // An item added with Alt+Enter and left empty is removed when focus leaves it (above); Esc closes the whole drawer
  // first, so that check found no open task. Closing the drawer now drops such items too.
  function dropNewEmptySteps() {
    const ns = window.W7U && W7U.newSteps; const t = S.openId && S.tasks[S.openId]; if (!ns || !ns.size || !t || !Array.isArray(t.steps)) return;
    const val = sid => { const el = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); return el ? el.value : null; };
    const gone = t.steps.filter(s => ns.has(s.id) && !String(val(s.id) ?? s.text ?? "").trim()).map(s => s.id);
    if (!gone.length) return; gone.forEach(id => ns.delete(id)); updateTask(t.id, { steps: t.steps.filter(s => !gone.includes(s.id)) });
  }
  W.dropNewEmptySteps = dropNewEmptySteps;
  Hooks.on("drawer:close", () => dropNewEmptySteps());
  Hooks.on("drawer:open", id => { if (S.openId && id !== S.openId) dropNewEmptySteps(); }, 10); // switching to another task counts as leaving it; first (js/projects/workspaces.js 20)
})();
