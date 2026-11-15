/* Vendored from the Trellis app (js/sync.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis sync layer — shared by the artifact and the native/PWA builds.
 *
 * Snapshot: {format:"trellis-sync", version:1, deviceId, deviceName, savedAt, tasks:{id:task}, projects:{id:project},
 *            tombstones:{id: purgedAt}, settings:{<syncable subset>}, settingsMeta:{key: changedAt}, settingsTombstones:{key:{itemId: ts}}}
 * Merge (pure, see mergeSnapshots):
 *   - tasks/projects per id: newest operation time max(updatedAt, deletedAt) wins; on a tie a soft-delete wins, then a
 *     deterministic content comparison (so every device converges on the same winner).
 *   - purged records travel as tombstones for 90 days; a tombstone removes any copy whose operation time is not newer.
 *   - settings arrays/maps merge per item id (contexts by name, tagColors by tag); a changed item comes from the side whose
 *     setting changed most recently (settingsMeta); items removed on a device travel as settingsTombstones.
 *   - log / metrics merge by date key keeping the larger counts.
 * File layout (Drive / WebDAV / folder): folder "Trellis Sync" with one file per device, trellis-sync-<deviceId>.json.
 *   A sync: list → read every device's file (including our own previous one) → merge into local → write our own file.
 * Providers (registerSyncProvider) decide where snapshots live. A "files" provider uses runFileSync with a transport
 *   {list() → [{id,name,modifiedTime}], read(id) → text, write(name, text, prevId?) → newId, remove(id)}.
 *   A "server" provider (e.g. Trellis Sync Server) pulls, merges and pushes itself and resolves {merged | remoteSnapshot, stats}.
 */
