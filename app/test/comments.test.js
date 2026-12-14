/* Comment-coverage ratchet (scripts/comment-metrics.js; baseline app/test/comment-baseline.json): per folder, the share
 * of module-level functions of at least 160 bytes with a doc comment may not fall, and the number of files without a full
 * header may not rise. When they improve: node scripts/comment-metrics.js --write-baseline. Run: node app/test/comments.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const C = require("../../scripts/comment-metrics.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const base = JSON.parse(fs.readFileSync(C.BASELINE, "utf8"));
const r = C.analyse();

ok("CMT-01 no folder's documented share fell and no more files lack a full header", () => {
  const { fell, rose } = C.compare(r, base);
  if (rose.length) console.log("  note: coverage improved; raise the baseline with `node scripts/comment-metrics.js --write-baseline`:\n    " + rose.join("\n    "));
  assert.deepStrictEqual(fell, [], "comment coverage fell (document new module-level functions of 160 bytes or more; give new files a full header):\n  " + fell.join("\n  "));
});

ok("CMT-02 the analysis finds doc comments and full headers", () => {
  const big = "{ const a = 1; const b = 2; const c = 3; const d = 4; const e = 5; const f = 6; const g = 7; const h = 8; const i = 9; return a + b + c + d + e + f + g + h + i; }";
  const srcs = {
    "js/q/a.js": `/* A file that says what it is, what it exposes (global A), how it loads (at start-up) and its tests: test/a.test.js A-01. */\n"use strict";\n/** Documented. */\nfunction one() ${big}\nfunction two() ${big}\nconst three = () => ${big}; // trailing doc\n`,
    "js/q/b.js": `/* Short. */\nfunction four() ${big}\n`,
  };
  const t = C.analyse({ srcs });
  assert.strictEqual(t.folders.q.big, 4); assert.strictEqual(t.folders.q.bigDoc, 2); assert.strictEqual(t.folders.q.pct, 50);
  assert.deepStrictEqual(t.thin, ["js/q/b.js"]);
  assert.deepStrictEqual(C.compare(t, { thin: 0, folders: { q: { pct: 60 } } }).fell.length, 2);
});

ok("CMT-03 every finding or test id cited in a comment (CU-06, R3S-04 …) can be looked up in docs/, the contracts, the CHANGELOG or a test", () => {
  // Clean code audit FEB-20: an id nobody can look up says a reason exists but not what it is. Unlisted ids go to
  // docs/COMMENT-IDS.md, one line each. Names of standards that look like ids are listed in STANDARDS.
  const path = require("node:path");
  const root = path.join(__dirname, "..", "..");
  const walk = (d, o = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, o); else o.push(p); } return o; };
  const ID = /\b[A-Z][A-Z0-9]{1,7}(?:-[A-Z0-9]{1,4})?-\d{2,3}\b/g;
  const STANDARDS = new Set(["ECMA-402", "BIP-32", "PBKDF2-SHA-256"]);
  const comments = src => (src.match(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g) || []).join("\n");
  const unlisted = (srcs, corpus) => { const out = []; for (const [f, src] of srcs) for (const id of new Set(comments(src).match(ID) || [])) if (!STANDARDS.has(id) && !corpus.includes(id)) out.push(f + " " + id); return out; };
  assert.deepStrictEqual(unlisted([["a.js", "// CU-99: why\nconst x = 1; // ECMA-402\nconst s = \"XY-12\";"]], "nothing"), ["a.js CU-99"], "the probe finds an unlisted id in a comment only");
  const docs = walk(path.join(root, "docs")).filter(f => f.endsWith(".md"));
  const tests = [path.join(root, "app", "test"), path.join(root, "server", "test")].flatMap(d => walk(d)).filter(f => f.endsWith(".js"));
  const corpus = [...docs, ...tests, ...["app/CONTRACT.md", "app/UI-CONTRACT.md", "CHANGELOG.md"].map(f => path.join(root, f))].map(f => fs.readFileSync(f, "utf8")).join("\n");
  const js = walk(path.join(root, "app", "js")).filter(f => f.endsWith(".js")).map(f => [path.relative(path.join(root, "app"), f), fs.readFileSync(f, "utf8")]);
  assert.deepStrictEqual(unlisted(js, corpus), [], "add these ids to docs/COMMENT-IDS.md with the rule they stand for");
});

ok("CMT-04 section banners carry a title, not a number from an old file (\"5. MIND SWEEP\" is \"MIND SWEEP\")", () => {
  // Clean code audit FEA-16: 332 banners in 166 files kept their position in the grab-bag files they came from.
  const path = require("node:path");
  const NUM = /^\s*(?:\/\*+\s*[=\-#~*]*\s*|\/\/\s*[=\-#~*]*\s*|\*\s*)?\d+[a-z]?\.\s+\S/;
  // a banner: the numbered line carries a rule of = or -, or stands between a line that is only a rule and one that ends one
  const RULE = /^\s*(?:\/\*+|\/\/|\*)?\s*[=\-~#*]{4,}/, RULE_END = /[=\-~#*]{4,}\s*(?:\*\/)?\s*$/;
  const RULE_ONLY = /^\s*(?:\/\*+|\/\/|\*)?\s*[=\-~#*]{4,}\s*$/;
  const numbered = src => { const L = src.split("\n"); return L.filter((l, i) => NUM.test(l) && (RULE.test(l) || RULE_END.test(l) || RULE_ONLY.test(L[i - 1] || "") || RULE_END.test(L[i + 1] || ""))).length; };
  assert.strictEqual(numbered("/* ---------- 5. MIND SWEEP ---------- */\n/* ====\n   10. THE EDITOR\n   ==== */\n// 1. a list item in a comment\n"), 2, "the probe finds both banner forms and no plain list");
  const JS = path.join(__dirname, "..", "js"), found = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js") && numbered(fs.readFileSync(p, "utf8"))) found.push(path.relative(JS, p)); } };
  walk(JS);
  assert.deepStrictEqual(found, [], "numbered section banners in: " + found.join(", "));
});

console.log(`comments.test.js: ${n} checks passed (${r.total.pct}% of functions >= 160 B documented, ${r.total.thin} files without a full header)`);
