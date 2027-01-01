"use strict";
/* Inline marks of a published page (app/src/lib/doc-render.js, run as app/lib/doc-render.js): which pairs are found, and that text made of unclosed marks costs no
 * more than its length. Other people write these pages, so a slow text would hold the server or the reader's browser.
 * ids DRM-xx. Run: node app/test/doc-render-marks.test.js */
const assert = require("node:assert/strict");
const R = require("../lib/doc-render.js");
const { timeLimit } = require("./wait-lib.js");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const html = s => { const r = R.render(s, {}); return String(r && r.html !== undefined ? r.html : r); };
const inner = s => html(s).replace(/^<p[^>]*>/, "").replace(/<\/p>\s*$/, "");
const M = t => `<span class="mention">${t}</span>`, A = (u, t) => `<a href="${u}" rel="nofollow noopener noreferrer ugc" target="_blank">${t}</a>`;

ok("DRM-01 pairs, and what stays as it was typed", () => {
  for (const [src, want] of [
    ["x `a` `` b`c `` ```d``", "x <code>a</code> <code>b`c</code> `<code>d</code>"], ["x `a", "x `a"],
    ["x [[Page]] [[Page|label]] [[a|b|c]]", `x ${M("Page")} ${M("label")} ${M("b|c")}`], ["x [[]] [[|a]] [[a|]]", "x [[]] [[|a]] [[a|]]"], ["x [[[a]]", "x " + M("[a")],
    ["x [[page:ab1|T]] [[page:ab1#h|U]] [[page:ab1]] y [[view:q]][[prop:[[view:z]]", `x ${M("T")} ${M("U")}  y `],
    ["x [[[t](https://a.b/c) [u](https://a.b/c \"title\") [v](https://a.b/c", `x ${A("https://a.b/c", "[[t")} ${A("https://a.b/c", "u")} [v](${A("https://a.b/c", "https://a.b/c")}`],
    ["x [a](javascript:alert)", "x a"], ["x **b** __c__ ~~d~~ ** e** ****", "x <strong>b</strong> <strong>c</strong> <del>d</del> ** e** ****"], ["x **a *b* c**", "x <strong>a <em>b</em> c</strong>"],
    ["x <u>a</u> <sub>b</u> <kbd>c</kbd>", "x <u>a</u> &lt;sub&gt;b&lt;/u&gt; <kbd>c</kbd>"], ["x <!-- gone -->y <!-- left", "x y &lt;!-- left"], ["x <!-- gone --!>y", "x y"], // browsers end a comment at --!> too
   
  ]) assert.equal(inner(src), want, src);
});
ok("DRM-02 200,000 characters of unclosed marks are read at once", () => {
  for (const s of ["[", "![", "[[", "[[view:", "[[page:a|", "[[page:a#", "[](a", "[](a \"", "`", "` a", "<u>", "<sub>", "<!--", "**a ", "__a ", "~~a ", '<span class="afe-c-a">', '<mark class="afe-bg-a">']) {
    for (const end of ["", "]]", "|]]", "](https://a.b/c)", " ".repeat(50000) + "z"]) {
      const t = performance.now(); html("x" + s.repeat(200000 / s.length) + end); const ms = performance.now() - t;
      assert.ok(ms < timeLimit(1500), `${JSON.stringify(s)} then ${JSON.stringify(end.slice(0, 20))}: ${Math.round(ms)} ms`);
    }
  }
});
console.log(`doc-render-marks.test.js: ${n} checks passed`);
