/* Point-and-click builder in the saved filter dialog (TickTick 28; prefix vx, strings vx.fb*): rows of field, operator and
 * value that write the dialog's query and read it back (VX.fbQuery / VX.fbParse; VX._h.mountBuilder mounts it on the open
 * dialog). Registers nothing: js/projects/project-views.js's MODAL_AFTER entry mounts it when the dialog opens.
 * Loads lazily (lazy, loaded by js/projects/project-views.js Lazy.group("filterbuilder")), not at start-up: when the browser
 * is idle, or when the saved filter dialog first opens (no Features switch: it is part of that dialog).
 * Tests: views-extra.smoke.js VX-14, features.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, VT, people } = W._h;
  /* ======================================================================
     12. Point-and-click filter builder in the saved filter dialog (TickTick 28)
     ====================================================================== */
  const FB_FIELDS = () => [["done", VT("fbDone", "Completed")], ["priority", VT("fbPrio", "Priority")], ["dueDate", VT("fbDue", "Due date")], ["plannedDate", VT("fbPlanned", "Planned date")], ["startDate", VT("fbStart", "Start date")], ["labels", VT("fbLabels", "Tags")], ["project", VT("fbProject", "Project")], ["assignees", VT("fbAssignee", "Assignee")], ["title", VT("fbTitle", "Title contains")]];
  const FB_OPS = { done: [["=", VT("fbIs", "is")]], priority: [[">=", VT("fbAtLeast", "at least")], ["=", VT("fbIs", "is")], ["<=", VT("fbAtMost", "at most")], ["!=", VT("fbIsNot", "is not")]],
    dueDate: [["<", VT("fbBefore", "before")], ["<=", VT("fbOnBefore", "on or before")], [">=", VT("fbOnAfter", "on or after")], [">", VT("fbAfter", "after")]], labels: [["in", VT("fbAnyOf", "has any of")], ["not in", VT("fbNoneOf", "has none of")]],
    project: [["in", VT("fbIn", "is in")], ["not in", VT("fbNotIn", "is not in")]], assignees: [["in", VT("fbIs", "is")], ["not in", VT("fbIsNot", "is not")]], title: [["like", VT("fbContains", "contains")]] };
  FB_OPS.plannedDate = FB_OPS.dueDate; FB_OPS.startDate = FB_OPS.dueDate;
  /** The relative date values the filter builder offers (today, tomorrow, in 7 / 30 days, 7 days ago) in filter syntax. */
  const DATE_VALS = () => [["now/d", VT("fbToday", "today")], ["now+1d/d", VT("tomorrowL", "tomorrow")], ["now+7d/d", VT("fbIn7", "in 7 days")], ["now+30d/d", VT("fbIn30", "in 30 days")], ["now-7d/d", VT("fb7ago", "7 days ago")]];
  const fbQuote = v => (/^[\w./+-]+$/.test(v) ? v : `"${String(v).replace(/"/g, "")}"`);
  /** The value control of filter builder row r (a select of the field's values, a date choice or a text box), index i. */
  function fbValueHTML(r, i) {
    const sel = (opts) => `<select class="ctl sm" data-vx-fb="v" data-i="${i}" aria-label="${esc(VT("fbValue", "Value"))}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(r.v) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    if (r.f === "done") return sel([["false", VT("fbNo", "no")], ["true", VT("fbYes", "yes")]]);
    if (r.f === "priority") return sel([1, 2, 3, 4, 5].map(v => [String(v), (typeof prioLabel === "function" && prioLabel(v)) || String(v)]));
    if (/Date$/.test(r.f)) return sel(DATE_VALS());
    if (r.f === "labels") return sel(allTags().map(x => [x, "#" + x]));
    if (r.f === "project") return sel(activeProjects().map(p => [p.name, p.name]));
    if (r.f === "assignees") return sel(people().map(p => [p, p]));
    return `<input class="ctl sm" data-vx-fb="v" data-i="${i}" value="${esc(r.v || "")}" aria-label="${esc(VT("fbValue", "Value"))}">`;
  }
  /** The filter query the builder's rows make (title rows as a like match, list fields quoted), joined by && or ||. */
  function fbQuery(st) {
    return st.rows.filter(r => r.v !== "" && r.v != null).map(r => r.f === "title" ? `title like ${fbQuote("%" + r.v + "%")}` : `${r.f} ${r.op} ${["labels", "project", "assignees"].includes(r.f) ? fbQuote(r.v) : r.v}`).join(st.join === "||" ? " || " : " && ");
  }
  /** The builder rows of a query, or null when the builder can't show it (parentheses, or && and || mixed). → {join, rows} */
  function fbParse(q) {
    const st = { join: /\|\|/.test(q) ? "||" : "&&", rows: [] }; if (!String(q || "").trim()) return st;
    if (/\(|&&.*\|\||\|\|.*&&/.test(q)) return null;
    for (const part of q.split(/&&|\|\|/)) { const m = /^\s*(\w+)\s*(not in|in|like|>=|<=|!=|=|>|<)\s*(.+?)\s*$/i.exec(part); if (!m || !FB_OPS[m[1]]) return null; let v = m[3].replace(/^"|"$/g, ""); if (m[1] === "title") v = v.replace(/^%|%$/g, ""); st.rows.push({ f: m[1], op: m[2].toLowerCase(), v }); }
    return st;
  }
  /** A new builder row for field f: its first operator and its first value. */
  const defRow = f => { const ops = FB_OPS[f]; const r = { f, op: ops[0][0], v: "" }; const tmp = document.createElement("div"); tmp.innerHTML = fbValueHTML(r, 0); const s = tmp.querySelector("select"); r.v = s ? s.value : ""; return r; };
  /** The filter builder: one row per condition (field, operator, value, remove), Add condition, and all / any. */
  function builderHTML(st) {
    return `<div class="vx-fb" role="group" aria-label="${esc(VT("fbTitleA", "Filter builder"))}"><div class="lbl">${esc(VT("fbHead", "Build the filter (no typing needed)"))}</div>
      ${st.rows.map((r, i) => `<div class="vx-fb-row">${i ? `<span class="muted vx-fb-j">${esc(st.join === "||" ? VT("fbOr", "or") : VT("fbAnd", "and"))}</span>` : ""}<select class="ctl sm" data-vx-fb="f" data-i="${i}" aria-label="${esc(VT("fbField", "Field"))}">${FB_FIELDS().map(([v, l]) => `<option value="${v}" ${r.f === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-vx-fb="op" data-i="${i}" aria-label="${esc(VT("fbOp", "Condition"))}">${FB_OPS[r.f].map(([v, l]) => `<option value="${esc(v)}" ${r.op === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${fbValueHTML(r, i)}<button type="button" class="icon-btn sm" data-vx-fbx="${i}" aria-label="${esc(VT("fbRemove", "Remove condition"))}">${ic("x")}</button></div>`).join("")}
      <div class="hstack"><button type="button" class="btn sm" data-vx-fbadd="1">${ic("plus")}${esc(VT("fbAdd", "Add condition"))}</button><label class="lbl vx-fb-match">${esc(VT("fbMatch", "Match"))}<select class="ctl sm" data-vx-fb="join"><option value="&&" ${st.join !== "||" ? "selected" : ""}>${esc(VT("fbAll", "all conditions"))}</option><option value="||" ${st.join === "||" ? "selected" : ""}>${esc(VT("fbAny", "any condition"))}</option></select></label></div>${st.unparsed ? `<p class="muted vx-note">${esc(VT("fbUnparsed", "This query is too complex for the builder. Changing a condition here replaces it."))}</p>` : ""}</div>`;
  }
  /** Add the filter builder to the saved filter dialog, from its query when the builder can show it; editing rows rewrites the query. */
  function mountBuilder() {
    const form = $1('#modalWrap form[data-form="pj-filter"]'); if (!form || form.querySelector(".vx-fb")) return;
    const q = form.query.value; const parsed = fbParse(q);
    const st = parsed && parsed.rows.length ? parsed : { join: "&&", rows: [defRow("done")], unparsed: !parsed };
    if (!q.trim() || q.trim() === "done = false") { st.rows = [{ f: "done", op: "=", v: "false" }]; st.unparsed = false; }
    form._vxFb = st;
    const lab = form.query.closest("label"); const box = document.createElement("div"); box.className = "vx-fb-box"; lab.parentNode.insertBefore(box, lab);
    const draw = () => { box.innerHTML = builderHTML(st); };
    const write = () => { st.unparsed = false; form.query.value = fbQuery(st); form.query.dispatchEvent(new Event("input", { bubbles: true })); draw(); };
    box.addEventListener("change", e => { const el = e.target; const k = el.dataset.vxFb; if (!k) return; e.stopPropagation(); if (k === "join") st.join = el.value; else { const r = st.rows[+el.dataset.i]; if (k === "f") Object.assign(r, defRow(el.value)); else r[k] = el.value; } write(); });
    box.addEventListener("input", e => { const el = e.target; if (el.dataset.vxFb === "v" && el.tagName === "INPUT") { st.rows[+el.dataset.i].v = el.value; st.unparsed = false; form.query.value = fbQuery(st); form.query.dispatchEvent(new Event("input", { bubbles: true })); } });
    box.addEventListener("click", e => { const x = e.target.closest("[data-vx-fbx]"), a = e.target.closest("[data-vx-fbadd]"); if (!x && !a) return; e.preventDefault(); e.stopPropagation(); if (x) st.rows.splice(+x.dataset.vxFbx, 1); else st.rows.push(defRow("priority")); write(); });
    draw();
  }
  W.fbQuery = fbQuery; W.fbParse = fbParse;
  Object.assign(W._h, { mountBuilder });

  addStyle(`
  .vx-fb{border:1px solid var(--line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--surface-2)}
  .vx-fb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.vx-fb-row select,.vx-fb-row input{max-width:100%}.vx-fb-j{font-size:12px;min-width:24px}
  .vx-fb-match{display:flex;align-items:center;gap:6px;font-size:12px}
  `);
})();
