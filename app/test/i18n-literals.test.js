// The English a call carries beside its key must be the catalogue's English (locales/en.json: every English string,
// the lazy screens' too; js/i18n/i18n-en.js holds the ones the page builds in). LX("key", "English") shows the loaded
// catalogue's text when it has the key and the inline text when it does not, so two texts for one key mean the screen
// can read either way, and translators work from the catalogue's (clean code audit CORE-11 step 2: 8 call sites differed).
// The scan reads every LX("key", "…") call in app/js and every call of a file's prefix helper (LXP("p.") or a hand-written
// (k, fb, v) => LX("p." + k, fb, v)), as scripts/i18n-sweep.js does. A catalogue text with a plural or select form
// ("{count, plural, one {# task} other {# tasks}}") is compared with that form read two ways, as its variable ("{count}")
// or as its "other" case ("{count} tasks"), since the inline text can only fill {name}.
// Run: node app/test/i18n-literals.test.js
"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { helpers, literalAfterComma } = require("../../scripts/i18n-sweep.js");
const { strip } = require("../../scripts/strip-comments.js");
const EN = require("../locales/en.json");
const APP = path.join(__dirname, "..");
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));

/* Keys whose calls carry English but which the catalogue does not hold yet, so every language shows the English. The
 * list may only shrink: add the key to locales/en.json and the other catalogues (and to js/i18n/i18n-en.js
 * when start-up code shows it), then remove it here. */
const NOT_IN_CATALOGUE = new Set([
  "close", "w5u.dictE2e", "w5u.dictE2eAllow", "w5u.dictModeApp", "w5u.dictModeDevice", "w5u.dictModeService",
  "w5u.dictPack", "w5u.dictPackOk", "w5u.dictTx", "w6d.icsRefused", "w9a.actAi",
]);

/* Calls whose text has a {placeholder} but that pass no values, on purpose: a template a later step fills (the agenda's
 * published page fills {date}), or braces the text shows as they are. */
const UNFILLED_OK = new Set(["agd.pubNext", "agd.minutesOf", "w7u.brkDur", "twb.h.server"]);

/** A catalogue text with each plural or select form replaced by its variable ("{n, plural, one {# day} other {# days}} x"
 *  → "{n} x"), or with other true by its "other" case, # read as the variable ("{n} days x"). */
function plain(s, other = false) {
  let out = "", i = 0;
  while (i < s.length) {
    const m = /^\{(\w+),\s*(?:plural|select|selectordinal)\s*,/.exec(s.slice(i));
    if (!m) { out += s[i++]; continue; }
    let depth = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === "{") depth++; else if (s[j] === "}" && --depth === 0) break; }
    const rest = other && /\bother\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*$/.exec(s.slice(i + m[0].length, j));
    out += rest ? rest[1].replace(/#/g, "{" + m[1] + "}") : "{" + m[1] + "}"; i = j + 1;
  }
  return out;
}

