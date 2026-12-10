/* Unit test for the shared helpers of js/core/core.js (the block "shared helpers"; CONTRACT.md section 5 "Shared helpers") and
 * the Zip path / name helpers of js/io/zip.js. Ids HLP-xx. The block runs in a vm with small stand-ins for the browser.
 * Run: node app/test/helpers.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Engine = require("../js/core/engine.js");
const Zip = require("../js/io/zip.js");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "core", "core.js"), "utf8");
const a = src.indexOf("/* ---------- shared helpers"), b = src.indexOf("/* ---------- end of shared helpers ---------- */");
assert.ok(a > 0 && b > a, "core.js holds the shared helpers block");
const NAMES = ["sleep", "hasOwn", "isPlainObj", "lc", "lcTrim", "hmToMin", "cloneOpt", "lsGetJSON", "lsSetJSON", "b64FromBytes", "bytesFromB64", "b64FromText", "textFromB64",
  "isClaudeHost", "isTypingEl", "curProject", "curTask", "settingsCategory", "refreshSettingsSoon", "refreshSettingsPage", "settingsKit", "saveDownload"];
function load(extra = {}) {
  const store = new Map();
  const env = Object.assign({
    S: { route: "inbox", projects: {}, tasks: {}, openId: null }, CAP: {}, window: {}, renderBody: () => { env.rendered = (env.rendered || 0) + 1; },
    esc: s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";"), clone: o => JSON.parse(JSON.stringify(o)),
    SafeJSON: { or: (t, d) => { try { return t == null ? d : JSON.parse(t); } catch (e) { return d; } } },
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    setTimeout, clearTimeout, Promise, Uint8Array, TextEncoder, TextDecoder, Blob, File, btoa, atob, URL, store,
  }, extra);
  const c = vm.createContext(env);
  vm.runInContext(src.slice(a, b) + `\nthis.out = { ${NAMES.join(", ")} };`, c);
  return Object.assign(c.out, { env });
}
const H = load();
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

