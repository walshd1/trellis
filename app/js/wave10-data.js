/* Wave-10 data / sync gaps (prefix w10d). Tests: test/wave10-data.smoke.js (W10D-xx), test/wave10-data.test.js,
 * server/test/wave10-data.test.js (W10D-Sx). Targeted fixes live where the behaviour belongs and point here:
 *   - js/sync/sync.js        page block merge no longer adds leading blank lines (FULL-APPFLOWY 162); syncNow runs one
 *                       follow-up sync for a caller whose changes the in-flight run missed, and applying a sync result
 *                       keeps records created or edited while it was in flight (FULL-MINDWTR 223 note: first WebDAV sync
 *                       of a second device lost device A's task). Vendored into server/.
 *   - js/wave9-ai.js    Ramble: a spoken day is the task date (planned) in Todoist style (FULL-TODOIST 148)
 *   - js/wave7-data.js  the large-file drawer note leaves files kept on the sync server to this module
 *   - server/src/merge.js      the fallback merge applies the task.tsdAt tracked-time rule
 *   - server/src/w10-data.js   GET /v1/events (SSE), /v1/presence, PUT /v1/attachments/blobs/<sha256>
 * Sections below:
 *   1. Date-only start / due reminders at a chosen time (Mindwtr A28, #1570)
 *   2. Large attachments through the sync server's blob store (TickTick 37, OmniFocus 36)
 *   3. Live push from the sync server: "data changed" nudges and tracking presence over Server-Sent Events (SP-X05) */
