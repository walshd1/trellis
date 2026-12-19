/* Wave 10 integrations, pure parts (js/platform/web-push.js, js/integrations/tracker-sources.js and
   js/integrations/plugin-packages.js; once wave10-int.js): service-worker push handlers, plug-in packages, catalogue
   index, provider normalizers, and the service worker's importScripts path. Test ids W10I-Uxx. Run: node test/wave10-int.test.js */
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const vm = require("node:vm");
const JS = (...p) => path.join(__dirname, "..", "js", ...p);
// W10I in the page is one object that each pure file adds its members to; in Node each file is its own module
const W10I = Object.assign({}, require(JS("platform", "web-push.js")), require(JS("integrations", "tracker-sources.js")), require(JS("integrations", "plugin-packages.js")));
const Zip = require(path.join(__dirname, "..", "js", "io", "zip.js"));
let n = 0; const fails = [];
const T = async (id, name, fn) => { try { await fn(); n++; console.log(`  ok - ${id} ${name}`); } catch (e) { fails.push(`${id}: ${e.message}`); console.log(`FAIL ${id} ${name}: ${e.stack}`); } };

/** A fake ServiceWorkerGlobalScope. */
function fakeSW() {
  const L = {}; const shown = []; const fetched = []; const opened = []; const posted = []; let windows = [];
  const sw = {
    location: { href: "https://app.example/trellis/sw.js", origin: "https://app.example" },
    addEventListener: (t, f) => { L[t] = f; },
    registration: { showNotification: (title, opts) => { shown.push({ title, opts }); return Promise.resolve(); } },
    fetch: (u, o) => { fetched.push({ u, o }); return Promise.resolve({ status: 0, type: "opaque" }); },
    clients: { matchAll: () => Promise.resolve(windows), openWindow: u => { opened.push(u); return Promise.resolve({}); } },
  };
  const fire = async (type, ev) => { const waits = []; L[type](Object.assign({ waitUntil: p => waits.push(p) }, ev)); await Promise.all(waits); };
  return { sw, L, shown, fetched, opened, posted, fire, setWindows: w => { windows = w; } };
}

const SYNC = ["https://sync.example"]; // the lock flag's origins: the sync servers this device subscribed with