(async () => {
  await ok("HLP-01 every helper is declared once in the app", () => {
    const all = []; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) all.push(fs.readFileSync(p, "utf8")); });
    walk(path.join(__dirname, "..", "js")); // lib/ modules keep their own (module-scoped, self-contained) copies
    for (const k of NAMES) { const re = new RegExp(`^(?:const|let|function) ${k}\\b`, "m"); assert.strictEqual(all.filter(s => re.test(s)).length, 1, k + " has one top-level declaration"); }
    assert.ok(/\/\*\*[^\n]*\*\/\n(?:let [^\n]*\n)?const (sleep|hasOwn)/.test(src.slice(a, b)), "doc comments");
  });
  await ok("HLP-02 sleep, hasOwn, isPlainObj, lc, lcTrim", async () => {
    const t0 = Date.now(); await H.sleep(20); assert.ok(Date.now() - t0 >= 15);
    const np = Object.create(null); np.x = 1;
    assert.strictEqual(H.hasOwn(np, "x"), true); assert.strictEqual(H.hasOwn({ hasOwnProperty: () => true }, "y"), false); assert.strictEqual(H.hasOwn(null, "x"), false); assert.strictEqual(H.hasOwn({ a: undefined }, "a"), true);
    assert.deepStrictEqual([{}, [], null, "x", 1, np].map(H.isPlainObj), [true, false, false, false, false, true]);
    assert.deepStrictEqual([H.lc(" AbC "), H.lc(null), H.lc(undefined), H.lc(0), H.lcTrim(" AbC ")], [" abc ", "", "", "0", "abc"]);
  });
  await ok("HLP-03 hmToMin, cloneOpt, Engine aliases pad / parseYmd", () => {
    assert.deepStrictEqual(["09:30", "9:05", "23:59:10", "", null, "x"].map(H.hmToMin), [570, 545, 1439, null, null, null]);
    const o = { a: [1, { b: 2 }] }; const c = H.cloneOpt(o); assert.deepStrictEqual(c, o); assert.notStrictEqual(c.a, o.a); assert.strictEqual(H.cloneOpt(undefined), undefined);
    assert.strictEqual(Engine.pad(7), "07"); assert.strictEqual(Engine.parseYmd("2026-03-04T10:00").getDate(), 4);
    assert.ok(/^const pad = Engine\.pad;/m.test(src) && /^const parseYmd = Engine\.parseYmd;/m.test(src), "core.js uses the engine's pad and parseYmd");
  });
  await ok("HLP-04 lsGetJSON / lsSetJSON: default, bad JSON, remove on null, keepNull", () => {
    assert.strictEqual(H.lsGetJSON("k", 5), 5);
    H.lsSetJSON("k", { a: 1 }); assert.deepStrictEqual(H.lsGetJSON("k", null), { a: 1 });
    H.env.store.set("bad", "{nope"); assert.strictEqual(H.lsGetJSON("bad", "d"), "d");
    H.lsSetJSON("k", null); assert.strictEqual(H.env.store.has("k"), false);
    H.lsSetJSON("k", null, true); assert.strictEqual(H.env.store.get("k"), "null"); assert.strictEqual(H.lsGetJSON("k", 3), 3);
    const T = load({ localStorage: { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} } });
    assert.strictEqual(T.lsGetJSON("x", 1), 1); T.lsSetJSON("x", 2); // no throw
  });
  await ok("HLP-05 base64: bytes, base64url without padding, UTF-8 text, large input", () => {
    const u = new Uint8Array([0, 1, 250, 251, 255]);
    assert.strictEqual(H.b64FromBytes(u), Buffer.from(u).toString("base64"));
    assert.deepStrictEqual([...H.bytesFromB64(Buffer.from(u).toString("base64url"))], [...u]);
    assert.strictEqual(H.textFromB64(H.b64FromText("Grüße ✓ 漢字")), "Grüße ✓ 漢字");
    const big = new Uint8Array(300000).map((_, i) => i * 7); assert.strictEqual(H.b64FromBytes(big.buffer), Buffer.from(big).toString("base64"));
    assert.throws(() => H.bytesFromB64("@@@"));
  });
  await ok("HLP-06 isClaudeHost, isTypingEl, curProject, curTask", () => {
    assert.strictEqual(H.isClaudeHost(), false); H.env.window.claude = { use: () => null }; assert.strictEqual(H.isClaudeHost(), true); H.env.window.claude = { use: 1 }; assert.strictEqual(H.isClaudeHost(), false);
    assert.deepStrictEqual([{ tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }, { tagName: "DIV" }, null].map(H.isTypingEl), [true, true, true, true, false, false]);
    H.env.S.projects.p1 = { id: "p1" }; H.env.S.route = "project-p1"; assert.strictEqual(H.curProject().id, "p1"); H.env.S.route = "project-gone"; assert.strictEqual(H.curProject(), null); H.env.S.route = "inbox"; assert.strictEqual(H.curProject(), null);
    assert.strictEqual(H.curTask(), null, "no kbTask yet, nothing open");
    H.env.S.tasks.t1 = { id: "t1" }; H.env.S.openId = "t1"; assert.strictEqual(H.curTask().id, "t1");
    const K = load(); K.env.S.tasks.k = { id: "k" }; K.env.S.tasks.t1 = { id: "t1" }; K.env.S.openId = "t1"; vm.runInContext("var kbTask = () => S.tasks.k;", K.env);
    assert.strictEqual(K.curTask().id, "k", "the keyboard's task (kbTask) wins over the open one");
  });
  await ok("HLP-07 settingsCategory, refreshSettingsSoon (once), refreshSettingsPage (now), settingsKit", async () => {
    H.settingsCategory("x", "data"); H.env.window.SETTINGS_CATEGORY_OF = {}; H.settingsCategory("x", "data"); assert.deepStrictEqual(H.env.window.SETTINGS_CATEGORY_OF, { x: "data" });
    H.refreshSettingsPage(); // no Settings page (window.refreshSettings unset): nothing, and no guard needed
    let r = 0; H.env.window.refreshSettings = () => r++; H.refreshSettingsSoon(); H.refreshSettingsSoon(); H.refreshSettingsSoon(); await H.sleep(10); assert.strictEqual(r, 1, "three calls, one redraw");
    H.refreshSettingsPage(); assert.strictEqual(r, 2, "refreshSettingsPage redraws at once (synchronous)"); r = 1;
    const W = { msg: {} }; const k = H.settingsKit(W, "zz");
    k.say("a", "Hello <b>", "ok"); assert.strictEqual(JSON.stringify(W.msg.a), '{"msg":"Hello <b>","kind":"ok"}'); assert.strictEqual(r, 2);
    assert.ok(/class="px-msg ok zz-msg" role="status" data-zz-msg="a">Hello &#60;b&#62;</.test(k.msgHTML("a"))); k.say("a", ""); assert.strictEqual(k.msgHTML("a"), "");
    assert.strictEqual(k.deviceId(), "browser"); k.META().set("d", { q: 1 }); assert.deepStrictEqual(k.META().get("d", null), { q: 1 }); assert.ok(H.env.store.has("zz-d"), "falls back to localStorage under the prefix");
    H.env.window.TrellisStorage = { meta: { get: () => "m" }, deviceId: () => "dev1" }; vm.runInContext("var TrellisStorage = window.TrellisStorage;", H.env);
    assert.strictEqual(k.META().get("d", null), "m", "device meta once TrellisStorage is there"); assert.strictEqual(k.deviceId(), "dev1");
    assert.strictEqual(k.cat, H.settingsCategory);
    delete H.env.window.refreshSettings; k.refresh(); assert.ok(H.env.rendered >= 1, "no Settings page: the body redraws");
  });
  await ok("HLP-08 saveDownload: CAP.downloads (text and bytes), else a download link", async () => {
    const got = []; const D = load({ CAP: { downloads: { save: x => { got.push(x); return Promise.resolve(); } } } });
    assert.strictEqual(await D.saveDownload("a.txt", "hi", "text/plain"), true); assert.strictEqual(JSON.stringify(got[0]), JSON.stringify({ filename: "a.txt", data: "hi", mimeType: "text/plain" }));
    await D.saveDownload("b.bin", new Uint8Array([1, 2]), "application/octet-stream"); assert.ok(got[1] instanceof File && got[1].name === "b.bin");
    const F = load({ CAP: { downloads: { save: () => Promise.reject(new Error("no")) } } }); assert.strictEqual(await F.saveDownload("c.txt", "x", "text/plain"), false);
    const clicked = []; const el = { click() { clicked.push(this.download); }, remove() {} };
    const L = load({ document: { createElement: () => el, body: { appendChild: () => {} } }, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} } });
    assert.strictEqual(await L.saveDownload("d.csv", "a,b", "text/csv"), true); assert.strictEqual(clicked.join(), "d.csv");
  });
  await ok("HLP-09 Zip.normPath, decodePath, safeName, crc32", () => {
    assert.strictEqual(Zip.normPath("a/./b/../c//d"), "a/c/d"); assert.strictEqual(Zip.normPath("../../x"), "x");
    assert.strictEqual(Zip.decodePath("a%20b"), "a b"); assert.strictEqual(Zip.decodePath("100%"), "100%");
    assert.strictEqual(Zip.safeName(' a/b:c*?"<>| \u0001 '), "a b c"); assert.strictEqual(Zip.safeName("", "page"), "page"); assert.strictEqual(Zip.safeName("x".repeat(100)).length, 80);
    assert.strictEqual(Zip.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  });
  console.log(`helpers.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
