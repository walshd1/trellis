/* Folder sync in the web page and the installed web app (prefix fsx, strings fsx.*; gap G8, FULL-MINDWTR 222): the "folder"
 * sync provider of js/sync/sync.js in Chrome and Edge, through the File System Access API. Firefox and Safari have no
 * showDirectoryPicker, so the provider stays as it was there (apps only, not selectable).
 * Loaded by js/sync/sync.js (lzSrc) when the provider is chosen: its Settings part or its first sync. On load it fills in the
 * provider's settingsHTML and paused.
 * - The transport: the bridge {list, read, write, remove} the apps' folder provider has, over the "Trellis Sync" subfolder of
 *   the folder the person picked (for example inside Dropbox, OneDrive or Syncthing), one file per device. It goes through
 *   TrellisSync.FolderTransport and TrellisSync.runFileSync unchanged, so the end-to-end codec and the merge are the usual
 *   ones. The folder leaves the device, so SyncE2E counts it as remote: end-to-end encryption is on by default for it.
 * - The folder handle is kept in IndexedDB "trellis-fsa" (store "h", key "dir") on this device only: never synced, never in
 *   a backup. The folder's name is shown in Settings.
 * - Permission: the browser forgets it on reload. The first sync after that asks again when it runs from a click (Sync now);
 *   otherwise it stops with a message, Settings → Sync shows "Allow access", and automatic syncs pause (provider.paused(),
 *   read by js/sync/auto-sync.js and js/platform/platform.js) until access is given. Losing access in the middle of a sync
 *   (NotAllowedError) gives the same message; a folder that was moved or deleted asks to be chosen again.
 * Globals: FolderFSA {bridge, handle, permission, sync, settingsHTML, paused, state, test}. ACT: fsx-pick, fsx-grant, fsx-forget.
 * Stored: IndexedDB trellis-fsa. Strings: fsx.*. Tests: test/folder-fsa.test.js (FSX-0x), test/folder-fsa.smoke.js (FSX-1x). */
