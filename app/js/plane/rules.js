"use strict";
/* Trellis: rule builder (docs/benchmarks/GAPS-INDUSTRY.md row T8).
 *
 * What it is: a project can keep rules of the form "when something happens, if the task matches, then do something".
 * A rule lives on the project (new field `rules` = [{id, name, on, detail, if, then, enabled, ran}]):
 *   on      "created" | "state" (the status or workflow state changes; detail = the state or status it must move to, ""
 *           for any) | "field" (detail = "priority" | "assignee" | "due" | "tags" changes) | "due" (the due date
 *           arrives) | "daily" (once a day, for every open task of the project that matches)
 *   if      up to two conditions {f: "status" | "priority" | "tag" | "assignee" | "title", op: "is" | "not" | "has", v};
 *           all must hold (no conditions: every task)
 *   then    up to two actions {do: "state" | "priority" | "assignee" | "due" | "tag" | "comment" | "create", v}
 * Where rules run: in the app only, on the device that made the change. A change that arrives by sync, an import, a
 * restore or the first load fires nothing, so two devices never run one rule for the same change. The "due" and
 * "daily" rules run when the app is open: "daily" keeps the day it last ran on the rule (`ran`) and "due" keeps the due
 * date it fired for on the task (new task field `ruled` = {[rule id]: date}); both sync, so another device that opens
 * later that day does not run them again (two devices open at the same moment, before they sync, can both run one).
 * Chains: a rule's own changes can fire other rules, at most three deep, and one rule never fires twice in a chain.
 * Each run adds an entry to the task's activity (field "rule").
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code; rules start
 * to fire once the group has loaded. Adds a Plane.psSections entry (the Rules section of project settings), a Store
 * "change" listener, a timer for the "due" and "daily" rules, and the actions plru-new, plru-edit, plru-del, plru-on and
 * form:plru.
 * API: Plane.ruleEvent(prev, task) → the events of one change; Plane.ruleMatches(rule, events, task, project) →
 * boolean; Plane.ruleApply(rule, task) (runs the actions); Plane.rulesTick(day) (the due and daily rules);
 * Plane.rulesChange(changeSet) and Plane.rulesDrain() (the listener's two halves, for tests).
 * Tests: test/industry-gaps.smoke.js (IG-27), test/industry-gaps.test.js (IGU-22).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.rule."), P = Plane;
  const MAX_DEPTH = 3, FIELDS = ["priority", "assignee", "due", "tags"];
  const ON = { created: () => T("on.created", "a task is created"), state: () => T("on.state", "a task changes state"), field: () => T("on.field", "a field changes"), due: () => T("on.due", "a task's due date arrives"), daily: () => T("on.daily", "once a day") };
  const CF = { status: () => L("plx.state"), priority: () => L("sort.priority"), tag: () => L("zk.tag"), assignee: () => L("plx.assignee"), title: () => L("sort.title") };
  const OPS = { is: () => L("vx.fbIs"), not: () => L("vx.fbIsNot"), has: () => L("vx.fbContains") };
  const DO = { state: () => T("do.state", "Move to state"), priority: () => L("interact.setPriority"), assignee: () => T("do.assignee", "Assign to"), due: () => T("do.due", "Set due date in days"), tag: () => L("w12u.tagAdd"), comment: () => L("ox.pcomAdd"), create: () => T("do.create", "Create a task") };
  const low = s => String(s ?? "").trim().toLowerCase();
  const statesOf = p => (p && p.states && p.states.length ? P.sortStates(p.states) : []);
  /** What one change did to a task: created, a state change (to: the new state id and status), and the watched fields that changed. */
  function ruleEvent(prev, t) {
    if (!prev) return { created: true, state: false, fields: [] };
    const J = v => JSON.stringify(v == null ? null : v);
    return { created: false, state: prev.status !== t.status || (prev.state || null) !== (t.state || null), fields: FIELDS.filter(f => J(prev[f]) !== J(t[f])) };
  }
  /** One condition against a task: a state by its id, name or status; a priority by number or name; a tag; text. */
  function holds(c, t, p) {
    const v = low(c.v); let have;
    if (c.f === "status") { const s = statesOf(p).find(x => x.id === t.state); have = [t.status, t.state, s && s.name, STATUS[t.status]].map(low).filter(Boolean); }
    else if (c.f === "priority") have = [String(t.priority || 0), low(PRIO_NAMES[t.priority || 0])];
    else if (c.f === "tag") have = (t.tags || []).map(low);
    else have = [low(c.f === "assignee" ? t.assignee : t.title)];
    const hit = c.op === "has" ? have.some(h => h.includes(v)) : have.includes(v);
    return c.op === "not" ? !hit : hit;
  }
  /** Whether a rule fires for these events on this task: its trigger, then every condition. */
  function ruleMatches(r, ev, t, p) {
    if (!r || r.enabled === false || !t || t.deletedAt) return false;
    const trig = r.on === "created" ? ev.created : r.on === "state" ? ev.state && (!r.detail || r.detail === t.state || r.detail === t.status) : r.on === "field" ? ev.fields.includes(r.detail) : r.on === "due" ? !!ev.due : r.on === "daily" ? !!ev.daily : false;
    return !!trig && (r.if || []).every(c => !c.f || holds(c, t, p));
  }
  /** Run a rule's actions on a task: field changes and a comment in one save, then a state move (never one the project's workflow rules refuse) and a new task. */
  function ruleApply(r, t) {
    const patch = {}, p = S.projects[t.projectId]; let state = "", made = "";
    (r.then || []).forEach(a => { const v = String(a.v == null ? "" : a.v).trim();
      if (a.do === "priority") patch.priority = Math.max(0, Math.min(PRIO_NAMES.length - 1, Math.round(+v) || 0));
      else if (a.do === "assignee") patch.assignee = v;
      else if (a.do === "due") { const d = parseYmd(today()); d.setDate(d.getDate() + Math.max(0, Math.min(3650, Math.round(+v) || 0))); patch.due = ymd(d); }
      else if (a.do === "tag" && v) patch.tags = [...new Set((patch.tags || t.tags || []).concat([v]))];
      else if (a.do === "comment" && v) patch.comments = (patch.comments || t.comments || []).concat([{ id: newId(), text: v.slice(0, 2000), at: Date.now(), by: r.name }]);
      else if (a.do === "state") state = v;
      else if (a.do === "create" && v) made = v; });
    patch.activity = (t.activity || []).concat([{ at: Date.now(), field: "rule", from: null, to: r.name, by: "rule" }]).slice(-200);
    updateTask(t.id, patch);
    if (state) { if (statesOf(p).some(s => s.id === state)) { if (!P.flowAllows || P.flowAllows(p, t.state, state)) P.setTaskState(t.id, state, true); } else if (state === "done") completeTask(t.id); else if (STATUS[state] && state !== t.status) updateTask(t.id, { status: state }); }
    if (made) createTask({ title: made.slice(0, 300), status: "next", projectId: t.projectId });
  }
  /* ---- the change listener: collect, then run in a microtask, with the chain's depth and rules carried along ---- */
  let cur = null, queue = [], waiting = false;
  /** First half: note the task changes of a change set that this device made. */
  function rulesChange(cs) {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox", "import", "remote", "sync")) return;
    cs.ops.forEach(op => { const t = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !t || !t.projectId || t.deletedAt) return;
      const p = S.projects[t.projectId]; if (!p || !(p.rules || []).length) return;
      queue.push({ id: t.id, ev: ruleEvent(op.prev ? SafeJSON.or(op.prev, null) : null, t), depth: cur ? cur.depth : 0, rules: cur ? cur.rules : [] }); });
    if (queue.length && !waiting) { waiting = true; Promise.resolve().then(rulesDrain); }
  }
  /** Second half: run the rules for what was noted. A rule's own changes are noted one level deeper and run after. */
  function rulesDrain() {
    waiting = false;
    for (let guard = 0; queue.length && guard < 500; guard++) {
      const q = queue.shift(), t = S.tasks[q.id], p = t && S.projects[t.projectId]; if (!p || q.depth >= MAX_DEPTH) continue;
      (p.rules || []).forEach(r => { const now = S.tasks[q.id]; if (!now || q.rules.includes(r.id) || !ruleMatches(r, q.ev, now, p)) return;
        cur = { depth: q.depth + 1, rules: q.rules.concat([r.id]) }; try { ruleApply(r, now); } catch (e) { console.error(e); } finally { cur = null; } });
    }
    queue = [];
  }
  /** The due and daily rules for a day: a daily rule once per day, a due rule once per task and due date. */
  function rulesTick(day) {
    Object.values(S.projects).forEach(p => { if (p.deletedAt || !(p.rules || []).some(r => r.enabled !== false && (r.on === "daily" || r.on === "due"))) return;
      const tasks = all().filter(t => t.projectId === p.id && !t.deletedAt && !isDoneStatus(t)); let touched = false;
      p.rules.forEach(r => { if (r.enabled === false) return;
        if (r.on === "daily" && r.ran !== day) { r.ran = day; touched = true; tasks.forEach(t => { if (ruleMatches(r, { daily: true, fields: [] }, t, p)) run(r, t); }); }
        if (r.on === "due") tasks.forEach(t => { const due = t.due ? String(t.due).slice(0, 10) : ""; if (!due || due > day || (t.ruled || {})[r.id] === due || !ruleMatches(r, { due: true, fields: [] }, t, p)) return;
          updateTask(t.id, { ruled: Object.assign({}, t.ruled, { [r.id]: due }) }); run(r, S.tasks[t.id]); }); });
      if (touched) saveProject(p); });
  }
  /** Run one rule from the timer as the first link of a chain. */
  const run = (r, t) => { cur = { depth: 1, rules: [r.id] }; try { ruleApply(r, t); } catch (e) { console.error(e); } finally { cur = null; } };
  Object.assign(P, { ruleEvent, ruleMatches, ruleApply, rulesTick, rulesChange, rulesDrain });
  Store.on("change", rulesChange);
  setTimeout(() => rulesTick(today()), 15000); // after start-up and a first sync, so a day another device already ran is known
  setInterval(() => rulesTick(today()), 30 * 60000);
  /* ---- project settings: the Rules section and the rule dialog ---- */
  /** A rule in one sentence. */
  function sentence(r, p) {
    const st = statesOf(p), name = id => (st.find(s => s.id === id) || {}).name || STATUS[id] || id;
    const when = ON[r.on] ? ON[r.on]() : r.on, more = r.on === "state" && r.detail ? " → " + name(r.detail) : r.on === "field" && r.detail ? ": " + r.detail : "";
    const conds = (r.if || []).filter(c => c.f && CF[c.f]).map(c => `${CF[c.f]()} ${(OPS[c.op] || OPS.is)()} “${c.v}”`), acts = (r.then || []).filter(a => DO[a.do]).map(a => `${DO[a.do]()}: ${a.do === "state" ? name(a.v) : a.do === "priority" ? PRIO_NAMES[+a.v] || a.v : a.v}`);
    return T("sentence", "When {when}{more}", { when, more }) + (conds.length ? " · " + T("ifs", "if {c}", { c: conds.join(", ") }) : "") + " · " + T("thens", "then {a}", { a: acts.join(", ") });
  }
  P.psSections.push(p => String(html`<section class="plru-ps"><h3>${L("dx.org.rules")}</h3><p class="muted pl-small">${T("sub", "When something happens to a task of this project, change it. Rules run in the app on the device that made the change; daily and due-date rules run while the app is open.")}</p>
    ${(p.rules || []).map(r => html`<div class="pl-st-row plru-row" data-plru="${r.id}"><label class="switch"><input type="checkbox" data-act-change="plru-on" data-pid="${p.id}" data-v="${r.id}" ${r.enabled === false ? "" : "checked"} aria-label="${T("onA", "Rule “{name}” on", { name: r.name })}"><span><b>${r.name}</b><span class="sub">${sentence(r, p)}</span></span></label><button class="btn sm" data-act="plru-edit" data-pid="${p.id}" data-v="${r.id}">${L("plx.edit")}</button><button class="btn sm" data-act="plru-del" data-pid="${p.id}" data-v="${r.id}">${L("ux.delete")}</button></div>`)}
    <button class="btn sm plru-new" data-act="plru-new" data-pid="${p.id}">${T("add", "New rule")}</button></section>`));
  /** The <option>s of a select from a map of value → label, with an optional empty first choice. */
  const opts = (map, cur, none) => html`${none ? html`<option value="">${none}</option>` : ""}${Object.keys(map).map(k => html`<option value="${k}" ${cur === k ? "selected" : ""}>${map[k]()}</option>`)}`;
  /** The new / edit rule dialog: a name, the trigger and its detail, two conditions and two actions (the second of each optional). */
  function editor(p, r) {
    const R = r || { name: "", on: "created", detail: "", if: [], then: [] }, st = statesOf(p), states = st.length ? st.map(s => [s.id, s.name]) : Object.keys(STATUS).map(k => [k, STATUS[k]]);
    const cond = i => { const c = (R.if || [])[i] || {}; return html`<div class="hstack plru-line"><select class="ctl sm" name="cf${i}" aria-label="${T("condA", "Condition {n}: field", { n: i + 1 })}">${opts(CF, c.f, T("noCond", "No condition"))}</select><select class="ctl sm" name="co${i}" aria-label="${T("opA", "Condition {n}: comparison", { n: i + 1 })}">${opts(OPS, c.op || "is")}</select><input class="ctl sm" name="cv${i}" value="${c.v || ""}" maxlength="120" aria-label="${T("valA", "Condition {n}: value", { n: i + 1 })}"></div>`; };
    const act = i => { const a = (R.then || [])[i] || {}; return html`<div class="hstack plru-line"><select class="ctl sm" name="ad${i}" aria-label="${T("actA", "Action {n}", { n: i + 1 })}">${opts(DO, a.do, i ? T("noAct", "No second action") : "")}</select><input class="ctl sm" name="av${i}" value="${a.v == null ? "" : a.v}" maxlength="300" list="plru-states" aria-label="${T("actV", "Action {n}: value", { n: i + 1 })}"></div>`; };
    openModal(String(html`<h2>${r ? T("editT", "Edit rule") : T("add", "New rule")}</h2><form class="stack" data-form="plru" data-pid="${p.id}" data-v="${r ? r.id : ""}">
      <label>${L("mg.name")}<input class="ctl" name="name" required maxlength="80" value="${R.name}"></label>
      <div class="pl-2col"><label>${L("plan.when")}<select class="ctl" name="on">${opts(ON, R.on)}</select></label>
        <label>${T("detail", "Which state or field (state and field rules)")}<select class="ctl" name="detail"><option value="">${L("filters.any")}</option><optgroup label="${L("plx.state")}">${states.map(([id, n]) => html`<option value="${id}" ${R.detail === id ? "selected" : ""}>${n}</option>`)}</optgroup><optgroup label="${T("fields", "Fields")}">${FIELDS.map(f => html`<option value="${f}" ${R.detail === f ? "selected" : ""}>${f}</option>`)}</optgroup></select></label></div>
      <fieldset class="plru-set"><legend>${T("if", "If (all must hold)")}</legend>${cond(0)}${cond(1)}</fieldset>
      <fieldset class="plru-set"><legend>${T("then", "Then")}</legend>${act(0)}${act(1)}<p class="muted pl-small">${T("help", "Move to state takes a state from the list; Set priority a number from 0 to {max}; Set due date the days from today.", { max: PRIO_NAMES.length - 1 })}</p></fieldset>
      <datalist id="plru-states">${states.map(([id, n]) => html`<option value="${id}">${n}</option>`)}</datalist>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${L("common.cancel")}</button><button class="btn primary">${L("drawer.save")}</button></div></form>`));
  }
  const save = P._psSave; // js/plane/workflow-rules.js, earlier in this Lazy group: save the project and redraw its settings
  /** The project and the rule that a control of the Rules section names. */
  const at = el => { const p = S.projects[el.dataset.pid], r = p && (p.rules || []).find(x => x.id === el.dataset.v); return { p, r }; };
  Object.assign(ACT, {
    "plru-new": el => { const { p } = at(el); if (p) editor(p, null); },
    "plru-edit": el => { const { p, r } = at(el); if (r) editor(p, r); },
    "plru-del": el => { const { p, r } = at(el); if (!r) return; const before = p.rules; p.rules = p.rules.filter(x => x !== r); save(p); toast(T("deleted", "Rule deleted"), () => { p.rules = before; save(p); }); },
    "plru-on": el => { const { p, r } = at(el); if (!r) return; p.rules = p.rules.map(x => (x === r ? Object.assign({}, r, { enabled: !!el.checked }) : x)); save(p); },
    "form:plru": f => { const p = S.projects[f.dataset.pid], name = f.name.value.trim().slice(0, 80); if (!p || !name) return;
      const on = ON[f.on.value] ? f.on.value : "created", d = f.detail.value, detail = on === "field" ? (FIELDS.includes(d) ? d : FIELDS[0]) : on === "state" && !FIELDS.includes(d) ? d : "";
      const conds = [0, 1].map(i => ({ f: f["cf" + i].value, op: OPS[f["co" + i].value] ? f["co" + i].value : "is", v: f["cv" + i].value.trim().slice(0, 120) })).filter(c => CF[c.f]);
      const acts = [0, 1].map(i => ({ do: f["ad" + i].value, v: f["av" + i].value.trim().slice(0, 300) })).filter(a => DO[a.do]);
      if (!acts.length) { toast(T("needAct", "A rule needs an action.")); return; }
      const old = (p.rules || []).find(x => x.id === f.dataset.v), next = Object.assign({}, old || { id: "ru" + newId(), enabled: true }, { name, on, detail, if: conds, then: acts });
      p.rules = old ? p.rules.map(x => (x === old ? next : x)) : (p.rules || []).concat([next]).slice(0, 50);
      closeModal(); save(p); },
  });
  addStyle(`.plru-row{flex-wrap:wrap;gap:6px}.plru-row .switch{flex:1;min-width:220px}.plru-new{margin-top:8px}.plru-set{border:1px solid var(--line);border-radius:8px;padding:8px 10px}.plru-line{gap:6px;margin:4px 0;flex-wrap:wrap}.plru-line input{flex:1;min-width:120px}`);
})();
