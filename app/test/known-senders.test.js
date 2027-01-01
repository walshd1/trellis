/* Known senders: every message channel of the app names who may send on it (src/lib/inbound.js SENDERS) and refuses anyone else
 * before it reads the message; the server's message bus has the same rule (server/test/bus-core.test.js BC-04, BC-13).
 *   KS-01 each channel takes a message from its known sender and none from another page, worker, folder or origin
 *   KS-02 a channel that SENDERS does not list takes nothing; every channel the source listens on is listed, and none else
 *   KS-03 the places that post on a channel, start a worker or open a BroadcastChannel are the ones named here
 *   KS-04 listeners outside guard() tell their sender apart themselves (plug-in frames, the web clipper, frame boot scripts)
 *   KS-05 desktop: only the main window may emit events; the capture window hands over its text with one command
 *   KS-06 internal hooks: each Hooks name is raised by the files named here (fixtures/hook-senders.json)
 * Run: node app/test/known-senders.test.js (--write: write fixtures/hook-senders.json again after a deliberate change) */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, ".."), ROOT = path.join(APP, "..");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const files = ["js", "src/lib"].flatMap(d => fs.readdirSync(path.join(APP, d), { recursive: true }).filter(f => f.endsWith(".js")).map(f => path.posix.join(d, f.split(path.sep).join("/"))));
const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(APP, f), "utf8").replace(/^\s*(?:\/?\*|\/\/).*$/gm, "")]));
const IN = require("../lib/inbound.js");

/** lib/inbound.js as a page or a service worker at base loads it. */
function load(base, worker) {
  const ctx = vm.createContext(Object.assign({ URL, location: new URL(base), TrellisSyncMerge: undefined }, worker ? { registration: { scope: base } } : { document: { baseURI: base + "index.html" } }));
  vm.runInContext(fs.readFileSync(path.join(APP, "lib/inbound.js"), "utf8") + "\n;globalThis.IN = TrellisInbound;", ctx); return ctx.IN;
}
/* Who posts messages: [file]: how many places. */
const POSTS = {
  "js/ai/stt-local.js": 2,
  "js/ai/stt-whisper-worker.js": 1,
  "js/core/render-perf.js": 1,
  "js/core/tab-writer.js": 2,
  "js/integrations/plugin-api-folders.js": 1,
  "js/integrations/plugin-commands.js": 2,
  "js/integrations/plugin-objects.js": 1,
  "js/integrations/plugin-runner.js": 8,
  "js/integrations/plugins-api.js": 1,
  "js/io/export-zip.js": 1,
  "js/io/import-ui.js": 1,
  "js/io/io-more-core.js": 1,
  "js/io/sign-in-import.js": 1,
  "js/platform/pwa-plus.js": 1,
  "js/platform/pwa-sw.js": 1,
  "js/platform/web-push.js": 1,
  "js/security/applock.js": 1,
  "js/security/atrest.js": 2,
  "js/sync/kdf-worker.js": 2,
  "js/taskwarrior/hooks.js": 3,
  "src/lib/kdf.js": 1,
};
const ANY = { type: "text", max: 20 };
/** Whether channel takes the event e in the copy I. */
const takes = (I, channel, e) => { let got = false; I.guard(channel, ANY, () => { got = true; }, channel.startsWith("native.") ? p => p : undefined)(channel.startsWith("native.") ? "hi" : Object.assign({ data: "hi" }, e)); return got; };

