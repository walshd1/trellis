/* Trellis core, part 2 of 5, the default settings, the state S and its Store binding, the AI gate (aiGate, CAP) and the
 * colour helpers of tags and priorities (tagColor, inkColor, tagInk).
 * Loaded by a classic script tag in index.html after js/core/core.js; the five core*.js files were one file (clean code
 * audit CORE-03 step 2) and run in the same order. Tests: test/ai-gate.test.js, test/ai-gate.smoke.js,
 * test/globals.smoke.js, test/ui-flows.smoke.js. */
"use strict";
/* -- state -- */
const defaultSettings = () => ({
  schema: 2,
  contexts: ["home", "computer", "phone", "errands", "office", "anywhere"],
  tagColors: { urgent: "#CF3E33", health: "#3F9A8A", finance: "#A8901A", learning: "#8E5BB5" },
  areas: [], people: [], somedaySections: [],
  filters: [
    { id: "f-quick", name: "Quick wins", query: "time<=15 & (next | inbox)" },
    { id: "f-week", name: "Due this week", query: "done = false && dueDate < now+7d/d" },
    { id: "f-low", name: "Low energy", query: "energy:low & next" },
  ],
  quickAddMode: "mindwtr", priorityStyle: "todoist", priorities: true, cleanDates: true, detectDates: true, defaultDueTime: null, weekStart: 1,
  focusLimit: 5, includeStartingToday: true, autoArchiveDays: 7, trashDays: 90, archiveRetentionDays: null,
  clarifyMode: "guided", clarifySteps: { twoMin: true, projectEarly: true, contexts: true, schedule: true, reference: true },
  remindAtStart: true, remindAtDue: true, digests: { morning: "", evening: "", weeklyDay: "", weeklyTime: "17:00" },
  dailyGoal: 5, log: {}, lastReview: null, lastDailyReview: null, reviewState: {}, sound: true, gcal: false,
  pomo: { enabled: true, work: 25, brk: 5, custom: { work: 45, brk: 10 } },
  showFutureRecurrence: true, alwaysShowBucketCount: false, homeRoute: "focus", keyPreset: "standard", estimateStyle: "presets",
  timeline: false, wipWarn: true,
  autoCompleteParent: false, reviewEvery: { n: 1, unit: "week" }, // js/tasks/outline.js (tagHold: {tag|"@context": true} is created on first use)
  timeZone: "", // js/i18n/languages.js: "" = this device's zone (see CONTRACT.md "Time zone"); language: "auto" when unset
  confirmDelete: false, rowPlay: "track", dueSoonDays: 2, tagDropped: {}, // js/tasks/delete-confirm-setting.js, play-button.js, due-soon.js; js/projects/dropped-tags.js (plannedOverdue: unset = on in the Todoist quick-add style)
});
/** @type {AppState} */
const S = {
  settings: defaultSettings(), mode: "loading", ready: false, openId: null, route: "focus", search: "",
  alerts: [], sel: new Set(), dragging: false, calStatus: "",
  ui: { showDone: {}, expanded: {}, nextFilter: { ctx: [], ctxMode: "any", energy: null, time: null }, focusGroup: "none", focusRange: "any", areaFilter: {}, qaHelp: false, calMonth: null, calDay: null, calMode: "month", focusTask: null, bd: null, upcoming: { days: 7, overdue: true, undated: false }, sorts: {}, histTab: "done", trashTab: "tasks" },
};
/* S.tasks / S.projects / S.pages are store.js views (CONTRACT.md "Store contract"): every workspace's records live in the
   Store's canonical maps; a view lists the open workspace's records and finds any record by id. Write through the Store. */
Store.bind(() => S); Store.expose(S);
/* Tasks and projects are recorded at load (as field digests, store.js): the first local edit of a loaded record knows
   which fields it changed (op.prev / op.fields), so js/sync/crdt.js stamps only those. */
Store.commitAtLoad("tasks"); Store.commitAtLoad("projects");
/** The AI gate: no model call in the sample-data sandbox or while the app is locked; secrets redacted from the prompt (a
 * string or [{role, content}]; js/security/redaction.js). Throws {code: "off"}. → the prompt to send */
