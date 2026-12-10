// scripts/i18n-sweep.js: which embedded English strings may move to locales/lazy.json, and the call-site rewrites.
// Run: node app/test/i18n-sweep.test.js
"use strict";
const assert = require("node:assert/strict");
const S = require("../../scripts/i18n-sweep.js");

let n = 0; const t = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const apply = (src, rw) => rw.slice().sort((a, b) => b[0] - a[0]).reduce((s, [a, b, x]) => s.slice(0, a) + x + s.slice(b), src);

t("I18S-01 helpers: LXP and LX helpers carry their English; L helpers can be rewritten; a name with two prefixes is none", () => {
  const hs = S.helpers('const IT = LXP("w5u."); const DX = (k, v) => L("dx." + k, v); const FX = (k, fb, v) => LX("fx." + k, fb, v); const T = LXP("a."); { const T = LXP("b."); }');
  assert.deepEqual(hs.map(h => [h.name, h.prefix, h.kind]), [["IT", "w5u.", "lx"], ["FX", "fx.", "lx"], ["DX", "dx.", "l"]]);
});

t("I18S-02 dynamic prefixes ignore recognised helpers but see keys built elsewhere", () => {
  assert.deepEqual([...S.dynamicPrefixes('const IT = LXP("w5u."); x(L("nav." + id)); y(`sync.${k}`);')].sort(), ["nav.", "sync."]);
});

t("I18S-03 uses: L / I18n.t calls are rewritten with the English, LX with it is kept, other uses block the move", () => {
  const src = 'a(L("x.one")); b(I18n.t("x.one", { n })); c(LX("x.one", "One")); d(DX("one", v));';
  const u = S.uses(src, "x.one", "One", S.helpers('const DX = (k, v) => L("x." + k, v);'));
  assert.equal(u.n, 4); assert.ok(u.ok);
  assert.equal(apply(src, u.rewrite), 'a(LX("x.one", "One")); b(LX("x.one", "One", { n })); c(LX("x.one", "One")); d(LX("x.one", "One", v));');
  assert.equal(S.uses('const KEYS = ["x.one"];', "x.one", "One").ok, false, "a key in an array");
  assert.equal(S.uses('c(LX("x.one"));', "x.one", "One").ok, false, "LX without its English");
  assert.equal(S.uses('c(IT("one"));', "x.one", "One", S.helpers('const IT = LXP("x.");')).ok, false, "an LXP helper call without its English");
});

t("I18S-05 a call whose inline English drifted from the catalogue gets the catalogue's text; a template with ${} blocks", () => {
  const src = "c(LX('x.one', 'Old text', v)); d(IT(\"one\", \"One\"));";
  const u = S.uses(src, "x.one", "One", S.helpers('const IT = LXP("x.");'));
  assert.ok(u.ok); assert.equal(apply(src, u.rewrite), 'c(LX(\'x.one\', "One", v)); d(IT("one", "One"));');
  assert.equal(S.uses("c(LX('x.one', `Hi ${name}`));", "x.one", "One").ok, false);
  assert.equal(S.literalAfterComma(", 'it\\'s \"q\"'", 0).value, 'it\'s "q"');
});

t("I18S-04 plan: start-up use, prefixes, plurals and unused keys stay; a lazy-only key moves", () => {
  const EN = { "a.lazy": "Lazy", "a.boot": "Boot", "b.dyn": "Dyn", "c.pl": "{n, plural, one {# x} other {# xs}}", "d.none": "None" };
  const files = [{ file: "lazy.js", src: 'L("a.lazy"); L("a.boot"); L("c.pl"); L("b." + k);' }];
  const p = S.plan({ EN, files, startup: ['L("a.boot");'] });
  assert.deepEqual(p.move, ["a.lazy"]);
  assert.deepEqual(p.why, { startup: 1, unused: 1, dynamic: 1, plural: 1, odd: 0, literal: 0 });
});

t("I18S-05 plan: keys an L helper builds at run time stay, also in a lazy file (Settings search showed settings.cat.keyboard)", () => {
  const EN = { "cat.keys": "Keyboard", "cat.data": "Data" };
  const files = [{ file: "page.js", src: 'const label = c => L("cat." + c); cats.map(c => label(c));' }, { file: "other.js", src: 'LX("cat.keys", "Keyboard"); L("cat.data");' }];
  assert.deepEqual(S.plan({ EN, files, startup: [] }).move, []);
  const lit = [{ file: "page.js", src: 'const label = c => L("cat." + c); label("keys");' }, files[1]];
  assert.deepEqual(S.plan({ EN, files: lit, startup: [] }).move.sort(), ["cat.data", "cat.keys"], "only literal calls: both may move");
});

t("I18S-06 plan: an English value used as a bare literal stays (I7s and I18nX.lits translate it by value: Done today, Style)", () => {
  const EN = { "rv.today": "Done today", "ix.style": "Style", "x.only": "Only here" };
  const files = [{ file: "p.js", src: 'LX("rv.today", "Done today"); LX("ix.style", "Style"); LX("x.only", "Only here"); I7s("Done today"); selc("prioStyle", "Style", []); /* I7s("Only here") */' }];
  const p = S.plan({ EN, files, startup: [] });
  assert.deepEqual(p.move, ["x.only"], "a commented-out use does not count"); assert.equal(p.why.literal, 2);
});

console.log(`i18n-sweep.test.js: ${n} checks passed`);