ok("KS-01 only the known sender of each channel is heard", () => {
  const base = "https://shared.example/trellis/", page = load(base), sw = load(base, true), file = load("file:///opt/trellis/");
  const cases = {
    page: [sw, [{ source: { url: base } }, { source: { url: base + "index.html?x=1#y" } }], [{}, { source: null }, { source: { url: "https://shared.example/other/" } }, { source: { url: "https://shared.example/trellis-evil/" } }, { source: { url: "https://evil.example/trellis/" } }, { source: { scriptURL: base + "sw.js" } }]],
    worker: [page, [{ source: { scriptURL: base + "sw.js" } }], [{}, { source: null }, { source: { scriptURL: "https://shared.example/sw.js" } }, { source: { scriptURL: "https://shared.example/other/sw.js" } }, { source: { url: base } }, { source: { scriptURL: 7 } }]],
    tab: [page, [{ origin: "https://shared.example" }], [{}, { origin: "" }, { origin: "null" }, { origin: "http://shared.example" }, { origin: "https://shared.example.evil" }]],
  };
  for (const [ch, who] of Object.entries(IN.SENDERS)) {
    if (who === "shell") { assert.ok(takes(page, ch)); continue; }
    const [I, good, bad] = cases[who];
    good.forEach(e => assert.ok(takes(I, ch, e), ch + " hears " + JSON.stringify(e)));
    const before = I.stats()[ch] || 0; bad.forEach(e => assert.ok(!takes(I, ch, e), ch + " refuses " + JSON.stringify(e)));
    assert.strictEqual(I.stats()[ch], before + bad.length, "each refusal is counted"); assert.strictEqual(I.recent().at(-1).code, "sender");
  }
  assert.ok(takes(file, "bc.lock", { origin: "null" }) && takes(file, "bc.lock", { origin: "file://" }) && !takes(file, "bc.lock", { origin: "https://evil.example" }), "a page opened from a file");
});
ok("KS-02 an unlisted channel takes nothing; the list and the source agree", () => {
  const page = load("https://app.example/"), all = { origin: "https://app.example", source: { url: "https://app.example/", scriptURL: "https://app.example/sw.js" } };
  for (const ch of ["bc.new", "constructor", "__proto__", ""]) assert.ok(!takes(page, ch, all), ch);
  const text = Object.values(src).join("\n") + fs.readFileSync(path.join(ROOT, "scripts/build-web.js"), "utf8");
  assert.deepStrictEqual([...new Set([...text.matchAll(/\.guard\(\s*"([^"]+)"/g)].map(m => m[1]))].sort(), Object.keys(IN.SENDERS).sort());
  assert.ok(!/\.guard\(\s*[^"\s]/.test(text), "a channel's name is written out where it is listened on");
});
ok("KS-03 the senders in the source are the known ones", () => {
  const count = re => Object.fromEntries(files.map(f => [f, (src[f].match(re) || []).length]).filter(x => x[1]));
  assert.deepStrictEqual(count(/\.postMessage\(/g), POSTS, "a new place that posts a message: say here what it sends and to whom");
  assert.deepStrictEqual(Object.fromEntries(Object.entries(src).flatMap(([f, s]) => [...s.matchAll(/new BroadcastChannel\("([^"]+)"\)/g)].map(m => [m[1] + " " + f, 1]))),
    Object.fromEntries(["trellis-changes js/core/tab-writer.js", "trellis-lock js/security/applock.js", "trellis-atrest js/security/atrest.js", "trellis-trello js/io/trello-handoff.js", "trellis-trello js/io/sign-in-import.js"].map(k => [k, 1])));
  assert.strictEqual(Object.values(src).join("").match(/new BroadcastChannel\(/g).length, 5, "and every channel is named by a plain string");
  assert.deepStrictEqual(count(/\bnew (?:Shared)?Worker\(/g), { "js/ai/stt-local.js": 2, "js/core/render-perf.js": 1, "js/integrations/plugin-runner.js": 1, "src/lib/kdf.js": 1 }, "workers answer only the page that started them");
  // the Trello token is taken only by the tab that asked for it
  const t = src["js/io/trello-handoff.js"]; assert.strictEqual((t.match(/if \(waiting\(\)\) adoptTrello\(d\.token\)/g) || []).length, 2); assert.ok(src["js/io/sign-in-import-settings.js"].includes('sessionStorage.setItem("w5bTrelloPending"'));
});
ok("KS-04 the other message listeners compare e.source themselves", () => {
  const own = { "js/integrations/plugin-runner.js": /contentWindow === e\.source\); if \(!id\) return;/, "js/io/export-zip.js": /e\.source !== window\.opener \|\| !nonce/ };
  const inFrame = ["js/integrations/plugin-runner.js", "js/integrations/plugin-commands.js", "js/integrations/plugin-objects.js", "js/integrations/plugins-api.js", "js/integrations/plugin-api-folders.js", "js/io/io-more-core.js"];
  for (const f of files) for (const m of src[f].matchAll(/addEventListener\(\s*["']message["']\s*,/g)) {
    const at = src[f].slice(m.index, m.index + 700);
    if (/^[^,]*,\s*(?:IN|TrellisInbound)\.guard\(/.test(at)) continue;
    const frame = inFrame.includes(f) && /^[^,]*,\s*function(?:\s+\w+)?\s*\(\w+\)\s*\{\s*if\s*\(\w\.source\s*(?:!==\s*parent\)\s*return|===\s*(?:w|parent)\b)/.test(at);
    assert.ok(frame || (own[f] && own[f].test(at)), f + ": a message listener that does not say who may send: " + at.slice(0, 160));
  }
});
ok("KS-05 desktop windows", () => {
  const dir = path.join(ROOT, "desktop/src-tauri/capabilities"), caps = Object.fromEntries(fs.readdirSync(dir).map(f => [f, JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))]));
  assert.deepStrictEqual(Object.keys(caps).sort(), ["capture.json", "main.json"]);
  assert.deepStrictEqual(caps["capture.json"].windows, ["capture"]); assert.deepStrictEqual(caps["main.json"].windows, ["main"]);
  assert.deepStrictEqual(caps["capture.json"].permissions.slice().sort(), ["allow-capture-forward", "core:window:allow-hide"]);
  for (const c of Object.values(caps)) assert.ok(!c.remote && !c.webviews, "no web address and no other view is granted anything");
  const rust = fs.readdirSync(path.join(dir, "../src")).filter(f => f.endsWith(".rs")).map(f => fs.readFileSync(path.join(dir, "../src", f), "utf8")).join("\n");
  assert.ok(!/\.emit\(/.test(rust), "the shell sends its events to the main window by name (emit_to), not to every window");
  for (const m of rust.matchAll(/\.emit_to\(\s*([^,]+),/g)) assert.strictEqual(m[1], '"main"');
});
ok("KS-06 internal hooks are raised where they are expected", () => {
  const got = {}; for (const f of files) for (const m of src[f].matchAll(/\bHooks\.(?:emit|ask)\(\s*"([^"]+)"/g)) { const l = got[m[1]] || (got[m[1]] = []); if (!l.includes(f)) l.push(f); }
  const sorted = Object.fromEntries(Object.keys(got).sort().map(k => [k, got[k].sort()])), F = path.join(__dirname, "fixtures/hook-senders.json");
  if (process.argv.includes("--write")) fs.writeFileSync(F, JSON.stringify(sorted, null, 1) + "\n");
  assert.ok(!/\bHooks\.(?:emit|ask)\(\s*[^"\s]/.test(Object.values(src).join("\n")), "a hook's name is written out where it is raised");
  assert.deepStrictEqual(sorted, JSON.parse(fs.readFileSync(F, "utf8")), "a hook raised from a new file: --write if it is meant");
  const heard = new Set(Object.values(src).flatMap(s => [...s.matchAll(/\bHooks\.on\(\s*"([^"]+)"/g)].map(m => m[1])));
  assert.deepStrictEqual([...heard].filter(k => !sorted[k]), [], "nobody listens for a hook that is never raised");
});
console.log(`known-senders.test.js: ${n} checks passed`);
