/* node app/test/startup-split.test.js — the tasks / views / integrations / parse start-up split: code that only runs on a
 * page, a dialog or a feature's first use left start-up for Lazy groups, with stubs kept at the old places.
 *   SPL-01 parse: the quick-add date words of the interface languages are js/core/parse-langs.js. In Node parse.js requires
 *          them (the server vendors both); a page running parse.js alone reads English only until parse-langs.js runs
 *          (QuickAdd.addLangs), then the same words work; js/i18n/languages.js loads it with a non-English catalogue
 *   SPL-02 GX.cal's engine is js/integrations/sources-cal.js (the "calsync" group's first file): a page with sources.js alone
 *          has only GX.cal.MARKER / markerLine (the gcal:raw filter), the rest arrives with the file; Node has it all
 *   SPL-03 lazyBody(group, kind): "Loading…" and a load before the group is in (then the body is drawn again), the group's
 *          own renderer (LZ_BODY[kind], same this and arguments) after, so the layers around BODY[kind] keep their place
 *   SPL-04 the moved code is not start-up code: index.html loads none of the new files (nor tracker-sources.js), each is a
 *          file of the Lazy group its eager file registers, the eager files keep stubs (Lazy.act / Lazy.body / lazyBody)
 *          and no longer define what moved, and every Lazy.act / Lazy.body stub names a handler the lazy file defines */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
let n = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const NOW = new Date(2026, 10, 16, 10);

test("SPL-01 parse: language words in parse-langs.js; English only until it runs on a page", () => {
  const { QuickAdd } = require("../js/core/parse.js");
  assert.ok(QuickAdd.hasLangs(), "Node: parse.js required parse-langs.js");
  assert.strictEqual(QuickAdd.parse("Milch kaufen morgen", { lang: "de", now: NOW }).due, "2026-11-17");
  assert.strictEqual(QuickAdd.parse("um 15 Uhr anrufen", { lang: "de", now: NOW }).due, "2026-11-16T15:00");
  const ctx = vm.createContext({ console, Date, Intl }); ctx.globalThis = ctx;
  vm.runInContext(["js/core/recur.js", "js/core/parse-dates.js", "js/core/parse-quickadd.js", "js/core/parse.js"].map(read).join("\n") + "\nglobalThis.QuickAdd = QuickAdd;", ctx, { filename: "parse.js" });
  const Q = ctx.QuickAdd;
  assert.strictEqual(Q.hasLangs(), false, "a page: no language words at start-up");
  assert.strictEqual(Q.parse("Buy milk tomorrow", { lang: "de", now: NOW }).due, "2026-11-17", "English always works");
  assert.strictEqual(Q.parse("Milch kaufen morgen", { lang: "de", now: NOW }).due || null, null, "German waits for parse-langs.js");
  vm.runInContext(read("js/core/parse-langs.js"), ctx, { filename: "parse-langs.js" });
  assert.ok(Q.hasLangs());
  const r = Q.parse("Milch kaufen morgen", { lang: "de", now: NOW });
  assert.strictEqual(r.due, "2026-11-17"); assert.strictEqual(r.title, "Milch kaufen");
  assert.strictEqual(Q.parse("牛乳を買う明日", { lang: "ja", now: NOW }).due, "2026-11-17");
  const lang = read("js/i18n/languages.js");
  assert.ok(/qaWords\(\)\.then\(\(\) => arrived\(code, cat\)\)/.test(lang), "a fetched catalogue is applied once the words are in");
  assert.ok(/js\/core\/parse-langs\.js/.test(lang) && /function preload[\s\S]{0,400}qaWords\(\)/.test(lang), "languages.js loads parse-langs.js, the start-up preload waits for it");
  assert.ok(/parse-langs\.js/.test(fs.readFileSync(path.join(APP, "..", "server", "scripts", "vendor.js"), "utf8")), "the server vendors parse-langs.js");
});

