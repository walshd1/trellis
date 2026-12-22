/* Version history for document pages, start-up part (prefix dxh; FULL-AFFINE 149, FULL-PLANE 78, FULL-ANYTYPE 107): snapshots
 * recorded as a page is edited (coalesced, kept in IndexedDB trellis-dochist), retention, the synced history (page.hist, the
 * bodies on the sync server's blob store) and restore. Design notes (snapshots, retention, synced history, restore, API):
 * CONTRACT.md "Module notes kept out of start-up files".
 * Globals: DocsHistory (DXH) {list, get, full, record, close, restore, open, upload, fetchRemote, newest, put, del, cfg, test,
 * stats};
 * open, diff and blocks come with js/notes/docs-history-ui.js, the history browser, the Lazy group "history" registered here
 * (Features → Page history, featDocsHistory, on by default; strings lzf.hist*). Registers: Store.on (record), AFTER (close
 * the page left), AFP.moreItems (Version history, hidden while the group is off), ACT dxh-open (Lazy.act stub).
 * Loads at start-up. Tests: test/docs-history.smoke.js (DXH-xx), test/features.smoke.js. */
"use strict";
const DocsHistory = (() => {
  if (!globalThis.document) return {};
  const { IT } = DX;
  const W = { cfg: { coalesceMs: 5 * 60e3, maxPerPage: 100, maxAgeDays: 90, keepMin: 5, maxBytes: 40 * 1024 * 1024, uploadEveryMs: 30 * 60e3, syncKeep: 20, maxBody: 2 * 1024 * 1024 }, test: {}, stats: { recorded: 0, coalesced: 0, uploaded: 0 } };
  const now = () => Date.now();
  const rid = () => { try { return TrellisIds.newId(); } catch (e) { return "v" + now().toString(36) + Math.random().toString(36).slice(2, 8); } };

  /* ---------- storage ---------- */
  let dbP = null; const mem = new Map();
  /** The version store (IndexedDB trellis-dochist, store "v" indexed by page), opened once; null where IndexedDB is unavailable (versions then stay in memory). @returns {Promise<IDBDatabase|null>} */
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(res => {
      try {
        const rq = indexedDB.open("trellis-dochist", 1);
        rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains("v")) d.createObjectStore("v", { keyPath: "id" }).createIndex("page", "page"); };
        rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbP;
  }
  /** Run fn(store) in a transaction of the version store and resolve with its result once the transaction completes. */
  const tx = (d, mode, fn) => new Promise((res, rej) => { const t = d.transaction("v", mode); const st = t.objectStore("v"); let out; Promise.resolve(fn(st)).then(v => { out = v; }); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  const req = TrellisStorage.idbReq; // js/core/storage.js
  /* Encryption at rest (js/security/atrest.js): while it is on, a stored version's title and body are sealed under the
     data key ("hist|<id>", field s); js/security/atrest.js seals or opens the stored ones when it is turned on or off. */
  /** The row to store for version v (title and body sealed while encryption at rest is on). */
  async function sealV(v) { const A = window.TrellisAtRest && TrellisAtRest.active() ? TrellisAtRest : null; if (!A) return v; return Object.assign({}, v, { title: "", body: "", s: await A.sealText("hist|" + v.id, JSON.stringify({ title: v.title, body: v.body })) }); }
  /** A stored row back as a version (opened when sealed; a row that can't be opened stays as it is). */
  async function openV(v) {
    if (!v || typeof v.s !== "string" || !window.TrellisAtRest) return v;
    try { const x = SafeJSON.or(await TrellisAtRest.openText("hist|" + v.id, v.s), null) || {}; const o = Object.assign({}, v, { title: String(x.title || ""), body: String(x.body || "") }); delete o.s; return o; } catch (e) { return v; }
  }
  /** Store a version (sealed while encryption at rest is open), in memory without IndexedDB. */
  async function put(v) { const d = await db(); if (!d) { mem.set(v.id, v); return; } const row = await sealV(v); await tx(d, "readwrite", st => { st.put(row); }); }
  /** Delete versions by id (from memory without IndexedDB). */
  async function del(ids) { const d = await db(); if (!d) { ids.forEach(i => mem.delete(i)); return; } await tx(d, "readwrite", st => { ids.forEach(i => st.delete(i)); }); }
  /** A page's versions, newest first. @param {string} pid */
  async function byPage(pid) {
    const d = await db(); let rows;
    if (!d) rows = [...mem.values()].filter(v => v.page === pid);
    else rows = await Promise.all(((await tx(d, "readonly", st => req(st.index("page").getAll(pid)))) || []).map(openV));
    return (rows || []).sort((a, b) => b.at - a.at);
  }
  /** One version by id, opened when sealed; null when missing. @param {string} id */
  async function getV(id) { const d = await db(); if (!d) return mem.get(id) || null; return (await openV(await tx(d, "readonly", st => req(st.get(id))))) || null; }
  async function allMeta() { const d = await db(); if (!d) return [...mem.values()]; return (await tx(d, "readonly", st => req(st.getAll()))) || []; }

  /* ---------- recording ---------- */
  const latest = new Map(); // pid → newest local snapshot (cache)
  const chain = new Map(); // pid → promise (serialises writes per page)
  const queue = (pid, fn) => { const p = (chain.get(pid) || Promise.resolve()).then(fn).catch(e => console.error(e)); chain.set(pid, p); return p; };
  const pendingLabel = new Map();
  /** A page's newest version made on this device (cached per page), or null. */
  async function newest(pid) { if (latest.has(pid)) return latest.get(pid); const l = (await byPage(pid)).find(v => !v.remote) || null; latest.set(pid, l); return l; }
  /** A new version record of a page: id, page, time, this device, title, body, size (characters) and closed = false, plus extra fields. */
  function shot(pid, title, body, extra) { const dv = DX.device(); return Object.assign({ id: rid(), page: pid, at: now(), dev: dv.id, devName: dv.name, title: String(title || ""), body: String(body || ""), size: String(body || "").length + String(title || "").length, closed: false }, extra || {}); }
  /** Record the page as it is now (coalesced). prev: {title, body} before this edit (baseline for a page without history). */
  function record(pid, prev, o = {}) {
    return queue(pid, async () => {
      const p = DX.page(pid); if (!p || p.otype) return null;
      const title = p.title || "", body = p.body || "";
      if (body.length > W.cfg.maxBody) return null;
      let last = await newest(pid);
      if (!last && prev && (prev.body || prev.title) && (prev.body !== body || prev.title !== title)) { last = shot(pid, prev.title, prev.body, { closed: true, at: Math.min(now() - 1, Number(prev.at) || now() - 1), label: "before" }); await put(last); }
      if (last && last.title === title && last.body === body) return last;
      const label = pendingLabel.get(pid); pendingLabel.delete(pid);
      if (last && !last.closed && !o.force && !label && last.dev === DX.device().id && now() - last.at < W.cfg.coalesceMs) {
        Object.assign(last, { title, body, size: body.length + title.length, at: now() }); await put(last); W.stats.coalesced++; return last;
      }
      if (last && !last.closed) { last.closed = true; await put(last); }
      const v = shot(pid, title, body, label ? { label: label.label, from: label.from } : null);
      if (o.closed) v.closed = true;
      await put(v); latest.set(pid, v); W.stats.recorded++;
      await prune(pid);
      return v;
    });
  }
  /** Close the newest snapshot of a page: the next edit starts a new version; a closed version may be uploaded. */
  function close(pid) {
    return queue(pid, async () => {
      const l = await newest(pid); if (!l || l.closed) return l;
      l.closed = true; await put(l); setTimeout(() => upload(pid).catch(() => {}), W.test.uploadDelay ?? 400); return l;
    });
  }
  /** Thin a page's versions: the newest keepMin always stay; past maxPerPage or maxAgeDays they go; older than a week, one a day stays. */
  async function prune(pid) {
    const rows = await byPage(pid); const t = now(); const drop = []; const days = new Set();
    rows.forEach((v, i) => {
      if (i < W.cfg.keepMin || v.keep) return; // a version marked Keep stays (the store's size budget, pruneAll, still applies)
      if (i >= W.cfg.maxPerPage || t - v.at > W.cfg.maxAgeDays * 864e5) { drop.push(v.id); return; }
      if (t - v.at > 7 * 864e5) { const d = new Date(v.at).toDateString(); if (days.has(d)) drop.push(v.id); else days.add(d); }
    });
    if (drop.length) await del(drop);
  }
  /** Keep the whole version store under its size budget by dropping the oldest versions first (every page keeps its newest). @returns {Promise<number>} versions dropped */
  async function pruneAll() {
    const rows = (await allMeta()).sort((a, b) => a.at - b.at); let total = rows.reduce((n, v) => n + (v.size || 0), 0);
    const newestOf = new Map(); rows.forEach(v => newestOf.set(v.page, v.id)); const drop = [];
    for (const v of rows) { if (total <= W.cfg.maxBytes) break; if (newestOf.get(v.page) === v.id) continue; drop.push(v.id); total -= v.size || 0; }
    if (drop.length) await del(drop);
    return drop.length;
  }
  W.pruneAll = pruneAll;

  const SKIP = ["remote", "sync", "load", "restore", "sandbox", "migrate"];
  Store.on("change", cs => {
    if (Store.from(cs, ...SKIP)) return;
    cs.ops.forEach(op => {
      if (op.coll !== "pages" || op.kind !== "put" || !op.rec || op.rec.otype) return;
      const os = op.origins || cs.origins || []; if (SKIP.some(o => os.includes(o))) return;
      let f; try { f = op.fields; } catch (e) { f = null; }
      if (f && !f.includes("body") && !f.includes("title")) return;
      let prev = null; if (op.prev) { try { const o = JSON.parse(op.prev); prev = { title: o.title || "", body: o.body || "", at: o.updatedAt }; } catch (e) { prev = null; } }
      if (prev && prev.title === (op.rec.title || "") && prev.body === (op.rec.body || "")) return;
      record(op.id, prev);
    });
  }, Store.PRIO.OBSERVE);
  let openPid = null;
  AFTER.push(() => { const pid = DX.pageIdNow(); if (openPid && openPid !== pid) close(openPid); openPid = pid; });
  const closeOpen = () => { if (openPid) close(openPid); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") closeOpen(); });
  window.addEventListener("pagehide", closeOpen);
  setTimeout(() => { pruneAll().catch(() => {}); }, 20000);

  /* ---------- synced history (server blob store) ---------- */
  const lastUp = new Map();
  /** Add a page's newest closed local version to its synced history (page.hist, its body stored on the sync server) when a server is set up and that version is not there yet. @returns {Promise<object|null>} */
  async function upload(pid, force) {
    const srv = await DX.server(); const p = DX.page(pid); if (!srv || !p || p.deletedAt || !window.ServerFeatures || !ServerFeatures.blobBody) return null;
    const l = await newest(pid); if (!l || !l.closed || l.remote) return null;
    const hist = Array.isArray(p.hist) ? p.hist : [];
    if (hist.some(h => h && h.id === l.id)) return null;
    if (!force && now() - (lastUp.get(pid) || 0) < W.cfg.uploadEveryMs && !W.test.alwaysUpload) return null;
    const json = JSON.stringify({ v: 1, page: pid, title: l.title, body: l.body, at: l.at, dev: l.dev, devName: l.devName, label: l.label || null });
    const up = await ServerFeatures.blobBody(new Blob([json], { type: "application/json" })); if (!up) return null; // encryption on but locked
    const r = await fetch(srv.base + "/v1/attachments/blobs/" + up.hash, { method: "PUT", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/octet-stream" }, body: up.body });
    if (!r.ok) { W.lastErr = "HTTP " + r.status; return null; }
    lastUp.set(pid, now());
    const cur = DX.page(pid); if (!cur) return null;
    const ent = { id: l.id, at: l.at, dev: l.dev, devName: String(l.devName || "").slice(0, 80), blob: up.hash, size: up.body.size || json.length };
    if (up.enc) ent.enc = up.enc;
    const list = (Array.isArray(cur.hist) ? cur.hist : []).filter(h => h && h.id !== l.id).concat([ent]).sort((a, b) => a.at - b.at).slice(-W.cfg.syncKeep);
    DX.AFP().update(pid, { hist: list });
    W.stats.uploaded++; return ent;
  }
  /** A synced entry → the snapshot (fetched and opened once, then cached locally). */
  async function fetchRemote(pid, h) {
    const have = await getV(h.id); if (have) return have;
    const srv = await DX.server(); if (!srv) throw new Error(IT("hist.noServer", "This version is stored on your sync server, which isn't set up on this device."));
    const r = await fetch(srv.base + "/v1/attachments/blobs/" + h.blob, { headers: { Authorization: "Bearer " + srv.token } });
    if (!r.ok) throw new Error(IT("hist.fetchErr", "The sync server doesn't have this version any more."));
    const raw = await r.blob();
    const f = await ServerFeatures.blobFile({ blob: h.blob, blobEnc: h.enc || undefined, name: "version", size: Math.max(Number(h.size) || 0, raw.size) }, raw);
    const o = SafeJSON.or(await f.text(), null, { maxDepth: 64 });
    if (!o || o.page !== pid) throw new Error(IT("hist.fetchErr", "The sync server doesn't have this version any more."));
    const v = { id: h.id, page: pid, at: Number(o.at) || h.at, dev: String(o.dev || h.dev || ""), devName: String(o.devName || h.devName || ""), title: String(o.title || ""), body: String(o.body || ""), size: String(o.body || "").length, closed: true, remote: true, label: o.label || undefined };
    await put(v); return v;
  }
  /** Every version of a page: local snapshots and the synced list (newest first; synced-only ones carry `remote`). */
  async function list(pid) {
    const loc = await byPage(pid); const p = DX.page(pid); const ids = new Set(loc.map(v => v.id));
    const rem = (p && Array.isArray(p.hist) ? p.hist : []).filter(h => h && h.id && !ids.has(h.id)).map(h => ({ id: h.id, page: pid, at: h.at, dev: h.dev, devName: h.devName, remote: true, stub: h }));
    const synced = new Set((p && Array.isArray(p.hist) ? p.hist : []).map(h => h && h.id));
    return loc.map(v => Object.assign({}, v, { synced: synced.has(v.id) })).concat(rem).sort((a, b) => b.at - a.at);
  }
  async function full(pid, v) { if (v && v.stub) return fetchRemote(pid, v.stub); return v && v.body != null ? v : getV(v && v.id); }


  /* ---------- restore ---------- */
  async function restore(pid, vid) {
    const p = DX.page(pid); if (!p || p.locked || p.deletedAt) return false;
    const rows = await list(pid); const v = await full(pid, rows.find(r => r.id === vid)); if (!v) return false;
    await record(pid, null, { force: true }); await close(pid);
    pendingLabel.set(pid, { label: "restored", from: v.at });
    DX.AFP().update(pid, { title: v.title, body: v.body });
    await (chain.get(pid) || Promise.resolve()); await record(pid, null); await close(pid);
    W.restored = (W.restored || 0) + 1;
    return true;
  }

  /* ---------- UI (js/notes/docs-history-ui.js, the Lazy group "history": Features → Page history, featDocsHistory) ----------
     Recording, pruning, the synced history and restore stay here, so versions are kept while the switch is off; the history
     browser (dialog, diff) loads on first use. The More menu entry keeps its place and hides while the group is off. */
  Lazy.group("history", { files: ["js/notes/docs-history-ui.js"], key: "featDocsHistory", kb: 12, area: "notes", tools: ["affine", "anytype", "plane"],
    label: () => LX("lzf.hist", "Page history"), help: () => LX("lzf.histH", "Browse, compare and restore earlier versions of a page. Versions are still saved while this is off.") });
  /** Open a page's version history (loads the history browser first; js/notes/docs-history-ui.js replaces this). @param {string} pid */
  const open = pid => Lazy.use("history", () => W.open(pid));
  Lazy.act("history", "dxh-open");
  AFP.moreItems.push((p, b) => (Lazy.on("history") ? b("dxh-open", "history", IT("hist.menu", "Version history")) : ""));
  return Object.assign(W, { list, get: getV, full, record, close, restore, open, upload, fetchRemote, newest, put, del });
})();
const DXH = DocsHistory;
