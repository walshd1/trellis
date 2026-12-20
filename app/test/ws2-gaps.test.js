/* Workstream 2 of the December 2026 gap re-audit (docs/GAP-REAUDIT-2026-12.md), pure parts. Run: node test/ws2-gaps.test.js
 *   WS2-U01..03 G5: Taskwarrior uuid prefixes in the app's filter (js/core/parse.js uuid: → js/taskwarrior/tw-format.js uuidAtom)
 *   WS2-U04..09 G6: per-source title / project templates and label mapping (js/integrations/tracker-sources.js) on fake
 *               GitHub, Redmine and Jira payloads, through the source sync plan (js/integrations/sources.js planSource) */
"use strict";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
const { Filter } = require("../js/core/parse.js");
const TWA = require("../js/taskwarrior/taskwarrior.js");
const W10I = require("../js/integrations/tracker-sources.js");
const W5B = require("../js/integrations/issue-sources.js");
const GX = require("../js/integrations/sources.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

/* ---------- G5 ---------- */
const NOW = new Date(2026, 11, 11, 10, 0);
const tasks = {
  a: { id: "a", title: "Plain", status: "next" },
  b: { id: "b", title: "Imported", status: "next", ext: { system: "taskwarrior", id: "0badc0de-1111-4222-8333-444455556666" } },
  c: { id: "c", title: "Twin one", status: "next", ext: { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000001" } },
  d: { id: "d", title: "Twin two", status: "next", ext: { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000002" } },
};
const hits = q => { const c = Filter.compile(q, { now: NOW, tasks }); return { titles: Object.values(tasks).filter(x => c.test(x)).map(x => x.title), errors: c.errors || [] }; };

t("WS2-U01 without the resolver, uuid: keeps its meaning (the full Trellis id)", () => {
  delete globalThis.TWA;
  assert.deepStrictEqual(hits("uuid:a").titles, ["Plain"]);
  assert.deepStrictEqual(hits("uuid:0badc0de").titles, []);
});
t("WS2-U02 with tw-format loaded: a prefix of the export uuid or of an imported task's own uuid matches that task", () => {
  globalThis.TWA = TWA;
  try {
    assert.ok(TWA.isUuidPrefix("0badc0de") && TWA.isUuidPrefix("0badc0de-11") && !TWA.isUuidPrefix("0badc0d") && !TWA.isUuidPrefix("2026-12-24"));
    assert.deepStrictEqual(hits("uuid:0badc0de").titles, ["Imported"]);
    assert.deepStrictEqual(hits("uuid:0BADC0DE-1111").titles, ["Imported"], "case does not matter");
    assert.deepStrictEqual(hits(`uuid:${TWA.uuidFor("a").slice(0, 8)}`).titles, ["Plain"]);
    assert.deepStrictEqual(hits("uuid:a").titles, ["Plain"], "a Trellis id still works");
    assert.deepStrictEqual(TWA.uuidMatch("abcdef01", tasks).sort(), ["c", "d"]);
  } finally { delete globalThis.TWA; }
});
t("WS2-U03 an ambiguous prefix is an error naming the count, and matches nothing", () => {
  globalThis.TWA = TWA;
  try {
    const r = hits("uuid:abcdef01");
    assert.deepStrictEqual(r.titles, []);
    assert.deepStrictEqual(r.errors, ["The uuid prefix 'abcdef01' matches 2 tasks. Type more of it."]);
    assert.deepStrictEqual(hits("uuid:abcdef01-0000-4000-8000-000000000002").titles, ["Twin two"]);
  } finally { delete globalThis.TWA; }
});

/* ---------- G6 ---------- */
const gh = GX.normalizeGithub([{ number: 42, title: "Fix the login page", body: "Steps", state: "open", html_url: "https://github.com/acme/web/issues/42", updated_at: "2026-12-10T08:00:00Z", repository_url: "https://api.github.com/repos/acme/web", labels: [{ name: "bug" }, { name: "P1" }, { name: "area/ui" }, { name: "wontmap" }] }]);
const rm = W5B.normalizeRedmine([{ id: 77, subject: "Printer jams", status: { id: 1, name: "New" }, updated_on: "2026-12-10T08:00:00Z", project: { name: "Office" }, tracker: { name: "Support" }, priority: { name: "Normal" } }], "https://rm.example/");
const jira = W10I.normalizeJira([{ id: "10001", key: "OPS-1", fields: { summary: "Rotate certs", status: { statusCategory: { key: "new" } }, labels: ["infra"], updated: "2026-12-10T08:00:00.000+0000", project: { key: "OPS", name: "Operations" } } }], "https://acme.atlassian.net");

t("WS2-U04 placeholders: the raw title, repo, number, id, state, labels and url of GitHub, Redmine and Jira items", () => {
  assert.deepStrictEqual(W10I.tplVars(gh[0]), { title: "Fix the login page", repo: "acme/web", number: "42", id: "acme/web#42", state: "open", labels: "bug, P1, area/ui, wontmap", url: "https://github.com/acme/web/issues/42" });
  assert.deepStrictEqual(W10I.tplVars(rm[0]), { title: "Printer jams", repo: "Office", number: "77", id: "#77", state: "open", labels: "Support", url: "https://rm.example/issues/77" });
  const j = W10I.tplVars(jira[0]); assert.deepStrictEqual([j.title, j.repo, j.number, j.id], ["Rotate certs", "Operations", "1", "OPS-1"]);
  assert.deepStrictEqual(W10I.tplVars({ key: "x", title: "Ends with (a note) here (#9)", ref: { id: 9 } }).title, "Ends with (a note) here", "only the identifier suffix is cut");
});
t("WS2-U05 title and project templates; an unknown placeholder stays as typed and is flagged", () => {
  const src = { titleTpl: "[{repo}] {title} #{number} {nope}", projectTpl: "GH {repo}" };
  const [g] = W10I.applyTemplates(gh, src);
  assert.strictEqual(g.title, "[acme/web] Fix the login page #42 {nope}");
  assert.strictEqual(g.tplProject, "GH acme/web");
  assert.deepStrictEqual(W10I.unknownPlaceholders(src.titleTpl + " " + src.projectTpl), ["{nope}"]);
  assert.deepStrictEqual(W10I.unknownPlaceholders("{title} ({repo}#{number}) {id} {state} {labels} {url}"), []);
  assert.strictEqual(W10I.applyTemplates(rm, { titleTpl: "{title} [{labels}]" })[0].title, "Printer jams [Support]");
  assert.strictEqual(W10I.applyTemplates(gh, {}), gh, "nothing set: the items pass unchanged");
  assert.strictEqual(W10I.applyTemplates(gh, { titleTpl: "{nothing}" })[0].title, "{nothing}");
  assert.strictEqual(W10I.applyTemplates(gh, { titleTpl: "   " })[0].title, gh[0].title, "an empty result keeps the item's title");
});
t("WS2-U06 label map text: label = target lines; unreadable lines reported", () => {
  const r = W10I.parseLabelMap("bug = tag:defect\nP1 -> priority:H\narea/ui → prop:Area=UI\n# a comment\n\nwontmap = tag:\nbad line\nx = priority:Z\ny = prop:NoValue");
  assert.deepStrictEqual(r.map, [{ label: "bug", to: "tag:defect" }, { label: "P1", to: "priority:H" }, { label: "area/ui", to: "prop:Area=UI" }, { label: "wontmap", to: "tag:" }]);
  assert.deepStrictEqual(r.bad, ["bad line", "x = priority:Z", "y = prop:NoValue"]);
  assert.strictEqual(W10I.labelMapText(r.map), "bug = tag:defect\nP1 = priority:H\narea/ui = prop:Area=UI\nwontmap = tag:");
  assert.deepStrictEqual(W10I.labelTarget("priority:3"), { priority: 3 }); assert.deepStrictEqual(W10I.labelTarget("#chores"), { tag: "chores" });
});
t("WS2-U07 label map applied: renamed tag, dropped tag, priority (highest wins), property; other labels stay", () => {
  const map = W10I.parseLabelMap("BUG = tag:defect\nP1 = priority:H\nP3 = priority:L\narea/ui = prop:Area=UI\nwontmap = tag:").map;
  const [g] = W10I.applyTemplates(GX.normalizeGithub([{ number: 42, title: "X", state: "open", repository_url: "https://api.github.com/repos/acme/web", labels: [{ name: "bug" }, { name: "P3" }, { name: "P1" }, { name: "area/ui" }, { name: "wontmap" }, { name: "keep me" }] }]), { labelMap: map });
  assert.deepStrictEqual(g.labels, ["defect", "keep me"]);
  assert.strictEqual(g.priority, 3);
  assert.deepStrictEqual(g.props, { Area: "UI" });
});
t("WS2-U08 through the sync plan: the new task gets the templated title and mapped tags and priority; a template change retitles it", () => {
  const src = { titleTpl: "{title} ({id})", labelMap: W10I.parseLabelMap("bug = tag:defect\nP1 = priority:H").map };
  const items = W10I.applyTemplates(gh, src);
  const plan = GX.planSource(items, [], { system: "github", now: Date.parse("2026-12-11T09:00:00Z") });
  const c = plan.ops.find(o => o.type === "create");
  assert.strictEqual(c.fields.title, "Fix the login page (acme/web#42)");
  assert.deepStrictEqual(c.fields.tags, ["defect", "area/ui", "wontmap"]);
  assert.strictEqual(c.fields.priority, 3);
  const task = Object.assign({ id: "t1", status: "next", updatedAt: Date.parse("2026-12-11T09:00:00Z") }, c.fields, { ext: Object.assign({}, c.ext, { syncedAt: Date.parse("2026-12-11T09:00:01Z") }) });
  const again = GX.planSource(W10I.applyTemplates(gh, Object.assign({}, src, { titleTpl: "#{number} {title}" })), [task], { system: "github", now: Date.parse("2026-12-11T10:00:00Z") });
  const u = again.ops.find(o => o.type === "update");
  assert.strictEqual(u && u.patch.title, "#42 Fix the login page");
});
t("WS2-U09 Redmine: project from the template, title from its own fields", () => {
  const [r] = W10I.applyTemplates(rm, { titleTpl: "RM-{number}: {title}", projectTpl: "Redmine / {repo}" });
  assert.strictEqual(r.title, "RM-77: Printer jams"); assert.strictEqual(r.tplProject, "Redmine / Office");
  const c = GX.planSource([r], [], { system: "redmine", now: Date.now() }).ops[0];
  assert.strictEqual(c.fields.title, "RM-77: Printer jams"); assert.strictEqual(c.item.tplProject, "Redmine / Office");
});

console.log(`ws2-gaps.test.js: ${n} checks passed`);
