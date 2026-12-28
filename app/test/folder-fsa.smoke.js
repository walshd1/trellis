/* Folder sync in the web page (gap G8, FULL-MINDWTR 222; js/sync/folder-fsa.js and the "folder" provider of js/sync/sync.js),
 * with a stand-in directory handle (as ZK's live-folder test, test/slip-box-extras.smoke.js ZKX-10) whose "Trellis Sync" folder lives
 * in this test process, so two devices (two browser contexts: own storage and device id) share one folder. The stand-in
 * behaves like the browser's: queryPermission answers the current state, requestPermission grants only inside a click or
 * key press (navigator.userActivation) and throws SecurityError outside one.
 *   FSX-10 Settings → Sync offers "Folder on this computer (Chrome / Edge)"; choosing it loads folder-fsa.js, which shows
 *          "Choose folder…"; the chosen folder's name is shown; end-to-end encryption is on by default for it (the setup gate)
 *   FSX-11 round trip, end-to-end encrypted: A turns encryption on and syncs (Sync now), B joins with the passphrase; each
 *          device writes its own file, the folder holds only ciphertext, and each sees the other's tasks
 *   FSX-12 permission lost (after a reload the browser forgets it): an automatic sync asks nothing and stops with the
 *          message, automatic sync pauses (GXUI.autoRun does not run), Settings shows "Allow access"; clicking it grants
 *          access and the sync runs, bringing B's newer task
 *   FSX-13 a real handle (the origin's private file system; http only) is chosen, synced into, and kept in IndexedDB
 *          (trellis-fsa / h / "dir"). Reading a stored handle back closes headless Chromium in this test container, so
 *          the reload itself is not driven here: the check stops at the stored key (read without deserialising it)
 * Run: NODE_PATH=$(npm root -g) node app/test/folder-fsa.smoke.js   (TRELLIS_APP_DIR=dist/web runs it on a build) */
"use strict";
const { browserType: chromium, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const PASS = "folder sync smoke passphrase 7";
let n = 0; const fails = []; let browser; let id = "";
const SC = require("./smoke-lib.js").serialChecks(); const ok = (c, m) => { n++; SC.check(c, id + ": " + m); };

/* The stand-in folder, built in the page: the root "Shared" holds "Trellis Sync", whose files are in this process (fsxOp). */
const STAND_IN = () => {
  window.__fsxPerm = "granted";
  const op = (...a) => window.fsxOp(...a);
  const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });
  const fileH = name => ({ kind: "file", name,
    getFile: async () => { const f = await op("read", name); if (!f) throw notFound(); return { lastModified: f.mod, text: async () => f.text }; },
    createWritable: async () => { let buf = ""; return { write: async t => { buf += t; }, close: async () => { await op("write", name, buf); } }; } });
  const sub = { kind: "directory", name: "Trellis Sync",
    entries: async function* () { for (const k of await op("list")) yield [k, fileH(k)]; },
    getFileHandle: async (name, o) => { if (!(await op("read", name))) { if (!o || !o.create) throw notFound(); } return fileH(name); },
    removeEntry: async name => { await op("remove", name); } };
  const perm = async () => window.__fsxPerm;
  window.__fsxRoot = () => ({ kind: "directory", name: "Shared", queryPermission: perm,
    requestPermission: async () => { if (!navigator.userActivation.isActive) throw Object.assign(new Error("needs a user gesture"), { name: "SecurityError" }); window.__fsxAsked = (window.__fsxAsked || 0) + 1; window.__fsxPerm = "granted"; return "granted"; },
    getDirectoryHandle: async () => sub });
  if (!window.showDirectoryPicker) window.showDirectoryPicker = async () => { throw Object.assign(new Error("stand-in"), { name: "AbortError" }); }; // other engines: the provider's condition
};

