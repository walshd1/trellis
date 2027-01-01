/* The html tagged template (js/core/html-tag.js, global HtmlTag) and the render functions converted to it.
 *   HT-01 html`` escapes every interpolated value (& < > " ' as js/core/core.js esc), null / undefined as ""; numbers as text
 *   HT-02 nested html`` results, arrays (joined, each item by the same rule) and raw() (also through rawOf) are kept as they are; raw is explicit
 *   HT-03 the result is frozen safe markup; html called as a plain function throws
 *   HT-04 js/plane/home-widgets.js quick links widget: the same HTML as before the conversion for the same inputs
 *   HT-05 js/plane/home-widgets.js edit-link dialog: the same HTML as before
 *   HT-06 js/plane/home-widgets.js status updates widget: the same HTML as before
 *   HT-07 js/objects/files.js Files library (table, filters, sort headers, empty states): the same HTML as before
 *   HT-08 js/objects/files.js a file's page (rename form, read-only space, tags, properties, uses): the same HTML as before
 *   HT-09 js/objects/files.js the delete dialog, with and without objects that use the file: the same HTML as before
 *   HT-10 js/objects/files.js previews (image, audio, video, PDF, none): the same HTML as before
 *   HT-11 js/ai/ai-build.js the review list of a plan (open, applied, undone, picked or not) and the review dialog: same HTML
 *   HT-12 js/ai/ai-build.js the Starter space dialog and its result, waiting and error states: the same HTML as before
 *   HT-13 js/ai/ai-context.js the attachment, collection and whole-workspace pickers (empty, full, encrypted): same HTML
 *   HT-14 js/ai/ai-canvas.js the Brainstorm, Make it real and Touch up dialogs: the same HTML as before (and Make it real
 *         still hands the cleaned page to its frame)
 *   HT-34 a file that reads HtmlTag is never fetched on its own before js/core/html-tag.js: a direct lzSrc / loadJs / lzJS of it
 *         names the tag first in the same chain (Lazy.load does that for every group's files)
 *   HT-86 a file whose code runs at the top level (not in a function) takes html, raw, rawOf and icH with var, never const or
 *         let: those are globals then, and a second classic script that declares the same global const fails to load
 * HT-07 to HT-14 run app/test/fixtures/html-tag/files.before.js, ai-build.before.js, ai-context.before.js and
 * ai-canvas.before.js (the files before the conversion)
 * and the current files in two vms with the same stubs and inputs, hostile names, tags and ids included.
 * HT-04 to HT-06 are characterisation tests: reference() below holds the three functions exactly as they were written with
 * hand-escaped template literals (commit 9a676cc2), and each is run against js/plane/home-widgets.js as it is now (loaded
 * in a vm with stub globals), with ordinary and hostile inputs (markup, quotes, ampersands, javascript: URLs, missing
 * fields). Run: node app/test/html-tag.test.js */
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
// esc exactly as js/core/core.js defines it (the page's one escaper)
const escLine = read("js/core/core.js").split("\n").find(l => l.startsWith("const esc = "));
assert.ok(escLine, "js/core/core.js defines esc");
const esc = vm.runInNewContext("(" + escLine.replace(/^const esc = /, "").replace(/;\s*$/, "") + ")");
globalThis.esc = esc;
const HT = require("../js/core/html-tag.js");
const { html, raw, rawOf, isSafe } = HT;

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const HOSTILE = [`<script>alert(1)</script>`, `"><img src=x onerror=alert(1)>`, `' onmouseover='x`, `a & b &amp; c`, `Tom's "quote"`, `été → 😀`, ``, `{name}`];

ok("HT-01 every value is escaped by default", () => {
  for (const v of HOSTILE) assert.equal(String(html`<b title="${v}">${v}</b>`), `<b title="${esc(v)}">${esc(v)}</b>`);
  assert.equal(String(html`<i>${null}${undefined}</i>`), "<i></i>");
  assert.equal(String(html`${0}|${12.5}|${false}|${true}`), "0|12.5|false|true");
  assert.equal(String(html`no values`), "no values");
  assert.equal(String(html`<a>${{ toString: () => "<x>" }}</a>`), "<a>&lt;x&gt;</a>", "an object is escaped through its text");
});