"use strict";
const FolderFSA = (() => {
  const W = typeof window === "object" ? window : globalThis;
  const T = (k, v) => { try { return LX("fsx." + k, k, v); } catch (e) { return k; } }; // plain keys where the strings are not loaded (Node tests)
  const SUB = "Trellis Sync"; // the folder inside the chosen one (js/sync/sync.js FOLDER)
  /* test: pick() in place of showDirectoryPicker (a stand-in handle); noIdb: keep the handle in memory only; gesture() in
     place of navigator.userActivation (a test driver's evaluate counts as a gesture) */
  const test = { pick: null, noIdb: false, gesture: null };
  /* h: the chosen folder (null: none), loaded: IndexedDB read, perm: the last permission state seen ("" before the first look) */
  const st = { h: null, loaded: false, perm: "" };

  /* ---------- the handle in IndexedDB ---------- */
  function idb() {
    return new Promise((res, rej) => {
      if (!W.indexedDB) return rej(new Error("no idb"));
      const r = W.indexedDB.open("trellis-fsa", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("h");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  /** Run fn(store) in one transaction of the handle store. → Promise of the request's result */
  async function idbDo(mode, fn) {
    const db = await idb();
    try { return await new Promise((res, rej) => { const tx = db.transaction("h", mode); const q = fn(tx.objectStore("h")); tx.oncomplete = () => res(q.result); tx.onerror = tx.onabort = () => rej(tx.error); }); }
    finally { db.close(); }
  }
  /** The chosen folder's handle (read from IndexedDB once), or null. */
  async function handle() {
    if (!st.loaded) { try { st.h = test.noIdb ? st.h : (await idbDo("readonly", s => s.get("dir"))) || null; } catch (e) { st.h = null; } st.loaded = true; }
    return st.h;
  }
  /** Keep h as the chosen folder (null: forget it), in memory and in IndexedDB. */
  async function keep(h) {
    st.h = h; st.loaded = true; st.perm = h ? "granted" : "";
    if (test.noIdb) return;
    try { await idbDo("readwrite", s => (h ? s.put(h, "dir") : s.delete("dir"))); } catch (e) { /* a handle the browser can't store (a stand-in) stays for this session */ }
  }

  /* ---------- permission ---------- */
  /** Whether this call runs inside a click or key press (the browser asks only then). */
  const gesture = () => (test.gesture ? test.gesture() : !!(W.navigator && W.navigator.userActivation && W.navigator.userActivation.isActive));
  /** The read-write permission for h: asked for when ask (inside a gesture), else only looked up. → "granted" | "prompt" | "denied" */
  async function permission(h, ask) {
    const o = { mode: "readwrite" };
    let p = "granted";
    try {
      p = h.queryPermission ? await h.queryPermission(o) : "granted";
      if (p !== "granted" && ask && h.requestPermission) p = await h.requestPermission(o);
    } catch (e) { p = "prompt"; } // asked outside a gesture (SecurityError): wait for the button
    st.perm = p; return p;
  }
  const permErr = () => ({ code: "selection_required", message: T("permLost"), fsx: "permission" });

  /* ---------- the bridge (list, read, write, remove), the shape of js/sync/sync.js FolderTransport ---------- */
  /** A browser error as a sync error: lost permission, a folder that is gone, or the browser's own message. */
  function syncErr(e) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError") { st.perm = "prompt"; return permErr(); }
    if (n === "NotFoundError") return { code: "selection_required", message: T("gone") };
    return e && e.code ? e : { code: "tool_error", message: String((e && e.message) || e) };
  }
  /** The bridge over root's "Trellis Sync" subfolder (made on first use). File ids are the file names. */
  function bridge(root) {
    let sub = null;
    const dir = async () => sub || (sub = await root.getDirectoryHandle(SUB, { create: true }));
    const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { throw syncErr(e); } };
    return {
      list: guard(async () => {
        const out = [];
        for await (const [name, fh] of (await dir()).entries()) {
          if (!fh || fh.kind !== "file") continue;
          let modifiedTime = ""; try { const f = await fh.getFile(); modifiedTime = f.lastModified ? new Date(f.lastModified).toISOString() : ""; } catch (e) { /* listed anyway */ }
          out.push({ id: name, name, modifiedTime });
        }
        return out;
      }),
      read: guard(async id => (await (await (await dir()).getFileHandle(id)).getFile()).text()),
      // createWritable writes to a swap file the browser moves into place on close: another device never sees half a file
      write: guard(async (name, text) => { const w = await (await (await dir()).getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); return name; }),
      remove: guard(async id => { try { await (await dir()).removeEntry(id); } catch (e) { if (!e || e.name !== "NotFoundError") throw e; } }),
    };
  }

  /* ---------- the provider ---------- */
  /** One sync with the chosen folder (js/sync/sync.js provider "folder"): the permission (asked for inside a click), then
   * runFileSync over the bridge. */
  async function sync(local, ctx) {
    const h = await handle();
    if (!h) throw { code: "selection_required", message: T("noFolder") };
    if ((await permission(h, gesture())) !== "granted") { refresh(); throw permErr(); }
    return TrellisSync.runFileSync({ transport: TrellisSync.FolderTransport(bridge(h)), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now });
  }
  /** Automatic syncs wait while the permission is known to be missing (until "Allow access" or Sync now). */
  const paused = () => !!st.h && !!st.perm && st.perm !== "granted";
  const refresh = () => { try { refreshSettingsPage(); } catch (e) { /* no Settings page */ } };
  /** Settings → Sync for this provider: what it does, the chosen folder with Choose / Forget, and "Allow access" while the
   * permission is missing. */
  function settingsHTML() {
    if (!st.loaded) { handle().then(refresh); return `<p class="muted px-note" data-fsx="loading">${esc(T("intro"))}</p>`; }
    const h = st.h; const lost = paused();
    return `<p class="muted px-note">${esc(T("intro"))}</p><div class="fl-inline" data-fsx="${h ? (lost ? "perm" : "on") : "none"}"><span class="mono">${esc(h ? h.name || SUB : T("none"))}</span><button type="button" class="btn sm" data-act="fsx-pick">${esc(T(h ? "change" : "pick"))}</button>${h ? `<button type="button" class="btn sm" data-act="fsx-forget">${esc(T("forget"))}</button>` : ""}</div>`
      + (lost ? `<p class="px-msg err" role="status" data-fsx-perm>${esc(T("permLost"))}</p><div class="fl-inline"><button type="button" class="btn primary sm" data-act="fsx-grant">${esc(T("grant"))}</button></div>` : "");
  }
  if (typeof ACT === "object") { // the page (Node loads the bridge only)
    ACT["fsx-pick"] = async () => {
      let h;
      try { h = test.pick ? await test.pick() : await W.showDirectoryPicker({ id: "trellis-sync", mode: "readwrite" }); }
      catch (e) { if (!e || e.name !== "AbortError") toast(String((e && e.message) || e)); return; }
      if (!h) return;
      await keep(h); refresh();
    };
    ACT["fsx-grant"] = async () => {
      const h = await handle(); if (!h) return;
      const p = await permission(h, true); refresh();
      if (p === "granted") try { pxRunSync(true); } catch (e) { /* sync settings not loaded */ } // the paused sync runs now
    };
    ACT["fsx-forget"] = async () => { await keep(null); refresh(); };
  }

  // fill in the provider entry of js/sync/sync.js (its label, webOk, available and sync stay)
  const entry = (() => { try { return SYNC_PROVIDERS.find(p => p.id === "folder" && p.webOk); } catch (e) { return null; } })(); // none in Node tests
  if (entry) Object.assign(entry, { settingsHTML, paused });
  return { bridge, handle, permission, sync, settingsHTML, paused, state: st, test };
})();
if (typeof module === "object" && module) module.exports = FolderFSA;
