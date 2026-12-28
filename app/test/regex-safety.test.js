/* Regular expressions and user text (CodeQL js/regex-injection, js/polynomial-redos): a user's pattern never becomes a
   RegExp. LIKE (% _) and Todoist "*" filters go through Filter.wildcard (js/core/parse.js), which matches like the old
   regexes but in O(pattern × text) time; and a static scan keeps every `new RegExp(` in the app from turning % or * into .*.
   RXS-06: the document parser is linear on runs of "[", "[[", "![" and nested link text (it was quadratic: 12 s on 100 KB).
   Ids: RXS-01 … RXS-06. Run: node test/regex-safety.test.js */
"use strict";
const { timeLimit } = require("./wait-lib.js"); // TST-14
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); console.log("  ok - " + m); };
const { Filter } = require("../js/core/parse.js");
const W = Filter.wildcard;

// RXS-01 the same answers as the regexes it replaces
const ref = (p, s) => new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "i").test(s);
const cases = [["%", ""], ["%", "abc"], ["a%", "abc"], ["%c", "abc"], ["%b%", "abc"], ["a_c", "abc"], ["a_c", "ac"], ["", ""], ["", "x"], ["A%C", "abc"],
  ["%a%a%", "banana"], ["%x%", "banana"], ["b%n%a", "banana"], ["_%_", "a"], ["_%_", "ab"], ["a.c", "abc"], ["a.c", "a.c"], ["(a)", "(a)"], ["%%", "q"], ["a%%b", "ab"]];
ok(cases.every(([p, s]) => W(p, "%", "_").test(s) === ref(p, s)), "RXS-01 LIKE: same results as the old regex on " + cases.length + " cases");
ok(W("pro*ct", "*").test("project") && !W("pro*ct", "*").test("projects") && W("*", "*").test("") && W("work*", "*").test("Work stuff"), "RXS-01 Todoist * wildcards");

// RXS-02 adversarial patterns stay fast (the regex version takes seconds to minutes here)
const t0 = Date.now();
const evil = "%a".repeat(30) + "%b", hay = "a".repeat(20000);
ok(W(evil, "%", "_").test(hay) === false && Date.now() - t0 < timeLimit(2000), `RXS-02 "%a" × 30 against 20,000 characters answers in ${Date.now() - t0} ms`);

// RXS-03 a pattern can't change meaning: regex syntax is literal
ok(!W(".*", "%", "_").test("anything") && W("(a|b)+", "%", "_").test("(a|b)+"), "RXS-03 regex syntax in a pattern is plain text");

// RXS-04 static: no RegExp in app code is built by turning % or * into .* (use Filter.wildcard)
const files = []; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith(".js") && !e.name.endsWith(".min.js")) files.push(f); });
walk(path.join(__dirname, "..", "js")); walk(path.join(__dirname, "..", "lib"));
const bad = files.filter(f => /new RegExp\([^;\n]*\.replace\(\/[%*]\/g, "\.\*"\)|new RegExp\([^;\n]*\.join\("\.\*"\)/.test(fs.readFileSync(f, "utf8"))).map(f => path.relative(path.join(__dirname, ".."), f));
ok(bad.length === 0, "RXS-04 no wildcard-to-.* RegExp in app code: " + JSON.stringify(bad));
// RXS-05 crafted Markdown that made the old link / code-span / heading regexes backtrack super-linearly stays fast
// (the static check is `npm run lint:regex`: eslint-plugin-regexp no-super-linear-backtracking)
const DM = require("../lib/docmodel.js"), NT = require("../js/notes/note-text.js");
const t1 = Date.now();
DM.inline("[" + "[".repeat(5000)); DM.inline("[a](" + " ".repeat(20000) + "<<"); DM.inline("`".repeat(20000) + "a");
NT.headingsOf("# a" + " ".repeat(20000) + "b\n# x" + " #".repeat(10000) + "y");
ok(Date.now() - t1 < timeLimit(2000), `RXS-05 crafted links, code spans and headings parse in ${Date.now() - t1} ms`);
ok(DM.inline("[a [b] c](https://x.org)")[0].href === "https://x.org" && DM.inline("``a`b``")[0].text === "a`b" && NT.headingsOf("## T ##")[0].text === "T", "RXS-05 normal input unchanged");
// RXS-06 each of these took seconds (100 KB of "[" took 12 s); linear code takes milliseconds
for (const [what, src] of [["[", "[".repeat(100000)], ["[[", "[[".repeat(50000)], ["[…](x)", "[".repeat(50000) + "](x)"], ["![", "![".repeat(50000)],
  ["![a](", "![a](".repeat(20000)], ["[…[a]", "[".repeat(20000) + "[a]".repeat(20000) + "(x"], ["[a](x[](y)", "[a](x" + "[](y)".repeat(20000)]]) {
  const t = Date.now(); DM.inline(src); ok(Date.now() - t < timeLimit(1500), `RXS-06 ${what} × many parses in ${Date.now() - t} ms`);
}
const r6 = DM.inline('see [docs [v2]](https://a.example/x "T") and ![alt|w](https://e.x/i.png) [[Page|shown]] \\[n](https://o.x)');
ok(r6[1].href === "https://a.example/x" && r6[1].text === "docs [v2]" && r6[3].img === "https://e.x/i.png" && r6[3].alt === "alt" && r6[4].text === " shown [n](" && r6[5].href === "https://o.x", "RXS-06 links, images, wiki links and escapes unchanged: " + JSON.stringify(r6));
console.log(`regex-safety: ${n} checks passed`);