ok("HT-02 nested templates, arrays and raw() keep their markup; plain strings in arrays are escaped", () => {
  const inner = html`<b>${"<i>"}</b>`;
  assert.equal(String(html`<p>${inner}</p>`), "<p><b>&lt;i&gt;</b></p>");
  assert.equal(String(html`<ul>${["a<", "b&"].map(x => html`<li>${x}</li>`)}</ul>`), "<ul><li>a&lt;</li><li>b&amp;</li></ul>");
  assert.equal(String(html`${["<x>", ["<y>", raw("<z/>")]]}`), "&lt;x&gt;&lt;y&gt;<z/>", "nested arrays: strings escaped, raw kept");
  assert.equal(String(html`${[]}`), "");
  assert.equal(String(html`<p>${raw("<svg></svg>")}</p>`), "<p><svg></svg></p>");
  assert.equal(String(raw(null)), ""); assert.equal(raw(inner), inner, "raw of safe markup is the same object");
  assert.equal(String(html`${"<b>"}`.toString()), "&lt;b&gt;");
  assert.equal(`${html`<b>${"&"}</b>`}`, "<b>&amp;</b>", "a template literal gives the markup");
  const bold = rawOf((a, b) => `<b>${a}${b}</b>`); assert.equal(String(html`<p>${bold(1, 2)}</p>`), "<p><b>12</b></p>", "rawOf: a helper's markup kept, its arguments passed on");
});

ok("HT-03 the result is frozen safe markup; html is only a tag", () => {
  const h = html`<b>${"x"}</b>`;
  assert.ok(isSafe(h) && isSafe(raw("x")) && !isSafe("<b>x</b>") && !isSafe(null));
  assert.ok(Object.isFrozen(h) && Object.isFrozen(HT));
  assert.throws(() => { "use strict"; h.s = "<script>"; }, TypeError);
  assert.throws(() => html("<b>x</b>"), TypeError);
});

/* ---------- the converted render functions ---------- */
// the same helper stubs for the reference and for the file
const ICONS = { link: "<path d=\"M1 1\"/>", edit: "<path d=\"M2 2\"/>", x: "<path d=\"M3 3\"/>", chart: "", list: "" };
const icLine = read("js/core/core.js").split("\n").find(l => l.startsWith("const ic = "));
const ic = vm.runInNewContext("(" + icLine.replace(/^const ic = /, "").replace(/;\s*$/, "") + ")", { ICONS });
const LX = (k, fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, x) => (v && v[x] != null ? String(v[x]) : m));
const T = (k, fb, v) => LX("plx." + k, fb, v);
const safeHttp = u => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
const latestOf = o => (o.updates || [])[0] || null;
const badgeOf = o => { const u = latestOf(o); return u ? `<span class="chip plr-badge" title="${esc(u.status)}">${esc(u.status)}</span>` : ""; };

/** The three functions as they were before the html tag (hand-escaped template literals), verbatim. */
function reference({ S, activeProjects, wOf, badge, latest }) {
  function linksHTML(w) {
    const ls = Array.isArray(w.links) ? w.links : [];
    return `<div class="plr-links">${ls.map((l, i) => `<div class="plr-link"><a href="${esc(safeHttp(l.url) || "#")}" target="_blank" rel="noopener noreferrer">${ic("link", "i mini")}${esc(l.title || l.url)}</a><span class="hstack"><button type="button" class="icon-btn sm" data-act="plr-l-move" data-w="${esc(w.id)}" data-v="${esc(l.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(T("moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="plr-l-edit" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("editLink", "Edit {name}", { name: l.title || l.url }))}">${ic("edit")}</button><button type="button" class="icon-btn sm" data-act="plr-l-del" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("delLink", "Delete {name}", { name: l.title || l.url }))}">${ic("x")}</button></span></div>`).join("") || `<p class="muted">${esc(T("noLinks", "No links yet."))}</p>`}</div>`
      + `<form class="hstack plr-lf" data-form="plr-l-add" data-w="${esc(w.id)}"><input class="ctl sm" name="title" maxlength="120" placeholder="${esc(LX("sort.title", "Title"))}" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl sm" name="url" required placeholder="https://" aria-label="${esc(LX("dx.em.url", "Address"))}"><button class="btn sm">${esc(T("addLink", "Add link"))}</button></form>`;
  }
  const editModal = (el, openModal) => { const w = wOf(el.dataset.w); const l = w && (w.links || []).find(x => x.id === el.dataset.v); if (!l) return; openModal(`<form class="stack" data-form="plr-l-save" data-w="${esc(w.id)}" data-v="${esc(l.id)}"><h2>${esc(T("editLinkT", "Edit link"))}</h2><input class="ctl" name="title" value="${esc(l.title || "")}" maxlength="120" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl" name="url" value="${esc(l.url)}" required aria-label="${esc(LX("dx.em.url", "Address"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("drawer.save", "Save"))}</button></div></form>`); };
  function updatesWidget() {
    const objs = activeProjects().map(p => ({ k: "project", o: p, route: "project-" + p.id, name: p.name })).concat((S.settings.cycles || []).filter(c => !c.archivedAt).map(c => ({ k: "cycle", o: c, route: "cycle-" + c.id, name: c.name }))).filter(x => latest(x.o)).sort((a, b) => latest(b.o).at - latest(a.o).at).slice(0, 8);
    return objs.length ? `<div class="list">${objs.map(x => `<button type="button" class="row plr-uw" data-act="nav" data-route="${esc(x.route)}">${badge(x.o)}<b>${esc(x.name)}</b><span class="muted pl-small">${esc(String(latest(x.o).text || "").slice(0, 80))}</span></button>`).join("")}</div>` : `<p class="muted">${esc(T("upNoneHome", "Post an update on a project or cycle to see it here."))}</p>`;
  }

  return { linksHTML, editModal, updatesWidget };
}

