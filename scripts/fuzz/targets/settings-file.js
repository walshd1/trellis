/* Fuzz target "settings-file": js/io/settings-file.js (Settings → Data → Import settings) in the real page — SettingsFile.plan
 * on mutated settings files (SafeJSON underneath), then apply and undo. Inputs: JSON texts; corpus: a settings file with
 * preferences and device prefs, files with prototype keys and secrets slipped in, and wrong formats.
 * Properties: plan never throws and refuses with a message or lists changes; every change it lists fits that key's shape;
 * apply never touches secrets or anything outside the listed keys (sync settings, AI keys, the URL token, Object.prototype);
 * after apply the export still builds and reads back; undo puts S.settings back exactly.
 * Node + Playwright, mode "main", skipped by --ci unless --browser (docs/testing-fuzz.md). Tests: app/test/fuzz-sanitizer.smoke.js. */
"use strict";
const B = require("../lib/browser.js");
const { PropertyError } = require("../lib/check.js");

const FILE = { format: "trellis-settings", version: 1, exportedAt: "2026-11-15T10:00:00.000Z", app: "1.0", settings: { focusLimit: 7, weekStart: 0, dailyGoal: 5, quickAddMode: "todoist", pomo: { work: 30, brk: 5, preset: "custom" }, defaultDueTime: "09:00", keyMap: { "new-task": "n" }, qaTokens: { due: true }, digests: { morning: "07:30", weeklyDay: 1 }, reviewEvery: { n: 2, unit: "week" } }, device: { theme: "dark", accent: "blue", listTint: true } };
const corpus = () => [JSON.stringify(FILE), JSON.stringify(Object.assign({}, FILE, { settings: Object.assign({ syncToken: "x", sync: { selfhosted: { token: "T" } }, ai: { apiKey: "K" }, urlToken: "U" }, FILE.settings) })),
  '{"format":"trellis-settings","version":1,"settings":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"focusLimit":3}}', '{"format":"trellis-settings","version":99,"settings":{"focusLimit":4,"x":1}}',
  '{"format":"other","version":1}', "[]", "null", '{"format":"trellis-settings","version":1,"settings":[],"device":"x"}', '{"format":"trellis-settings","version":1,"settings":{"pomo":null,"keyMap":{"a":"' + "k".repeat(50) + '"}}}'];

const CHECK = `async (text) => {
  if (typeof SettingsFile.plan !== "function") await lzJS("io/settings-file");
  const J = v => JSON.stringify(v === undefined ? null : v);
  const secret = () => J([S.settings.sync, S.settings.ai, S.settings.urlToken, S.settings.syncToken, S.settings.w5dServer]);
  const before = J(S.settings), sec = secret();
  const p = SettingsFile.plan(text);
  if (!p || typeof p.ok !== "boolean") throw new Error("plan gives {ok}");
  if (!p.ok) { if (typeof p.error !== "string" || !p.error) throw new Error("a refusal has a message"); return; }
  for (const c of p.changes) {
    const keys = SettingsFile.keysOf(c.scope === "device");
    if (!Object.prototype.hasOwnProperty.call(keys, c.key)) throw new Error("a change to a key outside the list: " + c.key);
    const shape = Object.assign({}, keys[c.key]); delete shape.test; delete shape.def;
    const r = SafeJSON.check(c.to, shape);
    if (r.value === undefined && c.to !== null) throw new Error("a change that does not fit its shape: " + c.key + " = " + J(c.to).slice(0, 80));
  }
  const undo = SettingsFile.apply(p);
  if (({}).polluted !== undefined) throw new Error("Object.prototype was changed");
  if (secret() !== sec) throw new Error("a secret setting changed");
  const after = JSON.parse(J(S.settings));
  for (const k of Object.keys(after)) if (J(after[k]) !== J(JSON.parse(before)[k]) && !p.changes.some(c => c.scope === "settings" && c.key === k) && !/^(quickAddModeChosen|trashDaysSet|_\\w*|updatedAt|settingsMeta)$/.test(k)) throw new Error("a key outside the plan changed: " + k);
  const back = SettingsFile.plan(SettingsFile.text());
  if (!back.ok) throw new Error("the export after apply does not read back: " + back.error);
  undo();
  const now = JSON.parse(J(S.settings)), was = JSON.parse(before);
  for (const k of new Set([...Object.keys(now), ...Object.keys(was)])) if (J(now[k]) !== J(was[k]) && !/^(quickAddModeChosen|trashDaysSet|_\\w*|updatedAt|settingsMeta)$/.test(k)) throw new Error("undo did not put " + k + " back: " + J(was[k]).slice(0, 60) + " → " + J(now[k]).slice(0, 60));
}`;

let P = null;
/** One page for every input. */
async function page() { if (!P) P = await B.open(); return P.page; }

module.exports = {
  mode: "main",
  ci: 150,
  timeoutMs: 60000,
  corpus,
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const base = rng.pick(c);
    if (rng.chance(0.7)) { try { return JSON.stringify(M.mutateValue(rng, JSON.parse(base), c)); } catch (e) { /* not JSON: text */ } }
    return M.mutateText(rng, base, c);
  },
  async setup() { await page(); },
  async teardown() { if (P) await P.close(); P = null; },
  /** One input (fixtures, --only). */
  async run(text) {
    const [[, f]] = await B.batch(await page(), CHECK, [[0, text]]);
    if (f) throw new PropertyError(f.message);
  },
  /** Inputs in batches of 50 inside the page → the failures, with their inputs. */
  async runBatch(list) {
    const pg = await page(), out = [];
    for (let k = 0; k < list.length; k += 50) {
      const part = list.slice(k, k + 50);
      for (const [i, f] of await B.batch(pg, CHECK, part, 120000)) if (f) out.push({ iter: i, input: part.find(x => x[0] === i)[1], fail: { sig: `${f.name}: ${f.message.replace(/"[^"]*"|\d+/g, "_").slice(0, 120)}`, name: f.name, message: f.message, stack: f.stack } });
    }
    return out;
  },
};
