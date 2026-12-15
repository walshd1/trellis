/* The html tag in the browser: render functions converted to it give the same markup as before, checked in the real
 * page because the code they use (Plane, PLV, rowsList, the Home layout) is too wide to stand in for in a vm.
 *   HT-15 js/plane/home-ui.js custom analytics (every X axis, with and without a segment, count and points, all projects
 *         and one), the Home page (editing on and off) and each built-in widget: the same HTML as before
 *   HT-16 js/plane/home-widgets.js quick links, dashboards (bars, pie, line, table, number; a project, a filter, no
 *         source), status updates, the Add a widget bar and the edit-link dialog: the same HTML as before
 * Each test renders with the current files, then runs app/test/fixtures/html-tag/<file>.before.js (the file before the
 * conversion) in the same page over the same data, hostile names, colours and addresses included (ids with markup are dropped when settings load), and requires
 * every piece of markup to match. The vm tests of the html tag are app/test/html-tag.test.js.
 * Run: node app/test/html-tag.smoke.js   (ONLY=HT-15 runs one). */
"use strict";
const path = require("path");
const { suite } = require("./smoke-lib.js");
const { T, run } = suite("html-tag smoke");
const fixture = name => "file://" + path.join(__dirname, "fixtures", "html-tag", name + ".before.js"); // a file of the app's own origin: the page's CSP allows no inline script
const O = { time: "2026-11-16T10:00:00" };

/* The same data for both tests: a project, fourteen items (more than a widget lists), a cycle, stickies, a saved filter,
   status updates and every Home widget kind, with markup, quotes and ampersands in every name the user can type. */
const SEED = () => {
  const X = `<img src=x onerror="alert(1)">'&amp;"`;
  const p = createProject({ name: "Web " + X }); p.identifier = "WEB"; p.states = Plane.defaultStates(newId); p.estimate = { type: "points", values: [1, 2, 3, 5, 8] };
  p.updates = [{ id: "u1", at: Date.now() - 864e5, status: "risk", text: "Late " + X }]; saveProject(p);
  S.settings.myName = "Priya";
  S.settings.cycles = [{ id: "cy1", name: "Sprint " + X, start: "2026-11-09", end: "2026-11-22", updates: [{ id: "u2", at: Date.now(), status: "on", text: X }] }];
  S.settings.stickies = [{ id: "st1", title: "Note " + X, body: "Body " + X, color: "red;background:url(x)" }, { id: "st2", title: "Plain", body: "", color: "#a3e635" }];
  S.settings.filters = [{ id: "f1", name: "Filter " + X, query: "status:next" }];
  const ids = [];
  for (let i = 0; i < 14; i++) {
    ids.push(createTask({ title: `Item ${i} ${X}`, status: i % 3 ? "next" : "done", projectId: p.id, priority: (i % 4) + 1, points: [1, 2, 3, 5, 8][i % 5], assignees: i % 2 ? ["Priya", "Ann " + X] : [], createdBy: i % 3 ? "me" : "Other " + X, cycleId: i < 5 ? "cy1" : "" }).id);
  }
  S.settings.homeWidgets = [
    { id: "assigned", on: true }, { id: "created", on: true }, { id: "recent", on: false }, { id: "stickies", on: true }, { id: "cycles", on: true }, { id: "work", on: true },
    { id: "plr-links-1", on: true, kind: "links", name: "Links " + X, links: [{ id: "l1", title: "Docs " + X, url: `https://example.com/?a=1&b="x"` }, { id: "l2", title: "", url: "javascript:alert(1)" }] },
    { id: "plr-links-2", on: true, kind: "links", links: [] },
    { id: "plr-updates-1", on: true, kind: "updates" },
  ].concat(["bar", "pie", "line", "table", "number"].flatMap((c, i) => [
    { id: `plr-dash-${c}-p`, on: true, kind: "dash", name: c + " " + X, chart: c, src: "project:" + p.id, axis: ["state", "priority", "assignee", "label", "project"][i] },
    { id: `plr-dash-${c}-f`, on: true, kind: "dash", chart: c, src: "filter:f1", axis: "assignee" },
    { id: `plr-dash-${c}-0`, on: i % 2 === 0, kind: "dash", chart: c, src: "project:none" },
  ]));
  saveSettings();
  return { pid: p.id };
};