(async () => {
  await T("W10I-U00", "the service worker's importScripts files exist and define W10I.swInstall without a DOM", async () => {
    const { SW_IMPORTS, serviceWorker } = require(path.join(__dirname, "..", "..", "scripts", "build-web.js"));
    assert.ok(SW_IMPORTS.length >= 1);
    const sw = String(serviceWorker("trellis-test", []));
    for (const rel of SW_IMPORTS) {
      assert.ok(fs.existsSync(path.join(__dirname, "..", ...rel.split("/"))), `app/${rel} is missing (scripts/build-web.js SW_IMPORTS)`);
      assert.ok(sw.includes(JSON.stringify("./" + rel)), `the generated sw.js imports ./${rel}`);
    }
    // a bare worker-like global: no window, no document, no module
    const L = {}; const self = { addEventListener: (t, fn) => { L[t] = fn; } };
    const ctx = vm.createContext({ self, console });
    for (const rel of SW_IMPORTS) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", ...rel.split("/")), "utf8"), ctx, { filename: rel });
    assert.equal(vm.runInContext("typeof W10I !== 'undefined' && W10I.swInstall(self)", ctx), true);
    assert.equal(typeof L.push, "function"); assert.equal(typeof L.notificationclick, "function");
  });
  await T("W10I-U01", "service worker shows a pushed reminder with Complete / Snooze actions in the user's words", async () => {
    const f = fakeSW(); assert.equal(W10I.swInstall(f.sw, () => ({ locked: false, origins: SYNC }) /* not locked (Node has no IndexedDB) */), true);
    const payload = { title: "Call the dentist", body: "Fällig 08:20", tag: "trellis-t1", taskId: "t1", at: "2026-11-17T08:20", actionUrl: "https://sync.example/push/action/abc.def", labels: { complete: "Erledigt", snooze: "Später" }, snoozeMin: 10 };
    await f.fire("push", { data: { json: () => payload } });
    assert.equal(f.shown.length, 1);
    const o = f.shown[0].opts;
    assert.equal(f.shown[0].title, "Call the dentist"); assert.equal(o.body, "Fällig 08:20"); assert.equal(o.tag, "trellis-t1"); assert.equal(o.renotify, true);
    assert.deepEqual(o.actions, [{ action: "complete", title: "Erledigt" }, { action: "snooze", title: "Später" }]);
    assert.equal(o.data.taskId, "t1");
  });
  await T("W10I-U01b", "app lock: while the page's lock flag is set the service worker shows generic text, keeps Complete / Snooze, and a private push stays generic", async () => {
    let flag = { locked: true, text: "Du hast eine Erinnerung.", origins: SYNC };
    const f = fakeSW(); assert.equal(W10I.swInstall(f.sw, () => Promise.resolve(flag)), true);
    const payload = { title: "Secret appointment", body: "Due 08:20 · Room 12", tag: "trellis-t1", taskId: "t1", actionUrl: "https://sync.example/push/action/abc.def", labels: { complete: "Erledigt", snooze: "Später" }, snoozeMin: 10 };
    await f.fire("push", { data: { json: () => payload } });
    const n = f.shown[0];
    assert.equal(n.title, "Trellis"); assert.equal(n.opts.body, "Du hast eine Erinnerung.");
    assert.doesNotMatch(JSON.stringify(n.opts.data), /Secret|Room 12/, "no task text in the notification's data either");
    assert.deepEqual(n.opts.actions.map(a => a.action), ["complete", "snooze"]);
    await f.fire("notificationclick", { action: "complete", notification: { data: n.opts.data, close: () => {} } });
    assert.equal(f.fetched[0].u, "https://sync.example/push/action/abc.def?a=complete", "Complete still works while locked");
    // unlocked: the task text again; a private payload from the server (prefs.private) stays generic without the flag
    flag = { locked: false, text: "x", origins: SYNC };
    await f.fire("push", { data: { json: () => payload } });
    assert.equal(f.shown[1].title, "Secret appointment");
    await f.fire("push", { data: { json: () => ({ title: "Trellis", body: "You have a reminder.", private: true, taskId: "t2", actionUrl: "https://sync.example/push/action/x.y" }) } });
    assert.equal(f.shown[2].title, "Trellis"); assert.equal(f.shown[2].opts.body, "You have a reminder."); assert.equal(f.shown[2].opts.actions.length, 2);
    // a flag that can't be read fails closed: the notification still shows, with the generic text (review fix), and
    // without the actions, since the sync servers they may call are not known either
    const g = fakeSW(); W10I.swInstall(g.sw, () => Promise.reject(new Error("no idb")));
    await g.fire("push", { data: { json: () => payload } });
    assert.equal(g.shown[0].title, "Trellis"); assert.equal(g.shown[0].opts.body, "You have a reminder."); assert.equal(g.shown[0].opts.actions.length, 0);
    const h = fakeSW(); W10I.swInstall(h.sw);
    await h.fire("push", { data: { json: () => payload } });
    assert.equal(h.shown[0].title, "Trellis", "the real reader without IndexedDB in the worker fails closed too");
    assert.deepEqual(await W10I.lockFlag(undefined, {}), { locked: true }, "a read that fails → locked");
    assert.equal(await W10I.lockFlag({ locked: false }, {}), null, "a write that fails → null");
    // a blocked open (another connection holds an older version) reads as locked
    const blocked = { indexedDB: { open: () => { const q = {}; setTimeout(() => q.onblocked && q.onblocked(), 0); return q; } } };
    assert.deepEqual(await W10I.lockFlag(undefined, blocked), { locked: true });
  });
  await T("W10I-U02", "Complete and Snooze call the secret action URL (POST, no-cors, no credentials); a plain click focuses or opens Trellis", async () => {
    const f = fakeSW(); W10I.swInstall(f.sw, () => ({ locked: false, origins: SYNC }));
    const data = { taskId: "t1", actionUrl: "https://sync.example/push/action/abc.def", snoozeMin: 15 };
    let closed = 0; const note = () => ({ data, close: () => { closed++; } });
    await f.fire("notificationclick", { action: "complete", notification: note() });
    await f.fire("notificationclick", { action: "snooze", notification: note() });
    assert.deepEqual(f.fetched.map(x => x.u), ["https://sync.example/push/action/abc.def?a=complete", "https://sync.example/push/action/abc.def?a=snooze&m=15"]);
    assert.ok(f.fetched.every(x => x.o.method === "POST" && x.o.mode === "no-cors" && x.o.credentials === "omit"));
    assert.equal(closed, 2);
    await f.fire("notificationclick", { action: "", notification: note() });
    assert.deepEqual(f.opened, ["./#task/t1"]);
    const msgs = []; let focused = 0; f.setWindows([{ postMessage: m => msgs.push(m), focus: () => { focused++; return Promise.resolve(); } }]);
    await f.fire("notificationclick", { action: "", notification: note() });
    assert.deepEqual(msgs, [{ type: "trellis-open-task", id: "t1" }]); assert.equal(focused, 1);
    // a push without data or JSON still shows something (browsers require a visible notification)
    await f.fire("push", { data: { json: () => { throw new Error("x"); }, text: () => "plain text" } });
    assert.equal(f.shown.at(-1).title, "Trellis"); assert.equal(f.shown.at(-1).opts.body, "plain text"); assert.deepEqual(f.shown.at(-1).opts.actions, []);
  });
  await T("W10I-U02b", "push addresses (pentest 1209): openUrl, icon and badge stay on Trellis's origin, actionUrl only on a subscribed sync server", async () => {
    const f = fakeSW(); W10I.swInstall(f.sw, () => ({ locked: false, origins: SYNC }));
    const evil = { title: "T", taskId: "t7", openUrl: "https://phishing.evil.example/trellis-login", icon: "https://tracker.evil.example/i.png", badge: "//tracker.evil.example/b.png", actionUrl: "https://intranet.evil.example/admin/delete" };
    await f.fire("push", { data: { json: () => evil } });
    const o = f.shown[0].opts;
    assert.equal(o.icon, "assets/icons/icon-192.png", "a remote icon is not loaded"); assert.equal(o.badge, undefined, "nor a remote badge");
    assert.deepEqual(o.actions, [], "no Complete / Snooze for an action URL off the subscribed servers");
    assert.equal(o.data.openUrl, null); assert.equal(o.data.actionUrl, null);
    // a click on a notification whose data still carries the payload's addresses (shown by older code): neither is used
    await f.fire("notificationclick", { action: "", notification: { data: evil, close() {} } });
    assert.deepEqual(f.opened, ["./#task/t7"], "the task route, not the payload's address");
    await f.fire("notificationclick", { action: "complete", notification: { data: evil, close() {} } });
    assert.equal(f.fetched.length, 0, "nothing posted off the subscribed servers");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://app.example.evil.example/", "http://app.example/x", ""]) {
      f.opened.length = 0; await f.fire("notificationclick", { action: "", notification: { data: { taskId: "t7", openUrl: bad }, close() {} } });
      assert.deepEqual(f.opened, ["./#task/t7"], bad);
    }
    // same-origin addresses are kept (resolved against the worker), and a subscribed server's action URL works
    const g = fakeSW(); W10I.swInstall(g.sw, () => ({ locked: false, origins: SYNC }));
    await g.fire("push", { data: { json: () => ({ title: "T", taskId: "t8", openUrl: "./#today", icon: "/trellis/assets/x.png", badge: "https://app.example/b.png", actionUrl: "https://sync.example/push/action/k" }) } });
    const p = g.shown[0].opts;
    assert.equal(p.icon, "https://app.example/trellis/assets/x.png"); assert.equal(p.badge, "https://app.example/b.png"); assert.equal(p.actions.length, 2);
    await g.fire("notificationclick", { action: "", notification: { data: p.data, close() {} } });
    assert.deepEqual(g.opened, ["https://app.example/trellis/#today"]);
    await g.fire("notificationclick", { action: "snooze", notification: { data: Object.assign({}, p.data, { snoozeMin: "5&a=complete" }), close() {} } });
    assert.deepEqual(g.fetched.map(x => x.u), [], "the snooze minutes must be a number: other data is refused at the inbound boundary (lib/inbound.js), nothing is posted");
    await g.fire("notificationclick", { action: "snooze", notification: { data: Object.assign({}, p.data, { snoozeMin: 5 }), close() {} } });
    assert.deepEqual(g.fetched.map(x => x.u), ["https://sync.example/push/action/k?a=snooze&m=5"], "a numeric snooze is used");
    // Trellis's own origin is always allowed for actions (a sync server that serves the app); nothing else without the flag
    assert.equal(W10I.pushUrl("/push/action/k", g.sw, []), "https://app.example/push/action/k");
    assert.equal(W10I.pushUrl("https://sync.example/push/action/k", g.sw, undefined), null);
    assert.equal(W10I.pushUrl("https://sync.example/x", {}, SYNC), "https://sync.example/x", "no worker address: only the listed origins");
    assert.equal(W10I.pushUrl("./x", {}, SYNC), null);
  });
  await T("W10I-U03", "plug-in ZIP: manifest checked (id, name, version, main, minTrellis), code read, warnings for extra files", async () => {
    const manifest = { manifestVersion: 1, id: "com.example.counter", name: "Counter", version: "1.2.0", main: "src/main.js", description: "Counts", author: "Ana", homepage: "https://example.org", permissions: ["tasks.read", "teleport"] };
    const zip = Zip.write([{ name: "counter/manifest.json", data: JSON.stringify(manifest) }, { name: "counter/src/main.js", data: "trellis.toast('hi')" }, { name: "counter/src/extra.js", data: "x" }]);
    const pkg = await W10I.unzipPlugin(zip, Zip);
    assert.equal(pkg.manifest.id, "com.example.counter"); assert.equal(pkg.files["src/main.js"], "trellis.toast('hi')");
    const r = W10I.checkManifest(pkg.manifest, pkg.files, { appVersion: "2.0.0" });
    assert.equal(r.ok, true); assert.equal(r.plugin.code, "trellis.toast('hi')"); assert.deepEqual(r.plugin.permissions, ["tasks.read"]);
    assert.ok(r.warnings.some(w => /teleport/.test(w))); assert.ok(r.warnings.some(w => /extra\.js/.test(w)));
    const bad = W10I.checkManifest(Object.assign({}, manifest, { id: "../x", version: "1", minTrellis: "9.0.0", main: "../evil.js" }), pkg.files, { appVersion: "2.0.0" });
    assert.equal(bad.ok, false); assert.equal(bad.errors.length, 5, bad.errors.join(" | "));
    assert.equal(W10I.checkManifest(null, {}).ok, false);
    assert.equal(W10I.checkManifest({ id: "a.b", name: "X", version: "1.0.0" }, { "plugin.js": " " }).ok, false, "empty code");
    await assert.rejects(W10I.unzipPlugin(Zip.write([{ name: "readme.txt", data: "x" }]), Zip), /manifest\.json/);
    await assert.rejects(W10I.unzipPlugin(new TextEncoder().encode("not a zip"), Zip), /ZIP/);
  });
  await T("W10I-U04", "catalogue index: format checked, bad entries skipped with reasons; built-in catalogue is valid; SHA-256 helper", async () => {
    const r = W10I.parseIndex({ format: "trellis-plugin-index", name: "Community", plugins: [
      { id: "a.one", name: "One", version: "1.0.0", url: "https://example.org/one.zip", sha256: "a".repeat(64) },
      { id: "a.two", name: "Two", version: "x" },
      { id: "a.three", name: "Three", version: "1.0.0", url: "ftp://x" },
      { id: "a.four", name: "Four", version: "1.0.0", url: "https://example.org/4.zip", sha256: "nothex" },
    ] });
    assert.equal(r.name, "Community"); assert.deepEqual(r.plugins.map(p => p.id), ["a.one"]); assert.equal(r.errors.length, 3);
    assert.equal(W10I.parseIndex("{oops").errors.length, 1);
    assert.equal(W10I.parseIndex({ plugins: [] }).errors.length, 1);
    const d = W10I.parseIndex(W10I.DEFAULT_INDEX);
    assert.equal(d.errors.length, 0); assert.ok(d.plugins.length >= 2);
    for (const p of d.plugins) assert.equal(W10I.checkManifest(p.manifest, { [p.manifest.main]: p.code }, { appVersion: "2.0.0" }).ok, true, p.id);
    assert.equal(await W10I.sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(W10I.cmpVer("1.10.0", "1.9.9") > 0, true);
  });
  await T("W10I-U05", "provider normalizers: Jira ADF text and status categories, OpenProject closed statuses, Azure state categories, Linear state types", async () => {
    assert.equal(W10I.adfText({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] }, { type: "heading", content: [{ type: "text", text: "H" }] }] }), "a\nb\nH");
    const j = W10I.normalizeJira([{ key: "X-1", fields: { summary: "S", status: { statusCategory: { key: "done" } }, priority: { name: "Lowest" } } }], "https://t.atlassian.net");
    assert.deepEqual([j[0].state, j[0].url, j[0].priority], ["closed", "https://t.atlassian.net/browse/X-1", 1]);
    const o = W10I.normalizeOpenProject([{ id: 1, subject: "W", _links: { status: { href: "/api/v3/statuses/9", title: "Erledigt" } } }], "https://op", [{ id: 9, isClosed: true }]);
    assert.equal(o[0].state, "closed");
    const a = W10I.normalizeAzdo([{ id: 3, fields: { "System.Title": "T", "System.State": "Fertig", "System.WorkItemType": "Task", "System.TeamProject": "P" } }], "https://dev.azure.com/o", new Set(["P|Task|Fertig"]));
    assert.deepEqual([a[0].state, a[0].url], ["closed", "https://dev.azure.com/o/P/_workitems/edit/3"]);
    const l = W10I.normalizeLinear([{ id: "i", identifier: "E-1", title: "T", state: { type: "canceled" }, priority: 1 }]);
    assert.deepEqual([l[0].state, l[0].priority, l[0].title], ["closed", 4, "T (E-1)"]);
  });
  console.log(fails.length ? `\n${fails.length} failed` : `\n${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