"use strict";
const Wave10Data = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w10d." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W10D = { msg: {}, blob: { up: 0, down: 0, err: {}, busy: {} }, push: { state: "off", nudges: 0, syncs: 0, presence: {} } };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
  const deviceId = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser");
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || "";
  /* End-to-end encryption on (wave 11, red team CRY-02): the server only sees an opaque device id (derived from the device id
     and the encryption salt) and "tracking yes / no": no task id, start time or device name. The encrypted snapshot carries
     those to the other devices, and a presence nudge makes them sync at once. */
  const e2eOn = () => { try { return typeof TrellisSync !== "undefined" && !!TrellisSync.getCodec && !!TrellisSync.getCodec().on; } catch (e) { return false; } };
  const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
  const wireDevice = () => { const id = deviceId(); if (!e2eOn()) return id; const k = id + "|" + (TrellisSync.getCodec().salt || ""); return "e" + fnv(k, 2166136261).toString(16).padStart(8, "0") + fnv(k + "#", 3735928559).toString(16).padStart(8, "0"); };
  W.wireDevice = wireDevice; W.e2eOn = e2eOn;
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const refresh = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^\d{2}:\d{2}$/;
  const wrapGlobal = (name, make) => { if (typeof window[name] !== "function") return false; window[name] = make(window[name]); return true; };

  /* ======================================================================
     1. DATE-ONLY REMINDERS AT A CHOSEN TIME (Mindwtr A28). settings.w10dDateRem = {time: "HH:MM" | null, start, due}
        (off by default; start / due both on once a time is set). A start or due date without a time reminds at that
        time on its day: tasks already date-only, imported or synced ones included, and the date stays date-only. Today
        and later only, so turning it on does not fire a week of old reminders. The task's reminder mode and the
        "Remind at a timed start / due" switches still apply. Timed dates keep their own reminders.
     ====================================================================== */
  const remCfg = () => { const c = S.settings.w10dDateRem; return c && typeof c === "object" && TIME_RE.test(c.time || "") ? c : null; };
  W.remCfg = remCfg;
  function dateOnlyTimes(t) {
    const c = remCfg(); if (!c || !t || t.deletedAt || S.settings.spvRemOff || (typeof isOpen === "function" && !isOpen(t))) return [];
    const mode = t.remindMode || "default"; if (mode === "skip") return [];
    const st = S.settings; const td = typeof today === "function" ? today() : new Date().toISOString().slice(0, 10);
    const want = { start: mode === "send" || mode === "start" || (mode === "default" && st.remindAtStart !== false), due: mode === "send" || mode === "due" || (mode === "default" && st.remindAtDue !== false) };
    const out = [];
    [["start", IT("remStart", "Starts today")], ["due", IT("remDue", "Due today")]].forEach(([f, label]) => {
      const v = t[f]; if (!want[f] || c[f] === false || typeof v !== "string" || !DATE_RE.test(v) || v < td) return;
      out.push({ key: f + "-day", at: v + "T" + c.time, label, dateOnly: true });
    });
    return out;
  }
  W.dateOnlyTimes = dateOnlyTimes;
  wrapGlobal("activeReminderTimes", orig => function (t) {
    const out = orig.apply(this, arguments); const add = dateOnlyTimes(t);
    if (!add.length) return out;
    return (Array.isArray(out) ? out : []).concat(add).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  });
  SETTINGS_SECTIONS.push({ id: "w10d-daterem", title: () => IT("remTitle", "Reminders for dates without a time"), html: () => {
    const c = S.settings.w10dDateRem || {}; const on = !!remCfg();
    return `<p class="muted w10d-small">${esc(IT("remSub", "A start or due date without a time reminds you at this time on its day. The date itself stays date-only. Leave the time empty to turn this off."))}</p>
      <label class="lbl">${esc(IT("remTime", "Remind at"))}<input class="ctl" type="time" id="w10dRemTime" value="${esc(c.time || "")}" data-act-change="w10d-rem" data-k="time" style="max-width:160px"></label>
      <div class="stack w10d-rem-f"${on ? "" : " hidden"}><label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="start" ${c.start !== false ? "checked" : ""}><span>${esc(IT("remForStart", "Start dates"))}</span></label>
      <label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="due" ${c.due !== false ? "checked" : ""}><span>${esc(IT("remForDue", "Due dates"))}</span></label></div>`;
  } });
  cat("w10d-daterem", "reminders");
  ACT["w10d-rem"] = el => {
    const c = Object.assign({ time: null, start: true, due: true }, S.settings.w10dDateRem || {}); const k = el.dataset.k;
    if (k === "time") c.time = TIME_RE.test(el.value) ? el.value : null; else if (k === "start" || k === "due") c[k] = !!el.checked;
    S.settings.w10dDateRem = c.time || c.start === false || c.due === false ? c : null; saveSettings();
    try { if (typeof checkReminders === "function") checkReminders(); } catch (e) { /* next tick */ }
    try { if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.reschedule) TrellisPlatform.reschedule(); } catch (e) { /* not in the apps */ }
    refresh();
  };

  /* ======================================================================
     2. LARGE ATTACHMENTS THROUGH THE SYNC SERVER (TickTick 37, OmniFocus 36). Files over 5 MB live in IndexedDB on the
        device that added them (js/wave7-data.js §6). With a Trellis Sync server set up, that device also uploads them to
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
  async function server() {
    if (window.W5B_SANDBOX) return null;
    if (Date.now() - srvAt < 5000) return srvCache;
    srvAt = Date.now();
    try { srvCache = window.W6D && W6D.syncServer ? await W6D.syncServer() : null; } catch (e) { srvCache = null; }
    if (!srvCache) { try { const c = META().get("w5dServer", {}) || {}; const base = String(c.url || "").trim().replace(/\/+$/, ""); if (base && c.token) srvCache = { base, token: c.token }; } catch (e) { /* none */ } }
    return srvCache;
  }
  W.server = server;
  const hasServerCfg = () => { try { const c = META().get("w5dServer", {}) || {}; if (c.url && c.token) return true; const p = (META().get("sync", {}) || {}).provider || ""; return /selfhosted/.test(p); } catch (e) { return false; } };
  const blobHandles = a => isBig(a) && !!a.blob && !a.dbx && !!srvCache; // dbx: in Dropbox (js/wave13-cal-more.js)
  W.blobHandles = blobHandles;
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  async function sha256(blob) { const c = window.crypto && crypto.subtle; if (!c) throw new Error("no WebCrypto"); return hex(await c.digest("SHA-256", await blob.arrayBuffer())); }
  function owners() { const out = []; [["task", S.tasks], ["project", S.projects]].forEach(([kind, coll]) => Object.values(coll || {}).forEach(o => { if (o && !o.deletedAt) (o.attachments || []).forEach(a => out.push({ kind, o, a })); })); return out; }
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
      return new Blob([await TrellisSync.openBlob(bytes, key)], { type: a.type || "application/octet-stream" });
    }
    if ((await sha256(raw)) !== a.blob) throw new Error(IT("blobBad", "{name} arrived damaged; try again.", { name: a.name }));
    return new Blob([raw], { type: a.type || "application/octet-stream" });
  }
  W.blobFile = blobFile;
  /** Upload this device's large files that the server doesn't hold yet. Resolves the number uploaded. */
  async function uploadPending() {
    const srv = await server(); const files = F(); if (!srv || !files || W.blob.uploading) return 0;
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
          if (r.status === 413 || r.status === 507) { const j = await r.json().catch(() => ({})); W.blob.err[a.id] = r.status === 413 ? IT("blobTooBig", "{name} is larger than your sync server accepts ({limit}); it stays on this device.", { name: a.name, limit: fmtSize(j.limitBytes || 0) }) : IT("blobFull", "Your sync server's space for large files is full; {name} stays on this device.", { name: a.name }); continue; }
          if (!r.ok) throw new Error("HTTP " + r.status);
          if (setBlob(kind, o.id, a.id, hash, up.enc)) { n++; W.blob.up++; }
        } catch (e) { W.blob.lastErr = String((e && e.message) || e); }
      }
    } finally { W.blob.uploading = false; }
    if (n && S.openId && typeof renderDrawer === "function") renderDrawer();
    return n;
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
  function kickServer() {
    if (srvCache || srvKick || typeof hasServerCfg !== "function" || !hasServerCfg()) return;
    srvKick = server().then(s => { if (s && S.openId && typeof renderDrawer === "function") renderDrawer(); }).catch(() => {}).finally(() => { srvKick = null; });
  }
  wrapGlobal("attSrc", s0 => a => {
    if (!isBig(a) || !a.blob) return s0(a);
    if (!srvCache) kickServer();
    const files = F(); const u = files && files.urls.get(a.id); if (u) return u;
    if (a.device !== deviceId() && srvCache && !a.dbx) { download(a); return "data:text/plain;charset=utf-8," + encodeURIComponent(IT("blobLoading", "{name} is downloading from your sync server. Try again in a moment.", { name: a.name })); }
    return s0(a);
  });
  /* new large files upload right away */
  wrapGlobal("localAttach", la0 => async function () { const r = await la0.apply(this, arguments); setTimeout(() => { uploadPending().catch(() => {}); }, 50); return r; });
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
  async function blobTick() { if (!S.ready || !hasServerCfg()) { srvCache = null; return; } await server(); if (srvCache) await uploadPending(); }
  const bootBlobs = () => { if (!S.ready) { setTimeout(bootBlobs, 300); return; } loadDownloaded().catch(() => {}); blobTick().catch(() => {}); };
  setTimeout(bootBlobs, 1500);
  setInterval(() => { blobTick().catch(() => {}); }, 5 * 60000);

  /* ======================================================================
     3. LIVE PUSH FROM THE SYNC SERVER (Super Productivity SP-X05). With a Trellis Sync server set up, the page keeps one
        Server-Sent Events stream open (GET /v1/events, read with fetch so the token goes in a header). "changed" from
        another device runs a sync at once; "presence" (another device started or stopped tracking) also syncs at once,
        so "Tracking on <device>" shows without waiting for a poll. Starting or stopping the timer publishes presence
        (POST /v1/presence). Every upload names this device (X-Trellis-Device), so a device is not nudged by its own
        sync, and the server sends nothing when an upload changed no data. Encrypted data can't be compared on the
        server: those nudges are skipped right after this device's own sync and at most every 30 s after a nudge brought
        nothing new. If the stream can't be opened (older server, no server, the claude.ai artifact, offline) the polling
        of js/wave9-data.js §10 carries on; the stream retries with back-off and when the page becomes visible.
     ====================================================================== */
  const P = W.push;
  const syncProvider = () => { try { return (META().get("sync", {}) || {}).provider || ""; } catch (e) { return ""; } };
  /* every request of the self-hosted client says which device it is */
  if (typeof TrellisSyncHttp !== "undefined" && TrellisSyncHttp && typeof TrellisSyncHttp.createSelfHostedProvider === "function" && !TrellisSyncHttp.createSelfHostedProvider._w10d) {
    const c0 = TrellisSyncHttp.createSelfHostedProvider;
    const c1 = function (o) {
      o = Object.assign({}, o); const f0 = o.fetch || (typeof fetch !== "undefined" ? fetch.bind(window) : null);
      // only where the server is known to accept the header (same origin, or it answered the event stream): an older server's
      // CORS list would refuse it, and the snapshot's own deviceId already names plain uploads
      const okFor = u => { try { return new URL(String(u), location.href).origin === location.origin || P.events === new URL(String(u), location.href).origin; } catch (e) { return false; } };
      if (f0) o.fetch = (u, init) => { if (!okFor(u)) return f0(u, init); const i = Object.assign({}, init); i.headers = Object.assign({}, i.headers || {}, { "X-Trellis-Device": wireDevice() }); return f0(u, i); };
      return c0.call(this, o);
    };
    c1._w10d = true; try { TrellisSyncHttp.createSelfHostedProvider = c1; } catch (e) { /* frozen */ }
  }
  /* own syncs: when they end and whether they brought anything */
  let lastOwnEnd = 0, pushSyncQuiet = false, pushTimer = null, pushPending = false, lastPushSync = 0;
  wrapGlobal("syncNow", s0 => function () {
    const r = s0.apply(this, arguments);
    Promise.resolve(r).then(res => { lastOwnEnd = Date.now(); P.lastStats = res && res.stats ? res.stats : null; }, () => { lastOwnEnd = Date.now(); });
    return r;
  });
  function runPushSync(why) {
    const prov = syncProvider(); if (!prov || window.W5B_SANDBOX || typeof syncNow !== "function") return false;
    clearTimeout(pushTimer); pushTimer = null;
    if (typeof _syncInFlight !== "undefined" && _syncInFlight) { if (!pushPending) { pushPending = true; Promise.resolve(_syncInFlight).catch(() => {}).then(() => { pushPending = false; runPushSync(why); }); } return true; }
    lastPushSync = Date.now(); P.syncs++; P.lastWhy = why;
    Promise.resolve().then(() => syncNow(prov)).then(res => {
      const s = (res && res.stats) || {}; pushSyncQuiet = !((s.added || 0) + (s.updated || 0) + (s.removed || 0));
      if (window.W7D && W7D.presenceCheck) W7D.presenceCheck();
      if (typeof scheduleRender === "function") scheduleRender();
    }, () => {});
    return true;
  }
  W.runPushSync = runPushSync;
  function onEvent(ev, data) {
    P.last = { ev, at: Date.now() };
    if (ev === "hello") { P.state = "live"; P.hello = data; try { P.events = new URL(P.base, location.href).origin; } catch (e) { /* keep */ } (data.presence || []).forEach(p => { if (p.device !== wireDevice()) P.presence[p.device] = p; }); refresh(); return; }
    if (ev === "presence") { if (data.device === wireDevice()) return; P.presence[data.device] = data; P.nudges++; runPushSync("presence"); return; }
    if (ev === "changed") {
      if (data.by && data.by === wireDevice()) return;
      if (data.enc) { const since = Date.now() - lastOwnEnd; if (since < 5000) return; if (pushSyncQuiet && Date.now() - lastPushSync < 30000) return; }
      P.nudges++;
      // several devices answering at once: a short, randomised wait lets their uploads land first
      if (!pushTimer) pushTimer = setTimeout(() => runPushSync("changed"), 150 + Math.floor(Math.random() * 250));
    }
  }
  W.onEvent = onEvent;
  let ctl = null, retryMs = 5000, retryTimer = null, connecting = false;
  function parseStream(text, state) {
    state.buf += text; let i;
    while ((i = state.buf.indexOf("\n\n")) >= 0) {
      const block = state.buf.slice(0, i); state.buf = state.buf.slice(i + 2);
      let ev = "message", data = "";
      block.split("\n").forEach(l => { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); else if (l.startsWith("retry:")) { const v = +l.slice(6); if (v >= 1000) retryMs = Math.min(60000, v); } });
      if (data) { try { onEvent(ev, JSON.parse(data)); } catch (e) { /* bad event */ } }
    }
  }
  W.parseStream = parseStream;
  async function connect() {
    if (ctl || connecting || !S.ready || window.W5B_SANDBOX || typeof fetch !== "function") return;
    if (!hasServerCfg()) { P.state = "off"; return; }
    connecting = true;
    const srv = await server().catch(() => null);
    if (!srv) { connecting = false; P.state = "off"; return; }
    const me = wireDevice(); const c = typeof AbortController === "function" ? new AbortController() : null; const holder = c || {}; ctl = holder; connecting = false;
    P.state = "connecting"; P.base = srv.base;
    try {
      const r = await fetch(srv.base + "/v1/events?device=" + encodeURIComponent(me), { headers: { Authorization: "Bearer " + srv.token, Accept: "text/event-stream" }, signal: c ? c.signal : undefined, cache: "no-store" });
      if (!r.ok || !r.body || !/event-stream/.test(r.headers.get("content-type") || "")) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
      retryMs = 5000; P.connects = (P.connects || 0) + 1;
      const reader = r.body.getReader(); const dec = new TextDecoder(); const st = { buf: "" };
      for (;;) { const { value, done } = await reader.read(); if (done) break; parseStream(dec.decode(value, { stream: true }), st); }
      throw new Error("closed");
    } catch (e) {
      const aborted = !!(c && c.signal.aborted);
      P.state = aborted ? "off" : "polling"; P.lastError = String((e && e.message) || e);
      if (ctl === holder) ctl = null;
      if (!aborted) { // older server (404) or no network: back off longer
        const wait = e && (e.status === 404 || e.status === 401 || e.status === 403) ? 5 * 60000 : retryMs;
        retryMs = Math.min(60000, retryMs * 2);
        clearTimeout(retryTimer); retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
      }
      refresh();
    }
  }
  function disconnect() { clearTimeout(retryTimer); retryTimer = null; if (ctl && ctl.abort) { try { ctl.abort(); } catch (e) { /* closed */ } } ctl = null; P.state = "off"; }
  W.connect = connect; W.disconnect = disconnect;
  let cfgKey = "";
  function pushTick() {
    const k = hasServerCfg() ? JSON.stringify([syncProvider(), (META().get("w5dServer", {}) || {}).url || "", !!(META().get("w5dServer", {}) || {}).token]) : "";
    if (k !== cfgKey) { cfgKey = k; srvAt = 0; disconnect(); }
    if (k && !ctl && !retryTimer && !connecting) connect();
  }
  W.pushTick = pushTick;
  setInterval(() => { try { if (S.ready) pushTick(); } catch (e) { /* next tick */ } }, 3000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !ctl && cfgKey) { clearTimeout(retryTimer); retryTimer = null; connect(); } });
  /* presence: starting / stopping the timer tells the other devices at once */
  async function publishPresence() {
    const srv = await server().catch(() => null); if (!srv || P.state !== "live") return false;
    const tr = S.settings.tracking;
    try {
      const r = await fetch(srv.base + "/v1/presence", { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json", "X-Trellis-Device": wireDevice() }, body: JSON.stringify(e2eOn() ? { on: !!tr, taskId: null, since: null, deviceName: "" } : { on: !!tr, taskId: tr ? tr.taskId : null, since: tr ? tr.since : null, deviceName: deviceName() }) });
      P.published = (P.published || 0) + (r.ok ? 1 : 0); return r.ok;
    } catch (e) { return false; }
  }
  W.publishPresence = publishPresence;
  ["spStart", "spStop"].forEach(name => wrapGlobal(name, f0 => function () {
    const before = S.settings.tracking ? S.settings.tracking.since : 0; const r = f0.apply(this, arguments);
    const after = S.settings.tracking ? S.settings.tracking.since : 0;
    if (before !== after) setTimeout(() => { publishPresence(); }, 0);
    return r;
  }));
  /* Settings → Sync: the state of the live channel */
  SETTINGS_SECTIONS.push({ id: "w10d-push", title: () => IT("pushTitle", "Live updates"), html: () => {
    if (!hasServerCfg()) return `<p class="muted w10d-small">${esc(IT("pushNone", "With a Trellis Sync server set up, changes from your other devices arrive within seconds. Other sync services are checked on a schedule."))}</p>`;
    const s = P.state === "live" ? IT("pushLive", "Connected: changes from your other devices arrive within seconds.") : P.state === "connecting" ? IT("pushConnecting", "Connecting…") : IT("pushPolling", "Live updates aren't available right now, so Trellis checks for changes on a schedule.");
    return `<p class="muted w10d-small" data-w10d-push="${esc(P.state)}">${esc(s)}</p>`;
  } });
  cat("w10d-push", "data");

  addStyle(`.w10d-small{font-size:12px}.w10d-blobs .btn{margin-inline-start:6px}.w10d-rem-f{margin-top:8px}`);

  return { W, dateOnlyTimes, uploadPending, download, connect, disconnect, onEvent, parseStream, publishPresence };
})();
