/* node test/org-extra.test.js — pure parts of the ox files (OrgX: holidays, workday repeats, activity feed, tag tree, plugin
   field checks) and the settings-sync groups / plain-value merge in js/sync/sync.js. Test ids OX-Uxx. */
"use strict";
const assert = require("node:assert");
const OrgX = Object.assign({}, ...["projects/workspaces", "projects/tags", "calendar/holiday-repeats", "projects/activity-log", "integrations/plugins"]
  .map(f => require("../js/" + f + ".js")));
const Sync = require("../js/sync/sync.js");
let n = 0;
const T = (id, fn) => { fn(); n++; console.log("ok - " + id); };
const has = (c, y, d) => OrgX.holidays(c, y).has(d);

T("OX-U01 Easter and nth weekdays", () => {
  assert.strictEqual(OrgX.ymd(OrgX.easter(2024)), "2024-03-31");
  assert.strictEqual(OrgX.ymd(OrgX.easter(2026)), "2026-04-05");
  assert.strictEqual(OrgX.ymd(OrgX.easter(2027)), "2027-03-28");
  assert.strictEqual(OrgX.ymd(OrgX.easter(2038)), "2038-04-25");
  assert.strictEqual(OrgX.ymd(OrgX.nthWeekday(2026, 10, 4, 4)), "2026-11-26"); // Thanksgiving
  assert.strictEqual(OrgX.ymd(OrgX.nthWeekday(2026, 4, 1, -1)), "2026-05-25"); // last Monday of May
});

T("OX-U02 bundled holiday rules (fixed, Easter-based, nth weekday, observed days)", () => {
  // United States: observed days move Saturday → Friday and Sunday → Monday
  ["2026-01-01", "2026-01-19", "2026-02-16", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-10-12", "2026-11-11", "2026-11-26", "2026-12-25"].forEach(d => assert.ok(has("US", 2026, d), "US " + d));
  assert.ok(has("US", 2027, "2027-12-24") && has("US", 2027, "2027-07-05"), "US 2027 observed Christmas (Fri) and Independence Day (Mon)");
  assert.ok(has("US", 2021, "2021-12-31"), "New Year 2022 (Saturday) observed on Fri 31 Dec 2021");
  assert.ok(!has("US", 2020, "2020-06-19"), "Juneteenth only from 2021");
  // England and Wales: Easter, May and August Mondays, Christmas substitutes
  ["2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28"].forEach(d => assert.ok(has("GB", 2026, d), "GB " + d));
  assert.ok(has("GB", 2027, "2027-12-27") && has("GB", 2027, "2027-12-28"), "GB 2027: Christmas on Saturday → 27th and 28th off");
  assert.ok(has("GB", 2022, "2022-01-03"), "GB New Year 2022 (Saturday) → Monday 3rd");
  // Germany / France / Spain / Netherlands / Canada / Australia
  ["2026-04-03", "2026-04-06", "2026-05-14", "2026-05-25", "2026-10-03"].forEach(d => assert.ok(has("DE", 2026, d), "DE " + d));
  ["2026-05-08", "2026-07-14", "2026-08-15", "2026-11-11"].forEach(d => assert.ok(has("FR", 2026, d), "FR " + d));
  ["2026-01-06", "2026-10-12", "2026-12-08"].forEach(d => assert.ok(has("ES", 2026, d), "ES " + d));
  assert.ok(has("NL", 2025, "2025-04-26") && !has("NL", 2025, "2025-04-27"), "NL King's Day on a Sunday moves to Saturday");
  ["2026-05-18", "2026-07-01", "2026-09-30", "2026-10-12"].forEach(d => assert.ok(has("CA", 2026, d), "CA " + d));
  ["2026-01-26", "2026-04-25", "2026-06-08"].forEach(d => assert.ok(has("AU", 2026, d), "AU " + d));
  assert.ok(!has("DE", 2026, "2026-07-04") && OrgX.holidays("XX", 2026).size === 0, "no stray holidays");
});

T("OX-U03 country from locale, custom dates", () => {
  assert.deepStrictEqual(["en-US", "en-GB", "en-gb", "de", "de-AT", "fr-FR", "en", "pt-BR", ""].map(OrgX.holidayCountryFor), ["US", "GB", "GB", "DE", "", "FR", "", "", ""]);
  assert.ok(OrgX.isHoliday("2026-03-17", { dates: ["03-17"] }) && OrgX.isHoliday("2027-03-17", { dates: ["03-17"] }), "yearly custom date");
  assert.ok(OrgX.isHoliday("2026-08-14", { dates: ["2026-08-14"] }) && !OrgX.isHoliday("2027-08-14", { dates: ["2026-08-14"] }), "one-off custom date");
});

T("OX-U04 workday repeats skip holidays", () => {
  const wk = { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], strategy: "strict", ends: { type: "never" } };
  assert.ok(OrgX.isWorkdayRule(wk) && !OrgX.isWorkdayRule({ freq: "week", interval: 1, byDay: [1, 3] }) && OrgX.isWorkdayRule({ freq: "day", interval: 1, skipHolidays: true }) && !OrgX.isWorkdayRule(Object.assign({}, wk, { skipHolidays: false })));
  const r = OrgX.skipHolidays({ due: "2026-12-25", recurrence: wk }, { country: "US" });
  assert.deepStrictEqual(r, { delta: 3, from: "2026-12-25", to: "2026-12-28" });
  assert.deepStrictEqual(OrgX.skipHolidays({ due: "2026-12-25T09:00", recurrence: wk }, { country: "GB" }).to, "2026-12-29", "GB: 25th, 28th (Boxing Day substitute) → Tue 29th");
  assert.strictEqual(OrgX.skipHolidays({ due: "2026-12-24", recurrence: wk }, { country: "US" }), null, "not a holiday");
  assert.strictEqual(OrgX.skipHolidays({ due: "2026-12-25", recurrence: wk }, {}), null, "no calendar");
  assert.deepStrictEqual(OrgX.shiftDates({ due: "2026-12-25T09:00", start: "2026-12-24", planned: null }, 3), { due: "2026-12-28T09:00", start: "2026-12-27" });
});