/** A device: its own context; the shared folder's files are `files` (name → {text, mod}). */
async function device(name, files, devs) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); const d = { name, ctx, p, errs: [], ev: (f, a) => p.evaluate(f, a) }; devs.push(d);
  p.on("pageerror", e => d.errs.push(e.message));
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  let clock = 1000;
  await p.exposeFunction("fsxOp", (o, k, v) => { if (o === "list") return [...files.keys()]; if (o === "read") return files.get(k) || null; if (o === "write") { files.set(k, { text: v, mod: ++clock }); return k; } files.delete(k); return k; });
  await p.addInitScript(STAND_IN);
  await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  await d.ev(nm => { TrellisStorage.meta.set("deviceName", nm); window.TRELLIS_PLATFORM_AUTOSYNC = false; }, name);
  return d;
}
/** Settings → Sync with the folder provider chosen through the select, and the stand-in folder picked with the button. */
async function chooseFolder(d) {
  await d.ev(() => go("settings/sync"));
  await d.p.waitForSelector('select[data-act-change="px-sync-provider"] option[value="folder"]', { state: "attached" });
  await d.ev(() => { const s = document.querySelector('select[data-act-change="px-sync-provider"]'); s.value = "folder"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  ok(await until(d.p, () => !!document.querySelector('[data-act="fsx-pick"]')), d.name + ": choosing the provider loads folder-fsa.js: “Choose folder…”");
  await d.ev(() => { FolderFSA.test.pick = async () => window.__fsxRoot(); });
  await d.p.click('[data-act="fsx-pick"]');
  ok(await until(d.p, () => { const r = document.querySelector('[data-fsx="on"]'); return r && /Shared/.test(r.textContent); }), d.name + ": the chosen folder's name is shown");
}
/** Turn encryption on (first) or open the library with the passphrase, and sync once. → "ok" | "err:<code>" */
const join = (d, first) => d.ev(async o => {
  await SyncEnc.enable(o.pass, { remember: true, derive: o.first });
  const run = () => syncNow("folder");
  return (o.first ? run() : SyncEnc.withPassphrase(o.pass, run)).then(() => "ok", e => "err:" + (e && (e.code || e.message)));
}, { pass: PASS, first });
const sync = d => d.ev(() => syncNow("folder").then(() => "ok", e => "err:" + (e && (e.code || e.message))));
const titles = d => d.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt && /^FS /.test(t.title)).map(t => t.title).sort());