/* Every piece of Home markup the two files make, keyed by what it is. Runs in the page. */
const SNAP = ([pid, which]) => {
  const out = {}; const u = PLH._h.ui();
  if (which === "ui") {
    const axes = Plane.X_AXES.map(a => a[0]).concat(["assignee"]);
    axes.forEach((x, i) => [["", "count", ""], [axes[(i + 1) % axes.length], "points", pid], ["assignee", "count", pid]].forEach(([seg, y, scope]) => {
      Object.assign(u, { x, seg: seg === x ? "" : seg, y, scope });
      out[`analytics x=${x} seg=${u.seg} y=${y} scope=${scope}`] = PLH.analyticsHTML();
    }));
    Object.assign(u, { x: "stateGroup", seg: "priority", y: "count", scope: "" });
    [false, true].forEach(ed => { u.edit = ed; out["home edit=" + ed] = BODY["plh-home"]({ kind: "plh-home" }); });
    u.edit = false;
    ["assigned", "created", "recent", "stickies", "cycles", "work"].forEach(id => { out["widget " + id] = PLH.wdef({ id }).html(); });
    const keep = S.settings.stickies, cy = S.settings.cycles; S.settings.stickies = []; S.settings.cycles = [];
    ["stickies", "cycles"].forEach(id => { out["widget empty " + id] = PLH.wdef({ id }).html(); });
    S.settings.stickies = keep; S.settings.cycles = cy;
  } else {
    S.settings.homeWidgets.filter(w => w.kind).forEach(w => { const d = PLH.wdef(w); out["title " + w.id] = d.title(); out["widget " + w.id] = d.html(); });
    let vb = document.getElementById("viewBody"); vb.querySelectorAll(".plr-addw").forEach(e => e.remove());
    AFTER.filter(f => String(f).includes("plr-addw")).pop()({ kind: "plh-home" }); const bar = vb.querySelector(".plr-addw"); out.addBar = bar ? bar.outerHTML : "(none)"; if (bar) bar.remove();
    const om = openModal; let got = "(none)"; openModal = h => { got = h; };
    try { ACT["plr-l-edit"]({ dataset: { w: "plr-links-1", v: "l1" } }); } finally { openModal = om; }
    out.editLink = got;
  }
  return out;
};

/** Where two strings first differ, with some context. */
const at = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `\nat ${i}\nnow:    ${a.slice(Math.max(0, i - 200), i + 300)}\nbefore: ${b.slice(Math.max(0, i - 200), i + 300)}`; };

/* Renders with the current files, swaps in the fixture (dropping the current file's widget kind and Add a widget bar so
   the fixture's own are the ones used) and renders again. */
const compare = async (p, ev, ok, which, files) => {
  const { pid } = await ev(SEED);
  await ev(() => Lazy.load("planehome"));
  const now = await ev(SNAP, [pid, which]);
  const k0 = await ev(() => [PLH.kinds.length, AFTER.length]);
  for (const f of files) await p.addScriptTag({ url: fixture(f) });
  if (files.includes("home-widgets")) await ev(([k, a]) => { PLH.kinds.splice(k - 1, 1); AFTER.splice(a - 1, 1); }, k0);
  const before = await ev(SNAP, [pid, which]);
  const keys = Object.keys(now);
  ok(keys.length > 8 && keys.join() === Object.keys(before).join(), `${keys.length} pieces of markup rendered both ways`);
  const diff = keys.filter(k => now[k] !== before[k]);
  ok(!diff.length, "the same HTML as before the html tag" + (diff.length ? ": differs in " + diff.join(", ") + at(now[diff[0]], before[diff[0]]) : ""));
  const bad = keys.filter(k => !k.startsWith("title ") && /<img src=x/.test(now[k])); // a title is text: the Home page escapes it
  ok(!bad.length, "no hostile name reaches the markup unescaped (titles are text)" + (bad.length ? ": " + bad.map(k => k + " " + now[k].slice(Math.max(0, now[k].indexOf("<img src=x") - 300), now[k].indexOf("<img src=x") + 60)).join("\n") : ""));
  return now;
};

run(async () => {
  await T("HT-15", async ({ p, ev, ok }) => { // js/plane/home-ui.js
    const now = await compare(p, ev, ok, "ui", ["home-ui"]);
    ok(/plh-stickies/.test(now["widget stickies"]) && /<svg/.test(now["analytics x=stateGroup seg= y=count scope="]) && /and \d+ more/.test(now["widget created"]), "the checked markup holds the widgets, the chart and the and-more line");
  }, O);
  await T("HT-16", async ({ p, ev, ok }) => { // js/plane/home-widgets.js (home-ui.js's fixture first: the group's order)
    const now = await compare(p, ev, ok, "widgets", ["home-ui", "home-widgets"]);
    ok(["pie", "line", "table", "number", "bar"].every(c => Object.keys(now).some(k => k.includes("dash-" + c))) && /plr-addw/.test(now.addBar) && /plr-l-save/.test(now.editLink), "every dashboard chart, the Add a widget bar and the edit-link dialog are checked");
  }, O);
});
