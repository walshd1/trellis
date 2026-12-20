/* Task-list polish gaps G1–G3 (docs/GAP-REAUDIT-2026-12.md, workstream WS1), ids WS1U-xx, read from the sources and the
 * pure merge: where each gap lives, that its new code stays out of start-up scripts, the new setting syncs with the choices
 * group, and the strings are one block in the English catalogue, in locales/en.json and translated (or pending).
 * Browser checks: test/task-list-polish.smoke.js. Run: node app/test/task-list-polish.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { startupScripts } = require("../../scripts/startup-metrics.js");
const SM = require("../lib/sync-merge.js");

const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const start = new Set(startupScripts());

ok("WS1U-01 G1: rows rendered without the project chip still show IDENT-n (js/core/ui-rows.js rowMeta)", () => {
  const s = read("js/core/ui-rows.js");
  const fn = s.slice(s.indexOf("function rowMeta("), s.indexOf("/** List \"Details\" toggle"));
  assert.match(fn, /else if \(p && p\.identifier && t\.num\) meta\.push\(`<span class="mono m-ident">\$\{esc\(p\.identifier\)\}-\$\{esc\(t\.num\)\}<\/span>`\)/);
});

ok("WS1U-02 G2: the countdown reads dueCountdown, unset follows the Things look", () => {
  const s = read("js/core/ui-rows.js");
  assert.match(s, /S\.settings\.dueCountdown \?\? S\.settings\.lookFeel === "things"/);
  const c = read("js/settings/choices.js");
  assert.match(c, /\{ id: "C78", area: "views", key: "dueCountdown", def: false,/);
  assert.ok(!start.has("js/settings/choices.js"), "the switch is lazy");
  assert.match(read("js/io/settings-file.js"), /dueCountdown: B/);
});

ok("WS1U-03 G2: dueCountdown syncs with the choices group and travels in a merge", () => {
  assert.ok(SM.SYNC_KEYS.includes("dueCountdown"));
  assert.ok(SM.SYNC_GROUPS.find(g => g.id === "choices").keys.includes("dueCountdown"));
  assert.ok(SM.skippedKeys({ choices: false }).includes("dueCountdown") && !SM.skippedKeys({}).includes("dueCountdown"), "on by default, off with the group");
  const a = SM.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { dueCountdown: true } }, {}, 1000).snapshot;
  const b = SM.buildSnapshotFrom({ tasks: {}, projects: {}, settings: {} }, {}, 500).snapshot;
  const m = SM.mergeSnapshots(b, a, { now: 2000 }).snapshot;
  assert.strictEqual(m.settings.dueCountdown, true, "the device that turned it on wins over one that never set it");
});

ok("WS1U-04 G3: the offer lives in the lazy time-tracking file, once per device", () => {
  const f = "js/tasks/time-tracking-ui.js"; const s = read(f);
  assert.ok(!start.has(f), f + " is not a start-up script");
  assert.match(s, /function spFdOffer\(d\) \{ return S\.settings\.warnUnfinishedDay == null && !lpGet\("fdOfferShown"\)/);
  assert.match(s, /ACT\["sp-fd-offer"\]/);
  assert.match(s, /lpSet\("fdOfferShown", true\)/);
});

ok("WS1U-05 strings: one ws1 block at the end of the English catalogue, in en.json, and pending or translated", () => {
  const s = read("js/i18n/i18n-en.js");
  const at = s.indexOf("// ── WS1 strings (G1–G3) ──"); assert.ok(at > 0, "the block marker");
  const end = s.indexOf("\n});", at); const block = s.slice(at, end);
  const keys = [...block.matchAll(/"(ws1\.\w+)":/g)].map(m => m[1]);
  assert.ok(keys.length >= 5, "keys in the block: " + keys.join(", "));
  assert.strictEqual([...s.matchAll(/"ws1\.\w+":/g)].length, keys.length, "no ws1 key outside the block");
  const en = JSON.parse(read("locales/en.json"));
  const cat = new Function(block.replace(/^\/\/.*\n/, "return {").replace(/,\s*$/, "") + "}")();
  keys.forEach(k => assert.strictEqual(en[k], cat[k], k + " is the same in locales/en.json"));
  // Either still pending (falls back to English) or translated into every shipped locale.
  if (!JSON.parse(read("locales/pending.json")).keys.includes("ws1.*")) fs.readdirSync(path.join(APP, "locales")).filter(f => f.endsWith(".json") && !["en.json", "pending.json", "lazy.json"].includes(f)).forEach(f => {
    const L = JSON.parse(read("locales/" + f)); keys.forEach(k => assert.ok(typeof L[k] === "string" && L[k].trim(), k + " is translated in " + f));
  });
  ["js/settings/choices.js", "js/tasks/time-tracking-ui.js"].forEach(f => [...read(f).matchAll(/LX\("(ws1\.\w+)", "((?:[^"\\]|\\.)*)"/g)].forEach(m => {
    assert.ok(keys.includes(m[1]), m[1] + " is in the block"); assert.strictEqual(m[2], cat[m[1]], m[1] + ": inline English matches the catalogue");
  }));
});

console.log(`task-list-polish.test.js: ${n} checks passed`);