(async () => {
  browser = await chromium.launch();
  const files = new Map(); const devs = [];
  try {
    id = "FSX-10";
    const A = await device("Laptop A", files, devs);
    const opt = await A.ev(() => { const p = SYNC_PROVIDERS.find(x => x.id === "folder"); return { label: p.label, avail: p.available(), web: p.webOk() }; });
    ok(opt.label === "Folder on this computer (Chrome / Edge)" && opt.avail && opt.web, "the provider is offered where showDirectoryPicker exists: " + JSON.stringify(opt));
    await chooseFolder(A);
    const e2 = await A.ev(() => SyncE2E.status("folder"));
    ok(e2.remote && e2.gate === "setup" && e2.marker === "plain", "end-to-end encryption by default: a first sync waits for it (" + JSON.stringify([e2.gate, e2.marker]) + ")");
    ok(/e2e_choice/.test(await sync(A)) && files.size === 0, "a plain first sync is held by the setup gate; nothing written");

    id = "FSX-11";
    await A.ev(() => { createTask({ title: "FS from A", status: "next" }); });
    ok((await join(A, true)) === "ok", "A turns encryption on and syncs into the folder");
    ok(files.size === 1 && [...files.keys()][0].startsWith("trellis-sync-"), "A wrote its own file: " + [...files.keys()]);
    const B = await device("Laptop B", files, devs);
    await chooseFolder(B);
    await B.ev(() => { createTask({ title: "FS from B", status: "next" }); });
    ok((await join(B, false)) === "ok", "B opens the folder with the passphrase and syncs");
    ok(JSON.stringify(await titles(B)) === JSON.stringify(["FS from A", "FS from B"]), "B has A's task");
    ok(files.size === 2, "one file per device: " + [...files.keys()]);
    ok([...files.values()].every(f => JSON.parse(f.text).format === "trellis-sync-enc" && !/FS from/.test(f.text)), "the folder holds only ciphertext");
    // the setup dialog an earlier held automatic sync opened (it can show late in the bundled build) is closed first
    await A.ev(() => { if (document.querySelector("#modalWrap .modal")) closeModal(); go("settings/sync"); }); await A.p.click('[data-act="px-sync-now"]');
    ok(await until(A.p, () => Object.values(S.tasks).some(t => t.title === "FS from B")), "Sync now on A brings B's task");

    id = "FSX-12";
    // a reload forgets the permission: the stand-in now answers "prompt" until asked inside a click
    await A.ev(() => { window.__fsxPerm = "prompt"; FolderFSA.state.perm = ""; window.__fsxAsked = 0; });
    await B.ev(() => { createTask({ title: "FS later on B", status: "next" }); }); ok((await sync(B)) === "ok", "B syncs a newer task");
    // an automatic sync runs outside any click; Playwright's evaluate counts as a user gesture, so here the provider is told
    // there is none (FolderFSA.test.gesture); the click on "Allow access" below uses the real check again
    await A.ev(() => { FolderFSA.test.gesture = () => false; });
    const r1 = await A.ev(async () => { const before = TrellisStorage.meta.get("sync", {}).lastSyncAt; await pxRunSync(false); return { msg: PX.syncMsg, kind: PX.syncKind, moved: TrellisStorage.meta.get("sync", {}).lastSyncAt !== before, asked: window.__fsxAsked, paused: SYNC_PROVIDERS.find(p => p.id === "folder").paused() }; });
    ok(r1.kind === "err" && /permission to use the sync folder again/.test(r1.msg) && !r1.moved && !r1.asked, "an automatic sync asks nothing and stops with the message: " + r1.msg);
    ok(r1.paused, "the provider reports itself paused");
    const auto = await A.ev(async () => { TrellisStorage.meta.patch("sync", { auto: true }); const n0 = GXUI.autoRuns.length; const r = await GXUI.autoRun("heartbeat"); return { r, ran: GXUI.autoRuns.length - n0 }; });
    ok(auto.r === false && auto.ran === 0, "automatic sync pauses while the permission is missing: " + JSON.stringify(auto));
    await A.ev(() => refreshSettingsPage());
    ok(await until(A.p, () => !!document.querySelector('[data-act="fsx-grant"]') && !!document.querySelector("[data-fsx-perm]")), "Settings → Sync shows “Allow access”");
    await A.ev(() => { FolderFSA.test.gesture = null; });
    await A.p.click('[data-act="fsx-grant"]');
    ok(await until(A.p, () => window.__fsxAsked === 1 && Object.values(S.tasks).some(t => t.title === "FS later on B") && !PX.syncBusy, { timeout: 30000 }), "Allow access asks inside the click, then the sync runs and brings B's newer task");
    ok(await A.ev(() => !SYNC_PROVIDERS.find(p => p.id === "folder").paused() && !document.querySelector('[data-act="fsx-grant"]')), "no longer paused; the button is gone");

    id = "FSX-13";
    const C = await device("Laptop C", new Map(), devs);
    const opfs = await C.ev(async () => { try { return !!(await navigator.storage.getDirectory()); } catch (e) { return false; } });
    if (!opfs) console.log("  skip - FSX-13: no origin private file system for this page (" + (await C.ev(() => location.protocol)) + ")");
    else {
      await C.ev(() => go("settings/sync"));
      await C.p.waitForSelector('select[data-act-change="px-sync-provider"] option[value="folder"]', { state: "attached" });
      await C.ev(() => { const s = document.querySelector('select[data-act-change="px-sync-provider"]'); s.value = "folder"; s.dispatchEvent(new Event("change", { bubbles: true })); });
      await until(C.p, () => !!document.querySelector('[data-act="fsx-pick"]'));
      await C.ev(() => { FolderFSA.test.pick = () => navigator.storage.getDirectory(); });
      await C.p.click('[data-act="fsx-pick"]'); await until(C.p, () => !!document.querySelector('[data-fsx="on"]'));
      await C.ev(async () => { createTask({ title: "FS on C", status: "next" }); TrellisStorage.meta.set("e2eChoice", { folder: { skip: Date.now() } }); });
      ok((await sync(C)) === "ok", "C syncs into a real folder handle");
      const kept = await C.ev(async () => { const db = await new Promise((res, rej) => { const o = indexedDB.open("trellis-fsa", 1); o.onsuccess = () => res(o.result); o.onerror = () => rej(o.error); }); const keys = await new Promise(res => { const g = db.transaction("h").objectStore("h").getAllKeys(); g.onsuccess = () => res(g.result); }); db.close(); const sub = await (await navigator.storage.getDirectory()).getDirectoryHandle("Trellis Sync"); const names = []; for await (const [k] of sub.entries()) names.push(k); return { keys, names }; });
      ok(JSON.stringify(kept.keys) === '["dir"]' && kept.names.length === 1 && /^trellis-sync-/.test(kept.names[0]), "the handle is kept in IndexedDB for the next visit, and the folder holds C's file: " + JSON.stringify(kept));
    }
    const errs = [].concat(...devs.map(d => d.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (process.env.DEBUG ? e.stack : e.message)); }
  finally { for (const d of devs) await d.ctx.close().catch(() => {}); await browser.close(); }
  console.log(`\nfolder-fsa smoke: ${n} checks passed, ${fails.length} failed`);
  if (fails.length) process.exit(1);
})();
