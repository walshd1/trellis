"use strict";
/* Trellis: approvals (docs/benchmarks/GAPS-INDUSTRY.md row T15).
 *
 * What it is: a task can be sent for approval and then approved, sent back for changes or rejected, with an optional
 * note. Every step is kept on the task with who made it and when. New task field `approval`:
 * {state: "pending"|"approved"|"changes"|"rejected", by, at, note, log: [{state, by, at, note}]} (the log's last 50).
 * A decision needs a pending request; asking again after a decision starts a new round and keeps the log.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * TASK_MENU entry ("Ask for approval"), a DRAWER_SECTIONS entry (Approval, once the task has been sent for approval)
 * and the actions apv-ask, apv-set and apv-clear.
 * API: Plane.approval(task) → the field or null; Plane.setApproval(id, state, note?) → true when recorded
 * (state "" withdraws the request and keeps the log).
 * Tests: test/industry-gaps.smoke.js (IG-13).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.apv.");
  const STATES = ["pending", "approved", "changes", "rejected"];
  const LABEL = { pending: () => T("pending", "Waiting for approval"), approved: () => T("approved", "Approved"), changes: () => T("changes", "Changes requested"), rejected: () => T("rejected", "Rejected"), "": () => T("withdrawn", "Request withdrawn") };
  const me = () => String(S.settings.myName || "").trim().slice(0, 80);
  const approval = t => (t && t.approval && STATES.includes(t.approval.state) ? t.approval : null);
  /** Record a step on task id: "pending" asks (from none or after a decision), a decision needs a pending request, "" withdraws
   *  a pending request. Returns true when it was recorded. */
  function setApproval(id, state, note) {
    const t = S.tasks[id]; if (!t || t.deletedAt || (state && !STATES.includes(state))) return false;
    const cur = approval(t), was = cur ? cur.state : "";
    if (state === was || (state === "pending" ? was === "pending" : was !== "pending")) return false;
    const step = { state, by: me(), at: Date.now(), note: String(note || "").trim().slice(0, 500) };
    const log = ((t.approval && t.approval.log) || []).concat([step]).slice(-50);
    updateTask(id, { approval: state ? Object.assign({}, step, { log }) : { state: "", by: step.by, at: step.at, note: "", log } });
    return true;
  }
  Object.assign(Plane, { approval, setApproval });
  const redraw = () => { if (S.openId) renderDrawer(); scheduleRender(); };
  const who = s => (s.by ? T("byAt", "{by}, {when}", { by: s.by, when: new Date(s.at).toLocaleString() }) : new Date(s.at).toLocaleString());
  DRAWER_SECTIONS.push(t => {
    if (t.deletedAt || !t.approval) return ""; // nothing until the task has been sent for approval once (task menu)
    const a = approval(t), log = t.approval.log || [];
    return String(html`<div class="pl-dr apv-dr" data-apv="${a ? a.state : ""}"><div class="section-t">${T("title", "Approval")}</div>
      ${a ? html`<div class="hstack pl-wrap apv-now"><span class="chip apv-chip apv-${a.state}">${LABEL[a.state]()}</span><span class="pl-small muted">${who(a)}</span></div>${a.note ? html`<p class="pl-small apv-note">${a.note}</p>` : ""}` : ""}
      ${a && a.state === "pending" ? html`<input class="ctl sm apv-in" id="apv-note" maxlength="500" placeholder="${T("note", "Note (optional)")}" aria-label="${T("note", "Note (optional)")}">
        <div class="hstack pl-wrap apv-btns"><button type="button" class="btn sm primary" data-act="apv-set" data-id="${t.id}" data-v="approved">${T("approve", "Approve")}</button><button type="button" class="btn sm" data-act="apv-set" data-id="${t.id}" data-v="changes">${T("sendBack", "Send back")}</button><button type="button" class="btn sm" data-act="apv-set" data-id="${t.id}" data-v="rejected">${T("reject", "Reject")}</button><button type="button" class="btn sm ghost" data-act="apv-clear" data-id="${t.id}">${T("withdraw", "Withdraw")}</button></div>`
        : html`<button type="button" class="btn sm" data-act="apv-ask" data-id="${t.id}">${a ? T("askAgain", "Ask again") : T("ask", "Ask for approval")}</button>`}
      ${log.length > 1 ? html`<details class="apv-log"><summary class="pl-small">${T("history", "History")}</summary>${log.slice().reverse().map(s => html`<div class="pl-small apv-step"><b>${LABEL[s.state]()}</b> <span class="muted">${who(s)}</span>${s.note ? html` · ${s.note}` : ""}</div>`)}</details>` : ""}</div>`);
  });
  Object.assign(ACT, {
    "apv-ask": el => { setApproval(el.dataset.id, "pending"); redraw(); },
    "apv-set": el => { const n = document.getElementById("apv-note"); setApproval(el.dataset.id, el.dataset.v, n ? n.value : ""); redraw(); },
    "apv-clear": el => { setApproval(el.dataset.id, ""); redraw(); },
  });
  TASK_MENU.push({ at: 30,
    html: (one, mb) => (one && !one.deletedAt && !(approval(one) && approval(one).state === "pending") ? mb("apv-ask", esc(approval(one) ? T("askAgain", "Ask again") : T("ask", "Ask for approval")), "done") : ""),
    run: (cm, v, ids) => { if (cm !== "apv-ask") return false; ids.forEach(id => setApproval(id, "pending")); redraw(); return true; },
  });
  TASK_MENU.sort((a, b) => (a.at || 0) - (b.at || 0)); // lazy items keep one order whichever Lazy group loads first (CONTRACT.md TASK_MENU)
  addStyle(`
  .apv-now,.apv-btns{margin:6px 0;align-items:center}.apv-in{width:100%;margin:4px 0}.apv-note{margin:2px 0 6px}.apv-step{margin:3px 0}
  .apv-chip.apv-approved{background:color-mix(in srgb,var(--ok,#16a34a) 18%,transparent)}.apv-chip.apv-rejected{background:color-mix(in srgb,var(--p1) 18%,transparent)}.apv-chip.apv-changes{background:color-mix(in srgb,var(--p2) 18%,transparent)}`);
})();
