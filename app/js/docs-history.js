/* Version history for document pages (prefix dxh; FULL-AFFINE 149, FULL-PLANE 78, FULL-ANYTYPE 107). Clean-room from the
 * auditors' specs: automatic snapshots of each page while it is edited, a history list with time and device, a block-level
 * diff, and restore (which is itself a new version, so nothing is lost).
 *
 * Snapshots (local, IndexedDB database "trellis-dochist", store "v"; an in-memory map where IndexedDB is unavailable):
 *   {id, page, at, dev, devName, title, body, size, closed, label?, remote?}
 *   - a local edit of a page's title or body (a Store "change" op on "pages" whose origins hold none of remote / sync / load /
 *     restore / sandbox) updates this device's newest open snapshot of the page when it is younger than cfg.coalesceMs
 *     (5 minutes), else adds a new one. The first edit of a page with no history also keeps the text before it.
 *   - leaving the page (route change), hiding the tab and restoring close the newest snapshot: the next edit starts a new one.
 *   - retention per page: at most cfg.maxPerPage (100), none older than cfg.maxAgeDays (90) except the newest cfg.keepMin (5);
 *     after 7 days one snapshot per day. All pages together: at most cfg.maxBytes (40 MB) of text, oldest first.
 * Synced history (when a Trellis Sync server is set up): a closed snapshot, at most one per cfg.uploadEveryMs (30 minutes)
 *   per page, is uploaded to the server's blob store (PUT /v1/attachments/blobs/<sha256>: sealed with the sync key when sync
 *   encryption is on, js/wave10-data.js blobBody) and listed on the page record as `page.hist` = [{id, at, dev, devName, blob,
 *   enc?, size}] (newest cfg.syncKeep = 20; an "id" array merged per item, lib/crdt-fields.js). Other devices list those
 *   entries and fetch the blob when one is opened. The server's per-namespace blob quota bounds the space.
 * Restore: the current text is kept as a closed snapshot, then title and body are written as a new local edit (Store.put stamps
 *   it now, so it merges like any edit: the restore wins over older concurrent text, block by block) and recorded as a new
 *   snapshot labelled "Restored from …".
 * UI: page More menu → "Version history" (modal): versions by time with device, "Changes in this version" or "Compared with
 *   the current text" (block diff: added blocks green, removed red), Restore (second click confirms).
 * API: DXH = {list(pid), get(vid), close(pid), record(pid), restore(pid, vid), open(pid), diff(oldMd, newMd), blocks(md),
 *   upload(pid), cfg, test}. Tests: test/docs-history.smoke.js (DXH-xx). */
