/* The logic of the industry-gap features, run in Node without a browser. Each file under js/plane/ that these features
   added is loaded with small stand-ins for the app's globals, and its exported functions are checked directly: time in
   state, cumulative flow, workload, similar tasks while adding, approvals, merging tasks, dependency dates, step details, comment replies, releases, workflow rules, baselines, the critical path, the Gantt tools, goal targets, the rule builder, billable time, view subscriptions and sprint planning, and, from js/projects/, the form-logic rule and the formula property. The
   browser side (panels, cards, menus) is covered by industry-gaps.smoke.js. Ids IGU-xx.
   Run: node test/industry-gaps.test.js */
"use strict";
const assert = require("node:assert");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const D = 864e5, NOW = Date.UTC(2026, 10, 18, 12), TODAY = "2026-11-18"; // a Wednesday
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const G = /** @type {any} */ (globalThis);

/* ---- stand-ins for the app's globals (only what these files touch) ---- */
const listeners = {}, notices = [], toasts = [];
Object.assign(G, {
  S: { tasks: {}, projects: {}, settings: { myName: "Robin" }, ui: {}, openId: null },
  Plane: Object.assign(require("../js/plane/plane.js"), { projectStates: pid => { const p = G.S.projects[pid]; return p && p.states && p.states.length ? p.states : null; } }),
  Engine: require("../js/core/engine.js"), HtmlTag: require("../js/core/html-tag.js"),
  LX: (k, en, v) => String(en).replace(/\{(\w+)\}/g, (m, x) => (v && x in v ? v[x] : m)), L: k => k,
  STATUS: { inbox: "Inbox", next: "Next action", waiting: "Waiting for", someday: "Someday / Maybe", done: "Done" },
  DRAWER_SECTIONS: [], ACT: {}, TASK_MENU: [], SWEEP_HOOKS: [], DRAWER_AFTER: [], ic: n => "<svg data-ic='" + n + "'></svg>", openModal: h => { G.modal = h; },
  Pipes: { add: () => {}, run: (k, v) => v },
  SafeJSON: { or: (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } } },
  Store: { on: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); }, from: (cs, ...o) => o.some(x => (cs.origins || []).includes(x)), batch: fn => fn() },
  document: { addEventListener: () => {}, dispatchEvent: e => { notices.push(e.detail); }, getElementById: () => null },
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
  addStyle: () => {}, esc: s => String(s), renderBody: () => {}, renderDrawer: () => {}, scheduleRender: () => {}, render: () => {}, closeModal: () => {}, openDrawer: () => {},
  newId: () => "n" + ++G.ids,
  toast: (msg, undo) => { toasts.push({ msg, undo }); },
  today: () => TODAY, addDays: (d, k) => ymd(Date.parse(d + "T00:00:00Z") + k * D), diffDays: (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / D),
  ProjectUI: { span: t => { const s = String(t.start || t.due || "").slice(0, 10), e = String(t.end || t.due || t.start || "").slice(0, 10); return s ? { s, e: e < s ? s : e } : null; } }, // the Gantt's bar of a task
  fmtDate: d => d, calWeekStart: () => 1, clone: o => structuredClone(o),
  isDoneStatus: t => t.status === "done" || t.status === "archived",
  all: () => Object.values(G.S.tasks).filter(t => !t.deletedAt),
  saveTask: t => { G.S.tasks[t.id] = t; }, updateTask: (id, patch) => { Object.assign(G.S.tasks[id], patch); },
  trashTask: id => { G.S.tasks[id].deletedAt = NOW; }, setSetting: (k, v) => { G.S.settings[k] = v; },
});
G.LXP = p => (k, en, v) => G.LX(p + k, en, v);
G.planeStateOf = t => (G.Plane.projectStates(t.projectId) || []).find(s => s.id === t.state) || null;
G.planeGroupOf = t => { const s = G.planeStateOf(t); return s ? s.group : G.Plane.fallbackGroup(t); };
["time-in-state", "cfd", "workload", "similar-add", "approvals", "merge-tasks", "dep-dates", "step-details", "comment-replies"].forEach(f => require("../js/plane/" + f + ".js"));
const TYPES = {};
G.AFTER = []; G.AFDB = { pmExtras: [], registerType: (id, d) => { TYPES[id] = d; }, _h: { fieldsOf: p => (p && p.fields) || [], projOf: t => G.S.projects[t.projectId], typeOf: f => TYPES[f.type] || {}, isEmpty: v => v == null || v === "" || (Array.isArray(v) && !v.length),
  getV: (t, f) => (TYPES[f.type] && TYPES[f.type].value ? TYPES[f.type].value(t, f) : (t.cf || {})[f.id]), optOf: (f, id) => (f.options || []).find(o => o.id === id), fmtNum: v => String(v) } };
require("../js/projects/formula.js"); require("../js/projects/form-logic.js"); require("../js/plane/releases.js"); require("../js/plane/workflow-rules.js"); require("../js/plane/baselines.js"); require("../js/plane/critical-path.js"); require("../js/plane/gantt-tools.js"); require("../js/plane/goal-targets.js"); { const si = G.setInterval, so = G.setTimeout; G.setInterval = G.setTimeout = () => 0; G.PRIO_NAMES = ["None", "Low", "Medium", "High", "Urgent", "Do now"]; G.parseYmd = d => new Date(String(d).slice(0, 10) + "T00:00:00Z"); G.ymd = d => d.toISOString().slice(0, 10); require("../js/plane/rules.js"); G.setInterval = si; G.setTimeout = so; } G.SP = require("../js/tasks/time-tracking.js"); G.saveDownload = () => {}; require("../js/tasks/billable.js"); { const si = G.setInterval, so = G.setTimeout; G.setInterval = G.setTimeout = () => 0; G.compileFilter = () => ({ test: () => false }); G.ViewSubs = require("../js/views/view-subs.js"); G.setInterval = si; G.setTimeout = so; } require("../js/plane/sprint-plan.js"); require("../js/plane/auto-assign.js"); G.ProjectUI._h = { SORTS: [["manual", "Manual"]], LIST_VAL: {} }; require("../js/plane/votes.js"); G.activeProjects = () => Object.values(G.S.projects || {}).filter(p => !p.deletedAt); require("../js/plane/multi-home.js"); G.MODAL_AFTER = G.MODAL_AFTER || []; G.OrgWs = { _h: { tagMeta: () => G.S.settings.tagMeta || {}, setTagMeta: () => {} } }; require("../js/plane/tag-groups.js"); require("../js/plane/on-time.js"); require("../js/plane/commit-links.js"); const uiState = { pop: null, confirm: null }; G.BUCKET_MENU = G.BUCKET_MENU || []; G.ProjectUI._gh = { ui: () => uiState }; require("../js/plane/column-actions.js"); G.AFDB.getV = G.AFDB.getV || ((t, f) => (t.cf || {})[f.id]); require("../js/projects/prop-types-more.js"); G.prioLabel = G.prioLabel || (n => "P" + n); require("../js/plane/project-links.js"); require("../js/plane/type-states.js"); G.ROW_META = G.ROW_META || []; G.prioChoices = G.prioChoices || (() => [[4, "P1"], [3, "P2"], [2, "P3"], [0, "P4"]]); require("../js/plane/response-targets.js"); require("../js/plane/image-pins.js"); // the rule itself; the drawn form is the browser test's
const P = G.Plane;
let seq = 0;
const mk = f => { const t = Object.assign({ id: "t" + ++seq, title: "Task " + seq, status: "next", notes: "", tags: [], contexts: [], steps: [], comments: [], attachments: [], links: [], relations: [], activity: [], createdAt: NOW - 30 * D }, f); G.S.tasks[t.id] = t; return t; };
const reset = () => { G.S.tasks = {}; G.S.projects = {}; notices.length = 0; toasts.length = 0; };
const relate = (a, b, kind) => { const [x, y] = G.Engine.relate(a, b, kind); Object.assign(a, x); Object.assign(b, y); };

