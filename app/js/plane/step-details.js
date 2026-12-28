"use strict";
/* Trellis: an assignee and a due date on a checklist step (docs/benchmarks/GAPS-INDUSTRY.md row T10).
 *
 * What it is: each step of a task's checklist gets a small button in the task panel that opens a dialog for the step's
 * assignee and due date. A step with either shows them on the button ("Ana · 12 Dec"), marked when it is overdue and not
 * done. Promoting the step to a task, or turning the task into a project, carries both over (js/views/smart-list-pages.js,
 * js/tasks/drawer-ui.js read the two fields). New step fields: `who` (a name) and `due` ("YYYY-MM-DD"); a step without
 * them is stored as before.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * DRAWER_AFTER entry (the buttons) and the actions stp-open, stp-clear and form:stp-save.
 * API: Plane.setStepDetails(taskId, stepId, {who?, due?}) → true when the step changed (an empty value removes the field;
 * a due that is not a date is refused); Plane.stepInfo(step, today?) → {who, due, overdue} or null when it has neither.
 * Tests: test/industry-gaps.smoke.js (IG-16), test/industry-gaps.test.js (IGU-11).
 */
(function () {
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const icH = rawOf(ic);
  const T = LXP("plx.stp.");
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  /** A step's assignee and due date, and whether it is overdue (due before today and not done); null when it has neither. */
  function stepInfo(s, day = today()) { const who = String((s && s.who) || ""), due = String((s && s.due) || ""); return who || due ? { who, due, overdue: !!due && !s.done && due < day } : null; }
  /** Set or remove a step's assignee and due date; see the file header. */
  function setStepDetails(taskId, stepId, o) {
    const t = S.tasks[taskId], s = t && !t.deletedAt && (t.steps || []).find(x => x.id === stepId); if (!s || !o) return false;
    const who = "who" in o ? String(o.who || "").trim().slice(0, 80) : s.who || "", due = "due" in o ? String(o.due || "") : s.due || "";
    if ((due && !YMD.test(due)) || (who === (s.who || "") && due === (s.due || ""))) return false;
    if (who) s.who = who; else delete s.who;
    if (due) s.due = due; else delete s.due;
    saveTask(t); return true;
  }
  Object.assign(Plane, { stepInfo, setStepDetails });
  /** The step's button in the task panel: an icon alone, or the assignee and date when it has them. */
  const buttonHTML = s => { const i = stepInfo(s), label = T("btn", "Assignee and due date");
    return html`<button type="button" class="${i ? "chip btnchip step-info" + (i.overdue ? " step-over" : "") : "icon-btn sm step-info"}" data-act="stp-open" data-v="${s.id}" aria-label="${label}" title="${label}">${i ? [i.who, i.due && fmtDate(i.due)].filter(Boolean).join(" · ") : icH("cal")}</button>`; };
  DRAWER_AFTER.push((t, dr) => {
    if (!t || !dr) return;
    dr.querySelectorAll('.steps .step [data-act="del-step"]').forEach(del => { const s = (t.steps || []).find(x => x.id === del.dataset.v); if (s && !del.parentElement.querySelector(".step-info")) del.insertAdjacentHTML("beforebegin", String(buttonHTML(s))); });
  });
  /** The dialog for one step of the open task. */
  function openStep(sid) {
    const t = S.tasks[S.openId], s = t && (t.steps || []).find(x => x.id === sid); if (!s) return;
    const names = [...new Set((S.settings.people || []).map(p => p.name).concat(all().map(x => x.assignee), S.settings.myName).map(n => String(n || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    openModal(String(html`<form data-form="stp-save" class="stack"><h2>${T("title", "Step details")}</h2><p class="sub">${s.text || ""}</p><input type="hidden" name="tid" value="${t.id}"><input type="hidden" name="sid" value="${s.id}">
      <label class="lbl">${T("who", "Assignee")}<input class="ctl" name="who" value="${s.who || ""}" list="stp-people" maxlength="80" autocomplete="off"></label><datalist id="stp-people">${names.map(n => html`<option value="${n}"></option>`)}</datalist>
      <label class="lbl">${T("due", "Due date")}<input class="ctl" type="date" name="due" value="${s.due || ""}"></label>
      <div class="hstack" style="justify-content:flex-end;gap:8px">${stepInfo(s) ? html`<button type="button" class="btn" data-act="stp-clear" data-id="${t.id}" data-v="${s.id}">${T("clear", "Remove both")}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${L("common.cancel")}</button><button class="btn primary">${L("drawer.save")}</button></div></form>`));
  }
  const done = () => { closeModal(); renderDrawer(); };
  Object.assign(ACT, {
    "stp-open": (el, e, c) => openStep(c.v),
    "stp-clear": (el, e, c) => { setStepDetails(c.id, c.v, { who: "", due: "" }); done(); },
    "form:stp-save": f => { setStepDetails(f.tid.value, f.sid.value, { who: f.who.value, due: f.due.value }); done(); },
  });
  addStyle(`.step .step-info.chip{flex:none;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.step .step-over{color:var(--p1);border-color:var(--p1)}`);
})();
