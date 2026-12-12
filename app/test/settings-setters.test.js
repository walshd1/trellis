/* The generic settings setters write only declared keys: a control naming any other key changes nothing.
 *   SS-U01 js/settings/settings-page.js DO["set"] / DO["set-btn"] (Flows.setK): only the keys of the page's own controls
 *   SS-U02 js/taskwarrior/taskwarrior.js ACT["twa-set"]: only twaComments, twaShortIds, twaExpire
 *   SS-U03 js/plane/home-widgets.js ACT["plr-d-set"]: only a widget's src, chart, axis
 * Run: node app/test/settings-setters.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
// a stand-in for every other global the file touches while it loads
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : any()), apply: () => any(), construct: () => any() });
const ctxOf = c => vm.createContext(new Proxy(c, { has: () => true, get: (t, k) => (k in t ? t[k] : k === Symbol.unscopables ? undefined : typeof k === "string" && k in globalThis ? globalThis[k] : any()) }));

ok("SS-U01 Settings page setters write only the keys of its controls", () => {
  const written = []; const DO = {};
  const c = { console, Flows: { DO, swc: () => "", getK: () => undefined, setK: k => written.push(k), refreshPage() {}, U: () => ({}), steps: [], SETTINGS_CATS: [] }, S: { settings: {} }, saveSettings() {} };
  vm.runInContext(read("settings/settings-page.js"), ctxOf(c));
  DO.set({ dataset: { k: "syncKey", type: "str" }, value: "x" });
  DO["set-btn"]({ dataset: { k: "__proto__", v: "x" } });
  assert.deepEqual(written, [], "undeclared keys are not written");
  DO.set({ dataset: { k: "timeFormat", type: "strnull" }, value: "24h" });
  DO["set-btn"]({ dataset: { k: "clarifyMode", v: "quick" } });
  assert.deepEqual(written, ["timeFormat", "clarifyMode"], "declared keys are");
});

ok("SS-U02 twa-set writes only its own three keys", () => {
  const line = /ACT\["twa-set"\] = [^\n]*/.exec(read("taskwarrior/taskwarrior.js"))[0];
  const c = { ACT: {}, S: { settings: {} }, saveSettings() {}, scheduleRender() {} }; vm.createContext(c); vm.runInContext(line, c);
  c.ACT["twa-set"]({ dataset: { k: "aiProvider" }, type: "text", value: "x" });
  assert.deepEqual(Object.keys(c.S.settings), [], "another key is refused");
  c.ACT["twa-set"]({ dataset: { k: "twaExpire" }, type: "select-one", value: "archive" });
  assert.equal(c.S.settings.twaExpire, "archive");
});

ok("SS-U03 plr-d-set writes only a widget's src, chart, axis", () => {
  const line = /ACT\["plr-d-set"\] = [^\n]*/.exec(read("plane/home-widgets.js"))[0];
  const w = { id: "w1" }; const c = { ACT: {}, wOf: () => w, saveW() {} }; vm.createContext(c); vm.runInContext(line, c);
  c.ACT["plr-d-set"]({ dataset: { w: "w1", k: "id" }, value: "other" });
  assert.equal(w.id, "w1", "another key is refused");
  c.ACT["plr-d-set"]({ dataset: { w: "w1", k: "chart" }, value: "pie" });
  assert.equal(w.chart, "pie");
});

console.log(`\n${n} checks passed`);
