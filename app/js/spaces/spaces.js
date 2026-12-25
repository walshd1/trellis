/* Trellis shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md Feature 2, steps S3 and S4; CONTRACT.md "Shared
 * spaces"; the server: server/src/spaces.js). Prefix sp. Loaded after js/projects/workspace-isolation.js; the members screens load on demand
 * (spaces-ui.js). Off until a space is joined or created: with none, every hook below returns at once and nothing else
 * changes (the personal delta sync, snapshots, exports and the op log behave exactly as before).
 *
 * A space is a workspace (js/projects/workspaces.js) whose id is "sp" + spaceId, the same on every member's device, so records keep
 * their workspaceId on the space's server and in every member's copy (op-log patches and hashes stay valid everywhere). The
 * workspace entry (settings.workspaces, synced among this person's own devices) carries {space: {host, spaceId}}; what makes
 * it usable on this device is device-local: device meta "spaces" {on, list: {wsId: {host, spaceId, name, memberId, role,
 * status, members, joinedAt}}} and the member token (tmem_…) in TrellisVault "space:<wsId>" (never localStorage, WEB-03).
 *
 * Sync: one delta engine per space (js/sync/sync-delta.js create({ws})) next to the personal one, each with its own op-log entries
 * (js/sync/crdt.js: the space's HLC node "ws:<id>:hlcNode", registered with the space when joining, and "ws:<id>:oplogSeq"), its
 * own vector and node key ("ws:<id>:deltaSync" …) and its own snapshot exchange (this space's records only). A space syncs
 * whether or not its workspace is open: 1.5 s after a local change to it, every 30 s while the page is visible, and from
 * Settings → Sync → Shared spaces.
 *
 * Isolation (both directions):
 *   - the personal snapshot (Store.snapshotHook "shape": file sync, the server snapshot exchange) leaves out every space
 *     record and area; the personal delta engine is given keep() = not a space record (js/sync/sync.js), and its op log never
 *     holds a space record's entry (js/sync/crdt.js spaceOf), so nothing of a space reaches the personal server, a sync folder
 *     or another provider;
 *   - records applied from a space get its workspaceId whatever they carry (a member cannot place a record in the personal
 *     library); records applied from the personal sync with a space's workspaceId lose it (they land in the personal
 *     library and never reach the space); an apply that names a record of the other side changes nothing (an id collision);
 *   - a local write that moves an existing record across a space boundary keeps its workspace (copy it instead);
 *   - exports and backups leave space records out unless "Include shared spaces in exports" is on (device meta
 *     spaces.exportSpaces); synced plug-ins and every other setting from a space are never applied (a space engine syncs
 *     no settings).
 * Rendering: member content goes through the same sanitisers as every note (js/integrations/google-connectors.js, js/security/sanitizer.js, js/security/secrets-and-allowlists.js
 * cleanData at the Store seam); remote images in notes of a space workspace are held as "load image" buttons
 * (js/security/client-hardening.js asks holdImages()); member-controlled ids in this module's markup are escaped and CSS.escape'd.
 *
 * Round 10 (server/src/space-share.js): a guest's space is no workspace (it syncs nothing; its pages are read through
 * "Shared with me", js/spaces/share-ui.js); a project role from the space's view (myProjects) gives this member another rank
 * on that project's records (recRank): roleGuard, the read-only editors and the pull-or-push choice follow it.
 *
 * States, not errors: 403 space_forbidden (a write the role does not allow: the role is read again), 403 member_removed and
 * 401 (removed: the engine stops, the copy stays readable), 404 on /v1/spaces (the server has no spaces), status "pending"
 * (joined through an approve-mode invite: polled every 15 s until an admin approves).
 *
 *   TrellisSpaces = {active(), list(), get(wsId), isSpaceWs(id), isSpaceRec(rec), wsIdOf(spaceId), parseJoin(text),
 *     preview(link), join(link, {name}), create({name, memberName}), sync(wsId), syncAll(), refresh(wsId), api(wsId, method,
 *     path, body), forget(wsId), forExport(data), memberName(id), roleOf(wsId), canEdit(wsId), ownRec(rec), holdImages(), test} */
