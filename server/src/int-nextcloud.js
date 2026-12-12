"use strict";
/**
 * Nextcloud and other CalDAV / WebDAV accounts on the sync server (wave Q; docs/integrations/nextcloud.md,
 * docs/integrations/opendesk-lasuite.md). Off until the owner connects an account; TRELLIS_SYNC_NEXTCLOUD=0 turns every
 * route off. Full (server) sync tokens only.
 *
 * Sign-in: Nextcloud Login Flow v2. POST <server>/index.php/login/v2 → {poll: {token, endpoint}, login}; the person opens
 * `login` in their browser and approves Trellis there (no password is typed into Trellis); this server polls the endpoint
 * (POST token=…) until it answers {server, loginName, appPassword}. The app password is stored here (DATA_DIR/<ns>/
 * dav-accounts.json, 0600) and never returned; disconnecting revokes it (DELETE /ocs/v2.php/core/apppassword). The poll
 * endpoint and the server Nextcloud names must be on the origin the person typed (else the typed one is kept).
 * Other CalDAV servers (Open-Xchange / OX App Suite, SOGo, Radicale …): an address, user name and password.
 *
 * What an account does (each part opt-in, per calendar or switch):
 *   tasks     a remote task list (VTODO calendar) ↔ a Trellis project, two-way (src/int-dav-sync.js syncTaskList)
 *   events    one calendar ↔ dated tasks of chosen projects, two-way, with the app's calendar sync engine (syncEvents)
 *   files     list the Nextcloud files, link one to a task (a /f/<fileid> link, or a public share link) or fetch it to attach
 *   backup    a JSON copy of the library to a Nextcloud folder, daily and on request, keeping the newest N
 *   deck      add the account as a Nextcloud Deck task source (src/integrations.js, vendor/wave12-sources.js) with the same
 *             app password, so Deck cards need no second sign-in
 * Discovery: RFC 6764 /.well-known/caldav → current-user-principal → calendar-home-set (src/int-dav.js).
 *
 * REST under /v1/nextcloud (also routes /v1/chat-notify, src/int-chat-notify.js, and /v1/suites, src/int-suites.js):
 *   GET    /v1/nextcloud                               {enabled, accounts}
 *   POST   /v1/nextcloud/login {server}                {flowId, loginUrl}  (Login Flow v2 started)
 *   POST   /v1/nextcloud/login/poll {flowId}           {status: "pending"} | {status: "connected", account}
 *   POST   /v1/nextcloud/accounts {url, user, password, label}   another CalDAV account (discovered first)
 *   PATCH  /v1/nextcloud/accounts/:id {label, auto, calendars: [{url, mode, projectId}], events, backup}
 *   DELETE /v1/nextcloud/accounts/:id                  disconnect (and revoke a Nextcloud app password)
 *   POST   /v1/nextcloud/accounts/:id/discover         read the calendar list again
 *   POST   /v1/nextcloud/accounts/:id/deck             add the Nextcloud Deck task source
 *   POST   /v1/nextcloud/accounts/:id/backup           back up now
 *   GET    /v1/nextcloud/accounts/:id/files?path=      a folder's files
 *   POST   /v1/nextcloud/accounts/:id/files/link {path, public}   → {url, name}
 *   GET    /v1/nextcloud/accounts/:id/files/content?path=          the file (to attach)
 *   POST   /v1/nextcloud/sync {ids}                    sync now
 * Every request goes through src/safe-fetch.js (public https only, unless the host is in TRELLIS_SYNC_SOURCE_ALLOW_HOSTS or
 * TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS; pinned connections; time and size limits). Connect / disconnect go to the audit log.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { sealerFor, openFields, sealedText, SEALED_FILES } = require("./sealed-secrets");
const { createSafeFetch, isBlocked } = require("./safe-fetch");
const UNREACHABLE = "the Nextcloud server could not be reached (a server on a private network needs TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)";
const { createNsRunner } = require("./ns-runner");
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");
const { createDavClient } = require("./int-dav");
const { syncTaskList, syncEvents } = require("./int-dav-sync");
const { createChatNotify } = require("./int-chat-notify");
const { suitesRoute } = require("./int-suites");
let GX = null;
try { GX = require("../vendor/integrations-extra.js"); } catch { GX = null; }

const MAX_ACCOUNTS = 5, FLOW_TTL_MS = 20 * 60000, MAX_FLOWS = 200;
const MODES = ["off", "tasks", "events"];
const DEFAULT = () => ({ accounts: [] });
const { ymd: localDay } = require("../vendor/engine.js"); // local "YYYY-MM-DD"
const ID_RE = /^[\w-]{1,40}$/;
const failMsg = e => `${(e && e.code) || "error"}: ${String((e && e.message) || e).slice(0, 200)}`;

function createNextcloud({ store, service, config, clock = () => new Date(), logger = null, audit = () => {}, integrations = null, fetchImpl = null, lookup = null }) {
  const enabled = config.nextcloud !== false;
  const sf = createSafeFetch({ allowHosts: [...(config.sourceAllowHosts || []), ...(config.webdavAllowHosts || [])], allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", httpsOnly: true, redirect: "follow", timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, agent: "Trellis", lookup: lookup || undefined });
  const doFetch = fetchImpl || sf.fetch;
  const chat = createChatNotify({ store, service, config, clock, fetchImpl: doFetch, logger, audit });
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["dav-accounts.json"]; // app passwords sealed at rest (src/sealed-secrets.js)
  const flows = new Map(); // flowId → {ns, server, endpoint, token, at}

  const file = ns => path.join(store.nsDir(ns), "dav-accounts.json");
  async function load(ns) { try { return openFields(Object.assign(DEFAULT(), safeJsonParse(await fsp.readFile(file(ns), "utf8"), { maxDepth: 10 })), ns, SEALED.paths, sealer, "dav-accounts.json"); } catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); } }
  const update = (ns, fn) => store.withLock("dav:" + ns, async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), sealedText(c, ns, SEALED.paths, sealer)); return r === undefined ? c : r; });
  const acctView = a => ({ id: a.id, kind: a.kind, label: a.label || null, server: a.server, user: a.user, hasSecret: !!a.secret, connectedAt: a.connectedAt || null,
    calendars: (a.calendars || []).map(c => ({ url: c.url, name: c.name, comps: c.comps, color: c.color || null, mode: c.mode || "off", projectId: c.projectId || null })),
    events: Object.assign({ projects: [], inbox: false, importNew: false, importProjectId: null }, a.events), auto: a.auto || 0, files: a.kind === "nextcloud",
    backup: Object.assign({ on: false, folder: "Trellis backups", keep: 7, last: null }, a.backup), deckSource: a.deckSource || null,
    lastSync: a.lastSync || null, lastResult: a.lastResult || null, lastError: a.lastError || null });
  const view = c => ({ enabled, vendor: !!GX, accounts: c.accounts.map(acctView) });
  const dav = a => createDavClient({ fetch: doFetch, auth: { user: a.user, pass: a.secret } });
  const findAcct = (c, id) => { const a = c.accounts.find(x => x.id === id); if (!a) throw new HttpError(404, "unknown account"); return a; };

  /** A server address the person typed → its normalised base (origin + path, no trailing slash). */
  function serverBase(raw) {
    // the syntax, and a private address literal or local name refused; a name is looked up (and pinned) on each call only
    let u; try { u = sf.checkSaved(String(raw || "").trim().replace(/^(?!https?:\/\/)/i, "https://"), { what: "server address" }); }
    catch (e) { throw new HttpError(400, isBlocked(e) ? "the server address is on a private network (allow it with TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)" : e.message); }
    if (u.search || u.hash) throw new HttpError(400, "the server address can't have a query or fragment");
    let p = u.pathname.replace(/\/+$/, ""); if (p.endsWith("/index.php")) p = p.slice(0, -10);
    return u.origin + p;
  }
  const sameOrigin = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

  /* ---------- Login Flow v2 ---------- */
  function sweepFlows() { const t = clock().getTime(); for (const [k, v] of flows) if (t - v.at > FLOW_TTL_MS) flows.delete(k); while (flows.size >= MAX_FLOWS) flows.delete(flows.keys().next().value); }
  async function loginStart(ns, body) {
    const server = serverBase(body && body.server);
    let r; try { r = await doFetch(`${server}/index.php/login/v2`, { method: "POST", headers: { Accept: "application/json", "User-Agent": "Trellis" } }); }
    catch (e) { throw new HttpError(502, UNREACHABLE); } // a name that resolves into a private range fails like one that does not answer
    const j = await r.json().catch(() => null);
    if (r.status !== 200 || !j || !j.poll || typeof j.poll.token !== "string" || typeof j.poll.endpoint !== "string" || typeof j.login !== "string") throw new HttpError(502, "that address does not look like a Nextcloud server (no Login Flow v2)");
    if (!sameOrigin(j.poll.endpoint, server) || !sameOrigin(j.login, server)) throw new HttpError(502, "the Nextcloud server named another site for the sign-in");
    sweepFlows();
    const flowId = crypto.randomBytes(24).toString("base64url");
    flows.set(flowId, { ns, server, endpoint: j.poll.endpoint, token: j.poll.token.slice(0, 512), at: clock().getTime() });
    return { flowId, loginUrl: j.login, expiresIn: FLOW_TTL_MS / 1000 };
  }
  async function loginPoll(ns, body) {
    const id = body && typeof body.flowId === "string" ? body.flowId : "";
    const f = flows.get(id);
    if (!f || f.ns !== ns) throw new HttpError(404, "unknown or expired sign-in; start again");
    if (clock().getTime() - f.at > FLOW_TTL_MS) { flows.delete(id); throw new HttpError(410, "the sign-in took too long; start again"); }
    const r = await doFetch(f.endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ token: f.token }).toString() });
    if (r.status === 404) { await r.text().catch(() => ""); return { status: "pending" }; }
    const j = await r.json().catch(() => null);
    if (r.status !== 200 || !j || typeof j.loginName !== "string" || typeof j.appPassword !== "string" || !j.appPassword) throw new HttpError(502, "the Nextcloud server's sign-in answer could not be read");
    flows.delete(id);
    const server = typeof j.server === "string" && sameOrigin(serverBaseSafe(j.server) || "", f.server) ? serverBaseSafe(j.server) : f.server;
    const a = { id: crypto.randomUUID(), kind: "nextcloud", label: null, server, user: j.loginName.slice(0, 254), secret: j.appPassword.slice(0, 512), connectedAt: clock().getTime(), calendars: [] };
    try { Object.assign(a, await discoverInto(a)); } catch (e) { a.lastError = failMsg(e); }
    await update(ns, c => { if (c.accounts.length >= MAX_ACCOUNTS) throw new HttpError(409, `at most ${MAX_ACCOUNTS} accounts`); c.accounts.push(a); });
    audit("integration.connect", { ns, provider: "nextcloud", account: a.id.slice(0, 8) });
    return { status: "connected", account: acctView(a) };
  }
  function serverBaseSafe(raw) { try { return serverBase(raw); } catch { return null; } }

  /** Discover the account's calendars; keeps modes and projects of calendars it already knew. */
  async function discoverInto(a) {
    let d;
    if (a.kind === "nextcloud") { // /.well-known/caldav first (RFC 6764); a Nextcloud in a sub-folder answers at <server>/remote.php/dav/
      try { d = await dav(a).discover(new URL(a.server).origin + "/"); } catch (e) { if (e && e.code === "needs_reauth") throw e; d = await dav(a).discover(a.server + "/remote.php/dav/"); }
    } else d = await dav(a).discover(a.server);
    const old = new Map((a.calendars || []).map(c => [c.url, c]));
    const calendars = d.calendars.map(c => Object.assign({ mode: "off", projectId: null, syncToken: null }, old.get(c.url) ? { mode: old.get(c.url).mode, projectId: old.get(c.url).projectId, syncToken: old.get(c.url).syncToken } : {}, { url: c.url, name: c.name, comps: c.comps, color: c.color }));
    const uid = d.principal ? decodeURIComponent(new URL(d.principal).pathname.replace(/\/+$/, "").split("/").pop() || "") : "";
    return { calendars, home: d.home, principal: d.principal, uid: uid || a.user, lastError: null };
  }
  async function addCaldav(ns, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send {url, user, password}");
    const server = serverBase(body.url);
    const user = typeof body.user === "string" ? body.user.trim().slice(0, 254) : "";
    const secret = typeof body.password === "string" ? body.password.slice(0, 512) : "";
    if (!user || !secret) throw new HttpError(400, "user and password are needed");
    const a = { id: crypto.randomUUID(), kind: body.kind === "nextcloud" ? "nextcloud" : "caldav", label: body.label ? String(body.label).slice(0, 80) : null, server, user, secret, connectedAt: clock().getTime(), calendars: [] };
    try { Object.assign(a, await discoverInto(a)); }
    catch (e) { throw new HttpError(e && e.code === "needs_reauth" ? 401 : 424, `no CalDAV account could be read there (${failMsg(e)})`); }
    await update(ns, c => { if (c.accounts.length >= MAX_ACCOUNTS) throw new HttpError(409, `at most ${MAX_ACCOUNTS} accounts`); c.accounts.push(a); });
    audit("integration.connect", { ns, provider: a.kind, account: a.id.slice(0, 8) });
    return acctView(a);
  }
  function patchAccount(a, b) {
    if (!b || typeof b !== "object") throw new HttpError(400, "send a JSON object");
    if ("label" in b) a.label = b.label ? String(b.label).slice(0, 80) : null;
    if ("auto" in b) { const n = Number(b.auto); if (!Number.isInteger(n) || n < 0 || n > 1440) throw new HttpError(400, "auto is minutes between 0 and 1440"); a.auto = n && n < 5 ? 5 : n; }
    if (Array.isArray(b.calendars)) {
      for (const x of b.calendars) {
        const c = (a.calendars || []).find(k => k.url === (x && x.url)); if (!c) throw new HttpError(400, "unknown calendar");
        if ("mode" in x) { if (!MODES.includes(x.mode)) throw new HttpError(400, `mode must be ${MODES.join(", ")}`); if (x.mode !== "off" && !c.comps.includes(x.mode === "tasks" ? "VTODO" : "VEVENT")) throw new HttpError(400, `that calendar holds no ${x.mode}`); if (x.mode !== c.mode) c.syncToken = null; c.mode = x.mode; }
        if ("projectId" in x) { if (x.projectId !== null && !(typeof x.projectId === "string" && ID_RE.test(x.projectId))) throw new HttpError(400, "projectId is a project id or null"); c.projectId = x.projectId; c.syncToken = null; }
      }
      if (a.calendars.filter(c => c.mode === "events").length > 1) throw new HttpError(400, "one calendar at a time can hold events");
    }
    if (b.events && typeof b.events === "object") {
      const e = Object.assign({ projects: [], inbox: false, importNew: false, importProjectId: null }, a.events);
      if (Array.isArray(b.events.projects)) { if (b.events.projects.length > 500 || b.events.projects.some(p => !(typeof p === "string" && ID_RE.test(p)))) throw new HttpError(400, "events.projects lists project ids"); e.projects = [...new Set(b.events.projects)]; }
      for (const k of ["inbox", "importNew"]) if (k in b.events) e[k] = !!b.events[k];
      if ("importProjectId" in b.events) e.importProjectId = typeof b.events.importProjectId === "string" && ID_RE.test(b.events.importProjectId) ? b.events.importProjectId : null;
      a.events = e;
    }
    if (b.backup && typeof b.backup === "object") {
      if (a.kind !== "nextcloud") throw new HttpError(400, "backups go to a Nextcloud account");
      const k = Object.assign({ on: false, folder: "Trellis backups", keep: 7, last: null }, a.backup);
      if ("on" in b.backup) k.on = !!b.backup.on;
      if ("folder" in b.backup) { filePath(b.backup.folder); k.folder = String(b.backup.folder).trim().replace(/^\/+|\/+$/g, "").slice(0, 200) || "Trellis backups"; }
      if ("keep" in b.backup) { const n = Number(b.backup.keep); if (!Number.isInteger(n) || n < 1 || n > 365) throw new HttpError(400, "backup.keep is between 1 and 365"); k.keep = n; }
      a.backup = k;
    }
    return a;
  }
  async function disconnect(ns, id) {
    const a = await update(ns, c => { const x = findAcct(c, id); c.accounts = c.accounts.filter(y => y !== x); return x; });
    let revoked = false;
    if (a.kind === "nextcloud" && a.secret) { // revoke the app password (best effort: the account is gone here either way)
      try { const r = await doFetch(`${a.server}/ocs/v2.php/core/apppassword`, { method: "DELETE", headers: { "OCS-APIRequest": "true", Accept: "application/json", Authorization: "Basic " + Buffer.from(`${a.user}:${a.secret}`).toString("base64") } }); await r.text().catch(() => ""); revoked = r.status >= 200 && r.status < 300; }
      catch (e) { revoked = false; }
    }
    if (a.deckSource && integrations) await integrations.update(ns, c => { c.sources = c.sources.filter(s => s.id !== a.deckSource); }).catch(() => {});
    audit("integration.disconnect", { ns, provider: a.kind, account: a.id.slice(0, 8), revoked });
    return { ok: true, revoked };
  }
  async function addDeck(ns, id) {
    if (!integrations) throw new HttpError(501, "task sources are not available on this server");
    const c = await load(ns); const a = findAcct(c, id);
    if (a.kind !== "nextcloud") throw new HttpError(400, "Deck needs a Nextcloud account");
    const sid = a.deckSource || ("deck-" + a.id.slice(0, 8));
    await integrations.update(ns, ic => {
      const prev = ic.sources.find(s => s.id === sid);
      const src = { id: sid, type: "deck", label: "Nextcloud Deck", baseUrl: a.server, projectName: "", user: a.user, writeBack: true, planId: "", bucketId: "", includeUnassigned: false, token: a.secret, refreshToken: "", clientId: "", tenant: "", expiresAt: null, lastSync: prev ? prev.lastSync : null, lastError: null };
      if (prev) Object.assign(prev, src); else { if (ic.sources.length >= 20) throw new HttpError(409, "at most 20 sources"); ic.sources.push(src); }
    });
    await update(ns, cc => { const x = cc.accounts.find(y => y.id === id); if (x) x.deckSource = sid; });
    return { ok: true, sourceId: sid };
  }

  /* ---------- sync ---------- */
  async function syncAccount(ns, a) {
    const client = dav(a); const res = { tasks: [], events: null, error: null };
    try {
      for (const cal of (a.calendars || []).filter(c => c.mode === "tasks")) {
        try { res.tasks.push(Object.assign({ calendar: cal.name }, await syncTaskList({ dav: client, service, ns, acct: a, cal, clock }))); }
        catch (e) { if (e && (e.code === "needs_reauth" || e.status === 409)) throw e; res.tasks.push({ calendar: cal.name, error: failMsg(e) }); }
      }
      const ev = (a.calendars || []).find(c => c.mode === "events");
      if (ev) { try { res.events = await syncEvents({ GX, dav: client, service, ns, cal: ev, events: a.events || {}, clock }); } catch (e) { if (e && (e.code === "needs_reauth" || e.status === 409)) throw e; res.events = { error: failMsg(e) }; } }
    } catch (e) { res.error = failMsg(e); }
    const now = clock().getTime();
    await update(ns, c => { const x = c.accounts.find(y => y.id === a.id); if (!x) return; for (const cal of a.calendars || []) { const k = (x.calendars || []).find(y => y.url === cal.url); if (k) { k.syncToken = cal.syncToken || null; k.projectId = cal.projectId || k.projectId || null; } } x.lastSync = now; x.lastResult = res; x.lastError = res.error; });
    return res;
  }
  async function syncNow(ns, ids) {
    const c = await load(ns); const out = [];
    for (const a of c.accounts.filter(x => !ids || ids.includes(x.id))) out.push(Object.assign({ id: a.id }, await syncAccount(ns, a)));
    return { results: out };
  }

  /* ---------- files ---------- */
  /** A path inside the account's files → its parts (no "..", no control characters). */
  function filePath(raw) {
    const s = String(raw == null ? "/" : raw); if (s.length > 1000) throw new HttpError(400, "the path is too long");
    const parts = s.split("/").filter(p => p !== "" && p !== ".");
    for (const p of parts) if (p === ".." || p.length > 255 || [...p].some(ch => ch.charCodeAt(0) < 32 || ch === "\\")) throw new HttpError(400, "that path is not allowed");
    return parts;
  }
  const filesBase = a => `${a.server}/remote.php/dav/files/${encodeURIComponent(a.uid || a.user)}/`;
  const fileUrl = (a, parts, dir) => filesBase(a) + parts.map(encodeURIComponent).join("/") + (dir && parts.length ? "/" : "");
  const ncOnly = a => { if (a.kind !== "nextcloud") throw new HttpError(400, "files need a Nextcloud account"); };
  const davFail = e => { if (e instanceof HttpError) return e; return new HttpError(e && e.code === "needs_reauth" ? 401 : e && e.code === "not_found" ? 404 : 424, `Nextcloud refused (${failMsg(e)})`); };
  async function listFiles(a, raw) {
    ncOnly(a); const parts = filePath(raw); const base = filesBase(a);
    try {
      const items = await dav(a).list(fileUrl(a, parts, true));
      return { path: "/" + parts.join("/"), items: items.map(x => ({ name: x.name, dir: x.dir, size: x.size, type: x.type, mtime: x.mtime, path: "/" + decodeURIComponent(x.url.slice(base.length)).replace(/\/+$/, "") })) };
    } catch (e) { throw davFail(e); }
  }
  async function linkFile(a, body) {
    ncOnly(a); const parts = filePath(body && body.path); if (!parts.length) throw new HttpError(400, "choose a file");
    const name = parts[parts.length - 1];
    try {
      if (body.public) {
        const r = await doFetch(`${a.server}/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json`, { method: "POST", headers: { "OCS-APIRequest": "true", Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + Buffer.from(`${a.user}:${a.secret}`).toString("base64") }, body: new URLSearchParams({ path: "/" + parts.join("/"), shareType: "3", permissions: "1" }).toString() });
        const j = await r.json().catch(() => null); const u = j && j.ocs && j.ocs.data && j.ocs.data.url;
        if (r.status !== 200 || typeof u !== "string" || !sameOrigin(u, a.server)) throw Object.assign(new Error(`the share could not be made (${r.status})`), { code: "share_failed" });
        return { url: u, name, public: true };
      }
      const r = await dav(a).propfind(fileUrl(a, parts, false), 0, "<oc:fileid/>");
      const el = r[0] && r[0].props["http://owncloud.org/ns|fileid"]; const id = el ? String(el.text).trim() : "";
      if (!/^\d{1,20}$/.test(id)) throw Object.assign(new Error("the file has no id"), { code: "not_found" });
      return { url: `${a.server}/index.php/f/${id}`, name, public: false };
    } catch (e) { throw davFail(e); }
  }
  async function fileContent(res, a, raw, send) {
    ncOnly(a); const parts = filePath(raw); if (!parts.length) throw new HttpError(400, "choose a file");
    let f; try { f = await dav(a).getFile(fileUrl(a, parts, false), config.maxAttachment || 50 * 1024 * 1024); } catch (e) { throw davFail(e); }
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(f.type.split(";")[0].trim()) ? f.type.split(";")[0].trim() : "application/octet-stream";
    return send(res, 200, f.body, { "Content-Type": type, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(parts[parts.length - 1])}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Content-Security-Policy": "sandbox" });
  }
  /* ---------- backups ---------- */
  async function backupNow(ns, a, now = clock()) {
    ncOnly(a);
    const b = Object.assign({ folder: "Trellis backups", keep: 7 }, a.backup);
    let snap; try { snap = (await service.getPlain(ns)).snapshot; } catch (e) { if (e && e.status === 409) snap = (await service.getData(ns)).snapshot; else throw e; } // an encrypted library is copied as it is stored (encrypted)
    const client = dav(a); const parts = filePath(b.folder);
    try {
      for (let i = 1; i <= parts.length; i++) await client.mkcol(fileUrl(a, parts.slice(0, i), true));
      const name = `trellis-backup-${localDay(now)}.json`;
      await client.putFile(fileUrl(a, parts.concat(name), false), JSON.stringify(snap), "application/json");
      const old = (await client.list(fileUrl(a, parts, true))).filter(x => !x.dir && x.name.startsWith("trellis-backup-") && x.name.endsWith(".json")).sort((x, y) => y.name.localeCompare(x.name)).slice(b.keep);
      for (const x of old) await client.del(x.url);
      await update(ns, c => { const x = c.accounts.find(y => y.id === a.id); if (x) x.backup = Object.assign({}, x.backup, { last: now.getTime(), lastError: null }); });
      return { ok: true, name, removed: old.length };
    } catch (e) {
      await update(ns, c => { const x = c.accounts.find(y => y.id === a.id); if (x) x.backup = Object.assign({}, x.backup, { lastError: failMsg(e) }); });
      throw davFail(e);
    }
  }

  /* ---------- REST ---------- */
  async function route(req, res, ctx) {
    const { seg, M, ns, readJson, send, auth, q } = ctx;
    if (!enabled) throw new HttpError(404, "not found");
    if (auth && auth.kind !== "full") throw new HttpError(403, "a full sync token is needed");
    if (seg[0] === "chat-notify") return chat.route(req, res, ctx);
    if (seg[0] === "suites") return suitesRoute(req, res, ctx, { config, accounts: async n => (await load(n)).accounts, chat: async n => chat.view(await chat.load(n)), sources: async n => (integrations ? (await integrations.load(n)).sources : []) });
    const body = async () => (await readJson(req, config.maxJsonBody)) || {};
    if (seg.length === 1 && M === "GET") return send(res, 200, view(await load(ns)));
    if (seg[1] === "login" && seg.length === 2 && M === "POST") return send(res, 200, await loginStart(ns, await body()));
    if (seg[1] === "login" && seg[2] === "poll" && M === "POST") return send(res, 200, await loginPoll(ns, await body()));
    if (seg[1] === "sync" && seg.length === 2 && M === "POST") { const b = await body(); return send(res, 200, await syncNow(ns, Array.isArray(b.ids) ? b.ids : null)); }
    if (seg[1] === "accounts" && seg.length === 2 && M === "POST") return send(res, 201, await addCaldav(ns, await body()));
    if (seg[1] === "accounts" && seg[2]) {
      const id = seg[2];
      if (seg.length === 3 && M === "PATCH") { const b = await body(); const c = await update(ns, cc => { patchAccount(findAcct(cc, id), b); }); return send(res, 200, acctView(findAcct(c, id))); }
      if (seg.length === 3 && M === "DELETE") return send(res, 200, await disconnect(ns, id));
      const a = findAcct(await load(ns), id);
      if (seg[3] === "discover" && M === "POST") { let d; try { d = await discoverInto(a); } catch (e) { throw davFail(e); } const c = await update(ns, cc => { Object.assign(findAcct(cc, id), d); }); return send(res, 200, acctView(findAcct(c, id))); }
      if (seg[3] === "deck" && M === "POST") return send(res, 200, await addDeck(ns, id));
      if (seg[3] === "backup" && M === "POST") return send(res, 200, await backupNow(ns, a));
      if (seg[3] === "files" && seg.length === 4 && M === "GET") return send(res, 200, await listFiles(a, q && q.path));
      if (seg[3] === "files" && seg[4] === "link" && M === "POST") return send(res, 200, await linkFile(a, await body()));
      if (seg[3] === "files" && seg[4] === "content" && (M === "GET" || M === "HEAD")) return fileContent(res, a, q && q.path, send);
    }
    throw new HttpError(404, "not found");
  }

  /* ---------- scheduler ---------- */
  const runner = createNsRunner({ concurrency: config.schedulerConcurrency || 8, budgetMs: config.schedulerBudgetMs || 120000, logger, name: "nextcloud" }); // each library on its own
  async function tick(now = clock()) {
    if (!enabled) return { skipped: true };
    const out = { synced: 0, backups: 0, chat: 0 };
    {
      await runner.run(config.tokenHashes || [], async ns => {
        try {
          const c = await load(ns);
          for (const a of c.accounts) {
            if (a.auto && (!a.lastSync || now.getTime() - a.lastSync >= a.auto * 60000)) { await syncAccount(ns, a); out.synced++; }
            if (a.kind === "nextcloud" && a.backup && a.backup.on && now.getHours() >= 3 && (!a.backup.last || localDay(new Date(a.backup.last)) !== localDay(now)) && !(a.backup.lastError && a.backup.tried === localDay(now))) {
              try { await backupNow(ns, a, now); out.backups++; } catch (e) { await update(ns, cc => { const x = cc.accounts.find(y => y.id === a.id); if (x) x.backup = Object.assign({}, x.backup, { tried: localDay(now) }); }); }
            }
          }
          const r = await chat.tickNs(ns, now); out.chat += r.reminders + r.digests;
        } catch (e) {
          if (e && e.status === 409) return; // an encrypted library: nothing to read
          if (logger) logger.warn("nextcloud tick failed", { err: String((e && e.message) || e).slice(0, 300) });
        }
      });
    }
    return out;
  }
  let timer = null;
  function start(ms = 60000) { if (!timer && enabled) { timer = setInterval(() => { tick().catch(() => {}); }, ms); timer.unref(); } }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { route, tick, start, stop, load, update, syncNow, backupNow, chat, _flows: flows };
}

module.exports = { createNextcloud };