/** The calls in source text src that carry English: [{key, english, at, vars}]; vars: values follow the English. */
function literals(src) {
  const calls = [];
  for (const m of src.matchAll(/(?<![\w.$])LX\(\s*(["'])([\w.-]+)\1/g)) calls.push([m[2], m.index + m[0].length]);
  for (const h of helpers(src).filter(x => x.kind === "lx")) {
    for (const m of src.matchAll(new RegExp("(?<![\\w.$])" + h.name + "\\(\\s*([\"'])([\\w.-]+)\\1", "g"))) calls.push([h.prefix + m[2], m.index + m[0].length]);
  }
  return calls.map(([key, at]) => { const lit = literalAfterComma(src, at); return lit && { key, english: lit.value, at, vars: !/^\s*\)/.test(src.slice(lit.end)) }; }).filter(Boolean);
}

/** Every call in app/js that carries English: [{file, key, english}]. */
const all = walk(path.join(APP, "js")).flatMap(f => literals(fs.readFileSync(f, "utf8")).map(c => Object.assign(c, { file: path.relative(APP, f) })));

let n = 0; const t = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

t("I18L-01 the scan reads LX calls and both kinds of prefix helper, and plain() reads a plural form as its variable", () => {
  const src = 'const T = LXP("a.");\nconst X = (k, fb, v) => LX("b." + k, fb, v);\nLX("c.one", "One {n}", { n }); T("two", "Two"); X("three", \'Three\\\'s\');';
  assert.deepEqual(literals(src).map(c => [c.key, c.english]), [["c.one", "One {n}"], ["a.two", "Two"], ["b.three", "Three's"]]);
  assert.equal(plain("Move {count, plural, one {# task} other {# tasks}} to {where}"), "Move {count} to {where}");
  assert.equal(plain("Move {count, plural, one {# task} other {# tasks}} to {where}", true), "Move {count} tasks to {where}");
  assert.equal(plain("{n, select, a {x {y}} other {z}}!"), "{n}!");
  assert.deepEqual(literals('LX("a", "{n} left"); LX("b", "{n} left", { n });').map(c => c.vars), [false, true]);
  assert.equal(plain("{n, select, a {x {y}} other {z {y}}}!", true), "z {y}!");
  assert.ok(all.length > 4000, "the scan finds the app's calls: " + all.length);
});

t("I18L-02 every inline English equals the catalogue's (a plural or select form read as its variable or its other case)", () => {
  const off = all.filter(c => c.key in EN && ![EN[c.key], plain(EN[c.key]), plain(EN[c.key], true)].includes(c.english));
  assert.deepEqual(off.map(c => `${c.file}: ${c.key}: code "${c.english}", catalogue "${EN[c.key]}"`), []);
});

t("I18L-03 a key outside the catalogue is one of the listed ones, and each listed one is still outside it", () => {
  const missing = new Set(all.filter(c => !(c.key in EN)).map(c => c.key));
  assert.deepEqual([...missing].filter(k => !NOT_IN_CATALOGUE.has(k)).sort(), [], "add these keys to locales/en.json and the other catalogues");
  assert.deepEqual([...NOT_IN_CATALOGUE].filter(k => !missing.has(k)).sort(), [], "these are in the catalogue now (or no call uses them): remove them from NOT_IN_CATALOGUE");
});

t("I18L-04 a call whose text has a {placeholder} passes the values (or is a listed template)", () => {
  // dx.ai.off in js/whiteboard/edgeless-embeds.js passed none, so the toast read "AI is not available: {why}"
  const bare = all.filter(c => !c.vars && /\{\w+[},]/.test(EN[c.key] || c.english) && !UNFILLED_OK.has(c.key));
  assert.deepEqual(bare.map(c => `${c.file}: ${c.key}: "${EN[c.key] || c.english}"`), []);
  assert.deepEqual([...UNFILLED_OK].filter(k => !all.some(c => c.key === k && !c.vars)), [], "no longer unfilled: remove from UNFILLED_OK");
});

t("I18L-05 ratchet: I7s calls (a key made from the English text) may only fall; new code uses LX or an LXP helper", () => {
  // 707 calls in app/js when this check came (2026-12-14, clean code audit CORE-11 step 3). Lower I7S_MAX when the count
  // falls; never raise it.
  const I7S_MAX = 707;
  const count = src => { const s = strip(src); return (s.match(/(?<![\w.$])I7s\(/g) || []).length - (s.match(/function I7s\(/g) || []).length; };
  assert.equal(count('I7s("Done"); x.I7s("y"); // I7s("z")\nfunction I7s(s) {}'), 1, "the count sees a call, not a method, a comment or the definition");
  const n7 = walk(path.join(APP, "js")).reduce((t, f) => t + count(fs.readFileSync(f, "utf8")), 0);
  assert.ok(n7 <= I7S_MAX, `${n7} I7s calls in app/js (at most ${I7S_MAX}): use LX("area.key", "English") or LXP("area.") instead`);
  if (n7 < I7S_MAX) console.log(`  note: ${n7} I7s calls, below the ceiling ${I7S_MAX}: lower I7S_MAX`);
});

t("I18L-06 a key built from a prefix and a value (MGX(\"pmSt.\" + v)) has a catalogue entry for every value it is built from", () => {
  // The scanner sees only literal keys. The project status menu and its toast build mg.pmSt.<status>; those keys were
  // missing, so both always showed English (clean code audit FEA-14), and the toast put untranslated words in a sentence.
  const fs = require("node:fs"), path = require("node:path");
  const DYN = [{ file: "projects/project-menu.js", prefix: "mg.pmSt.", call: 'MGX("pmSt." + ', values: ["active", "waiting", "someday"] }];
  for (const d of DYN) {
    const src = fs.readFileSync(path.join(__dirname, "..", "js", d.file), "utf8");
    assert.ok(src.split(d.call).length - 1 >= 2, d.file + ": the menu and the toast both build " + d.prefix + "<value>");
    for (const v of d.values) assert.ok(typeof EN[d.prefix + v] === "string", "locales/en.json lacks " + d.prefix + v);
  }
});

t("I18L-07 ratchet: toast() calls with an English literal may only fall; new code passes IT(\"key\", \"English\")", () => {
  // toast() translates a literal through the DOM pass, so one changed character loses the translation (clean code
  // audit FEA-14). TOAST_LITERAL_MAX is today's count.
  const fs = require("node:fs"), path = require("node:path");
  const { strip } = require("../../scripts/strip-comments.js");
  const TOAST_LITERAL_MAX = 98;
  const count = src => (strip(src).match(/(?<![\w.$])toast\(\s*["'`][A-Za-z]/g) || []).length;
  assert.strictEqual(count('toast("Saved"); toast(IT("k", "Saved")); W.toast("x"); // toast("comment")\n'), 1, "the probe counts a bare literal only");
  let n = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) n += count(fs.readFileSync(p, "utf8")); } };
  walk(path.join(__dirname, "..", "js"));
  assert.ok(n <= TOAST_LITERAL_MAX, `${n} toast() calls with an English literal (at most ${TOAST_LITERAL_MAX})`);
  if (n < TOAST_LITERAL_MAX) console.log(`  note: ${n} toast literals, below ${TOAST_LITERAL_MAX}: lower TOAST_LITERAL_MAX`);
});

console.log(`i18n-literals.test.js: ${n} checks passed (${all.length} calls)`);
