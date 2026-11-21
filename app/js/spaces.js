/* Trellis shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md Feature 2, steps S3 and S4; CONTRACT.md "Shared
 * spaces"; the server: server/src/spaces.js). Prefix sp. Loaded after js/wave5-big.js; the members screens load on demand
 * (js/spaces-ui.js). Off until a space is joined or created: with none, every hook below returns at once and nothing else
 * changes (the personal delta sync, snapshots, exports and the op log behave exactly as before).
 *
 * A space is a workspace (js/org-extra.js) whose id is "sp" + spaceId, the same on every member's device, so records keep
 * their workspaceId on the space's server and in every member's copy (op-log patches and hashes stay valid everywhere). The
 * workspace entry (settings.workspaces, synced among this person's own devices) carries {space: {host, spaceId}}; what makes
 * it usable on this device is device-local: device meta "spaces" {on, list: {wsId: {host, spaceId, name, memberId, role,
 * status, members, joinedAt}}} and the member token (tmem_…) in TrellisVault "space:<wsId>" (never localStorage, WEB-03).
 *
 * Sync: one delta engine per space (js/sync-delta.js create({ws})) next to the personal one, each with its own op-log entries
 * (js/crdt.js: the space's HLC node "ws:<id>:hlcNode", registered with the space when joining, and "ws:<id>:oplogSeq"), its
 * own vector and node key ("ws:<id>:deltaSync" …) and its own snapshot exchange (this space's records only). A space syncs
 * whether or not its workspace is open: 1.5 s after a local change to it, every 30 s while the page is visible, and from
 * Settings → Sync → Shared spaces.
 *
 * Isolation (both directions):
 *   - the personal snapshot (Store.snapshotHook "shape": file sync, the server snapshot exchange) leaves out every space
 *     record and area; the personal delta engine is given keep() = not a space record (js/sync.js), and its op log never
 *     holds a space record's entry (js/crdt.js spaceOf), so nothing of a space reaches the personal server, a sync folder
 *     or another provider;
 *   - records applied from a space get its workspaceId whatever they carry (a member cannot place a record in the personal
 *     library); records applied from the personal sync with a space's workspaceId lose it (they land in the personal
 *     library and never reach the space); an apply that names a record of the other side changes nothing (an id collision);
 *   - a local write that moves an existing record across a space boundary keeps its workspace (copy it instead);
 *   - exports and backups leave space records out unless "Include shared spaces in exports" is on (device meta
 *     spaces.exportSpaces); synced plug-ins and every other setting from a space are never applied (a space engine syncs
 *     no settings).
 * Rendering: member content goes through the same sanitisers as every note (js/parity.js, js/wave11-sec.js, js/rtc-safe.js
 * cleanData at the Store seam); remote images in notes of a space workspace are held as "load image" buttons
 * (js/redteam-client.js asks holdImages()); member-controlled ids in this module's markup are escaped and CSS.escape'd.
 *
 * States, not errors: 403 space_forbidden (a write the role does not allow: the role is read again), 403 member_removed and
 * 401 (removed: the engine stops, the copy stays readable), 404 on /v1/spaces (the server has no spaces), status "pending"
 * (joined through an approve-mode invite: polled every 15 s until an admin approves).
 *
 *   TrellisSpaces = {active(), list(), get(wsId), isSpaceWs(id), isSpaceRec(rec), wsIdOf(spaceId), parseJoin(text),
 *     preview(link), join(link, {name}), create({name, memberName}), sync(wsId), syncAll(), refresh(wsId), api(wsId, method,
 *     path, body), forget(wsId), forExport(data), memberName(id), roleOf(wsId), canEdit(wsId), holdImages(), test} */
