/* node app/test/sync-split.test.js — the start-up headroom split (package maint-headroom): js/sync/sync.js keeps the
 * start-up sync core while envelope v4 / the Keyring's channel handles (js/sync/sync-channels.js) and the Google Drive /
 * WebDAV transports (js/sync/sync-transports.js) load lazily, and the strings of lazily loaded screens live in
 * app/locales/lazy.json instead of the English catalogue embedded in js/i18n/i18n.js.
 *   SSP-01 in Node, TrellisSync shows the lazy parts' functions (required on first use) with the old names
 *   SSP-02 a page (no CommonJS) runs sync.js without them: the getters read undefined, channel(id) throws not_loaded,
 *          and once the scripts ran (or useTransports() loaded sync-transports.js through lzSrc) they work there too
 *   SSP-03 the moved code is not start-up code: sync.js no longer contains it, index.html does not load the new files,
 *          and the loaders of direct sync and shared spaces wait on TrellisSync.useChannels() (not a pre-listed
 *          sync-channels.js) before the code that opens a channel
 *   SSP-04 every exact key of locales/lazy.json is out of the embedded catalogue, in locales/en.json, never quoted by a
 *          start-up script, and its English is inline in the code (LX fallbacks)
 *   SSP-05 a page loads sync-channels.js on demand: useChannels() loads it once through lzSrc, and Keyring channel(id)
 *          without it throws not_loaded but starts that load, so the next call works (no loader has to pre-list it)
 *   SSP-06 a lazy part that cannot load fails with one error code (server_unavailable), whether lzSrc rejects or not */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, "..");
const M = require("../../scripts/startup-metrics.js");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");

let n = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);

test("SSP-01 Node: the lazy parts show on TrellisSync under their old names", () => {
  const S = require("../js/sync/sync.js");
  for (const k of ["DriveConnectorTransport", "WebDavTransport", "WebDavRelay", "decodeContent", "extractFiles", "extractId", "b64ToText", "encryptBatch4", "decryptBatch4"]) {
    assert.strictEqual(typeof S.TrellisSync[k], "function", "TrellisSync." + k);
    assert.strictEqual(S[k], S.TrellisSync[k], "module.exports." + k);
  }
  assert.strictEqual(S.TrellisSync.decodeContent({ a: JSON.stringify({ format: "trellis-sync" }) }), JSON.stringify({ format: "trellis-sync" }));
  assert.strictEqual(typeof S.TrellisSync.Keyring().channel("p2p:g1").seal, "function");
});

/** A context like the page's: the classic scripts' shared global scope, WebCrypto, no module / require. */
function pageContext() {
  const ctx = vm.createContext({ crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, btoa, console, setTimeout, clearTimeout, URL, Date, Promise });
  ctx.globalThis = ctx;
  for (const f of ["lib/crdt-fields.js", "lib/sync-merge.js", "lib/inbound.js", "js/sync/sync.js"]) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}

test("SSP-02 page: undefined / not_loaded until the lazy files run, then the same API", async () => {
  const ctx = pageContext();
  const TS = vm.runInContext("TrellisSync", ctx);
  assert.strictEqual(TS.WebDavTransport, undefined); assert.strictEqual(TS.encryptBatch4, undefined);
  assert.throws(() => TS.Keyring().channel("p2p:g1"), e => e && e.code === "not_loaded");
  // useTransports() loads sync-transports.js with the page's lzSrc
  const asked = [];
  ctx.lzSrc = async src => { asked.push(src); vm.runInContext(read(src), ctx, { filename: src }); };
  vm.runInContext("var lzSrc = globalThis.lzSrc;", ctx);
  const T = await TS.useTransports();
  assert.deepStrictEqual(asked, ["js/sync/sync-transports.js"]);
  assert.strictEqual(typeof T.WebDavTransport, "function"); assert.strictEqual(TS.WebDavTransport, T.WebDavTransport);
  await TS.useTransports(); assert.strictEqual(asked.length, 1, "loaded once");
  // a file provider sync over the lazily loaded Drive transport
  const files = new Map(); let id = 0;
  const mcp = { async callTool(server, tool, args) {
    if (tool === "search_files") return { files: [...files.values()].filter(f => !f.trashed && (/trellis-sync-/.test(args.query) ? f.name.startsWith("trellis-sync-") : f.name === "Trellis Sync")).map(f => ({ id: f.id, title: f.name })) };
    if (tool === "create_file") { const f = { id: "f" + String(++id).padStart(10, "0"), name: args.title, text: args.textContent }; files.set(f.id, f); return { id: f.id }; }
    if (tool === "download_file_content") return { content: files.get(args.fileId).text };
    if (tool === "trash_file") { files.get(args.fileId).trashed = true; return {}; }
    throw { code: "tool_error" };
  } };
  const local = Object.assign(TS.buildSnapshotFrom({ tasks: { t1: { id: "t1", title: "A", updatedAt: 1 } }, projects: {}, settings: {} }, { deviceId: "dA" }, 2).snapshot, { deviceId: "dA" });
  const r = await TS.runFileSync({ transport: T.DriveConnectorTransport({ getMcp: async () => mcp }), local, deviceId: "dA", now: 3 });
  assert.ok(r.merged.tasks.t1 && [...files.values()].some(f => f.name === "trellis-sync-dA.json"), "synced through the Drive transport");
  // the channels file, as the spaces / P2P loaders run it
  vm.runInContext(read("js/sync/sync-channels.js"), ctx, { filename: "js/sync/sync-channels.js" });
  assert.strictEqual(typeof TS.encryptBatch4, "function");
  const h = TS.Keyring().channel("p2p:g1"); await h.setKey(1, vm.runInContext("new Uint8Array(32).fill(7)", ctx)); // the page realm's Uint8Array
  assert.strictEqual(JSON.stringify(h.epochs()), "[1]");
  assert.throws(() => TS.Keyring().channel("nope"), e => e && e.code === "bad_channel");
});