/** js/plane/home-widgets.js loaded in a vm with the stubs; → {kinds (PLH.kinds), ACT, ctx}. */
function loadWidgets(state) {
  const ctx = {
    console, document: {}, esc, ic, LX, LXP: p => (k, fb, v) => LX(p + k, fb, v), newId: () => "id1", S: state.S, ACT: {}, AFTER: [], BODY: {},
    PLH: { kinds: [] }, PlaneUpdates: { badge: badgeOf, latest: latestOf }, addStyle: () => {}, saveSettings: () => {}, renderBody: () => {},
    activeProjects: state.activeProjects, openModal: h => { state.modal = h; }, toast: () => {},
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" });
  vm.runInContext(read("js/plane/home-widgets.js"), ctx, { filename: "js/plane/home-widgets.js" });
  return ctx;
}
const widget = (ctx, w) => ctx.PLH.kinds.reduce((d, k) => d || k(w), null);

const LINK_SETS = [
  [],
  [{ id: "l1", title: "Docs", url: "https://example.com/docs" }],
  [{ id: "l1", title: "", url: "https://example.com/?a=1&b=2" }, { id: "l\"2", url: "javascript:alert(1)" }, { id: "l3", title: HOSTILE[0], url: "http://x.test/\"onmouseover" }],
  HOSTILE.map((t, i) => ({ id: "h" + i + HOSTILE[i], title: t, url: i % 2 ? "https://h.test/" + i : t })),
  [{ id: undefined, title: undefined, url: undefined }, { id: 5, title: 7, url: 9 }],
];
const WIDGET_IDS = ["w1", "w\"<2>&'", "plr-links-abc"];

ok("HT-04 quick links widget: identical HTML for the same links, hostile ones included", () => {
  let cases = 0;
  for (const id of WIDGET_IDS) for (const links of LINK_SETS.concat([undefined, "not a list"])) {
    const w = { id, kind: "links", links };
    const S = { settings: { homeWidgets: [w] } };
    const ref = reference({ S, activeProjects: () => [], wOf: x => (x === id ? w : null) });
    const ctx = loadWidgets({ S, activeProjects: () => [] });
    const got = widget(ctx, w).html();
    assert.equal(typeof got, "string", "the widget still hands back a string");
    assert.equal(got, ref.linksHTML(w), JSON.stringify(links)); cases++;
  }
  assert.ok(cases >= 20);
});

ok("HT-05 edit-link dialog: identical HTML", () => {
  for (const id of WIDGET_IDS) for (const links of LINK_SETS) for (const l of links) {
    const w = { id, kind: "links", links };
    const state = { S: { settings: { homeWidgets: [w] } }, activeProjects: () => [] };
    const ctx = loadWidgets(state);
    const el = { dataset: { w: id, v: l.id } };
    let want = null; reference({ S: state.S, activeProjects: () => [], wOf: x => (x === id ? w : null) }).editModal(el, h => { want = h; });
    state.modal = undefined; ctx.ACT["plr-l-edit"](el);
    assert.equal(state.modal, want, JSON.stringify(l));
    assert.ok(want === null || (typeof state.modal === "string" && state.modal.length > 0));
  }
});

ok("HT-06 status updates widget: identical HTML, empty and full", () => {
  const proj = (id, name, text, status) => ({ id, name, updates: text === null ? [] : [{ at: 1000 + id.length, text, status }] });
  const sets = [
    [[], []],
    [[proj("p1", "Plain", "On track", "on_track")], []],
    [HOSTILE.map((h, i) => proj("p" + i + h, h, h + " ".repeat(90) + "tail", h)), [{ id: "c\"1", name: HOSTILE[1], updates: [{ at: 5, text: HOSTILE[0], status: "<b>" }] }, { id: "c2", name: "old", archivedAt: 1, updates: [{ at: 9, text: "x" }] }]],
    [[proj("p1", "no update", null)], [{ id: "c1", name: "none" }]],
  ];
  for (const [projects, cycles] of sets) {
    const S = { settings: { cycles } };
    const ref = reference({ S, activeProjects: () => projects, wOf: () => null, badge: badgeOf, latest: latestOf });
    const ctx = loadWidgets({ S, activeProjects: () => projects });
    const got = widget(ctx, { id: "u", kind: "updates" }).html();
    assert.equal(typeof got, "string");
    assert.equal(got, ref.updatesWidget(), JSON.stringify(projects.map(p => p.name)));
  }
});


/* ---------- js/objects/files.js ---------- */
/** One files.js (the old fixture or the current file) in a vm with stub globals over the given entries. */
function loadFiles(file, st) {
  const doc = { addEventListener: () => {}, getElementById: id => (id === "foPrev" ? st.el || null : null), querySelector: () => null, createElement: () => ({}) };
  const rows = { "t\"1": { r: "task-t\"1", t: HOSTILE[0], i: "<b>i</b>" }, p2: { r: "page-p2", t: "Plain & simple", i: "" } };
  const ctx = {
    console, document: doc, esc, ic, LX, L: k => "L:" + k, LXP: p => (k, fb, v) => LX(p + k, fb, v), S: st.S, ACT: {},
    FileObj: { index: () => st.entries, filter: l => l, sortBy: l => l, recId: id => "fo-" + id },
    Store: { on: () => {}, all: () => [] }, OrgWs: { multi: () => false }, TrellisSpaces: { isSpaceWs: ws => ws === "space", readOnly: () => true },
    OM: { row: id => rows[id] || null, route: r => r.r, icon: r => r.i, title: r => r.t },
    AFP: { iconHTML: i => (i ? `<span class="ico">${i}</span>` : "") }, attSrc: a => a.url, fmtSize: n => (n == null ? "?" : n + " B"),
    lzJS: () => new Promise(() => {}), // the PDF page's lazy section (js/objects/file-marks.js) is not loaded here
    openModal: h => { st.modal = h; }, addStyle: () => {}, renderBody: () => {}, toast: () => {}, Promise, Object, Array, Set, Date, String, Math,
    URL: { createObjectURL: () => "blob:x/1\"2", revokeObjectURL: () => {} }, Blob: function Blob() {}, fetch: async () => ({ blob: async () => st.blob }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" });
  vm.runInContext(read(file) + "\n;globalThis.FilesUI = FilesUI;", ctx, { filename: file });
  return ctx;
}
const OLD = "test/fixtures/html-tag/files.before.js", NEW = "js/objects/files.js";
const FILE_SETS = [
  [],
  [{ id: "a1", name: "photo.png", kind: "image", type: "image/png", size: 12, addedAt: 0, tags: [], uses: [], ws: "default", att: { url: "https://x.test/a.png" } }],
  HOSTILE.map((h, i) => ({ id: "h" + i + h, name: h, kind: ["image", "pdf", "audio", "video", "text", "other"][i % 6], type: i % 2 ? "image/svg+xml" : "text/plain", size: i ? i * 10 : undefined,
    addedAt: i ? 1700000000000 + i : 0, tags: i % 3 ? [h, "t" + i] : [], uses: i % 2 ? [{ id: "t\"1" }, { id: "missing" }, { id: "p2" }] : [{ id: "missing" }],
    ws: i === 3 ? "space" : "default", rec: i % 4 ? { id: "fo-" + h } : null, owner: i === 5 ? { id: "p2" } : null, att: { url: i % 2 ? "javascript:" + h : "https://x.test/" + h } })),
];
const UIS = [{ q: "", kind: "", tag: "", sort: "added", dir: -1 }, { q: HOSTILE[1], kind: "image", tag: HOSTILE[2], sort: "name", dir: 1 }, { q: "x", kind: "pdf", tag: "t1", sort: "uses", dir: -1 }];
const pair = (entries, ui, foRen) => [OLD, NEW].map(f => { const st = { S: { ui: { fo: Object.assign({}, ui), foRen } }, entries }; return { st, F: loadFiles(f, st).FilesUI }; });

ok("HT-07 Files library: identical HTML for the same files and filters, hostile ones included", () => {
  let cases = 0;
  for (const entries of FILE_SETS) for (const ui of UIS) {
    const [a, b] = pair(entries, ui);
    const got = b.F.body({ kind: "om-files" });
    assert.equal(typeof got, "string", "body still hands back a string");
    assert.equal(got, a.F.body({ kind: "om-files" }), JSON.stringify(ui)); cases++;
  }
  assert.ok(cases >= 9);
});

ok("HT-08 a file's page: identical HTML, renaming, read-only, missing file", () => {
  let cases = 0;
  for (const entries of FILE_SETS) for (const id of entries.map(e => e.id).concat(["gone"])) for (const ren of [null, id]) {
    const [a, b] = pair(entries, UIS[0], ren);
    const got = b.F.body({ kind: "om-file", attId: id });
    assert.equal(typeof got, "string");
    assert.equal(got, a.F.body({ kind: "om-file", attId: id }), id); cases++;
  }
  assert.ok(cases >= 18);
});

ok("HT-09 the delete dialog: identical HTML with and without objects that use the file", () => {
  let cases = 0;
  for (const entries of FILE_SETS) for (const e of entries) {
    const [a, b] = pair(entries, UIS[0]);
    a.F.askRemove(e.id); b.F.askRemove(e.id);
    assert.equal(b.st.modal, a.st.modal, e.id);
    assert.ok(b.st.modal === undefined || typeof b.st.modal === "string"); if (b.st.modal) cases++;
  }
  assert.ok(cases >= 5, "dialogs opened outside read-only spaces");
});

/* ---------- js/ai/ai-build.js ---------- */
/** One ai-build.js (the old fixture or the current file) in a vm with stub globals; → {AIB, st}. */
function loadBuild(file, st) {
  const tasks = { t1: { id: "t1", title: HOSTILE[1] }, "t\"2": { id: "t\"2", title: "Plain & simple" } }, projects = { p1: { id: "p1", name: HOSTILE[0] } };
  const ctx = {
    console, esc, ic, LX, LXP: p => (k, fb, v) => LX(p + k, fb, v), recentLog: () => [], SafeJSON: { list: v => (Array.isArray(v) ? v : []) },
    S: { tasks, projects, settings: {} }, Sandbox: { active: false }, isLocked: () => false, isDoneStatus: () => false, today: () => "2026-12-15", ACT: {}, AFTER: [], BODY: {}, PRIO_NAMES: ["None", "Low", "Medium", "High", "Urgent", "Do now"],
    openModal: h => { st.modal = h; }, addStyle: () => {}, toast: () => {}, scheduleRender: () => {}, $$: () => [], CSS: { escape: x => x },
    document: { querySelector: sel => (sel === "#modalWrap .aib-st-out" ? st.out : null) }, Promise, Object, Array, String, Map, JSON, Math, Number, Error,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.AFA = { status: () => (st.aiOff ? { ok: false, why: "<off>" } : { ok: true }), askJSON: async () => { if (st.fail) throw new Error(st.fail); return st.reply; } };
  vm.createContext(ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" });
  vm.runInContext(read(file), ctx, { filename: file });
  return { AIB: ctx.AIB, ACT: ctx.ACT };
}
const OLD_B = "test/fixtures/html-tag/ai-build.before.js", NEW_B = "js/ai/ai-build.js";
const CHANGES = [
  [],
  [{ do: "create_task", title: HOSTILE[0], due: "2026-12-01", status: "next", tags: ["a<b", "c"], priority: "urgent", project: "p1" }],
  HOSTILE.map((h, i) => [{ do: "create_project", name: h, ref: "r" + i, notes: h }, { do: "create_task", title: h + i, project: "r" + i }, { do: "update_task", id: i % 2 ? "t1" : "t\"2", title: h, status: "someday" },
    { do: "complete_task", id: "t1" }, { do: "update_project", id: "p1", name: h, notes: h }, { do: "create_page", title: h, body: h + "\n" + h }, { do: "bogus" }][i % 7]),
];
const STATES = [["open", null], ["open", [false, true]], ["applied", null], ["undone", null], ["dropped", null]];

ok("HT-11 AI builder review list and review dialog: identical HTML for every plan state, hostile text included", () => {
  let cases = 0;
  for (const changes of CHANGES) for (const [state, pick] of STATES) for (const extra of [undefined, { applyLabel: HOSTILE[2] }]) {
    const out = [OLD_B, NEW_B].map(f => {
      const st = {}; const { AIB } = loadBuild(f, st);
      const { ops, skipped } = AIB.norm(changes);
      const p = AIB.plan(ops, skipped + (state === "undone" ? 2 : 0), extra); p.state = state; p.n = ops.length; if (pick) p.pick = ops.map((o, i) => pick[i % 2]);
      const h = AIB.planHTML(p); AIB.review(ops, HOSTILE[cases % HOSTILE.length], skipped);
      return { h, modal: st.modal };
    });
    assert.equal(typeof out[1].h, "string", "planHTML still hands back a string");
    assert.equal(out[1].h, out[0].h, JSON.stringify(changes).slice(0, 80) + " " + state);
    assert.equal(out[1].modal, out[0].modal); cases++;
  }
  assert.ok(cases >= 30);
});

const OLD_C = "test/fixtures/html-tag/ai-context.before.js", NEW_C = "js/ai/ai-context.js";
/* ---------- js/ai/ai-context.js ---------- */
/** ai-context.js (old fixture or current file) in a vm over a workspace; → {AIB (its pick), st}. */
function loadContext(file, st) {
  const ws = st.ws;
  const ctx = {
    console, esc, LX, LXP: p => (k, fb, v) => LX(p + k, fb, v), ACT: {}, addStyle: () => {}, openModal: h => { st.modal = h; }, closeModal: () => {},
    S: { tasks: ws.tasks, projects: ws.projects }, isDoneStatus: t => t.status === "done", allTags: () => ws.tags,
    OrgWs: { multi: () => false, active: () => "default", name: () => ws.name }, TrellisSpaces: { get: () => (ws.e2e ? { e2e: true } : null) },
    DocsOrg: { collections: () => ws.colls, memberIds: c => c.ids, members: () => [] }, Object, Array, String, Math, JSON, Promise,
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.AFP = { pages: () => ws.pages };
  ctx.AIB = { test: {} };
  vm.createContext(ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" });
  vm.runInContext(read(file), ctx, { filename: file });
  return ctx.AIB;
}
const WORKSPACES = [
  { name: "", tasks: {}, projects: {}, pages: [], tags: [], colls: [] },
  { name: HOSTILE[0], e2e: true, tags: ["a<b", "c&d"],
    tasks: Object.fromEntries(HOSTILE.map((h, i) => ["t" + i, { id: "t" + i, title: h, due: i % 2 ? "2026-12-0" + (i + 1) : "", status: i % 3 ? "next" : "waiting", projectId: i % 2 ? "p1" : "", attachments: i % 2 ? [{ id: "a" + i, name: h + ".txt", type: "text/plain" }] : [{ id: "b" + i, name: "", type: "application/pdf" }] }])),
    projects: { p1: { id: "p1", name: HOSTILE[1], notes: HOSTILE[2], attachments: [{ id: "pa", name: HOSTILE[4], type: "text/markdown" }] } },
    pages: [{ id: "g1", title: HOSTILE[5], body: HOSTILE[6] + "\n![x](y) [[z]]", attachments: [{ id: "ga", name: "notes.md", type: "" }] }],
    colls: [{ id: "c1", title: HOSTILE[3], ids: [1, 2, 3] }, { id: "c\"2", ids: [] }] },
];

ok("HT-13 AI context pickers (attachments, a collection, the whole workspace): identical HTML, encrypted space included", () => {
  let cases = 0;
  for (const ws of WORKSPACES) for (const v of ["att", "coll", "ws"]) {
    const out = [OLD_C, NEW_C].map(f => { const st = { ws }; loadContext(f, st).pick(v, () => {}); return st.modal; });
    assert.equal(typeof out[1], "string", v);
    assert.equal(out[1], out[0], v + " " + ws.name); cases++;
  }
  assert.ok(cases === 6);
});

/* ---------- js/ai/ai-canvas.js ---------- */
const OLD_V = "test/fixtures/html-tag/ai-canvas.before.js", NEW_V = "js/ai/ai-canvas.js";
/** ai-canvas.js (old fixture or current file) in a vm over a whiteboard selection; → {AIB, st}. */
function loadCanvas(file, st) {
  const els = new Map(st.sel.map((e, i) => [e.id, e]));
  const R = { st: { pid: "pg", sel: new Set(els.keys()), els }, M: {}, ro: () => false, box: () => ({ x: 1, y: 2, w: 30, h: 40 }), viewCentre: () => ({ x: 0, y: 0 }) };
  const frame = { srcdoc: null };
  const doc = { querySelector: q => (q === "#modalWrap .aib-real" ? frame : null), addEventListener: () => {} };
  class FakeImage { set src(v) { this._s = v; setImmediate(() => this.onload()); } }
  class FakeParser { parseFromString(t) { return { head: { innerHTML: "<style>b{}</style>" }, body: { innerHTML: String(t) }, querySelectorAll: () => [] }; } }
  const ctx = {
    console, esc, ic, LX, LXP: p => (k, fb, v) => LX(p + k, fb, v), ACT: {}, AFTER: [], openModal: h => { st.modal = h; }, closeModal: () => {}, toast: () => {},
    Edgeless: { _: R }, AFP: { get: () => null }, addStyle: () => {}, W11X: { frameOk: [] }, DX: {}, document: doc, Image: FakeImage, DOMParser: FakeParser,
    setTimeout, clearTimeout, setImmediate, Object, Array, String, Math, JSON, Promise, Set, Map, Error,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.AFA = { ask: async () => st.reply };
  ctx.AIB = { gate: () => {}, test: { prompts: [] }, errMsg: e => String(e && e.message) };
  vm.createContext(ctx);
  vm.runInContext(read("js/core/html-tag.js"), ctx, { filename: "js/core/html-tag.js" });
  ctx.NoCode = { frame: (el, h) => { el.srcdoc = h; } }; // the page's own checks the sandbox (no-code.smoke.js)
  vm.runInContext(read(file), ctx, { filename: file });
  return { AIB: ctx.AIB, frame };
}
const SELS = [[], [{ id: "n1", type: "note", md: HOSTILE[0] }, { id: "s1", type: "shape", shape: "rect", text: HOSTILE[1] }], HOSTILE.map((h, i) => ({ id: "x" + i, type: "text", text: h }))];

/** Draw one entry's preview with a files.js (through after(), as the page does); → the preview element's HTML. */
async function previewOf(x, id) {
  const el = { dataset: {}, isConnected: true, innerHTML: "", textContent: "", appendChild(c) { this.innerHTML = "<pre>" + c.textContent + "</pre>"; } };
  x.st.el = el;
  x.F.after({ kind: "om-file", attId: id });
  for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r));
  return el.innerHTML;
}

(async () => {
  let cases = 0;
  for (const entries of FILE_SETS) for (const e of entries) for (const blob of [null, { slice: () => ({ text: async () => "<x> & y" }) }]) {
    const [a, b] = pair(entries, UIS[0]);
    a.st.blob = b.st.blob = blob;
    const want = await previewOf(a, e.id), got = await previewOf(b, e.id);
    assert.equal(got, want, e.id + " " + e.kind); cases++;
  }
  assert.ok(cases >= 18); n++; console.log("  ok - HT-10 previews: identical HTML for every kind, with and without the file's bytes");

  for (const st0 of [{ reply: { name: HOSTILE[0], types: [] } }, { reply: { name: HOSTILE[4], props: [{ ref: "a", name: HOSTILE[1] }], types: [{ ref: "b", name: HOSTILE[2], icon: "x" }], objects: [{ type: "b", title: HOSTILE[5], values: { a: HOSTILE[0] } }], projects: [{ name: HOSTILE[6], tasks: [{ title: HOSTILE[3], due: "2027-01-02" }] }], pages: [{ title: HOSTILE[7] }] } }, { reply: {} }, { fail: HOSTILE[1] }, { aiOff: true }]) {
    const res = [];
    for (const f of [OLD_B, NEW_B]) {
      const st = Object.assign({ out: { innerHTML: "", isConnected: true } }, st0); const { AIB, ACT } = loadBuild(f, st);
      AIB.starter(); const dialog = st.modal;
      const btn = { disabled: false, isConnected: true }; const run = ACT["form:aib-st"]({ d: { value: " " + HOSTILE[3] + " " }, querySelector: () => btn });
      const waiting = st.out.innerHTML; await run;
      res.push({ dialog, waiting, done: st.out.innerHTML });
    }
    assert.equal(typeof res[1].dialog, "string");
    assert.deepEqual(res[1], res[0], JSON.stringify(st0)); cases++;
  }
  n++; console.log("  ok - HT-12 Starter space dialog, waiting, result and error states: identical HTML");

  let vcases = 0;
  for (const sel of SELS) {
    const res = [];
    for (const f of [OLD_V, NEW_V]) {
      const st = { sel, reply: "<p>" + HOSTILE[2] + "</p>" }; const { AIB, frame } = loadCanvas(f, st);
      AIB.wb(); const brain = st.modal; st.modal = undefined;
      await AIB["wb-real"](); const realDlg = st.modal; st.modal = undefined;
      const blk = { querySelector: () => ({ getAttribute: () => "data:image/png;base64,AA" }) };
      await AIB.touchUp({ wrap: { closest: () => null } }, blk); const tu = st.modal;
      res.push({ brain, realDlg, tu, srcdoc: frame.srcdoc, real: AIB.test.real });
    }
    for (const k of ["brain", "realDlg", "tu", "srcdoc"]) assert.equal(typeof res[1][k], sel.length || k === "brain" || k === "tu" ? "string" : typeof res[0][k], k);
    assert.deepEqual(res[1], res[0]); vcases++;
  }
  assert.equal(vcases, 3); n++; console.log("  ok - HT-14 whiteboard AI dialogs (Brainstorm, Make it real, Touch up): identical HTML; the frame gets the cleaned page");


  { // HT-34
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
    const js = walk(path.join(APP, "js")).map(f => ({ rel: path.relative(APP, f).split(path.sep).join("/"), src: fs.readFileSync(f, "utf8") }));
    const users = new Set(js.filter(f => f.rel !== "js/core/html-tag.js" && /=\s*HtmlTag\b/.test(f.src)).map(f => f.rel));
    const bad = [];
    for (const f of js) for (const m of f.src.matchAll(/\b(?:(?:lzSrc|loadJs)\(\s*"(js\/[^"]+)"|lzJS\(\s*"([^"]+)")\s*\)/g)) {
      const src = m[1] || "js/" + m[2] + ".js";
      if (!users.has(src)) continue;
      const line = f.src.slice(f.src.lastIndexOf("\n", m.index) + 1, m.index);
      if (!line.includes('lzSrc("js/core/html-tag.js")') && !line.includes('lzJS("core/html-tag")')) bad.push(f.rel + " loads " + src);
    }
    assert.ok(users.size > 20, "files that use the html tag: " + users.size);
    assert.deepEqual(bad, [], "fetched without js/core/html-tag.js first (use Lazy.load of its group)");
    n++; console.log("  ok - HT-34 no file that reads HtmlTag is fetched before js/core/html-tag.js");
  }

  { // HT-86
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
    const js = walk(path.join(APP, "js")).map(f => ({ rel: path.relative(APP, f).split(path.sep).join("/"), src: fs.readFileSync(f, "utf8") }));
    const names = /^(?:const|let)\s+(?:\{[^}]*\b(?:html|raw|rawOf)\b[^}]*\}\s*=\s*HtmlTag\b|icH\b)/gm; // a top-level line: no indent
    const bad = js.flatMap(f => [...f.src.matchAll(names)].map(m => f.rel + ": " + m[0]));
    const tops = js.filter(f => /^var\s+\{[^}]*\}\s*=\s*HtmlTag\b/m.test(f.src)).map(f => f.rel);
    assert.ok(tops.length >= 2, "files with top-level code that take the tag: " + tops.join(", "));
    assert.deepEqual(bad, [], "a top-level const / let of html, raw, rawOf or icH (a second file to do it fails to load; use var)");
    // what a const would do: the second classic script that declares the same global const stops with a SyntaxError
    const ctx = vm.createContext({ HtmlTag: { html: 1, raw: 2, rawOf: 3 } });
    vm.runInContext("var { html, raw, rawOf } = HtmlTag;", ctx); vm.runInContext("var { html, raw, rawOf } = HtmlTag;", ctx);
    vm.runInContext("const { html: h1 } = HtmlTag;", ctx);
    assert.throws(() => vm.runInContext("const { html: h1 } = HtmlTag;", ctx), /already been declared/);
    n++; console.log("  ok - HT-86 files whose code runs at the top level take the tag with var, so two of them can load");
  }

  console.log(`html-tag.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; });