"use strict";
const DocsHistory = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { cfg: { coalesceMs: 5 * 60e3, maxPerPage: 100, maxAgeDays: 90, keepMin: 5, maxBytes: 40 * 1024 * 1024, uploadEveryMs: 30 * 60e3, syncKeep: 20, maxBody: 2 * 1024 * 1024 }, test: {}, stats: { recorded: 0, coalesced: 0, uploaded: 0 } };
  const now = () => Date.now();
  const rid = () => { try { return TrellisIds.newId(); } catch (e) { return "v" + now().toString(36) + Math.random().toString(36).slice(2, 8); } };

  /* ---------- storage ---------- */
  let dbP = null; const mem = new Map();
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
  const tx = (d, mode, fn) => new Promise((res, rej) => { const t = d.transaction("v", mode); const st = t.objectStore("v"); let out; Promise.resolve(fn(st)).then(v => { out = v; }); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function put(v) { const d = await db(); if (!d) { mem.set(v.id, v); return; } await tx(d, "readwrite", st => { st.put(v); }); }
  async function del(ids) { const d = await db(); if (!d) { ids.forEach(i => mem.delete(i)); return; } await tx(d, "readwrite", st => { ids.forEach(i => st.delete(i)); }); }
  async function byPage(pid) {
    const d = await db(); let rows;
    if (!d) rows = [...mem.values()].filter(v => v.page === pid);
    else rows = await tx(d, "readonly", st => req(st.index("page").getAll(pid)));
    return (rows || []).sort((a, b) => b.at - a.at);
  }
  async function getV(id) { const d = await db(); if (!d) return mem.get(id) || null; return (await tx(d, "readonly", st => req(st.get(id)))) || null; }
  async function allMeta() { const d = await db(); if (!d) return [...mem.values()]; return (await tx(d, "readonly", st => req(st.getAll()))) || []; }

  /* ---------- recording ---------- */
  const latest = new Map(); // pid → newest local snapshot (cache)
  const chain = new Map(); // pid → promise (serialises writes per page)
  const queue = (pid, fn) => { const p = (chain.get(pid) || Promise.resolve()).then(fn).catch(e => console.error(e)); chain.set(pid, p); return p; };
  const pendingLabel = new Map();
  async function newest(pid) { if (latest.has(pid)) return latest.get(pid); const l = (await byPage(pid)).find(v => !v.remote) || null; latest.set(pid, l); return l; }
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
  async function prune(pid) {
    const rows = await byPage(pid); const t = now(); const drop = []; const days = new Set();
    rows.forEach((v, i) => {
      if (i < W.cfg.keepMin) return;
      if (i >= W.cfg.maxPerPage || t - v.at > W.cfg.maxAgeDays * 864e5) { drop.push(v.id); return; }
      if (t - v.at > 7 * 864e5) { const d = new Date(v.at).toDateString(); if (days.has(d)) drop.push(v.id); else days.add(d); }
    });
    if (drop.length) await del(drop);
  }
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
  async function upload(pid, force) {
    const srv = await DX.server(); const p = DX.page(pid); if (!srv || !p || p.deletedAt || !window.W10D || !W10D.blobBody) return null;
    const l = await newest(pid); if (!l || !l.closed || l.remote) return null;
    const hist = Array.isArray(p.hist) ? p.hist : [];
    if (hist.some(h => h && h.id === l.id)) return null;
    if (!force && now() - (lastUp.get(pid) || 0) < W.cfg.uploadEveryMs && !W.test.alwaysUpload) return null;
    const json = JSON.stringify({ v: 1, page: pid, title: l.title, body: l.body, at: l.at, dev: l.dev, devName: l.devName, label: l.label || null });
    const up = await W10D.blobBody(new Blob([json], { type: "application/json" })); if (!up) return null; // encryption on but locked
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
    const f = await W10D.blobFile({ blob: h.blob, blobEnc: h.enc || undefined, name: "version", size: Math.max(Number(h.size) || 0, raw.size) }, raw);
    const o = JSON.parse(await f.text());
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

  /* ---------- diff ---------- */
  /** Markdown → top-level blocks (the editor's own block parser; blank-line split without it). */
  function blocks(md) {
    const src = String(md || "").replace(/\r\n?/g, "\n");
    if (window.AFE && AFE.parse) { const L = src.split("\n"); try { return AFE.parse(src).map(b => L.slice(b.a, b.b).join("\n").trim()).filter(Boolean); } catch (e) { /* fall through */ } }
    return src.split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  }
  /** Block-level diff (longest common subsequence): [{op: "same"|"add"|"del", md}], in reading order. */
  function diff(a, b) {
    const x = blocks(a), y = blocks(b); const n = x.length, m = y.length;
    if (n * m > 4e6) return x.map(md => ({ op: "del", md })).concat(y.map(md => ({ op: "add", md })));
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (x[i] === y[j]) { out.push({ op: "same", md: x[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: "del", md: x[i++] }); else out.push({ op: "add", md: y[j++] }); }
    while (i < n) out.push({ op: "del", md: x[i++] }); while (j < m) out.push({ op: "add", md: y[j++] });
    return out;
  }
  const render = md => { try { const h = window.AFE && AFE.renderHTML ? AFE.renderHTML(md) : `<p>${esc(md)}</p>`; return window.DOMPurify ? DOMPurify.sanitize(h) : h; } catch (e) { return `<p>${esc(md)}</p>`; } };
  function diffHTML(a, b, titleA, titleB) {
    const d = diff(a, b); const adds = d.filter(x => x.op === "add").length, dels = d.filter(x => x.op === "del").length;
    const head = titleA !== titleB ? `<div class="dxh-blk dxh-del"><span class="dxh-tag">${esc(IT("hist.title", "Title"))}</span> ${esc(titleA || "")}</div><div class="dxh-blk dxh-add"><span class="dxh-tag">${esc(IT("hist.title", "Title"))}</span> ${esc(titleB || "")}</div>` : "";
    const sum = `<p class="muted dxh-sum">${esc(IT("hist.sum", "{adds, plural, one {# block added} other {# blocks added}}, {dels, plural, one {# removed} other {# removed}}", { adds, dels }))}</p>`;
    return sum + head + (d.length ? d.map(x => `<div class="dxh-blk dxh-${x.op}"${x.op === "same" ? "" : ` data-op="${x.op}"`}>${x.op === "add" ? `<span class="dxh-sr">${esc(IT("hist.added", "Added"))}: </span>` : x.op === "del" ? `<span class="dxh-sr">${esc(IT("hist.removed", "Removed"))}: </span>` : ""}${render(x.md)}</div>`).join("") : `<p class="muted">${esc(IT("hist.empty", "Empty page"))}</p>`);
  }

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

  /* ---------- UI ---------- */
  const UI = { pid: null, rows: [], sel: null, mode: "prev", confirm: false };
  const labelOf = v => (v.label === "restored" ? IT("hist.restoredFrom", "Restored from {when}", { when: DX.fmtWhenTs(v.from) }) : v.label === "before" ? IT("hist.before", "Before the first edit") : "");
  function listHTML() {
    const me = DX.device().id; let day = "";
    return UI.rows.map((v, i) => {
      const d = new Date(v.at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const dh = d !== day ? `<div class="dxh-day">${esc(d)}</div>` : ""; day = d;
      const t = new Date(v.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      return dh + `<button type="button" class="dxh-v ${UI.sel === v.id ? "on" : ""}" data-act="dxh-pick" data-v="${esc(v.id)}" aria-pressed="${UI.sel === v.id}"><b>${esc(t)}</b>${i === 0 ? ` <span class="chip">${esc(IT("hist.latest", "Latest"))}</span>` : ""}<span class="muted dxh-dev">${esc(v.dev === me ? IT("hist.thisDev", "{name} (this device)", { name: v.devName || "" }) : v.devName || IT("hist.otherDev", "Another device"))}${v.remote || v.synced ? " · ☁" : ""}</span>${labelOf(v) ? `<span class="muted dxh-dev">${esc(labelOf(v))}</span>` : ""}</button>`;
    }).join("") || `<p class="muted">${esc(IT("hist.none", "No versions yet. Versions are saved as you edit the page."))}</p>`;
  }
  async function paneHTML() {
    const i = UI.rows.findIndex(r => r.id === UI.sel); if (i < 0) return "";
    let v, base; try { v = await full(UI.pid, UI.rows[i]); } catch (e) { return `<p class="afa-err" role="alert">${esc(e.message)}</p>`; }
    const p = DX.page(UI.pid) || {};
    if (UI.mode === "now") base = { title: v.title, body: v.body, to: { title: p.title || "", body: p.body || "" } };
    else { let pv = null; try { pv = UI.rows[i + 1] ? await full(UI.pid, UI.rows[i + 1]) : null; } catch (e) { pv = null; } base = { title: pv ? pv.title : "", body: pv ? pv.body : "", to: v }; }
    return diffHTML(base.body, base.to.body, base.title, base.to.title);
  }
  async function draw() {
    const box = $1("#modalWrap .dxh"); if (!box) return;
    $1(".dxh-list", box).innerHTML = listHTML();
    const pane = $1(".dxh-diff", box); pane.innerHTML = `<p class="muted">${esc(IT("hist.loading", "Loading…"))}</p>`;
    pane.innerHTML = await paneHTML();
    const p = DX.page(UI.pid); const rb = $1('[data-act="dxh-restore"]', box);
    if (rb) { rb.disabled = !UI.sel || !p || p.locked || !!p.deletedAt || UI.rows[0] && UI.rows[0].id === UI.sel && UI.rows[0].body === p.body; rb.textContent = UI.confirm ? IT("hist.confirm", "Confirm restore") : IT("hist.restore", "Restore this version"); }
  }
  async function open(pid) {
    const p = DX.page(pid); if (!p) return;
    await record(pid, null); // the current text is a version too
    UI.pid = pid; UI.rows = await list(pid); UI.sel = UI.rows[0] ? UI.rows[0].id : null; UI.mode = "prev"; UI.confirm = false;
    openModal(`<div class="dxh"><h2>${esc(IT("hist.titleOf", "Version history: {title}", { title: DX.titleOf(p) }))}</h2>
      <p class="sub">${esc(IT("hist.sub", "Saved automatically as you edit (at most one version every few minutes, and when you leave the page). Restoring keeps every version."))}</p>
      <div class="dxh-grid"><nav class="dxh-list" aria-label="${esc(IT("hist.versions", "Versions"))}"></nav><section class="dxh-main"><div class="seg dxh-mode" role="group"><button type="button" class="${UI.mode === "prev" ? "on" : ""}" data-act="dxh-mode" data-v="prev">${esc(IT("hist.modePrev", "Changes in this version"))}</button><button type="button" data-act="dxh-mode" data-v="now">${esc(IT("hist.modeNow", "Compared with now"))}</button></div><div class="dxh-diff" aria-live="polite"></div></section></div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button><button type="button" class="btn primary" data-act="dxh-restore">${esc(IT("hist.restore", "Restore this version"))}</button></div></div>`);
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("dxh-modal");
    await draw();
  }
  ACT["dxh-open"] = (el, e, c) => { const pid = (c && c.v) || DX.pageIdNow(); closeModal(); open(pid); };
  ACT["dxh-pick"] = (el, e, c) => { UI.sel = c.v; UI.confirm = false; draw(); };
  ACT["dxh-mode"] = (el, e, c) => { UI.mode = c.v; $all("#modalWrap .dxh-mode button").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); draw(); };
  ACT["dxh-restore"] = async () => {
    if (!UI.sel) return;
    if (!UI.confirm) { UI.confirm = true; draw(); return; }
    UI.confirm = false; const ok = await restore(UI.pid, UI.sel);
    if (ok) { toast(IT("hist.restored", "Restored the version. The text before it is kept in the history.")); UI.rows = await list(UI.pid); UI.sel = UI.rows[0] && UI.rows[0].id; draw(); }
  };
  AFP.moreItems.push((p, b) => b("dxh-open", "history", IT("hist.menu", "Version history")));

  addStyle(`
  .modal.dxh-modal{max-width:min(980px,96vw);width:96vw}
  .dxh-grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:12px;min-height:320px;max-height:62vh}
  .dxh-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px;border-right:1px solid var(--line);padding-right:8px}
  .dxh-day{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:8px 0 2px}
  .dxh-v{display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:6px 8px;border-radius:6px}
  .dxh-v:hover{background:var(--surface-2)} .dxh-v.on{background:var(--accent-soft)}
  .dxh-dev{font-size:12px}
  .dxh-main{display:flex;flex-direction:column;gap:8px;min-width:0}
  .dxh-diff{overflow:auto;min-width:0;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--surface)}
  .dxh-blk{padding:2px 8px;border-left:3px solid transparent;margin:2px 0;border-radius:3px;overflow-x:auto}
  .dxh-blk>*:first-child{margin-top:0}.dxh-blk>*:last-child{margin-bottom:0}
  .dxh-same{color:var(--muted)}
  .dxh-add{background:color-mix(in srgb,var(--ok) 14%,transparent);border-left-color:var(--ok)}
  .dxh-del{background:color-mix(in srgb,var(--p1) 12%,transparent);border-left-color:var(--p1);text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--p1) 60%,transparent)}
  .dxh-tag{font-size:11px;text-transform:uppercase;color:var(--muted)}
  .dxh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .dxh-sum{margin:0 0 6px;font-size:12px}
  @media (max-width:640px){.dxh-grid{grid-template-columns:minmax(0,1fr);max-height:none}.dxh-list{border-right:0;border-bottom:1px solid var(--line);max-height:180px;padding:0 0 6px}}
  `);
  return Object.assign(W, { list, get: getV, record, close, restore, open, diff, blocks, upload, fetchRemote, newest });
})();
const DXH = DocsHistory;