"use strict";
const TrellisSpaces = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const W = typeof window === "object" && typeof Store === "object" && typeof TrellisDeltaSync === "object" ? window : null;
  if (!W) return { vsGet: (t, k) => t[k], active: () => false, any: () => false, isSpaceRec: () => false, isSpaceWs: () => false, forExport: d => d, memberName: () => null, lastEditor: () => null, holdImages: () => false, membersOf: () => [], isMe: () => false, mentionNames: () => [], personLabel: v => v, personValue: v => v, openWs: () => "default" }; // (round "collab": Node)
  const DEF = "default";
  const REC = { tasks: true, projects: true, pages: true };
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const plain = isPlainObj; // js/core/core.js
  const SP = LXP("sp.");
  const TS = () => TrellisStorage;
  const meta = () => (TS() ? TS().meta : null);
  const RANK = { pending: 0, viewer: 1, commenter: 2, editor: 3, admin: 4, owner: 5 };
  /** The comment composers a commenter types in (task drawer, page comments, project comments): never made inert. */
  const COMPOSER = '#d-cmt, #d-cmt-edit, [class*="dxc-"], [class*="dxc-"] *, [class*="comment"], [class*="comment"] *';
  const T = { test: { noTimers: false }, engines: new Map(), timers: new Map(), busy: new Map(), again: new Map(), lastResult: new Map(), applying: null, toastAt: 0 };

  /* ---------- registry (device meta "spaces") ---------- */
  const conf = () => { const m = meta(); const c = m ? m.get("spaces", null) : null; return plain(c) ? c : { on: false, list: {} }; };
  const listMap = () => (plain(conf().list) ? conf().list : {});
  const saveConf = c => { const m = meta(); if (m) m.set("spaces", c); if (typeof SyncEnc === "object" && SyncEnc.state().on) accounts().then(a => a.soon(), () => {}); }; // WS4 G10: the sealed record (js/spaces/space-accounts.js)
  /** Merge patch into this device's record of space wsId in device meta "spaces" and save. Returns the new record. */
  function patchSpace(wsId, patch) { const c = Object.assign({}, conf()); c.list = Object.assign({}, listMap()); c.list[wsId] = Object.assign({}, c.list[wsId] || {}, patch); saveConf(c); return c.list[wsId]; }
  const get = wsId => (own(listMap(), wsId) ? listMap()[wsId] : null);
  const list = () => Object.keys(listMap()).map(id => Object.assign({ wsId: id }, listMap()[id]));
  const active = () => Object.keys(listMap()).length > 0;
  /** A space joined here, or a space workspace in the (synced) workspace list that this device has not joined. */
  const any = () => active() || wsEntries().some(w => w && plain(w.space) && !w.deleted);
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
  /** This member's rank on one record of space wsId (round 10): the space role, replaced by its project role on the
      record's project (a project's own id; a task's or page's projectId) when the space's view names one. */
  function recRank(wsId, coll, rec) {
    const s = get(wsId); const base = rank(roleOf(wsId)); if (!s || !plain(s.myProjects)) return base;
    const pid = coll === "projects" ? rec && rec.id : rec && rec.projectId;
    return pid != null && own(s.myProjects, String(pid)) ? rank(s.myProjects[String(pid)]) : base;
  }
  /** May this member write anything in wsId (the space role, or an editor project role)? */
  const editAny = wsId => rank(roleOf(wsId)) >= RANK.editor || (!!get(wsId) && plain(get(wsId).myProjects) && Object.values(get(wsId).myProjects).some(r => rank(r) >= RANK.editor));
  const isGuest = wsId => { const s = get(wsId); return !!s && s.status === "active" && s.role === "guest"; };
  const canEdit = wsId => rank(roleOf(wsId)) >= RANK.editor;
  /** Whether a record is this member's own to change from a background sync or import that matches by an external id: not a
      space record, or one this member made (the server keeps createdBy) in a space they may edit (red team R11-03). */
  const ownRec = r => !isSpaceRec(r) || (canEdit(r.workspaceId) && !!get(r.workspaceId) && r.createdBy === get(r.workspaceId).memberId);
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
    // step S8: an end-to-end encrypted space's link also names its roster's genesis (base64url of the id) and, for a link
    // invite, k_inv (the key that opens the space key the server keeps for the invite); both stay in the fragment
    const host = cleanBase(s.slice(0, cut)); const m = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})(?:\.([A-Za-z0-9_-]{43})(?:\.([A-Za-z0-9_-]{43}))?)?$/.exec(s.slice(cut + 1));
    if (!host || !m) return null;
    return Object.assign({ host, spaceId: m[1], secret: m[2] }, m[3] ? { genesis: b64uHex(m[3]) } : {}, m[4] ? { kinv: m[4] } : {});
  }
  const hexB64u = h => btoa(String(h).match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  /** Hex of a base64url string. */
  function b64uHex(s) { const t = s.replace(/-/g, "+").replace(/_/g, "/"); const b = atob(t + "===".slice((t.length + 3) % 4)); let o = ""; for (let i = 0; i < b.length; i++) o += b.charCodeAt(i).toString(16).padStart(2, "0"); return o; }
  const hostLabel = base => String(base || "").replace(/^https:\/\//, "");
  /** The invite link for a space: this page's address with #join=<host>/<spaceId>.<secret>[.<genesis>[.<kinv>]]. */
  const linkOf = (base, spaceId, secret, genesis, kinv) => `${location.origin}${location.pathname}#join=${hostLabel(base)}/${spaceId}.${secret}${genesis ? "." + hexB64u(genesis) + (kinv ? "." + kinv : "") : ""}`;
  /** An Error with status and body from a space server answer. */
  function httpErr(status, body, msg) { const e = new Error(msg || (body && body.error) || "HTTP " + status); e.status = status; e.body = body || null; return e; }
  /** Call a space server: JSON request with an optional bearer token, answer up to 8 MB parsed with SafeJSON limits.
   * Throws httpErr (status 0 when unreachable, 413 when too large, else the server's status and body). */
  async function call(base, method, path, { token = null, body } = {}) {
    const h = { Accept: "application/json" }; if (token) h.Authorization = "Bearer " + token; if (body !== undefined) h["Content-Type"] = "application/json";
    let res; try { res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" }); }
    catch (e) { throw httpErr(0, null, SP("unreach", "The space's server can't be reached.")); }
    const text = await res.text(); if (text.length > 8 * 1024 * 1024) throw httpErr(413, null, "too large");
    const json = text ? SJ.or(text, null, { maxDepth: 1024 }) : null;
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
  /** Make sure settings.workspaces has the Personal entry and an entry for space wsId with its name and {space: {host,
   * spaceId}} (un-deleting it), and save when it changed. */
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
    // back after a removal: the old node stays reserved in the space, so this device takes a new one (and a fresh position)
    if (get(wsId)) { meta().set("ws:" + wsId + ":hlcNode", TrellisHLC.newNode()); TrellisCrdt.forgetWs(wsId); meta().set("ws:" + wsId + ":deltaSync", undefined); }
    const node = TrellisCrdt.wsNode(wsId);
    const extra = j.genesis ? await e2eJoin(wsId, j, node) : {}; // step S8: this device's public keys (and a link invite's proof)
    const sv = meta().get("w5dServer", {}) || {}; // on our own server, our token ties the membership to our library
    const r = await call(j.host, "POST", "/v1/join", { token: cleanBase(sv.url) === j.host ? sv.token : null, body: Object.assign({ spaceId: j.spaceId, secret: j.secret, name: String(opts.name || myName()).slice(0, 80), node }, extra) });
    await W.TrellisVault.set(vaultKey(wsId), r.token);
    if (j.kinv) await (await e2e()).joined(wsId, j, node, r); // the invite's key wrap comes with the join, not the preview
    const c = Object.assign({}, conf(), { on: true }); c.list = Object.assign({}, listMap()); c.list[wsId] = Object.assign({ host: j.host, spaceId: j.spaceId, name: r.name || "", memberId: r.memberId, role: r.role, status: r.status, node, joinedAt: Date.now() }, j.genesis ? { e2e: true, genesis: j.genesis } : {}); saveConf(c);
    if (r.role !== "guest") ensureEntry(wsId, r.name, j.host, j.spaceId); // a guest's pages show under "Shared with me" only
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
    let keys = {}; // step S8: an end-to-end encrypted space is made with this device's public keys (identity.js)
    if (opts.e2e) keys = Object.assign({ e2e: true }, await (await e2e()).pubKeys());
    const r = await call(base, "POST", "/v1/spaces", { token: tok, body: Object.assign({ name, node, memberName: String(opts.memberName || myName()).slice(0, 80) }, keys) });
    const wsId = wsIdOf(r.spaceId);
    m.set("ws:" + wsId + ":hlcNode", node);
    await W.TrellisVault.set(vaultKey(wsId), r.token);
    if (opts.e2e) m.set("ws:" + wsId + ":e2e", undefined);
    const c = Object.assign({}, conf(), { on: true }); c.list = Object.assign({}, listMap()); c.list[wsId] = Object.assign({ host: base, spaceId: r.spaceId, name: r.name || name, memberId: r.memberId, role: "owner", status: "active", node, joinedAt: Date.now() }, opts.e2e ? { e2e: true } : {}); saveConf(c);
    if (opts.e2e) { const h = await e2eOf(wsId); patchSpace(wsId, { genesis: await h.genesis(r.name || name) }); } // the signed roster starts here, with epoch 1's key
    ensureEntry(wsId, r.name || name, base, r.spaceId);
    afterJoin(wsId);
    return Object.assign({ wsId }, get(wsId));
  }
  /** After joining or creating space wsId: install the hooks, read the space and, once active, sync it, load the live
   * channel and collaboration; start polling and redraw. */
  function afterJoin(wsId) { install(); refresh(wsId).catch(() => {}).then(() => { if (get(wsId) && get(wsId).status === "active") { sync(wsId).catch(() => {}); loadLive(); autoCollab(); } }); poll(wsId); rerender(); }
  /** Read the space (GET /v1/spaces/:id): name, my role, members, pending; the role takes effect at once. */
  async function refresh(wsId) {
    const s = get(wsId); if (!s || s.status === "removed") return s;
    let v;
    try { v = await api(wsId, "GET", spacePath(wsId)); }
    catch (e) { if (e.status === 404) patchSpace(wsId, { status: e.body && e.body.code ? s.status : "unavailable" }); throw e; }
    const keyOf = x => (s.e2e && typeof x.kid === "string" && /^[a-z2-7]{26}$/.test(x.kid) ? Object.assign({ kid: x.kid, signPub: String(x.signPub || "").slice(0, 400), dhPub: String(x.dhPub || "").slice(0, 400) }, typeof x.proof === "string" ? { proof: x.proof.slice(0, 80) } : {}) : {}); // step S8
    const members = Array.isArray(v.members) ? v.members.slice(0, 500).map(x => Object.assign({ id: String(x.id || ""), name: String(x.name || "").slice(0, 80), role: String(x.role || ""), nodes: Array.isArray(x.nodes) ? x.nodes.filter(n => typeof n === "string").slice(0, 8) : [] }, keyOf(x))) : [];
    const was = s.status;
    const former = Array.isArray(v.former) ? v.former.slice(0, 200).map(x => ({ id: String((x && x.id) || ""), name: String((x && x.name) || "").slice(0, 80) })).filter(x => /^m[0-9a-f]{16}$/.test(x.id)) : [];
    const out = patchSpace(wsId, { name: String(v.name || s.name || "").slice(0, 100), role: v.status === "pending" ? null : v.myRole, status: v.status === "pending" ? "pending" : "active", members, former, pending: Array.isArray(v.pending) ? v.pending.slice(0, 200) : undefined, settingsAllow: v.settingsAllow, rekey: v.rekey, checkedAt: Date.now(),
      myProjects: plain(v.myProjects) ? v.myProjects : {}, mySharedCount: Number(v.mySharedCount) || 0, projectRoles: plain(v.projectRoles) ? v.projectRoles : undefined, shares: plain(v.shares) ? v.shares : undefined }); // round 10: grants
    if (s.e2e && out.status === "active" && rank(out.role) >= RANK.admin) e2eMaintain(wsId, out).catch(e => reportSaveError(e, "space-keys", 1)); // step S8: link members in, rotations after a leave
    if (v.e2e && !s.e2e && out.status === "active") e2e().then(a => a.converted(wsId, v)).catch(() => {}); // WS4 G9: the owner turned on end-to-end encryption
    if (v.name && v.name !== s.name && out.role !== "guest") ensureEntry(wsId, v.name, s.host, s.spaceId);
    if (was === "pending" && out.status === "active") { toastOnce(SP("approved", "You were let into {name}.", { name: out.name })); sync(wsId).catch(() => {}); loadLive(); }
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
    stop(wsId); if (E2A) E2A.forget(wsId); if (meta()) meta().set("ws:" + wsId + ":e2e", undefined); // step S8: the space's E2E state (keys are memory only)
    try { await W.TrellisVault.del(vaultKey(wsId)); } catch (e) { /* gone */ }
    const c = Object.assign({}, conf()); c.list = Object.assign({}, listMap()); delete c.list[wsId]; saveConf(c);
    if (opts.removeData) {
      vsDrop(wsId, null); // C68
      const st = S.settings; if (W.OrgWs && W.OrgWs.active() === wsId) W.OrgWs.switchTo(DEF);
      Store.withOrigin("system", () => Store.batch(() => ["tasks", "projects", "pages"].forEach(coll => Object.values(Store.all(coll)).filter(r => r && r.workspaceId === wsId).forEach(r => Store.delete(coll, { id: r.id, deletedAt: Date.now() })))));
      st.workspaces = (st.workspaces || []).filter(w => w && w.id !== wsId); st.areas = (st.areas || []).filter(a => !a || a.workspaceId !== wsId);
      if (typeof TWJ === "object" && TWJ.clear) TWJ.clear(wsId); // its undo journal goes with it (red team R11-05)
      if (saveSettings) saveSettings();
    }
    rerender();
  }

  /* ---------- sync: one engine per space ---------- */
  const SM = () => TrellisSyncMerge;
  /** The records of workspace wsId as a snapshot-like state {tasks, projects, pages, settings: {}}. */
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
  /**
   * Restricted projects (server/src/space-share.js viewOf; CONTRACT.md "Restricted projects"): drop this device's copies of
   * records the space's server no longer shows this member ({coll, id} list): removed as a remote apply (nothing logged or
   * pushed), with no tombstone kept anywhere (so the record comes back whole if access returns, and no delete ever reaches
   * the space), and its personal view state goes. A record of another workspace with the same id is not touched.
   * Returns the number dropped.
   */
  function hideRecords(wsId, list) {
    const ops = (Array.isArray(list) ? list : []).filter(x => x && REC[x.coll] && typeof x.id === "string").filter(x => { const r = Store.get(x.coll, x.id); return !!r && r.workspaceId === wsId; }).map(x => ({ coll: x.coll, kind: "delete", rec: { id: x.id, deletedAt: Date.now() } }));
    if (!ops.length) return 0;
    const ids = new Set(ops.map(o => o.rec.id));
    T.hiding = true; T.applying = wsId;
    try { Store.withOrigin("remote", () => Store.applyRemote(ops)); } finally { T.applying = null; T.hiding = false; }
    vsDrop(wsId, ids);
    // the storage backend notes every purge as a tombstone (js/core/storage.js, flushed in a microtask): not for a hide
    const untomb = () => { const m = meta(); if (!m) return; [ "ws:" + wsId + ":tombstones", "tombstones"].forEach(k => { const tb = m.get(k, null); if (tb && [...ids].some(id => own(tb, id))) { const o = Object.assign({}, tb); ids.forEach(id => { delete o[id]; }); m.set(k, o); } }); };
    untomb(); Promise.resolve().then(() => setTimeout(untomb, 0));
    redrawHidden(ids); rerender(); return ops.length;
  }
  /** After a hide: when a hidden record is on screen (its row in the open list or the sidebar, or the open drawer), close the
   *  drawer, empty it, and redraw now instead of on the next frame (round 11 observation: the task of a newly restricted
   *  project stayed drawn in the open list until the next navigation). */
  function redrawHidden(ids) {
    const d = W && W.document; if (!d || !d.body || !S.ready) return;
    const shown = [...ids].some(id => d.querySelector(`#viewBody [data-id="${CSS.escape(id)}"], #side [data-id="${CSS.escape(id)}"]`));
    const dr = d.getElementById("drawer");
    if (S.openId && ids.has(S.openId)) { try { closeDrawer(); } catch (e) { /* no drawer */ } }
    if (dr && dr.hidden && [...ids].some(id => dr.innerHTML.includes(id))) dr.replaceChildren();
    if (shown) { try { render(); } catch (e) { console.error(e); } }
  }
  /** Apply a merge plan (SM().planApply: the puts and deletes per collection) to the space's records; → what applySpace gives. */
  const applyPlan = (wsId, plan) => { const ops = []; [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([c, p, d]) => { plan[p].forEach(rec => ops.push({ coll: c, rec })); plan[d].forEach(([id, ts]) => ops.push({ coll: c, kind: "delete", rec: { id, deletedAt: ts } })); }); return applySpace(wsId, ops); };
  /** The space's snapshot exchange: read the server's copy, merge it with this space's records here, apply, upload the
      result with ?delta=<node>:<seq> (the server then knows this device's position); records the server answers in `hide`
      (restricted projects) are dropped here. Never for an end-to-end space (its records would leave in plain text). */
  async function snapshotX(wsId, client, seq, node, key) {
    if ((get(wsId) || {}).e2e) throw { code: "tool_error", message: "Sealed sync only" };
    const m = meta(); const vm = TrellisDeltaSync.wsMeta(m, wsId); const now = Date.now();
    const local = SM().buildSnapshotFrom(stateOf(wsId), Object.assign(vm.all(), { deviceId: TS().deviceId(), deviceName: myName(), syncGroups: { off: SM().SYNC_KEYS.slice() } }), now);
    ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => vm.set(k, local.meta[k]));
    const snap = local.snapshot; snap.settings = {}; snap.settingsMeta = {}; snap.settingsTombstones = {};
    const g = await client.pull();
    const srv = g && plain(g.snapshot) && g.snapshot.format === "trellis-sync" ? g.snapshot : null;
    const merged = srv ? SM().mergeSnapshots(snap, srv, { now }).snapshot : snap;
    const plan = SM().planApply(stateOf(wsId), merged, { base: snap, skip: SM().SYNC_KEYS.slice() });
    applyPlan(wsId, plan);
    vm.set("tombstones", Object.assign({}, merged.tombstones || {}));
    const up = Object.assign({}, merged, { settings: {}, settingsMeta: {}, settingsTombstones: {}, deviceId: snap.deviceId, deviceName: snap.deviceName, savedAt: now });
    const q = seq != null ? "delta=" + node + ":" + seq + "&dk=" + TrellisDeltaSync.nodeKey(vm, node) : null;
    const r = await client.push(up, { query: q });
    if (r && Array.isArray(r.hide)) hideRecords(wsId, r.hide);
    return { delta: (r && r.delta) || null };
  }
  /** The delta-sync engine of space wsId (read-only for ro), made for its server, member token and node and reused
   * while those stay the same; null without a token or node, or for an e2e space whose handle is not loaded yet. */
  function engineFor(wsId, ro) {
    const s = get(wsId); const tok = tokenOf(wsId); if (!s || !tok || !s.node) return null;
    const cur = T.engines.get(wsId); if (cur && cur.tok === tok && cur.host === s.host && cur.ro === !!ro) return cur.engine;
    const client = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: s.host, token: tok });
    const eh = s.e2e && E2A ? E2A.cached(wsId) : null; if (s.e2e && !eh) return null; // (sync() loads the handle first)
    const key = "space|" + s.host + "|" + s.spaceId;
    const engine = TrellisDeltaSync.create({
      ws: wsId, store: Store, oplog: TrellisCrdt.oplog, meta: meta(), node: s.node, key, device: TS().deviceId(),
      request: body => client.delta(body),
      applyRemote: ops => applySpace(wsId, ops),
      hide: list => hideRecords(wsId, list), // restricted projects: records the server no longer shows this member
      snapshot: seq => snapshotX(wsId, client, seq, s.node, key),
      settings: () => ({}), skip: () => SM().SYNC_KEYS.slice(), // a space syncs records only: none of its settings are applied here
      enabled: () => TrellisCrdt.enabled(),
      // step S8: an end-to-end encrypted space syncs sealed v4 batches and snapshots (spaces-e2e.js codec); read-only
      // until this device's key is in the roster as an editor or above
      codec: eh ? eh.h.codec({ readOnly: !!ro }) : undefined,
      encSnapshot: eh ? x => E2A.snap(wsId, client, x, !!ro, eh.h) : undefined,
    });
    T.engines.set(wsId, { engine, tok, host: s.host, ro: !!ro });
    return engine;
  }
  /** One sync of a space. Resolves {ok, mode, …} or {state: "removed" | "forbidden" | "pending" | …}; never throws for a state. */
  async function sync(wsId) {
    const s = get(wsId); if (!s) return { state: "unknown" };
    if (s.status !== "active") return { state: s.status || "removed" };
    if (s.role === "guest") return { state: "guest" }; // round 10: a guest pulls nothing (its shared pages are read one by one)
    // asked for during a run: one more run after it (shared by every such call), so changes made since it began are sent
    if (T.busy.get(wsId)) { let q = T.again.get(wsId); if (!q) T.again.set(wsId, (q = T.busy.get(wsId).catch(() => {}).then(() => { T.again.delete(wsId); return sync(wsId); }))); return q; }
    const run = (async () => {
      try { if (syncFlushSaves) syncFlushSaves(); } catch (e) { /* no pending saves */ }
      let pull = !editAny(wsId); // viewers and commenters only read (S4), unless a project role lets them edit there (round 10)
      let ro = false;
      if (s.e2e) { try { ro = await e2ePrepare(wsId); } catch (e) { const st = noteState(wsId, e); patchSpace(wsId, { lastError: String((e && (e.message || e.code)) || e).slice(0, 300) }); if (st) return { state: st, status: e.status }; throw e; } pull = false; } // step S8: sealed engine for every role
      const eng = pull ? null : engineFor(wsId, ro); if (!pull && !eng) return { state: "no_token" };
      try {
        const r = pull ? await pullOnly(wsId) : await eng.sync();
        if (s.e2e) await e2eAfter(wsId); // sealed comment operations
        patchSpace(wsId, { lastSyncAt: Date.now(), lastError: null, lastMode: r.mode, lastFallback: r.fallback || null });
        // names and roles of the members, now and then; a member that may not write reads its role at every sync (a pull
        // brings no refusal that would tell it of a promotion; the roster is also read for unknown names, so the 60 s rule
        // alone could keep a promoted viewer read-only for long)
        if (!s.checkedAt || Date.now() - s.checkedAt > (pull ? (T.test.roleMs ?? 5000) : 60000)) refresh(wsId).catch(() => {});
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
  /** Sync space wsId after ms, replacing a sync already scheduled for it. */
  function schedule(wsId, ms) {
    if (T.test.noTimers) return;
    clearTimeout(T.timers.get("sync:" + wsId));
    T.timers.set("sync:" + wsId, setTimeout(() => { sync(wsId).catch(() => {}); }, ms));
  }

  /* ---------- C68: this member's own My Day / Focus / Pin / list ranks of space tasks (CONTRACT.md "Personal view state on
     shared tasks"): settings.memberView {"<wsId>:<taskId>|<field>": {v, updatedAt}}, never on the record ---------- */
  const VF = ["myDay", "focused", "focusOrder", "pinned"], VD = { myDay: null, focused: false }, NOPOS = Object.freeze({});
  const pk = k => k === "board" || String(k).startsWith("r:"); // the personal ranks in pos
  const pick = (o, f) => { const p = {}; Object.keys(plain(o) ? o : {}).forEach(k => { if (f(k)) p[k] = o[k]; }); return p; };
  const vmap = () => (plain(S.settings && S.settings.memberView) ? S.settings.memberView : NOPOS);
  const vkey = (r, k) => r.workspaceId + ":" + r.id + "|" + k;
  const vsGet = (r, k) => { if (k !== "pos" && !VF.includes(k)) return r[k]; const e = vmap()[vkey(r, k)]; return e ? e.v : k === "pos" ? NOPOS : VD[k]; };
  const VJ = v => JSON.stringify(v == null || v === false ? null : v);
  let vsDue = false;
  const vsSave = () => { if (!vsDue) { vsDue = true; Promise.resolve().then(() => { vsDue = false; saveSettings(); }); } };
  /** Store this member's own view value k (My Day, Focus, pin or ranks) of space task r in settings.memberView (removed
   * when empty) with a time stamp; saves on the next microtask when it changed. */
  function vsSet(r, k, v, at) {
    const st = S.settings; if (!st) return; const m = plain(st.memberView) ? st.memberView : (st.memberView = {}); const key = vkey(r, k);
    const none = v == null || v === false || (k === "pos" && !Object.keys(v).length);
    if (none ? !own(m, key) : own(m, key) && VJ(m[key].v) === VJ(v)) return;
    if (none) delete m[key]; else m[key] = { v: SJ.or(JSON.stringify(v), null), updatedAt: at || Date.now() };
    vsSave();
  }
  /** Drop the entries of records ids (null: all) of workspace ws. */
  function vsDrop(ws, ids) { const m = vmap(); let n = 0; Object.keys(m).forEach(k => { const c = k.indexOf(":"); if (k.slice(0, c) === ws && (!ids || ids.has(k.slice(c + 1, k.lastIndexOf("|"))))) { delete m[k]; n++; } }); if (n) vsSave(); }
  /* Before an edit (updateTask, completion) the record object carries this member's values, so the edit rules see them;
     vsDivert then compares with these (HYD), moves changes to the overlay and puts the record's own values back. */
  const HYD = new WeakSet();
  /** Put this member's own view values onto a space task record read from the store (and remember it as hydrated). */
  function vsHydrate(t) { if (!isSpaceRec(t)) return; HYD.add(t); VF.forEach(k => { t[k] = vsGet(t, k); }); t.pos = Object.assign(pick(t.pos, k => !pk(k)), vsGet(t, "pos")); }
  const VSKIP = ["remote", "load", "migrate", "restore", "sandbox"];
  /** Store interceptor for a local put of a space task: personal view fields that changed go to settings.memberView and
   * the record keeps its committed values, so they never reach the shared record. */
  function vsDivert(op, os) {
    const r = op.rec;
    if (op.coll !== "tasks" || op.kind !== "put" || !r || r.id == null || T.applying || !isSpaceRec(r) || os.some(o => VSKIP.includes(o))) return;
    const j = curJson("tasks", r.id); const prev = j === undefined ? {} : SJ.or(j, null); if (!prev) return;
    let moved = false; const hy = HYD.has(r); HYD.delete(r);
    VF.forEach(k => { const a = j === undefined ? VD[k] : prev[k]; if (VJ(hy ? vsGet(r, k) : a) !== VJ(r[k])) vsSet(r, k, r[k]); if (VJ(a) === VJ(r[k])) return; if (a === undefined) delete r[k]; else r[k] = a; moved = true; });
    const pa = plain(prev.pos) ? prev.pos : {}, pb = plain(r.pos) ? r.pos : {}, po = hy ? vsGet(r, "pos") : pa; let pm = null;
    new Set(Object.keys(pa).concat(Object.keys(pb), Object.keys(po))).forEach(k => { if (!pk(k)) return; if (VJ(pa[k]) !== VJ(pb[k])) moved = true; if (VJ(po[k]) === VJ(pb[k])) return; pm = pm || Object.assign({}, vsGet(r, "pos")); if (pb[k] == null) delete pm[k]; else pm[k] = pb[k]; });
    if (pm) vsSet(r, "pos", pm);
    if (moved) { const np = Object.assign(pick(pb, k => !pk(k)), pick(pa, pk)); if (plain(prev.pos) || j === undefined || Object.keys(np).length) r.pos = np; else delete r.pos; }
    if (moved && j !== undefined && !changedKeys(prev, r).length) op.reject = "view state"; // only this member's view changed: nothing to write
  }
  /* First sweep on a device: the values its space records carry become this member's entries (stamped 1: any real edit on
     another of their devices wins); then the entries of a space none of their devices is in go. */
  function vsSweep() {
    const m = meta(); if (!m) return;
    if (!m.get("vsMig", false)) {
      Object.values(Store.all("tasks")).forEach(t => { if (isSpaceRec(t) && get(t.workspaceId)) VF.concat("pos").forEach(k => { if (!own(vmap(), vkey(t, k))) vsSet(t, k, k === "pos" ? pick(t.pos, pk) : t[k], 1); }); });
      m.set("vsMig", true);
    }
    new Set(Object.keys(vmap()).map(k => k.slice(0, k.indexOf(":")))).forEach(ws => { if (!isSpaceWs(ws)) vsDrop(ws, null); });
  }

  /* ---------- hooks (each returns at once while no space exists) ---------- */
  let installed = false;
  const curJson = (coll, id) => (Store.committed ? Store.committed(coll, id) : undefined);
  /** Install the hooks that make spaces work, once (each returns at once while no space exists): the Shared with me
   * route, stamping and logging under the space's node, workspace boundaries for local writes and the personal sync,
   * view state, syncing soon after a local change, read-only guards for viewers and the space banner. */
  function install() {
    if (installed || !W || !Store) return; installed = true;
    // round 10: "Shared with me" (pages shared with this member or guest, js/spaces/share-ui.js, loaded on first use)
    if (Array.isArray(ROUTES) && Array.isArray(NAV_EXTRA)) {
      ROUTES.push(r => (r === "shared" ? { kind: "shr-list", title: LX("r10c.sharedNav", "Shared with me"), sub: LX("r10c.sharedSub", "Pages people in your shared spaces shared with you."), noQuickAdd: true } : null));
      BODY["shr-list"] = () => { loadShare().then(() => { if (S.route === "shared") renderBody(); }, () => {}); return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; };
      NAV_EXTRA.push({ group: "extras", route: "shared", label: LX("r10c.sharedNav", "Shared with me"), icon: "people" });
      ["shr-open", "shr-proj"].forEach(n => { if (!ACT[n]) ACT[n] = (el, e, c) => loadShare().then(() => ACT[n](el, e, c)); });
    }
    // js/sync/crdt.js: a space record's writes are stamped and logged under the space's node and sequence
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
    // C68: this member's view state of space tasks (above)
    Store.intercept(vsDivert, Store.PRIO.INTERCEPT);
    Pipes.add("task:patch", (p, t, o) => { if (!(o && o.soon) && any()) vsHydrate(t); return p; });
    Hooks.on("task:complete", c => { if (any()) vsHydrate(Store.get("tasks", c.id)); });
    ["compile", "search"].forEach(k => Layers.add("filter:" + k, (a, inner) => inner([a[0], Object.assign({ vs: VS }, a[1] || {})])));
    SWEEP_HOOKS.push(vsSweep);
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
      roleGuard(op, s, j);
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
        if (op.kind === "delete" && !T.hiding) { // (a hide keeps no tombstone: hideRecords)
          vsDrop(w, new Set([String(op.id)]));
          const m = meta(); const k = "ws:" + w + ":tombstones"; const tb = Object.assign({}, m.get(k, {}) || {}); tb[op.id] = Math.max(tb[op.id] || 0, (op.rec && op.rec.deletedAt) || Date.now()); m.set(k, tb);
          const pt = m.get("tombstones", {}) || {}; if (own(pt, op.id)) { const o = Object.assign({}, pt); delete o[op.id]; m.set("tombstones", o); } // js/core/storage.js recorded it for the personal library: not its id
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
    }, 20); // after js/projects/bookmarks.js (10)
    if (typeof AFTER === "object" && AFTER) AFTER.push(() => { if (any() || W.document.body.classList.contains("sp-ro") || W.document.body.classList.contains("sp-co")) applyMode(); });
    try {
      const st = W.document.createElement("style"); st.id = "sp-style";
      st.textContent = `.sp-banner{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}.sp-banner-ro{border-color:var(--warn)}
body.sp-ro #viewBody :is(input,textarea,select):not(.sp-banner *),body.sp-ro #drawer :is(input,textarea,select),body.sp-co #viewBody :is(input,textarea,select):not(.sp-banner *):not(${COMPOSER}),body.sp-co #drawer :is(input,textarea,select):not(${COMPOSER}){pointer-events:none;opacity:.6}
body.sp-ro :is(#viewBody,#drawer,#modalWrap) [contenteditable="true"],body.sp-co :is(#viewBody,#drawer,#modalWrap) [contenteditable="true"]:not(${COMPOSER}){caret-color:transparent}
body.sp-ro #qaForm,body.sp-co #qaForm{opacity:.5;pointer-events:none}`;
      (W.document.head || W.document.documentElement).appendChild(st);
    } catch (e) { /* no page */ }
    // Read-only blocks edits, not selection (round-3 audit fix, FULL-PLANE bug 4, FULL-AFFINE B3): viewers and commenters
    // select text with the mouse in editors (a commenter then gets the Comment button) and click into every comment
    // composer; key presses and input events that would change an editor are stopped here (roleGuard still puts back any
    // write that gets through).
    try {
      /* Every contenteditable editor counts, wherever it is mounted (R10-05: the Peek view and other modals, synced embeds,
         board notes, not only #viewBody and #drawer; and the project dialog's fields): the record it edits decides (the innermost marker below: an embedded
         space page inside a personal page is read-only, a personal page in a space's Peek is not); an editor with no marker
         follows the open workspace's mode. COMPOSER (the comment boxes) is never inert for a commenter. The role is read at
         each key press, so a promoted member types at once (R3S-04). */
      const PJ_FORM = 'form[data-form="pj-project"]'; // the project dialog: its notes and fields (a textarea, not contenteditable)
      const MARK = [["[data-afp-page]", "pages", el => el.dataset.afpPage], [".dxr-peek[data-pid]", "pages", el => el.dataset.pid], [".w11n-embed[data-w11n-src]", "pages", el => el.dataset.w11nSrc], ["[data-afp-task]", "tasks", el => el.dataset.afpTask], [PJ_FORM, "projects", el => el.dataset.id || null], ["#drawer", "tasks", () => S.openId]];
      const MARKS = MARK.map(m => m[0]).join(", ");
      const m0 = ce => { const el = ce.closest(MARKS); const m = el && MARK.find(x => el.matches(x[0])); return m ? m[1] : "tasks"; }; // the record's collection
      const recOfEd = ce => { const el = ce.closest(MARKS); const m = el && MARK.find(x => el.matches(x[0])); const id = m && m[2](el); return id != null ? Store.get(m[1], String(id)) || null : null; };
      const roEd = t => {
        const b = W.document.body; if (!b || !t || !t.closest) return false;
        let ce = t.closest('[contenteditable="true"]'), field = false;
        if (!ce && t.matches && t.matches("textarea, input") && t.closest(PJ_FORM)) { ce = t; field = true; }
        if (!ce) return false;
        const r = recOfEd(ce); let role;
        if (r) { if (!isSpaceWs(r.workspaceId)) return false; const rr = recRank(r.workspaceId, m0(ce), r); if (rr >= RANK.editor) return false; role = rr === RANK.commenter ? "commenter" : "viewer"; }
        else if (field) return false; // a new project: roleGuard files it in Personal
        else if (b.classList.contains("sp-ro")) role = "viewer"; else if (b.classList.contains("sp-co")) role = "commenter"; else return false;
        return !(role === "commenter" && t.closest(COMPOSER));
      };
      const NAV = /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Escape|Tab|Shift|Control|Alt|Meta|CapsLock|F\d+)$/;
      W.document.addEventListener("beforeinput", e => { if (roEd(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      W.document.addEventListener("keydown", e => { if (!roEd(e.target) || NAV.test(e.key) || ((e.ctrlKey || e.metaKey) && /^[acf]$/i.test(e.key))) return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
      ["paste", "cut", "drop"].forEach(t => W.document.addEventListener(t, e => { if (roEd(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true));
    } catch (e) { /* no page */ }
    setInterval(() => { if (!T.test.noTimers && active() && (!W.document || W.document.visibilityState !== "hidden")) { syncAll(); loadLive(); } }, 30000); // noTimers is read at each tick: a test sets it after start-up
    setTimeout(() => { loadLive(); autoCollab(); }, 0); // the live channel (live.js) and collab.js for the spaces this device is in
    list().forEach(s => { if (s.status === "pending") poll(s.wsId); });
  }

  /* ---------- S4: viewers and commenters (the server refuses their writes; the device does not make them) ---------- */
  const IGNORE = { updatedAt: 1, _clk: 1, modifiedBy: 1, activity: 1 };
  /** The top-level keys whose values differ (bookkeeping left out). */
  const changedKeys = (a, b) => [...new Set(Object.keys(a || {}).concat(Object.keys(b || {})))].filter(k => !IGNORE[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  /** A commenter's change to a record's comments → the comment requests (add / edit / delete its own). */
  function commentOps(prev, next) {
    const P = new Map((Array.isArray(prev) ? prev : []).filter(c => c && c.id).map(c => [c.id, c])), N = new Map((Array.isArray(next) ? next : []).filter(c => c && c.id).map(c => [c.id, c]));
    const out = [];
    N.forEach((c, id) => {
      const p = P.get(id);
      if (!p) out.push({ op: "add", comment: Object.assign({ id: String(id).slice(0, 40), text: String(c.text || "") }, c.parent ? { parent: c.parent } : {}, c.bid ? { bid: c.bid, start: c.start | 0, end: c.end | 0, quote: String(c.quote || "") } : {}) });
      else if (p.text !== c.text || !!p.resolved !== !!c.resolved) out.push({ op: "edit", comment: Object.assign({ id }, p.text !== c.text ? { text: String(c.text || "") } : {}, !!p.resolved !== !!c.resolved ? { resolved: !!c.resolved } : {}) });
    });
    P.forEach((c, id) => { if (!N.has(id)) out.push({ op: "delete", comment: { id } }); });
    return out;
  }
  /** Comments go through POST /v1/spaces/:id/comments, one by one; then the space is read again. */
  function sendComments(wsId, coll, id, ops) {
    T.commentQ = (T.commentQ || Promise.resolve()).then(async () => {
      for (const o of ops) { try { await api(wsId, "POST", spacePath(wsId, "/comments"), Object.assign({ coll, id }, o)); } catch (e) { toastOnce(SP("cmFail", "The comment was not saved: {error}", { error: String((e && e.message) || e) })); } }
      await sync(wsId).catch(() => {});
    });
    return T.commentQ;
  }
  /**
   * A local write to a space this member may not edit (viewer, commenter, pending, removed): the record is put back as it
   * was (the in-memory copy the screen changed too); a commenter's change to comments only is sent as comment requests
   * instead; a new record made in such a space stays on this device, in Personal. So no entry the server would refuse is
   * ever logged (a refused push would stop the space's sync).
   */
  function roleGuard(op, s, j) {
    const wsId = op.rec.workspaceId; if (!s) return;
    const sp0 = get(wsId); if (rank(roleOf(wsId)) >= RANK.editor && !(sp0 && plain(sp0.myProjects) && Object.keys(sp0.myProjects).length)) return; // (no project roles: the space role decides)
    // round 10: the rank on this record (a project role may raise or lower the space role), before and after the change
    let prev0 = null; if (j !== undefined) { try { prev0 = JSON.parse(j); } catch (e) { prev0 = null; } }
    const rr = Math.min(recRank(wsId, op.coll, op.rec), prev0 ? recRank(wsId, op.coll, prev0) : RANK.owner);
    if (rr >= RANK.editor) return;
    if (j === undefined) {
      // a record a background sweep makes (occurrences ahead, repeats, …) is refused, not filed in Personal: a copy of the
      // space's data would otherwise land in this member's own workspace and sync (red team R11-02)
      if (sweepRunning()) { op.reject = "read-only space"; return; }
      delete op.rec.workspaceId; toastOnce(SP("roNew", "This space is read-only for you: the new item was added to Personal.")); return;
    }
    const prev = prev0; if (!prev) return;
    const keys = changedKeys(prev, op.rec);
    if (!keys.length) return;
    if (rr === RANK.commenter && keys.every(k => k === "comments")) { const ops = commentOps(prev.comments, op.rec.comments); if (ops.length) (s.e2e ? sendCommentsE2E : sendComments)(wsId, op.coll, String(op.rec.id), ops, prev.comments); }
    else toastOnce(SP("roEdit", "This space is read-only for you: the change was not saved."));
    Object.keys(op.rec).forEach(k => { delete op.rec[k]; }); Object.assign(op.rec, prev);
  }
  /** Sync of a member that may not write: read the space's copy (only when it changed: ETag) and take it as it is; this
      device's own entries for the space are dropped (the server would refuse them). */
  async function pullOnly(wsId) {
    const s = get(wsId); const tok = tokenOf(wsId); if (!s || !tok) return { state: "no_token" };
    const m = meta(); const mark = TrellisCrdt.oplog.mark(wsId); if (mark) await TrellisCrdt.oplog.compact(mark, wsId);
    if (m.get("ws:" + wsId + ":deltaSnap", false)) m.set("ws:" + wsId + ":deltaSnap", false);
    // (a local change was dropped: read the copy even if it did not change, to put this device's record back)
    let res; try { res = await fetch(s.host + "/v1/data", { headers: Object.assign({ Authorization: "Bearer " + tok, Accept: "application/json" }, s.viewEtag && !mark ? { "If-None-Match": s.viewEtag } : {}), cache: "no-store" }); }
    catch (e) { throw httpErr(0, null, SP("unreach", "The space's server can't be reached.")); }
    if (res.status === 304) return { mode: "pull", applied: 0 };
    const text = await res.text(); const json = text ? SJ.or(text, null, { maxDepth: 1024 }) : null;
    if (!res.ok) { const e = httpErr(res.status, json); noteState(wsId, e); throw e; }
    if (!plain(json) || json.format !== "trellis-sync") return { mode: "pull", applied: 0 };
    // restricted projects: a copy the server filtered for this member (scoped) is all it may see: records here it leaves
    // out (a member that only reads creates none) are dropped without a tombstone
    if (json.scoped === true) { const gone = []; ["tasks", "projects", "pages"].forEach(c => { const srv = plain(json[c]) ? json[c] : {}; const tb = plain(json.tombstones) ? json.tombstones : {}; Object.keys(stateOf(wsId)[c]).forEach(id => { if (!own(srv, id) && !own(tb, id)) gone.push({ coll: c, id }); }); }); hideRecords(wsId, gone); }
    const plan = SM().planApply(stateOf(wsId), json, { skip: SM().SYNC_KEYS.slice() });
    const n = applyPlan(wsId, plan);
    patchSpace(wsId, { viewEtag: res.headers.get("ETag") || null });
    return { mode: "pull", applied: n };
  }
  /** The open space's mode on screen: a banner (role, space, why editing is off) and the editing controls turned off for
      viewers / commenters (roleGuard is what keeps a write from happening; this explains it). */
  /** The read-only classes on <body> and the quick-add box: set at once on every role change (the view itself may not be
      drawn again while the person's caret is in an editor, round-3 fix: a promoted viewer could otherwise not type). */
  function applyRole() {
    if (!W.document || !W.document.body) return null;
    const ws = openWs(); const s = isSpaceWs(ws) ? get(ws) : null; const role = s ? roleOf(ws) : null;
    const ro = !!s && rank(role) < RANK.editor;
    W.document.body.classList.toggle("sp-ro", ro && role !== "commenter");
    W.document.body.classList.toggle("sp-co", ro && role === "commenter");
    const qa = W.document.getElementById("qa"); if (qa) { qa.disabled = ro; qa.title = ro ? SP("roQa", "This shared space is read-only for you.") : ""; }
    return { ws, s, role, ro };
  }
  /** Show the banner of the open space above the view: the member's role, or the viewer, pending or removed note, with
   * a Manage button. */
  function applyMode() {
    const m = applyRole(); if (!m) return;
    const { ws, s, role, ro } = m;
    const vb = W.document.getElementById("viewBody"); if (!vb) return;
    const old = vb.querySelector(":scope > [data-sp-banner]"); if (old) old.remove();
    if (!s) return;
    const name = s.name || s.spaceId;
    const txt = role === "viewer" ? SP("ro.viewer", "View only: you are a viewer in {name}. Editing is turned off here; an admin can make you an editor.", { name })
      : role === "commenter" ? SP("ro.commenter", "Comments only: you are a commenter in {name}. You can add, edit and delete your own comments; everything else is read-only.", { name })
      : role === "pending" ? SP("ro.pending", "Waiting for an admin to let you into {name}.", { name })
      : ro ? SP("ro.removed", "You are no longer a member of {name}. This copy is read-only.", { name })
      : SP("ro.member", "Shared space {name} · your role: {role}", { name, role: SP("r." + role, role) });
    const b = W.document.createElement("div"); b.className = "banner sp-banner" + (ro ? " sp-banner-ro" : ""); b.dataset.spBanner = "1"; b.setAttribute("role", "status");
    const t = W.document.createElement("span"); t.textContent = txt; b.appendChild(t);
    const btn = W.document.createElement("button"); btn.type = "button"; btn.className = "btn sm"; btn.dataset.act = "sp-open"; btn.dataset.v = ws; btn.textContent = SP("manage", "Manage"); b.appendChild(btn);
    vb.insertBefore(b, vb.firstChild);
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
  /** A member id → its name in a space this device belongs to ("you" for this device's own member; a removed member keeps
      the name the space knew: the server lists them as `former`). */
  function memberName(id) {
    if (typeof id !== "string" || !/^m[0-9a-f]{16}$/.test(id)) return null;
    for (const s of list()) { if (s.memberId === id) return SP("you", "You"); const m = (s.members || []).find(x => x.id === id); if (m) return m.name || null; }
    for (const s of list()) { const m = (s.former || []).find(x => x.id === id); if (m && m.name) return m.name; }
    // someone who joined since the list was read: read it again at once (at most every 3 s per space; the live channel's
    // "member" event also reads it the moment someone joins, round-3 audit fix)
    list().forEach(s => { if (s.status === "active" && (!s.checkedAt || Date.now() - s.checkedAt > (T.test.namesMs ?? 3000)) && !T.timers.get("names:" + s.wsId)) T.timers.set("names:" + s.wsId, setTimeout(() => { T.timers.delete("names:" + s.wsId); refresh(s.wsId).catch(() => {}); }, 0)); });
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
  /** Notes of a space workspace hold remote images until clicked (js/security/client-hardening.js). */
  const holdImages = () => active() && isSpaceWs(openWs());
  /** Toast msg unless another toast from here went out in the last 1.5 s. */
  function toastOnce(msg) { if (!W || !toast) return; const t = Date.now(); if (t - T.toastAt < 1500) return; T.toastAt = t; try { toast(msg); } catch (e) { /* no view */ } }
  function rerender() { try { if (W && scheduleRender && S.ready) { applyRole(); scheduleRender(); } } catch (e) { /* no view */ } }

  /* ---------- UI: the join link, Settings → Sync → Shared spaces (the members screens: spaces-ui.js) ---------- */
  let uiP = null, UI = null;
  /** spaces-ui.js registers itself here when it has loaded. */
  const registerUI = u => { UI = u; };
  /** Load js/spaces/spaces-ui.js once; resolves with its API. */
  function loadUI() {
    if (UI) return Promise.resolve(UI);
    if (!uiP) uiP = new Promise((res, rej) => { const s = W.document.createElement("script"); s.src = "js/spaces/spaces-ui.js"; s.async = true; s.onload = () => (UI ? res(UI) : rej(new Error("spaces-ui"))); s.onerror = () => { uiP = null; rej(new Error("spaces-ui")); }; W.document.head.appendChild(s); });
    return uiP;
  }
  /* ---------- the live channel (step S6: live.js, loaded on demand once a space is active on this device) ---------- */
  let liveP = null, LIVE = null;
  const registerLive = l => { LIVE = l; };
  /** Load live.js when this device is an active member of a space (never otherwise: personal-only use pays nothing). */
  function loadLive() {
    if (LIVE || liveP || !W || !W.document || T.test.noLive || !list().some(s => s.status === "active")) return liveP;
    liveP = new Promise((res, rej) => { const s = W.document.createElement("script"); s.src = "js/spaces/live.js"; s.async = true; s.onload = () => (LIVE ? res(LIVE) : rej(new Error("live"))); s.onerror = () => { liveP = null; rej(new Error("live")); }; W.document.head.appendChild(s); });
    liveP.catch(() => {});
    return liveP;
  }
  /** A member request to the space's server with the member token in the header (live.js: the stream and its messages). */
  function authFetch(wsId, path, init) {
    const s = get(wsId); const tok = tokenOf(wsId); if (!s || !tok) return Promise.reject(httpErr(401, { code: "no_token" }));
    const i = Object.assign({ cache: "no-store" }, init || {}); i.headers = Object.assign({}, i.headers || {}, { Authorization: "Bearer " + tok });
    return fetch(s.host + path, i);
  }
  /* round "collab": js/spaces/collab.js (members as people, chat, notices, sharing), loaded once a space is active */
  let COL = null;
  const registerCollab = c => { COL = c; };
  const loadCollab = () => (COL ? Promise.resolve(COL) : lzJS("spaces/collab").then(() => COL));
  /** js/spaces/share-ui.js: "Shared with me", the page viewer and editor, People with access, project roles (round 10). */
  const accounts = () => lzJS("spaces/space-accounts").then(() => TrellisSpaceAccounts); // WS4 G10
  const loadShare = () => (W.TrellisShareUI ? Promise.resolve(W.TrellisShareUI) : lzJS("spaces/share-ui").then(() => W.TrellisShareUI));
  const autoCollab = () => { if (!T.test.noCollab && list().some(s => s.status === "active")) loadCollab().then(C => C.linkAll()).catch(() => {}); }; // (collab.js linkLibrary: on join and open)
  const col = (f, d) => (...a) => (COL ? COL[f](...a) : d === 1 ? a[0] : d);

  /* ---------- step S8: end-to-end encrypted spaces (spaces-e2e.js with lib/roster.js and identity.js, loaded on
     demand once this device holds or creates one: personal use and plain spaces load none of it) ---------- */
  let e2eP = null;
  const E2E_LIBS = [["lib/bytes.js", () => typeof TrellisBytes === "object"], ["lib/roster.js", () => typeof TrellisRoster === "object"], ["js/spaces/identity.js", () => typeof TrellisIdentity === "object"], ["lib/peer-proto.js", () => typeof TrellisPeerProto === "object"], ["lib/gc-mark.js", () => typeof TrellisGcMark === "object"], ["js/spaces/spaces-e2e.js", () => typeof TrellisSpacesE2E === "object"]];
  /** Load the end-to-end scripts (E2E_LIBS) in order after js/sync/sync-channels.js (TrellisSync.useChannels), skipping those
   * present; one shared load, reset after a failure. */
  function loadE2E() {
    if (E2E_LIBS.every(x => x[1]())) return TrellisSync.useChannels().then(() => true);
    if (!e2eP) e2eP = E2E_LIBS.reduce((p, [src, has]) => p.then(() => (has() ? null : new Promise((res, rej) => { const el = W.document.createElement("script"); el.src = src; el.async = true; el.onload = res; el.onerror = () => rej(new Error(src)); W.document.head.appendChild(el); }))), TrellisSync.useChannels())
      .then(() => { if (!E2E_LIBS.every(x => x[1]())) throw new Error("spaces-e2e"); return true; }).catch(e => { e2eP = null; throw e; });
    return e2eP;
  }
  let E2A = null; // the glue (spaces-e2e.js app()), once loaded
  /** The end-to-end app object (TrellisSpacesE2E.app with this file's helpers), loading the scripts first; made once. */
  const e2e = () => loadE2E().then(() => E2A || (E2A = TrellisSpacesE2E.app({ meta, plain, own, get, api, call, httpErr, roleOf, rank, RANK, canEdit, patchSpace, stateOf, applySpace, applyPlan, refresh, schedule, sync: w => sync(w), reseal: w => e2eReseal(w), toastOnce, SP, myName, TS, T, Store, DS: TrellisDeltaSync, SM: SM(), Identity: TrellisIdentity, Sync: TrellisSync, Roster: TrellisRoster })));
  const e2eOf = wsId => e2e().then(a => a.handle(wsId));
  const e2eJoin = (wsId, j, node) => e2e().then(a => a.join(wsId, j, node));
  const e2ePrepare = wsId => e2e().then(a => a.prepare(wsId));
  const e2eAfter = wsId => e2e().then(a => a.after(wsId));
  const e2eMaintain = (wsId, view) => e2e().then(a => a.maintain(wsId, view));
  const e2eAct = (wsId, what, x, y) => e2e().then(a => a.act(wsId, what, x, y));
  const sendCommentsE2E = (wsId, coll, id, ops, prev) => e2e().then(a => a.comments(wsId, coll, id, ops, prev));
  const e2eSeal = (wsId, msg, tab) => e2e().then(a => a.seal(wsId, msg, tab));
  const e2eOpen = (wsId, d) => e2e().then(a => a.open(wsId, d));
  /** After a rotation: the next sync seals a fresh snapshot under the new epoch (the server then drops the older batches). */
  function e2eReseal(wsId) { meta().set("ws:" + wsId + ":deltaSnap", true); schedule(wsId, 200); }
  const API = { recRank, editAny, isGuest, loadShare, vsGet, membersOf: col("membersOf", []), isMe: col("isMe", false), mentionNames: col("mentionNames", []), personLabel: col("personLabel", 1), personValue: col("personValue", 1), loadCollab, registerCollab, collab: () => COL, loadLive, loadE2E, e2eOf, e2eAct, e2eConvert: (wsId, pv) => e2e().then(a => a.convert(wsId, pv)), e2eKeys: () => e2e().then(a => a.pubKeys()), accounts, myName, restored: (wsId, n, h, s) => { if (get(wsId).role !== "guest") ensureEntry(wsId, n, h, s); afterJoin(wsId); }, e2eSeal, e2eOpen, e2eReseal, registerLive, authFetch, live: () => LIVE, openWs, readOnly: wsId => rank(roleOf(wsId)) < RANK.editor, commentOps, applyMode, active, any, list, get, isSpaceWs, isSpaceRec, ownRec, wsIdOf, parseJoin, preview, join, create, sync, syncAll, refresh, api, spacePath, forget, forExport, memberName, lastEditor, roleOf, canEdit, rank, holdImages, linkOf, hostLabel, cleanBase, loadUI, registerUI, patchSpace, conf, saveConf, applySpace, hideRecords, noteState, T, test: T.test, RANK, SP };
  if (W) {
    // a #join= link: read and cleared at once (the secret is in the fragment: it never reaches a server log or the history)
    // (the address as the event names it: the app's router may already have replaced an unknown #route by then)
    const takeJoin = ev => {
      // inbound boundary (lib/inbound.js): the address as text within 8 KB; parseJoin then allows only the invite's exact shape
      const url = TrellisInbound.text(String((ev && ev.newURL) || W.location.href), { max: 8192 }); if (!url) return; const at = url.indexOf("#join="); if (at < 0) return;
      const j = parseJoin(url.slice(at));
      try { if (String(W.location.hash || "").startsWith("#join=")) W.history.replaceState(null, "", W.location.pathname + W.location.search + "#" + (S.route || "")); } catch (e) { /* keep going */ }
      if (!j) { toastOnce(SP("badLink", "This is not a Trellis invite link.")); return; }
      const go = () => loadUI().then(U => U.joinFlow(j)).catch(() => toastOnce(SP("uiFail", "The shared-space screens could not load.")));
      if (S.ready) go(); else { const t = setInterval(() => { if (S.ready) { clearInterval(t); go(); } }, 100); }
    };
    W.addEventListener("hashchange", takeJoin, true);
    takeJoin(null); // a page opened with #join=: read before the app starts
    install(); // the hooks return at once while no space exists (on this device or in the synced workspace list)
    const pjOf = () => S.projects[(/^project-(.+)$/.exec(S.route || "") || [])[1]];
    PALETTE_PROVIDERS.push(() => [{ group: "Commands", label: () => { const p = pjOf(); if (!p || isSpaceRec(p)) throw 0; return SP("shareProject", "Share this project…"); }, run: () => setTimeout(() => ACT["sp-share"](null, null, {}), 0) }]);
    // Settings → Sync → Shared spaces (Labs)
    if (SETTINGS_SECTIONS) {
      if (W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF["sp-spaces"] = "sync";
      SETTINGS_SECTIONS.push({ id: "sp-spaces", title: () => SP("title", "Shared spaces (Labs)"), html: () => settingsHTML() });
    }
    if (ACT) {
      ACT["sp-on"] = el => { const c = Object.assign({}, conf(), { on: !!el.checked }); saveConf(c); rerender(); };
      ACT["sp-open"] = (el, e, c) => { loadUI().then(U => U.open(c && c.v ? c.v : null)).catch(() => toastOnce(SP("uiFail", "The shared-space screens could not load."))); };
      ACT["sp-share"] = (el, e, c) => { const p = c && c.v ? { id: c.v } : pjOf(); if (p) loadCollab().then(C => C.share(p.id), () => toastOnce(SP("uiFail", "The shared-space screens could not load."))); };
      ACT["sp-sync"] = (el, e, c) => { const id = c && c.v; (id ? sync(id) : syncAll()).then(() => { toastOnce(SP("synced", "Shared spaces synced.")); rerender(); }, err => toastOnce(String(err && err.message || err))); };
    }
  }
  /** Settings → Sync → Shared spaces (Labs): the help, the switch and the spaces on this device with role or state and
   * the last sync error. */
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