test("SPL-02 GX.cal: MARKER at start-up, the engine with sources-cal.js", () => {
  const GX = require("../js/integrations/sources.js");
  for (const k of ["eligible", "taskToEvent", "eventToPatch", "plan", "run", "gcalAdapter", "graphAdapter", "normGoogle"]) assert.strictEqual(typeof GX.cal[k], "function", "Node GX.cal." + k);
  const ctx = vm.createContext({ console, Date, JSON, Math, TextEncoder, TextDecoder, crypto: globalThis.crypto }); ctx.globalThis = ctx;
  vm.runInContext(read("lib/crdt-fields.js") + "\n" + read("lib/sync-merge.js") + "\n" + read("js/integrations/sources.js") + "\nglobalThis.GX = Sources;", ctx, { filename: "sources.js" });
  assert.deepStrictEqual(Object.keys(ctx.GX.cal).sort(), ["MARKER", "markerLine"]);
  assert.ok(ctx.GX.cal.MARKER.test("Trellis task: trellis:task/abc"));
  vm.runInContext(read("js/integrations/sources-cal.js"), ctx, { filename: "sources-cal.js" });
  assert.strictEqual(typeof ctx.GX.cal.run, "function");
  assert.strictEqual(ctx.GX.cal.eligible({ id: "a", title: "x", status: "next", due: "2026-11-20" }, { inbox: true }, {}), true);
  assert.ok(/Lazy\.group\("calsync", \{ files: \["js\/integrations\/sources-cal\.js"/.test(read("js/sync/auto-sync.js")), "the calsync group loads it first");
});

test("SPL-03 lazyBody: Loading… and a load first, then the group's renderer", () => {
  const src = read("js/core/ui-lazy.js");
  const m = /const LZ_BODY = \{\};\n(?:\/\*\*.*\*\/\n)?(const lazyBody = [\s\S]*?\n\};)/.exec(src); assert.ok(m, "lazyBody in ui-lazy.js");
  const log = [];
  const ctx = vm.createContext({ log, esc: s => s, LX: (k, fb) => fb, renderBody: () => log.push("render"), Lazy: { use: (g, fn) => { log.push("use " + g); ctx.pending = fn; } } });
  vm.runInContext("const LZ_BODY = {};\n" + m[1] + "\nglobalThis.LZ_BODY = LZ_BODY; globalThis.lazyBody = lazyBody;", ctx);
  const body = ctx.lazyBody("grp", "kind");
  assert.ok(/Loading…/.test(body({ kind: "kind" })), "Loading… before the load");
  assert.deepStrictEqual(log, ["use grp"]);
  ctx.LZ_BODY.kind = function (meta) { return "drawn " + meta.kind + " " + (this && this.tag); };
  ctx.pending(); assert.deepStrictEqual(log, ["use grp", "render"], "drawn again once loaded");
  assert.strictEqual(body.call({ tag: "t" }, { kind: "kind" }), "drawn kind t", "then the group's renderer, same this and arguments");
});

/* [eager file (or the list of files that took over one), lazy file, group, names the eager files must no longer define] */
const SPLITS = [
  ["js/tasks/time-tracking.js", "js/tasks/time-tracking-pages.js", "sppages", ["function spBoardForm", "function spSpark", "function spReadBoardForm"]],
  [["js/views/filter-lists.js", "js/views/smart-lists.js", "js/calendar/year-view.js", "js/tasks/sidebar-drops.js", "js/tasks/quick-add-hints.js",
    "js/tasks/countdowns.js", "js/tasks/habit-calendar.js", "js/tasks/focus-stats.js", "js/tasks/pomodoro-options.js", "js/tasks/reschedule.js",
    "js/tasks/completion-and-my-day.js", "js/tasks/date-in-words.js", "js/tasks/special-repeats.js", "js/settings/smart-lists-and-completion.js",
    "js/views/list-toolbar-tools.js"], "js/views/smart-list-pages.js", "ttpages", ["function habitCalHTML", "function reschedTo", 'BODY["tt-countdowns"] =']],
  [["js/tasks/move-by-hand.js", "js/tasks/add-bar.js", "js/tasks/short-syntax-on-edit.js", "js/tasks/repeat-options.js", "js/tasks/markdown-checklists.js",
    "js/tasks/estimate-rollup.js", "js/tasks/reminder-switches.js", "js/views/worklog-by-tag.js", "js/tasks/bookmarklet.js", "js/views/filter-autocomplete.js",
    "js/projects/kanban-filter-buckets.js", "js/projects/gantt-keys.js", "js/views/palette-scopes.js", "js/views/skip-link.js", "js/projects/duplicate-with-subprojects.js",
    "js/tasks/trash-notice.js", "js/views/home-greeting.js", "js/tasks/notification-history.js", "js/projects/hide-from-sidebar.js", "js/settings/add-and-reminder-options.js"], "js/tasks/spv-pages.js", "spvpages", ['BODY["spv-recurring"] =', 'ACT["spv-rep-sep"] =']],
  ["js/tasks/planning.js", "js/tasks/planning-pages.js", "pnpages", ["function forecastData", "BODY.outline ="]],
  ["js/views/views.js", "js/views/views-pages.js", "vwpages", ["BODY.history =", "BODY.trash = () =>", "BODY.progress = () =>"]],
  ["js/integrations/task-sources.js", "js/integrations/tracker-sources.js", "trackers", []],
  ["js/integrations/task-sources.js", "js/integrations/task-sources-run.js", "sources", ["async function syncSource(", "function sourcesHTML"]],
  ["js/integrations/google-connectors.js", "js/integrations/gmail-capture.js", "gmail", ["function pxEmailHTML", "function pxImportEmails"]],
  ["js/settings/theme-files.js", "js/settings/theme-files-ui.js", "theme-files", ["function importTheme", "function lookHTML", "function customHTML"]],
  ["js/settings/quick-tour.js", "js/settings/quick-tour-ui.js", "tour", ["function tourRender", "function tourPlace"]],
];
test("SPL-04 the moved code is lazy: groups, stubs, nothing left behind", () => {
  const html = read("index.html");
  for (const f of ["js/core/parse-langs.js", "js/integrations/sources-cal.js"].concat(SPLITS.map(s => s[1]))) assert.ok(!html.includes(f), "index.html must not load " + f);
  for (const [eager, lazy, group, gone] of SPLITS) {
    const e = [].concat(eager).map(read).join("\n"), l = read(lazy);
    assert.ok(new RegExp(`Lazy\\.group\\("${group}", \\{ files: \\["${lazy.replace(/[.]/g, "\\.")}"\\]`).test(e), `${eager} registers Lazy group ${group} with ${lazy}`);
    for (const g of gone) { assert.ok(!e.includes(g), `${eager} no longer has ${g}`); assert.ok(l.includes(g.replace(/^BODY(\.|\[)/, "LZ_BODY$1").replace("LZ_BODY.trash", "LZ_BODY[\"trash\"]").replace("LZ_BODY.progress", "LZ_BODY[\"progress\"]")) || l.includes(g), `${lazy} has ${g}`); }
    // every stub names a handler (ACT) or a page (BODY / LZ_BODY) the lazy file defines
    const stubs = [...e.matchAll(new RegExp(`Lazy\\.act\\("${group}", ([^)]*)\\)`, "g"))].flatMap(x => JSON.parse("[" + x[1] + "]"));
    for (const k of stubs) assert.ok(l.includes(`ACT[${JSON.stringify(k)}] =`) || l.includes(`ACT.${k} =`), `${lazy} defines ACT ${k}`);
    for (const x of e.matchAll(new RegExp(`Lazy\\.body\\("${group}", "([^"]+)"\\)`, "g"))) assert.ok(new RegExp(`BODY(\\["${x[1]}"\\]|\\.${x[1]}) =`).test(l), `${lazy} defines BODY ${x[1]}`);
    for (const x of e.matchAll(new RegExp(`BODY\\["([^"]+)"\\] = lazyBody\\("${group}", "([^"]+)"\\)`, "g"))) { assert.strictEqual(x[1], x[2]); assert.ok(l.includes(`LZ_BODY["${x[1]}"] =`), `${lazy} sets LZ_BODY ${x[1]}`); }
    assert.ok(/Loads lazily \(lazy, loaded by\s/.test(l), `${lazy} says how it loads`);
  }
});

// Regression (wave12-ui.smoke.js W12U-11): Add source lists the Jira, Bugwarrior-style and wave 12 types from start-up,
// though their runners (js/integrations/tracker-sources.js) load lazily; the labels come right after Gitea / Redmine as before.
test("SPL-05 tracker labels stay at start-up, after Gitea and Redmine", () => {
  const is = read("js/integrations/issue-sources.js"), tr = read("js/integrations/tracker-sources.js");
  const g = is.indexOf("SOURCE_LABELS.push(() => ({ gitea:"), j = is.indexOf('SOURCE_LABELS.push(() => Object.assign({ jira: IT10("srcJira"');
  assert.ok(g > 0 && j > g, "issue-sources.js pushes the tracker labels after its own");
  assert.ok(/const IT10 = LXP\("w10i\."\)/.test(is), "with their w10i.* keys");
  assert.ok(!/SOURCE_LABELS/.test(tr.replace(/\/\*[\s\S]*?\*\//g, "")), "tracker-sources.js no longer pushes labels");
});
// Regression (wave12-ui.smoke.js W12U-07): js/integrations/issue-providers.js routes Jira / OpenProject worklogs through the
// sync server at start-up, before the lazy tracker-sources.js adds those types, so the lazy file routes them once installed.
test("SPL-06 the lazily added Jira / OpenProject entries get their worklogs routed through the sync server", () => {
  const tr = read("js/integrations/tracker-sources.js");
  const inst = tr.indexOf("W10I.installSources(Sources"), route = tr.indexOf("W12U.routeWorklogs()");
  assert.ok(inst > 0 && route > inst, "tracker-sources.js calls W12U.routeWorklogs() after installSources");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); n++; console.log("  ok - " + name); } catch (e) { console.error("FAIL " + name + "\n", e); process.exitCode = 1; }
  }
  console.log(`startup-split.test.js: ${n} of ${queue.length} checks passed`);
})();
