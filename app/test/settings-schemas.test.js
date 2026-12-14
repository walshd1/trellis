/* The two settings validator tables agree: js/settings/presets.js SHAPES / DEVICE (what a preset may set, key → shape) and
 * js/io/settings-file.js KEYS / DEVICE (what Export / Import settings carries, key → shape). Both are SafeJSON.check
 * shapes; a key both tables name must accept the same values in both (type, nullable, range, length, enum, nested keys,
 * array items), or the difference is listed in KNOWN below with the reason it was left. A new difference, or a listed one
 * that has gone, fails the suite, so the tables cannot drift apart unnoticed and KNOWN stays true.
 *   SSC-01 both files load in Node and their tables are readable (Presets.entries of the reset preset, SettingsFile.KEYS)
 *   SSC-02 every key both tables name has the same shape, apart from KNOWN
 *   SSC-03 each preset default (SHAPES / DEVICE) passes the settings file's own check of that key
 * Loads both files in a vm with stub globals (no page); CHOICES is empty, so every preset key resolves through SHAPES.
 * Run: node app/test/settings-schemas.test.js */
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const APP = path.join(__dirname, "..");
const SafeJSON = require("../lib/sync-merge.js").safeJSON;
const ctx = {
  console, structuredClone, SafeJSON, CHOICES: [], SF_DENY: /token|secret|password/i, ACT: {}, addStyle: () => {},
  L: k => k, LX: (k, fb) => fb, LXP: () => (k, fb) => fb, I7s: s => s, S: { settings: {} },
  SettingsFile: { extra: [], allow: () => true },
  LF: { MODES: { trellis: 1 }, NOTES: { "": 1 }, mode: () => "trellis", notesLook: () => "" }, KEY_PRESET_IDS: ["standard"],
};
vm.createContext(ctx);
for (const f of ["js/io/settings-file.js", "js/settings/presets.js"]) vm.runInContext(fs.readFileSync(path.join(APP, f), "utf8") + "\n;globalThis.Presets = typeof Presets === 'undefined' ? undefined : Presets;", ctx, { filename: f });
const SF = ctx.SettingsFile, P = ctx.Presets;

/** A shape as plain data for comparison: the fields SafeJSON.check reads, enums sorted, a `test` function noted as true. */
function norm(s) {
  if (!s) return null;
  const o = {};
  for (const k of ["type", "nullable", "min", "max"]) if (s[k] !== undefined) o[k] = s[k];
  if (s.enum) o.enum = s.enum.map(String).sort();
  if (s.test) o.test = true;
  if (s.keys) { o.keys = {}; for (const k of Object.keys(s.keys).sort()) o.keys[k] = norm(s.keys[k]); }
  if (s.items) o.items = norm(s.items);
  if (s.values) o.values = norm(s.values);
  return o;
}

/* Differences found when this suite was written (clean-code phase 1), left as they are: changing an allow-list or a limit
 * is a behaviour change of its own, not part of a test. Each entry is [presets shape, settings-file shape] as norm() gives
 * them. */
const KNOWN = {
  // Settings → Density offers "condensed" and the settings file carries it; no built-in preset uses it, so the preset
  // table never listed it (a preset file naming it is refused).
  "settings:density": [
    { type: "string", enum: ["comfortable", "compact", "spacious"] },
    { type: "string", enum: ["comfortable", "compact", "condensed", "spacious"] },
  ],
  // The settings file checks the review unit as a short lower-case word; the preset table lists the three units the review
  // offers. The preset check is the stricter one.
  "settings:reviewEvery": [
    { type: "object", nullable: true, keys: { n: { type: "integer", min: 1, max: 365 }, unit: { type: "string", enum: ["day", "month", "week"] } } },
    { type: "object", nullable: true, keys: { n: { type: "integer", min: 1, max: 365 }, unit: { type: "string", max: 10, test: true } } },
  ],
  // Hidden sidebar entries: a preset may list at most 60 (the sidebar's own entries), the settings file at most 200 and
  // only route-like words. Each is stricter on one side.
  "device:navHidden": [
    { type: "array", max: 60, items: { type: "string", max: 40 } },
    { type: "array", max: 200, items: { type: "string", max: 40, test: true } },
  ],
};

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const reset = P && P.builtins().find(p => p.reset);
const presetKeys = () => P.entries(reset).filter(e => e.r && e.r.shape).map(e => ({ id: e.scope + ":" + e.key, scope: e.scope, key: e.key, shape: e.r.shape, def: e.value }));
const fileShape = (scope, key) => (scope === "device" ? SF.DEVICE : SF.KEYS)[key];

ok("SSC-01 both tables load and are readable", () => {
  assert.ok(P && typeof P.entries === "function", "Presets loaded");
  assert.ok(SF.KEYS && SF.DEVICE && Object.keys(SF.KEYS).length > 50, "SettingsFile.KEYS loaded");
  const ids = presetKeys().map(e => e.id);
  assert.ok(ids.includes("settings:reviewContexts") && ids.includes("device:navHidden"), ids.join(" "));
});

ok("SSC-02 shared keys have the same shape in both tables, apart from KNOWN", () => {
  const shared = presetKeys().filter(e => fileShape(e.scope, e.key));
  assert.ok(shared.length >= 8, "the tables share keys: " + shared.map(e => e.id).join(" "));
  const diff = {};
  for (const e of shared) {
    const a = norm(e.shape), b = norm(fileShape(e.scope, e.key));
    if (JSON.stringify(a) !== JSON.stringify(b)) diff[e.id] = JSON.parse(JSON.stringify([a, b])); // plain objects of this realm
  }
  for (const id of Object.keys(diff)) assert.ok(KNOWN[id], `${id}: the two tables disagree and KNOWN does not list it:\n  presets       ${JSON.stringify(diff[id][0])}\n  settings file ${JSON.stringify(diff[id][1])}`);
  for (const id of Object.keys(KNOWN)) {
    assert.ok(diff[id], `${id}: listed in KNOWN but the tables now agree (or one dropped it): remove it from KNOWN`);
    assert.deepEqual(diff[id], KNOWN[id], `${id}: the difference changed`);
  }
});

ok("SSC-03 every preset default passes the settings file's check of the same key", () => {
  for (const e of presetKeys()) {
    const s = fileShape(e.scope, e.key); if (!s) continue;
    const r = SafeJSON.check(e.def, s);
    assert.ok(r.value !== undefined && (!s.test || e.def === null || s.test(e.def)), `${e.id}: the preset default ${JSON.stringify(e.def)} is refused by the settings file`);
  }
});

console.log(`settings-schemas.test.js: ${n} checks passed`);
