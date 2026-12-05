/* Look presets (LookPresets {cardHTML, decorateCard}, copied into the global W12U that js/projects/area-page.js and
 * js/integrations/issue-providers.js extend; prefix w12u, strings w12u.*): the Things look's compact in-place card in the drawer
 * (with the in-row editor; added through UX.drawerHooks) and the Vikunja look's label pills (CSS only). Loads at start-up (index.html).
 * ACT: w12u-c-notes, w12u-c-when, w12u-c-due, w12u-c-step, w12u-c-steptext, w12u-c-stepadd, w12u-c-tag, w12u-c-untag,
 * w12u-c-full. Node: requiring it gives an empty W12U. Tests: test/wave12-ui.smoke.js. */
"use strict";
const LookPresets = (() => {
  if (!globalThis.document) return {};
  const IT = LXP("w12u.");
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     1. THINGS LOOK: COMPACT IN-PLACE CARD
     ====================================================================== */
  const thingsCard = () => S.settings.lookFeel === "things" && ((S.settings.editorLayout || {}).mode === "inrow");
  /** The Things look's compact editor card for a task: notes, checklist with add field, When and Deadline dates, tags
   * with add field, and an "All fields" button; its controls go to the ACT w12u-c-* handlers. */
  function cardHTML(t) {
    const tags = (t.tags || []).map(g => `<span class="chip w12u-tag" style="--tc:${esc(tagColor(g))}">#${esc(g)}<button type="button" class="w12u-x" data-act="w12u-c-untag" data-v="${esc(g)}" aria-label="${esc(IT("untag", "Remove tag {tag}", { tag: g }))}">×</button></span>`).join("");
    const steps = (t.steps || []).map(s => `<div class="w12u-step"><input type="checkbox" data-act-change="w12u-c-step" data-v="${esc(s.id)}" ${s.done ? "checked" : ""} aria-label="${esc(IT("stepDone", "Done: {text}", { text: s.text }))}"><input class="ctl sm w12u-steptext ${s.done ? "is-done" : ""}" data-act-change="w12u-c-steptext" data-v="${esc(s.id)}" value="${esc(s.text)}" aria-label="${esc(IT("stepText", "Checklist item"))}"></div>`).join("");
    const d = v => (v ? String(v).slice(0, 10) : "");
    return `<div class="w12u-card" data-w12u-card="${esc(t.id)}">
      <textarea class="w12u-c-notes" data-act-change="w12u-c-notes" rows="${Math.min(8, Math.max(2, String(t.notes || "").split("\n").length))}" placeholder="${esc(IT("notesPh", "Notes"))}" aria-label="${esc(IT("notes", "Notes"))}">${esc(t.notes || "")}</textarea>
      <div class="w12u-steps">${steps}<input class="ctl sm w12u-stepadd" data-act-change="w12u-c-stepadd" placeholder="${esc(IT("stepAdd", "Add a checklist item"))}" aria-label="${esc(IT("stepAdd", "Add a checklist item"))}"></div>
      <div class="w12u-crow">
        <label class="w12u-f"><span>${esc(IT("when", "When"))}</span><input class="ctl sm" type="date" data-act-change="w12u-c-when" value="${esc(d(t.planned))}"></label>
        <label class="w12u-f"><span>${esc(IT("deadline", "Deadline"))}</span><input class="ctl sm" type="date" data-act-change="w12u-c-due" value="${esc(d(t.due))}"></label>
      </div>
      <div class="w12u-tags">${tags}<input class="ctl sm w12u-tagadd" data-act-change="w12u-c-tag" placeholder="${esc(IT("tagAdd", "Add tag"))}" aria-label="${esc(IT("tagAdd", "Add tag"))}" list="w12uTags"><datalist id="w12uTags">${allTags().slice(0, 200).map(x => `<option value="${esc(x)}">`).join("")}</datalist></div>
      <div class="w12u-cfoot"><button type="button" class="btn sm" data-act="w12u-c-full">${esc(IT("allFields", "All fields"))}</button></div>
    </div>`;
  }
  /** When the Things card applies (Things look, the task not deleted and not switched to all fields), put the compact
   * card into the open drawer and move the drawer's title row into it, then restore the focus a card edit asked for. */
  function decorateCard() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId];
    if (!dr || !t || dr.hidden) return;
    const on = thingsCard() && S.ui.w12uFull !== t.id && !t.deletedAt;
    dr.classList.toggle("w12u-compact", on);
    if (!on) return;
    const top = dr.querySelector(".d-top"); const title = dr.querySelector(".d-title");
    const tmp = document.createElement("div"); tmp.innerHTML = cardHTML(t); const card = tmp.firstElementChild;
    // the title row (check box + title field, handled by js/tasks/drawer.js) moves into the card
    if (title) card.insertBefore(title, card.firstChild);
    if (top) top.after(card); else dr.prepend(card);
    // the title field was sized while it sat in the hidden editor body: size it again now that it shows
    const ta = card.querySelector("#d-title"); if (ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
    const f = S.ui.w12uFocus; S.ui.w12uFocus = null;
    if (f) { const el = card.querySelector(f); if (el) el.focus(); }
  }
  UX.drawerHooks.push(decorateCard);
  const cur = () => S.tasks[S.openId];
  const keepTime = (v, old) => (v && old && String(old).length > 10 ? v + String(old).slice(10) : v || null);
  ACT["w12u-c-notes"] = el => { const t = cur(); if (t) updateTask(t.id, { notes: el.value }); };
  ACT["w12u-c-when"] = el => { const t = cur(); if (t) updateTask(t.id, { planned: keepTime(el.value, t.planned) }); };
  ACT["w12u-c-due"] = el => { const t = cur(); if (t) updateTask(t.id, { due: keepTime(el.value, t.due) }); };
  ACT["w12u-c-step"] = el => { const t = cur(); if (t) updateTask(t.id, { steps: (t.steps || []).map(s => (s.id === el.dataset.v ? Object.assign({}, s, { done: el.checked }) : s)) }); };
  ACT["w12u-c-steptext"] = el => { const t = cur(); if (!t) return; const v = el.value.trim(); updateTask(t.id, { steps: v ? (t.steps || []).map(s => (s.id === el.dataset.v ? Object.assign({}, s, { text: v }) : s)) : (t.steps || []).filter(s => s.id !== el.dataset.v) }); };
  ACT["w12u-c-stepadd"] = el => { const t = cur(); const v = el.value.trim(); if (!t || !v) return; el.value = ""; S.ui.w12uFocus = ".w12u-stepadd"; updateTask(t.id, { steps: (t.steps || []).concat([{ id: newId(), text: v, done: false }]) }); renderDrawer(); };
  ACT["w12u-c-tag"] = el => { const t = cur(); const v = el.value.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase(); if (!t || !v || (globalThis.TW2 && TW2.refuseTag && TW2.refuseTag(el.value.trim()))) return; el.value = ""; ensureTag(v); S.ui.w12uFocus = ".w12u-tagadd"; if (!(t.tags || []).includes(v)) updateTask(t.id, { tags: (t.tags || []).concat([v]) }); renderDrawer(); };
  // click handlers redraw on the next frame: a synchronous redraw would detach the clicked button, and the in-row editor's
  // outside-click check would then close the editor
  ACT["w12u-c-untag"] = (el, e) => { if (e) e.stopPropagation(); const t = cur(); if (t) updateTask(t.id, { tags: (t.tags || []).filter(x => x !== el.dataset.v) }); };
  ACT["w12u-c-full"] = () => { S.ui.w12uFull = S.openId; requestAnimationFrame(() => { if (S.openId) renderDrawer(); }); };

  addStyle(`
html body.lf-vikunja .m-label{background:var(--tc,#4B5563)!important;color:#fff!important;color:lch(from var(--tc,#4B5563) calc((63 - l) * 100) 0 0)!important}
html body.lf-vikunja .row-meta .prio,html body.lf-vikunja .kb-card .prio{display:none}
.drawer.w12u-compact > .d-body,.drawer.w12u-compact > .d-foot{display:none}
.drawer.w12u-compact .d-top .chip{display:none}
.w12u-card{display:flex;flex-direction:column;gap:8px;padding:6px 14px 12px}
.w12u-card .d-title{margin:0}
.w12u-c-notes{width:100%;border:0;background:transparent;color:var(--fg);font:inherit;font-size:14px;resize:vertical;padding:2px 0 2px 26px;min-height:2.6em}
.w12u-c-notes:focus{outline:none}
.w12u-steps{display:flex;flex-direction:column;gap:2px;padding-left:26px}
.w12u-step{display:flex;align-items:center;gap:6px}
.w12u-step input[type=checkbox]{width:14px;height:14px;flex:none}
.w12u-steptext{flex:1;min-width:0;border-color:transparent;background:transparent}
.w12u-steptext.is-done{text-decoration:line-through;color:var(--muted)}
.w12u-stepadd{border-style:dashed;max-width:320px}
.w12u-crow{display:flex;flex-wrap:wrap;gap:8px 14px;padding-left:26px}
.w12u-f{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
.w12u-tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-left:26px}
.w12u-tag{color:var(--muted);color:oklch(from var(--tc,var(--muted)) clamp(var(--ink-min),l,var(--ink-max)) c h)}
.w12u-x{border:0;background:none;color:inherit;cursor:pointer;padding:0 0 0 4px;font-size:13px}
.w12u-tagadd{width:120px}
.w12u-cfoot{display:flex;justify-content:flex-end}
.w9a-men-arch{margin-left:auto}
.tc-plan-more{margin:6px 0 0}
`);

  return { cardHTML, decorateCard };
})();
const W12U = Object.assign({}, LookPresets); // js/projects/area-page.js and js/integrations/issue-providers.js add theirs
if (typeof module === "object") module.exports = W12U;