test("SSP-03 the moved code is lazy: not in sync.js, not in index.html, loaded before channels open", () => {
  const sync = read("js/sync/sync.js");
  for (const s of ["function WebDavTransport", "function DriveConnectorTransport", "async function encryptBatch4", "async function decryptBatch4", "function shape4", "async peek(env"]) assert.ok(!sync.includes(s), "sync.js still has " + s);
  const startup = M.startupScripts();
  assert.ok(startup.includes("js/sync/sync.js"));
  for (const f of ["js/sync/sync-channels.js", "js/sync/sync-transports.js"]) assert.ok(!startup.includes(f) && !read("index.html").includes(f), f + " is not start-up code");
  const p2p = read("js/spaces/p2p.js"), sp = read("js/spaces/spaces.js");
  for (const [f, src] of [["p2p.js", p2p], ["spaces.js", sp]]) assert.ok(!src.includes('"js/sync/sync-channels.js"'), f + " no longer pre-lists sync-channels.js");
  assert.ok(/libs\(\)\.then\(\(\) => TrellisSync\.useChannels\(\)\)\.then\(\(\) => TrellisP2PApp\.start\(\)\)/.test(p2p), "p2p.js waits on useChannels() before starting the app");
  const le = sp.slice(sp.indexOf("function loadE2E()"), sp.indexOf("let E2A"));
  assert.ok((le.match(/TrellisSync\.useChannels\(\)/g) || []).length === 2, "spaces.js loadE2E waits on useChannels() on both paths");
});

test("SSP-04 lazy strings: out of the embedded catalogue, in en.json, not quoted at start-up, English inline", () => {
  delete require.cache[require.resolve("../js/i18n/i18n.js")];
  const I18n = require("../js/i18n/i18n.js");
  const en = JSON.parse(read("locales/en.json"));
  const exact = JSON.parse(read("locales/lazy.json")).keys.filter(k => !k.endsWith("*"));
  const startup = M.startupScripts().filter(f => f !== "js/i18n/i18n.js").map(read).join("\n") + read("index.html");
  let src = ""; const walk = d => fs.readdirSync(path.join(APP, d), { withFileTypes: true }).forEach(e => { const r = d + "/" + e.name; if (e.isDirectory()) walk(r); else if (r.endsWith(".js")) src += read(r); });
  walk("js"); walk("lib");
  assert.ok(exact.length > 500, "the moved keys are listed");
  for (const k of exact) {
    assert.ok(!(k in I18n.EN), k + " is still in the embedded catalogue");
    assert.strictEqual(typeof en[k], "string", k + " is in locales/en.json");
    assert.ok(!startup.includes('"' + k + '"') && !startup.includes("'" + k + "'"), k + " is quoted by a start-up script");
    assert.ok(src.includes(en[k]) || src.includes(JSON.stringify(en[k]).slice(1, -1)), k + ": its English is inline in the code");
  }
});

test("SSP-05 page: sync-channels.js loads on demand (useChannels, or a channel(id) call starts it)", async () => {
  const ctx = pageContext(); const TS = vm.runInContext("TrellisSync", ctx);
  const asked = [];
  ctx.lzSrc = async src => { asked.push(src); vm.runInContext(read(src), ctx, { filename: src }); };
  vm.runInContext("var lzSrc = globalThis.lzSrc;", ctx);
  assert.throws(() => TS.Keyring().channel("p2p:g1"), e => e && e.code === "not_loaded");
  await new Promise(r => setTimeout(r, 0));
  assert.deepStrictEqual(asked, ["js/sync/sync-channels.js"], "the failed call started the load");
  assert.strictEqual(typeof TS.Keyring().channel("p2p:g1").seal, "function", "the next call works");
  const m = await TS.useChannels(); assert.strictEqual(m.encryptBatch4, TS.encryptBatch4); assert.strictEqual(asked.length, 1, "loaded once");
  const ctx2 = pageContext(); const TS2 = vm.runInContext("TrellisSync", ctx2); const asked2 = [];
  ctx2.lzSrc = async src => { asked2.push(src); vm.runInContext(read(src), ctx2, { filename: src }); };
  vm.runInContext("var lzSrc = globalThis.lzSrc;", ctx2);
  await TS2.useChannels();
  assert.deepStrictEqual(asked2, ["js/sync/sync-channels.js"]);
  assert.strictEqual(typeof TS2.Keyring().channel("space:s1").seal, "function", "useChannels() alone readies channel(id)");
});

test("SSP-06 a lazy part that cannot load: one error code", async () => {
  for (const lz of ["async () => { throw new Error('offline'); }", "async () => {}"]) {
    const ctx = pageContext(); const TS = vm.runInContext("TrellisSync", ctx);
    vm.runInContext("var lzSrc = " + lz + ";", ctx);
    for (const use of ["useTransports", "useChannels"]) await assert.rejects(TS[use](), e => e && e.code === "server_unavailable", use + " with lzSrc " + lz);
  }
});

(async () => {
  for (const [name, fn] of queue) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`sync-split.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
