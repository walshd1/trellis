/* node app/test/notes-split.test.js — the notes start-up split: code only a page, the slip-box views, the editor, docs
 * diagrams or the search dialogs need left the start-up files of js/notes for lazily loaded parts, which get the start-up
 * file's private helpers through an `_h` object and register their handlers where start-up stubs wait for them.
 *   NSP-01 the lazy parts are not start-up code: index.html does not load them, and the moved functions are gone from the
 *          start-up files
 *   NSP-02 each lazy part reads only helpers its start-up file hands over (`X._h = { … }` names every destructured one)
 *   NSP-03 every ACT handler a lazy part defines has a start-up stub that loads it first (Lazy.act or an lzJS stub)
 *   NSP-04 the loaders: the "zkview" group (eagerWhen: the mode on in any workspace), pages-view.js in the "editor" group,
 *          the "zettelkasten" group needs "zkview", the lzJS paths of docs-diagrams.js and search-dialogs.js exist
 *   NSP-05 docs-diagrams.js run in a page-like context draws a DOT graph and a chart with the helpers docs-embeds.js gives */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, "..");
const M = require("../../scripts/startup-metrics.js");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
// [start-up file, lazy file, the object the start-up file hands its helpers on]
const PARTS = [
  ["js/notes/zettel.js", "js/notes/zettel-views.js", "ZK"],
  ["js/notes/pages.js", "js/notes/pages-view.js", "AFP"],
  ["js/notes/docs-embeds.js", "js/notes/docs-diagrams.js", "DocsEmbeds"],
  ["js/notes/search.js", "js/notes/search-dialogs.js", "Search"],
];
const names = list => list.split(",").map(s => s.trim()).filter(Boolean);

ok("NSP-01 the lazy parts are not start-up code and the moved code left the start-up files", () => {
  const start = M.startupScripts(), html = read("index.html");
  for (const [eager, lazy] of PARTS) {
    assert.ok(start.includes(eager), eager + " stays a start-up script");
    assert.ok(!start.includes(lazy) && !html.includes(lazy), lazy + " is not loaded by index.html");
  }
  const gone = { "js/notes/zettel.js": ["function drawGraph", "function graphBody", "function panelHTML", "function showPop", 'ACT["zk-split"]'],
    "js/notes/pages.js": ["function pageHTML", "function mountSlots", "function fallbackMount", 'ACT["afp-more"]', "function importNotion"],
    "js/notes/docs-embeds.js": ["function dotSvg", "function chartSvg"], "js/notes/search.js": ['ACT["w11s-syntax"] = () =>', "function manageModal"],
    "js/notes/editor-core.js": ["function emojiMatches", ".afe-find{"] };
  for (const [f, list] of Object.entries(gone)) { const s = read(f); list.forEach(x => assert.ok(!s.includes(x), f + " still has " + x)); }
  assert.ok(read("js/notes/editor.js").includes("function emojiMatches"), "the emoji list moved to editor.js");
});

ok("NSP-02 each lazy part destructures only helpers its start-up file hands over", () => {
  for (const [eager, lazy, G] of PARTS) {
    const want = new RegExp("const \\{ ([^}]*) \\} = " + G + "\\._h;").exec(read(lazy));
    assert.ok(want, lazy + " reads " + G + "._h");
    const given = new RegExp("\\bW\\._h = \\{ ([^}]*) \\};").exec(read(eager));
    assert.ok(given, eager + " sets W._h");
    const have = new Set(names(given[1]));
    names(want[1]).forEach(k => assert.ok(have.has(k), `${lazy} reads ${k}, which ${eager} does not hand over`));
  }
});

ok("NSP-03 every ACT handler of a lazy part has a start-up stub", () => {
  for (const [eager, lazy] of PARTS) {
    const acts = [...read(lazy).matchAll(/ACT\["([\w:-]+)"\] =/g)].map(m => m[1]);
    const stubs = new Set([...read(eager).matchAll(/(?:Lazy\.act\(|\[)((?:\s*"[\w:-]+",?)+)/g)].flatMap(m => [...m[1].matchAll(/"([\w:-]+)"/g)].map(x => x[1])));
    acts.forEach(a => assert.ok(stubs.has(a), `${lazy}: ACT ${a} has no stub in ${eager}`));
  }
});

ok("NSP-04 the loaders", () => {
  const zk = read("js/notes/zettel.js");
  assert.ok(/Lazy\.group\("zkview", \{ files: \["js\/notes\/zettel-views\.js"\], eagerWhen: anyOn/.test(zk), "zkview group");
  assert.ok(/Lazy\.body\("zkview", "zk"\)/.test(zk), "BODY.zk is a Lazy.body stub");
  const anyOn = vm.runInNewContext("(" + /const anyOn = (s => \{[^\n]*\});/.exec(zk)[1] + ")");
  assert.deepStrictEqual([{}, { zk: { on: true } }, { zk: { ws: { a: false } } }, { zk: { ws: { a: true } } }].map(anyOn), [false, true, false, true]);
  assert.ok(/Lazy\.group\("editor", \{ files: \[[^\]]*"js\/notes\/pages-view\.js"/.test(read("js/notes/editor-core.js")), "pages-view.js is in the editor group");
  assert.ok(/Lazy\.group\("zettelkasten", \{[^}]*needs: \["cite", "zkview"\]/.test(read("js/notes/zettel-tools.js")), "zettelkasten needs zkview");
  assert.ok(read("js/notes/docs-embeds.js").includes('lzJS("notes/docs-diagrams")') && read("js/notes/search.js").includes('lzJS("notes/search-dialogs")'), "lzJS loaders");
  for (const [, lazy] of PARTS) new vm.Script(read(lazy), { filename: lazy }); // parses
});

ok("NSP-05 docs-diagrams.js draws with the helpers docs-embeds.js hands over", () => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ctx = vm.createContext({ DocsEmbeds: { _h: { IT: (k, fb) => fb, esc } }, addStyle: () => {} }); // addStyle: the file adds its styles (js/core/ui-helpers.js in the page)
  vm.runInContext("var DocsEmbeds = this.DocsEmbeds;", ctx);
  vm.runInContext(read("js/notes/docs-diagrams.js"), ctx, { filename: "docs-diagrams.js" });
  const D = vm.runInContext("DocsEmbeds._dg", ctx);
  const svg = D.dotSvg(D.dotParse("digraph { a -> b; b -> c }"));
  assert.ok(/^<svg class="dxe-svg dxe-dot"/.test(svg) && (svg.match(/class="dxe-node"/g) || []).length === 3, "a DOT graph with three nodes");
  const ch = D.chartSvg(D.chartParse("type: bar\nname, n\na, 1\nb, 2"));
  assert.ok(/^<svg class="dxe-svg dxe-chart"/.test(ch), "a bar chart");
});

console.log(`notes-split.test.js: ${n} checks passed`);