"use strict";
const TrellisSync = (() => {
  const FORMAT = "trellis-sync", VERSION = 1;
  const SYNC_KEYS = ["contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log"];
  const DATE_KEYS = { log: true, metrics: true };
  const TTL = 90 * 864e5;
  const FOLDER = "Trellis Sync", PREFIX = "trellis-sync-";
  const fileName = id => `${PREFIX}${id}.json`;
  const isSyncFile = n => typeof n === "string" && /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
  const deviceOfFile = n => (isSyncFile(n) ? n.slice(PREFIX.length, -5) : null);
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const J = o => JSON.stringify(o === undefined ? null : o);
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);

  /* ---------- settings items ---------- */
  function itemsOf(key, val) {
    const m = new Map();
    if (Array.isArray(val)) val.forEach(x => { if (typeof x === "string") m.set(x, x); else if (x && x.id != null) m.set(String(x.id), x); });
    else if (val && typeof val === "object") Object.keys(val).forEach(k => m.set(k, val[k]));
    return m;
  }
  const isMapKey = (key, val) => !Array.isArray(val) && val && typeof val === "object";
  function rebuild(key, sample, ordered) {
    if (isMapKey(key, sample)) { const o = {}; ordered.forEach(([k, v]) => { o[k] = v; }); return o; }
    return ordered.map(([, v]) => v);
  }
  function mergeMax(x, y, preferY) {
    if (typeof x === "number" && typeof y === "number") return Math.max(x, y);
    if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
      const o = {}; new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { o[k] = k in x && k in y ? mergeMax(x[k], y[k], preferY) : k in x ? clone(x[k]) : clone(y[k]); });
      return o;
    }
    if (x === undefined) return clone(y); if (y === undefined) return clone(x);
    return clone(preferY ? y : x);
  }

  /* ---------- snapshot building (pure) ---------- */
  /** state {tasks, projects, settings}; meta {deviceId, deviceName, tombstones, settingsTrack, settingsTombstones}. Returns {snapshot, meta}. */
  function buildSnapshotFrom(state, meta = {}, now = Date.now()) {
    const st = state.settings || {}; const track = Object.assign({}, meta.settingsTrack || {}); const stombs = clone(meta.settingsTombstones || {}) || {};
    const settings = {}, settingsMeta = {};
    SYNC_KEYS.forEach(k => {
      if (st[k] === undefined) return;
      settings[k] = clone(st[k]);
      const h = J(st[k]); const tr = track[k]; const ids = [...itemsOf(k, st[k]).keys()];
      let stamp;
      if (!tr) stamp = 1; // never synced from this device: treat as old so established data elsewhere wins conflicts
      else if (tr.hash !== h) {
        stamp = now;
        if (!DATE_KEYS[k]) { const cur = new Set(ids); (tr.ids || []).forEach(id => { if (!cur.has(id)) { stombs[k] = stombs[k] || {}; stombs[k][id] = now; } }); }
      } else stamp = tr.stamp || 1;
      if (stombs[k]) ids.forEach(id => { if (stombs[k][id] && stombs[k][id] < stamp) delete stombs[k][id]; });
      settingsMeta[k] = stamp; track[k] = { hash: h, stamp, ids };
    });
    const tombstones = {}; Object.entries(meta.tombstones || {}).forEach(([id, ts]) => { if (now - ts <= TTL) tombstones[id] = ts; });
    pruneSettingsTombs(stombs, now);
    const snapshot = { format: FORMAT, version: VERSION, deviceId: meta.deviceId || "unknown", deviceName: meta.deviceName || "", savedAt: now,
      tasks: clone(state.tasks || {}), projects: clone(state.projects || {}), tombstones, settings, settingsMeta, settingsTombstones: stombs };
    return { snapshot, meta: Object.assign({}, meta, { settingsTrack: track, settingsTombstones: stombs, tombstones }) };
  }
  function pruneSettingsTombs(stombs, now) { Object.keys(stombs).forEach(k => { Object.keys(stombs[k] || {}).forEach(id => { if (now - stombs[k][id] > TTL) delete stombs[k][id]; }); if (!Object.keys(stombs[k] || {}).length) delete stombs[k]; }); }
  /** After applying a merged snapshot locally, remember its settings so the next build doesn't mistake them for local edits. */
  function trackAfterApply(meta, merged) {
    const track = Object.assign({}, meta.settingsTrack || {});
    SYNC_KEYS.forEach(k => { if (merged.settings && merged.settings[k] !== undefined) track[k] = { hash: J(merged.settings[k]), stamp: (merged.settingsMeta || {})[k] || 1, ids: [...itemsOf(k, merged.settings[k]).keys()] }; });
    return Object.assign({}, meta, { settingsTrack: track, settingsTombstones: clone(merged.settingsTombstones || {}), tombstones: clone(merged.tombstones || {}) });
  }

  /* ---------- merge (pure) ---------- */
  const opTime = r => Math.max(num(r.updatedAt), num(r.deletedAt), num(r.createdAt));
  function pick(x, y) {
    if (!x) return y; if (!y) return x;
    const ox = opTime(x), oy = opTime(y);
    if (ox !== oy) return ox > oy ? x : y;
    const dx = !!x.deletedAt, dy = !!y.deletedAt;
    if (dx !== dy) return dx ? x : y;
    return J(x) >= J(y) ? x : y;
  }
  function validSnapshot(s) { return !!s && typeof s === "object" && s.format === FORMAT && typeof s.version === "number" && s.version <= VERSION && s.tasks && typeof s.tasks === "object"; }
  function parseSnapshot(text) {
    let s; try { s = typeof text === "string" ? JSON.parse(text) : text; } catch (e) { throw { code: "bad_file", message: "Not valid JSON" }; }
    if (!validSnapshot(s)) throw { code: "bad_file", message: s && s.format === FORMAT ? "Made by a newer version of Trellis" : "Not a Trellis sync file" };
    return Object.assign({ projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, s);
  }
  /** Merge snapshot b into a. opts {now, since}: since = last successful sync on this device (counts true conflicts). Stats are relative to a. */
  function mergeSnapshots(a, b, opts = {}) {
    const now = opts.now || Date.now(); const since = opts.since;
    a = Object.assign({ tasks: {}, projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, a || {});
    b = Object.assign({ tasks: {}, projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, b || {});
    const out = { format: FORMAT, version: VERSION, deviceId: a.deviceId || b.deviceId, deviceName: a.deviceName || "", savedAt: Math.max(num(a.savedAt), num(b.savedAt)),
      tasks: {}, projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} };
    const stats = { added: 0, updated: 0, removed: 0, conflicts: 0, conflictIds: [] };
    [a.tombstones, b.tombstones].forEach(tb => Object.entries(tb || {}).forEach(([id, ts]) => { if (now - ts <= TTL) out.tombstones[id] = Math.max(out.tombstones[id] || 0, ts); }));
    ["tasks", "projects"].forEach(col => {
      const A = a[col] || {}, B = b[col] || {};
      new Set([...Object.keys(A), ...Object.keys(B)]).forEach(id => {
        const x = A[id], y = B[id]; const w = pick(x, y);
        const tomb = out.tombstones[id];
        const keep = !(tomb && tomb >= opTime(w));
        if (x && y && J(x) !== J(y) && since != null && num(x.updatedAt) > since && num(y.updatedAt) > since) { stats.conflicts++; stats.conflictIds.push(id); }
        if (keep) {
          out[col][id] = clone(w);
          if (col === "tasks") { if (!x) stats.added++; else if (w === y && J(x) !== J(y)) stats.updated++; }
        } else if (x && col === "tasks") stats.removed++;
      });
    });
    // settings
    const keys = new Set([...Object.keys(a.settings || {}), ...Object.keys(b.settings || {})].filter(k => SYNC_KEYS.includes(k)));
    keys.forEach(k => {
      const va = a.settings[k], vb = b.settings[k]; const sa = num(a.settingsMeta[k]), sb = num(b.settingsMeta[k]);
      out.settingsMeta[k] = Math.max(sa, sb);
      if (va === undefined) { out.settings[k] = clone(vb); return; }
      if (vb === undefined) { out.settings[k] = clone(va); return; }
      if (DATE_KEYS[k]) { out.settings[k] = mergeMax(va, vb, sb > sa); return; }
      const tombs = {}; [a.settingsTombstones[k], b.settingsTombstones[k]].forEach(t => Object.entries(t || {}).forEach(([id, ts]) => { tombs[id] = Math.max(tombs[id] || 0, ts); }));
      const ia = itemsOf(k, va), ib = itemsOf(k, vb); const bFirst = sb > sa;
      const order = bFirst ? [...ib.keys(), ...[...ia.keys()].filter(id => !ib.has(id))] : [...ia.keys(), ...[...ib.keys()].filter(id => !ia.has(id))];
      const res = [];
      order.forEach(id => {
        const x = ia.get(id), y = ib.get(id); let w, ts;
        if (ia.has(id) && ib.has(id)) {
          const ux = x && typeof x === "object" ? num(x.updatedAt) : 0, uy = y && typeof y === "object" ? num(y.updatedAt) : 0;
          if (J(x) === J(y)) { w = x; ts = Math.max(ux || sa, uy || sb); }
          else if (ux || uy) { w = ux >= uy ? x : y; ts = Math.max(ux, uy); }
          else { w = bFirst ? y : x; ts = Math.max(sa, sb); }
        } else if (ia.has(id)) { w = x; ts = (x && typeof x === "object" && num(x.updatedAt)) || sa; }
        else { w = y; ts = (y && typeof y === "object" && num(y.updatedAt)) || sb; }
        if (tombs[id] && tombs[id] >= ts) return;
        res.push([id, clone(w)]);
      });
      out.settings[k] = rebuild(k, va, res);
      const kept = new Set(res.map(r => r[0])); const tk = {};
      Object.entries(tombs).forEach(([id, ts]) => { if (!kept.has(id) && now - ts <= TTL) tk[id] = ts; });
      if (Object.keys(tk).length) out.settingsTombstones[k] = tk;
    });
    return { snapshot: out, stats };
  }
  /** Stats of what changes locally when `merged` replaces `local`. */
  function diffStats(local, merged) {
    const s = { added: 0, updated: 0, removed: 0 };
    const A = (local && local.tasks) || {}, B = (merged && merged.tasks) || {};
    Object.keys(B).forEach(id => { if (!A[id]) s.added++; else if (J(A[id]) !== J(B[id])) s.updated++; });
    Object.keys(A).forEach(id => { if (!B[id]) s.removed++; });
    return s;
  }
  /** Pure: what to write locally so `state` matches `merged`. */
  function planApply(state, merged) {
    const plan = { putTasks: [], delTasks: [], putProjects: [], delProjects: [], settings: {} };
    const tb = merged.tombstones || {};
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"]].forEach(([col, put, del]) => {
      const L = state[col] || {}, M = merged[col] || {};
      Object.keys(M).forEach(id => { if (J(L[id]) !== J(M[id])) plan[put].push(clone(M[id])); });
      Object.keys(L).forEach(id => { if (!M[id]) plan[del].push([id, tb[id] || Date.now()]); });
    });
    SYNC_KEYS.forEach(k => { if (merged.settings && merged.settings[k] !== undefined && J((state.settings || {})[k]) !== J(merged.settings[k])) plan.settings[k] = clone(merged.settings[k]); });
    return plan;
  }

  /* ---------- file sync over any transport ---------- */
  async function runFileSync({ transport, local, deviceId, since, now = Date.now() }) {
    const listed = await transport.list();
    const files = (listed || []).filter(f => f && isSyncFile(f.name));
    const ownName = fileName(deviceId);
    const own = files.filter(f => f.name === ownName).sort((x, y) => String(y.modifiedTime || "").localeCompare(String(x.modifiedTime || "")));
    let merged = local; let conflicts = 0; const conflictIds = []; const devices = []; const skipped = [];
    for (const f of files) {
      let snap;
      try { snap = parseSnapshot(await transport.read(f.id)); }
      catch (e) { if (e && e.code === "bad_file") { skipped.push(f.name); continue; } throw e; }
      const r = mergeSnapshots(merged, snap, { now, since });
      merged = r.snapshot; conflicts += r.stats.conflicts; conflictIds.push(...r.stats.conflictIds);
      if (snap.deviceId !== deviceId) devices.push({ deviceId: snap.deviceId, deviceName: snap.deviceName || "", savedAt: snap.savedAt || null, modifiedTime: f.modifiedTime || null });
    }
    merged = Object.assign({}, merged, { deviceId, deviceName: local.deviceName || "", savedAt: now });
    const fileId = await transport.write(ownName, JSON.stringify(merged), own[0] ? own[0].id : undefined);
    for (const f of own.slice(1)) { if (f.id !== fileId) { try { await transport.remove(f.id); } catch (e) {} } }
    const byDev = new Map(); devices.forEach(d => { const p = byDev.get(d.deviceId); if (!p || num(d.savedAt) > num(p.savedAt)) byDev.set(d.deviceId, d); });
    return { merged, stats: Object.assign(diffStats(local, merged), { conflicts, conflictIds }), devices: [...byDev.values()], skipped, fileId };
  }

  /* ---------- transports ---------- */
  function MemoryTransport(opts = {}) {
    const files = opts.files || new Map(); let n = 0; let clock = opts.clock || (() => new Date().toISOString());
    return {
      kind: "memory", files,
      async list() { return [...files.values()].filter(f => !f.trashed).map(f => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime })); },
      async read(id) { const f = files.get(id); if (!f || f.trashed) throw { code: "tool_error", message: "File not found" }; return f.text; },
      async write(name, text, prevId) {
        const id = `m${Date.now().toString(36)}${++n}${Math.random().toString(36).slice(2, 5)}`;
        files.set(id, { id, name, text, modifiedTime: clock(), trashed: false });
        if (prevId && files.has(prevId)) files.get(prevId).trashed = true;
        return id;
      },
      async remove(id) { if (files.has(id)) files.get(id).trashed = true; },
    };
  }
  /* Google Drive through the claude.ai connector. update_file can't change content, so write = create a new file, then trash the old one. */
  function b64ToText(s) {
    const clean = String(s).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length < 4) return null;
    try {
      const bin = typeof atob === "function" ? atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "=")) : Buffer.from(clean, "base64").toString("binary");
      const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) { return null; }
  }
  function decodeContent(payload) {
    const strings = [];
    const walk = (v, d) => { if (d > 5 || v == null) return; if (typeof v === "string") strings.push(v); else if (Array.isArray(v)) v.forEach(x => walk(x, d + 1)); else if (typeof v === "object") Object.values(v).forEach(x => walk(x, d + 1)); };
    walk(payload, 0); strings.sort((x, y) => y.length - x.length);
    const isJson = s => { try { const o = JSON.parse(s); return o && typeof o === "object"; } catch (e) { return false; } };
    for (const s of strings) { if (isJson(s)) return s; const dec = b64ToText(s); if (dec != null && isJson(dec)) return dec; }
    if (payload && typeof payload === "object" && payload.format === FORMAT) return JSON.stringify(payload);
    for (const s of strings) { const dec = b64ToText(s); if (dec != null) return dec; }
    return strings[0] || "";
  }
  function extractFiles(payload) {
    if (!payload || typeof payload !== "object") return [];
    const arr = Array.isArray(payload) ? payload : payload.files || payload.items || payload.results || (payload.data && (payload.data.files || payload.data.items)) || [];
    return (Array.isArray(arr) ? arr : []).map(f => ({ id: f.id || f.fileId, name: f.title || f.name || "", modifiedTime: f.modifiedTime || f.modified_time || f.updatedTime || "", parentId: f.parentId || (Array.isArray(f.parents) ? f.parents[0] : null) })).filter(f => f.id);
  }
  function extractId(payload) {
    if (!payload) return null; if (typeof payload === "string") { const m = /"?id"?\s*[:=]\s*"?([A-Za-z0-9_-]{10,})/.exec(payload); return m ? m[1] : null; }
    return payload.id || payload.fileId || (payload.file && (payload.file.id || payload.file.fileId)) || (Array.isArray(payload.files) && payload.files[0] && payload.files[0].id) || null;
  }
  function DriveConnectorTransport(opts = {}) {
    const server = opts.server || "Google Drive"; const getMcp = opts.getMcp; const state = opts.state || {};
    async function call(tool, args) {
      const m = getMcp ? await getMcp() : null; if (!m) throw { code: "no_mcp" };
      const r = await m.callTool(server, tool, args);
      return r && typeof r === "object" && "payload" in r ? r.payload : r;
    }
    async function ensureFolder() {
      if (state.folderId !== undefined) return state.folderId;
      try {
        const found = extractFiles(await call("search_files", { query: `title = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, pageSize: 5, excludeContentSnippets: true }));
        if (found.length) return (state.folderId = found[0].id);
        const id = extractId(await call("create_file", { title: FOLDER, contentMimeType: "application/vnd.google-apps.folder" }));
        return (state.folderId = id || null);
      } catch (e) {
        if (e && e.code && e.code !== "tool_error" && e.code !== "bad_request") throw e; // auth / consent problems surface to the user
        return (state.folderId = null); // folders unsupported: keep files in the Drive root, still prefixed trellis-sync-
      }
    }
    return {
      kind: "gdrive", server, state,
      async list() { return extractFiles(await call("search_files", { query: "title contains 'trellis-sync-' and trashed = false", pageSize: 100, excludeContentSnippets: true, orderBy: "modifiedTime desc" })); },
      async read(id) { return decodeContent(await call("download_file_content", { fileId: id })); },
      async write(name, text, prevId) {
        const parentId = await ensureFolder();
        const args = { title: name, textContent: text, contentMimeType: "application/json", disableConversionToGoogleType: true };
        if (parentId) args.parentId = parentId;
        const id = extractId(await call("create_file", args));
        if (!id) throw { code: "tool_error", message: "Drive didn't return the new file's id." };
        if (prevId && prevId !== id) { try { await call("trash_file", { fileId: prevId }); } catch (e) {} }
        return id;
      },
      async remove(id) { await call("trash_file", { fileId: id }); },
    };
  }
  /* WebDAV for native/PWA builds (the artifact's CSP blocks it). id = absolute file URL. */
  function WebDavTransport(opts = {}) {
    const f = opts.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    let base = String(opts.url || "").replace(/\/+$/, "") + "/" + encodeURIComponent(opts.folder || FOLDER) + "/";
    const headers = extra => Object.assign({}, opts.username || opts.password ? { Authorization: "Basic " + (typeof btoa === "function" ? btoa(unescape(encodeURIComponent(`${opts.username || ""}:${opts.password || ""}`))) : Buffer.from(`${opts.username || ""}:${opts.password || ""}`).toString("base64")) } : {}, extra || {});
    const fail = r => { throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : r.status >= 500 ? "server_unavailable" : "tool_error", message: `WebDAV ${r.status}` }; };
    let ready = false;
    async function ensure() { if (ready) return; const r = await f(base, { method: "MKCOL", headers: headers() }); if (!(r.ok || r.status === 405 || r.status === 301)) { if (r.status === 401 || r.status === 403) fail(r); } ready = true; }
    return {
      kind: "webdav",
      async list() {
        await ensure();
        const r = await f(base, { method: "PROPFIND", headers: headers({ Depth: "1", "Content-Type": "application/xml" }), body: `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/></d:prop></d:propfind>` });
        if (!r.ok && r.status !== 207) fail(r);
        const xml = await r.text(); const out = [];
        xml.split(/<(?:[a-zA-Z]+:)?response[\s>]/).slice(1).forEach(chunk => {
          const href = (/<(?:[a-zA-Z]+:)?href>([^<]+)</.exec(chunk) || [])[1]; if (!href) return;
          const name = decodeURIComponent(href.replace(/\/+$/, "").split("/").pop());
          const mod = (/<(?:[a-zA-Z]+:)?getlastmodified>([^<]+)</.exec(chunk) || [])[1];
          if (isSyncFile(name)) out.push({ id: new URL(href, base).href, name, modifiedTime: mod ? new Date(mod).toISOString() : "" });
        });
        return out;
      },
      async read(id) { const r = await f(id, { headers: headers() }); if (!r.ok) fail(r); return r.text(); },
      async write(name, text) { await ensure(); const url = base + encodeURIComponent(name); const r = await f(url, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: text }); if (!r.ok) fail(r); return url; },
      async remove(id) { const r = await f(id, { method: "DELETE", headers: headers() }); if (!r.ok && r.status !== 404) fail(r); },
    };
  }
  /* Local/cloud folder (Syncthing, iCloud Drive, Dropbox…) — native builds pass a bridge {list, read, write, remove}. */
  function FolderTransport(bridge) {
    const need = () => { if (!bridge) throw { code: "server_not_connected", message: "No folder bridge on this platform" }; return bridge; };
    return { kind: "folder", list: () => need().list(), read: id => need().read(id), write: (n, t, p) => need().write(n, t, p), remove: id => need().remove(id) };
  }

  /* ---------- provider registry ---------- */
  const providers = [];
  /** p: {id, label, kind?:"files"|"server", available() → bool, appsOnly?, settingsHTML?(), sync(localSnapshot, ctx) → Promise<{merged | remoteSnapshot, stats?, devices?}>} */
  function registerSyncProvider(p) {
    if (!p || !p.id || typeof p.sync !== "function") throw new Error("A sync provider needs an id and a sync() function");
    const i = providers.findIndex(x => x.id === p.id); if (i >= 0) providers[i] = p; else providers.push(p);
    return p;
  }
  /** Run one provider against a local snapshot; normalises the result to {merged, stats, devices}. */
  async function runProvider(p, local, ctx = {}) {
    const r = (await p.sync(local, ctx)) || {};
    let merged = r.merged, stats = r.stats;
    if (!merged && r.remoteSnapshot) { const m = mergeSnapshots(local, parseSnapshot(r.remoteSnapshot), { now: ctx.now, since: ctx.since }); merged = m.snapshot; stats = Object.assign(diffStats(local, merged), { conflicts: m.stats.conflicts, conflictIds: m.stats.conflictIds }, stats || {}); }
    if (!merged) throw { code: "tool_error", message: "The sync provider returned no data." };
    return { merged, stats: Object.assign({ conflicts: 0 }, diffStats(local, merged), stats || {}), devices: r.devices || [], skipped: r.skipped || [] };
  }

  return { FORMAT, VERSION, SYNC_KEYS, TTL, FOLDER, fileName, isSyncFile, deviceOfFile, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply, parseSnapshot, validSnapshot,
    runFileSync, runProvider, MemoryTransport, DriveConnectorTransport, WebDavTransport, FolderTransport, decodeContent, extractFiles, extractId, b64ToText,
    providers, registerSyncProvider };
})();
const SYNC_PROVIDERS = TrellisSync.providers;
const registerSyncProvider = TrellisSync.registerSyncProvider;
const mergeSnapshots = TrellisSync.mergeSnapshots;

/* ---------- browser glue: build/apply against the live state S ---------- */
/** buildSnapshot() → snapshot of the live state (also updates device meta). buildSnapshot(state, meta, now) → pure {snapshot, meta}. */
function buildSnapshot(state, meta, now) {
  if (state) return TrellisSync.buildSnapshotFrom(state, meta, now);
  if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id] && typeof saveTask === "function") saveTask(S.tasks[id]); });
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const m = TS ? TS.meta.all() : {};
  m.deviceId = TS ? TS.deviceId() : (m.deviceId || "browser"); m.deviceName = m.deviceName || defaultDeviceName();
  const r = TrellisSync.buildSnapshotFrom({ tasks: S.tasks, projects: S.projects, settings: S.settings }, m, Date.now());
  if (TS) ["settingsTrack", "settingsTombstones", "tombstones"].forEach(k => TS.meta.set(k, r.meta[k]));
  return r.snapshot;
}
function defaultDeviceName() {
  const p = typeof window !== "undefined" && window.TRELLIS_PLATFORM;
  if (p) return { desktop: "Desktop app", android: "Android", ios: "iPhone / iPad", pwa: "Installed web app" }[p] || p;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return /Android/i.test(ua) ? "Android browser" : /iPhone|iPad/i.test(ua) ? "iOS browser" : /Mac/i.test(ua) ? "Mac browser" : /Windows/i.test(ua) ? "Windows browser" : "Browser";
}
/** Write a merged snapshot into the live state and storage without bumping updatedAt. Returns the apply plan. */
function applySnapshot(snapshot) {
  const plan = TrellisSync.planApply({ tasks: S.tasks, projects: S.projects, settings: S.settings }, snapshot);
  plan.putTasks.forEach(t => { S.tasks[t.id] = t; persistTask(t); });
  plan.delTasks.forEach(([id, ts]) => { delete S.tasks[id]; persistTask({ id, deletedAt: ts }, true); });
  plan.putProjects.forEach(p => { S.projects[p.id] = p; persistProject(p); });
  plan.delProjects.forEach(([id, ts]) => { delete S.projects[id]; persistProject({ id, deletedAt: ts }, true); });
  if (Object.keys(plan.settings).length) { Object.assign(S.settings, plan.settings); persistSettings(); }
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  if (TS) { const m = TrellisSync.trackAfterApply(TS.meta.all(), snapshot); ["settingsTrack", "settingsTombstones", "tombstones"].forEach(k => TS.meta.set(k, m[k])); }
  if (typeof migrateIfNeeded === "function") migrateIfNeeded();
  if (typeof scheduleRender === "function") { headKey = null; scheduleRender(); }
  return plan;
}

/* ---------- built-in providers ---------- */
const SyncEnv = { mcp: null, mcpP: null };
function syncGetMcp() {
  if (!SyncEnv.mcpP) SyncEnv.mcpP = (typeof window !== "undefined" && window.claude && typeof window.claude.use === "function") ? Promise.resolve(window.claude.use("mcp")).then(m => (SyncEnv.mcp = m || null), () => null) : Promise.resolve(null);
  return SyncEnv.mcpP;
}
registerSyncProvider({
  id: "gdrive", label: "Google Drive (claude.ai connector)", kind: "files",
  available: () => typeof window !== "undefined" && !!window.claude && typeof window.claude.use === "function" && !window.TRELLIS_PLATFORM,
  sync: (local, ctx) => {
    const st = (ctx.providerState = ctx.providerState || {});
    return TrellisSync.runFileSync({ transport: TrellisSync.DriveConnectorTransport({ getMcp: syncGetMcp, state: st }), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now });
  },
});
registerSyncProvider({
  id: "webdav", label: "WebDAV (apps only)", kind: "files", appsOnly: true,
  available: () => typeof window !== "undefined" && !!window.TRELLIS_PLATFORM,
  settingsHTML: () => { const c = (typeof TrellisStorage !== "undefined" && TrellisStorage.meta.get("webdav", {})) || {}; const e = typeof esc === "function" ? esc : String;
    return `<div class="fl-grid"><label>Server folder URL<input class="ctl" data-px-webdav="url" value="${e(c.url || "")}" placeholder="https://cloud.example.com/remote.php/dav/files/me"></label><label>User name<input class="ctl" data-px-webdav="username" value="${e(c.username || "")}" autocomplete="username"></label><label>Password or app token<input class="ctl" type="password" data-px-webdav="password" value="${e(c.password || "")}" autocomplete="current-password"></label></div><p class="muted" style="margin:0;font-size:12px">Saved on this device only. Trellis creates a “Trellis Sync” folder there.</p>`; },
  sync: (local, ctx) => { const c = TrellisStorage.meta.get("webdav", {}); if (!c.url) throw { code: "selection_required", message: "Enter the WebDAV server URL first." }; return TrellisSync.runFileSync({ transport: TrellisSync.WebDavTransport(c), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }); },
});
registerSyncProvider({
  id: "folder", label: "Folder on this device (apps only)", kind: "files", appsOnly: true,
  available: () => typeof window !== "undefined" && !!(window.TrellisNative && window.TrellisNative.folder),
  sync: (local, ctx) => TrellisSync.runFileSync({ transport: TrellisSync.FolderTransport(window.TrellisNative && window.TrellisNative.folder), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
});

/** Sync now with a provider id (default: the one chosen in device meta). Resolves {merged, stats, devices}; rejects with {code}. */
let _syncInFlight = null;
/** Run a sync; concurrent callers (manual button, web auto-sync, native auto-sync) share one in-flight run. */
function syncNow(providerId) {
  if (_syncInFlight) return _syncInFlight;
  _syncInFlight = _syncNowImpl(providerId).finally(() => { _syncInFlight = null; });
  return _syncInFlight;
}
async function _syncNowImpl(providerId) {
  const TS = TrellisStorage; const cfg = TS.meta.get("sync", {});
  const id = providerId || cfg.provider; const p = SYNC_PROVIDERS.find(x => x.id === id);
  if (!p) throw { code: "selection_required", message: "Choose where to sync first." };
  const local = buildSnapshot(); const now = Date.now();
  const ctx = { deviceId: local.deviceId, deviceName: local.deviceName, since: cfg.lastSyncAt || null, now, providerState: (SyncEnv[id] = SyncEnv[id] || {}) };
  const r = await TrellisSync.runProvider(p, local, ctx);
  applySnapshot(r.merged);
  const seen = Object.assign({}, cfg.devices || {}); r.devices.forEach(d => { seen[d.deviceId] = d; });
  TS.meta.patch("sync", { lastSyncAt: now, lastStats: r.stats, devices: seen, lastError: null, lastProvider: id });
  return r;
}
if (typeof module !== "undefined") module.exports = Object.assign({}, TrellisSync, { TrellisSync, buildSnapshot: TrellisSync.buildSnapshotFrom });
