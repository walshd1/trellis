/* The html tagged template (js/core/html-tag.js, global HtmlTag) and the render functions converted to it.
 *   HT-01 html`` escapes every interpolated value (& < > " ' as js/core/core.js esc), null / undefined as ""; numbers as text
 *   HT-02 nested html`` results, arrays (joined, each item by the same rule) and raw() are kept as they are; raw is explicit
 *   HT-03 the result is frozen safe markup; html called as a plain function throws
 *   HT-04 js/plane/home-widgets.js quick links widget: the same HTML as before the conversion for the same inputs
 *   HT-05 js/plane/home-widgets.js edit-link dialog: the same HTML as before
 *   HT-06 js/plane/home-widgets.js status updates widget: the same HTML as before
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
const { html, raw, isSafe } = HT;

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

console.log(`html-tag.test.js: ${n} checks passed`);