const aiGate = x => {
  if (Sandbox.active || isLocked()) throw Object.assign(new Error(LX("aib.off")), { code: "off" });
  const r = window.W11X && W11X.redact;
  return !r ? x : typeof x == "string" ? r(x) : Array.isArray(x) ? x.map(m => (m && typeof m.content == "string" ? Object.assign({}, m, { content: r(m.content) }) : m)) : x;
};
/* The model sampler: whoever installs one (claude.ai's "sample" below, the apps' adapter in js/platform/platform.js, the
   own-key adapter in js/ai/ai-writer.js) sets CAP.sample; CAP.raw keeps it, and CAP.sample reads it back behind aiGate (the
   call itself, json and text), so no caller can skip the gate. Compare installed samplers through CAP.raw. */
const CAP = { raw: null, gated: null, assets: null, downloads: null,
  get sample() { return this.gated; },
  set sample(s) { this.raw = s; this.gated = s && Object.assign(typeof s == "function" ? (x, o) => s(aiGate(x), o) : {}, s, ...["json", "text"].filter(k => typeof s[k] == "function").map(k => ({ [k]: (x, o) => s[k](aiGate(x), o) }))); } };
/* all(): the live tasks. During a render pass js/core/render-perf.js sets ALL_MEMO.on, and repeated calls reuse one scan of
   S.tasks (a fresh copy each time, so callers may sort it); saves, deletes and workspace scope changes drop the scan. */
const ALL_MEMO = { on: 0, list: null, tasks: null };
/** Every task that is not in Trash (a copy of a memoised list while ALL_MEMO is on and S.tasks is unchanged). */
const all = () => {
  if (ALL_MEMO.on && ALL_MEMO.list && ALL_MEMO.tasks === S.tasks) return ALL_MEMO.list.slice();
  const l = Object.values(S.tasks).filter(t => !t.deletedAt);
  if (ALL_MEMO.on) { ALL_MEMO.list = l; ALL_MEMO.tasks = S.tasks; return l.slice(); }
  return l;
};
/* Render passes (CONTRACT.md section 5), the outermost part of each function that uses them, around every hook in it:
   RenderPass.pass(fn) runs fn as one render pass (render, renderBody, renderSide, renderDrawer: enter(), then leave() in a
   finally); RenderPass.write(fn) runs a task writer or a workspace scope between two drop() calls (the second in a finally:
   saveTask, saveTaskSoon, persistTask, createTask, trashTask, restoreTask, purgeTask, applySnapshot, migrateIfNeeded,
   inAllWorkspaces, wsAllScope), so a write drops the pass memos even inside a pass; RenderPass.outer(name, inner, a, b) runs
   the layer RenderPass[name] (body, side, row, counts, kb: outside renderBody's / renderSide's pass, around rowHTML, counts,
   kbMove) as layer(inner, a, b), or inner() while it is null. js/core/render-perf.js sets enter / leave / drop and the layers. */
const RenderPass = {
  enter() {}, leave() {}, drop() {}, body: null, side: null, row: null, counts: null, kb: null,
  pass(fn) { RenderPass.enter(); try { return fn(); } finally { RenderPass.leave(); } },
  write(fn) { RenderPass.drop(); try { return fn(); } finally { RenderPass.drop(); } },
  outer(name, inner, a, b) { const l = RenderPass[name]; return l ? l(inner, a, b) : inner(); },
};
const isOpen = Engine.isOpen;
const activeProjects = () => Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived");
const areaById = id => visibleAreas().find(a => a.id === id);
/** The open workspace's areas (store.js view filter, Store.visible): S.settings.areas holds every workspace's areas
 *  (CONTRACT.md "Workspaces"); lists, pickers and lookups that show areas use this. Inside inAllWorkspaces: every area. */
function visibleAreas() { const a = S.settings && S.settings.areas; return Array.isArray(a) ? a.filter(x => x && Store.visible("areas", x)) : []; }
const tagColor = n => (S.settings.tagColors || {})[n] || "var(--muted)";
/** Colour c as text that stays readable on the theme: the same hue, its lightness kept between the theme's --ink-min and
 *  --ink-max (index.html), so tag and priority colours meet WCAG AA contrast in light, dark and every look (k-a11y). */
const inkColor = c => `oklch(from ${c} clamp(var(--ink-min, 0), l, var(--ink-max, 1)) c h)`;
const tagInk = n => inkColor(tagColor(n)); // tag n's colour for text (inkColor)
