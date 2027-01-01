/* Large attachments kept in this device's file store (an ATTACHMENT_STORES entry; W7D.files; prefix w7d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7d-att-cap. Registers: DRAWER_SECTIONS, SETTINGS_SECTIONS, SWEEP_HOOKS, ATTACHMENT_STORES. Strings:
 *   w13c.*.
 * Tests: csl-citations.smoke.js, wave7-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W7D) return;
  const W = W7D;
  const IT = LXP("w7d.");
  const { META, refresh, cat, deviceId, deviceName } = W._h;

  /* ======================================================================
     LARGE LOCAL ATTACHMENTS (TickTick 37): files over 5 MB (up to a per-device cap, default 50 MB) are kept in
        IndexedDB in 4 MB chunks instead of inside the task. The task keeps only {id, name, size, type, local: "idb",
        device, deviceName}; that record syncs, the file itself stays on this device (the sync providers carry task
        data, not files). Other devices say where the file is.
     ====================================================================== */
  const SMALL = 5 * 1024 * 1024, CHUNK = 4 * 1024 * 1024;
  const capMB = () => { const v = +(META().get("w7dAttCap", 50)); return Number.isFinite(v) && v >= 5 ? Math.min(2048, v) : 50; };
  const FDB = "trellis-w7d-files";
  /** Open this device's file store (IndexedDB FDB: "chunks" and "files" stores, made on first open). → Promise of the database */
  const fdb = () => new Promise((res, rej) => { try { const rq = indexedDB.open(FDB, 1); rq.onupgradeneeded = () => { const db = rq.result; db.createObjectStore("chunks"); db.createObjectStore("files", { keyPath: "id" }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  /** Run fn(tx, out) in one transaction over stores; resolves with the value given to out once it completes (the database closed either way). */
  const fdo = (stores, mode, fn) => fdb().then(db => new Promise((res, rej) => { const tx = db.transaction(stores, mode); let out; Promise.resolve(fn(tx, v => { out = v; })).catch(rej); tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = () => { db.close(); rej(tx.error); }; tx.onabort = () => { db.close(); rej(tx.error || new Error("aborted")); }; }));
  const urls = new Map(); // attachment id → blob: URL
  /* Encryption at rest (js/security/atrest.js): while it is on, each chunk is sealed under the data key ("file|<id>|<n>")
     and the file record says enc: 1; js/security/atrest.js seals or opens the files already stored when it is turned on or off. */
  const atRest = TrellisStorage.atRest; // the open encryption at rest, or null (js/core/storage.js)
  /** A stored chunk's bytes: chunks are kept as bytes (WebKit can't store a Blob in IndexedDB in a private window); older
   * ones may be Blobs. */
  const bytesOf = async b => new Uint8Array(b instanceof Blob ? await b.arrayBuffer() : b);
  /** Store a file in chunks of CHUNK bytes under id, as bytes, with its name, type, size and chunk count (each chunk
   * sealed while encryption at rest is on). */
  async function putFile(id, file) {
    const n = Math.max(1, Math.ceil(file.size / CHUNK)); const A = atRest(); const parts = [];
    for (let i = 0; i < n; i++) { const u = new Uint8Array(await file.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer()); parts.push(A ? await A.sealBytes("file|" + id + "|" + i, u) : u); }
    await fdo(["chunks", "files"], "readwrite", tx => { const ch = tx.objectStore("chunks"); parts.forEach((b, i) => ch.put(b, id + ":" + i)); tx.objectStore("files").put(Object.assign({ id, n, size: file.size, type: attMime(file.type), addedAt: Date.now() }, A ? { enc: 1 } : {})); });
  }
  /** A stored file back as a Blob of its type (chunks joined in order); null when id isn't stored. */
  async function getFile(id) {
    const meta = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").get(id); rq.onsuccess = () => out(rq.result); });
    if (!meta) return null;
    const parts = await fdo(["chunks"], "readonly", (tx, out) => { const st = tx.objectStore("chunks"); const arr = new Array(meta.n); let left = meta.n; for (let i = 0; i < meta.n; i++) { const rq = st.get(id + ":" + i); rq.onsuccess = () => { arr[i] = rq.result; if (--left === 0) out(arr); }; } });
    if (!parts || parts.some(p => !p)) return null;
    if (meta.enc) { const A = atRest(); if (!A) return null; for (let i = 0; i < parts.length; i++) parts[i] = await A.openBytes("file|" + id + "|" + i, await bytesOf(parts[i])); } // sealed (encryption at rest)
    return new Blob(parts, { type: attMime(meta.type) }); // R19-05
  }
  /** Delete a stored file and its chunks (a missing one is fine). */
  async function delFile(id) { const meta = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").get(id); rq.onsuccess = () => out(rq.result); }).catch(() => null); await fdo(["chunks", "files"], "readwrite", tx => { for (let i = 0; i < ((meta && meta.n) || 0); i++) tx.objectStore("chunks").delete(id + ":" + i); tx.objectStore("files").delete(id); }).catch(() => {}); const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }
  W.files = { putFile, getFile, delFile, urls, capMB };
  const isBig = a => a && a.local === "idb";
  const allAtts = () => { const out = []; Object.values(S.tasks).forEach(t => (t.attachments || []).forEach(a => out.push([t, a]))); Object.values(S.projects).forEach(p => (p.attachments || []).forEach(a => out.push([p, a]))); Object.values(S.pages || {}).forEach(p => (p && p.attachments || []).forEach(a => out.push([p, a]))); return out; }; // pages: large files of an imported vault (w12n)
  /** Make object URLs for this device's large attachments still in the store (after a reload), and redraw the open drawer if any came back. */
  async function loadUrls() {
    const me = deviceId(); let n = 0;
    for (const [, a] of allAtts()) { if (!isBig(a) || a.device !== me || urls.has(a.id)) continue; try { const b = await getFile(a.id); if (b) { urls.set(a.id, URL.createObjectURL(b)); n++; } } catch (e) { /* the file says that it is still loading */ } }
    if (n && S.openId) renderDrawer();
    return n;
  }
  W.loadUrls = loadUrls;
  /** Why a large file can't be opened here: it is in Dropbox (downloads on the next Dropbox sync) or on another device only. */
  const awayNote = a => a.dbx ? LX("w13c.dbxAway", "{name} is in Dropbox; it downloads here when this device syncs with Dropbox.", { name: a.name }) : IT("attAway", "{name} is stored on {device} only (over 5 MB, files that size don't sync). Open it on that device.", { name: a.name, device: a.deviceName || IT("otherDevice", "another device") });
  ATTACHMENT_STORES.push({ id: "device", src: a => { if (!isBig(a)) return; const u = a.device === deviceId() && urls.get(a.id); if (u) return u; return "data:text/plain;charset=utf-8," + encodeURIComponent(a.device === deviceId() ? IT("attLoading", "{name} is still loading from this device's storage. Try again in a moment.", { name: a.name }) : awayNote(a)); },
    attach: async (owner, files, kind = "task", inner) => {
      if (!owner || !files || !files.length) return;
      const list = [...files]; const small = list.filter(f => f.size <= SMALL); const big = list.filter(f => f.size > SMALL);
      if (small.length) await inner(owner, small, kind);
      const cap = capMB() * 1024 * 1024;
      for (const file of big) {
        if (file.size > cap) { toast(IT("attCap", "{name} is {size}: over this device's limit of {cap} for large files. Raise it in Settings → Data → Large attachments, or attach a link instead.", { name: file.name, size: fmtSize(file.size), cap: capMB() + " MB" })); W.lastAttMsg = "cap"; continue; }
        const id = newId();
        try { await putFile(id, file); }
        catch (e) { toast(IT("attStoreFail", "Couldn't store {name} on this device (storage full or blocked).", { name: file.name })); W.lastAttMsg = "fail"; continue; }
        const coll = kind === "project" ? S.projects : S.tasks; const c = coll[owner.id]; if (!c) { delFile(id); return; }
        c.attachments = (c.attachments || []).concat([{ id, name: String(file.name || "file").slice(0, 200), size: file.size, type: file.type || "application/octet-stream", local: "idb", device: deviceId(), deviceName: deviceName(), addedAt: Date.now() }]);
        if (kind === "project") saveProject(c); else saveTask(c);
        try { const b = await getFile(id); if (b) urls.set(id, URL.createObjectURL(b)); } catch (e) { /* the file says that it is still loading */ }
        toast(IT("attLocal", "{name} ({size}) is kept on this device only: files over 5 MB don't sync.", { name: file.name, size: fmtSize(file.size) })); W.lastAttMsg = "local";
      }
      if (kind === "task" && S.openId === owner.id) renderDrawer();
    } });
  DRAWER_SECTIONS.push(t => {
    const big = ((t && t.attachments) || []).filter(a => isBig(a) && !a.dbx && !(window.ServerFeatures && ServerFeatures.blobHandles && ServerFeatures.blobHandles(a))); // Dropbox: js/sync/dropbox-files.js dbxDrawer if (!big.length) return ""; // files on the sync server: js/tasks/attachments-server.js
    const me = deviceId();
    return `<div class="w7d-bigatt"><div class="section-t">${esc(IT("attSection", "Large files"))}</div>${big.map(a => `<p class="muted w7d-small" data-w7d-att="${esc(a.id)}">${esc(a.device === me ? IT("attHere", "{name} ({size}) is on this device only; it doesn't sync.", { name: a.name, size: fmtSize(a.size) }) : awayNote(a))}</p>`).join("")}</div>`;
  });
  SETTINGS_SECTIONS.push({ id: "w7d-att", title: () => IT("attTitle", "Large attachments"), html: () => `<p class="muted w7d-small">${esc(IT("attHelp", "Files up to 5 MB are kept inside the task and sync with it. Bigger files are kept on this device only (in the browser's storage) up to the limit below; other devices show where they are."))}</p>
    <label class="lbl">${esc(IT("attCapL", "Largest file kept on this device (MB)"))}<input type="number" class="ctl sm" min="5" max="2048" step="5" value="${capMB()}" data-act-change="w7d-att-cap"></label>` });
  cat("w7d-att", "data");
  ACT["w7d-att-cap"] = el => { const v = Math.round(+el.value); META().set("w7dAttCap", Number.isFinite(v) ? Math.max(5, Math.min(2048, v)) : 50); refresh(); };
  // Files whose attachment is gone (task purged or file removed) are cleaned up with the hourly sweep.
  async function sweepFiles() {
    const keep = new Set(allAtts().filter(([, a]) => isBig(a)).map(([, a]) => a.id));
    const ids = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").getAllKeys(); rq.onsuccess = () => out(rq.result || []); }).catch(() => []);
    for (const id of ids) if (!keep.has(id)) await delFile(id);
  }
  W.sweepFiles = sweepFiles;
  SWEEP_HOOKS.push(() => { sweepFiles().catch(() => {}); });
  const bootFiles = () => { if (S.ready) loadUrls().catch(() => {}); else setTimeout(bootFiles, 300); };
  bootFiles();
})();