ok("IGU-01 time in state: spells between status changes are summed per state, the current one is marked, a done task stops at completion", () => {
  reset();
  const a = mk({ status: "next", createdAt: NOW - 10 * D, activity: [{ at: NOW - 8 * D, field: "status", from: "inbox", to: "next" }, { at: NOW - 5 * D, field: "status", from: "next", to: "waiting" }, { at: NOW - 4 * D, field: "status", from: "waiting", to: "next" }, { at: NOW - 9 * D, field: "priority", from: 0, to: 2 }] });
  const r = P.timeInState(a, NOW);
  assert.deepStrictEqual(r.rows.map(x => [x.name, x.ms / D, x.current]), [["Inbox", 2, false], ["Next action", 7, true], ["Waiting for", 1, false]]);
  assert.strictEqual(r.kind, "status"); assert.strictEqual(r.lead, 0);
  const b = mk({ status: "done", createdAt: NOW - 6 * D, completedAt: NOW - 4 * D, activity: [{ at: NOW - 4 * D, field: "status", from: "next", to: "done" }] });
  const d = P.timeInState(b, NOW); assert.deepStrictEqual([d.rows.length, d.rows[0].ms, d.lead, d.cycle], [1, 2 * D, 2 * D, 0]);
  assert.strictEqual(P.timeInState(mk({}), NOW), null);
});
ok("IGU-02 time in state: a project with workflow states reads the state entries; cycle time starts at the first Started state", () => {
  reset(); G.S.projects.p = { id: "p", states: [{ id: "s1", name: "Todo", group: "unstarted" }, { id: "s2", name: "Doing", group: "started" }, { id: "s3", name: "Shipped", group: "completed" }] };
  const c = mk({ projectId: "p", status: "done", state: "s3", createdAt: NOW - 7 * D, completedAt: NOW - 2 * D, activity: [{ at: NOW - 5 * D, field: "state", from: "Todo", to: "Doing" }, { at: NOW - 5 * D, field: "status", from: "inbox", to: "next" }, { at: NOW - 2 * D, field: "state", from: "Doing", to: "Shipped" }] });
  const r = P.timeInState(c, NOW);
  assert.deepStrictEqual([r.kind, r.rows.map(x => x.name + ":" + x.ms / D).join(","), r.lead / D, r.cycle / D], ["state", "Todo:2,Doing:3", 5, 3]);
  assert.match(G.DRAWER_SECTIONS.map(f => f(c)).join(""), /Time in each state[\s\S]*Lead time \(created to done\): 5 d · Cycle time \(started to done\): 3 d/);
  assert.strictEqual(G.DRAWER_SECTIONS.map(f => f(Object.assign({}, c, { deletedAt: 1 }))).join(""), "");
});
ok("IGU-03 cumulative flow: each day counts a task in the group it was in then; a task not yet created, in Trash or cancelled is not counted", () => {
  reset();
  mk({ status: "inbox", createdAt: NOW - 20 * D });
  mk({ status: "next", createdAt: NOW - 20 * D, activity: [{ at: NOW - 5 * D, field: "status", from: "inbox", to: "next" }] });
  mk({ status: "done", completedAt: NOW - 3 * D, createdAt: NOW - 20 * D, activity: [{ at: NOW - 8 * D, field: "status", from: "inbox", to: "next" }, { at: NOW - 3 * D, field: "status", from: "next", to: "done" }] });
  mk({ status: "someday", createdAt: NOW - 2 * D }); mk({ status: "next", deletedAt: NOW }); mk({ status: "done", cancelled: true }); mk({ status: "reference" });
  const d = P.cfd(Object.values(G.S.tasks), 14, NOW), at = back => d.series.map(s => s.counts[13 - back]).join("/");
  assert.deepStrictEqual([d.dates.length, d.dates[13], d.series.map(s => s.key).join(",")], [14, TODAY, "completed,started,unstarted,backlog"]);
  assert.deepStrictEqual([at(0), at(4), at(6), at(10)], ["1/1/1/1", "0/2/1/0", "0/1/2/0", "0/0/3/0"]);
  const card = G.Plane.analyticsSections.map(f => f()).join("");
  assert.match(card, /Cumulative flow/); assert.strictEqual((card.match(/class="pl-cfd-band"/g) || []).length, 4);
  G.ACT["pl-cfd-days"]({ value: "90" }); assert.strictEqual(G.S.ui.pl.cfdDays, 90);
});
ok("IGU-04 cumulative flow: with workflow states, a past day uses the state the task was in", () => {
  reset(); G.S.projects.p = { id: "p", states: [{ id: "s1", name: "Icebox", group: "backlog" }, { id: "s2", name: "Doing", group: "started" }] };
  mk({ projectId: "p", status: "next", state: "s2", createdAt: NOW - 9 * D, activity: [{ at: NOW - 2 * D, field: "state", from: "Icebox", to: "Doing" }] });
  const d = P.cfd(Object.values(G.S.tasks), 14, NOW), key = back => d.series.filter(s => s.counts[13 - back]).map(s => s.key).join(",");
  assert.deepStrictEqual([key(0), key(5), key(12)], ["started", "backlog", ""]);
});
ok("IGU-05 workload: open dated work per assignee per week in hours, points and tasks; earlier work first; the unassigned row last", () => {
  reset();
  mk({ assignee: "Ana", due: "2026-11-17", estimate: 600, points: 3 }); mk({ assignee: "Ana", due: "2026-11-22T10:00", estimate: 1500, points: 5 }); mk({ assignee: "Ana", end: "2026-11-25", estimate: 120 });
  mk({ assignee: "Ana", due: "2026-11-10", estimate: 90 }); mk({ assignee: "Ana", estimate: 300 }); mk({ assignee: "Ana", due: "2026-12-20", estimate: 60 });
  mk({ assignee: "Ben", start: "2026-12-01", estimate: 240 }); mk({ assignee: "Ben", due: "2026-11-19", estimate: 60, status: "someday" }); mk({ assignee: "Ben", due: "2026-11-19", estimate: 60, status: "done" });
  mk({ assignee: "", due: "2026-11-18", estimate: 30 });
  const w = unit => P.workload(Object.values(G.S.tasks), { unit, today: TODAY }), h = w("hours");
  assert.deepStrictEqual(h.weeks, ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]);
  assert.deepStrictEqual(h.rows.map(r => r.who + ":" + r.cells.join("/") + "=" + r.total), ["Ana:1.5/35/2/0/0=38.5", "Ben:0/0/0/4/0=4", ":0/0.5/0/0/0=0.5"]);
  assert.deepStrictEqual(w("points").rows.map(r => r.who + ":" + r.cells.join("/")), ["Ana:0/8/0/0/0"]);
  assert.deepStrictEqual(w("count").rows.map(r => r.who + ":" + r.total), ["Ana:4", "Ben:1", ":1"]);
  G.S.settings.workloadHours = 30; G.S.ui.pl = { wlUnit: "hours" };
  const card = G.Plane.analyticsSections.map(f => f()).join("");
  assert.match(card, /class="wl-over" title="Over the capacity of 30 hours">35</); assert.match(card, /Unassigned/);
  G.ACT["pl-wl-cap"]({ value: "45" }); assert.strictEqual(G.S.settings.workloadHours, 45); G.ACT["pl-wl-cap"]({ value: "900" }); assert.strictEqual(G.S.settings.workloadHours, 45);
  G.ACT["pl-wl-unit"]({ value: "points" }); assert.doesNotMatch(G.Plane.analyticsSections.map(f => f()).join(""), /wl-cap/);
  reset(); assert.match(G.Plane.analyticsSections.map(f => f()).join(""), /No open, dated work to show/);
});
ok("IGU-06 similar tasks: two shared words, or every word of the shorter title; tokens, short words, done and trashed tasks do not count", () => {
  reset();
  mk({ title: "Renew passport at the embassy" }); mk({ title: "Passport photos" }); mk({ title: "Renew passport old", status: "done" }); mk({ title: "Renew passport binned", deletedAt: NOW });
  const names = s => P.similarOpen(s).map(t => t.title).join("|");
  assert.deepStrictEqual([names("renew my passport"), names("passport"), names("passport photos #passport"), names("call #passport @renew"), names("buy oat milk")], ["Renew passport at the embassy", "", "Passport photos", "", ""]);
});
ok("IGU-07 approvals: a decision needs a pending request; each step is logged with who made it; asking again and withdrawing keep the log", () => {
  reset(); const t = mk({});
  assert.deepStrictEqual([P.setApproval(t.id, "approved"), P.approval(t), P.setApproval(t.id, "pending"), P.setApproval(t.id, "pending"), P.setApproval(t.id, "maybe"), P.setApproval("nope", "pending")], [false, null, true, false, false, false]);
  assert.strictEqual(P.setApproval(t.id, "changes", "  Needs the new logo  "), true);
  const a = P.approval(t); assert.deepStrictEqual([a.state, a.by, a.note, a.log.map(s => s.state).join(",")], ["changes", "Robin", "Needs the new logo", "pending,changes"]);
  assert.match(G.DRAWER_SECTIONS.map(f => f(t)).join(""), /Changes requested[\s\S]*Needs the new logo[\s\S]*Ask again[\s\S]*History/);
  const mb = (cm, l) => cm + "=" + l, menu = x => G.TASK_MENU.map(e => e.html(x, mb)).join(" ");
  assert.match(menu(t), /apv-ask=Ask again/);
  assert.deepStrictEqual([P.setApproval(t.id, "pending"), P.setApproval(t.id, ""), P.approval(t), t.approval.log.map(s => s.state).join(",")], [true, true, null, "pending,changes,pending,"]);
  assert.match(menu(t), /apv-ask=Ask for approval/); // withdrawn: the request starts afresh
  const u = mk({}); assert.strictEqual(G.TASK_MENU.some(e => e.run("apv-ask", null, [u.id])), true); assert.strictEqual(P.approval(u).state, "pending"); assert.doesNotMatch(menu(u), /apv-ask/);
  assert.match(G.DRAWER_SECTIONS.map(f => f(u)).join(""), /Waiting for approval[\s\S]*Approve[\s\S]*Send back[\s\S]*Reject[\s\S]*Withdraw/);
  G.ACT["apv-set"]({ dataset: { id: u.id, v: "rejected" } }); assert.strictEqual(P.approval(u).state, "rejected");
  G.ACT["apv-ask"]({ dataset: { id: u.id } }); G.ACT["apv-clear"]({ dataset: { id: u.id } }); assert.strictEqual(P.approval(u), null);
});
ok("IGU-08 merge: the kept task takes the other's content and relations, keeps its own values; the merged one is trashed as a duplicate; Undo restores", () => {
  reset();
  const a = mk({ title: "Fix login", notes: "Seen on Safari", tags: ["bug", "web"], due: "2026-11-21", priority: 2, steps: [{ id: "s1", text: "Check cookies" }], comments: [{ id: "c1", text: "Also on iOS", at: NOW - 5000 }], timeSpent: 600 });
  const b = mk({ title: "Login fails", notes: "Reported twice", tags: ["bug"], priority: 3, steps: [{ id: "s2", text: "Ask support" }], comments: [{ id: "c2", text: "Me too", at: NOW - 9000 }], timeSpent: 300 });
  const kid = mk({ title: "Reproduce" }), blk = mk({ title: "Needs cert" }); relate(a, kid, "subtask"); relate(blk, a, "blocking"); relate(a, b, "related");
  const rel = t => t.relations.map(r => r.kind + ":" + r.taskId).sort().join(",");
  assert.deepStrictEqual([P.mergeTasks(a.id, b.id), P.mergeTasks(a.id, b.id), P.mergeTasks(b.id, b.id), P.mergeTasks("x", b.id)], [true, false, false, false]);
  assert.deepStrictEqual([!!a.deletedAt, rel(a), b.notes, b.steps.map(s => s.text).join("|"), b.comments.map(c => c.text).join("|"), b.tags.slice().sort().join(","), b.timeSpent, b.due, b.priority],
    [true, "duplicateof:" + b.id, "Reported twice\n\nMerged from “Fix login”:\nSeen on Safari", "Ask support|Check cookies", "Me too|Also on iOS", "bug,web", 900, "2026-11-21", 3]);
  assert.deepStrictEqual([rel(b), rel(kid), rel(blk)], [["blocked:" + blk.id, "duplicates:" + a.id, "subtask:" + kid.id].sort().join(","), "parenttask:" + b.id, "blocking:" + b.id]);
  assert.match(toasts[0].msg, /Merged into “Login fails”/); toasts[0].undo();
  assert.deepStrictEqual([!!G.S.tasks[a.id].deletedAt, G.S.tasks[b.id].notes, G.S.tasks[b.id].timeSpent, rel(G.S.tasks[kid.id]), rel(G.S.tasks[blk.id])], [false, "Reported twice", 300, "parenttask:" + a.id, "blocking:" + a.id]);
  assert.match(G.TASK_MENU.map(e => e.html(b, (cm, l) => cm + "=" + l)).join(" "), /mg-merge=Merge into…/);
});
ok("IGU-09 dependency dates: a follower may start the day after its predecessor ends plus the lag; shiftFollowers moves the chain by just enough", () => {
  reset();
  const a = mk({ title: "A", start: "2026-11-16", end: "2026-11-20" }), b = mk({ title: "B", start: "2026-11-19", end: "2026-11-21" }), c = mk({ title: "C", start: "2026-11-22", end: "2026-11-23" }), far = mk({ title: "Far", start: "2026-12-10", end: "2026-12-11" });
  relate(a, b, "precedes"); relate(b, c, "blocking"); relate(a, far, "precedes");
  const r = (x, y) => x.relations.find(q => q.taskId === y.id);
  assert.deepStrictEqual([!!P.depConflict(a, b, r(a, b)), !!P.depConflict(a, far, r(a, far)), !!P.depConflict(b, c, r(b, c))], [true, false, false]);
  const moved = P.shiftFollowers(a.id);
  assert.deepStrictEqual([b.start, b.end, c.start, c.end, far.start, moved.length], ["2026-11-21", "2026-11-23", "2026-11-24", "2026-11-25", "2026-12-10", 2]);
  r(a, b).lag = 2; assert.strictEqual(!!P.depConflict(a, b, r(a, b)), true); P.shiftFollowers(a.id); assert.strictEqual(b.start, "2026-11-23");
  a.status = "done"; b.start = "2026-11-10"; b.end = "2026-11-11"; assert.strictEqual(!!P.depConflict(a, b, r(a, b)), false);
});
ok("IGU-10 unblocked notices: only the save that completes a blocker files one, for each task no other open task blocks; not for an import", () => {
  reset(); const fire = (rec, prev, origins) => listeners.change.forEach(fn => fn({ origins: origins || ["local"], ops: [{ coll: "tasks", kind: "put", rec, prev: JSON.stringify(prev) }] }));
  const a = mk({ title: "Blocker A" }), a2 = mk({ title: "Blocker A2" }), b = mk({ title: "Freed B" }), c = mk({ title: "Held C" });
  relate(a, b, "blocking"); relate(a, c, "blocking"); relate(a2, c, "blocking");
  const before = structuredClone(a); a.status = "done"; fire(a, before);
  assert.deepStrictEqual(notices.map(x => [x.kind, x.title, x.by]), [["unblocked", "Freed B", "Blocker A"]]);
  fire(a, a); assert.strictEqual(notices.length, 1); // a later save of the done task
  const b2 = structuredClone(a2); a2.status = "done"; fire(a2, b2, ["import"]); assert.strictEqual(notices.length, 1);
  fire(a2, b2); assert.deepStrictEqual(notices.map(x => x.title), ["Freed B", "Held C"]);
  fire(Object.assign(mk({ status: "done", cancelled: true }), { relations: a.relations }), before); assert.strictEqual(notices.length, 2);
});
ok("IGU-11 step details: an assignee and a due date are set and removed per step; overdue only when due before today and not done; the dialog and the panel button", () => {
  reset(); const t = mk({ steps: [{ id: "s1", text: "Book venue", done: false }, { id: "s2", text: "Send invites", done: true }] });
  assert.deepStrictEqual([P.stepInfo(t.steps[0]), P.setStepDetails(t.id, "s1", { who: "  Ana ", due: "2026-11-10" }), P.setStepDetails(t.id, "s1", { who: "Ana" }), P.setStepDetails(t.id, "s1", { due: "next week" }), P.setStepDetails(t.id, "zz", { who: "x" }), P.setStepDetails("zz", "s1", { who: "x" })], [null, true, false, false, false, false]);
  assert.deepStrictEqual([t.steps[0], P.stepInfo(t.steps[0], TODAY)], [{ id: "s1", text: "Book venue", done: false, who: "Ana", due: "2026-11-10" }, { who: "Ana", due: "2026-11-10", overdue: true }]);
  P.setStepDetails(t.id, "s2", { due: "2026-11-01" }); assert.strictEqual(P.stepInfo(t.steps[1], TODAY).overdue, false); assert.strictEqual(P.stepInfo(Object.assign({}, t.steps[0], { due: TODAY }), TODAY).overdue, false);
  const added = [], del = sid => ({ dataset: { v: sid }, parentElement: { querySelector: () => null }, insertAdjacentHTML: (where, h) => added.push(where + " " + h) });
  G.DRAWER_AFTER.forEach(f => { f(t, { querySelector: () => null, querySelectorAll: q => (/del-step/.test(q) ? [del("s1"), del("s2"), del("gone")] : []) }); f(null, null); });
  assert.strictEqual(added.length, 2); assert.match(added[0], /^beforebegin <button type="button" class="chip btnchip step-info step-over" data-act="stp-open" data-v="s1"[^>]*>Ana · 2026-11-10<\/button>$/); assert.doesNotMatch(added[1], /step-over/);
  G.S.openId = t.id; mk({ assignee: "Ben" }); G.ACT["stp-open"](null, null, { v: "s1" });
  assert.match(G.modal, /Step details[\s\S]*Book venue[\s\S]*name="who" value="Ana"[\s\S]*<option value="Ben">[\s\S]*<option value="Robin">[\s\S]*name="due" value="2026-11-10"[\s\S]*Remove both/);
  G.ACT["form:stp-save"]({ tid: { value: t.id }, sid: { value: "s1" }, who: { value: "Ben" }, due: { value: "" } }); assert.deepStrictEqual([t.steps[0].who, "due" in t.steps[0]], ["Ben", false]);
  G.ACT["stp-clear"](null, null, { id: t.id, v: "s1" }); assert.deepStrictEqual(t.steps[0], { id: "s1", text: "Book venue", done: false });
  added.length = 0; G.DRAWER_AFTER.forEach(f => f(t, { querySelector: () => null, querySelectorAll: q => (/del-step/.test(q) ? [del("s1")] : []) })); assert.match(added[0], /class="icon-btn sm step-info"[^>]*><svg data-ic='cal'><\/svg><\/button>$/);
});
ok("IGU-12 comment replies: a reply names the first comment of its thread; threads list replies oldest first; a reply whose comment is gone stands alone", () => {
  reset(); G.ids = 0; const t = mk({ comments: [{ id: "c1", text: "First", at: 10 }, { id: "c2", text: "Second", at: 20 }] });
  const r1 = P.replyTo(t.id, "c1", "  Yes  "), r2 = P.replyTo(t.id, r1.id, "Again");
  assert.deepStrictEqual([r1.text, r1.re, r2.re, P.replyTo(t.id, "c1", " "), P.replyTo(t.id, "zz", "x"), P.replyTo("zz", "c1", "x"), t.comments.length], ["Yes", "c1", "c1", null, null, null, 4]);
  r2.at = r1.at - 5; assert.deepStrictEqual(P.commentThreads(t).map(th => th.c.id + ":" + th.replies.map(x => x.text).join("+")), ["c1:Again+Yes", "c2:"]);
  t.comments = t.comments.filter(c => c.id !== "c1"); assert.deepStrictEqual(P.commentThreads(t).map(th => th.c.text + ":" + th.replies.length), ["Second:0", "Yes:0", "Again:0"]);
  assert.deepStrictEqual(P.commentThreads({}), []);
});
ok("IGU-13 form logic: a rule is met by the named answer without case (any answer when empty); a question shows only when its rule names an earlier, shown question", () => {
  const L = G.AFDB.formLogic, keys = ["kind", "cost", "rush", "why"];
  assert.deepStrictEqual([L.met({ when: "kind", is: " Purchase " }, { kind: ["purchase"] }), L.met({ when: "kind", is: "purchase" }, { kind: ["Question"] }), L.met({ when: "kind", is: "" }, { kind: [" "] }), L.met({ when: "kind", is: "" }, { kind: "x" }), L.met({ when: "labels", is: "diy" }, { labels: ["urgent", "DIY"] }), L.met({ when: "gone", is: "" }, {})], [true, false, false, true, true, false]);
  const rules = { cost: { when: "kind", is: "purchase" }, why: { when: "rush", is: "" } };
  assert.deepStrictEqual([L.visible(keys, rules, {}), L.visible(keys, rules, { kind: ["Purchase"] }), L.visible(keys, rules, { kind: ["Purchase"], rush: ["yes"] }), L.visible(keys, null, {})], [["kind", "rush"], ["kind", "cost", "rush"], keys, keys]);
  assert.deepStrictEqual([L.visible(keys, { cost: { when: "kind", is: "x" }, why: { when: "cost", is: "" } }, { kind: ["y"], cost: ["5"] }), L.visible(keys, { kind: { when: "cost", is: "" } }, { cost: ["5"] }), L.visible(keys, { cost: { when: "", is: "x" } }, {}), L.visible(keys, { cost: { when: "cost", is: "" } }, { cost: ["1"] })], [["kind", "rush"], ["cost", "rush", "why"], keys, ["kind", "rush", "why"]]);
});
ok("IGU-14 formula: numbers, text, comparisons, logic and functions; a missing value and a division by zero give nothing; errors are named, never thrown", () => {
  const F = G.AFDB.formula, vals = { a: 6, b: 4, s: "Tea", none: null, flag: true, d1: "2026-11-01", d2: "2026-11-18" }, get = n => (n.toLowerCase() in vals ? vals[n.toLowerCase()] : undefined);
  const v = x => F.calc(x, get).value, e = x => (F.calc(x, get).error || {}).key || null;
  assert.deepStrictEqual([v("1 + 2 * 3"), v("(1 + 2) * 3"), v("-{a} + 10 % 4"), v("{a} / {b}"), v("{A} / 0"), v("{a} * {none}"), v("0.1 + 0.2"), v("")], [7, 9, -4, 1.5, null, null, 0.3, null]);
  assert.deepStrictEqual([v('{s} & " x" & 2'), v('"a\\"b"'), v("len({s})"), v("upper({s}) & lower({s})"), v("{a} > {b} and not ({a} = 6) or {flag}"), v('{s} = "tea"'), v("{none} = 0"), v("{none} != 1"), v("empty({none})")], ["Tea x2", 'a"b', 3, "TEAtea", true, true, false, true, true]);
  assert.deepStrictEqual([v('if({a} > 5, "big", "small")'), v("if({none}, 1)"), v("round(2.345, 2)"), v("round(2.5)"), v("floor(-1.5) + ceil(1.2) + abs(-3)"), v("min({a}, {b}, {none})"), v("max(1, 9, 3)"), v("sum({a}, {b}, {none})"), v("days({d1}, {d2})"), v("days({d1}, {none})"), v("today()"), v("true")], ["big", null, 2.35, 3, 3, 4, 9, 10, 17, null, TODAY, true]);
  assert.deepStrictEqual([e("1 +"), e("1 + * 2"), e("(1 + 2"), e("{zzz} + 1"), e("nope(1)"), e("{s} * 2"), e("1 2"), e("#"), e("days({s}, {d1})"), e("constructor(1)"), e("1 + 1")], ["end", "syntax", "end", "name", "fn", "num", "syntax", "syntax", "date", "fn", null]);
  assert.match(F.errorText(F.calc("{zzz}", get).error), /no property named “zzz”/); assert.strictEqual(F.errorText(null), "");
});
ok("IGU-15 formula property: reads the project's properties by name and the task's own fields; a formula may read another; a loop is an error; the manager lists formulas", () => {
  reset(); const fx = (id, name, formula) => ({ id, name, type: "formula", formula });
  const p = G.S.projects.p = { id: "p", fields: [{ id: "c", name: "Cost", type: "number" }, { id: "k", name: "Kind", type: "select", options: [{ id: "o1", name: "Tools" }] }, { id: "m", name: "Tags", type: "multi", options: [{ id: "x", name: "red" }, { id: "y", name: "big" }] }, { id: "ok", name: "Paid", type: "checkbox" }, { id: "dr", name: "Span", type: "daterange" },
    fx("f1", "Net", "{cost} * 2"), fx("f2", "Gross", "{Net} + {Points}"), fx("f3", "Loop A", "{Loop B} + 1"), fx("f4", "Loop B", "{Loop A} + 1"), fx("f5", "Label", '{Kind} & "/" & {Tags} & "/" & {Paid} & "/" & {Title} & "/" & {Span}'), fx("f6", "Late", "days({Due}, {Completed}) > 0"), fx("f7", "Bad", "{Cost} +")] };
  const t = mk({ projectId: "p", title: "Drill", points: 3, due: "2026-11-10", completedAt: Date.UTC(2026, 10, 12), cf: { c: 20, k: "o1", m: ["x", "y"], dr: { start: "2026-12-01", end: "2026-12-05" } } }), val = id => G.AFDB.formula.value(t, p.fields.find(f => f.id === id));
  assert.deepStrictEqual([val("f1"), val("f2"), val("f3"), val("f5"), val("f6"), val("f7")], [40, 43, null, "Tools/red, big/false/Drill/2026-12-01", true, null]);
  assert.deepStrictEqual([TYPES.formula.computed, TYPES.formula.value(t, p.fields[5]), TYPES.formula.text(40, {}), TYPES.formula.text(true, {}), TYPES.formula.text(null, {}), TYPES.formula.text("x", {}), TYPES.formula.compare(2, 10) < 0, TYPES.formula.compare("b", "a") > 0], [true, 40, "40", "✓", "", "x", true, true]);
  const box = G.AFDB.pmExtras.map(f => f(p)).join("");
  assert.match(box, /Formulas[\s\S]*Net<input[^>]*data-x="f1"[^>]*value="\{cost\} \* 2"/); assert.match(box, /data-afx-err="f3">The formula refers to itself\./); assert.match(box, /data-afx-err="f7">The formula ends too soon\./); assert.doesNotMatch(box, /data-afx-err="f1"/);
  assert.strictEqual(G.AFDB.pmExtras.map(f => f({ id: "q", fields: [{ id: "c", name: "Cost", type: "number" }] })).join(""), "");
  let opened = 0; G.ACT["afd-pm-open"] = () => { opened++; }; G.saveProject = () => {}; G.ACT["afx-set"]({ dataset: { v: "p", x: "f7" }, value: "  {Cost} + 1 ", blur() {} });
  assert.deepStrictEqual([p.fields.find(f => f.id === "f7").formula, val("f7"), opened], ["{Cost} + 1", 21, 1]); G.ACT["afx-set"]({ dataset: { v: "p", x: "c" }, value: "9" }); assert.strictEqual(p.fields[0].formula, undefined);
});
ok("IGU-16 releases: the state of a module's release and its notes (by work item type, open tasks last, cancelled and Trash left out)", () => {
  reset(); G.S.projects.p = { id: "p", itemTypes: [{ id: "bug", name: "Bug" }, { id: "feat", name: "Feature" }] };
  const m = { id: "m1", name: "# Version 3", target: "2027-02-01", description: " Faster sync. \n" }, T2 = (title, status, extra) => mk(Object.assign({ title, status, modules: ["m1"], projectId: "p" }, extra));
  T2("Crash on start", "done", { typeId: "bug" }); T2("Share links", "done", { typeId: "feat" }); T2("- Tidy\nup", "done"); T2("Later", "next"); T2("Dropped", "next", { cancelled: true }); T2("Binned", "done", { deletedAt: NOW }); mk({ title: "Elsewhere", status: "done", modules: ["m2"] });
  const tasks = Object.values(G.S.tasks);
  assert.deepStrictEqual(G.Plane.releaseInfo(m, tasks), { released: false, day: "2027-02-01", done: 3, total: 4, open: 1 });
  assert.strictEqual(G.Plane.releaseNotes(m, tasks), "# Version 3\n\nPlanned for 2027-02-01\n\nFaster sync.\n\n## Bug\n\n- Crash on start\n\n## Feature\n\n- Share links\n\n## Other\n\n- Tidy up\n\n## Not finished\n\n- Later\n");
  m.releasedAt = "2027-02-03"; assert.deepStrictEqual(G.Plane.releaseInfo(m, tasks), { released: true, day: "2027-02-03", done: 3, total: 4, open: 1 });
  assert.match(G.Plane.releaseNotes(m, tasks), /^# Version 3\n\nReleased on 2027-02-03\n/);
  assert.strictEqual(G.Plane.releaseNotes({ id: "none", name: "Empty" }, tasks), "# Empty\n\nNot released yet\n\nNo finished tasks.\n");
  assert.strictEqual(G.Plane.releaseNotes({ id: "m2", name: "Two" }, tasks), "# Two\n\nNot released yet\n\n## Completed\n\n- Elsewhere\n");
  G.S.settings.modules = [m]; G.S.route = "module-m1"; let saved = 0; G.saveSettings = () => { saved++; };
  G.ACT["plr-undo"]({ dataset: { v: "m1" } }); assert.deepStrictEqual([m.releasedAt, saved], [null, 1]); G.ACT["plr-release"]({ dataset: { v: "m1" } }); assert.deepStrictEqual([m.releasedAt, saved], [TODAY, 2]); G.ACT["plr-release"]({ dataset: { v: "nope" } }); assert.strictEqual(saved, 2);
  G.modal = ""; G.ACT["plr-notes"]({ dataset: { v: "m1" } }); assert.match(G.modal, /Release notes: # Version 3[\s\S]*id="plr-text"[\s\S]*## Bug[\s\S]*data-act="plr-copy"/);
  let put = ""; const at = { insertAdjacentHTML: (w, h) => { put = w + h; } }, doc = G.document.getElementById; G.document.getElementById = id => (id === "viewBody" ? { querySelector: q => (q === ".pl-sec" ? at : null) } : null);
  G.AFTER[G.AFTER.length - 12](); G.document.getElementById = doc; // the releases entry (baselines.js, critical-path.js and gantt-tools.js add the three after it) assert.match(put, /^afterend<div class="card pl-sec plr-box" data-plr="m1">[\s\S]*Released on 2026-11-18[\s\S]*3 of 4 tasks finished[\s\S]*data-act="plr-undo"/);
});
ok("IGU-17 workflow rules: which state may follow which, a comment needed on a move, the guard, the settings section and its switches", () => {
  reset(); const P = G.Plane, st = [{ id: "a", name: "Todo", group: "unstarted", color: "#111" }, { id: "b", name: "Doing", group: "started", color: "#222" }, { id: "c", name: "Done", group: "completed", color: "#333" }];
  const p = G.S.projects.p = { id: "p", states: st }; G.saveProject = () => {}; P.psRefresh = () => {};
  assert.deepStrictEqual([P.flowAllows(p, "a", "c"), P.flowAllows(null, "a", "c"), P.flowNeedsNote(p, "c"), P.flowNeedsNote(null, "c")], [true, true, false, false]);
  G.ACT["plf-allow"]({ dataset: { pid: "p", v: "a", x: "c" }, checked: false }); assert.deepStrictEqual(p.flow, { a: ["b"] });
  assert.deepStrictEqual([P.flowAllows(p, "a", "c"), P.flowAllows(p, "a", "b"), P.flowAllows(p, "a", "a"), P.flowAllows(p, "b", "c"), P.flowAllows(p, null, "c")], [false, true, true, true, true]);
  const t = mk({ projectId: "p", state: "a", title: "T" }); toasts.length = 0; G.modal = "";
  assert.deepStrictEqual([P.stateGuard(t, st[0], st[2]), toasts.length, /“Todo” to “Done”/.test(toasts[0].msg), P.stateGuard(t, st[0], st[1]), P.stateGuard(t, null, st[2]), P.stateGuard(mk({ title: "no project" }), st[0], st[2])], [false, 1, true, true, true, true]);
  const html = P.psSections.map(f => f(p)).join("");
  assert.match(html, /Workflow rules[\s\S]*data-v="a" data-x="b" checked[\s\S]*data-v="a" data-x="c"\s+aria-label="From Todo to Done"/); assert.strictEqual(P.psSections.map(f => f({ id: "q", states: null })).join("").includes("plf-ps"), false);
  G.ACT["plf-allow"]({ dataset: { pid: "p", v: "a", x: "c" }, checked: true }); assert.deepStrictEqual(p.flow, {});
  G.ACT["plf-note"]({ dataset: { pid: "p", v: "c" }, checked: true }); assert.deepStrictEqual([p.flowNote, P.flowNeedsNote(p, "c")], [["c"], true]);
  assert.strictEqual(P.stateGuard(t, st[0], st[2]), false); assert.match(G.modal, /Move to “Done”[\s\S]*data-form="plf-move"[\s\S]*name="state" value="c"/);
  const moves = []; P.setTaskState = (id, sid) => { moves.push([id, sid, P.stateGuard(t, st[0], st[2])]); };
  G.ACT["form:plf-move"]({ id: { value: t.id }, state: { value: "c" }, text: { value: "  " } }); assert.strictEqual(moves.length, 0);
  G.ACT["form:plf-move"]({ id: { value: t.id }, state: { value: "c" }, text: { value: " Reviewed " } });
  assert.deepStrictEqual([moves, t.comments.map(c => c.text), P.stateGuard(t, st[0], st[2])], [[[t.id, "c", true]], ["Reviewed"], false]);
  G.ACT["plf-note"]({ dataset: { pid: "p", v: "c" }, checked: false }); assert.deepStrictEqual(p.flowNote, []);
  p.flow = { a: ["b"] }; const opts = ["a", "b", "c"].map(value => ({ value, disabled: false })); G.DRAWER_AFTER[G.DRAWER_AFTER.length - 3](t, { querySelector: q => (q === "#pl-d-state" ? { options: opts } : null) });
  assert.deepStrictEqual(opts.map(o => o.disabled), [false, false, true]);
});
ok("IGU-18 baselines: a snapshot of planned dates, the difference per task, the summary, set and clear with undo", () => {
  reset(); const P = G.Plane; G.S.projects.p = { id: "p" };
  const a = mk({ projectId: "p", start: "2026-11-20", end: "2026-11-22" }), b = mk({ projectId: "p", due: "2026-11-25" }), c = mk({ projectId: "p" }), d = mk({ projectId: "p", start: "2026-11-21", end: "2026-11-21", deletedAt: NOW }), e = mk({ projectId: "p", start: "2026-11-23", end: "2026-11-24", status: "done" });
  const base = P.baselineTake([a, b, c, d, e], TODAY);
  assert.deepStrictEqual(base, { at: TODAY, dates: { [a.id]: ["2026-11-20", "2026-11-22"], [b.id]: ["2026-11-25", "2026-11-25"], [e.id]: ["2026-11-23", "2026-11-24"] } });
  assert.deepStrictEqual([P.baselineDrift(base, a), P.baselineDrift(base, c), P.baselineDrift(null, a), P.baselineSummary(base, [a, b, c, e])], [{ start: 0, end: 0 }, null, null, { late: 0, early: 0, same: 2 }]);
  Object.assign(a, { start: "2026-11-22", end: "2026-11-27" }); b.due = "2026-11-24"; e.end = "2026-11-30"; c.due = "2026-12-01";
  assert.deepStrictEqual([P.baselineDrift(base, a), P.baselineDrift(base, b), P.baselineDrift(base, c), P.baselineSummary(base, [a, b, c, e])], [{ start: 2, end: 5 }, { start: -1, end: -1 }, null, { late: 1, early: 1, same: 0 }]);
  delete b.due; assert.strictEqual(P.baselineDrift(base, b), null);
  const p = G.S.projects.p; toasts.length = 0; G.saveProject = () => {}; G.ACT["plb-set"]({ dataset: { v: "p" } });
  assert.deepStrictEqual([p.baseline.at, Object.keys(p.baseline.dates).sort(), toasts[0].msg], [TODAY, [a.id, c.id, e.id].sort(), "Baseline saved"]);
  const kept = p.baseline; G.ACT["plb-clear"]({ dataset: { v: "p" } }); assert.deepStrictEqual([p.baseline, toasts[1].msg], [null, "Baseline cleared"]); toasts[1].undo(); assert.strictEqual(p.baseline, kept); toasts[0].undo(); assert.strictEqual(p.baseline, null);
  G.ACT["plb-set"]({ dataset: { v: "nope" } }); assert.strictEqual(toasts.length, 2);
  p.baseline = base; G.S.route = "project-p"; G.ProjectUI._gantt = { dayW: () => 30 }; const made = [], ctl = { querySelector: () => null, insertAdjacentHTML: (w, h) => made.push(h) };
  const bar = { dataset: { gbar: a.id }, style: { left: "120px", width: "180px" }, insertAdjacentHTML: (w, h) => made.push(w + h) }, doc = G.document.getElementById;
  G.document.getElementById = id => (id === "viewBody" ? { querySelector: q => (q === ".g-ctl" ? ctl : null), querySelectorAll: () => [bar, { dataset: { gbar: c.id }, style: {}, insertAdjacentHTML: () => { throw Error("no strip for a task outside the baseline"); } }] } : null);
  G.AFTER[G.AFTER.length - 11](); G.document.getElementById = doc; G.S.route = ""; // the baselines entry
  assert.match(made[0], /data-act="plb-set"[^>]*>Update baseline[\s\S]*data-act="plb-clear"[\s\S]*Baseline from 2026-11-18: 1 later, 0 earlier/);
  assert.match(made[1], /^afterend<i class="g-base" data-gbase="[^"]+" style="left:60px;width:90px" title="Baseline: 2026-11-20 → 2026-11-22"><\/i><span class="g-drift late"[^>]*style="left:306px" title="5 d later than the baseline">\+5<\/span>$/);
});
ok("IGU-19 critical path: slack from precedes / blocking links and lag; lone tasks; done and undated tasks left out; a loop of links ends", () => {
  reset(); const P = G.Plane, d = k => ymd(Date.parse("2026-12-01T00:00:00Z") + (k - 1) * D), T2 = (s, e, extra) => mk(Object.assign({ start: d(s), end: d(e) }, extra));
  const a = T2(1, 2), b = T2(3, 6), c = T2(1, 2), e = T2(7, 8), lone = T2(2, 3), fin = T2(1, 1, { status: "done" }), und = mk({}), bin = T2(1, 1, { deletedAt: NOW });
  const link = (x, y, kind, lag) => { x.relations = (x.relations || []).concat([Object.assign({ taskId: y.id, kind }, lag ? { lag } : {})]); };
  link(a, b, "precedes"); link(b, e, "blocking"); link(c, e, "precedes"); link(a, fin, "precedes"); link(a, und, "precedes"); link(lone, a, "related");
  const r = P.criticalPath([a, b, c, e, lone, fin, und, bin]);
  assert.deepStrictEqual([r.end, r.slack[a.id], r.slack[b.id], r.slack[e.id], r.slack[c.id], r.slack[lone.id], fin.id in r.slack, und.id in r.slack, bin.id in r.slack], [d(8), 0, 0, 0, 4, 5, false, false, false]);
  c.relations[0].lag = 3; assert.strictEqual(P.criticalPath([a, b, c, e]).slack[c.id], 1); c.relations[0].lag = 9; assert.strictEqual(P.criticalPath([a, b, c, e]).slack[c.id], 0);
  link(e, a, "precedes"); const loop = P.criticalPath([a, b, e]); assert.deepStrictEqual([typeof loop.slack[a.id], loop.end], ["number", d(8)]);
  assert.deepStrictEqual(P.criticalPath([fin, und]), { end: null, slack: {} });
  G.S.projects.p = { id: "p" }; [a, b, c].forEach(t => { t.projectId = "p"; }); e.relations = []; e.projectId = "p"; c.relations[0].lag = 0; G.S.route = "project-p"; G.ProjectUI._gantt = { dayW: () => 30 };
  const made = [], ctl = { querySelector: () => null, insertAdjacentHTML: (w, h) => made.push(h) }, barOf = t => ({ dataset: { gbar: t.id }, style: { left: "0px", width: "60px" }, title: "x", classList: { add: k => made.push(t.id + ":" + k) }, insertAdjacentHTML: (w, h) => made.push(h) });
  const bars = [barOf(a), barOf(c)], doc = G.document.getElementById, run = () => { made.length = 0; G.document.getElementById = id => (id === "viewBody" ? { querySelector: q => (q === ".g-ctl" ? ctl : null), querySelectorAll: () => bars } : null); G.AFTER[G.AFTER.length - 10](); G.document.getElementById = doc; }; // the critical-path entry
  run(); assert.strictEqual(made.length, 1); assert.match(made[0], /class="lbl pj-check plc-ctl"><input type="checkbox" data-act-change="plc-on" > Critical path/);
  G.ACT["plc-on"]({ checked: true }); run(); assert.match(made[0], /data-act-change="plc-on" checked>/); assert.strictEqual(made[1], a.id + ":g-crit");
  assert.match(made[2], /^<i class="g-slack" data-gslack="[^"]+" style="left:60px;width:120px" title="Slack: 4 d"><\/i>$/); assert.deepStrictEqual([bars[0].title, bars[1].title], ["Critical: a delay moves the project's last day · x", "Slack: 4 d · x"]);
  G.ACT["plc-on"]({ checked: false }); G.S.route = "";
});
ok("IGU-20 Gantt tools: the SVG image of a Gantt (escaped text, checked colours, month and today marks) and linking two tasks once, with undo", () => {
  reset(); const P = G.Plane;
  const svg = P.ganttSVG({ title: 'A <b> & "c"', from: "2026-11-28", days: 10, dw: 30, today: "2026-11-30", rows: [{ name: "Dig <hole>", bars: [{ x: 30, w: 60, color: "rgb(10, 20, 30)", done: false }] }, { name: "Pour", bars: [{ x: 120, w: 0, color: 'red" onload="x', done: true }] }] });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="500" height="98"/); assert.match(svg, /<title>A &lt;b&gt; &amp; &quot;c&quot;<\/title>/); assert.match(svg, />Dig &lt;hole&gt;<\/text>/);
  assert.match(svg, /<rect x="230" y="40" width="60" height="16" rx="4" fill="rgb\(10, 20, 30\)" fill-opacity="0.8"\/>/); assert.match(svg, /<rect x="320" y="68" width="2" height="16" rx="4" fill="#6b7280" fill-opacity="0.35"\/>/);
  assert.deepStrictEqual([(svg.match(/font-weight="600">2026-1[12]</g) || []).length, /stroke="#dc2626"/.test(svg), /onload/.test(svg), svg.endsWith("</svg>")], [2, true, false, true]);
  assert.strictEqual(/stroke="#dc2626"/.test(P.ganttSVG({ title: "t", from: "2026-11-28", days: 2, dw: 30, today: "2026-12-25", rows: [] })), false);
  const a = mk({ title: "A" }), b = mk({ title: "B" }); let drawn = 0; G.renderBody = () => { drawn++; }; toasts.length = 0;
  G.relateTasks = (x, y, kind) => { G.S.tasks[x].relations = (G.S.tasks[x].relations || []).concat([{ taskId: y, kind }]); }; G.unrelateTasks = (x, y) => { G.S.tasks[x].relations = G.S.tasks[x].relations.filter(r => r.taskId !== y); };
  assert.deepStrictEqual([P.ganttLink(a.id, b.id), a.relations, drawn, toasts[0].msg], [true, [{ taskId: b.id, kind: "precedes" }], 1, "“A” now precedes “B”"]);
  assert.deepStrictEqual([P.ganttLink(a.id, b.id), a.relations.length, toasts[1].msg, P.ganttLink(a.id, a.id), P.ganttLink(a.id, "nope")], [false, 1, "These tasks are linked already.", false, false]);
  toasts[0].undo(); assert.deepStrictEqual([a.relations, drawn], [[], 2]); G.renderBody = () => {};
});
ok("IGU-21 goal targets: progress of number, money, yes / no and linked-work targets; counting down; values clamped; set, update and remove", () => {
  reset(); const P = G.Plane, pr = (g, w) => P.goalProgress(g, w);
  assert.deepStrictEqual([pr(null), pr({ kind: "number", from: 0, to: 10, now: 4, unit: "km" }), pr({ kind: "number", from: 0, to: 10 }), pr({ kind: "number", from: 0, to: 10, now: 25 }).pct, pr({ kind: "number", from: 0, to: 10, now: -5 }).pct],
    [null, { pct: 40, text: "4 km of 10 km", reached: false }, { pct: 0, text: "0 of 10", reached: false }, 100, 0]);
  assert.deepStrictEqual([pr({ kind: "number", from: 20, to: 5, now: 10 }), pr({ kind: "number", from: 5, to: 5, now: 5 }).pct, pr({ kind: "number", from: 5, to: 5, now: 4 }).pct, pr({ kind: "number", from: "x", to: "8", now: "2.004" }).text],
    [{ pct: 67, text: "10 of 5", reached: false }, 100, 0, "2 of 8"]);
  assert.deepStrictEqual([pr({ kind: "yesno", now: true }), pr({ kind: "yesno" }), pr({ kind: "work" }, { done: 3, total: 4, pct: 75 }), pr({ kind: "work" }, { done: 2, total: 2, pct: 100 }).reached, pr({ kind: "work" }).reached],
    [{ pct: 100, text: "Reached", reached: true }, { pct: 0, text: "Not reached yet", reached: false }, { pct: 75, text: "3 of 4 linked tasks done", reached: false }, true, false]);
  assert.match(pr({ kind: "money", from: 0, to: 1000, now: 250, unit: "eur" }).text, /250.*1[.,\s\u00a0\u202f]?000/); assert.strictEqual(pr({ kind: "money", from: 0, to: 9, now: 3, unit: "points" }).text, "3 points of 9 points"); assert.strictEqual(pr({ kind: "money", from: 0, to: 9, now: 3, unit: "zzz" }).pct, 33);
  const ini = { id: "i1", name: "Grow", projectIds: [], epicIds: [] }; G.S.settings.initiatives = [ini]; G.PLT = { initProgress: () => ({ done: 1, total: 4, pct: 25 }) }; let saved = 0; G.saveSettings = () => { saved++; }; toasts.length = 0;
  const form = (kind, from, to, unit) => ({ dataset: { v: "i1" }, kind: { value: kind }, from: { value: from }, to: { value: to }, unit: { value: unit } });
  G.ACT["form:plgo"](form("number", "2", "12", " deals ")); assert.deepStrictEqual([ini.goal, saved], [{ kind: "number", from: 2, to: 12, unit: "deals", now: 2 }, 1]);
  G.ACT["plgo-now"]({ dataset: { v: "i1" }, value: "7" }); assert.strictEqual(ini.goal.now, 7); G.ACT["form:plgo"](form("number", "0", "14", "deals")); assert.strictEqual(ini.goal.now, 7);
  G.ACT["form:plgo"](form("yesno")); assert.deepStrictEqual(ini.goal, { kind: "yesno", now: false }); G.ACT["plgo-now"]({ dataset: { v: "i1" }, checked: true }); assert.strictEqual(ini.goal.now, true);
  G.ACT["form:plgo"](form("bogus", "1", "3", "")); assert.strictEqual(ini.goal.kind, "number"); G.ACT["form:plgo"](form("work")); assert.deepStrictEqual(ini.goal, { kind: "work" });
  G.S.route = "initiative-i1"; let put = ""; const doc = G.document.getElementById; G.document.getElementById = id => (id === "viewBody" ? { querySelector: () => null, insertAdjacentHTML: (w, h) => { put = w + h; } } : null);
  G.AFTER[G.AFTER.length - 8](); assert.match(put, /^afterbegin<div class="card pl-sec plgo-box" data-plgo="i1">[\s\S]*aria-valuenow="25"[\s\S]*1 of 4 linked tasks done[\s\S]*data-act="plgo-remove"/); assert.doesNotMatch(put, /plgo-now/);
  G.ACT["plgo-remove"]({ dataset: { v: "i1" } }); assert.deepStrictEqual([ini.goal, toasts[0].msg], [null, "Target removed"]); G.AFTER[G.AFTER.length - 8](); assert.match(put, /No target yet[\s\S]*Set a target/);
  toasts[0].undo(); assert.deepStrictEqual(ini.goal, { kind: "work" }); G.modal = ""; G.ACT["plgo-edit"]({ dataset: { v: "i1" } }); assert.match(G.modal, /Target: Grow[\s\S]*data-form="plgo"[\s\S]*value="work" selected/);
  G.document.getElementById = doc; G.S.route = ""; G.ACT["plgo-now"]({ dataset: { v: "nope" }, value: "1" });
});
ok("IGU-22 rule builder: events of a change, triggers and conditions, actions, chains capped and never the same rule twice, sync changes ignored, due and daily rules once, the dialog", () => {
  reset(); const EN = require("../locales/en.json"), L0 = G.L; G.L = k => EN[k] || k; // this file reuses strings of other features by key
  const st = [{ id: "a", name: "Todo", group: "unstarted", seq: 1 }, { id: "b", name: "Doing", group: "started", seq: 2 }, { id: "c", name: "Shipped", group: "completed", seq: 3 }];
  const pr = G.S.projects.p = { id: "p", name: "P", states: st, rules: [] }; G.saveProject = () => {}; P.psRefresh = () => {};
  const puts = []; G.updateTask = (id, patch) => { const prev = JSON.stringify(G.S.tasks[id]); Object.assign(G.S.tasks[id], patch); puts.push(id); P.rulesChange({ origins: ["local"], ops: [{ coll: "tasks", kind: "put", rec: G.S.tasks[id], prev }] }); };
  G.createTask = f => { const t = mk(f); P.rulesChange({ origins: ["local"], ops: [{ coll: "tasks", kind: "put", rec: t }] }); return t; }; G.completeTask = id => G.updateTask(id, { status: "done" });
  P.setTaskState = (id, sid) => G.updateTask(id, { state: sid });
  // events
  const t0 = { status: "next", state: "a", priority: 1, tags: ["x"], due: null, assignee: "" };
  assert.deepStrictEqual([P.ruleEvent(null, t0), P.ruleEvent(t0, Object.assign({}, t0, { state: "b" })), P.ruleEvent(t0, Object.assign({}, t0, { status: "done", tags: ["x", "y"], due: "2026-01-01" })), P.ruleEvent(t0, Object.assign({}, t0, { title: "new" }))],
    [{ created: true, state: false, fields: [] }, { created: false, state: true, fields: [] }, { created: false, state: true, fields: ["due", "tags"] }, { created: false, state: false, fields: [] }]);
  // triggers and conditions
  const t = mk({ projectId: "p", state: "b", status: "next", title: "Login Bug", priority: 3, tags: ["Urgent", "web"], assignee: "Ana" });
  const m = (r, ev) => P.ruleMatches(Object.assign({ id: "x", name: "x", if: [], then: [] }, r), Object.assign({ created: false, state: false, fields: [] }, ev), t, pr);
  assert.deepStrictEqual([m({ on: "created" }, { created: true }), m({ on: "created" }, {}), m({ on: "state", detail: "" }, { state: true }), m({ on: "state", detail: "b" }, { state: true }), m({ on: "state", detail: "c" }, { state: true }), m({ on: "state", detail: "next" }, { state: true }),
    m({ on: "field", detail: "tags" }, { fields: ["tags"] }), m({ on: "field", detail: "due" }, { fields: ["tags"] }), m({ on: "due" }, { due: true }), m({ on: "daily" }, {}), m({ on: "nope" }, { created: true }), m({ on: "created", enabled: false }, { created: true })],
    [true, false, true, true, false, true, true, false, true, false, false, false]);
  const c = (f, op, v) => m({ on: "created", if: [{ f, op, v }] }, { created: true });
  assert.deepStrictEqual([c("title", "has", "bug"), c("title", "is", "login bug"), c("title", "is", "bug"), c("title", "not", "bug"), c("tag", "is", "urgent"), c("tag", "has", "we"), c("tag", "not", "web"), c("tag", "not", "api"), c("priority", "is", "3"), c("priority", "is", "high"), c("priority", "is", "low"),
    c("status", "is", "Doing"), c("status", "is", "b"), c("status", "is", "next"), c("status", "is", "Next action"), c("status", "not", "Shipped"), c("assignee", "is", "ana"), c("assignee", "is", ""), c("", "is", "anything")],
    [true, true, false, true, true, true, false, true, true, true, false, true, true, true, true, true, true, false, true]);
  assert.strictEqual(m({ on: "created", if: [{ f: "title", op: "has", v: "bug" }, { f: "tag", op: "is", v: "api" }] }, { created: true }), false); assert.strictEqual(P.ruleMatches(null, {}, t, pr), false); assert.strictEqual(m({ on: "created" }, { created: true }) && P.ruleMatches({ on: "created" }, { created: true }, Object.assign({}, t, { deletedAt: 1 }), pr), false);
  // actions
  const a = mk({ projectId: "p", state: "a", tags: ["one"], comments: [] });
  P.ruleApply({ id: "r", name: "All", then: [{ do: "priority", v: "9" }, { do: "assignee", v: " Sam " }, { do: "due", v: "3" }, { do: "tag", v: "two" }, { do: "tag", v: "one" }, { do: "comment", v: "Hello" }, { do: "state", v: "b" }, { do: "create", v: "Follow up" }, { do: "unknown", v: "x" }] }, a); P.rulesDrain();
  assert.deepStrictEqual([a.priority, a.assignee, a.due, a.tags, a.comments.map(x => [x.text, x.by]), a.state, a.activity.filter(x => x.field === "rule").map(x => [x.to, x.by]), Object.values(G.S.tasks).filter(x => x.title === "Follow up").map(x => [x.projectId, x.status])],
    [G.PRIO_NAMES.length - 1, "Sam", G.addDays(TODAY, 3), ["one", "two"], [["Hello", "All"]], "b", [["All", "rule"]], [["p", "next"]]]);
  pr.flow = { b: ["c"] }; P.ruleApply({ id: "r", name: "Back", then: [{ do: "state", v: "a" }] }, a); assert.strictEqual(a.state, "b"); P.ruleApply({ id: "r", name: "On", then: [{ do: "state", v: "c" }] }, a); assert.strictEqual(a.state, "c"); delete pr.flow;
  const plain = mk({ projectId: "q" }); G.S.projects.q = { id: "q", name: "Q", rules: [] }; P.ruleApply({ id: "r", name: "S", then: [{ do: "state", v: "waiting" }] }, plain); assert.strictEqual(plain.status, "waiting"); P.ruleApply({ id: "r", name: "S", then: [{ do: "state", v: "done" }] }, plain); assert.strictEqual(plain.status, "done"); P.ruleApply({ id: "r", name: "S", then: [{ do: "state", v: "bogus" }] }, plain); assert.strictEqual(plain.status, "done"); P.rulesDrain();
  // chains: r1 (created) → tag; r2 (tags) → assignee; r3 (assignee) → priority; r4 (priority) would be a fourth link and is cut; r2 never runs twice
  pr.rules = [{ id: "r1", name: "One", on: "created", if: [], then: [{ do: "tag", v: "t1" }] }, { id: "r2", name: "Two", on: "field", detail: "tags", if: [], then: [{ do: "assignee", v: "Sam" }, { do: "tag", v: "t2" }] },
    { id: "r3", name: "Three", on: "field", detail: "assignee", if: [], then: [{ do: "priority", v: "2" }] }, { id: "r4", name: "Four", on: "field", detail: "priority", if: [], then: [{ do: "comment", v: "too deep" }] }];
  const ch = G.createTask({ projectId: "p", state: "a", title: "Chain" }); P.rulesDrain();
  assert.deepStrictEqual([ch.tags, ch.assignee, ch.priority, ch.comments, ch.activity.filter(x => x.field === "rule").map(x => x.to)], [["t1", "t2"], "Sam", 2, [], ["One", "Two", "Three"]]);
  G.updateTask(ch.id, { priority: 4 }); P.rulesDrain(); assert.deepStrictEqual(ch.comments.map(x => x.text), ["too deep"]); // a change by hand starts a new chain
  // not this device's change, not a task of a project with rules, not a put
  const quiet = mk({ projectId: "p", state: "a" }); ["remote", "sync", "load", "migrate", "restore", "sandbox", "import"].forEach(o => P.rulesChange({ origins: [o], ops: [{ coll: "tasks", kind: "put", rec: quiet }] }));
  P.rulesChange({ origins: ["local"], ops: [{ coll: "projects", kind: "put", rec: pr }, { coll: "tasks", kind: "delete", rec: quiet }, { coll: "tasks", kind: "put", rec: mk({}) }, { coll: "tasks", kind: "put", rec: mk({ projectId: "q" }) }, { coll: "tasks", kind: "put", rec: Object.assign(mk({ projectId: "p" }), { deletedAt: 1 }) }] }); P.rulesDrain();
  assert.deepStrictEqual([quiet.tags, quiet.activity], [[], []]);
  // due and daily rules
  pr.rules = [{ id: "d1", name: "Daily", on: "daily", if: [{ f: "tag", op: "is", v: "stale" }], then: [{ do: "comment", v: "Still open" }] }, { id: "d2", name: "Due", on: "due", if: [], then: [{ do: "priority", v: "4" }] }, { id: "d3", name: "Off", on: "daily", enabled: false, if: [], then: [{ do: "tag", v: "never" }] }];
  const s1 = mk({ projectId: "p", state: "a", tags: ["stale"] }), s2 = mk({ projectId: "p", state: "a", due: "2026-11-09T10:00" }), s3 = mk({ projectId: "p", state: "a", due: "2026-11-11" }), s4 = mk({ projectId: "p", state: "a", status: "done", due: "2026-11-01", tags: ["stale"] });
  P.rulesTick("2026-11-10"); P.rulesTick("2026-11-10"); P.rulesDrain();
  assert.deepStrictEqual([s1.comments.map(x => x.text), s2.priority, s2.ruled, s3.priority, s4.comments, s4.priority, pr.rules[0].ran, s1.tags], [["Still open"], 4, { d2: "2026-11-09" }, undefined, [], undefined, "2026-11-10", ["stale"]]);
  s2.priority = 1; P.rulesTick("2026-11-11"); P.rulesDrain(); assert.deepStrictEqual([s1.comments.length, s2.priority, s3.priority, s3.ruled], [2, 1, 4, { d2: "2026-11-11" }]); // the next day: daily again; the same due date not again
  s2.due = "2026-11-11"; P.rulesTick("2026-11-11"); assert.strictEqual(s2.priority, 4); P.rulesDrain(); // a new due date fires once more
  // settings section and dialog
  pr.rules = [{ id: "u1", name: "Ship it", on: "state", detail: "c", if: [{ f: "tag", op: "not", v: "wip" }], then: [{ do: "state", v: "a" }, { do: "priority", v: "3" }], enabled: false }];
  const sec = P.psSections.map(f => f(pr)).join(""); assert.match(sec, /class="plru-ps"[\s\S]*data-plru="u1"[\s\S]*When a task changes state → Shipped · if Tag is not “wip” · then Move to state: Todo, Set priority: High[\s\S]*data-act="plru-new"/); assert.doesNotMatch(sec, /data-v="u1" checked/);
  G.modal = ""; G.ACT["plru-edit"]({ dataset: { pid: "p", v: "u1" } }); assert.match(G.modal, /Edit rule[\s\S]*value="Ship it"[\s\S]*value="state" selected[\s\S]*value="c" selected[\s\S]*name="cv0" value="wip"[\s\S]*name="av1" value="3"/);
  const form = (v, o) => Object.assign({ dataset: { pid: "p", v }, name: { value: " New name " }, on: { value: "field" }, detail: { value: "c" }, cf0: { value: "title" }, co0: { value: "zz" }, cv0: { value: " x " }, cf1: { value: "" }, co1: { value: "is" }, cv1: { value: "" }, ad0: { value: "tag" }, av0: { value: " t " }, ad1: { value: "" }, av1: { value: "" } }, o);
  G.ACT["form:plru"](form("u1")); assert.deepStrictEqual(pr.rules, [{ id: "u1", name: "New name", on: "field", detail: "priority", if: [{ f: "title", op: "is", v: "x" }], then: [{ do: "tag", v: "t" }], enabled: false }]);
  G.ACT["form:plru"](form("", { on: { value: "state" }, detail: { value: "tags" } })); assert.deepStrictEqual([pr.rules.length, pr.rules[1].on, pr.rules[1].detail, pr.rules[1].enabled, /^ru/.test(pr.rules[1].id)], [2, "state", "", true, true]);
  toasts.length = 0; G.ACT["form:plru"](form("", { ad0: { value: "" } })); assert.deepStrictEqual([pr.rules.length, toasts[0].msg], [2, "A rule needs an action."]); G.ACT["form:plru"](form("", { name: { value: "  " } })); assert.strictEqual(pr.rules.length, 2);
  G.ACT["plru-on"]({ dataset: { pid: "p", v: "u1" }, checked: true }); assert.strictEqual(pr.rules[0].enabled, true); toasts.length = 0; G.ACT["plru-del"]({ dataset: { pid: "p", v: "u1" } }); assert.deepStrictEqual([pr.rules.length, toasts[0].msg], [1, "Rule deleted"]); toasts[0].undo(); assert.strictEqual(pr.rules.length, 2);
  G.modal = ""; G.ACT["plru-new"]({ dataset: { pid: "p" } }); assert.match(G.modal, /New rule[\s\S]*data-form="plru"/); G.ACT["plru-edit"]({ dataset: { pid: "p", v: "none" } }); G.ACT["plru-del"]({ dataset: { pid: "none", v: "x" } }); G.L = L0;
});
ok("IGU-23 billable time: rates and the billable flag, the week of a day, the timesheet's rows, totals and amounts, CSV with formula guard, cell edits, the drawer choice", () => {
  reset(); const EN = require("../locales/en.json"), L0 = G.L; G.L = k => EN[k] || k; const SPX = G.SP, pj = { a: { id: "a", name: "Alpha", rate: 80 }, b: { id: "b", name: "Beta" }, c: { id: "c", name: "Gamma", rate: "x" } };
  assert.deepStrictEqual([SPX.billRate({ projectId: "a" }, pj, { billRate: 50 }), SPX.billRate({ projectId: "b" }, pj, { billRate: 50 }), SPX.billRate({ projectId: "c" }, pj, {}), SPX.billRate({}, pj, { billRate: -3 }), SPX.billRate({ projectId: "gone" }, pj, { billRate: "12.5" })], [80, 50, 0, 0, 12.5]);
  assert.deepStrictEqual([SPX.isBillable({ projectId: "a" }, pj, {}), SPX.isBillable({ projectId: "b" }, pj, {}), SPX.isBillable({ projectId: "b", billable: true }, pj, {}), SPX.isBillable({ projectId: "a", billable: false }, pj, {}), SPX.isBillable({ projectId: "b", billable: null }, pj, { billRate: 1 })], [true, false, true, false, true]);
  assert.deepStrictEqual([SPX.weekOf("2026-11-18", 1), SPX.weekOf("2026-11-16", 1), SPX.weekOf("2026-11-22", 1), SPX.weekOf("2026-11-18", 0), SPX.weekOf("2026-11-15", 0), SPX.weekOf("2026-11-18", 6)], ["2026-11-16", "2026-11-16", "2026-11-16", "2026-11-15", "2026-11-15", "2026-11-14"]);
  const t1 = mk({ title: "Zeta", projectId: "a", tsd: { "2026-11-16": 5400, "2026-11-18": 1800, "2026-11-23": 999 } }), t2 = mk({ title: "=SUM(A1)", projectId: "b", tsd: { "2026-11-17": 3600 } }), t3 = mk({ title: "Free", projectId: "a", billable: false, tsd: { "2026-11-22": 7200 } });
  mk({ title: "Other week", projectId: "a", tsd: { "2026-11-09": 3600 } }); mk({ title: "No time", projectId: "a" }); mk({ title: "Legacy", projectId: "b", timeSpent: 30, completedAt: Date.parse("2026-11-19T12:00:00") });
  const sh = SPX.timesheet(Object.values(G.S.tasks), pj, { billRate: 50 }, "2026-11-16");
  assert.deepStrictEqual([sh.days, sh.rows.map(r => [r.title, r.project, r.billable, r.rate, r.total, r.amount]), sh.secs, sh.total, sh.billable, sh.amount],
    [["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"], [["Free", "Alpha", false, 80, 7200, 0], ["Zeta", "Alpha", true, 80, 7200, 160], ["=SUM(A1)", "Beta", true, 50, 3600, 50], ["Legacy", "Beta", true, 50, 1800, 25]], [5400, 3600, 1800, 1800, 0, 0, 7200], 19800, 12600, 235]);
  assert.deepStrictEqual(sh.rows[1].secs, [5400, 0, 1800, 0, 0, 0, 0]); assert.deepStrictEqual(SPX.timesheet([], pj, {}, "2026-11-16").rows, []);
  const csv = SPX.timesheetCSV(sh, "EUR").split("\n");
  assert.deepStrictEqual([csv.length, csv[0], csv[2], csv[3], csv[5]], [6, '"Task";"Project";"Billable";"2026-11-16";"2026-11-17";"2026-11-18";"2026-11-19";"2026-11-20";"2026-11-21";"2026-11-22";"Hours";"Rate";"Amount";"Currency"',
    '"Zeta";"Alpha";"yes";"1.5";"0";"0.5";"0";"0";"0";"0";"2";"80";"160";"EUR"', '"\'=SUM(A1)";"Beta";"yes";"0";"1";"0";"0";"0";"0";"0";"1";"50";"50";"EUR"', '"Total";"";"";"1.5";"1";"0.5";"0.5";"0";"0";"2";"5.5";"";"235";"EUR"']);
  // the page, the actions and the drawer
  G.S.projects = pj; G.S.settings.billRate = 50; G.S.settings.billCur = "eur"; G.S.ui.billWeek = "2026-11-16"; let put = "", gone = 0; const doc = G.document.getElementById;
  G.document.getElementById = id => (id === "viewBody" ? { querySelector: () => ({ remove: () => { gone++; } }), insertAdjacentHTML: (w, h) => { put = w + h; } } : null); const after = G.AFTER[G.AFTER.length - 7];
  after({ kind: "inbox" }); assert.strictEqual(put, ""); after({ kind: "worklog" });
  assert.match(put, /^afterbegin<div class="card bill-box">[\s\S]*Timesheet[\s\S]*data-bill="t\d+"[\s\S]*value="1.5"[\s\S]*class="mono bill-total">5.5<[\s\S]*3.5 of 5.5 hours are billable/); assert.match(put, /bill-sum">[^<]*235/); assert.strictEqual(gone, 1); assert.doesNotMatch(put, /<a[^>]*>=SUM\(A1\)<\/a>[\s\S]*<script/);
  G.ACT["bill-week"]({ dataset: { v: "-7" } }); assert.strictEqual(G.S.ui.billWeek, "2026-11-09"); G.ACT["bill-week"]({ dataset: { v: "7" } }); G.ACT["bill-week"]({ dataset: { v: "7" } }); assert.strictEqual(G.S.ui.billWeek, "2026-11-23"); G.ACT["bill-week"]({ dataset: { v: "0" } }); assert.strictEqual(G.S.ui.billWeek, null);
  G.S.ui.billWeek = "2026-11-30"; after({ kind: "worklog" }); assert.match(put, /No tracked time in this week\.[\s\S]*$/); assert.match(put, /data-act="bill-csv" disabled/);
  const added = []; SPX._h = { spAddSec: (t, d, s) => { added.push([t.id, d, s]); t.tsd = Object.assign({}, t.tsd, { [d]: (t.tsd[d] || 0) + s }); } };
  G.ACT["bill-cell"]({ dataset: { id: t1.id, v: "2026-11-16" }, value: "2" }); G.ACT["bill-cell"]({ dataset: { id: t1.id, v: "2026-11-17" }, value: "99" }); G.ACT["bill-cell"]({ dataset: { id: t1.id, v: "2026-11-18" }, value: "junk" }); G.ACT["bill-cell"]({ dataset: { id: "none", v: "2026-11-18" }, value: "1" });
  assert.deepStrictEqual([added, t1.tsd["2026-11-16"], t1.tsd["2026-11-17"], t1.tsd["2026-11-18"]], [[[t1.id, "2026-11-16", 1800], [t1.id, "2026-11-17", 86400], [t1.id, "2026-11-18", -1800]], 7200, 86400, 0]);
  G.ACT["bill-task"]({ dataset: { id: t3.id }, type: "checkbox", checked: true }); G.ACT["bill-task"]({ dataset: { id: t2.id }, type: "select-one", value: "0" }); G.ACT["bill-task"]({ dataset: { id: t1.id }, type: "select-one", value: "" }); assert.deepStrictEqual([t3.billable, t2.billable, t1.billable], [true, false, null]);
  G.ACT["bill-rate"]({ value: "65.5" }); G.ACT["bill-cur"]({ value: "u$sd9" }); assert.deepStrictEqual([G.S.settings.billRate, G.S.settings.billCur], [65.5, "USD"]); G.ACT["bill-rate"]({ value: "-1" }); assert.strictEqual(G.S.settings.billRate, 0);
  const savedP = []; G.saveProject = p => savedP.push(p.id); G.ACT["bill-prate"]({ dataset: { pid: "b" }, value: "40" }); G.ACT["bill-prate"]({ dataset: { pid: "zz" }, value: "40" }); assert.deepStrictEqual([pj.b.rate, savedP], [40, ["b"]]);
  assert.match(G.Plane.psSections.map(f => f(pj.a)).join(""), /class="bill-ps"[\s\S]*data-act-change="bill-prate" data-pid="a" value="80"/);
  const dl = []; G.saveDownload = (n, d, ty) => dl.push([n, d.split("\n").length, ty]); G.S.ui.billWeek = "2026-11-16"; G.ACT["bill-csv"](); assert.deepStrictEqual(dl, [["timesheet-2026-11-16.csv", 6, "text/csv"]]);
  const ds = G.DRAWER_SECTIONS[G.DRAWER_SECTIONS.length - 6];
  assert.match(ds(t2), /class="sec-row bill-dr"[\s\S]*Project default \(billable\)[\s\S]*<option value="0" selected>No</); G.S.settings.billRate = 0; pj.b.rate = 0; t2.billable = null; assert.match(ds(t2), /<option value="" selected>Project default \(not billable\)/);
  G.document.getElementById = doc; G.S.ui.billWeek = null; G.L = L0;
});
ok("IGU-24 view subscriptions: new ids, the first look only remembers, one notice per view naming up to three tasks, daily once per day, the listener's origins, the choice", () => {
  reset(); const V = G.ViewSubs; notices.length = 0; const sent = () => notices.filter(n => n && n.kind === "view");
  assert.deepStrictEqual([V.diff(new Set(["a", "b"]), ["b", "c", "a", "d"]), V.diff(new Set(), []), V.diff(new Set(["a"]), ["a"])], [["c", "d"], [], []]);
  G.compileFilter = q => { if (q === "bad(") throw new Error("syntax"); return { test: t => (t.tags || []).includes(q) }; };
  G.S.settings.filters = [{ id: "f1", name: "Hot", query: "hot", sub: { enter: true } }, { id: "f2", name: "Cold", query: "cold" }, { id: "f3", name: "Broken", query: "bad(", sub: { enter: true, daily: true } }, { id: "f4", name: "Daily", query: "hot", sub: { daily: true } }];
  const a = mk({ title: "A", tags: ["hot"] }); V._seen.clear(); V.scan(); assert.deepStrictEqual([sent().length, [...V._seen.keys()], [...V._seen.get("f1")]], [0, ["f1", "f3"], [a.id]]);
  V.scan(); assert.strictEqual(sent().length, 0); const b = mk({ title: "B", tags: ["hot"] }); mk({ title: "C", tags: ["cold"] }); V.scan();
  assert.deepStrictEqual(sent(), [{ kind: "view", route: "filter-f1", title: "Hot", text: "Entered this view: B" }]); V.scan(); assert.strictEqual(sent().length, 1);
  b.tags = []; V.scan(); b.tags = ["hot"]; ["D", "E", "F", ""].forEach(t => mk({ title: t, tags: ["hot"] })); V.scan(); assert.deepStrictEqual([sent().length, sent()[1].text], [2, "5 tasks entered this view: B, D, E and more"]); // a task that left and came back counts
  G.S.settings.filters[0].sub = {}; V.scan(); assert.strictEqual(V._seen.has("f1"), false); mk({ title: "G", tags: ["hot"] }); V.scan(); assert.strictEqual(sent().length, 2);
  // daily
  notices.length = 0; V.daily("2026-11-18"); assert.deepStrictEqual([sent().map(n => [n.title, n.text]), G.S.settings.filters.map(f => (f.sub || {}).ran)], [[["Daily", "7 tasks in this view today"]], [undefined, undefined, "2026-11-18", "2026-11-18"]]);
  V.daily("2026-11-18"); assert.strictEqual(sent().length, 1); V.daily("2026-11-19"); assert.strictEqual(sent().length, 2);
  // the listener
  let timers = 0; const so = G.setTimeout, co = G.clearTimeout; G.setTimeout = () => ++timers; G.clearTimeout = () => {}; const cs = (o, coll) => ({ origins: [o], ops: [{ coll, kind: "put" }] });
  ["load", "migrate", "restore", "sandbox", "import"].forEach(o => V.changed(cs(o, "tasks"))); V.changed(cs("local", "projects")); assert.strictEqual(timers, 0);
  G.S.settings.filters[0].sub = { enter: true }; V.changed(cs("local", "tasks")); V.changed(cs("remote", "tasks")); assert.strictEqual(timers, 2); G.S.settings.filters.forEach(f => { f.sub = {}; }); V.changed(cs("local", "tasks")); assert.strictEqual(timers, 2); G.setTimeout = so; G.clearTimeout = co;
  // the choice
  G.S.route = "filter-f2"; let put = ""; const doc = G.document.getElementById; G.document.getElementById = id => (id === "viewBody" ? { querySelector: () => null, insertAdjacentHTML: (w, h) => { put = w + h; } } : null); const after = G.AFTER[G.AFTER.length - 6];
  after(); assert.match(put, /^afterbegin<div class="hstack vsub-bar">[\s\S]*Notify me[\s\S]*data-act-change="vsub-set" data-v="f2"[\s\S]*<option value="" selected>Never/); put = ""; G.S.route = "filter-none"; after(); G.S.route = "inbox"; after(); assert.strictEqual(put, "");
  toasts.length = 0; G.ACT["vsub-set"]({ value: "both", dataset: { v: "f2" } }); assert.deepStrictEqual([G.S.settings.filters[1].sub, toasts[0].msg, V._seen.has("f2")], [{ enter: true, daily: true, ran: TODAY }, "You will be notified about “Cold”.", true]);
  G.S.route = "filter-f2"; after(); assert.match(put, /<option value="both" selected>Both/); G.ACT["vsub-set"]({ value: "enter", dataset: { v: "f2" } }); assert.deepStrictEqual(G.S.settings.filters[1].sub, { enter: true, daily: false, ran: null });
  G.ACT["vsub-set"]({ value: "", dataset: { v: "f2" } }); assert.deepStrictEqual([G.S.settings.filters[1].sub, toasts[2].msg, V._seen.has("f2")], [{ enter: false, daily: false, ran: null }, "Notices for “Cold” are off.", false]); G.ACT["vsub-set"]({ value: "enter", dataset: { v: "zz" } });
  G.document.getElementById = doc; G.S.route = ""; G.S.settings.filters = [];
});
ok("IGU-25 sprint planning: the two lists and their totals, project scope, the search, moves, the panel and the capacity chip", () => {
  reset(); const P = G.Plane; G.S.projects = { p: { id: "p", name: "Alpha" }, q: { id: "q", name: "Beta" } }; const c = { id: "c1", name: "Sprint 1", projectId: "p" }, free = { id: "c2", name: "Shared" }; G.S.settings.cycles = [c, free];
  const a = mk({ title: "Bravo", projectId: "p", points: 3, priority: 1 }), b = mk({ title: "Alpha task", projectId: "p", points: "5", priority: 1 }), u = mk({ title: "Urgent", projectId: "p", priority: 4 }), d = mk({ title: "In cycle", projectId: "p", points: 2, cycleId: "c1" });
  mk({ title: "Done", projectId: "p", status: "done", points: 9 }); mk({ title: "Gone", projectId: "p", deletedAt: 1 }); mk({ title: "Ref", projectId: "p", status: "reference" }); const o = mk({ title: "Other", projectId: "q", points: 13 }); mk({ title: "No project", points: 1 }); mk({ title: "Done in cycle", projectId: "p", status: "done", cycleId: "c1", points: 8 });
  const ts = Object.values(G.S.tasks), m = P.planModel(c, ts, "");
  assert.deepStrictEqual([m.backlog.map(t => t.title), m.cycle.map(t => t.title), m.totals], [["Urgent", "Alpha task", "Bravo"], ["In cycle"], { backlog: { n: 3, points: 8 }, cycle: { n: 1, points: 2 } }]);
  assert.deepStrictEqual([P.planModel(free, ts, "").backlog.map(t => t.title), P.planModel(c, ts, " ALPHA ").totals.backlog, P.planModel(c, ts, "zzz").backlog, P.planModel(c, [], "").totals], [["Urgent", "Alpha task", "Bravo", "Other"], { n: 1, points: 5 }, [], { backlog: { n: 0, points: 0 }, cycle: { n: 0, points: 0 } }]);
  assert.deepStrictEqual([P._planMove(a.id, "c1"), a.cycleId, P._planMove(a.id, "c1"), P._planMove(a.id, "nope"), P._planMove("none", "c1"), P._planMove(d.id, ""), d.cycleId, P._planMove(d.id, "")], [true, "c1", false, false, false, true, null, false]);
  G.S.route = "cycle-c1"; G.S.ui.plsp = null; let put = "", removed = 0; const doc = G.document.getElementById;
  G.document.getElementById = id => (id === "viewBody" ? { querySelectorAll: () => [{ remove: () => { removed++; } }], insertAdjacentHTML: (w, h) => { put = w + h; } } : null); const after = G.AFTER[G.AFTER.length - 5];
  after(); assert.match(put, /^afterbegin<button class="btn sm plsp-open" data-act="plsp-open" data-v="c1">Plan this cycle</); assert.strictEqual(removed, 1);
  G.ACT["plsp-open"]({ dataset: { v: "c1" } }); P._capacity = () => ({ planned: 3, avg: 2, of: 3, points: true, over: true }); after();
  assert.match(put, /class="card pl-sec plsp-box" data-plsp-box="c1"[\s\S]*data-plsp="backlog" data-v=""[\s\S]*data-plsp-tot="backlog">Tasks: 3 · Points: 7<[\s\S]*class="ctl sm plsp-q"[\s\S]*data-id="t\d+"[\s\S]*data-plsp="cycle" data-v="c1"[\s\S]*<b>Sprint 1<\/b>[\s\S]*data-plsp-tot="cycle">Tasks: 1 · Points: 3<[\s\S]*data-plsp-cap="over">Recent cycles completed 2</);
  assert.match(put, /aria-label="Add “Urgent” to the cycle">→<[\s\S]*aria-label="Move “Bravo” back to the backlog">←</); assert.doesNotMatch(put, /· Alpha<|Other/);
  G.ACT["plsp-q"]({ value: "urg" }); P._capacity = null; after(); assert.match(put, /data-plsp-tot="backlog">Tasks: 1 · Points: 0</); assert.doesNotMatch(put, /plsp-cap/);
  G.ACT["plsp-move"]({ dataset: { id: u.id, v: "c1" } }); assert.strictEqual(u.cycleId, "c1"); G.ACT["plsp-q"]({ value: "" }); G.S.route = "cycle-c2"; G.ACT["plsp-open"]({ dataset: { v: "c2" } }); after(); assert.match(put, /Other <span class="muted">· Beta<\/span>[\s\S]*Nothing planned yet/);
  [a, b, o, d].forEach(t => { t.cycleId = "c2"; }); after(); assert.match(put, /Nothing in the backlog\./); G.ACT["plsp-open"]({ dataset: { v: "" } }); assert.strictEqual(G.S.ui.plsp.id, null);
  put = ""; free.archivedAt = 1; after(); G.S.route = "cycle-zz"; after(); G.S.route = "cycles"; after(); assert.strictEqual(put, ""); G.document.getElementById = doc; G.S.route = ""; G.S.settings.cycles = [];
});
ok("IGU-26 quote and saved replies: quoted lines, the saved list's limits, removing one", () => {
  reset(); const P = G.Plane; G.S.settings.savedReplies = undefined;
  assert.deepStrictEqual([P.quoteOf("One\nTwo"), P.quoteOf("  x  "), P.quoteOf(""), P.quoteOf(null), P.quoteOf("a".repeat(600)).length], ["> One\n> Two\n\n", "> x\n\n", "", "", 504]);
  const r = P.saveReply("  Thanks!  "); assert.deepStrictEqual([r.text, typeof r.id, G.S.settings.savedReplies.length, P.saveReply("Thanks!"), P.saveReply("   "), P.saveReply(null)], ["Thanks!", "string", 1, null, null, null]);
  assert.strictEqual(P.saveReply("b".repeat(3000)).text.length, 2000);
  for (let i = 0; i < 30; i++) P.saveReply("Reply " + i); assert.strictEqual(G.S.settings.savedReplies.length, 20); assert.strictEqual(P.saveReply("One more"), null);
  assert.deepStrictEqual([P.forgetReply(r.id), P.forgetReply(r.id), P.forgetReply("nope"), G.S.settings.savedReplies.length, G.S.settings.savedReplies.some(x => x.text === "Thanks!")], [true, false, false, 19, false]);
  G.S.settings.savedReplies = "broken"; assert.strictEqual(P.saveReply("After a broken value").text, "After a broken value"); assert.strictEqual(G.S.settings.savedReplies.length, 1); G.S.settings.savedReplies = [];
});
ok("IGU-27 auto-assign: the default assignee on create, me on start, never over an assignee, this device only", () => {
  reset(); const P = G.Plane, st = [{ id: "s1", group: "unstarted" }, { id: "s2", group: "started" }, { id: "s3", group: "completed" }], p = { id: "p", defAssignee: "  Dana  ", selfAssign: true, states: st }, plain = { id: "q", selfAssign: true };
  const A = P.autoAssignee;
  assert.deepStrictEqual([A(null, { id: "t" }, p, "Me"), A(null, { assignee: "Kim" }, p, "Me"), A(null, { deletedAt: 1 }, p, "Me"), A(null, { id: "t" }, plain, "Me"), A(null, { id: "t" }, null, "Me"), A(null, null, p, "Me")], ["Dana", "", "", "", "", ""]);
  assert.deepStrictEqual([A({ state: "s1" }, { state: "s2" }, p, "Me"), A({ state: "s2" }, { state: "s2" }, p, "Me"), A({ state: "s1" }, { state: "s3" }, p, "Me"), A({ state: "s1" }, { state: "s2" }, p, ""), A({ state: "s1" }, { state: "s2", assignee: "Kim" }, p, "Me"), A({ state: "s1" }, { state: "s2" }, { id: "x", states: st }, "Me")], ["Me", "", "", "", "", ""]);
  assert.deepStrictEqual([A({ status: "inbox" }, { status: "next" }, plain, "Me"), A({ status: "someday" }, { status: "waiting" }, plain, "Me"), A({ status: "next" }, { status: "waiting" }, plain, "Me"), A({ status: "inbox" }, { status: "someday" }, plain, "Me"), A({ status: "inbox" }, { status: "done" }, plain, "Me")], ["Me", "Me", "", "", ""]);
  G.S.projects = { p, q: plain }; G.S.settings.myName = " Robin "; const ups = [], was = G.updateTask, later = [], res = Promise.resolve; Promise.resolve = () => /** @type {any} */ ({ then: f => { later.push(f); } }); const drain = () => { later.splice(0).forEach(f => f()); }; G.updateTask = (id, patch) => { ups.push(id); Object.assign(G.S.tasks[id], patch); };
  const a = mk({ projectId: "p", state: "s1" }), b = mk({ projectId: "p", state: "s1", assignee: "Kim" }), c = mk({ state: "s1" }), d = mk({ projectId: "q", status: "next" });
  const put = (t, prev, origins) => P.autoAssignChange({ origins: origins || ["local"], ops: [{ coll: "tasks", kind: "put", rec: t, prev: prev ? JSON.stringify(prev) : undefined }, { coll: "projects", kind: "put", rec: p }, { coll: "tasks", kind: "del", rec: t }] });
  put(a); put(b); put(c); put(d, { status: "inbox" }); put(mk({ projectId: "p" }), null, ["remote"]); put(mk({ projectId: "p" }), null, ["sync"]); put(mk({ projectId: "p" }), null, ["import"]);
  try { drain(); assert.deepStrictEqual([ups, a.assignee, b.assignee, c.assignee, d.assignee, a.activity[0].field, a.activity[0].to, a.activity[0].by], [[a.id, d.id], "Dana", "Kim", undefined, "Robin", "assignee", "Dana", "auto"]);
    ups.length = 0; const e = mk({ projectId: "p" }); put(e); e.assignee = "Taken meanwhile"; drain(); assert.deepStrictEqual(ups, []); } finally { Promise.resolve = res; }
  const html = G.Plane.psSections.map(f => f(p)).join(""); assert.match(html, /class="plaa-ps"[\s\S]*data-act-change="plaa-def" data-pid="p" value="  Dana  "[\s\S]*data-act-change="plaa-self" data-pid="p" checked/); assert.doesNotMatch(html, /plaa-need/);
    G.S.settings.myName = ""; assert.match(G.Plane.psSections.map(f => f(p)).join(""), /plaa-need[\s\S]*data-act-change="plaa-me"/); assert.doesNotMatch(G.Plane.psSections.map(f => f({ id: "z" })).join(""), /plaa-need|plaa-self" data-pid="z" checked/);
    let saved = 0; const ps = P._psSave, pr = P.psRefresh; P._psSave = () => { saved++; }; P.psRefresh = () => { saved += 10; };
    G.ACT["plaa-def"]({ dataset: { pid: "p" }, value: " Lee " }); G.ACT["plaa-self"]({ dataset: { pid: "p" }, checked: false }); G.ACT["plaa-def"]({ dataset: { pid: "none" }, value: "x" }); G.ACT["plaa-me"]({ value: "  " }); G.ACT["plaa-me"]({ value: " Sam " });
    assert.deepStrictEqual([p.defAssignee, p.selfAssign, saved, G.S.settings.myName], ["Lee", false, 12, "Sam"]); P._psSave = ps; P.psRefresh = pr; G.updateTask = was; G.S.settings.myName = ""; G.S.projects = {};
});
ok("IGU-28 votes: one vote per name, taking it back, the count, the drawer button, the sort entry and its values", () => {
  reset(); const P = G.Plane, H = G.ProjectUI._h; G.S.settings.myName = "";
  const t = mk({ votes: ["Kim"] }), u = mk({}), gone = mk({ deletedAt: 1 }), odd = mk({ votes: "broken" });
  assert.deepStrictEqual([P.voteCount(t), P.voteCount(u), P.voteCount(odd), P.voteCount(null), P.voter()], [1, 0, 0, 0, "me"]);
  assert.deepStrictEqual([P.toggleVote(t.id), t.votes, P.toggleVote(t.id, "Lee"), P.toggleVote(t.id, "Lee"), P.toggleVote(t.id), t.votes, P.toggleVote(gone.id), P.toggleVote("none"), P.toggleVote(odd.id), odd.votes], [true, ["Kim", "me"], true, false, false, ["Kim"], null, null, true, ["me"]]);
  G.S.settings.myName = "  Robin  "; assert.deepStrictEqual([P.voter(), P.toggleVote(u.id), u.votes], ["Robin", true, ["Robin"]]);
  const row = x => G.DRAWER_SECTIONS.map(f => f(x)).join("").match(/<div class="sec-row plvt-row">.*?<\/div>/s);
  assert.match(row(u)[0], /class="chip btnchip plvt-btn on" data-act="plvt-vote" data-id="t\d+" aria-pressed="true" title="Take my vote back">▲ Votes: 1</); assert.match(row(t)[0], /plvt-btn " data-act="plvt-vote"[^>]*aria-pressed="false" title="Vote for this task">▲ Votes: 1</); assert.strictEqual(row(gone), null);
  let drawn = 0; const rd = G.renderDrawer; G.renderDrawer = () => { drawn++; }; G.ACT["plvt-vote"]({ dataset: { id: u.id } }); G.ACT["plvt-vote"]({ dataset: { id: "none" } }); assert.deepStrictEqual([u.votes, drawn], [[], 1]); G.renderDrawer = rd;
  assert.deepStrictEqual([H.SORTS.filter(s => s[0] === "votes"), H.LIST_VAL.votes(t), H.LIST_VAL.votes(u), H.LIST_VAL.votes({})], [[["votes", "Votes"]], 1, null, null]); G.S.settings.myName = "";
});
ok("IGU-29 one task in several projects: the cleaned list, storing it, the panel row, the chips on a project's page", () => {
  reset(); const P = G.Plane; G.S.projects = { a: { id: "a", name: "Website" }, b: { id: "b", name: "Launch" }, c: { id: "c", name: "Gone", deletedAt: 1 }, d: { id: "d", name: "Docs" } };
  const t = mk({ projectId: "a", alsoIn: ["b", "b", "a", "c", "zz", "d"] }), none = mk({ alsoIn: ["a"] }), gone = mk({ projectId: "a", deletedAt: 1 }), odd = mk({ projectId: "a", alsoIn: "b" });
  assert.deepStrictEqual([P.alsoIn(t), P.alsoIn(none), P.alsoIn(odd), P.alsoIn(null), P.alsoIn({ projectId: "a", alsoIn: Array.from({ length: 30 }, (x, i) => "p" + i) })], [["b", "d"], ["a"], [], [], []]);
  for (let i = 0; i < 14; i++) G.S.projects["p" + i] = { id: "p" + i, name: "P" + i };
  assert.deepStrictEqual([P.setAlsoIn(t.id, Array.from({ length: 14 }, (x, i) => "p" + i)).length, P.setAlsoIn(t.id, ["b", "a", "b"]), t.alsoIn, P.setAlsoIn(gone.id, ["b"]), P.setAlsoIn("zz", ["b"])], [10, ["b"], ["b"], null, null]);
  for (let i = 0; i < 14; i++) delete G.S.projects["p" + i];
  const row = x => (G.DRAWER_SECTIONS.map(f => f(x)).join("").match(/<div class="sec-row plmh-row">.*?<\/div>/s) || [""])[0];
  assert.match(row(t), /Also in<\/span><button type="button" class="chip btnchip plmh-chip" data-act="plmh-del" data-id="t\d+" data-v="b" title="Remove from “Launch”">Launch ×<\/button><select class="ctl sm plmh-add" data-act-change="plmh-add"[^>]*><option value="">Show in another project<\/option><option value="d">Docs<\/option><\/select>/);
  assert.deepStrictEqual([row(gone), row(mk({})), /plmh-chip/.test(row(odd)), /value="a"/.test(row(odd))], ["", "", false, false]);
  let drawn = 0; const rd = G.renderDrawer, rb = G.renderBody; G.renderDrawer = () => { drawn++; }; G.renderBody = () => { drawn += 10; };
  G.ACT["plmh-add"]({ dataset: { id: t.id }, value: "d" }); G.ACT["plmh-add"]({ dataset: { id: t.id }, value: "" }); G.ACT["plmh-add"]({ dataset: { id: "zz" }, value: "d" }); assert.deepStrictEqual([t.alsoIn, drawn], [["b", "d"], 11]);
  G.ACT["plmh-del"]({ dataset: { id: t.id, v: "b" } }); assert.deepStrictEqual([t.alsoIn, drawn], [["d"], 22]); G.renderDrawer = rd; G.renderBody = rb;
  const own = mk({ projectId: "d" }), stray = mk({ projectId: "b" }), put = [], el = (id, kind) => ({ dataset: { id }, classList: { has: false, contains() { return this.has; }, add() { this.has = true; } }, matches: () => kind === "row", querySelector: () => (kind === "tr" ? { insertAdjacentHTML: (w, h) => put.push("td:" + h) } : null), insertAdjacentHTML: (w, h) => put.push(h) });
  const els = [el(t.id, "row"), el(own.id, "row"), el(stray.id, "row"), el("zz", "row"), el(t.id, "tr"), el(t.id, "other")], doc = G.document.getElementById, after = G.AFTER[G.AFTER.length - 4];
  G.document.getElementById = id => (id === "viewBody" ? { querySelectorAll: () => els } : null); G.S.route = "project-d"; after(); after();
  assert.deepStrictEqual([put.length, els.map(e => e.classList.has)], [2, [true, false, false, false, true, true]]); assert.match(put[0], /^<span class="chip sm plmh-home" title="Lives in “Website”">↗ Website<\/span>$/); assert.match(put[1], /^td:<span/);
  put.length = 0; ["project-settings-d", "project-zz", "inbox"].forEach(r => { G.S.route = r; els.forEach(e => { e.classList.has = false; }); after(); }); assert.strictEqual(put.length, 0);
  G.document.getElementById = doc; G.S.route = ""; G.S.projects = {};
});
ok("IGU-30 tag groups: the group of a tag, one tag per group after a change, this device only, the dialog switch", () => {
  reset(); const P = G.Plane, meta = { size: { one: true }, mood: { one: true }, happy: { parent: "mood" }, sad: { parent: "mood" }, loose: { parent: "free" }, free: {}, self: { parent: "self", one: true }, "a/b": { one: true } };
  assert.deepStrictEqual(["size/small", "size/x/y", "size", "happy", "loose", "self", "a/b/c", "a/z", "other", "", null].map(t => P.tagGroupOf(t, meta)), ["size", "size", "", "mood", "", "", "a/b", "", "", "", ""]); assert.strictEqual(P.tagGroupOf("size/small", null), "");
  const O = (b, a) => P.oneOfGroup(b, a, meta).join();
  assert.deepStrictEqual([O(["size/small", "urgent"], ["size/small", "urgent", "size/large"]), O(null, ["size/small", "x", "size/large", "happy"]), O(["size/small", "size/large"], ["size/small", "size/large", "x"]), O(["happy"], ["sad", "happy"]), O(["size/s"], ["size/s", "size/m", "size/l", "sad", "happy"]), O([], []), O(null, null), O(["x"], ["x", "y"])],
    ["urgent,size/large", "x,size/large,happy", "size/small,size/large,x", "sad", "size/l,happy", "", "", "x,y"]);
  const ups = [], was = G.updateTask, later = [], res = Promise.resolve; Promise.resolve = () => /** @type {any} */ ({ then: f => { later.push(f); } }); G.updateTask = (id, patch) => { ups.push(id); Object.assign(G.S.tasks[id], patch); };
  try { const put = (t, prev, origins) => P.tagGroupChange({ origins: origins || ["local"], ops: [{ coll: "tasks", kind: "put", rec: t, prev: prev ? JSON.stringify(prev) : undefined }, { coll: "projects", kind: "put", rec: {} }] });
    const a = mk({ tags: ["size/small", "size/large"] }); G.S.settings.tagMeta = {}; put(a, { tags: ["size/small"] }); assert.strictEqual(later.length, 0);
    G.S.settings.tagMeta = meta; put(a, { tags: ["size/small"] }); put(mk({ tags: ["size/a", "size/b"] }), null, ["sync"]); put(mk({ tags: ["x"] })); put(mk({ tags: ["size/a", "size/b"], deletedAt: 1 })); put(mk({}));
    const b = mk({ tags: ["happy", "sad", "k"] }); put(b); later.splice(0).forEach(f => f()); assert.deepStrictEqual([ups, a.tags, b.tags], [[a.id, b.id], ["size/large"], ["sad", "k"]]);
  } finally { Promise.resolve = res; G.updateTask = was; }
  const set = []; G.OrgWs._h.setTagMeta = (t, p) => set.push([t, p]); G.ACT["pltg-one"]({ dataset: { v: "size" }, checked: true }); G.ACT["pltg-one"]({ dataset: { v: "size" }, checked: false }); assert.deepStrictEqual(set, [["size", { one: true }], ["size", { one: false }]]);
  let put = ""; const q = G.document.querySelector, form = (tag, has) => ({ dataset: { v: tag }, querySelector: s => (s === ".pltg-one" ? has : s === ".row-btns" ? { insertAdjacentHTML: (w, h) => { put = w + h; } } : null) }), hook = G.MODAL_AFTER[G.MODAL_AFTER.length - 1];
  G.document.querySelector = () => form("size", null); hook(); assert.match(put, /^beforebegin<label class="switch pltg-one"><input type="checkbox" data-act-change="pltg-one" data-v="size" checked><span>A task takes only one tag of this group/);
  G.document.querySelector = () => form("free", null); hook(); assert.doesNotMatch(put, /checked/); put = ""; G.document.querySelector = () => form("size", {}); hook(); G.document.querySelector = () => null; hook(); G.document.querySelector = () => form("", null); hook(); assert.strictEqual(put, "");
  G.document.querySelector = q; G.S.settings.tagMeta = {};
});
ok("IGU-31 met the due date: late by whole days, on time when early or on the day, nothing without the facts", () => {
  reset(); const P = G.Plane, at = d => Date.parse(d + "T15:00:00Z"), M = f => P.metDue(Object.assign({ status: "done", due: "2026-03-10", completedAt: at("2026-03-10") }, f));
  assert.deepStrictEqual([M({}), M({ completedAt: at("2026-03-13") }), M({ completedAt: at("2026-03-01") }), M({ due: "2026-03-10T09:30", completedAt: at("2026-03-11") }), M({ completedAt: at("2026-04-10") })], [{ late: 0 }, { late: 3 }, { late: 0 }, { late: 1 }, { late: 31 }]);
  assert.deepStrictEqual([M({ status: "next" }), M({ due: "" }), M({ completedAt: null }), M({ cancelled: true }), M({ deletedAt: 1 }), M({ due: "someday" }), P.metDue(null)], [null, null, null, null, null, null, null]);
  const row = f => (G.DRAWER_SECTIONS.map(x => x(Object.assign({ id: "t", status: "done", due: "2026-03-10", completedAt: at("2026-03-10") }, f))).join("").match(/<div class="sec-row plot-row[^>]*>[^<]*<\/div>/) || [""])[0];
  assert.deepStrictEqual([row({}), row({ completedAt: at("2026-03-12") }), row({ status: "next" })], ['<div class="sec-row plot-row ok" data-plot="0">Completed on time</div>', '<div class="sec-row plot-row late" data-plot="2">Completed late (days after the due date: 2)</div>', ""]);
});
ok("IGU-32 commit chips: newest first, short hash and title, only http(s) links, nothing without commits", () => {
  reset(); const row = commits => G.DRAWER_SECTIONS[G.DRAWER_SECTIONS.length - 2]({ id: "t", commits });
  assert.deepStrictEqual([row(undefined), row([]), row("x"), row([null, {}, { title: "no id" }])], ["", "", "", ""]);
  assert.strictEqual(row([{ id: "a".repeat(40), title: "First <b>", url: "https://x.test/c/a", at: "2026-12-01T10:00:00Z" }, { id: "b".repeat(40), title: "T".repeat(80), url: "javascript:alert(1)" }]),
    '<div class="plcm-dr"><div class="section-t">Commits</div><div class="hstack pl-wrap"><a class="chip plcm-c" href="#" target="_blank" rel="noopener" title=""><code>bbbbbbb</code> ' + "T".repeat(60) + '</a><a class="chip plcm-c" href="https://x.test/c/a" target="_blank" rel="noopener" title="2026-12-01"><code>aaaaaaa</code> First <b></a></div></div>'); // this harness's esc is the identity; IG-37 checks the escaping on the page
});
ok("IGU-33 column actions: the order by due date, priority or title; the points total; the menu and what it leaves out", () => {
  reset(); G.ProjectUI._gh = { ui: () => uiState }; const P = G.Plane, ts = [{ id: "c", title: "Charlie", due: "2027-03-03", priority: 1, points: 3 }, { id: "a", title: "alpha", priority: 4, points: "5" }, { id: "b", title: "Bravo", due: "2027-01-01", priority: 2 }, { id: "d", title: "bravo 2", due: "2027-01-01" }];
  const O = k => P.colOrder(ts, k).map(t => t.id).join("");
  assert.deepStrictEqual([O("title"), O("due"), O("priority"), O("nope"), P.colOrder([], "due"), ts.map(t => t.id).join("")], ["abdc", "bdca", "abcd", "cabd", [], "cabd"]);
  assert.deepStrictEqual([P.colTotal(ts), P.colTotal([]), P.colTotal([{}, { points: "x" }])], [8, 0, 0]);
  const menu = G.BUCKET_MENU[G.BUCKET_MENU.length - 1], v = { id: "v", kind: "kanban", buckets: [{ id: "b1", name: "To-Do" }, { id: "b2", name: "Do<ing" }] };
  const m = menu({ ro: false }, v, v.buckets[0]);
  assert.match(m, /^<div class="plca-menu">/); assert.strictEqual((m.match(/data-act="plca-sort" data-v="b1" data-k="(due|priority|title)"/g) || []).length, 3);
  assert.match(m, /<select class="ctl sm" data-act-change="plca-move" data-v="b1" aria-label="Move all cards to"><option value=""><\/option><option value="b2">Do<ing<\/option><\/select>/); assert.match(m, /data-act="plca-arch-ask" data-v="b1"/); assert.doesNotMatch(m, /data-act="plca-arch"/);
  assert.deepStrictEqual([menu({ ro: true }, v, v.buckets[0]), menu({ ro: false }, Object.assign({}, v, { bucketMode: "filter" }), v.buckets[0])], ["", ""]);
  assert.doesNotMatch(menu({ ro: false }, { id: "v", buckets: [v.buckets[0]] }, v.buckets[0]), /plca-move/);
  uiState.confirm = "plca:b1"; assert.match(menu({ ro: false }, v, v.buckets[0]), /class="btn danger sm" data-act="plca-arch" data-v="b1"/); assert.doesNotMatch(menu({ ro: false }, v, v.buckets[1]), /data-act="plca-arch"/); uiState.confirm = null;
});
ok("IGU-34 more property types: rating and progress stay in range and render; auto-number is the task's number", () => {
  const R = TYPES.rating, Pg = TYPES.progress, N = TYPES.autonumber, f = { id: "f" }, t = v => ({ id: "t", num: 12, cf: { f: v } });
  assert.deepStrictEqual(["3", 7, "0", "", "x", "2,6", -4, null].map(R.parse), [3, 5, null, null, null, 3, null, null]);
  assert.deepStrictEqual(["40", 140, "0", "", "x", "37,4", -4].map(Pg.parse), [40, 100, 0, null, null, 37, 0]);
  assert.deepStrictEqual([R.text(3), R.text(null), Pg.text(0), Pg.text(55), Pg.text(null), R.compare(2, 5) < 0, Pg.compare(90, 10) > 0], ["3", "", "0%", "55%", "", true, true]);
  assert.strictEqual(R.render(t(2), f), '<span class="ptm-rate" role="img" aria-label="2 of 5">★★<i>★★★</i></span>'); assert.deepStrictEqual([R.render(t(null), f), R.render(t(0), f), R.render(t(9), f).includes("★★★★★<i></i>")], ["", "", true]);
  assert.strictEqual(Pg.render(t(37), f), '<span class="ptm-prog"><span class="ptm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="37"><i style="width:37%"></i></span><span class="afd-num">37%</span></span>');
  assert.deepStrictEqual([Pg.render(t(null), f), Pg.render(t(0), f).includes('aria-valuenow="0"'), Pg.render(t(500), f).includes("width:100%")], ["", true, true]);
  assert.deepStrictEqual([N.computed, N.value(t(1)), N.value({}), N.text(12), N.text(null), N.render(t(1), f), N.render({}, f), R.computed, R.inline, Pg.calc], [true, 12, null, "12", "", '<span class="afd-num">12</span>', "", undefined, "number", "number"]);
});
ok("IGU-35 projects that wait for projects: the list, loops refused, the table rows, the settings section", () => {
  reset(); const P = G.Plane, pj = { a: { id: "a", name: "Alpha", priority: 2, lead: "Kim", health: "on", start: "2026-12-01", due: "2026-12-05T10:00" }, b: { id: "b", name: "Bravo", after: ["a", "zz", "b"], priority: 4, health: "bogus" }, c: { id: "c", name: "charlie", after: ["b"], priority: 9 }, d: { id: "d", name: "Gone", deletedAt: 1 }, e: { id: "e", name: "Old", status: "archived" }, f: { id: "f", name: "After gone", after: ["d", "a"], priority: -3 } };
  assert.deepStrictEqual([P.projectAfter(pj.b, pj).map(q => q.id), P.projectAfter(pj.a, pj), P.projectAfter(pj.f, pj).map(q => q.id), P.projectAfter({ id: "x", after: "a" }, pj), P.projectAfter(null, pj)], [["a"], [], ["a"], [], []]);
  assert.deepStrictEqual([P.afterLoops(pj, "a", "b"), P.afterLoops(pj, "a", "c"), P.afterLoops(pj, "a", "a"), P.afterLoops(pj, "c", "a"), P.afterLoops(pj, "b", "f"), P.afterLoops(pj, "a", "nope")], [true, true, true, false, false, false]);
  const loop = { x: { id: "x", after: ["y"] }, y: { id: "y", after: ["x"] }, z: { id: "z" } }; assert.strictEqual(P.afterLoops(loop, "z", "x"), false); // an existing loop elsewhere ends the walk
  assert.deepStrictEqual(P.projectRows(pj, p => ({ pct: p.id === "a" ? 40 : 0 })), [
    { id: "b", name: "Bravo", lead: "", health: "", priority: 4, pct: 0, start: "", due: "", after: ["Alpha"] }, { id: "c", name: "charlie", lead: "", health: "", priority: 4, pct: 0, start: "", due: "", after: ["Bravo"] },
    { id: "a", name: "Alpha", lead: "Kim", health: "on", priority: 2, pct: 40, start: "2026-12-01", due: "2026-12-05", after: [] }, { id: "f", name: "After gone", lead: "", health: "", priority: 0, pct: 0, start: "", due: "", after: ["Alpha"] }]);
  G.S.projects = pj; const was = G.activeProjects; G.activeProjects = () => [pj.a, pj.b, pj.c, pj.f];
  try { const sec = P.psSections[P.psSections.length - 3], a = sec(pj.a), b = sec(pj.b);
    assert.match(a, /^<section class="plpl-ps"><h3>Details<\/h3>/); assert.match(a, /data-k="lead" data-pid="a" value="Kim"/); assert.match(a, /<option value="on" selected>On track<\/option>/); assert.match(a, /<option value="2" selected>/);
    assert.deepStrictEqual((a.match(/<option value="([a-f])">/g) || []), [], "every other project waits for this one, so none is offered");
    assert.match(b, /class="chip plpl-chip">Alpha<button class="icon-btn sm" data-act="plpl-after-del" data-pid="b" data-v="a" aria-label="Stop waiting for Alpha">/); assert.deepStrictEqual((b.match(/<option value="([a-f])">/g) || []), ['<option value="f">']);
    const saved = []; const ps = P._psSave; P._psSave = p => saved.push(p.id);
    try { const act = (name, d, value) => G.ACT[name]({ dataset: d, value });
      act("plpl-set", { pid: "c", k: "lead" }, "  Sam  "); act("plpl-set", { pid: "c", k: "health" }, "off"); act("plpl-set", { pid: "c", k: "health" }, "weird"); act("plpl-set", { pid: "c", k: "priority" }, "7"); act("plpl-set", { pid: "nope", k: "lead" }, "x");
      act("plpl-after-add", { pid: "a" }, "c"); act("plpl-after-add", { pid: "c" }, "a"); act("plpl-after-add", { pid: "c" }, "a"); act("plpl-after-add", { pid: "c" }, ""); act("plpl-after-del", { pid: "c", v: "b" });
      assert.deepStrictEqual([pj.c.lead, pj.c.health, pj.c.priority, pj.a.after, pj.c.after, saved.length], ["Sam", "", 4, undefined, ["a"], 9]);
    } finally { P._psSave = ps; }
  } finally { G.activeProjects = was; G.S.projects = {}; }
});
ok("IGU-36 states per work item type: which states a type uses, the guard, the settings section", () => {
  reset(); const P = G.Plane, sts = [{ id: "a", name: "Todo", group: "unstarted", order: 1 }, { id: "b", name: "Doing", group: "started", order: 2 }, { id: "c", name: "Done", group: "completed", order: 3 }];
  const pr = { id: "p", states: sts, itemTypes: [{ id: "bug", name: "Bug", icon: "B", states: ["c", "a", "gone"] }, { id: "story", name: "Story" }] };
  assert.deepStrictEqual([P.typeAllowsState(pr, "bug", "a"), P.typeAllowsState(pr, "bug", "b"), P.typeAllowsState(pr, "story", "b"), P.typeAllowsState(pr, "epic", "b"), P.typeAllowsState(pr, null, "b"), P.typeAllowsState({ id: "q" }, "bug", "b"), P.typeAllowsState(null, "bug", "b")], [true, false, true, true, true, true, true]);
  assert.deepStrictEqual([P.typeStates(pr, pr.itemTypes[0]), P.typeStates(pr, pr.itemTypes[1])], [["a", "c"], ["a", "b", "c"]]);
  G.S.projects = { p: pr }; const toasts = []; const wasToast = G.toast; G.toast = m => toasts.push(m);
  try { const t = { id: "t", projectId: "p", typeId: "bug", state: "a" };
    assert.deepStrictEqual([P.stateGuard(t, sts[0], sts[1]), P.stateGuard(t, sts[0], sts[2]), P.stateGuard({ id: "u", projectId: "p", typeId: "story", state: "a" }, sts[0], sts[1]), toasts], [false, true, true, ["This type of item doesn't use the state “Doing” in this project."]]);
    const sec = P.psSections[P.psSections.length - 2], h = sec(pr);
    assert.match(h, /^<section class="plts-ps"><h3>States per type<\/h3>/); assert.match(h, /data-plts="bug"[\s\S]*data-v="bug" data-x="a" checked aria-label="Bug uses Todo"[\s\S]*data-v="bug" data-x="b"\s+aria-label="Bug uses Doing"/);
    assert.deepStrictEqual([sec({ id: "q", states: sts }), sec({ id: "q", itemTypes: pr.itemTypes }), sec({ id: "q", states: sts.slice(0, 1), itemTypes: pr.itemTypes })], ["", "", ""]);
    const saved = []; const ps = P._psSave, rf = P.psRefresh; P._psSave = p => saved.push(p.id); P.psRefresh = () => saved.push("refresh");
    try { const act = (v, x, checked) => G.ACT["plts-set"]({ dataset: { pid: "p", v, x }, checked });
      act("bug", "b", true); assert.strictEqual("states" in pr.itemTypes[0], false, "all ticked: the list goes");
      act("story", "b", false); act("story", "c", false); act("story", "a", false); act("nope", "a", false); act("story", "zz", true);
      assert.deepStrictEqual([pr.itemTypes[1].states, saved, toasts[1]], [["a"], ["p", "p", "p", "refresh", "p"], "A type needs at least one state."]);
    } finally { P._psSave = ps; P.psRefresh = rf; }
  } finally { G.toast = wasToast; G.S.projects = {}; }
});
ok("IGU-37 response targets: the state of a task's target, the span text, the settings section and its action", () => {
  reset(); const P = G.Plane, H = 3600e3, now = 1e12, pr = { id: "p", targets: { 4: 8, 2: 0, 1: 48 } }, mk = (o) => Object.assign({ id: "t", projectId: "p", status: "next", priority: 4, createdAt: now - H }, o);
  const st = (t, p = pr) => { const r = P.targetOf(t, p, now); return r ? r.state + ":" + Math.round(r.left / H * 10) / 10 : null; };
  assert.deepStrictEqual([st(mk({})), st(mk({ createdAt: now - 6.5 * H })), st(mk({ createdAt: now - 30 * H })), st(mk({ priority: 2 })), st(mk({ priority: 0 })), st(mk({ priority: 3 })), st(mk({ priority: 1, createdAt: now - 47 * H })), st(mk({ deletedAt: 1 })), st(mk({ cancelled: true })), st(mk({ createdAt: 0 })), st(mk({}), { id: "q" }), st(null), st(mk({}), null)],
    ["ok:7", "soon:1.5", "late:-22", null, null, null, "soon:1", null, null, null, null, null, null]);
  assert.deepStrictEqual([st(mk({ status: "done", completedAt: now - 0.5 * H })), st(mk({ status: "done", createdAt: now - 30 * H, completedAt: now - 20 * H })), st(mk({ status: "done" }))], ["met:7.5", "missed:-2", null]);
  assert.deepStrictEqual([P.spanText(2 * 86400e3 + 3 * H + 59e3, "en"), P.spanText(-(3 * H + 20 * 60e3), "en"), P.spanText(45 * 60e3, "en"), P.spanText(10, "en"), P.spanText(86400e3, "en"), P.spanText(3 * H, "de")], ["2 days 3 hr", "3 hr 20 min", "45 min", "1 min", "1 day", "3 Std."]);
  const sec = P.psSections[P.psSections.length - 1], h = sec(pr);
  assert.match(h, /^<section class="plrt-ps"><h3>Response targets<\/h3>/); assert.match(h, /data-pid="p" data-v="4" value="8" aria-label="Hours for priority /); assert.match(h, /data-v="2" value="" /);
  G.S.projects = { p: pr }; const saved = []; const ps = P._psSave; P._psSave = p => saved.push(p.id);
  try { const act = (v, value, pid = "p") => G.ACT["plrt-set"]({ dataset: { pid, v }, value });
    act("3", "2.5"); act("4", ""); act("1", "99999"); act("9", "4"); act("0", "4"); act("3", "1", "nope");
    assert.deepStrictEqual([pr.targets, saved.length], [{ 1: 8760, 3: 2.5 }, 3]);
    act("1", "0"); act("3", "-4"); assert.strictEqual("targets" in pr, false, "no hours left: the field goes");
  } finally { P._psSave = ps; G.S.projects = {}; }
});
ok("IGU-38 history queries: the words are taken out of a query, a task's change log answers them, the layer joins them", () => {
  const layers = {}; G.Layers = G.Layers || { add: (k, fn) => { layers[k] = fn; } }; const wasAdd = G.Layers.add; G.Layers.add = (k, fn) => { layers[k] = fn; };
  G.scheduleRender = G.scheduleRender || (() => {}); delete require.cache[require.resolve("../js/plane/history-query.js")]; require("../js/plane/history-query.js"); G.Layers.add = wasAdd;
  const P = G.Plane, now = Date.parse("2026-12-20T12:00:00"), D = 86400e3;
  assert.deepStrictEqual(P.historyTerms('p1 was:state=Review  changed:due CHANGED:State>7d was:assignee="Dana K" #tag changed:x<2026-12-01 was:project=Alpha'), { rest: "p1 #tag", terms: [{ kind: "was", field: "state", op: "=", value: "Review" }, { kind: "changed", field: "due", op: "", value: "" }, { kind: "changed", field: "state", op: ">", value: "7d" }, { kind: "was", field: "assignee", op: "=", value: "Dana K" }, { kind: "changed", field: "x", op: "<", value: "2026-12-01" }, { kind: "was", field: "projectid", op: "=", value: "Alpha" }] });
  assert.deepStrictEqual([P.historyTerms("was:state"), P.historyTerms("was:state>x changed:due=3 nowas:state=x changed:"), P.historyTerms(null)], [{ rest: "was:state", terms: [] }, { rest: "was:state>x changed:due=3 nowas:state=x changed:", terms: [] }, { rest: "", terms: [] }]);
  const t = { id: "t", state: "s1", tags: ["Now"], assignee: "Lee", activity: [{ at: now - 10 * D, field: "state", from: "Todo", to: "Review" }, { at: now - 2 * D, field: "state", from: "Review", to: "Done" }, { at: now - 3 * D, field: "tags", from: ["Old", "x"], to: ["Now"] }, null, { at: now - D, field: "assignee", from: null, to: "Lee" }] };
  const m = (kind, field, op, value, task = t) => P.historyMatch(task, { kind, field, op: op || "", value: value || "" }, now);
  assert.deepStrictEqual([m("was", "state", "=", "review"), m("was", "state", "=", "TODO"), m("was", "state", "=", "s1"), m("was", "state", "=", "Blocked"), m("was", "tags", "=", "old"), m("was", "tags", "=", "now"), m("was", "assignee", "=", "lee"), m("was", "assignee", "=", ""), m("was", "due", "=", "x")], [true, true, true, false, true, true, true, false, false]);
  assert.deepStrictEqual([m("changed", "state"), m("changed", "due"), m("changed", "state", ">", "7d"), m("changed", "state", ">", "1d"), m("changed", "state", "<", "7d"), m("changed", "state", ">", "2026-12-18"), m("changed", "state", ">", "2026-12-19"), m("changed", "state", "<", "2026-12-11"), m("changed", "state", ">", "soon"), m("changed", "state", null, null, { id: "u" })], [true, false, true, false, true, true, false, true, false, false]);
  const inner = a => ({ q: a[0], test: x => a[0] !== "never" && !!x, errors: a[0] === "bad(" ? ["syntax"] : [], parts: a[0].includes(",") ? [{ query: "a", test: () => true }] : undefined }), run = q => layers["filter:compile"]([q, { o: 1 }], inner);
  assert.strictEqual(layers["filter:search"], layers["filter:compile"]);
  assert.deepStrictEqual([run("p1").q, run("p1 was:state=Review").q, run("was:state=Review").test(t), run("was:state=Blocked").test(t), run("never was:state=Review").test(t), run("bad( changed:state>soon").errors, run("was:state=Review").parts !== undefined, run("a, b was:state=Blocked").parts[0].test(t), run("a, b was:state=Review").parts[0].test(t)], ["p1", "p1", true, false, false, ["syntax", "changed:state>soon"], false, false, true]);
});
ok("IGU-39 image pins: the point of a click in percent, adding a comment, the limits", () => {
  reset(); const P = G.Plane, rect = { left: 100, top: 50, width: 400, height: 200 };
  assert.deepStrictEqual([P.pinAt(rect, 200, 150), P.pinAt(rect, 100, 50), P.pinAt(rect, 500, 250), P.pinAt(rect, 0, 999), P.pinAt(rect, 233.3, 77.7), P.pinAt({ left: 0, top: 0, width: 0, height: 0 }, 5, 5)], [{ x: 25, y: 50 }, { x: 0, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 33.3, y: 13.9 }, { x: 100, y: 100 }]);
  const a = { id: "a", name: "p.png" };
  assert.deepStrictEqual(P.addPin(a, { id: "1", x: 25.04, y: "50", text: "  Look here  ", at: 5, by: "Kim" }), { id: "1", x: 25, y: 50, text: "Look here", at: 5, by: "Kim" });
  assert.deepStrictEqual([P.addPin(a, { id: "2", x: 1, y: 1, text: "   " }), P.addPin(a, { id: "3", x: -5, y: 500, text: "x".repeat(600), at: 6 }).text.length, a.pins.length, a.pins[1].x, a.pins[1].y, a.pins[1].by], [null, 500, 2, 0, 100, ""]);
  const full = { pins: Array.from({ length: 50 }, (_, i) => ({ id: "p" + i })) }; assert.deepStrictEqual([P.addPin(full, { id: "z", x: 1, y: 1, text: "one more" }), full.pins.length, P.addPin({ pins: "bad" }, { id: "q", x: 1, y: 1, text: "ok", at: 1 }).id], [null, 50, "q"]);
});
ok("IGU-40 a page with its sub-pages as one copy: the pages taken, the one document, images and limits", () => {
  const pages = { r: { id: "r", title: "Root", body: "Intro\n# A" }, a: { id: "a", title: "  Kid   one ", parentId: "r", body: "![pic](attachment:x) and ![two](attachment:y)" }, a1: { id: "a1", title: "Deep", parentId: "a", body: "###### six" }, h: { id: "h", title: "Hidden", parentId: "r", hidden: true }, h1: { id: "h1", title: "Under hidden", parentId: "h" }, o: { id: "o", title: "Other", parentId: "r", workspaceId: "w2" }, loop: { id: "loop", title: "Loop", parentId: "a1" } };
  const kids = id => Object.values(pages).filter(p => p.parentId === id).concat(id === "loop" ? [pages.r] : []);
  G.DocsPublish = { kinds: {}, pageDoc: id => { const p = pages[id]; let n = 0; const images = {}; const md = String(p.body || "").replace(/!\[([^\]]*)\]\(attachment:(\w+)\)/g, (m, alt, k) => { const key = "img:" + (++n); images[key] = "data:" + k; return `![${alt}](${key})`; }); return { md, images }; } };
  G.DX = { page: id => pages[id] || null, titleOf: p => String(p.title || "").trim() || "Untitled" }; G.AFP = { _h: { children: id => kids(id) } };
  delete require.cache[require.resolve("../js/notes/docs-publish-tree.js")]; require("../js/notes/docs-publish-tree.js"); const W = G.DocsPublish;
  assert.deepStrictEqual(W.treeParts("r").map(x => x.id + x.depth), ["r0", "a1", "a12", "loop3"]); assert.deepStrictEqual([W.treeParts("nope"), W.treeParts("h").map(x => x.id)], [[], ["h", "h1"]]);
  assert.strictEqual(W.treeMarkdown([{ title: "T", depth: 0, md: "x\n# H\n```\n# code\n```\n~~~\n## c2\n~~~\n#nospace\n###### deep" }, { title: "Far\ndown", depth: 9, md: "" }]), "[[toc]]\n\n# T\n\nx\n## H\n```\n# code\n```\n~~~\n## c2\n~~~\n#nospace\n###### deep\n\n###### Far down\n\n\n");
  const d = W.kinds.tree("r");
  assert.deepStrictEqual([d.kind, d.title, d.count, Object.keys(d.doc.images), d.doc.images["img:t2"]], ["page", "Root", 4, ["img:t1", "img:t2"], "data:y"]);
  assert.strictEqual(d.doc.md, "[[toc]]\n\n# Root\n\nIntro\n## A\n\n## Kid one\n\n![pic](img:t1) and ![two](img:t2)\n\n### Deep\n\n###### six\n\n#### Loop\n\n\n"); assert.strictEqual(W.kinds.tree("nope"), null);
  pages.big = { id: "big", title: "Big", body: "x".repeat(1024 * 1024) }; pages.big2 = { id: "big2", title: "Big 2", parentId: "big", body: "y".repeat(1024 * 1024) }; pages.big3 = { id: "big3", title: "Small after", parentId: "big", body: "z" };
  assert.strictEqual(W.kinds.tree("big").count, 1, "a page that would take the text past the limit ends the copy");
});
ok("IGU-41 a verified page: the state on a day, the day a check holds until, the pages due", () => {
  const pages = [{ id: "a", verified: { by: "Kim", at: 1, until: "2027-03-10" } }, { id: "b", verified: { until: "2027-03-09" } }, { id: "c" }, { id: "d", verified: null }, { id: "e", verified: { until: "soon" } }, { id: "f", verified: { until: "2026-12-31" } }];
  const head = [], more = []; G.AFP = { headExtras: head, moreItems: more, pages: () => pages, get: id => pages.find(p => p.id === id) };
  const E = require("../js/core/engine.js"); G.addDays = G.addDays || (E.Engine || E).addDays; G.today = () => "2027-03-10"; G.fmtDate = s => "<" + s + ">"; G.addStyle = G.addStyle || (() => {});
  delete require.cache[require.resolve("../js/notes/page-verify.js")]; require("../js/notes/page-verify.js"); const A = G.AFP;
  assert.deepStrictEqual(pages.map(p => A.verifyState(p, "2027-03-10")), ["ok", "due", "", "", "", "due"]); assert.strictEqual(A.verifyState(null, "2027-03-10"), "");
  assert.deepStrictEqual([A.verifyUntil("2027-03-10", 90), A.verifyUntil("2027-12-31", 1), A.verifyUntil("2028-02-28", 2), A.verifyUntil("2027-03-10", -1)], ["2027-06-08", "2028-01-01", "2028-03-01", "2027-03-09"]);
  assert.deepStrictEqual([A.reviewDue().map(p => p.id), A.reviewDue("2026-01-01").length], [["b", "f"], 0]);
  const chip = p => String(head[0](p, "pages"));
  assert.ok(/pgv-ok/.test(chip(pages[0])) && /Verified by Kim until (<|&lt;)2027-03-10(>|&gt;)/.test(chip(pages[0])), chip(pages[0])); assert.ok(/pgv-due/.test(chip(pages[1])) && /Review due/.test(chip(pages[1])));
  assert.deepStrictEqual([chip(pages[2]), String(head[0](pages[0], "tasks")), more[0]({ deletedAt: 5 }, () => "x"), more[0]({}, a => a)], ["", "", "", "pgv-open"]);
});
ok("IGU-42 the card of a linked page: title, icon, the pages above it, the start of its text", () => {
  const pages = { a: { id: "a", title: "Top" }, b: { id: "b", title: "Mid", parentId: "a" }, c: { id: "c", title: "Leaf", icon: "🌿", parentId: "b", body: "  One\n\n two   three " }, d: { id: "d", title: "Long", body: "word ".repeat(100) }, e: { id: "e", title: "Empty" } };
  const anc = p => { const out = []; let c = p; while (c && c.parentId) { c = pages[c.parentId]; if (c) out.unshift(c); } return out; };
  G.AFP = { test: {}, get: id => pages[id], _h: { plain: md => String(md || ""), titleOf: p => p.title, ancestors: anc, iconH: i => i } }; G.Zettel = { on: () => false };
  const D = G.document, had = D.addEventListener; D.addEventListener = D.addEventListener || (() => {});
  delete require.cache[require.resolve("../js/notes/page-hover.js")]; require("../js/notes/page-hover.js"); if (!had) delete D.addEventListener;
  const A = G.AFP;
  assert.deepStrictEqual(A.hoverCard(pages.c), { title: "Leaf", icon: "🌿", path: ["Top", "Mid"], text: "One two three" });
  const long = A.hoverCard(pages.d); assert.deepStrictEqual([long.text.length, long.text.endsWith("word…"), long.path, long.icon], [320, true, [], ""]);
  assert.deepStrictEqual(A.hoverCard(pages.e), { title: "Empty", icon: "", path: [], text: "" });
});
ok("IGU-43 search scope: words on one line or in one section, a page's subtree, a folder; the query table", () => {
  const Q = require("../js/notes/search-query.js").SearchQuery, NOW = { now: new Date() }; G.SearchQuery = Q;
  const doc0 = G.document; G.document = undefined; // the file stops after its pure part where there is no document
  try { delete require.cache[require.resolve("../js/notes/search-scope.js")]; require("../js/notes/search-scope.js"); } finally { G.document = doc0; }
  const X = Q.scope;
  assert.deepStrictEqual(X.wordsOf("  Budget   APPROVED "), ["budget", "approved"]);
  const text = "The budget was discussed.\nNothing approved yet.\nBudget finally Approved in May.";
  assert.deepStrictEqual([X.sameLine(text, ["budget", "approved"]), X.sameLine(text, ["budget", "nothing"]), X.sameLine(text, []), X.sameLine("", ["a"])], [true, false, false, false]);
  const md = "intro budget\n# One\nbudget here\n```\n# not a heading approved\n```\n## Two\napproved there\n# Three\nalpha\nbeta";
  assert.deepStrictEqual([X.sameSection(md, ["budget", "approved"]), X.sameSection(md, ["budget", "there"]), X.sameSection(md, ["alpha", "beta"]), X.sameSection(md, ["intro", "here"]), X.sameSection(md, ["two", "approved"]), X.sameSection(md, [])], [true, false, true, false, true, false]);
  const pages = { a: { id: "a", title: "Team Handbook" }, b: { id: "b", title: "Leave", parentId: "a" }, c: { id: "c", title: "Forms", parentId: "b" }, d: { id: "d", title: "Elsewhere" }, l1: { id: "l1", title: "L1", parentId: "l2" }, l2: { id: "l2", title: "L2", parentId: "l1" } };
  const folders = [{ id: "f1", title: "Projects", members: ["f2"] }, { id: "f2", title: "Alpha", parentId: "f1", members: ["d"] }];
  const o = { get: id => pages[id], title: p => p.title, folders: () => folders }, u = (id, v) => X.under(pages[id], v, o);
  assert.deepStrictEqual([u("c", "team handbook"), u("a", "Team Handbook"), u("c", "leave"), u("c", "B"), u("d", "team handbook"), u("c", "team"), u("c", ""), X.under(null, "x", o)], [true, true, true, true, false, false, false, false]);
  assert.deepStrictEqual([u("d", "alpha"), u("d", "projects"), u("d", "f1"), u("c", "projects"), u("l1", "nothing"), u("l1", "l2")], [true, true, true, false, false, true]);
  const doc = { kind: "page", title: "T", text: "under:x plain", id: "p1" }; assert.strictEqual(Q.compile("under:x", NOW).test(doc), true, "an unregistered key is a plain word, as before");
  Q.more.under = v => d => d.id === v; Q.FIELDS.push("under");
  try {
    assert.deepStrictEqual([Q.compile("under:p1", NOW).test(doc), Q.compile("under:zz", NOW).test(doc), Q.compile("-under:zz plain", NOW).test(doc), Q.compile('under:"p1"', NOW).test(doc), Q.compile("under:p1", NOW).needsAdvanced], [true, false, true, true, true]);
  } finally { delete Q.more.under; Q.FIELDS.pop(); }
});
ok("IGU-44 status chips and decision lines: writing, reading, the decisions of a text; the published form", () => {
  const reg = { inl: [], blk: [], slash: [] }, more = [];
  G.AFP = { moreItems: more, _h: { descendants: () => [] }, get: () => null, pages: () => [] }; G.AFE = { registerInline: x => reg.inl.push(x), registerBlock: x => reg.blk.push(x), registerSlash: x => reg.slash.push(x) };
  G.addStyle = G.addStyle || (() => {});
  delete require.cache[require.resolve("../js/notes/page-marks.js")]; require("../js/notes/page-marks.js"); const M = G.AFP.marks;
  assert.deepStrictEqual([M.statusMd("green", " On  track "), M.statusMd("teal", "x"), M.statusMd("red", "a|b (c) [d]\ne"), M.statusMd("red", " | "), M.statusMd("blue", "y".repeat(90)).length], ["@status(green|On track)", "@status(gray|x)", "@status(red|a b c d e)", "", "@status(blue|".length + 61]);
  assert.deepStrictEqual([M.decisionMd("open", "2026-01-02", "Ship it"), M.decisionMd("decided", "2026-01-02", "Ship [it] | now"), M.decisionMd("dropped", "soon", "No"), M.decisionMd("maybe", "", "Hm"), M.decisionMd("open", "", "  ")], ["[[decision:open||Ship it]]", "[[decision:decided|2026-01-02|Ship it now]]", "[[decision:dropped||No]]", "[[decision:open||Hm]]", ""]);
  assert.deepStrictEqual([M.decisionOf("  [[decision:decided|2026-01-02|Ship it]] "), M.decisionOf("[[decision:open||x]] tail"), M.decisionOf("[[decision:later||x]]"), M.decisionOf(null)], [{ state: "decided", date: "2026-01-02", text: "Ship it" }, null, null, null]);
  const md = "a\n[[decision:open||One]]\n```\n[[decision:open||in code]]\n```\n~~~\n[[decision:open||tilde]]\n~~~\ntext [[decision:open||inline]]\n[[decision:dropped|2026-02-03|Two]]";
  assert.deepStrictEqual(M.decisionsIn(md).map(d => d.state + ":" + d.text + ":" + d.date), ["open:One:", "dropped:Two:2026-02-03"]); assert.deepStrictEqual(M.decisionsIn(""), []);
  const inl = reg.inl[0], hit = s => { inl.re.lastIndex = 0; return inl.re.exec(s); };
  assert.deepStrictEqual([reg.inl.length, reg.blk[0].id, reg.slash.map(x => x.id), inl.has], [1, "decision", ["pgm-status", "pgm-decision"], "@status("]);
  assert.ok(hit("x @status(green|On track) y") && !hit("@status(GREEN|x)") && !hit("@status(green|a|b)") && !hit("@status(green|)") && !hit("@status(green|a\nb)"));
  assert.strictEqual(inl.html(hit("@status(teal|<b>)"), s => s.replace(/</g, "&lt;")), '<span class="pgm-chip pgm-gray">&lt;b></span>');
  assert.ok(reg.blk[0].line.test(M.decisionMd("decided", "2026-01-02", "x")) && !reg.blk[0].line.test("see [[decision:open||x]]"));
  const R = require("../lib/doc-render.js"), render = (R.TrellisDocRender || R).render;
  assert.strictEqual(render("Is @status(green|On <b>track</b>) and @status(red|a|b)", {}), "<p>Is <mark>On &lt;b&gt;track&lt;/b&gt;</mark> and @status(red|a|b)</p>");
});
ok("IGU-45 archive a page: what an archive changes, what a restore brings back, the list of archived pages", () => {
  const db = {}, mk = (id, o) => (db[id] = Object.assign({ id, title: id }, o)), more = [], head = [];
  mk("a", {}); mk("a1", { parentId: "a" }); mk("a2", { parentId: "a1" }); mk("a3", { parentId: "a", deletedAt: 5 }); mk("a4", { parentId: "a", archivedAt: 7, archivedWith: null }); mk("b", {});
  const kids = id => Object.values(db).filter(p => p.parentId === id).flatMap(p => [p].concat(kids(p.id)));
  G.AFP = { moreItems: more, headExtras: head, _h: { descendants: kids }, get: id => db[id], update: (id, patch) => Object.assign(db[id], patch), titleOf: p => p.title,
    pages: (o = {}) => Object.values(db).filter(p => !p.deletedAt && (!p.archivedAt || o.archived)) };
  G.addStyle = G.addStyle || (() => {});
  delete require.cache[require.resolve("../js/notes/page-archive.js")]; require("../js/notes/page-archive.js"); const A = G.AFP;
  assert.deepStrictEqual(A.archiveSet(db.a, kids("a"), 100), [{ id: "a", patch: { archivedAt: 100, archivedWith: null } }, { id: "a1", patch: { archivedAt: 100, archivedWith: "a" } }, { id: "a2", patch: { archivedAt: 100, archivedWith: "a" } }]);
  assert.deepStrictEqual([A.archiveSet(null, [], 1), A.archiveSet(db.a3, [], 1), A.archiveSet(db.a4, [], 1)], [[], [], []]);
  assert.strictEqual(A.archive("a"), 3); assert.strictEqual(A.archive("a"), 0); assert.strictEqual(A.archive("nope"), 0);
  assert.deepStrictEqual([db.a.archivedWith, db.a1.archivedWith, db.a2.archivedWith, db.a3.archivedAt, db.a4.archivedAt, db.b.archivedAt], [null, "a", "a", undefined, 7, undefined]);
  assert.deepStrictEqual(A.archived().map(p => p.id), ["a", "a4"]); assert.deepStrictEqual(A.pages().map(p => p.id), ["b"]);
  assert.strictEqual(A.unarchive("a"), 3); assert.strictEqual(A.unarchive("a"), 0);
  assert.deepStrictEqual([db.a.archivedAt, db.a1.archivedAt, db.a2.archivedWith, db.a1.parentId, db.a4.archivedAt, db.a3.deletedAt], [null, null, null, "a", 7, 5]);
  assert.deepStrictEqual(A.archived().map(p => p.id), ["a4"]);
  const b = (act, icon, label) => `<button data-act="${act}" data-v="x">${label}</button>`;
  assert.ok(/pga-archive/.test(more[0](db.b, b)) && /pga-list/.test(more[0](db.b, b)) && /pga-restore/.test(more[0](db.a4, b)) && more[0](db.a3, b) === "");
  assert.ok(/data-v="a4"/.test(String(head[0](db.a4, "pages"))) && String(head[0](db.b, "pages")) === "" && String(head[0](db.a4, "task")) === "");
});
ok("IGU-46 table options outside the editor: a published page draws them from fixed class names; exports keep the widths", () => {
  const R = require("../lib/doc-render.js"), render = (R.TrellisDocRender || R).render, M = require("../lib/docmodel.js"), model = (M.TrellisDocModel || M).fromMarkdown;
  const t = "| Name | Qty |\n| --- | --- |\n| <!-- bg:yellow --> apple | 9 |";
  assert.strictEqual(render("<!-- trellis:table widths=120,80 opts=hcol,num -->\n" + t, {}), '<div class="tw"><table class="hc nm"><thead><tr><th>Name</th><th>Qty</th></tr></thead><tbody><tr><td> apple</td><td>9</td></tr></tbody></table></div>');
  assert.ok(/<table class="nm">/.test(render("<!-- trellis:table opts=num -->\n" + t, {})) && /<table><thead>/.test(render("<!-- trellis:table widths=120,80 -->\n" + t, {})) && /<table><thead>/.test(render(t, {})));
  const bad = render('<!-- trellis:table opts=hcol" onmouseover="x,NUM,evil -->\n' + t, {});
  assert.ok(/<table class="hc">/.test(bad) && !/onmouseover|evil/.test(bad), "only the two known options become class names: " + bad.slice(0, 60));
  const find = (n, f) => (n && typeof n === "object" ? (f(n) ? [n] : []).concat(Object.values(n).flatMap(x => find(x, f))) : []);
  const widthsOf = md => JSON.stringify(find(model(md), n => Array.isArray(n.widths)).map(n => n.widths));
  assert.strictEqual(widthsOf("<!-- trellis:table widths=120,80 opts=hcol,num -->\n" + t), widthsOf("<!-- trellis:table widths=120,80 -->\n" + t));
  assert.ok(/120/.test(widthsOf("<!-- trellis:table widths=120,80 opts=num -->\n" + t)), "the export model still reads the widths: " + widthsOf("<!-- trellis:table widths=120,80 opts=num -->\n" + t));
  assert.ok(!/bg:yellow|trellis:table/.test(JSON.stringify(model("<!-- trellis:table opts=num -->\n" + t))), "neither comment reaches an exported document");
});
ok("IGU-47 note imports: MD5 against Node's, Evernote times and to-do marks, ENML to HTML, a Keep note as a page", () => {
  G.IOP = { _h: {} }; G.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); // as js/core/core.js escapes
  delete require.cache[require.resolve("../js/io/notes-import.js")]; require("../js/io/notes-import.js"); const N = G.IOP.notes, crypto = require("node:crypto");
  const node = b => crypto.createHash("md5").update(b).digest("hex");
  [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 70001].forEach(n => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 131 + n) & 255; assert.strictEqual(N.md5(b), node(b), "md5 of " + n + " bytes"); });
  assert.strictEqual(N.md5(new TextEncoder().encode("abc")), "900150983cd24fb0d6963f7d28e17f72");
  assert.deepStrictEqual([N.when("20240102T030405Z"), N.when(" 19991231T235959Z "), N.when("2024-01-02"), N.when(null)], [Date.UTC(2024, 0, 2, 3, 4, 5), Date.UTC(1999, 11, 31, 23, 59, 59), 0, 0]);
  assert.strictEqual(N.todoMd("☑ done\n- ☐ open\n  * ☐ deep\ntext ☐ inside\n☐"), "- [x] done\n- [ ] open\n  - [ ] deep\ntext ☐ inside\n- [ ] ");
  const res = [{ hash: "a".repeat(32), url: "data:image/png;base64,AA==", name: 'm"ap.png', mime: "image/png" }, { hash: "b".repeat(32), url: "", name: "", mime: "application/pdf" }, { hash: "c".repeat(32), url: "data:image/gif;base64,BB==", name: "late.gif", mime: "image/gif" }];
  const h = N.enmlHtml(`<?xml version="1.0"?><!DOCTYPE en-note SYSTEM "x"><en-note><en-todo checked="true"/>A<en-todo></en-todo>B<en-media hash="${"B".repeat(32)}" type="application/pdf"/><en-media type="image/png" hash="${"a".repeat(32)}"></en-media><en-media hash="${"f".repeat(32)}"/><en-media/><en-crypt cipher="AES">QUJD</en-crypt></en-note>`, res);
  assert.strictEqual(h, '<div>☑ A☐ B<p>📎 application/pdf</p><img src="data:image/png;base64,AA==" alt="m&quot;ap.png"><img src="data:image/gif;base64,BB==" alt="late.gif"><p><em>(Encrypted text: decrypt it in Evernote and export again.)</em></p></div>');
  const K = { title: " Shopping ", textContent: "a\r\nb", listContent: [{ text: "Milk\nfat", isChecked: true }, { text: "Eggs" }, null], labels: [{ name: " home " }, { name: "" }, 7], isArchived: true, createdTimestampUsec: "1700000000000000", userEditedTimestampUsec: 5,
    attachments: [{ filePath: "p.png" }, {}], annotations: [{ url: "https://e.example/a(b)", title: "T [1]\nx" }, { url: "javascript:alert(1)", title: "bad" }, { url: "http://e.example/c" }] };
  assert.deepStrictEqual(N.keepNote(K), { title: "Shopping", body: "a\nb\n\n- [x] Milk fat\n- [ ] Eggs\n- [ ] \n\n- [T  1  x](https://e.example/a%28b%29)\n- [http://e.example/c](http://e.example/c)", tags: ["home"], created: 1700000000000, archived: true, files: ["p.png"] });
  assert.deepStrictEqual([N.keepNote(Object.assign({}, K, { isTrashed: true })), N.keepNote({ title: "x" }), N.keepNote({ textContent: "", isTrashed: false }), N.keepNote([]), N.keepNote(null)], [null, null, null, null, null]);
  assert.deepStrictEqual([N.keepNote({ textContent: "First line\nmore", isTrashed: false }).title, N.keepNote({ listContent: [{ text: "Only item" }], isTrashed: false }).title, N.keepNote({ textContent: "", attachments: [{ filePath: "a.jpg" }], userEditedTimestampUsec: 1 }).title], ["First line", "Only item", "Google Keep"]);
  assert.ok(N.isKeepNote(K) && !N.isKeepNote({ name: "package", version: "1" }) && !N.isKeepNote("x"));
});
ok("IGU-48 a page's Markdown cut into slides: rules, top headings, code blocks, the outline line", () => {
  const more = []; G.AFP = { moreItems: more, get: () => null, titleOf: p => p.title }; G.addStyle = G.addStyle || (() => {});
  delete require.cache[require.resolve("../js/notes/page-present.js")]; require("../js/notes/page-present.js"); const S = G.AFP.slidesOf;
  assert.deepStrictEqual(S("intro\n\n# One\na\n\n## Sub\nb\n\n### Deep\nc\n\n# Two\nd"), ["intro", "# One\na", "## Sub\nb\n\n### Deep\nc", "# Two\nd"]);
  assert.deepStrictEqual(S("## A\na\n### A1\nb\n## B\nc"), ["## A\na\n### A1\nb", "## B\nc"], "the highest level used cuts; the one below it only under level 1");
  assert.deepStrictEqual(S("one\n\n---\n\ntwo\n***\nthree\n\n___\n"), ["one", "two", "three"], "a rule cuts and is dropped");
  assert.deepStrictEqual(S("# A\n```\n# not a heading\n---\n```\nafter\n~~~\n# nor this\n~~~\n# B"), ["# A\n```\n# not a heading\n---\n```\nafter\n~~~\n# nor this\n~~~", "# B"]);
  assert.deepStrictEqual(S("[[toc]]\n\n# A\n| a | b |\n| --- | --- |\n| 1 | 2 |\n#tag is no heading\n\r\n# B"), ["# A\n| a | b |\n| --- | --- |\n| 1 | 2 |\n#tag is no heading", "# B"]);
  assert.deepStrictEqual([S(""), S(null), S("\n\n---\n\n"), S("just text")], [[], [], [], ["just text"]]);
  assert.strictEqual(S(Array.from({ length: 700 }, (_, i) => "# " + i).join("\n")).length, 500);
  assert.ok(/pgp-open/.test(more[0]({ id: "p" }, (act, icon, label) => act + icon + label)) && more[0]({ id: "p", deletedAt: 1 }, () => "x") === "");
});
ok("IGU-49 button lines: writing and reading; what a click does; exports leave the line out", () => {
  const reg = { blk: [], slash: [] }, calls = [], pages = { p1: { id: "p1", title: "Plan" }, t1: { id: "t1", title: "Meeting" }, gone: { id: "gone", deletedAt: 1 }, bin: { id: "bin", deletedAt: 1 } };
  G.AFP = { marks: { stOf: () => null }, get: id => pages[id] || null, titleOf: p => p.title, update: (id, patch) => { calls.push(["update", id, patch]); Object.assign(pages[id], patch); }, pageStatuses: { draft: () => "Draft", progress: () => "In progress", ready: () => "Ready" } };
  G.AFE = { registerBlock: x => reg.blk.push(x), registerSlash: x => reg.slash.push(x) }; G.addStyle = G.addStyle || (() => {});
  G.document = G.document || { activeElement: null };
  const was = { S: G.S, toast: G.toast, render: G.render, createTask: G.createTask, openDrawer: G.openDrawer, NoteTemplates: G.NoteTemplates };
  G.S = { projects: { pr1: { id: "pr1", name: "Work" }, old: { id: "old", deletedAt: 1 } } }; G.toast = m => calls.push(["toast", m]); G.render = () => calls.push(["render"]);
  G.createTask = f => { calls.push(["task", f.projectId]); return { id: "k1" }; }; G.openDrawer = id => calls.push(["drawer", id]);
  G.NoteTemplates = { newFromTemplate: (tid, o) => { calls.push(["tpl", tid, o.parentId, o.title]); return { id: "n1" }; } };
  try {
    delete require.cache[require.resolve("../js/notes/page-buttons.js")]; require("../js/notes/page-buttons.js"); const B = G.AFP.buttons;
    assert.deepStrictEqual([B.buttonMd("status", "ready", " Mark  ready "), B.buttonMd("page", "t|1", "New [meeting]\nnote"), B.buttonMd("task", "pr1", ""), B.buttonMd("delete", "x", "y"), B.buttonMd("status", "", "Clear")], ["[[button:status|ready|Mark ready]]", "[[button:page|t1|New [meeting note]]", "", "", "[[button:status||Clear]]"]);
    assert.deepStrictEqual([B.buttonOf(" [[button:task|pr1|Add a bug]] "), B.buttonOf("[[button:status||Clear | it]]"), B.buttonOf("[[button:run|x|y]]"), B.buttonOf("[[button:page|t1|x]] tail"), B.buttonOf(null)], [{ kind: "task", target: "pr1", label: "Add a bug" }, { kind: "status", target: "", label: "Clear | it" }, null, null, null]);
    assert.ok(reg.blk[0].id === "button" && reg.blk[0].line.test("[[button:page|t1|New]]") && !reg.blk[0].line.test("text [[button:page|t1|New]]") && reg.slash[0].id === "pgb-button");
    const run = (kind, target, pid) => { calls.length = 0; return [B.run({ kind, target, label: "x" }, pid || "p1"), calls.map(c => c[0]).join(",")]; };
    assert.deepStrictEqual(run("page", "t1"), ["page:n1", "tpl"]); assert.deepStrictEqual(calls[0], ["tpl", "t1", "p1", "Meeting"]);
    assert.deepStrictEqual(run("task", "pr1"), ["task:k1", "task,drawer"]);
    assert.deepStrictEqual(run("status", "ready"), ["status:ready", "update,render,toast"]); assert.strictEqual(pages.p1.pstatus, "ready");
    assert.deepStrictEqual(run("status", ""), ["status:", "update,render,toast"]); assert.strictEqual(pages.p1.pstatus, null);
    assert.deepStrictEqual([run("page", "gone"), run("page", "nope"), run("task", "old"), run("task", "constructor"), run("status", "shipped")], Array(5).fill(["", "toast"]), "a target that is gone or unknown: a notice, nothing else");
    assert.deepStrictEqual([run("status", "ready", "bin"), run("status", "ready", "nope")], [["", ""], ["", ""]], "a page in the Trash or a missing page: nothing");
    const edit = reg.blk[0].render("[[button:status|ready|<b>Go</b>]]", "edit"), read = reg.blk[0].render("[[button:task|old|Go]]", "read");
    assert.ok(/data-act="pgb-run"/.test(edit) && /data-act="pgb-edit"/.test(edit) && /&lt;b&gt;Go&lt;\/b&gt;/.test(edit) && !/<b>Go/.test(edit), "the label is drawn as text");
    assert.ok(/data-act="pgb-run"/.test(read) && !/pgb-edit/.test(read) && /title="/.test(read) && !/primary/.test(read), "read mode has no Edit; a button whose target is gone is marked");
    const M = require("../lib/docmodel.js"), doc = (M.TrellisDocModel || M).fromMarkdown("Before\n\n[[button:status|ready|Go]]\n\nAfter");
    assert.ok(!/button:/.test(JSON.stringify(doc)) && /Before/.test(JSON.stringify(doc)) && /After/.test(JSON.stringify(doc)), "an export leaves the button line out");
  } finally { Object.assign(G, was); }
});
ok("IGU-50 JSON Canvas: a board out and back; colours, sides, arrowheads; what is refused or left out", () => {
  const E = require("../lib/edgeless-model.js"), M = E.TrellisEdgeless || E.default || E; const wasM = G.TrellisEdgeless; G.TrellisEdgeless = M; G.AFP = {};
  try {
    delete require.cache[require.resolve("../js/io/json-canvas.js")]; require("../js/io/json-canvas.js"); const C = G.AFP.jsonCanvas;
    let z = null; const k = () => (z = M.keyBetween(z, null));
    const els = [
      { id: "fr", type: "frame", x: 0, y: 0, w: 800, h: 600, z: k(), title: "Plan" },
      { id: "a", type: "shape", kind: "rect", x: 10.4, y: 20.6, w: 100, h: 50, z: k(), text: "Start", style: { fill: "green" } },
      { id: "b", type: "sticky", x: 300, y: 20, w: 120, h: 120, z: k(), text: "Idea", style: { fill: "yellow" } },
      { id: "n", type: "note", x: 10, y: 200, w: 300, h: 160, z: k(), md: "# Note\n\n- one" },
      { id: "card", type: "embed", x: 400, y: 200, w: 300, h: 120, z: k(), doc: "p1" },
      { id: "pen", type: "stroke", tool: "pen", x: 5, y: 5, w: 10, h: 10, z: k(), pts: [0, 0, 10, 10] },
      { id: "c1", type: "connector", from: { id: "a", a: [1, 0.5] }, to: { id: "b", a: "auto" }, z: k(), text: "then", style: { stroke: "#abc" } },
      { id: "c2", type: "connector", from: { id: "b", a: [0.5, 1] }, to: { id: "n", a: [0.1, 0.5] }, sa: "triangle", ea: "none", z: k() },
      { id: "c3", type: "connector", from: { id: "a" }, to: { x: 900, y: 900 }, z: k() },
    ];
    assert.strictEqual(M.validateBoard(els), null, "the sample board is valid");
    const out = C.toCanvas(els.slice().reverse(), { title: id => (id === "p1" ? "Road/map: 2026" : id) });
    assert.deepStrictEqual(out.canvas.nodes, [
      { id: "fr", type: "group", x: 0, y: 0, width: 800, height: 600, label: "Plan" },
      { id: "a", type: "text", x: 10, y: 21, width: 100, height: 50, color: "4", text: "Start" },
      { id: "b", type: "text", x: 300, y: 20, width: 120, height: 120, color: "3", text: "Idea" },
      { id: "n", type: "text", x: 10, y: 200, width: 300, height: 160, text: "# Note\n\n- one" },
      { id: "card", type: "file", x: 400, y: 200, width: 300, height: 120, file: "Road map 2026.md" },
    ], "nodes in stacking order, whole numbers, preset colours, a safe file name");
    assert.deepStrictEqual(out.canvas.edges, [
      { id: "c1", fromNode: "a", fromSide: "right", fromEnd: "none", toNode: "b", toEnd: "arrow", color: "#AABBCC", label: "then" },
      { id: "c2", fromNode: "b", fromSide: "bottom", fromEnd: "arrow", toNode: "n", toSide: "left", toEnd: "none" },
    ]);
    assert.strictEqual(out.skipped, 2, "the pen stroke and the connector with a free end are counted");
    let n = 0; const o = { newId: () => "id" + (++n), pageByFile: f => (/road map 2026\.md$/i.test(f) ? "p1" : null) };
    const back = C.fromCanvas(JSON.parse(JSON.stringify(out.canvas)), o);
    assert.strictEqual(M.validateBoard(back.elements), null); assert.strictEqual(back.skipped, 0);
    assert.deepStrictEqual(back.elements.map(e => e.type), ["frame", "note", "note", "note", "embed", "connector", "connector"]);
    const by = Object.fromEntries(back.elements.map(e => [e.id, e]));
    assert.deepStrictEqual([by.id1.title, by.id2.md, by.id2.style, by.id2.x, by.id5.doc, by.id6.from, by.id6.to, by.id6.text, by.id6.style, by.id7.sa, by.id7.ea, by.id7.to],
      ["Plan", "Start", { fill: "green" }, 10, "p1", { id: "id2", a: [1, 0.5] }, { id: "id3", a: "auto" }, "then", { stroke: "#aabbcc" }, "arrow", "none", { id: "id4", a: [0, 0.5] }]);
    assert.ok(back.elements.every((e, i, a) => !i || a[i - 1].z < e.z), "stacking order follows the file's order");
    n = 0; const odd = C.fromCanvas({ nodes: [
      { id: "t", type: "text", x: 0, y: 0, width: 10, height: 10, text: "ok", color: "7" },
      { id: "t", type: "text", x: 0, y: 0, width: 10, height: 10, text: "same id" },
      { id: "l1", type: "link", x: 0, y: 0, width: 10, height: 10, url: "https://example.org/a?b=1" },
      { id: "l2", type: "link", x: 0, y: 0, width: 10, height: 10, url: "javascript:alert(1)" },
      { id: "f", type: "file", x: 1e12, y: -1e12, width: 5e9, height: 0, file: "Vault/Unknown `x`.png", subpath: "#part" },
      { id: "v", type: "video", x: 0, y: 0, width: 10, height: 10 },
      { id: "nan", type: "text", x: "1", y: 0, width: 10, height: 10, text: "x" }, null, "junk",
    ], edges: [{ id: "e1", fromNode: "t", toNode: "l1", fromSide: "up", toSide: "top" }, { id: "e2", fromNode: "t", toNode: "missing" }, 7] }, o);
    assert.strictEqual(M.validateBoard(odd.elements), null); assert.strictEqual(odd.skipped, 7);
    assert.deepStrictEqual(odd.elements.map(e => [e.type, e.md || "", e.style || null]), [["note", "ok", null], ["note", "<https://example.org/a?b=1>", null], ["note", "`javascript:alert(1)`", null], ["note", "`Vault/Unknown  x .png#part`", null], ["connector", "", null]]);
    assert.deepStrictEqual([odd.elements[3].x, odd.elements[3].y, odd.elements[3].w, odd.elements[3].h, odd.elements[4].from.a, odd.elements[4].to.a, odd.elements[4].sa, odd.elements[4].ea], [M.MAX_COORD, -M.MAX_COORD, M.MAX_SIZE, 1, "auto", [0.5, 0], "none", "arrow"]);
    const many = C.fromCanvas({ nodes: Array.from({ length: M.MAX_ELEMENTS + 50 }, (_, i) => ({ id: "n" + i, type: "text", x: i, y: 0, width: 10, height: 10, text: "" })) }, o);
    assert.deepStrictEqual([many.elements.length, many.skipped], [M.MAX_ELEMENTS, 50]);
    for (const bad of [null, [], "x", {}, { nodes: {} }, { nodes: [], edges: "no" }]) assert.throws(() => C.fromCanvas(bad, o), /not a JSON Canvas file/);
    assert.deepStrictEqual(C.fromCanvas({ nodes: [] }, o), { elements: [], skipped: 0 });
  } finally { G.TrellisEdgeless = wasM; }
});
ok("IGU-51 folds: which blocks a folded heading or list hides", () => {
  const more = [], was = { AFTER: G.AFTER, document: G.document, MutationObserver: G.MutationObserver, ACT: G.ACT, lsGetJSON: G.lsGetJSON, lsSetJSON: G.lsSetJSON };
  G.lsGetJSON = (k, d) => d; G.lsSetJSON = () => {};
  G.AFP = { moreItems: more }; G.AFE = { registerBlockMenu: () => {} }; G.AFTER = []; G.ACT = G.ACT || {};
  G.document = { addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] }; G.MutationObserver = class { observe() {} };
  try {
    delete require.cache[require.resolve("../js/notes/page-folds.js")]; require("../js/notes/page-folds.js"); const F = G.AFP.folds;
    const h = (level, key) => ({ kind: "h", level, key }), x = { kind: "x" }, l = key => ({ kind: "l", key });
    const seq = [x, h(1, "a"), x, h(2, "b"), x, l("L"), h(2, "c"), x, h(1, "d"), x];
    const show = set => F.plan(seq, new Set(set)).map(r => (r.hide ? "-" : r.folded ? "F" : ".")).join("");
    assert.strictEqual(show([]), "..........");
    assert.strictEqual(show(["b"]), "...F--....", "a folded heading hides up to the next heading of its level");
    assert.strictEqual(show(["a"]), ".F------..", "a higher heading hides the lower ones under it");
    assert.strictEqual(show(["a", "b", "c"]), ".F------..", "folds inside a folded section wait until it opens");
    assert.strictEqual(show(["c", "d"]), "......F-F-", "the last section runs to the end");
    assert.strictEqual(show(["L"]), ".....F....", "a folded list hides nothing but its own sub-items");
    assert.strictEqual(show(["b", "L"]), "...F--....", "a list inside a folded section is hidden, not folded");
    assert.strictEqual(show(["zz"]), "..........", "an unknown key folds nothing");
    assert.deepStrictEqual(F.plan([], new Set(["a"])), []);
    assert.deepStrictEqual(F.plan([h(3, "k"), x, h(4, "m"), x, h(3, "n")], new Set(["k"])).map(r => r.hide), [false, true, true, true, false]);
    const item = (p, n) => more[0](p, (act, icon, label) => act + ":" + label) || "";
    assert.deepStrictEqual([item({ id: "p", body: "# A\n\ntext" }), item({ id: "p", body: "- a\n  - b" }), item({ id: "p", body: "plain\n- flat list" }), item({ id: "p", body: "# A", deletedAt: 1 }), item({ id: "p", body: "# A", mode: "edgeless" })], ["pgf-all:Fold all", "pgf-all:Fold all", "", "", ""]);
  } finally { Object.assign(G, was); }
});
ok("IGU-52 page links: mentions are found and linked in plain text only", () => {
  const keep = ["AFP", "ACT", "PALETTE_PROVIDERS", "addStyle", "NoteTemplates"], was = Object.fromEntries(keep.map(k => [k, G[k]]));
  const pages = { t: { id: "t", title: "Solar Panel", zk: { box: true, aliases: ["PV module"] } }, q: { id: "q", title: "Roof", body: "" }, lock: { id: "lock", title: "L", body: "solar panel", locked: true } };
  G.AFP = { pageExtras: [], moreItems: [], get: id => pages[id], titleOf: p => p.title, update: (id, patch) => Object.assign(pages[id], patch), pages: () => Object.values(pages) };
  G.ACT = {}; G.PALETTE_PROVIDERS = []; G.addStyle = () => {}; G.NoteTemplates = { resolve: inner => ({ p: /^page:t\b/.test(inner) ? pages.t : null }) };
  try {
    delete require.cache[require.resolve("../js/notes/page-links.js")]; require("../js/notes/page-links.js"); const L = G.AFP.links;
    assert.strictEqual(L.mapPlain("a `b` c [[d]] e [f](g) <i> j\n# k\nl\n```\nm\n```\nn", x => x.toUpperCase()), "A `b` C [[d]] E [f](g) <i> J\n# k\nL\n```\nm\n```\nN");
    assert.strictEqual(L.mapPlain("", x => "[" + x + "]"), "[]");
    const link = body => { pages.q.body = body; return [L.linkMention("q", "t"), pages.q.body]; };
    assert.deepStrictEqual(link("We fit a solar panel and another Solar Panel."), [true, "We fit a [[page:t|solar panel]] and another Solar Panel."], "the first mention, in the words as written");
    assert.deepStrictEqual(link("The PV module is new."), [true, "The [[page:t|PV module]] is new."], "an alias counts");
    assert.deepStrictEqual(link("solar panels and `solar panel` and [[Solar Panel]]\n## Solar Panel"), [false, "solar panels and `solar panel` and [[Solar Panel]]\n## Solar Panel"], "not inside a longer word, code, a link or a heading");
    assert.deepStrictEqual(link("Türsolar panel, solar panel."), [true, "Türsolar panel, [[page:t|solar panel]]."], "letters of any script bound a word");
    assert.strictEqual(L.linkMention("lock", "t"), false, "a locked page is not changed");
    pages.q.body = "A solar panel here.\nSecond line."; pages.lock.body = "see [[page:t]] and solar panel";
    assert.deepStrictEqual(L.unlinked("t").map(u => [u.p.id, u.ctx]), [["q", "A solar panel here."]], "pages that already link are left out; the context is the mention's line");
    pages.t.title = "ab"; pages.t.zk.aliases = []; assert.deepStrictEqual(L.unlinked("t"), [], "a name under three characters is not searched for");
  } finally { Object.assign(G, was); }
});
ok("IGU-53 graph time-lapse: the moment shown at each point of the playback", () => {
  const keep = ["ZK", "ACT", "AFTER_LAST", "addStyle", "document"], was = Object.fromEntries(keep.map(k => [k, G[k]]));
  G.ZK = {}; G.ACT = {}; G.AFTER_LAST = []; G.addStyle = () => {}; G.document = { addEventListener: () => {} };
  try {
    delete require.cache[require.resolve("../js/notes/graph-timelapse.js")]; require("../js/notes/graph-timelapse.js"); const L = G.ZK.lapse;
    const times = [10, 20, 30, 1000, 5000];
    assert.deepStrictEqual([0, 0.24, 0.25, 0.5, 0.75, 0.99, 1].map(f => L.at(times, f)), [10, 10, 20, 30, 1000, 1000, 5000], "even pace by rank, whatever the gaps");
    assert.deepStrictEqual([-1, 2, NaN].map(f => L.at(times, f)), [10, 5000, 10], "fractions outside 0 to 1 are clamped");
    assert.strictEqual(L.at([7], 0), 7); assert.strictEqual(L.at([7], 1), 7); assert.strictEqual(L.at([], 0.5), Infinity, "an empty graph hides nothing");
    assert.deepStrictEqual([0, 10, 100, 400, 5000].map(L.duration), [4000, 4000, 6000, 24000, 30000], "4 to 30 seconds");
    assert.strictEqual(L.state(), null);
  } finally { Object.assign(G, was); }
});
ok("IGU-54 news: the block's line, a post's excerpt, the order of posts", () => {
  const keep = ["AFP", "AFE", "ACT", "addStyle", "HtmlTag", "WikiLinks", "S"], was = Object.fromEntries(keep.map(k => [k, G[k]]));
  const day = 86400000, at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
  const pages = { par: { id: "par", title: "Team", body: "Intro\n[[news]]" }, a: { id: "a", parentId: "par", createdAt: at(2026, 3, 1) }, b: { id: "b", parentId: "par", createdAt: at(2026, 1, 1), postAt: "2026-05-02" },
    c: { id: "c", parentId: "par", createdAt: at(2026, 3, 1) + 1000 }, d: { id: "d", parentId: "par", createdAt: at(2026, 6, 1), deletedAt: 5 }, e: { id: "e", parentId: "par", createdAt: at(2026, 2, 1), postAt: "soon" }, lone: { id: "lone", createdAt: at(2026, 1, 1) } };
  G.AFP = { headExtras: [], get: id => pages[id], _h: { children: id => Object.values(pages).filter(p => p.parentId === id) } };
  G.AFE = { registerBlock: () => {}, registerSlash: () => {} }; G.ACT = {}; G.addStyle = () => {}; G.HtmlTag = { html: () => "" };
  G.WikiLinks = { inlinePlain: s => String(s).replace(/\[\[(?:page:[^|\]]*\|)?([^\]|]*)\]\]/g, "$1").replace(/[*_`]/g, "") }; G.S = { route: "page-par" };
  try {
    delete require.cache[require.resolve("../js/notes/page-news.js")]; require("../js/notes/page-news.js"); const N = G.AFP.news;
    assert.deepStrictEqual(["[[news]]", " [[news:abc_1-Z]] ", "[[news:]]", "[[news:a b]]", "[[newsletter]]", "x [[news]]"].map(l => N.newsOf(l)), [{ pid: "" }, { pid: "abc_1-Z" }, null, null, null, null]);
    assert.strictEqual(N.excerpt("# Title\n\n![pic](x.png)\n[[toc]]\n```js\ncode\n```\n| a | b |\n---\n> A *quoted* line\n- [x] done item with a [[page:p1|link]]\n\nLast."), "A quoted line done item with a link Last.");
    assert.strictEqual(N.excerpt("one two three four five six seven", 20), "one two three four…", "cut at a whole word");
    assert.strictEqual(N.excerpt("abcdefghijklmnopqrstuvwxyz", 10), "abcdefghij…"); assert.strictEqual(N.excerpt(""), "");
    assert.deepStrictEqual([N.dayOf(pages.a), N.dayOf(pages.b), N.dayOf(pages.e)], ["2026-03-01", "2026-05-02", "2026-02-01"], "postAt when it is a date, else the day the page was made");
    assert.deepStrictEqual(N.postsOf("par").map(p => p.id), ["b", "c", "a", "e"], "newest first; the same day: the later made first; the trashed one left out");
    assert.deepStrictEqual([N.isPost(pages.a), N.isPost(pages.lone), N.isPost(pages.d), N.isPost(Object.assign({}, pages.lone, { postAt: "2026-01-02" }))], [true, false, false, true]);
    assert.strictEqual(N.LIMIT, 10); void day;
  } finally { Object.assign(G, was); }
});
ok("IGU-55 PDF highlights: page numbers, the link to a page, adding and removing", () => {
  const keep = ["FilesUI", "ACT", "addStyle", "HtmlTag", "newId", "toast"], was = Object.fromEntries(keep.map(k => [k, G[k]]));
  const e = { id: "att1", name: "Spec [v2] | final\n.pdf", rec: { marks: [{ id: "b", page: 9, text: "nine", at: 2 }, { id: "a", page: 2, text: "two", at: 5 }, { id: "c", page: 2, text: "two, earlier", at: 1 }, { id: "", page: 1, text: "no id" }, { id: "x", page: 0, text: "no page" }, null] } };
  let locked = false, n = 0; const patches = [];
  G.FilesUI = { sections: [], entry: id => (id === "att1" ? e : null), locked: () => locked, previewKind: () => "pdf", pageAt: () => 0, patch: (id, p) => { patches.push(p); Object.assign(e.rec, p); } };
  G.ACT = {}; G.addStyle = () => {}; G.HtmlTag = { html: () => "" }; G.newId = () => "n" + (++n); G.toast = () => {};
  try {
    delete require.cache[require.resolve("../js/objects/file-marks.js")]; require("../js/objects/file-marks.js"); const M = G.FilesUI.marks;
    assert.deepStrictEqual([1, "12", 3.9, 0, -2, "x", 100000, 99999, ""].map(M.pageNo), [1, 12, 3, 0, 0, 0, 0, 99999, 0]);
    assert.strictEqual(M.linkTo(e, 7), "[[file:att1#page=7|Spec [v2  final.pdf, p. 7]]", "the name cannot close the link or start its label");
    assert.deepStrictEqual(M.list(e).map(m => m.id), ["c", "a", "b"], "by page, then by time; broken entries left out");
    const m = M.add("att1", "4", "  a   passage\nover two lines  ");
    assert.deepStrictEqual([m.page, m.text, m.id], [4, "a passage over two lines", "n1"]); assert.deepStrictEqual(M.list(e).map(x => x.id), ["c", "a", "n1", "b"]);
    assert.deepStrictEqual([M.add("att1", 0, "x"), M.add("att1", 3, "   "), M.add("nofile", 3, "x")], [null, null, null], "a page and some text are needed");
    assert.strictEqual(M.add("att1", 1, "y".repeat(5000)).text.length, 2000);
    locked = true; assert.strictEqual(M.add("att1", 3, "x"), null); assert.strictEqual(M.remove("att1", "a"), false, "a view-only file is not changed"); locked = false;
    assert.strictEqual(M.remove("att1", "a"), true); assert.strictEqual(M.remove("att1", "a"), false); assert.ok(!M.list(e).some(x => x.id === "a"));
    e.rec.marks = Array.from({ length: M.MAX }, (_, i) => ({ id: "m" + i, page: 1, text: "t", at: i })); assert.strictEqual(M.add("att1", 1, "one too many"), null, "at most 200");
    assert.strictEqual(G.FilesUI.sections.length, 1);
  } finally { Object.assign(G, was); }
});
ok("IGU-56 suggested edits: where two texts differ, words, carrying a proposal over, accept and reject", () => {
  const keep = ["AFP", "ACT", "addStyle", "HtmlTag", "S"], was = Object.fromEntries(keep.map(k => [k, G[k]]));
  const pg = { id: "p1", body: "one\ntwo\nthree\nfour\nfive" }, pages = { p1: pg, lk: { id: "lk", body: "x", locked: true } };
  G.AFP = { moreItems: [], headExtras: [], get: id => pages[id], update: (id, patch) => { Object.assign(pages[id], patch); } };
  G.ACT = {}; G.addStyle = () => {}; G.HtmlTag = { html: () => "" }; G.S = { settings: { myName: "Kim" } };
  try {
    delete require.cache[require.resolve("../js/notes/page-suggest.js")]; require("../js/notes/page-suggest.js"); const SG = G.AFP.suggest, L = s => s.split("");
    assert.deepStrictEqual(SG.ranges(L("abc"), L("abc")), []); assert.deepStrictEqual(SG.ranges([], L("ab")), [{ a0: 0, a1: 0, b0: 0, b1: 2 }]);
    assert.deepStrictEqual(SG.ranges(L("abcdef"), L("abXdeYYf")), [{ a0: 2, a1: 3, b0: 2, b1: 3 }, { a0: 5, a1: 5, b0: 5, b1: 7 }], "a replaced item and an insertion, in order");
    assert.deepStrictEqual(SG.ranges(L("abcd"), L("ad")), [{ a0: 1, a1: 3, b0: 1, b1: 1 }], "a removal");
    const big = Array.from({ length: 2100 }, (_, i) => "a" + i), big2 = Array.from({ length: 2100 }, (_, i) => "b" + i);
    assert.deepStrictEqual(SG.ranges(["s"].concat(big, ["e"]), ["s"].concat(big2, ["e"])), [{ a0: 1, a1: 2101, b0: 1, b1: 2101 }], "too large to match: one change between the shared start and end");
    assert.deepStrictEqual(SG.words("two days a week", "three days a  week now"), [{ op: "del", text: "two" }, { op: "add", text: "three" }, { op: "same", text: " days a" }, { op: "del", text: " " }, { op: "add", text: "  " }, { op: "same", text: "week" }, { op: "add", text: " now" }]);
    assert.deepStrictEqual(SG.rebase("a\nb\nc\nd\ne", "a\nb\nc\nd\ne\nf", "a\nB\nc\nd\ne"), { body: "a\nB\nc\nd\ne\nf", dropped: 0 }, "an edit elsewhere and the proposal both hold");
    assert.deepStrictEqual(SG.rebase("a\nb\nc\nd\ne", "a\nb2\nc\nd\ne", "a\nB\nc\nd\nE"), { body: "a\nb2\nc\nd\nE", dropped: 1 }, "a proposed change to an edited line is left out");
    assert.deepStrictEqual(SG.rebase("a\nb\nc", "a\nb\nc", "a\nc"), { body: "a\nc", dropped: 0 });
    assert.strictEqual(SG.save("p1", "one\nTWO\nthree\nfour\nfive\nsix"), 2); assert.deepStrictEqual([pg.body, pg.sugg.by, pg.sugg.base], ["one\ntwo\nthree\nfour\nfive", "Kim", pg.body], "the page keeps its text");
    assert.strictEqual(SG.resolve("p1", 0, true), true); assert.strictEqual(pg.body, "one\nTWO\nthree\nfour\nfive"); assert.strictEqual(SG.count(pg), 1);
    assert.strictEqual(SG.resolve("p1", 5, true), false); assert.strictEqual(SG.resolve("p1", 0, false), true); assert.deepStrictEqual([pg.body, pg.sugg], ["one\nTWO\nthree\nfour\nfive", null], "rejecting the last change ends the proposal");
    SG.save("p1", "ONE\nTWO\nthree\nfour\nFIVE"); pg.body = "one\nTWO\nthree\nfour\nfive!";
    assert.deepStrictEqual([SG.pending(pg).body, SG.pending(pg).dropped, SG.count(pg)], ["ONE\nTWO\nthree\nfour\nfive!", 1, 1], "after the page was edited: one change still fits, one does not");
    assert.strictEqual(SG.resolveAll("p1", true), true); assert.deepStrictEqual([pg.body, pg.sugg], ["ONE\nTWO\nthree\nfour\nfive!", null]);
    assert.strictEqual(SG.save("p1", pg.body), 0); assert.strictEqual(pg.sugg, null, "the same text is no proposal");
    assert.strictEqual(SG.save("lk", "y"), -1); assert.strictEqual(pages.lk.sugg, undefined, "a locked page takes none");
  } finally { Object.assign(G, was); }
});
ok("IGU-57 merged table cells on a published page: a span comment becomes colspan / rowspan, covered cells are left out", () => {
  const R = require("../lib/doc-render.js"), render = (R.TrellisDocRender || R).render;
  const html = render("| A | B | C |\n| --- | --- | --- |\n| <!-- bg:yellow --> <!-- span:2x2 --> one | <!-- span:0x0 --> | c1 |\n| <!-- span:0x0 --> | <!-- span:0x0 --> | c2 |\n| a3 | <!-- span:9x9 | c3 |", {});
  assert.ok(html.includes('<tbody><tr><td colspan="2" rowspan="2">one</td><td>c1</td></tr><tr><td>c2</td></tr><tr><td>a3</td>'), html);
  assert.ok(!html.includes("<!--") && html.includes("<td>&lt;!-- span:9x9</td>"), "no comment is left in the page; one that is not closed is shown as text: " + html);
  const plain = render("| A | B |\n| --- | --- |\n| x <!-- span:2x1 --> | y |", {});
  assert.ok(/<td>x\s*<\/td><td>y<\/td>/.test(plain), "only a comment at the start of a cell counts: " + plain);
});

console.log(`industry-gaps.test.js: ${n} checks passed`);
