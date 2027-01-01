/* Large attachments through the sync server's blob store (ServerFeatures.blob*; prefix w10d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w10d-blob-get. Registers: DRAWER_SECTIONS, ATTACHMENT_STORES.
 * Tests: redteam-crypto2.test.js, wave10-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.ServerFeatures) return;
  const W = ServerFeatures;
  const IT = LXP("w10d.");
  const { META, deviceId } = W._h;

  /* ======================================================================
     LARGE ATTACHMENTS THROUGH THE SYNC SERVER (TickTick 37, OmniFocus 36). Files over 5 MB live in IndexedDB on the
        device that added them (js/tasks/attachments-large.js). With a Trellis Sync server set up, that device also uploads them to
        the server's blob store (PUT /v1/attachments/blobs/<sha256>: the server checks the hash, stores each content once
        and enforces its size limits) and records the hash on the attachment (a.blob), which syncs with the task. Other
        devices download the file the first time it is opened or shown (up to their own large-file limit) and keep it in
        IndexedDB. Without a server, or where the server can't be reached (the claude.ai artifact can't), files stay on
        their device as before and the drawer says so.
        With sync encryption on (red team CRY-R2-04) the file is sealed before upload with a key derived from the sync key
        (TrellisSync.sealBlob, js/sync/sync.js): the server stores and names the ciphertext (SHA-256 of the sealed body) and
        never sees the file or a hash of it. The record carries a.blobEnc = {v: 1, salt} so other devices know to open it
        with the sync key of that salt. While encryption is on but locked nothing is uploaded. Files uploaded before
        encryption was turned on (no blobEnc) still download as before, checked against their plain SHA-256.
     ====================================================================== */
  const isBig = a => !!(a && a.local === "idb");
  const F = () => (window.W7D && W7D.files) || null;
  let srvCache = null, srvAt = 0;
  /** The sync server for blobs ({base, token}): W6D.syncServer, else the w5dServer config; null in the sandbox. Cached for 5 s. */
  async function server() {
    if (Sandbox.active) return null;
    if (Date.now() - srvAt < 5000) return srvCache;
    srvAt = Date.now();
    try { srvCache = window.W6D && W6D.syncServer ? await W6D.syncServer() : null; } catch (e) { srvCache = null; }
    if (!srvCache) { try { const c = META().get("w5dServer", {}) || {}; const base = String(c.url || "").trim().replace(/(?<!\/)\/+$/, ""); if (base && c.token) srvCache = { base: window.W5D && W5D.activeBase ? W5D.activeBase(base) : base, token: c.token }; /* the backup address while syncs fail over to it (package n-ha) */ } catch (e) { /* none */ } }
    return srvCache;
  }
  W.server = server;
  /** Whether this device has a sync server set up (a w5dServer url and token, or a self-hosted sync provider). */
  const hasServerCfg = () => { try { const c = META().get("w5dServer", {}) || {}; if (c.url && c.token) return true; const p = (META().get("sync", {}) || {}).provider || ""; return /selfhosted/.test(p); } catch (e) { return false; } };
  const blobHandles = a => isBig(a) && !!a.blob && !a.dbx && !!srvCache; // dbx: in Dropbox (js/sync/dropbox-files.js)
  W.blobHandles = blobHandles;
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  /** SHA-256 of a blob as hex (WebCrypto); throws without it. */
  async function sha256(blob) { const c = window.crypto && crypto.subtle; if (!c) throw new Error("no WebCrypto"); return hex(await c.digest("SHA-256", await blob.arrayBuffer())); }
  /** Every attachment of a live task or project, as {kind, o, a}. */
  function owners() { const out = []; [["task", S.tasks], ["project", S.projects]].forEach(([kind, coll]) => Object.values(coll || {}).forEach(o => { if (o && !o.deletedAt) (o.attachments || []).forEach(a => out.push({ kind, o, a })); })); return out; }
  /** Record the server hash (and sealing info) on attachment attId of the task or project, saving it. → false when it is gone */
  function setBlob(kind, id, attId, hash, enc) {
    const coll = kind === "project" ? S.projects : S.tasks; const o = coll[id]; if (!o) return false;
    let hit = false; o.attachments = (o.attachments || []).map(x => { if (x.id !== attId) return x; hit = true; const y = Object.assign({}, x, { blob: hash }); if (enc) y.blobEnc = enc; else delete y.blobEnc; return y; });
    if (!hit) return false;
    if (kind === "project") saveProject(o); else saveTask(o);
    return true;
  }
  /* CRY-R2-04: the sync key that seals blobs (null while encryption is off), and the one that opens a sealed blob */
  const codec = () => (typeof TrellisSync !== "undefined" && TrellisSync.getCodec ? TrellisSync.getCodec() : null);
  /** → {key, salt} with encryption on and unlocked; null with it off; false with it on but locked (upload nothing). */
  function sealKey() { const c = codec(); if (!c || !c.on) return null; const k = c.salt && typeof c.getKey === "function" ? c.getKey(c.salt) : null; return k ? { key: k, salt: c.salt } : false; }
  W.sealKey = sealKey;
  /** The bytes to upload for file b and its blob record: sealed with encryption on, the file itself with it off. */
  async function blobBody(b) {
    const sk = sealKey(); if (sk === false) return null;
    if (!sk) return { body: b, hash: await sha256(b), enc: null };
    const body = await TrellisSync.sealBlob(new Uint8Array(await b.arrayBuffer()), sk.key);
    return { body: new Blob([body], { type: "application/octet-stream" }), hash: await TrellisSync.sha256Hex(body), enc: { v: 1, salt: sk.salt } };
  }
  W.blobBody = blobBody;
  /** A downloaded body → the file: opened with the sync key when the record says it was sealed, else checked as plain. */
  async function blobFile(a, raw) {
    const bytes = new Uint8Array(await raw.arrayBuffer());
    if (a.blobEnc) {
      if ((await TrellisSync.sha256Hex(bytes)) !== a.blob) throw new Error(IT("blobBad", "{name} arrived damaged; try again.", { name: a.name }));
      const c = codec(); const key = c && typeof c.getKey === "function" ? c.getKey(a.blobEnc.salt) : null;
      if (!key) throw new Error(IT("blobLocked", "{name} is encrypted. Unlock sync encryption on this device to open it.", { name: a.name }));
      return new Blob([await TrellisSync.openBlob(bytes, key)], { type: attMime(a.type) });
    }
    if ((await sha256(raw)) !== a.blob) throw new Error(IT("blobBad", "{name} arrived damaged; try again.", { name: a.name }));
    return new Blob([raw], { type: attMime(a.type) }); // R19-05
  }
  W.blobFile = blobFile;
  /** Why the server did not take a file: too large for it (413), or its space is full (507). @param {Response} r @param {string} name */
  async function noRoom(r, name) {
    const j = (await TrellisInbound.answer("server.api", r)) || {};
    return r.status === 413 ? IT("blobTooBig", "{name} is larger than your sync server accepts ({limit}); it stays on this device.", { name, limit: fmtSize(j.limitBytes || 0) }) : IT("blobFull", "Your sync server's space for large files is full; {name} stays on this device.", { name });
  }
  /** One upload pass: this device's large files that the server doesn't hold yet, as they are when the pass starts. → number uploaded */
  async function uploadPass() {
    const srv = await server(); const files = F(); if (!srv || !files) return 0;
    if (sealKey() === false) return 0; // encryption on but locked: never upload a file in the clear
    const me = deviceId(); const list = owners().filter(x => isBig(x.a) && !x.a.blob && x.a.device === me && !W.blob.err[x.a.id]);
    if (!list.length) return 0;
    W.blob.uploading = true; let n = 0;
    try {
      for (const { kind, o, a } of list) {
        try {
          const b = await files.getFile(a.id); if (!b) continue;
          const up = await blobBody(b); if (!up) break; // locked meanwhile
          const hash = up.hash;
          const r = await fetch(srv.base + "/v1/attachments/blobs/" + hash, { method: "PUT", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/octet-stream" }, body: up.body });
          if (r.status === 413 || r.status === 507) { W.blob.err[a.id] = await noRoom(r, a.name); continue; }
          if (!r.ok) throw new Error("HTTP " + r.status);
          if (setBlob(kind, o.id, a.id, hash, up.enc)) { n++; W.blob.up++; }
        } catch (e) { W.blob.lastErr = String((e && e.message) || e); }
      }
    } finally { W.blob.uploading = false; }
    if (n && S.openId && typeof renderDrawer === "function") renderDrawer();
    return n;
  }
  let upRun = null, upAgain = false;
  /** Upload this device's large files that the server doesn't hold yet. Resolves the number uploaded. Calls coalesce: one
      made while a pass runs (a second large file attached during the first one's upload, or the 5-minute tick) asks for one
      more pass once it ends and gets the promise of the whole run, so a file attached meanwhile is not left for the next
      tick (it used to be dropped while W.blob.uploading was set; extension-order XO-40 raced two uploads that way). */
  function uploadPending() {
    if (upRun) { upAgain = true; return upRun; }
    upRun = (async () => { let n = 0; try { do { upAgain = false; n += await uploadPass(); } while (upAgain); } finally { upRun = null; } return n; })();
    return upRun;
  }
  W.uploadPending = uploadPending;
  /** A blob response read up to max bytes (the record's size plus the sealed-body overhead); a longer body is cut off and refused
      before it is buffered, so a hostile server cannot exhaust memory with an endless file. */
  async function readBlobCapped(r, max, name) {
    const big = () => new Error(IT("blobBad", "{name} arrived damaged; try again.", { name: name || "" }));
    const declared = Number(r.headers && r.headers.get ? r.headers.get("content-length") : NaN);
    if (Number.isFinite(declared) && declared > max) { try { r.body && r.body.cancel && r.body.cancel(); } catch (e) { /* closed */ } throw big(); }
    if (!r.body || typeof r.body.getReader !== "function") { const b = await r.blob(); if (b.size > max) throw big(); return b; }
    const rd = r.body.getReader(); const parts = []; let n = 0;
    for (;;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { rd.cancel(); } catch (e) { /* closed */ } throw big(); } parts.push(value); }
    return new Blob(parts);
  }
  W.readBlobCapped = readBlobCapped;
  /** Fetch another device's large file from the server (once), keep it in IndexedDB and show it. */
  async function download(a, force) {
    const files = F(); if (!isBig(a) || !a.blob || !files) return false;
    if (files.urls.get(a.id)) return true;
    if (W.blob.busy[a.id]) return W.blob.busy[a.id];
    const cap = (typeof files.capMB === "function" ? files.capMB() : 50) * 1024 * 1024;
    if (!force && a.size > cap) { W.blob.err[a.id] = IT("blobOverCap", "{name} ({size}) is over this device's large-file limit. Use Download to get it anyway.", { name: a.name, size: fmtSize(a.size) }); return false; }
    const job = (async () => {
      const srv = await server(); if (!srv) return false;
      try {
        let b = await files.getFile(a.id).catch(() => null);
        if (!b) {
          const r = await fetch(srv.base + "/v1/attachments/blobs/" + a.blob, { headers: { Authorization: "Bearer " + srv.token } });
          if (!r.ok) throw new Error(r.status === 404 ? IT("blobGone", "The sync server doesn't have {name} (yet).", { name: a.name }) : "HTTP " + r.status);
          b = await blobFile(a, await readBlobCapped(r, (Number(a.size) || 0) + 64, a.name)); // SYNC-01 (red-team r3): never buffer more than the record says
          try { await files.putFile(a.id, b); } catch (e) { /* storage full: still show it this session */ }
          W.blob.down++;
        }
        files.urls.set(a.id, URL.createObjectURL(b)); delete W.blob.err[a.id];
        if (S.openId && typeof renderDrawer === "function") renderDrawer();
        return true;
      } catch (e) { W.blob.err[a.id] = String((e && e.message) || e); if (S.openId && typeof renderDrawer === "function") renderDrawer(); return false; }
      finally { delete W.blob.busy[a.id]; }
    })();
    W.blob.busy[a.id] = job; return job;
  }
  W.download = download;
  /* attachment links: another device's file that the server holds opens from the downloaded copy */
  /* a drawer opened before the first background check found the server: look it up now and redraw */
  let srvKick = null;
  /** Look up the sync server once in the background (when one is configured and not known yet) and redraw the drawer when it answers. */
  function kickServer() {
    if (srvCache || srvKick || typeof hasServerCfg !== "function" || !hasServerCfg()) return;
    srvKick = server().then(s => { if (s && S.openId && typeof renderDrawer === "function") renderDrawer(); }).catch(() => {}).finally(() => { srvKick = null; });
  }
  ATTACHMENT_STORES.push({ id: "server", src: a => {
    if (!isBig(a) || !a.blob) return;
    if (!srvCache) kickServer();
    const files = F(); const u = files && files.urls.get(a.id); if (u) return u;
    if (a.device !== deviceId() && srvCache && !a.dbx) { download(a); return "data:text/plain;charset=utf-8," + encodeURIComponent(IT("blobLoading", "{name} is downloading from your sync server. Try again in a moment.", { name: a.name })); }
  },
  attach: async (owner, files, kind, inner) => { const r = await inner(owner, files, kind); setTimeout(() => { uploadPending().catch(() => {}); }, 50); return r; } }); // new large files upload right away
  DRAWER_SECTIONS.push(t => {
    if (!srvCache && ((t && t.attachments) || []).some(a => isBig(a) && a.blob)) kickServer();
    const list = ((t && t.attachments) || []).filter(blobHandles); if (!list.length) return "";
    const me = deviceId(); const files = F();
    return `<div class="w10d-blobs"><div class="section-t">${esc(IT("blobSection", "Large files"))}</div>${list.map(a => {
      const here = files && files.urls.get(a.id); const err = W.blob.err[a.id];
      const txt = a.device === me ? IT("blobMine", "{name} ({size}) syncs through your sync server.", { name: a.name, size: fmtSize(a.size) })
        : here ? IT("blobHere", "{name} ({size}) came from your sync server and is kept on this device.", { name: a.name, size: fmtSize(a.size) })
        : W.blob.busy[a.id] ? IT("blobGetting", "Downloading {name} ({size}) from your sync server…", { name: a.name, size: fmtSize(a.size) })
        : IT("blobRemote", "{name} ({size}) is on your sync server. It downloads when you open it.", { name: a.name, size: fmtSize(a.size) });
      const btn = a.device !== me && !here && !W.blob.busy[a.id] ? ` <button type="button" class="btn sm" data-act="w10d-blob-get" data-v="${esc(a.id)}">${esc(IT("blobGet", "Download"))}</button>` : "";
      return `<p class="muted w10d-small" data-w10d-blob="${esc(a.id)}">${esc(txt)}${btn}</p>${err ? `<p class="px-msg err w10d-small" role="status">${esc(err)}</p>` : ""}`;
    }).join("")}</div>`;
  });
  ACT["w10d-blob-get"] = el => { const hit = owners().find(x => x.a.id === el.dataset.v); if (hit) { delete W.blob.err[hit.a.id]; download(hit.a, true); if (typeof renderDrawer === "function") renderDrawer(); } };
  /* blob-backed files already downloaded earlier are shown again after a reload */
  async function loadDownloaded() {
    const files = F(); if (!files) return 0; const me = deviceId(); let n = 0;
    for (const { a } of owners()) { if (!isBig(a) || !a.blob || a.device === me || files.urls.get(a.id)) continue; try { const b = await files.getFile(a.id); if (b) { files.urls.set(a.id, URL.createObjectURL(b)); n++; } } catch (e) { /* not here */ } }
    return n;
  }
  W.loadDownloaded = loadDownloaded;
  /** The boot and 5-minute tick: forget the server while none is set up (srvAt = 0: the next server() asks again rather than
      answering "none" from the cache for 5 s; XO-40's stubbed server was wiped that way when the boot tick landed late), else
      upload what is pending. */
  async function blobTick() { if (!S.ready || !hasServerCfg()) { srvCache = null; srvAt = 0; return; } await server(); if (srvCache) await uploadPending(); }
  const bootBlobs = () => { if (!S.ready) { setTimeout(bootBlobs, 300); return; } loadDownloaded().catch(() => {}); blobTick().catch(() => {}); };
  setTimeout(bootBlobs, 1500);
  setInterval(() => { blobTick().catch(() => {}); }, 5 * 60000);
  Object.assign(W._h, { server, hasServerCfg, srvReset: () => { srvAt = 0; } }); // for js/sync/live-push.js

  addStyle(`.w10d-blobs .btn{margin-inline-start:6px}`);
})();