"use strict";
const TrellisSpaces = (() => {
  const W = typeof window === "object" && typeof Store === "object" && typeof TrellisDeltaSync === "object" ? window : null;
  if (!W) return { active: () => false, any: () => false, isSpaceRec: () => false, isSpaceWs: () => false, forExport: d => d, memberName: () => null, lastEditor: () => null, holdImages: () => false };
  const DEF = "default";
  const REC = { tasks: true, projects: true, pages: true };
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const SP = (k, fb, v) => LX("sp." + k, fb, v);
  const TS = () => TrellisStorage;
  const meta = () => (TS() ? TS().meta : null);
  const RANK = { pending: 0, viewer: 1, commenter: 2, editor: 3, admin: 4, owner: 5 };
  const T = { test: { noTimers: false }, engines: new Map(), timers: new Map(), busy: new Map(), lastResult: new Map(), applying: null, toastAt: 0 };

  /* ---------- registry (device meta "spaces") ---------- */
  const conf = () => { const m = meta(); const c = m ? m.get("spaces", null) : null; return plain(c) ? c : { on: false, list: {} }; };
  const listMap = () => (plain(conf().list) ? conf().list : {});
  const saveConf = c => { const m = meta(); if (m) m.set("spaces", c); };
  function patchSpace(wsId, patch) { const c = Object.assign({}, conf()); c.list = Object.assign({}, listMap()); c.list[wsId] = Object.assign({}, c.list[wsId] || {}, patch); saveConf(c); return c.list[wsId]; }
  const get = wsId => (own(listMap(), wsId) ? listMap()[wsId] : null);
  const list = () => Object.keys(listMap()).map(id => Object.assign({ wsId: id }, listMap()[id]));
  const active = () => Object.keys(listMap()).length > 0;
  /** A space joined here, or a space workspace in the (synced) workspace list that this device has not joined. */
  const any = () => active() || wsEntries().some(w => w && plain(w.space) && !w.deleted);
  const ID_RE = /^[A-Za-z0-9_-]{22}$/;
  const wsIdOf = spaceId => "sp" + spaceId;
  const wsEntries = () => { const st = W && S.settings; return st && Array.isArray(st.workspaces) ? st.workspaces : []; };
  /** A space workspace: joined on this device, or marked as one in the (synced) workspace list. */
  function isSpaceWs(id) {
    if (!id || id === DEF || typeof id !== "string") return false;
    if (own(listMap(), id)) return true;
    return /^sp[A-Za-z0-9_-]{22}$/.test(id) && wsEntries().some(w => w && w.id === id && plain(w.space));
  }
  const wsOfJson = j => { if (typeof j !== "string") return null; const m = /"workspaceId":"([^"\\]{1,80})"/.exec(j); return m ? m[1] : null; };
  const isSpaceRec = r => !!r && typeof r === "object" && isSpaceWs(r.workspaceId);
  const roleOf = wsId => { const s = get(wsId); return s ? (s.status === "active" ? s.role || "viewer" : s.status || "removed") : null; };
  const rank = role => (own(RANK, role) ? RANK[role] : -1);
  const canEdit = wsId => rank(roleOf(wsId)) >= RANK.editor;
  const openWs = () => (W && W.OrgWs ? W.OrgWs.active() : DEF);

  /* ---------- the server: member tokens, requests ---------- */
  const vaultKey = wsId => "space:" + wsId;
  const tokenOf = wsId => (W && W.TrellisVault ? W.TrellisVault.peek(vaultKey(wsId)) : null);
  /** "https://h" or "http://127.0.0.1:8080" (plain http only for this machine) → the base URL, or "". */
  function cleanBase(h) {
    let s = String(h || "").trim().replace(/\/+$/, "").replace(/\/v1$/, "");
    if (!s) return "";
    if (!/^https?:\/\//i.test(s)) s = "https://" + s;
    let u; try { u = new URL(s); } catch (e) { return ""; }
    if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== "/")) return "";
    const loop = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i.test(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && loop)) return "";
    return u.protocol + "//" + u.host;
  }
  /** The link text after "#join=": <host>/<spaceId>.<secret> (host may carry http:// for this machine). */
  function parseJoin(text) {
    let s = String(text || "").trim();
    const i = s.indexOf("#join="); if (i >= 0) s = s.slice(i + 6);
    try { s = decodeURIComponent(s); } catch (e) { /* as it is */ }
    const cut = s.lastIndexOf("/"); if (cut <= 0) return null;
    const host = cleanBase(s.slice(0, cut)); const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/.exec(s.slice(cut + 1));
    if (!host || !m) return null;
    return { host, spaceId: m[1], secret: m[2] };
  }
  const hostLabel = base => String(base || "").replace(/^https:\/\//, "");
  const linkOf = (base, spaceId, secret) => `${location.origin}${location.pathname}#join=${hostLabel(base)}/${spaceId}.${secret}`;
  function httpErr(status, body, msg) { const e = new Error(msg || (body && body.error) || "HTTP " + status); e.status = status; e.body = body || null; return e; }
  async function call(base, method, path, { token = null, body } = {}) {
    const h = { Accept: "application/json" }; if (token) h.Authorization = "Bearer " + token; if (body !== undefined) h["Content-Type"] = "application/json";
    let res; try { res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" }); }
    catch (e) { throw httpErr(0, null, SP("unreach", "The space's server can't be reached.")); }
    const text = await res.text(); if (text.length > 8 * 1024 * 1024) throw httpErr(413, null, "too large");
    let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
    if (!res.ok) throw httpErr(res.status, json);
    return json;
  }
  /** A member request to this space's server (/v1/… path). */
  function api(wsId, method, path, body) {
    const s = get(wsId); const tok = tokenOf(wsId); if (!s || !tok) return Promise.reject(httpErr(401, { code: "no_token" }, SP("noTok", "This device has no key for the space.")));
    return call(s.host, method, path, { token: tok, body }).catch(e => { noteState(wsId, e); throw e; });
  }
  const spacePath = (wsId, sub) => "/v1/spaces/" + encodeURIComponent(get(wsId).spaceId) + (sub || "");

  /** Server answers that are states: removed (401 / 403 member_removed), forbidden (403: read the role again), no spaces (404 on /v1/spaces). */
  function noteState(wsId, e) {
    const s = get(wsId); if (!s || !e) return null;
    const code = e.body && e.body.code;
    if (e.status === 401 || (e.status === 403 && code === "member_removed")) { patchSpace(wsId, { status: "removed", role: null, removedAt: Date.now() }); stop(wsId); rerender(); return "removed"; }
    if (e.status === 403 && (code === "space_forbidden" || code === "forbidden")) { setTimeout(() => { refresh(wsId).catch(() => {}); }, 0); return "forbidden"; }
    if (e.status === 404 && (!e.body || !e.body.code)) return "missing";
    return null;
  }

  /* ---------- workspace entries ---------- */
  const PALETTE = ["#5b8def", "#c06cf0", "#e2725b", "#2eae7a", "#d6a23a", "#4aa8c8"];
  function ensureEntry(wsId, name, host, spaceId) {
    const st = W && S.settings; if (!st) return;
    const listW = Array.isArray(st.workspaces) ? st.workspaces.slice() : [];
    if (!listW.some(w => w && w.id === DEF)) listW.unshift({ id: DEF, name: SP("personal", "Personal"), color: PALETTE[0], updatedAt: Date.now() });
    const cur = listW.find(w => w && w.id === wsId);
    if (cur && cur.name === name && plain(cur.space) && !cur.deleted) return;
    const e = Object.assign({}, cur || { id: wsId, color: PALETTE[listW.length % PALETTE.length] }, { name: String(name || "Shared space").slice(0, 60), space: { host: hostLabel(host), spaceId }, updatedAt: Date.now() });
    delete e.deleted;
    const out = cur ? listW.map(w => (w && w.id === wsId ? e : w)) : listW.concat([e]);
    st.workspaces = out; if (saveSettings) saveSettings();
  }

  /* ---------- join, create ---------- */
  const myName = () => { const st = W && S.settings; const m = meta(); return String((st && st.myName) || (m && m.get("deviceName", "")) || SP("member", "Member")).slice(0, 80); };
  /** Show the host and the space's name: POST /v1/join {preview: true} (the invite is not used). */
  async function preview(link) {
    const j = typeof link === "string" ? parseJoin(link) : link; if (!j) throw httpErr(400, null, SP("badLink", "This is not a Trellis invite link."));
    const r = await call(j.host, "POST", "/v1/join", { body: { spaceId: j.spaceId, secret: j.secret, preview: true } });
    return { host: j.host, spaceId: j.spaceId, name: String((r && r.name) || ""), role: r && r.role, mode: r && r.mode, expiresAt: r && r.expiresAt };
  }
  /** Join with an invite: a new HLC node for this space (registered as this member's device), the token into the vault. */
  async function join(link, opts = {}) {
    const j = typeof link === "string" ? parseJoin(link) : link; if (!j) throw httpErr(400, null, SP("badLink", "This is not a Trellis invite link."));
    const wsId = wsIdOf(j.spaceId);
    if (get(wsId) && get(wsId).status !== "removed") throw httpErr(409, { code: "joined" }, SP("already", "This device is already in that space."));
    const node = TrellisCrdt.wsNode(wsId);
    const r = await call(j.host, "POST", "/v1/join", { body: { spaceId: j.spaceId, secret: j.secret, name: String(opts.name || myName()).slice(0, 80), node } });
    await W.TrellisVault.set(vaultKey(wsId), r.token);
    const c = Object.assign({}, conf(), { on: true }); c.list = Object.assign({}, listMap()); c.list[wsId] = { host: j.host, spaceId: j.spaceId, name: r.name || "", memberId: r.memberId, role: r.role, status: r.status, node, joinedAt: Date.now() }; saveConf(c);
    ensureEntry(wsId, r.name, j.host, j.spaceId);
    afterJoin(wsId);
    return Object.assign({ wsId }, get(wsId));
  }
  /** Create a space on this device's own sync server (Settings → Sync: the self-hosted server and its token). */
  async function create(opts = {}) {
    const m = meta(); const srv = m ? m.get("w5dServer", {}) || {} : {};
    const base = cleanBase(opts.host || srv.url); const tok = opts.token || srv.token;
    if (!base || !tok) throw httpErr(400, { code: "no_server" }, SP("needServer", "Set up a Trellis Sync server in Settings → Sync first: a space is created there."));
    const name = String(opts.name || "").trim().slice(0, 100); if (!name) throw httpErr(400, null, SP("needName", "Give the space a name."));
    // the node is made before the space exists, under a temporary key, then kept under the space's workspace
    const node = TrellisHLC.newNode();
    const r = await call(base, "POST", "/v1/spaces", { token: tok, body: { name, node, memberName: String(opts.memberName || myName()).slice(0, 80) } });
    const wsId = wsIdOf(r.spaceId);
    m.set("ws:" + wsId + ":hlcNode", node);
    await W.TrellisVault.set(vaultKey(wsId), r.token);
    const c = Object.assign({}, conf(), { on: true }); c.list = Object.assign({}, listMap()); c.list[wsId] = { host: base, spaceId: r.spaceId, name: r.name || name, memberId: r.memberId, role: "owner", status: "active", node, joinedAt: Date.now() }; saveConf(c);
    ensureEntry(wsId, r.name || name, base, r.spaceId);
    afterJoin(wsId);
    return Object.assign({ wsId }, get(wsId));
  }
  function afterJoin(wsId) { install(); refresh(wsId).catch(() => {}).then(() => { if (get(wsId) && get(wsId).status === "active") sync(wsId).catch(() => {}); }); poll(wsId); rerender(); }
  /** Read the space (GET /v1/spaces/:id): name, my role, members, pending; the role takes effect at once. */
  async function refresh(wsId) {
    const s = get(wsId); if (!s || s.status === "removed") return s;
    let v;
    try { v = await api(wsId, "GET", spacePath(wsId)); }
    catch (e) { if (e.status === 404) patchSpace(wsId, { status: e.body && e.body.code ? s.status : "unavailable" }); throw e; }
    const members = Array.isArray(v.members) ? v.members.slice(0, 500).map(x => ({ id: String(x.id || ""), name: String(x.name || "").slice(0, 80), role: String(x.role || ""), nodes: Array.isArray(x.nodes) ? x.nodes.filter(n => typeof n === "string").slice(0, 8) : [] })) : [];
    const was = s.status;
    const out = patchSpace(wsId, { name: String(v.name || s.name || "").slice(0, 100), role: v.status === "pending" ? null : v.myRole, status: v.status === "pending" ? "pending" : "active", members, pending: Array.isArray(v.pending) ? v.pending.slice(0, 200) : undefined, settingsAllow: v.settingsAllow, checkedAt: Date.now() });
    if (v.name && v.name !== s.name) ensureEntry(wsId, v.name, s.host, s.spaceId);
    if (was === "pending" && out.status === "active") { toastOnce(SP("approved", "You were let into {name}.", { name: out.name })); sync(wsId).catch(() => {}); }
    rerender();
    return out;
  }
  /** A pending member asks again every 15 s until approved (or removed). */
  function poll(wsId) {
    if (T.test.noTimers || !W) return;
    clearTimeout(T.timers.get("poll:" + wsId));
    const s = get(wsId); if (!s || s.status !== "pending") return;
    T.timers.set("poll:" + wsId, setTimeout(() => { refresh(wsId).catch(() => {}).then(() => poll(wsId)); }, T.test.pollMs || 15000));
  }
  /** Leave this device's copy: the token, the registry entry, the engine, and (remove: true) the space's records here. */
  async function forget(wsId, opts = {}) {
    stop(wsId);
    try { await W.TrellisVault.del(vaultKey(wsId)); } catch (e) { /* gone */ }
    const c = Object.assign({}, conf()); c.list = Object.assign({}, listMap()); delete c.list[wsId]; saveConf(c);
    if (opts.removeData) {
      const st = S.settings; if (W.OrgWs && W.OrgWs.active() === wsId) W.OrgWs.switchTo(DEF);
      Store.withOrigin("system", () => Store.batch(() => ["tasks", "projects", "pages"].forEach(coll => Object.values(Store.all(coll)).filter(r => r && r.workspaceId === wsId).forEach(r => Store.delete(coll, { id: r.id, deletedAt: Date.now() })))));
      st.workspaces = (st.workspaces || []).filter(w => w && w.id !== wsId); st.areas = (st.areas || []).filter(a => !a || a.workspaceId !== wsId);
      if (saveSettings) saveSettings();
    }
    rerender();
  }

  /* ---------- sync: one engine per space ---------- */
  const SM = () => TrellisSyncMerge;
  function stateOf(wsId) {
    const o = {}; ["tasks", "projects", "pages"].forEach(c => { const m = {}; const all = Store.all(c); Object.keys(all).forEach(id => { const r = all[id]; if (r && r.workspaceId === wsId) m[id] = r; }); o[c] = m; });
    o.settings = {}; return o;
  }
  /** Apply records from the space: each gets the space's workspace; a record of another workspace with the same id is not touched. */
  function applySpace(wsId, ops) {
    const ok = (ops || []).filter(o => { if (!o || !REC[o.coll]) return false; const id = o.rec && o.rec.id; const cur = id != null ? Store.get(o.coll, id) : null; return !cur || cur.workspaceId === wsId; });
    if (!ok.length) return 0;
    T.applying = wsId;
    try { Store.withOrigin("remote", () => Store.applyRemote(ok)); } finally { T.applying = null; }
    rerender(); return ok.length;
  }
  /** The space's snapshot exchange: read the server's copy, merge it with this space's records here, apply, upload the
      result with ?delta=<node>:<seq> (the server then knows this device's position). */
  async function snapshotX(wsId, client, seq, node, key) {
    const m = meta(); const vm = TrellisDeltaSync.wsMeta(m, wsId); const now = Date.now();
    const local = SM().buildSnapshotFrom(stateOf(wsId), Object.assign(vm.all(), { deviceId: TS().deviceId(), deviceName: myName(), syncGroups: { off: SM().SYNC_KEYS.slice() } }), now);
    ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => vm.set(k, local.meta[k]));
    const snap = local.snapshot; snap.settings = {}; snap.settingsMeta = {}; snap.settingsTombstones = {};
    const g = await client.pull();
    const srv = g && plain(g.snapshot) && g.snapshot.format === "trellis-sync" ? g.snapshot : null;
    const merged = srv ? SM().mergeSnapshots(snap, srv, { now }).snapshot : snap;
    const plan = SM().planApply(stateOf(wsId), merged, { base: snap, skip: SM().SYNC_KEYS.slice() });
    const ops = [];
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); });
    applySpace(wsId, ops);
    vm.set("tombstones", Object.assign({}, merged.tombstones || {}));
    const up = Object.assign({}, merged, { settings: {}, settingsMeta: {}, settingsTombstones: {}, deviceId: snap.deviceId, deviceName: snap.deviceName, savedAt: now });
    const q = seq != null ? "delta=" + node + ":" + seq + "&dk=" + TrellisDeltaSync.nodeKey(vm, node) : null;
    const r = await client.push(up, { query: q });
    return { delta: (r && r.delta) || null };
  }
  function engineFor(wsId) {
    const s = get(wsId); const tok = tokenOf(wsId); if (!s || !tok || !s.node) return null;
    const cur = T.engines.get(wsId); if (cur && cur.tok === tok && cur.host === s.host) return cur.engine;
    const client = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: s.host, token: tok });
    const key = "space|" + s.host + "|" + s.spaceId;
    const engine = TrellisDeltaSync.create({
      ws: wsId, store: Store, oplog: TrellisCrdt.oplog, meta: meta(), node: s.node, key, device: TS().deviceId(),
      request: body => client.delta(body),
      applyRemote: ops => applySpace(wsId, ops),
      snapshot: seq => snapshotX(wsId, client, seq, s.node, key),
      settings: () => ({}), skip: () => SM().SYNC_KEYS.slice(), // a space syncs records only: none of its settings are applied here
      enabled: () => TrellisCrdt.enabled(),
    });
    T.engines.set(wsId, { engine, tok, host: s.host });
    return engine;
  }
  /** One sync of a space. Resolves {ok, mode, …} or {state: "removed" | "forbidden" | "pending" | …}; never throws for a state. */
  async function sync(wsId) {
    const s = get(wsId); if (!s) return { state: "unknown" };
    if (s.status !== "active") return { state: s.status || "removed" };
    if (T.busy.get(wsId)) return T.busy.get(wsId);
    const run = (async () => {
      try { if (syncFlushSaves) syncFlushSaves(); } catch (e) { /* no pending saves */ }
      const eng = engineFor(wsId); if (!eng) return { state: "no_token" };
      try {
        const r = await eng.sync();
        patchSpace(wsId, { lastSyncAt: Date.now(), lastError: null, lastMode: r.mode, lastFallback: r.fallback || null });
        T.lastResult.set(wsId, r); return Object.assign({ ok: true }, r);
      } catch (e) {
        const st = noteState(wsId, e);
        patchSpace(wsId, { lastError: String((e && (e.message || e.code)) || e).slice(0, 300) });
        if (st) return { state: st, status: e.status, code: e.body && e.body.code };
        throw e;
      }
    })();
    T.busy.set(wsId, run);
    try { return await run; } finally { T.busy.delete(wsId); }
  }
  const syncAll = () => Promise.all(list().filter(s => s.status === "active").map(s => sync(s.wsId).catch(e => ({ error: String(e && e.message || e) }))));
  function stop(wsId) { T.engines.delete(wsId); clearTimeout(T.timers.get("sync:" + wsId)); clearTimeout(T.timers.get("poll:" + wsId)); }
  function schedule(wsId, ms) {
    if (T.test.noTimers) return;
    clearTimeout(T.timers.get("sync:" + wsId));
    T.timers.set("sync:" + wsId, setTimeout(() => { sync(wsId).catch(() => {}); }, ms));
  }

  /* ---------- hooks (each returns at once while no space exists) ---------- */
  let installed = false;
  const curJson = (coll, id) => (Store.committed ? Store.committed(coll, id) : undefined);
  function install() {
    if (installed || !W || !Store) return; installed = true;
    // js/crdt.js: a space record's writes are stamped and logged under the space's node and sequence
    if (TrellisCrdt.setSpaceOf && TrellisCrdt.setSpaceOf) TrellisCrdt.setSpaceOf((coll, rec, prev) => { const w = (rec && rec.workspaceId) || (prev ? wsOfJson(prev) : null); return w && isSpaceWs(w) ? w : null; });
    // applies: a space's records keep its workspace; the personal sync never places a record in a space (nor replaces one)
    Store.intercept((op, origins) => {
      if (!any() || op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object") return;
      const remote = origins.includes("remote");
      if (!remote && !T.applying) return;
      const cur = op.rec.id != null ? Store.get(op.coll, op.rec.id) : null;
      const keepCur = () => { const j = curJson(op.coll, op.rec.id); if (j === undefined) return; const c = JSON.parse(j); Object.keys(op.rec).forEach(k => { delete op.rec[k]; }); Object.assign(op.rec, c); };
      if (T.applying) { if (cur && cur !== op.rec && cur.workspaceId !== T.applying) keepCur(); else op.rec.workspaceId = T.applying; return; }
      if (cur && cur !== op.rec && isSpaceRec(cur)) { keepCur(); return; }
      if (isSpaceWs(op.rec.workspaceId)) delete op.rec.workspaceId;
    }, Store.PRIO.INTERCEPT - 2);
    // local writes: no record crosses a space boundary; in a space, createdBy is the member and never changes
    Store.intercept((op, origins) => {
      if (!any() || op.kind !== "put" || !REC[op.coll] || !op.rec || typeof op.rec !== "object" || op.rec.id == null) return;
      if (origins.some(o => o === "remote" || o === "load" || o === "migrate" || o === "restore" || o === "sandbox" || o === "import") || T.applying) return;
      const j = curJson(op.coll, op.rec.id);
      if (j !== undefined) {
        const was = wsOfJson(j) || DEF, now = op.rec.workspaceId || DEF;
        if (was !== now && (isSpaceWs(was) || isSpaceWs(now))) { if (was === DEF) delete op.rec.workspaceId; else op.rec.workspaceId = was; toastOnce(SP("noMove", "Items can't move into or out of a shared space. Copy them instead.")); }
      }
      const w = op.rec.workspaceId; const s = w && get(w); if (!s || !s.memberId) return;
      if (j === undefined) { if (op.coll === "tasks" || op.coll === "pages") op.rec.createdBy = s.memberId; }
      else { let prev = null; try { prev = JSON.parse(j); } catch (e) { prev = null; } if (prev && prev.createdBy !== undefined && op.rec.createdBy !== prev.createdBy) op.rec.createdBy = prev.createdBy; }
      if (op.coll === "tasks" || op.coll === "pages") op.rec.modifiedBy = s.memberId;
      if (W.SpacesRole && W.SpacesRole.guard) W.SpacesRole.guard(op, s, j);
    }, Store.PRIO.INTERCEPT + 1);
    // a local change to a space syncs it soon; a purge of a space record is a tombstone of that space
    Store.on("change", cs => {
      if (!active()) return;
      const remote = cs.origins.includes("remote") || cs.origins.includes("load");
      const touched = new Set();
      cs.ops.forEach(op => {
        if (!REC[op.coll]) return;
        // (during a space's apply every write is that space's: a purge of a record this device never held names no workspace)
        const w = T.applying || (op.rec && op.rec.workspaceId) || wsOfJson(op.prev); if (!w || !get(w)) return;
        if (op.kind === "delete") {
          const m = meta(); const k = "ws:" + w + ":tombstones"; const tb = Object.assign({}, m.get(k, {}) || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || Date.now()); m.set(k, tb);
          const pt = m.get("tombstones", {}) || {}; if (own(pt, op.id)) { const o = Object.assign({}, pt); delete o[op.id]; m.set("tombstones", o); } // js/storage.js recorded it for the personal library: not its id
        }
        if (!remote) touched.add(w);
      });
      touched.forEach(w => schedule(w, T.test.debounceMs || 1500));
    }, Store.PRIO.OBSERVE);
    // the personal snapshot (file sync, the server snapshot exchange, providers) holds no space record or area
    Store.snapshotHook("shape", f => {
      if (!any()) return f;
      const out = Object.assign({}, f);
      ["tasks", "projects", "pages"].forEach(c => { const src = f[c] || {}; const o = {}; let cut = false; Object.keys(src).forEach(k => { if (isSpaceRec(src[k])) cut = true; else o[k] = src[k]; }); out[c] = cut ? o : src; });
      if (f.settings && Array.isArray(f.settings.areas) && f.settings.areas.some(a => a && isSpaceWs(a.workspaceId))) out.settings = Object.assign({}, f.settings, { areas: f.settings.areas.filter(a => !a || !isSpaceWs(a.workspaceId)) });
      return out;
    }, 20); // after js/wave5-big.js (10)
    if (!T.test.noTimers) setInterval(() => { if (active() && (!W.document || W.document.visibilityState !== "hidden")) syncAll(); }, 30000);
    list().forEach(s => { if (s.status === "pending") poll(s.wsId); });
  }

  /* ---------- exports, names, rendering ---------- */
  /** {tasks, projects, areas, pages?, settings} without space records, unless "Include shared spaces in exports" is on. */
  function forExport(d) {
    if (!d || conf().exportSpaces === true || !any()) return d;
    const keep = r => !isSpaceRec(r);
    const out = Object.assign({}, d, { tasks: (d.tasks || []).filter(keep), projects: (d.projects || []).filter(keep), areas: (d.areas || []).filter(keep) });
    if (Array.isArray(d.pages)) out.pages = d.pages.filter(keep);
    if (d.settings && plain(d.settings.pages)) { const p = {}; Object.keys(d.settings.pages).forEach(k => { if (keep(d.settings.pages[k])) p[k] = d.settings.pages[k]; }); out.settings = Object.assign({}, d.settings, { pages: p }); }
    if (out.settings && Array.isArray(out.settings.areas)) out.settings = Object.assign({}, out.settings, { areas: out.settings.areas.filter(keep) });
    return out;
  }
  /** A member id → its name in a space this device belongs to ("you" for this device's own member). */
  function memberName(id) {
    if (typeof id !== "string" || !/^m[0-9a-f]{16}$/.test(id)) return null;
    for (const s of list()) { if (s.memberId === id) return SP("you", "You"); const m = (s.members || []).find(x => x.id === id); if (m) return m.name || null; }
    return null;
  }
  /** The member that wrote a record's newest clock (its node → the member that registered it), or null. */
  function lastEditor(rec) {
    if (!rec || !plain(rec._clk) || !isSpaceRec(rec)) return null;
    const s = get(rec.workspaceId); if (!s) return null;
    let best = ""; Object.keys(rec._clk).forEach(k => { if (k === "@") return; const v = rec._clk[k]; const h = typeof v === "string" ? v.replace(/^~/, "").split(/[~+:]/)[0] : ""; if (/^[0-9a-z]{14,29}$/.test(h) && h > best) best = h; });
    if (!best) return null; const node = best.slice(13);
    if (node === s.node) return s.memberId;
    const m = (s.members || []).find(x => (x.nodes || []).includes(node)); return m ? m.id : null;
  }
  /** Notes of a space workspace hold remote images until clicked (js/redteam-client.js). */
  const holdImages = () => active() && isSpaceWs(openWs());
  function toastOnce(msg) { if (!W || !toast) return; const t = Date.now(); if (t - T.toastAt < 1500) return; T.toastAt = t; try { toast(msg); } catch (e) { /* no view */ } }
  function rerender() { try { if (W && scheduleRender && S.ready) scheduleRender(); } catch (e) { /* no view */ } }

  /* ---------- UI: the join link, Settings → Sync → Shared spaces (the members screens: js/spaces-ui.js) ---------- */
  let uiP = null, UI = null;
  /** js/spaces-ui.js registers itself here when it has loaded. */
  const registerUI = u => { UI = u; };
  function loadUI() {
    if (UI) return Promise.resolve(UI);
    if (!uiP) uiP = new Promise((res, rej) => { const s = W.document.createElement("script"); s.src = "js/spaces-ui.js"; s.async = true; s.onload = () => (UI ? res(UI) : rej(new Error("spaces-ui"))); s.onerror = () => { uiP = null; rej(new Error("spaces-ui")); }; W.document.head.appendChild(s); });
    return uiP;
  }
  const API = { active, any, list, get, isSpaceWs, isSpaceRec, wsIdOf, parseJoin, preview, join, create, sync, syncAll, refresh, api, spacePath, forget, forExport, memberName, lastEditor, roleOf, canEdit, rank, holdImages, linkOf, hostLabel, cleanBase, loadUI, registerUI, patchSpace, conf, saveConf, applySpace, noteState, T, test: T.test, RANK, SP };
  if (W) {
    // a #join= link: read and cleared at once (the secret is in the fragment: it never reaches a server log or the history)
    // (the address as the event names it: the app's router may already have replaced an unknown #route by then)
    const takeJoin = ev => {
      const url = String((ev && ev.newURL) || W.location.href); const at = url.indexOf("#join="); if (at < 0) return;
      const j = parseJoin(url.slice(at));
      try { if (String(W.location.hash || "").startsWith("#join=")) W.history.replaceState(null, "", W.location.pathname + W.location.search + "#" + (S.route || "")); } catch (e) { /* keep going */ }
      if (!j) { toastOnce(SP("badLink", "This is not a Trellis invite link.")); return; }
      const go = () => loadUI().then(U => U.joinFlow(j)).catch(() => toastOnce(SP("uiFail", "The shared-space screens could not load.")));
      if (S.ready) go(); else { const t = setInterval(() => { if (S.ready) { clearInterval(t); go(); } }, 100); }
    };
    W.addEventListener("hashchange", takeJoin, true);
    takeJoin(null); // a page opened with #join=: read before the app starts
    install(); // the hooks return at once while no space exists (on this device or in the synced workspace list)
    // Settings → Sync → Shared spaces (Labs)
    if (SETTINGS_SECTIONS) {
      if (W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF["sp-spaces"] = "sync";
      SETTINGS_SECTIONS.push({ id: "sp-spaces", title: () => SP("title", "Shared spaces (Labs)"), html: () => settingsHTML() });
    }
    if (ACT) {
      ACT["sp-on"] = el => { const c = Object.assign({}, conf(), { on: !!el.checked }); saveConf(c); rerender(); };
      ACT["sp-open"] = (el, e, c) => { loadUI().then(U => U.open(c && c.v ? c.v : null)).catch(() => toastOnce(SP("uiFail", "The shared-space screens could not load."))); };
      ACT["sp-sync"] = (el, e, c) => { const id = c && c.v; (id ? sync(id) : syncAll()).then(() => { toastOnce(SP("synced", "Shared spaces synced.")); rerender(); }, err => toastOnce(String(err && err.message || err))); };
    }
  }
  function settingsHTML() {
    const c = conf();
    const rows = list().map(s => {
      const st = s.status === "active" ? SP("r." + (s.role || "viewer"), s.role || "viewer") : SP("st." + (s.status || "removed"), s.status || "removed");
      return `<div class="sp-row" data-sp="${esc(s.wsId)}"><b>${esc(s.name || s.spaceId)}</b> <span class="muted">${esc(hostLabel(s.host))} · ${esc(st)}${s.lastError ? " · " + esc(SP("err", "last sync failed")) : ""}</span> <span class="sp-act"><button type="button" class="btn sm" data-act="sp-open" data-v="${esc(s.wsId)}">${esc(SP("manage", "Manage"))}</button>${s.status === "active" ? ` <button type="button" class="btn sm" data-act="sp-sync" data-v="${esc(s.wsId)}">${esc(SP("syncNow", "Sync now"))}</button>` : ""}</span></div>`;
    }).join("");
    return `<p class="muted">${esc(SP("help", "Work on projects and pages with other people. Each shared space is a workspace of its own that syncs through a Trellis Sync server; nothing from your personal workspaces goes there."))}</p>
      <label class="switch"><input type="checkbox" data-act-change="sp-on" ${c.on || active() ? "checked" : ""}><span>${esc(SP("labs", "Turn on shared spaces (experimental)"))}</span></label>
      ${c.on || active() ? `<div class="stack sp-list">${rows || `<p class="muted">${esc(SP("none", "No shared spaces on this device yet."))}</p>`}</div><div class="hstack"><button type="button" class="btn" data-act="sp-open">${esc(SP("createJoin", "Create or join a space"))}</button></div>` : ""}`;
  }
  return API;
})();
if (typeof module === "object" && module) module.exports = TrellisSpaces;