T("OX-U05 activity feed across projects", () => {
  const tasks = [
    { id: "a", title: "Write", projectId: "p1", createdAt: 1000, activity: [{ at: 1000, field: "created" }, { at: 2000, field: "due", from: null, to: "2026-11-20" }, { at: 3000, field: "status", from: "next", to: "done" }] },
    { id: "b", title: "Call", projectId: "p2", createdAt: 1500, completedAt: 4000, status: "done" },
    { id: "c", title: "Gone", projectId: null, activity: [{ at: 5000, field: "deleted", to: true }] },
  ];
  const projects = [{ id: "p1", name: "Book", createdAt: 500, comments: [{ id: "c1", text: "Kick-off done", at: 2500 }] }];
  const all = OrgX.activityFeed(tasks, projects);
  assert.deepStrictEqual(all.map(e => e.at), [5000, 4000, 3000, 2500, 2000, 1500, 1000, 500], "newest first");
  assert.deepStrictEqual(OrgX.activityFeed(tasks, projects, { kind: "completed" }).map(e => e.taskId), ["b", "a"]);
  assert.deepStrictEqual(OrgX.activityFeed(tasks, projects, { projectId: "p1" }).map(e => e.kind), ["completed", "comments", "changed", "added", "added"]);
  assert.strictEqual(OrgX.activityFeed(tasks, projects, { limit: 2 }).length, 2);
});

T("OX-U06 tag tree, order, family", () => {
  const meta = { errand: { parent: "home" }, garden: { parent: "home" }, home: {} };
  assert.deepStrictEqual(OrgX.tagTree(["errand", "garden", "home", "work"], meta, ["work", "home", "garden"]).map(x => x.tag + x.depth), ["work0", "home0", "garden1", "errand1"]);
  assert.deepStrictEqual([...OrgX.tagFamily("home", meta)].sort(), ["errand", "garden", "home"]);
  assert.deepStrictEqual(OrgX.tagTree(["a", "b"], { a: { parent: "b" }, b: { parent: "a" } }, []).map(x => x.depth), [0, 0], "cycles are cut");
  assert.deepStrictEqual(OrgX.sortByOrder(["c", "a", "b"], ["b"]), ["b", "a", "c"]);
});

T("OX-U07 plugin field checks", () => {
  const ok = OrgX.pluginFields({ title: "  Buy  ", due: "2026-11-20", tags: ["#Shop", "shop"], priority: 3, evil: "x", deletedAt: 1 });
  assert.deepStrictEqual(ok, { fields: { title: "Buy", due: "2026-11-20", tags: ["shop"], priority: 3 }, errors: [] });
  assert.deepStrictEqual(OrgX.pluginFields({ due: "tomorrow", status: "gone", priority: 9 }).errors.length, 3);
  const t = OrgX.pluginTask({ id: "x", title: "T", status: "done", projectId: "p", tags: ["a"], notes: "n", secret: 1 }, { p: { name: "Proj" } });
  assert.strictEqual(t.project, "Proj"); assert.strictEqual(t.done, true); assert.ok(!("secret" in t));
});

