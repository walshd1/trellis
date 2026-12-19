/* Fixture for app/test/html-tag.smoke.js (HT-50): js/views/filter-builder.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Point-and-click builder in the saved filter dialog (TickTick 28; prefix vx, strings vx.fb*): rows of field, operator and
 * value that write the dialog's query and read it back (VX.fbQuery / VX.fbParse; VX._h.mountBuilder mounts it on the open
 * dialog). Database properties (FULL-AFFINE row 77): the fields also list the projects' own properties (in Manage views, the
 * project's; in the saved filter dialog, every project's by name) with the conditions that fit each type (text contains / is /
 * is empty, number = ≠ > < ≥ ≤, date before / on / after, select is / is not, multi-select contains, checkbox checked), written
 * as prop."Name" conditions (js/projects/database.js withCf); VX._h.mountViewBuilders adds a Build filter button to each view
 * filter of Manage views. Registers nothing: js/projects/project-views.js's MODAL_AFTER entries mount it when a dialog opens.
 * Loads lazily (lazy, loaded by js/projects/project-views.js Lazy.group("filterbuilder")), not at start-up: when the browser
 * is idle, or when the saved filter dialog first opens (no Features switch: it is part of that dialog).
 * Tests: views-extra.smoke.js VX-14, features.smoke.js, g-notes.smoke.js GN-10.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, VT, people } = W._h;
  /* ======================================================================
     Point-and-click filter builder in the saved filter dialog (TickTick 28)
     ====================================================================== */
  const FB_FIELDS = () => [["done", VT("fbDone", "Completed")], ["priority", VT("fbPrio", "Priority")], ["dueDate", VT("fbDue", "Due date")], ["plannedDate", VT("fbPlanned", "Planned date")], ["startDate", VT("fbStart", "Start date")], ["labels", VT("fbLabels", "Tags")], ["project", VT("fbProject", "Project")], ["assignees", VT("fbAssignee", "Assignee")], ["title", VT("fbTitle", "Title contains")]];
  const FB_OPS = { done: [["=", VT("fbIs", "is")]], priority: [[">=", VT("fbAtLeast", "at least")], ["=", VT("fbIs", "is")], ["<=", VT("fbAtMost", "at most")], ["!=", VT("fbIsNot", "is not")]],
    dueDate: [["<", VT("fbBefore", "before")], ["<=", VT("fbOnBefore", "on or before")], [">=", VT("fbOnAfter", "on or after")], [">", VT("fbAfter", "after")]], labels: [["in", VT("fbAnyOf", "has any of")], ["not in", VT("fbNoneOf", "has none of")]],
    project: [["in", VT("fbIn", "is in")], ["not in", VT("fbNotIn", "is not in")]], assignees: [["in", VT("fbIs", "is")], ["not in", VT("fbIsNot", "is not")]], title: [["like", VT("fbContains", "contains")]] };
  FB_OPS.plannedDate = FB_OPS.dueDate; FB_OPS.startDate = FB_OPS.dueDate;
  /* ---------- database properties (FULL-AFFINE row 77): field "cf:<name>", conditions by the property's type ---------- */
  const EMPTY = () => [["empty", LX("om.op.empty", "is empty")], ["notempty", LX("om.op.notempty", "is not empty")]];
  /** The condition kind of a property type: number, date, select, multi, check or text. */
  const pkind = p => { const d = PROP_TYPES[p.type] || {}; /* (js/projects/database.js, a start-up script) */ return p.type === "checkbox" ? "check" : p.type === "select" || p.type === "multi" ? p.type : d.calc === "number" ? "number" : d.calc === "date" ? "date" : "text"; };
  /** The conditions offered for property p, [[op, label]]. */
  function propOps(p) {
    const k = pkind(p);
    if (k === "check") return [["true", LX("om.op.checked", "is checked")], ["false", LX("om.op.unchecked", "is not checked")]];
    if (k === "number") return [["=", "="], ["!=", "≠"], [">", ">"], [">=", "≥"], ["<", "<"], ["<=", "≤"]].concat(EMPTY());
    if (k === "date") return [["<", VT("fbBefore", "before")], ["<=", VT("fbOnBefore", "on or before")], ["=", LX("om.op.on", "is on")], [">=", VT("fbOnAfter", "on or after")], [">", VT("fbAfter", "after")]].concat(EMPTY());
    if (k === "select") return [["=", VT("fbIs", "is")], ["!=", VT("fbIsNot", "is not")]].concat(EMPTY());
    if (k === "multi") return [["=", VT("fbContains", "contains")], ["!=", LX("om.op.nothas", "does not contain")]].concat(EMPTY());
    return [["like", VT("fbContains", "contains")], ["=", VT("fbIs", "is")], ["!=", VT("fbIsNot", "is not")]].concat(EMPTY());
  }
  /** The properties the builder offers: those of project o, or (no o) every project's, one per name (the first one's type). → [{name, type, options}] */
  function propsOf(o) {
    const out = [], seen = new Set();
    (o ? [o] : Object.values(S.projects).filter(p => p && !p.deletedAt)).forEach(p => (Array.isArray(p.fields) ? p.fields : []).forEach(f => { const k = String(f.name || "").toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); out.push({ name: String(f.name), type: f.type, options: (f.options || []).map(x => x.name).filter(Boolean) }); }));
    return out;
  }
  const propOf = (st, f) => /^cf:/.test(f) ? (st.props || []).find(p => p.name.toLowerCase() === f.slice(3).toLowerCase()) || null : null;
  const opsOf = (st, f) => FB_OPS[f] || (propOf(st, f) ? propOps(propOf(st, f)) : null);
  /** The relative date values the filter builder offers (today, tomorrow, in 7 / 30 days, 7 days ago) in filter syntax. */
  const DATE_VALS = () => [["now/d", VT("fbToday", "today")], ["now+1d/d", VT("tomorrowL", "tomorrow")], ["now+7d/d", VT("fbIn7", "in 7 days")], ["now+30d/d", VT("fbIn30", "in 30 days")], ["now-7d/d", VT("fb7ago", "7 days ago")]];
  const fbQuote = v => (/^[\w./+-]+$/.test(v) ? v : `"${String(v).replace(/"/g, "")}"`);
  /** The value control of filter builder row r (a select of the field's values, a date choice or a text box; none for a
   *  property's is empty / checkbox condition), index i, with builder state st (its properties). */
  function fbValueHTML(r, i, st) {
    const sel = (opts) => `<select class="ctl sm" data-vx-fb="v" data-i="${i}" aria-label="${esc(VT("fbValue", "Value"))}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(r.v) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const p = propOf(st || {}, r.f);
    if (p) {
      const k = pkind(p); if (k === "check" || r.op === "empty" || r.op === "notempty") return "";
      if (k === "select" || k === "multi") return sel(p.options.map(x => [x, x]));
      if (k === "date") { const dv = DATE_VALS(); return sel(r.v && !dv.some(([v]) => v === r.v) ? dv.concat([[r.v, r.v]]) : dv); }
      return `<input class="ctl sm" ${k === "number" ? 'type="number" step="any"' : ""} data-vx-fb="v" data-i="${i}" value="${esc(r.v || "")}" aria-label="${esc(VT("fbValue", "Value"))}">`;
    }
    if (r.f === "done") return sel([["false", VT("fbNo", "no")], ["true", VT("fbYes", "yes")]]);
    if (r.f === "priority") return sel([1, 2, 3, 4, 5].map(v => [String(v), (typeof prioLabel === "function" && prioLabel(v)) || String(v)]));
    if (/Date$/.test(r.f)) return sel(DATE_VALS());
    if (r.f === "labels") return sel(allTags().map(x => [x, "#" + x]));
    if (r.f === "project") return sel(activeProjects().map(p => [p.name, p.name]));
    if (r.f === "assignees") return sel(people().map(p => [p, p]));
    return `<input class="ctl sm" data-vx-fb="v" data-i="${i}" value="${esc(r.v || "")}" aria-label="${esc(VT("fbValue", "Value"))}">`;
  }
  /** One property row as a condition: prop."Name" op value (is empty: = empty; a checkbox: = true / false). */
  function propTerm(st, r) {
    const p = propOf(st, r.f); const n = `prop."${p.name.replace(/"/g, "")}"`;
    if (pkind(p) === "check") return `${n} = ${r.op === "false" ? "false" : "true"}`;
    if (r.op === "empty" || r.op === "notempty") return `${n} ${r.op === "empty" ? "=" : "!="} empty`;
    if (r.v === "" || r.v == null) return "";
    const v = String(r.v).replace(/"/g, "");
    return `${n} ${r.op === "like" ? "like" : r.op} ${pkind(p) === "number" && /^-?\d+(\.\d+)?$/.test(v) ? v : `"${v}"`}`;
  }
  /** The filter query the builder's rows make (title rows as a like match, list fields quoted, property rows as prop."Name"
   *  conditions), joined by && or ||. */
  function fbQuery(st) {
    return st.rows.map(r => (propOf(st, r.f) ? propTerm(st, r) : r.v !== "" && r.v != null ? (r.f === "title" ? `title like ${fbQuote("%" + r.v + "%")}` : `${r.f} ${r.op} ${["labels", "project", "assignees"].includes(r.f) ? fbQuote(r.v) : r.v}`) : "")).filter(Boolean).join(st.join === "||" ? " || " : " && ");
  }
  const PROP_RE = /^\s*(?:prop|cf)\.(?:"([^"]+)"|([\p{L}\p{N}_-]+))\s*(!=|>=|<=|=|>|<|like|is\s+not|is)\s*(?!\s)((?:.*\S)?)\s*$/iu;
  /** The builder rows of a query, or null when the builder can't show it (parentheses, && and || mixed, a property it doesn't
   *  offer). props: the properties offered ([{name, type, options}]). → {join, rows, props} */
  function fbParse(q, props) {
    const st = { join: /\|\|/.test(q) ? "||" : "&&", rows: [], props: props || [] }; if (!String(q || "").trim()) return st;
    if (/\(|&&.*\|\||\|\|.*&&/.test(q)) return null;
    for (const part of q.split(/&&|\|\|/)) {
      const pm = PROP_RE.exec(part);
      if (pm) {
        const p = propOf(st, "cf:" + (pm[1] || pm[2]).replace(/_/g, " ")) || propOf(st, "cf:" + (pm[1] || pm[2])); if (!p) return null;
        let op = pm[3].toLowerCase().replace(/\s+/g, " "); if (op === "is") op = "="; if (op === "is not") op = "!="; let v = pm[4].replace(/^"(.*)"$/, "$1");
        if (/^(empty|null|none)$/i.test(v)) { op = op === "!=" ? "notempty" : "empty"; v = ""; } else if (pkind(p) === "check") { op = (/^(true|yes|1|checked)$/i.test(v)) === (op !== "!=") ? "true" : "false"; v = ""; }
        if (op === "like") v = v.replace(/^%|%$/g, "");
        if (!propOps(p).some(([o]) => o === op)) return null;
        st.rows.push({ f: "cf:" + p.name, op, v }); continue;
      }
      const m = /^\s*(\w+)\s*(not in|in|like|>=|<=|!=|=|>|<)(?:\s*(?!\s)|\s*(?=(?=.)\s(?:(?!.)\s)*$))(.*\S|.)\s*$/i.exec(part); if (!m || !FB_OPS[m[1]]) return null; let v = m[3].replace(/^"|"$/g, ""); if (m[1] === "title") v = v.replace(/^%|%$/g, ""); st.rows.push({ f: m[1], op: m[2].toLowerCase(), v });
    }
    return st;
  }
  /** A new builder row for field f (with state st's properties): its first operator and its first value. */
  const defRow = (f, st) => { const ops = opsOf(st || {}, f) || FB_OPS.done; const r = { f, op: ops[0][0], v: "" }; const tmp = document.createElement("div"); tmp.innerHTML = fbValueHTML(r, 0, st); const s = tmp.querySelector("select"); r.v = s ? s.value : ""; return r; };
  /** The filter builder: one row per condition (field, operator, value, remove), Add condition, and all / any. */
  function builderHTML(st) {
    const props = st.props || [];
    const fields = r => FB_FIELDS().map(([v, l]) => `<option value="${v}" ${r.f === v ? "selected" : ""}>${esc(l)}</option>`).join("") + (props.length ? `<optgroup label="${esc(LX("afd.props", "Properties"))}">${props.map(p => `<option value="${esc("cf:" + p.name)}" ${r.f === "cf:" + p.name ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>` : "");
    return `<div class="vx-fb" role="group" aria-label="${esc(VT("fbTitleA", "Filter builder"))}"><div class="lbl">${esc(VT("fbHead", "Build the filter (no typing needed)"))}</div>
      ${st.rows.map((r, i) => `<div class="vx-fb-row">${i ? `<span class="muted vx-fb-j">${esc(st.join === "||" ? VT("fbOr", "or") : VT("fbAnd", "and"))}</span>` : ""}<select class="ctl sm" data-vx-fb="f" data-i="${i}" aria-label="${esc(VT("fbField", "Field"))}">${fields(r)}</select><select class="ctl sm" data-vx-fb="op" data-i="${i}" aria-label="${esc(VT("fbOp", "Condition"))}">${(opsOf(st, r.f) || []).map(([v, l]) => `<option value="${esc(v)}" ${r.op === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${fbValueHTML(r, i, st)}<button type="button" class="icon-btn sm" data-vx-fbx="${i}" aria-label="${esc(VT("fbRemove", "Remove condition"))}">${ic("x")}</button></div>`).join("")}
      <div class="hstack"><button type="button" class="btn sm" data-vx-fbadd="1">${ic("plus")}${esc(VT("fbAdd", "Add condition"))}</button><label class="lbl vx-fb-match">${esc(VT("fbMatch", "Match"))}<select class="ctl sm" data-vx-fb="join"><option value="&&" ${st.join !== "||" ? "selected" : ""}>${esc(VT("fbAll", "all conditions"))}</option><option value="||" ${st.join === "||" ? "selected" : ""}>${esc(VT("fbAny", "any condition"))}</option></select></label></div>${st.unparsed ? `<p class="muted vx-note">${esc(VT("fbUnparsed", "This query is too complex for the builder. Changing a condition here replaces it."))}</p>` : ""}</div>`;
  }
  /** Run a builder in box for query field inp (state st): draws the rows and writes the query on every edit, telling the
   *  field with an event (ev: "input" for the saved filter dialog's live status, "change" for a view filter, which saves; a typed value is written when the box commits it). */
  function attach(box, inp, st, ev) {
    const draw = () => { box.innerHTML = builderHTML(st); };
    const put = () => { st.unparsed = false; inp.value = fbQuery(st); inp.dispatchEvent(new Event(ev, { bubbles: true })); };
    const write = () => { put(); draw(); };
    box.addEventListener("change", e => { const el = e.target; const k = el.dataset.vxFb; if (!k) return; e.stopPropagation(); if (k === "join") st.join = el.value; else { const r = st.rows[+el.dataset.i]; if (k === "f") Object.assign(r, defRow(el.value, st)); else { r[k] = el.value; if (k === "op" && propOf(st, r.f) && !r.v && !/empty|true|false/.test(el.value)) Object.assign(r, { v: defRow(r.f, st).v }); } } write(); });
    box.addEventListener("input", e => { const el = e.target; if (el.dataset.vxFb === "v" && el.tagName === "INPUT") { e.stopPropagation(); st.rows[+el.dataset.i].v = el.value; if (ev === "input") put(); } });
    box.addEventListener("click", e => { const x = e.target.closest("[data-vx-fbx]"), a = e.target.closest("[data-vx-fbadd]"); if (!x && !a) return; e.preventDefault(); e.stopPropagation(); if (x) st.rows.splice(+x.dataset.vxFbx, 1); else st.rows.push(defRow(st.props && st.props.length && ev !== "input" ? "cf:" + st.props[0].name : "priority", st)); write(); });
    draw();
  }
  /** Add the filter builder to the saved filter dialog, from its query when the builder can show it; editing rows rewrites the query. */
  function mountBuilder() {
    const form = $1('#modalWrap form[data-form="pj-filter"]'); if (!form || form.querySelector(".vx-fb")) return;
    const props = propsOf(null); const q = form.query.value; const parsed = fbParse(q, props);
    const st = parsed && parsed.rows.length ? parsed : { join: "&&", rows: [defRow("done")], props, unparsed: !parsed };
    if (!q.trim() || q.trim() === "done = false") { st.rows = [{ f: "done", op: "=", v: "false" }]; st.unparsed = false; }
    form._vxFb = st;
    const lab = form.query.closest("label"); const box = document.createElement("div"); box.className = "vx-fb-box"; lab.parentNode.insertBefore(box, lab);
    attach(box, form.query, st, "input");
  }
  /** Manage views (FULL-AFFINE row 77): a Build filter button after each view filter; it opens a builder under the row that
   *  offers the project's own properties (a saved filter's views: every project's) and writes that view's filter. */
  function mountViewBuilders() {
    document.querySelectorAll('#modalWrap .pj-vrow input[data-act-change="pj-v-filter"]').forEach(inp => {
      const row = inp.closest(".pj-vrow"); if (!row || row.querySelector("[data-vx-fbv]")) return;
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm"; b.dataset.vxFbv = "1"; b.setAttribute("aria-expanded", "false");
      b.innerHTML = `${ic("filter")}<span>${esc(VT("fbBuild", "Build filter"))}</span>`; inp.after(b);
      b.addEventListener("click", e => {
        e.preventDefault(); e.stopPropagation();
        const open = row.nextElementSibling && row.nextElementSibling.classList.contains("vx-fb-box") ? row.nextElementSibling : null;
        if (open) { open.remove(); b.setAttribute("aria-expanded", "false"); return; }
        let c = null; try { c = ProjectUI.ctxOf(null); } catch (x) { c = null; }
        const props = propsOf(c && c.kind === "project" ? c.o : null); const parsed = fbParse(inp.value, props);
        const st = parsed && parsed.rows.length ? parsed : { join: "&&", rows: [props.length ? defRow("cf:" + props[0].name, { props }) : defRow("done")], props, unparsed: !parsed };
        const box = document.createElement("div"); box.className = "vx-fb-box vx-fb-view"; row.after(box); b.setAttribute("aria-expanded", "true");
        attach(box, inp, st, "change");
      });
    });
  }
  W.fbQuery = fbQuery; W.fbParse = fbParse;
  Object.assign(W._h, { mountBuilder, mountViewBuilders });

  addStyle(`
  .vx-fb{border:1px solid var(--line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--surface-2)}
  .vx-fb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.vx-fb-row select,.vx-fb-row input{max-width:100%}.vx-fb-j{font-size:12px;min-width:24px}
  .vx-fb-match{display:flex;align-items:center;gap:6px;font-size:12px}.vx-fb-view{margin:4px 0 8px}
  `);
})();
