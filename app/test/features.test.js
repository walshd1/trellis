/* Lazy group definitions (CONTRACT.md section 5 "Lazy groups"), ids FTU-xx, read from the sources: every group's files exist and
 * are not start-up scripts, its size (kb) matches its code, an optional feature (key and label) has its strings in the catalogue
 * and its key in the "choices" sync group. Run: node app/test/features.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { codeBytes } = require("../../scripts/strip-comments.js");
const { startupScripts } = require("../../scripts/startup-metrics.js");
const SM = require("../lib/sync-merge.js");

const APP = path.join(__dirname, "..");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const srcs = []; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) srcs.push([path.relative(APP, p), fs.readFileSync(p, "utf8")]); });
walk(path.join(APP, "js"));
const groups = [];
for (const [file, s] of srcs) for (const m of s.matchAll(/\bLazy\.group\(\s*"([\w-]+)"\s*,\s*\{([\s\S]*?)\}\);/g)) {
  const body = m[2];
  groups.push({ id: m[1], file, files: [...(/files:\s*\[([^\]]*)\]/.exec(body) || ["", ""])[1].matchAll(/"([^"]+)"/g)].map(x => x[1]), key: (/key:\s*"(\w+)"/.exec(body) || [])[1], kb: +((/kb:\s*(\d+)/.exec(body) || [])[1] || 0), keys: [...body.matchAll(/LX\("(lzf\.\w+)"/g)].map(x => x[1]), eager: (/eager:\s*"(\w+)"/.exec(body) || [])[1] });
}
const en = JSON.parse(fs.readFileSync(path.join(APP, "locales", "en.json"), "utf8"));

// zkview: the slip-box views (js/notes/zettel-views.js), out of start-up since the notes split
ok("FTU-01 the groups are found in the sources", () => assert.deepStrictEqual(groups.map(g => g.id).sort(), ["a11y", "acct", "activity", "agendas", "ai", "ax", "calendar", "calsync", "checkins", "cite", "clarify", "coach", "comments", "connectors", "cues", "database", "datefmt", "devices", "docsai", "docsorg", "drawer", "dxr-editor", "editor", "fd-dates", "fd-play", "filterbuilder", "flowsdata", "fx-url", "gallery", "gantt", "gmail", "gtasks", "history", "hostlock", "importers", "io-backup", "linkcheck", "mg-settings", "nextcloud", "obsidian", "office", "omniproject", "ox-forecast", "ox-hol", "ox-sync", "passcheck", "pjpages", "places", "planehome", "planeimport", "planepages", "plr-notif", "plugins", "pnpages", "publish", "pwaplus", "reports", "review", "rewards", "richnotes", "settingspage", "slack", "sources", "sppages", "spv-add", "spvpages", "sweep", "tabs", "taskwarrior", "theme-files", "timetracking", "tour", "trackers", "trust", "tt-lists", "tt-pomo", "ttpages", "tw2", "twa", "vwpages", "vx-badge", "vx-logbook", "vx-track", "w10d-daterem", "w10d-push", "w10i-hooks", "w10i-push", "w10u-display", "w11n", "w11x-rot", "w5b-bg", "w5b-bm", "w5b-imp", "w5b-sandbox", "w5b-wl", "w5b-wssync", "w5d-mail", "w5u-lists", "w9u-thkeys", "whiteboard", "workspace", "zettelkasten", "zk-settings", "zkview"]));
ok("FTU-02 every group file exists and none is a start-up script", () => {
  const start = new Set(startupScripts());
  groups.forEach(g => g.files.forEach(f => { assert.ok(fs.existsSync(path.join(APP, f)), `${g.id}: ${f} exists`); assert.ok(!start.has(f), `${g.id}: ${f} is not a start-up script`); }));
  const all = groups.flatMap(g => g.files); assert.strictEqual(new Set(all).size, all.length, "a file belongs to one group");
});
ok("FTU-03 each group's size (kb) is its code size within 15%", () => groups.filter(g => g.kb).forEach(g => {
  const kb = g.files.reduce((a, f) => a + codeBytes(fs.readFileSync(path.join(APP, f), "utf8")), 0) / 1024;
  assert.ok(Math.abs(kb - g.kb) <= Math.max(2, kb * 0.15), `${g.id}: kb ${g.kb}, code ${kb.toFixed(1)} KB`);
}));
ok("FTU-04 optional features: strings in the catalogue, key synced in the choices group, eager is boot or idle", () => {
  const choices = SM.SYNC_GROUPS.find(x => x.id === "choices").keys;
  groups.filter(g => g.key).forEach(g => {
    assert.ok(/^feat[A-Z]\w+$/.test(g.key), g.key);
    assert.ok(choices.includes(g.key), `${g.key} syncs in the choices group (lib/sync-merge.js CHOICE_KEYS)`);
    assert.ok(g.keys.length >= 2, `${g.id} has a label and a help text`); g.keys.forEach(k => assert.ok(en[k], `${k} in locales/en.json`));
    assert.ok(!g.eager || ["boot", "idle"].includes(g.eager), g.id);
  });
  ["lzf.area", "lzf.size", "lzf.later"].forEach(k => assert.ok(en[k], k));
});

console.log(`features.test.js: ${n} checks passed (${groups.length} groups)`);