T("OX-U08 settings sync groups: skipped keys, snapshot, apply", () => {
  assert.ok(Sync.SYNC_GROUPS.some(g => g.id === "tags" && g.on) && Sync.SYNC_GROUPS.some(g => g.id === "gtd" && !g.on));
  const skipDefault = Sync.skippedKeys(null);
  assert.ok(skipDefault.includes("focusLimit") && !skipDefault.includes("contexts") && !skipDefault.includes("areas"), "defaults: GTD off, tags on, areas always");
  const st = { tasks: {}, projects: {}, settings: { contexts: ["home"], tagColors: { a: "#000" }, areas: [{ id: "a1", name: "Home" }], focusLimit: 7, workspaces: [{ id: "default", name: "Personal" }, { id: "w2", name: "Work" }] } };
  const s1 = Sync.buildSnapshotFrom(st, { deviceId: "d1" }, 1000).snapshot;
  assert.ok("contexts" in s1.settings && !("focusLimit" in s1.settings) && "workspaces" in s1.settings, "default groups");
  const s2 = Sync.buildSnapshotFrom(st, { deviceId: "d1", syncGroups: { tags: false, gtd: true } }, 1000).snapshot;
  assert.ok(!("contexts" in s2.settings) && !("tagColors" in s2.settings) && s2.settings.focusLimit === 7 && "areas" in s2.settings, "tags off, GTD on");
  const merged = { tasks: {}, projects: {}, settings: { contexts: ["office"], focusLimit: 3, areas: [{ id: "a1", name: "Home" }] } };
  const plan = Sync.planApply(st, merged, { skip: Sync.skippedKeys({ tags: false, gtd: true }) });
  assert.ok(!("contexts" in plan.settings) && plan.settings.focusLimit === 3, "apply skips a group that is off");
  const m2 = Sync.trackAfterApply({ syncGroups: { tags: false } }, Object.assign({ settingsMeta: {} }, merged));
  assert.ok(!m2.settingsTrack.contexts && m2.settingsTrack.areas, "no tracking for a skipped group");
});

T("OX-U09 plain-value settings merge: the newer change wins, a tie keeps a", () => {
  const a = { tasks: {}, settings: { focusLimit: 5, forecastTag: "" }, settingsMeta: { focusLimit: 100, forecastTag: 100 } };
  const b = { tasks: {}, settings: { focusLimit: 9, forecastTag: "today" }, settingsMeta: { focusLimit: 200, forecastTag: 100 } };
  const m = Sync.mergeSnapshots(a, b, { now: 1000 }).snapshot;
  assert.strictEqual(m.settings.focusLimit, 9); assert.strictEqual(m.settings.forecastTag, "");
  const m2 = Sync.mergeSnapshots({ tasks: {}, settings: { tagMeta: { a: { desc: "x", updatedAt: 5 } } }, settingsMeta: { tagMeta: 5 } }, { tasks: {}, settings: { tagMeta: { b: { fav: true, updatedAt: 6 } } }, settingsMeta: { tagMeta: 6 } }, { now: 10 }).snapshot;
  assert.deepStrictEqual(Object.keys(m2.settings.tagMeta).sort(), ["a", "b"], "tag details merge per tag");
});

T("OX-U10 workspace field travels through the merge", () => {
  const a = { tasks: { t1: { id: "t1", title: "Home", updatedAt: 1 } }, settings: { workspaces: [{ id: "default", name: "Personal", updatedAt: 1 }] }, settingsMeta: { workspaces: 1 } };
  const b = { tasks: { t2: { id: "t2", title: "Work", workspaceId: "w2", updatedAt: 2 } }, settings: { workspaces: [{ id: "default", name: "Personal", updatedAt: 1 }, { id: "w2", name: "Work", updatedAt: 2 }] }, settingsMeta: { workspaces: 2 } };
  const m = Sync.mergeSnapshots(a, b, { now: 10 }).snapshot;
  assert.strictEqual(m.tasks.t2.workspaceId, "w2"); assert.deepStrictEqual(m.settings.workspaces.map(w => w.id).sort(), ["default", "w2"]);
  assert.strictEqual(OrgX.wsOf(m.tasks.t1), "default"); assert.strictEqual(OrgX.wsOf(m.tasks.t2), "w2");
});

console.log(`\n${n} checks passed`);
