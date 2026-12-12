/* Checklist steps reorder by drag and keys (w6u; W6U: merged test hook).
 * Loads at start-up (an index.html script), main global W6U.
 * ACT handlers: w6u-step-move. Registers: DRAWER_AFTER.
 * Tests: globals.smoke.js, wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  /** @type {any} open namespace: other code adds members (window.W6U is any in app/types/globals.d.ts) */ const W = window.W6U = { test: {} };

  /* ======================================================================
     2. REORDER CHECKLIST STEPS (Microsoft To Do #76)
     ====================================================================== */
  function moveStep(tid, sid, to) {
    const t = S.tasks[tid]; if (!t) return false; const st = (t.steps || []).slice(); const i = st.findIndex(s => s.id === sid); if (i < 0) return false;
    to = Math.max(0, Math.min(st.length - 1, to)); if (to === i) return false;
    const [s] = st.splice(i, 1); st.splice(to, 0, s); updateTask(tid, { steps: st });
    if (typeof renderDrawer === "function") renderDrawer();
    return true;
  }
  W.moveStep = moveStep;
  /** Give each checklist step of the drawer its id and a drag grip (once), so steps can be reordered by pointer or keys. */
  function decorateSteps() {
    const box = $("#drawer .steps"); if (!box) return;
    $$(":scope > .step", box).forEach(el => {
      const inp = el.querySelector("input[data-sid]"); if (!inp || el.dataset.w6uSid) return;
      el.dataset.w6uSid = inp.dataset.sid;
      el.insertAdjacentHTML("afterbegin", `<button type="button" class="w6u-grip grip icon-btn sm" data-act="w6u-step-move" data-v="${esc(inp.dataset.sid)}" aria-label="${esc(IT("stepGrip", "Move step (drag, or use the arrow keys)"))}" title="${esc(IT("stepGripT", "Drag to reorder"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/></svg></button>`);
    });
  }
  DRAWER_AFTER.push(() => { decorateSteps(); applyStepFocus(); });
  ACT["w6u-step-move"] = () => {}; // the grip itself: drag or arrow keys
  const stepIdx = sid => { const t = S.tasks[S.openId]; return t ? (t.steps || []).findIndex(s => s.id === sid) : -1; };
  // Keep focus on the moved step across drawer re-renders (the move itself re-renders, and so may the next scheduled render).
  let stepFocus = null;
  /** Put the focus back on the remembered step (its grip or text) after a redraw, for up to the remembered time. */
  const applyStepFocus = () => {
    if (!stepFocus || Date.now() > stepFocus.until) { stepFocus = null; return; }
    const sel = stepFocus.grip ? `#drawer .w6u-grip[data-v="${CSS.escape(stepFocus.sid)}"]` : `#drawer input[data-f="stepText"][data-sid="${CSS.escape(stepFocus.sid)}"]`;
    const el = $(sel); if (el && document.activeElement !== el) el.focus();
  };
  const refocusGrip = (sid, grip = true) => { stepFocus = { sid, grip, until: Date.now() + 1500 }; applyStepFocus(); setTimeout(applyStepFocus, 0); };
  document.addEventListener("keydown", e => {
    if (!S.openId || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    const el = e.target; if (!el || !el.closest || !el.closest("#drawer .steps")) return;
    const grip = el.classList && el.classList.contains("w6u-grip"); const inStep = el.dataset && el.dataset.f === "stepText" && e.altKey;
    if (!grip && !inStep) return;
    const sid = grip ? el.dataset.v : el.dataset.sid; const i = stepIdx(sid); if (i < 0) return;
    e.preventDefault(); e.stopPropagation();
    if (inStep && el.value !== (S.tasks[S.openId].steps[i] || {}).text) { const t = S.tasks[S.openId]; t.steps[i] = Object.assign({}, t.steps[i], { text: el.value }); }
    if (moveStep(S.openId, sid, i + (e.key === "ArrowUp" ? -1 : 1))) {
      refocusGrip(sid, grip);
      const t = S.tasks[S.openId]; const n = stepIdx(sid);
      const live = $("#w6uLive"); if (live) live.textContent = IT("stepMoved", "Step moved to position {n} of {count}", { n: n + 1, count: t.steps.length });
    }
  }, true);
  // Pointer drag: from the grip or anywhere on the step row (a vertical move onto another step reorders).
  let sd = null;
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) return; const row = e.target.closest && e.target.closest("#drawer .steps > .step[data-w6u-sid]"); if (!row) return;
    if (e.target.closest('input[type="checkbox"], button:not(.w6u-grip)')) return;
    sd = { sid: row.dataset.w6uSid, y: e.clientY, row, over: null, after: false, moving: false };
    if (e.target.closest(".w6u-grip")) e.preventDefault();
  }, true);
  /** Remove the drag marks (before / after / dragging) from the drawer's steps. */
  const clearStepOver = () => $$("#drawer .w6u-step-before, #drawer .w6u-step-after, #drawer .w6u-step-drag").forEach(x => x.classList.remove("w6u-step-before", "w6u-step-after", "w6u-step-drag"));
  document.addEventListener("pointermove", e => {
    if (!sd) return; if (!sd.moving && Math.abs(e.clientY - sd.y) < 6) return;
    const el = document.elementFromPoint(e.clientX, e.clientY); const over = el && el.closest && el.closest("#drawer .steps > .step[data-w6u-sid]");
    clearStepOver(); sd.row.classList.add("w6u-step-drag");
    if (!over || over === sd.row) { sd.over = null; if (sd.moving) e.preventDefault(); return; }
    sd.moving = true; e.preventDefault(); try { const s = getSelection(); if (s && s.removeAllRanges) s.removeAllRanges(); } catch (err) {}
    const from = stepIdx(sd.sid), to = stepIdx(over.dataset.w6uSid); sd.over = over; sd.after = to > from;
    over.classList.add(sd.after ? "w6u-step-after" : "w6u-step-before");
  }, true);
  /** Pointer up: move the dragged step to the step it is over, if it moved. */
  const endStepDrag = () => {
    const d = sd; sd = null; clearStepOver(); if (!d || !d.moving || !d.over) return;
    const to = stepIdx(d.over.dataset.w6uSid); if (to < 0) return; moveStep(S.openId, d.sid, to);
  };
  document.addEventListener("pointerup", endStepDrag, true);
  document.addEventListener("pointercancel", () => { sd = null; clearStepOver(); }, true);

  /* live region for keyboard moves */
  const live = () => { if ($("#w6uLive") || !document.body) return; const d = document.createElement("div"); d.id = "w6uLive"; d.className = "w6u-sr"; d.setAttribute("aria-live", "polite"); document.body.appendChild(d); };
  live();

  addStyle(`
  .w6u-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  #drawer .steps > .step[data-w6u-sid]{position:relative}
  .w6u-grip{cursor:grab;color:var(--muted);flex:none;width:22px;padding:0;touch-action:none;opacity:.6}
  .w6u-grip:hover,.w6u-grip:focus-visible{opacity:1;color:var(--fg)}
  #drawer .step.w6u-step-drag{opacity:.5}
  #drawer .step.w6u-step-before{box-shadow:0 -2px 0 var(--accent)} #drawer .step.w6u-step-after{box-shadow:0 2px 0 var(--accent)}
  `);
})();
