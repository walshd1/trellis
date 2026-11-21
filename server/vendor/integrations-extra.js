/* Vendored from the Trellis app (js/integrations-extra.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis integrations and sync extras (round-2 audit rows: Todoist 96/97 and TickTick 68 two-way calendar sync,
 * Super Productivity SP-D04 Dropbox / OneDrive sync and SP-D07 GitHub / GitLab issues, Microsoft To Do 47 / 12 / 48
 * Microsoft Graph tasks, flagged mail and Planner, Mindwtr 128 / 198 / 199 / 200 calendar links, areas, categories and
 * colours, Mindwtr 228 auto-sync on the claude.ai page).
 * Clean-room: written from the services' public API documentation (Google Calendar connector tool schemas, Microsoft
 * Graph, Dropbox API v2, GitHub REST, GitLab REST) and the tools' user docs. No code copied from Mindwtr (AGPL), Super
 * Productivity or any other app.
 *
 * Pure part (global GX, also module.exports; the sync server vendors this file for its server-side task sources):
 *   oauth: pkcePair() authUrl() exchangeCode() refreshToken() makeAuth()      PKCE + token refresh for Dropbox / Microsoft
 *   DropboxTransport(opts)  OneDriveTransport(opts)                            file transports for TrellisSync.runFileSync
 *   SOURCES.{github,gitlab,mstodo,outlookMail,planner}.fetch/close/reopen      issue and Microsoft 365 task sources
 *   planSource(items, tasks, opts) → {ops, unchanged, conflicts}              import / two-way status sync (newest wins)
 *   cal.*: eligible, taskToEvent, eventToPatch, plan, run, gcalAdapter, graphAdapter, MARKER   two-way calendar sync
 *   feeds.*: calendarsOf, keyOf, colorOf, visible                              ICS categories, colours, Show in Areas
 *   backoffMs(failures)                                                         auto-sync retry schedule (1 → 10 min)
 * The UI part (Settings → Integrations and Sync, project calendar link, calendar colours) runs only in the browser and
 * plugs in through SETTINGS_SECTIONS / ACT / AFTER / SWEEP_HOOKS / registerSyncProvider and a few wrapped globals
 * (listCalEvents, pxAllEvents, pxNormEvents, calCapHTML, eventToTask). */
"use strict";
const GX = (() => {
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const localIso = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const toDate = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);
  const addDays = (s, n) => { const d = toDate(s.slice(0, 10)); d.setDate(d.getDate() + n); return ymd(d); };
  const addMin = (s, n) => localIso(new Date(toDate(s).getTime() + n * 60000));
  const fnv = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  const isDone = t => t.status === "done" || t.status === "archived";
  const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };
  /** API date-time → Trellis wall clock ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM"). Offsets / Z convert to this device's local time. */
  function wall(v, allDay) {
    if (!v) return null;
    if (typeof v === "object") return wall(v.dateTime || v.date, allDay || (!!v.date && !v.dateTime));
    const s = String(v);
    if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 10);
    if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) { const d = new Date(s); return isNaN(d) ? null : localIso(d); }
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? s.slice(0, 16) : null;
  }

  /* ---------------- HTTP ---------------- */
  /** fetch wrapper → {status, ok, json, text}. Network failures and HTTP errors become {code, status, message}. */
  async function http(f, url, o = {}) {
    if (typeof f !== "function") throw { code: "no_network", message: "Network requests aren't available here." };
    let r;
    try { r = await f(url, { method: o.method || "GET", headers: o.headers || {}, body: o.body }); }
    catch (e) { throw { code: "no_network", message: String((e && e.message) || e || "network error") }; }
    const text = r.status === 204 ? "" : await r.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
    if (!r.ok && !(o.okStatus || []).includes(r.status)) {
      const msg = (json && (json.error_summary || json.message || (json.error && (json.error.message || json.error_description || json.error)))) || text.slice(0, 200) || `HTTP ${r.status}`;
      throw { code: r.status === 401 ? "needs_reauth" : r.status === 403 ? "forbidden" : r.status === 404 ? "not_found" : r.status === 429 ? "rate_limited" : r.status >= 500 ? "server_unavailable" : "tool_error", status: r.status, message: typeof msg === "string" ? msg : JSON.stringify(msg).slice(0, 200), json };
    }
    return { status: r.status, ok: r.ok, json, text, headers: r.headers };
  }

  /* ---------------- OAuth 2 (PKCE) ---------------- */
  const OAUTH = {
    dropbox: { auth: () => "https://www.dropbox.com/oauth2/authorize", token: () => "https://api.dropboxapi.com/oauth2/token", scope: "", extra: { token_access_type: "offline" } },
    microsoft: { auth: t => `https://login.microsoftonline.com/${encodeURIComponent(t || "common")}/oauth2/v2.0/authorize`, token: t => `https://login.microsoftonline.com/${encodeURIComponent(t || "common")}/oauth2/v2.0/token`,
      scope: "offline_access User.Read Files.ReadWrite.AppFolder Tasks.ReadWrite Mail.ReadWrite Calendars.ReadWrite", extra: {} },
  };
  const b64url = bytes => { let s = ""; const a = new Uint8Array(bytes); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return (typeof btoa === "function" ? btoa(s) : Buffer.from(s, "binary").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const cryptoObj = () => (typeof crypto !== "undefined" && crypto.subtle ? crypto : (typeof require === "function" ? require("node:crypto").webcrypto : null));
  /** {verifier, challenge, state}: S256 PKCE pair (RFC 7636). */
  async function pkcePair() {
    const c = cryptoObj(); if (!c) throw { code: "no_crypto", message: "This browser can't create a sign-in code." };
    const rnd = n => { const a = new Uint8Array(n); c.getRandomValues(a); return b64url(a); };
    const verifier = rnd(48);
    const challenge = b64url(await c.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    return { verifier, challenge, state: rnd(16) };
  }
  function authUrl(provider, { clientId, redirectUri, challenge, state, scope, tenant }) {
    const P = OAUTH[provider]; if (!P) throw new Error("unknown provider " + provider);
    const q = Object.assign({ client_id: clientId, response_type: "code", redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state }, P.extra, (scope || P.scope) ? { scope: scope || P.scope } : {});
    return P.auth(tenant) + "?" + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  }
  const form = o => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const tokenOut = (j, now, prev) => ({ accessToken: j.access_token, refreshToken: j.refresh_token || (prev && prev.refreshToken) || null, expiresAt: j.expires_in ? now + j.expires_in * 1000 : null, tokenType: j.token_type || "bearer" });
  async function exchangeCode(f, provider, { clientId, code, verifier, redirectUri, tenant, tokenUrl, now = Date.now() }) {
    const r = await http(f, tokenUrl || OAUTH[provider].token(tenant), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ grant_type: "authorization_code", code, client_id: clientId, code_verifier: verifier, redirect_uri: redirectUri }) });
    if (!r.json || !r.json.access_token) throw { code: "tool_error", message: "The sign-in didn't return an access token." };
    return tokenOut(r.json, now);
  }
  async function refreshToken(f, provider, { clientId, refreshToken: rt, tenant, tokenUrl, scope, now = Date.now() }) {
    const r = await http(f, tokenUrl || OAUTH[provider].token(tenant), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: clientId, scope: provider === "microsoft" ? (scope || OAUTH.microsoft.scope) : null }) });
    if (!r.json || !r.json.access_token) throw { code: "needs_reauth", message: "Sign in again." };
    return tokenOut(r.json, now, { refreshToken: rt });
  }
  /** Token holder: cred {accessToken, refreshToken, expiresAt, clientId, tenant}; refreshes before expiry and once on 401. */
  function makeAuth(cred, { fetch: f, provider, onUpdate, clock = () => Date.now() } = {}) {
    const c = Object.assign({}, cred || {});
    const canRefresh = () => !!(c.refreshToken && c.clientId);
    async function refresh() { const t = await refreshToken(f, provider, { clientId: c.clientId, refreshToken: c.refreshToken, tenant: c.tenant, tokenUrl: c.tokenUrl, now: clock() }); Object.assign(c, t); if (onUpdate) onUpdate(Object.assign({}, c)); return c.accessToken; }
    return {
      cred: c,
      async token() { if (!c.accessToken && !canRefresh()) throw { code: "needs_reauth", message: "Sign in first." }; if ((!c.accessToken || (c.expiresAt && c.expiresAt - clock() < 60000)) && canRefresh()) await refresh(); return c.accessToken; },
      /** Run fn(token); on needs_reauth refresh once and retry. */
      async with(fn) { try { return await fn(await this.token()); } catch (e) { if (e && e.code === "needs_reauth" && canRefresh()) return fn(await refresh()); throw e; } },
    };
  }
  const bearer = tok => ({ Authorization: "Bearer " + tok });

  /* ---------------- Dropbox (API v2) file transport ---------------- */
  /** Dropbox-API-Arg must be ASCII: escape everything outside 0x20–0x7e as \uXXXX. */
  const dbxArg = o => JSON.stringify(o).replace(/[\u007f-￿]/g, ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  function DropboxTransport(opts = {}) {
    const f = opts.fetch, auth = opts.auth; const folder = "/" + String(opts.folder || "Trellis Sync").replace(/^\/+|\/+$/g, "");
    const api = (opts.apiBase || "https://api.dropboxapi.com").replace(/\/+$/, ""), content = (opts.contentBase || "https://content.dropboxapi.com").replace(/\/+$/, "");
    const isSync = n => /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
    return {
      kind: "dropbox",
      async list() {
        return auth.with(async tok => {
          const out = []; let r;
          try { r = await http(f, `${api}/2/files/list_folder`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ path: folder, limit: 2000 }) }); }
          catch (e) { if (e && e.status === 409 && /not_found/.test(JSON.stringify(e.json || e.message))) return []; throw e; }
          for (let page = 0; page < 20; page++) {
            for (const x of (r.json && r.json.entries) || []) if (x[".tag"] === "file" && isSync(x.name)) out.push({ id: x.id || x.path_lower, name: x.name, modifiedTime: x.server_modified || "" });
            if (!(r.json && r.json.has_more)) break;
            r = await http(f, `${api}/2/files/list_folder/continue`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ cursor: r.json.cursor }) });
          }
          return out;
        });
      },
      async read(id) { return auth.with(async tok => (await http(f, `${content}/2/files/download`, { method: "POST", headers: Object.assign({ "Dropbox-API-Arg": dbxArg({ path: id }) }, bearer(tok)) })).text); },
      async write(name, text) {
        return auth.with(async tok => {
          const r = await http(f, `${content}/2/files/upload`, { method: "POST", headers: Object.assign({ "Content-Type": "application/octet-stream", "Dropbox-API-Arg": dbxArg({ path: `${folder}/${name}`, mode: "overwrite", mute: true }) }, bearer(tok)), body: text });
          return (r.json && (r.json.id || r.json.path_lower)) || `${folder}/${name}`;
        });
      },
      async remove(id) { return auth.with(async tok => { await http(f, `${api}/2/files/delete_v2`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ path: id }), okStatus: [409] }); }); },
    };
  }

  /* ---------------- OneDrive (Microsoft Graph, app folder) file transport ---------------- */
  function OneDriveTransport(opts = {}) {
    const f = opts.fetch, auth = opts.auth; const folder = String(opts.folder || "Trellis Sync").replace(/^\/+|\/+$/g, "");
    const base = (opts.base || "https://graph.microsoft.com/v1.0").replace(/\/+$/, "");
    const encPath = p => p.split("/").map(encodeURIComponent).join("/");
    const isSync = n => /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
    return {
      kind: "onedrive",
      async list() {
        return auth.with(async tok => {
          const out = []; let url = `${base}/me/drive/special/approot:/${encPath(folder)}:/children?$select=id,name,lastModifiedDateTime,file&$top=200`;
          for (let page = 0; url && page < 20; page++) {
            let r;
            try { r = await http(f, url, { headers: bearer(tok) }); } catch (e) { if (e && e.status === 404) return out; throw e; }
            for (const x of (r.json && r.json.value) || []) if (isSync(x.name)) out.push({ id: x.id, name: x.name, modifiedTime: x.lastModifiedDateTime || "" });
            url = r.json && r.json["@odata.nextLink"];
          }
          return out;
        });
      },
      // Microsoft's recommendation for browser apps: GET /content answers 302 to a pre-authenticated download URL
      // (which a page cannot follow with CORS reliably), so read the item's @microsoft.graph.downloadUrl and fetch that
      // without the Authorization header (the URL carries its own short-lived credential). Falls back to /content.
      async read(id) {
        return auth.with(async tok => {
          const meta = await http(f, `${base}/me/drive/items/${encodeURIComponent(id)}?select=id,name,@microsoft.graph.downloadUrl`, { headers: bearer(tok) });
          const dl = meta.json && meta.json["@microsoft.graph.downloadUrl"];
          if (dl && /^https?:\/\//i.test(dl)) return (await http(f, dl, {})).text;
          return (await http(f, `${base}/me/drive/items/${encodeURIComponent(id)}/content`, { headers: bearer(tok) })).text;
        });
      },
      async write(name, text) {
        return auth.with(async tok => {
          const r = await http(f, `${base}/me/drive/special/approot:/${encPath(folder + "/" + name)}:/content`, { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: text });
          if (!r.json || !r.json.id) throw { code: "tool_error", message: "OneDrive didn't return the file id." };
          return r.json.id;
        });
      },
      async remove(id) { return auth.with(async tok => { await http(f, `${base}/me/drive/items/${encodeURIComponent(id)}`, { method: "DELETE", headers: bearer(tok), okStatus: [404] }); }); },
    };
  }

  /* ---------------- Task sources: GitHub / GitLab issues, Microsoft To Do, Outlook flagged mail, Planner ----------------
     item: {key, title, notes, url, state:"open"|"closed", updatedAt(ms), due, labels[], priority?, list?, ref:{…for write-back}} */
  const trimNotes = s => String(s || "").replace(/\r\n/g, "\n").trim().slice(0, 4000);
  async function pages(f, url, headers, pick, max = 10) {
    const out = [];
    for (let i = 0; url && i < max; i++) {
      const r = await http(f, url, { headers });
      const list = pick(r.json); out.push(...list);
      const link = r.headers && typeof r.headers.get === "function" ? r.headers.get("link") : null;
      const next = (r.json && r.json["@odata.nextLink"]) || (link && (/<([^>]+)>;\s*rel="next"/.exec(link) || [])[1]) || null;
      url = next || (list.length >= 100 && /[?&]page=\d+/.test(url) ? url.replace(/([?&]page=)(\d+)/, (m, a, n) => a + (+n + 1)) : null);
    }
    return out;
  }
  const GH = p => (p.baseUrl || "https://api.github.com").replace(/\/+$/, "");
  const GL = p => (p.baseUrl || "https://gitlab.com").replace(/\/+$/, "").replace(/\/api\/v4$/, "");
  const GRAPH = p => (p.graphBase || p.baseUrl || "https://graph.microsoft.com/v1.0").replace(/\/+$/, "");
  const ghHeaders = tok => ({ Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + tok });
  const glHeaders = tok => ({ "PRIVATE-TOKEN": tok });
  function normalizeGithub(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && !i.pull_request && i.number != null).map(i => {
      const repo = (i.repository && i.repository.full_name) || String(i.repository_url || "").split("/repos/")[1] || "";
      return { key: `${repo}#${i.number}`, title: `${i.title || "Issue"} (${repo}#${i.number})`, notes: trimNotes(i.body), url: i.html_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.milestone && i.milestone.due_on ? wall(i.milestone.due_on).slice(0, 10) : null, labels: (i.labels || []).map(l => (typeof l === "string" ? l : l && l.name) || "").filter(Boolean), list: repo, ref: { repo, number: i.number } };
    });
  }
  function normalizeGitlab(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.iid != null).map(i => {
      const ref = (i.references && i.references.full) || `${i.project_id}#${i.iid}`;
      return { key: ref, title: `${i.title || "Issue"} (${ref})`, notes: trimNotes(i.description), url: i.web_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.due_date || null, labels: (i.labels || []).map(String), list: ref.split("#")[0], ref: { projectId: i.project_id, iid: i.iid } };
    });
  }
  const IMPORTANCE = { high: 3, normal: 0, low: 1 };
  function normalizeTodo(list, listName, listId) {
    return (Array.isArray(list) ? list : []).filter(t => t && t.id).map(t => ({
      key: t.id, title: t.title || "Task", notes: t.body && t.body.content && t.body.contentType !== "html" ? trimNotes(t.body.content) : t.body && t.body.content ? trimNotes(String(t.body.content).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")) : "",
      url: "", state: t.status === "completed" ? "closed" : "open", updatedAt: msOf(t.lastModifiedDateTime), due: t.dueDateTime ? wall(t.dueDateTime.dateTime, true) : null,
      labels: (t.categories || []).map(String), priority: IMPORTANCE[t.importance] || 0, list: listName || "", ref: { listId, id: t.id },
      steps: (t.checklistItems || []).map(c => ({ text: c.displayName || "", done: !!c.isChecked })),
    }));
  }
  function normalizeMail(list) {
    return (Array.isArray(list) ? list : []).filter(m => m && m.id && m.flag && m.flag.flagStatus && m.flag.flagStatus !== "notFlagged").map(m => ({
      key: m.id, title: m.subject || "(no subject)", notes: trimNotes(m.bodyPreview), url: m.webLink || "", state: m.flag.flagStatus === "complete" ? "closed" : "open",
      updatedAt: msOf(m.lastModifiedDateTime), due: m.flag.dueDateTime ? wall(m.flag.dueDateTime.dateTime, true) : null, labels: [], list: "Outlook", ref: { id: m.id },
    }));
  }
  /** The signed-in user's id for Planner assignments: GET /me, else the one assignee shared by every task in
   *  /me/planner/tasks (all of them are assigned to the user). Cached per Graph base + token. */
  const plannerMeCache = {};
  async function plannerMe(p, tok, o) {
    const k = GRAPH(p) + "|" + String(tok).slice(-24);
    if (plannerMeCache[k]) return plannerMeCache[k];
    let id = "";
    try { const r = await http(o.fetch, `${GRAPH(p)}/me?$select=id`, { headers: bearer(tok) }); id = (r.json && r.json.id) || ""; } catch (e) { id = ""; }
    if (!id) {
      try {
        const list = await pages(o.fetch, `${GRAPH(p)}/me/planner/tasks`, bearer(tok), j => (j && j.value) || [], 2);
        let common = null;
        for (const t of list) { const ks = Object.keys((t && t.assignments) || {}); if (!ks.length) continue; common = common ? common.filter(x => ks.includes(x)) : ks; }
        if (common && common.length === 1) id = common[0];
      } catch (e) { id = ""; }
    }
    if (id) plannerMeCache[k] = id;
    return id;
  }
  /** names: {plans: {id: title}, buckets: {id: name}}; me: the signed-in user's id (ref.mine: assigned to me). The plan and
   *  bucket ids and names ride on ref, so imported tasks can show them (js/wave9-data.js, MS To Do 48). */
  function normalizePlanner(list, names = {}, me = "") {
    const pl = names.plans || {}, bk = names.buckets || {};
    return (Array.isArray(list) ? list : []).filter(t => t && t.id).map(t => {
      const who = Object.keys(t.assignments || {});
      const ref = { id: t.id, etag: t["@odata.etag"] || "" };
      if (t.planId) { ref.planId = t.planId; if (pl[t.planId]) ref.plan = String(pl[t.planId]).slice(0, 120); }
      if (t.bucketId) { ref.bucketId = t.bucketId; if (bk[t.bucketId]) ref.bucket = String(bk[t.bucketId]).slice(0, 120); }
      ref.mine = me ? who.includes(me) : who.length > 0 ? true : false;
      if (!who.length) ref.unassigned = true;
      return {
        key: t.id, title: t.title || "Planner task", notes: "", url: "", state: t.percentComplete === 100 ? "closed" : "open", updatedAt: msOf(t.completedDateTime || t.createdDateTime),
        due: t.dueDateTime ? wall(t.dueDateTime).slice(0, 10) : null, labels: [], priority: t.priority != null && t.priority <= 1 ? 4 : t.priority <= 4 ? 3 : 0, list: ref.plan || "Planner", ref,
      };
    });
  }
  /** Plan titles and bucket names for the plans in `list` (GET /me/planner/plans, /planner/plans/{id}/buckets), cached
   *  for 10 minutes per Graph base + token; failures just leave the names out. */
  const plannerNameCache = {};
  async function plannerNames(p, tok, o, list) {
    const k = GRAPH(p) + "|" + String(tok).slice(-24); const now = Date.now();
    let c = plannerNameCache[k]; if (!c || now - c.at > 600000) c = plannerNameCache[k] = { at: now, plans: {}, buckets: {}, loaded: {}, listed: false };
    const ids = [...new Set((list || []).map(t => t && t.planId).filter(Boolean))].slice(0, 20);
    if (!ids.length) return c;
    if (!c.listed) { c.listed = true; try { (await pages(o.fetch, `${GRAPH(p)}/me/planner/plans`, bearer(tok), j => (j && j.value) || [], 2)).forEach(x => { if (x && x.id) c.plans[x.id] = x.title || ""; }); } catch (e) { /* names are optional */ } }
    for (const id of ids) {
      if (c.loaded[id]) continue; c.loaded[id] = true;
      if (!c.plans[id]) { try { const r = await http(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(id)}?$select=id,title`, { headers: bearer(tok) }); if (r.json && r.json.title) c.plans[id] = r.json.title; } catch (e) { /* */ } }
      try { (await pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(id)}/buckets`, bearer(tok), j => (j && j.value) || [], 2)).forEach(b => { if (b && b.id) c.buckets[b.id] = b.name || ""; }); } catch (e) { /* */ }
    }
    return c;
  }
  const IMP_OUT = pr => (pr >= 3 ? "high" : pr === 1 ? "low" : "normal");
  /** Graph todoTask body for Trellis fields {title, notes, due, priority} (only the keys present). */
  function todoBody(f, full) {
    const b = {};
    if ("title" in f || full) b.title = String(f.title || "Untitled").slice(0, 255);
    if ("notes" in f) b.body = { content: String(f.notes || ""), contentType: "text" };
    if ("priority" in f) b.importance = IMP_OUT(f.priority || 0);
    if ("due" in f) b.dueDateTime = f.due ? { dateTime: String(f.due).slice(0, 10) + "T00:00:00", timeZone: "UTC" } : null;
    if (full && !f.due) delete b.dueDateTime;
    return b;
  }
  const graphAuth = (p, o) => o.auth || makeAuth({ accessToken: p.token, refreshToken: p.refreshToken, clientId: p.clientId, tenant: p.tenant, expiresAt: p.expiresAt }, { fetch: o.fetch, provider: "microsoft", onUpdate: o.onTokens });
  const SOURCES = {
    github: {
      label: "GitHub issues", system: "github", needsToken: true,
      async fetch(p, o) { const f = o.fetch; return normalizeGithub(await pages(f, `${GH(p)}/issues?filter=${encodeURIComponent(p.filter || "assigned")}&state=all&per_page=100&page=1&sort=updated`, ghHeaders(p.token), j => (Array.isArray(j) ? j : []))); },
      async close(p, item, o) { await http(o.fetch, `${GH(p)}/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, ghHeaders(p.token)), body: JSON.stringify({ state: "closed" }) }); },
      async reopen(p, item, o) { await http(o.fetch, `${GH(p)}/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, ghHeaders(p.token)), body: JSON.stringify({ state: "open" }) }); },
    },
    gitlab: {
      label: "GitLab issues", system: "gitlab", needsToken: true,
      async fetch(p, o) { return normalizeGitlab(await pages(o.fetch, `${GL(p)}/api/v4/issues?scope=${encodeURIComponent(p.scope || "assigned_to_me")}&state=all&per_page=100&page=1&order_by=updated_at`, glHeaders(p.token), j => (Array.isArray(j) ? j : []))); },
      async close(p, item, o) { await http(o.fetch, `${GL(p)}/api/v4/projects/${encodeURIComponent(item.ref.projectId)}/issues/${item.ref.iid}?state_event=close`, { method: "PUT", headers: glHeaders(p.token) }); },
      async reopen(p, item, o) { await http(o.fetch, `${GL(p)}/api/v4/projects/${encodeURIComponent(item.ref.projectId)}/issues/${item.ref.iid}?state_event=reopen`, { method: "PUT", headers: glHeaders(p.token) }); },
    },
    mstodo: {
      label: "Microsoft To Do", system: "mstodo", graph: true,
      async fetch(p, o) {
        const a = graphAuth(p, o);
        return a.with(async tok => {
          const lists = await pages(o.fetch, `${GRAPH(p)}/me/todo/lists`, bearer(tok), j => (j && j.value) || []);
          const out = [];
          for (const l of lists) out.push(...normalizeTodo(await pages(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(l.id)}/tasks?$top=100&$expand=checklistItems`, bearer(tok), j => (j && j.value) || []), l.displayName, l.id));
          return out;
        });
      },
      async close(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(item.ref.listId)}/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ status: "completed" }) })); },
      async reopen(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(item.ref.listId)}/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ status: "notStarted" }) })); },
      // Two-way (MS To Do 47): Trellis edits, new tasks in the source's project and deletions are written to To Do.
      push: true,
      async update(p, item, fields, o) {
        const a = graphAuth(p, o);
        const r = await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(item.ref.listId)}/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify(todoBody(fields)) }));
        return { updatedAt: msOf(r.json && r.json.lastModifiedDateTime) || 0 };
      },
      async create(p, fields, o, hint = {}) {
        const a = graphAuth(p, o);
        return a.with(async tok => {
          let listId = hint.listId || null, listName = hint.list || "";
          if (!listId) {
            const lists = await pages(o.fetch, `${GRAPH(p)}/me/todo/lists`, bearer(tok), j => (j && j.value) || []);
            const l = lists.find(x => x.wellknownListName === "defaultList") || lists[0];
            if (!l) throw { code: "not_found", message: "Microsoft To Do has no task list." };
            listId = l.id; listName = l.displayName || "";
          }
          const r = await http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(listId)}/tasks`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify(todoBody(fields, true)) });
          if (!r.json || !r.json.id) throw { code: "tool_error", message: "To Do didn't return the new task." };
          return normalizeTodo([r.json], listName, listId)[0];
        });
      },
      async remove(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(item.ref.listId)}/tasks/${encodeURIComponent(item.ref.id)}`, { method: "DELETE", headers: bearer(tok), okStatus: [404] })); },
    },
    outlookMail: {
      label: "Flagged email (Outlook)", system: "outlook-mail", graph: true,
      async fetch(p, o) {
        const a = graphAuth(p, o);
        return a.with(async tok => normalizeMail(await pages(o.fetch, `${GRAPH(p)}/me/messages?$filter=${encodeURIComponent("flag/flagStatus ne 'notFlagged'")}&$select=id,subject,bodyPreview,webLink,flag,lastModifiedDateTime&$top=50`, bearer(tok), j => (j && j.value) || [], 4)));
      },
      async close(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/messages/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ flag: { flagStatus: "complete" } }) })); },
      async reopen(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/me/messages/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify({ flag: { flagStatus: "flagged" } }) })); },
    },
    planner: {
      label: "Microsoft Planner", system: "planner", graph: true,
      // GET /me/planner/tasks lists only tasks assigned to the signed-in user (Graph docs), so with a default plan the
      // plan's own tasks (/planner/plans/{id}/tasks) are read too (w7d: MS To Do 48) and merged by id.
      async fetch(p, o) {
        const a = graphAuth(p, o);
        return a.with(async tok => {
          const mine = await pages(o.fetch, `${GRAPH(p)}/me/planner/tasks`, bearer(tok), j => (j && j.value) || []);
          let plan = [];
          if (p.planId) { try { plan = await pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(p.planId)}/tasks`, bearer(tok), j => (j && j.value) || []); } catch (e) { plan = []; } }
          // from the plan: tasks assigned to me, and unassigned tasks only when the source opts in (p.includeUnassigned,
          // Settings → Integrations → Microsoft Planner: new tasks); never other people's work (w9d: MS To Do 48 / 11)
          const me = await plannerMe(p, tok, o).catch(() => "");
          const seen = new Set(mine.map(t => t && t.id));
          const all = mine.concat(plan.filter(t => t && t.id && !seen.has(t.id) && (() => { const ks = Object.keys(t.assignments || {}); return ks.length ? !!(me && ks.includes(me)) : !!p.includeUnassigned; })()));
          const names = await plannerNames(p, tok, o, all).catch(() => ({}));
          return normalizePlanner(all, names, me);
        });
      },
      async close(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/planner/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json", "If-Match": item.ref.etag || "*" }, bearer(tok)), body: JSON.stringify({ percentComplete: 100 }) })); },
      async reopen(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/planner/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json", "If-Match": item.ref.etag || "*" }, bearer(tok)), body: JSON.stringify({ percentComplete: 0 }) })); },
      // Planner (MS To Do 48): title, due-date and priority edits are written back (If-Match ETag). With a default plan
      // (and bucket) picked for the source (src.planId / src.bucketId, Settings → Integrations, js/wave6-data.js) the sync
      // is fully two-way: tasks created in the source's project are created in Planner, deleted ones are deleted there.
      push: "edit",
      pushFor: p => (p && p.planId ? true : "edit"),
      async update(p, item, fields, o) {
        const a = graphAuth(p, o); const body = {};
        if ("title" in fields) body.title = fields.title;
        if ("due" in fields) body.dueDateTime = fields.due ? String(fields.due).slice(0, 10) + "T00:00:00Z" : null;
        if ("priority" in fields) body.priority = fields.priority >= 4 ? 1 : fields.priority === 3 ? 3 : fields.priority === 1 ? 9 : 5;
        if (!Object.keys(body).length) return { updatedAt: 0 }; // notes live in Planner's task details: not written
        await a.with(tok => http(o.fetch, `${GRAPH(p)}/planner/tasks/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json", "If-Match": item.ref.etag || "*" }, bearer(tok)), body: JSON.stringify(body) }));
        return { updatedAt: 0 };
      },
      async create(p, fields, o) {
        if (!p.planId) throw { code: "selection_required", message: "Pick a Planner plan for new tasks first (Settings → Integrations)." };
        const a = graphAuth(p, o); const body = { planId: p.planId, title: String(fields.title || "Untitled").slice(0, 255) };
        if (p.bucketId) body.bucketId = p.bucketId;
        if (fields.due) body.dueDateTime = String(fields.due).slice(0, 10) + "T00:00:00Z";
        if (fields.priority) body.priority = fields.priority >= 4 ? 1 : fields.priority === 3 ? 3 : fields.priority === 1 ? 9 : 5;
        // Assign the new task to the signed-in user (as Planner does for "Assigned to me" tasks), so it stays in
        // /me/planner/tasks and later completions/deletions reach Planner (w7d: MS To Do 48).
        const me = await a.with(tok => plannerMe(p, tok, o)).catch(() => "");
        if (me) body.assignments = { [me]: { "@odata.type": "#microsoft.graph.plannerAssignment", orderHint: " !" } };
        const r = await a.with(tok => http(o.fetch, `${GRAPH(p)}/planner/tasks`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, bearer(tok)), body: JSON.stringify(body) }));
        if (!r.json || !r.json.id) throw { code: "tool_error", message: "Planner didn't return the new task." };
        return normalizePlanner([r.json])[0];
      },
      async remove(p, item, o) { const a = graphAuth(p, o); await a.with(tok => http(o.fetch, `${GRAPH(p)}/planner/tasks/${encodeURIComponent(item.ref.id)}`, { method: "DELETE", headers: Object.assign({ "If-Match": item.ref.etag || "*" }, bearer(tok)), okStatus: [404] })); },
      /** Plans the user can see (GET /me/planner/plans) and a plan's buckets, for the default plan/bucket setting. */
      async plans(p, o) { const a = graphAuth(p, o); return a.with(async tok => (await pages(o.fetch, `${GRAPH(p)}/me/planner/plans`, bearer(tok), j => (j && j.value) || [])).map(x => ({ id: x.id, title: x.title || "Plan" }))); },
      async buckets(p, planId, o) { const a = graphAuth(p, o); return a.with(async tok => (await pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(planId)}/buckets`, bearer(tok), j => (j && j.value) || [])).map(x => ({ id: x.id, name: x.name || "Bucket" }))); },
    },
  };
  const itemSig = it => fnv(JSON.stringify([it.title, it.due || null, it.state]));
  /** Fields of a new task for a source item. */
  function sourceFields(it, system) {
    const f = { title: String(it.title || "Untitled").slice(0, 500), notes: it.notes || "", status: "next", tags: [...new Set((it.labels || []).map(l => String(l).toLowerCase().replace(/^[#@]/, "").replace(/\s+/g, "-")).filter(Boolean))].slice(0, 20) };
    if (it.due) f.due = it.due;
    if (it.priority) f.priority = it.priority;
    if (it.url) f.links = [{ title: system === "outlook-mail" ? "Open in Outlook" : "Open issue", url: it.url }];
    if (it.steps && it.steps.length) f.steps = it.steps.map((s, i) => ({ id: "s" + i + fnv(s.text), text: s.text, done: s.done }));
    return f;
  }
  /**
   * Plan an import / status sync. Tasks are matched on ext {system, id}. Remote changes (updatedAt or content signature)
   * update the task; a task completed or reopened in Trellis after the item's last change is written back (close / reopen)
   * when opts.writeBack; when both sides changed, the newest change wins.
   * ops: {type:"create", item, fields, ext} | {type:"update", id, patch, ext} | {type:"complete"|"reopen", id, ext}
   *      | {type:"close-remote"|"reopen-remote", id, item, ext}
   */
  /** The fields a two-way source compares and pushes: title, notes, due (date), priority (as the service's importance). */
  const pushFields = t => ({ title: String(t.title || "Untitled").slice(0, 500), notes: String(t.notes || "").replace(/\r\n/g, "\n").trim().slice(0, 4000), due: t.due ? String(t.due).slice(0, 10) : null, priority: t.priority || 0 });
  function pushDiff(t, it, kind) {
    const a = pushFields(t), out = {};
    if (a.title !== String(it.title || "")) out.title = a.title;
    if ((a.due || null) !== (it.due ? String(it.due).slice(0, 10) : null)) out.due = a.due;
    if (kind === true && a.notes !== String(it.notes || "")) out.notes = a.notes;
    if (kind === true ? IMP_OUT(a.priority) !== IMP_OUT(it.priority || 0) : (a.priority >= 3) !== ((it.priority || 0) >= 3)) out.priority = a.priority;
    return out;
  }
  function planSource(items, tasks, opts = {}) {
    const system = opts.system; const now = opts.now || Date.now(); const ops = []; let unchanged = 0, conflicts = 0;
    // opts.push: the source writes Trellis changes back (true = edits, new tasks and deletions; "edit" = edits only); needs writeBack.
    const push = opts.writeBack ? opts.push || false : false;
    const byKey = new Map(); (tasks || []).forEach(t => { if (t && t.ext && t.ext.system === system && t.ext.id != null && (!t.deletedAt || !byKey.has(String(t.ext.id)))) byKey.set(String(t.ext.id), t); });
    const seen = new Set();
    for (const it of items || []) {
      const t = byKey.get(String(it.key)); seen.add(String(it.key));
      const ext = { system, id: it.key, url: it.url || "", updatedAt: it.updatedAt || 0, sig: itemSig(it), state: it.state, syncedAt: now, ref: it.ref || null, source: opts.sourceId || null };
      if (!t) { if (it.state === "open" || opts.includeClosed) ops.push({ type: "create", item: it, fields: Object.assign(sourceFields(it, system), it.state === "closed" ? { status: "done" } : {}), ext }); continue; }
      if (t.deletedAt) { // deleted in Trellis: never re-imported; a two-way source deletes it there too
        if (push === true && !(t.ext && t.ext.removed)) ops.push({ type: "delete-remote", id: t.id, item: it, ext: Object.assign({}, ext, { removed: true }) }); else unchanged++;
        continue;
      }
      const prev = t.ext || {};
      const remoteChanged = (it.updatedAt || 0) > (prev.updatedAt || 0) || (prev.sig && prev.sig !== ext.sig);
      const localChanged = (t.updatedAt || 0) > (prev.syncedAt || 0);
      const remoteNewer = (it.updatedAt || 0) >= (t.updatedAt || 0);
      if (remoteChanged && localChanged) conflicts++;
      const patch = {};
      if (remoteChanged && (!localChanged || remoteNewer)) {
        const nf = sourceFields(it, system);
        if (nf.title !== t.title) patch.title = nf.title;
        if ((it.due || null) !== (t.due || null) && (it.due || prev.due)) patch.due = it.due || null;
        if (it.notes && nf.notes !== t.notes && !localChanged) patch.notes = nf.notes;
      }
      const done = isDone(t);
      let stateOp = null;
      const remoteWins = remoteChanged && (!localChanged || remoteNewer);
      if (it.state === "closed" && !done) {
        // Seen closed before and reopened here since → write the reopen back; otherwise the item was closed remotely.
        if (prev.state === "closed" && localChanged && !remoteWins) stateOp = opts.writeBack ? "reopen-remote" : null;
        else stateOp = "complete";
      } else if (it.state === "open" && done) {
        if (prev.state === "closed" && remoteChanged) stateOp = "reopen"; // reopened remotely
        else if (localChanged && !remoteWins) stateOp = opts.writeBack ? "close-remote" : null; // completed here
        else if (remoteWins) stateOp = "reopen";
      }
      if (Object.keys(patch).length) ops.push({ type: "update", id: t.id, patch, ext });
      // Edited in Trellis since the last sync and newer than the remote change → write the edit there.
      const pushed = push && localChanged && !remoteWins ? pushDiff(t, it, push) : {};
      if (Object.keys(pushed).length) ops.push({ type: "update-remote", id: t.id, item: it, fields: pushed, ext });
      if (stateOp === "complete" || stateOp === "reopen") ops.push({ type: stateOp, id: t.id, ext });
      if (stateOp === "close-remote" || stateOp === "reopen-remote") ops.push({ type: stateOp, id: t.id, item: it, ext: Object.assign({}, ext, { state: stateOp === "close-remote" ? "closed" : "open" }) });
      if (!Object.keys(patch).length && !stateOp && !Object.keys(pushed).length) { unchanged++; if (remoteChanged) ops.push({ type: "update", id: t.id, patch: {}, ext }); }
    }
    // New open tasks in the source's project (opts.projectId) that aren't linked yet → create them there.
    if (push === true && opts.projectId) {
      const hint = (items || []).find(it => it.ref && it.ref.listId) || null;
      for (const t of tasks || []) if (t && !t.deletedAt && !t.ext && t.projectId === opts.projectId && !isDone(t) && !t.cancelled && String(t.title || "").trim())
        ops.push({ type: "create-remote", id: t.id, fields: pushFields(t), hint: hint ? { listId: hint.ref.listId, list: hint.list || "" } : {} });
    }
    return { ops, unchanged, conflicts };
  }

  /* ---------------- Two-way calendar sync ----------------
     Settings {provider, calendarId, inbox, importNew, importProjectId}; a project opts in with project.gxCalSync.
     Task ↔ event mapping lives on the task (synced): t.gxCal = {id, field, sig, esig, upd, at, start}. */
  const MARKER = /trellis:task\/([A-Za-z0-9_-]+)/;
  const markerLine = id => `Trellis task: trellis:task/${id}`;
  function eligible(t, cfg, projects) {
    if (!t || t.deletedAt || isDone(t) || t.cancelled || t.status === "reference") return false;
    if (!t.start && !t.due && !t.planned) return false; // planned = the Todoist/Things "date" (Todoist quick-add style stores dates there)
    if (t.projectId) { const p = projects && projects[t.projectId]; return !!(p && !p.deletedAt && p.gxCalSync); }
    return !!(cfg && cfg.inbox);
  }
  /** The event a task should have: {title, start, end, allDay, description, field}. */
  function taskToEvent(t) {
    let field, start, allDay;
    if (t.start && t.start.length > 10) { field = "start"; start = t.start; }
    else if (t.planned && t.planned.length > 10) { field = "plannedTime"; start = t.planned; }
    else if (t.due && t.due.length > 10) { field = "dueTime"; start = t.due; }
    else if (t.planned) { field = "planned"; start = t.planned.slice(0, 10); allDay = true; }
    else if (t.due) { field = "due"; start = t.due.slice(0, 10); allDay = true; }
    else { field = "startDate"; start = t.start.slice(0, 10); allDay = true; }
    const end = allDay ? addDays(start, 1) : addMin(start, t.estimate > 0 ? Math.round(t.estimate) : 30);
    const notes = String(t.notes || "").replace(MARKER, "").trim();
    return { title: String(t.title || "Untitled").slice(0, 500), start, end, allDay: !!allDay, description: (notes ? notes.slice(0, 6000) + "\n\n" : "") + markerLine(t.id), field };
  }
  const evSig = e => fnv(JSON.stringify([e.title, e.start, e.allDay ? null : e.end, !!e.allDay, String(e.description || "").replace(MARKER, "").trim()]));
  const taskSig = t => evSig(taskToEvent(t));
  /** Task fields from a (changed) event, for the task's mapped field. */
  function eventToPatch(ev, t, field) {
    const patch = {}; field = field || (t && t.gxCal && t.gxCal.field) || "start";
    if (ev.title && ev.title !== t.title) patch.title = ev.title;
    const notes = String(ev.description || "").replace(/\n*Trellis task: trellis:task\/[A-Za-z0-9_-]+\s*$/, "").replace(MARKER, "").trim();
    if (ev.description != null && notes !== String(t.notes || "").trim()) patch.notes = notes;
    if (ev.allDay) {
      const d = ev.start.slice(0, 10);
      if (field === "start" || field === "startDate") { if (t.start !== d) patch.start = d; }
      else if (field === "planned" || field === "plannedTime") { if (t.planned !== d) patch.planned = d; }
      else if (t.due !== d) patch.due = d;
    } else {
      const dur = Math.round((toDate(ev.end || addMin(ev.start, 30)) - toDate(ev.start)) / 60000);
      if (field === "dueTime") { if (t.due !== ev.start) patch.due = ev.start; }
      else if (field === "planned" || field === "plannedTime") { if (t.planned !== ev.start) patch.planned = ev.start; }
      else if (t.start !== ev.start) patch.start = ev.start;
      if (dur > 0 && dur < 1440 && dur !== (t.estimate || 30)) patch.estimate = dur;
    }
    return patch;
  }
  /**
   * Plan one calendar sync run. tasks: array; events: normalized events in [lo, hi]; returns ops:
   *   {type:"create", taskId, body} {type:"update-remote", taskId, eventId, body} {type:"update-local", taskId, patch, event}
   *   {type:"delete-remote", eventId, taskId|null} {type:"unschedule", taskId, field} {type:"link", taskId, event}
   *   {type:"import", event} (importNew: an event in the calendar without a Trellis marker)
   */
  function planCal({ tasks, projects, events, cfg = {}, lo, hi }) {
    const ops = []; const byId = new Map(), byTask = new Map(); const taskIds = new Set((tasks || []).map(t => t.id));
    (events || []).forEach(e => { byId.set(e.id, e); const m = MARKER.exec(e.description || ""); if (m) byTask.set(m[1], e); });
    const used = new Set();
    for (const t of tasks || []) {
      const m = t.gxCal || null; const elig = eligible(t, cfg, projects);
      const ev = (m && m.id && byId.get(m.id)) || byTask.get(t.id) || null;
      if (ev) used.add(ev.id);
      if (!elig) { if (ev) ops.push({ type: "delete-remote", eventId: ev.id, taskId: t.id }); else if (m) ops.push({ type: "unlink", taskId: t.id }); continue; }
      const body = taskToEvent(t);
      if (!ev) {
        const inWin = m && m.start && m.start.slice(0, 10) >= lo && m.start.slice(0, 10) <= hi;
        if (m && m.id && inWin && taskSig(t) === m.sig) { ops.push({ type: "unschedule", taskId: t.id, field: m.field || body.field }); continue; } // deleted in the calendar
        if (m && m.id && !inWin) continue; // outside the listed window: nothing to compare
        ops.push({ type: "create", taskId: t.id, body }); continue;
      }
      const lc = !m || taskSig(t) !== m.sig, rc = !m || evSig(ev) !== m.esig;
      if (!lc && !rc) { if (!m || m.id !== ev.id) ops.push({ type: "link", taskId: t.id, event: ev }); continue; }
      const evNewer = (ev.updated || 0) > (t.updatedAt || 0);
      if (lc && rc && m) ops.push({ type: "conflict", taskId: t.id, winner: evNewer ? "calendar" : "trellis" });
      if (rc && (!lc || evNewer)) ops.push({ type: "update-local", taskId: t.id, patch: eventToPatch(ev, t, (m && m.field) || body.field), event: ev, field: (m && m.field) || body.field });
      else ops.push({ type: "update-remote", taskId: t.id, eventId: ev.id, body });
    }
    for (const e of events || []) {
      if (used.has(e.id)) continue;
      const mk = MARKER.exec(e.description || "");
      if (mk && !taskIds.has(mk[1])) ops.push({ type: "delete-remote", eventId: e.id, taskId: null, orphan: true }); // its task was purged
      else if (!mk && cfg.importNew) ops.push({ type: "import", event: e });
    }
    return ops;
  }
  function importFields(ev, cfg) {
    const f = { title: String(ev.title || "Event").slice(0, 500), notes: String(ev.description || "").trim(), status: "next", projectId: cfg.importProjectId || null };
    if (ev.allDay) f.due = ev.start.slice(0, 10);
    else { f.start = ev.start; const dur = Math.round((toDate(ev.end || addMin(ev.start, 30)) - toDate(ev.start)) / 60000); if (dur > 0 && dur < 1440) f.estimate = dur; }
    return f;
  }
  /**
   * Run a sync against an adapter {list(lo, hi), create(body), update(id, body), remove(id)} → events {id, title, start, end,
   * allDay, description, updated}. `apply` performs local changes: {patch(taskId, patch), setMap(taskId, map|null), create(fields) → task,
   * get(taskId) → task}. Returns counts.
   */
  async function runCal({ adapter, tasks, projects, cfg = {}, now = new Date(), apply }) {
    const today = ymd(now); const lo = addDays(today, -(cfg.pastDays || 30)), hi = addDays(today, cfg.futureDays || 365);
    const events = await adapter.list(lo, hi);
    const ops = planCal({ tasks, projects, events, cfg, lo, hi });
    const r = { created: 0, updatedRemote: 0, updatedLocal: 0, deletedRemote: 0, unscheduled: 0, imported: 0, conflicts: 0, errors: [] };
    const mapFor = (t, ev, body) => ({ id: ev.id, field: body.field, sig: taskSig(t), esig: evSig(Object.assign({}, body, ev.title ? ev : {}, { description: (ev.description != null ? ev.description : body.description) })), upd: ev.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
    for (const op of ops) {
      try {
        if (op.type === "conflict") { r.conflicts++; continue; }
        if (op.type === "create") { const t = apply.get(op.taskId); const ev = await adapter.create(op.body); if (ev && ev.id) apply.setMap(op.taskId, mapFor(t, Object.assign({}, op.body, ev), op.body)); r.created++; }
        else if (op.type === "update-remote") { const t = apply.get(op.taskId); const ev = await adapter.update(op.eventId, op.body); apply.setMap(op.taskId, mapFor(t, Object.assign({ id: op.eventId }, op.body, ev || {}), op.body)); r.updatedRemote++; }
        else if (op.type === "update-local") {
          if (Object.keys(op.patch).length) apply.patch(op.taskId, op.patch);
          const t = apply.get(op.taskId); const body = taskToEvent(t);
          apply.setMap(op.taskId, { id: op.event.id, field: op.field, sig: taskSig(t), esig: evSig(op.event), upd: op.event.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
          r.updatedLocal++;
        }
        else if (op.type === "link") { const t = apply.get(op.taskId); const body = taskToEvent(t); apply.setMap(op.taskId, { id: op.event.id, field: body.field, sig: taskSig(t), esig: evSig(op.event), upd: op.event.updated || 0, at: now.getTime(), start: body.start, cal: cfg.calendarId || "" }); }
        else if (op.type === "delete-remote") { await adapter.remove(op.eventId); if (op.taskId) apply.setMap(op.taskId, null); r.deletedRemote++; }
        else if (op.type === "unlink") apply.setMap(op.taskId, null);
        else if (op.type === "unschedule") { const fld = op.field; apply.patch(op.taskId, fld === "start" || fld === "startDate" ? { start: null } : fld === "planned" || fld === "plannedTime" ? { planned: null } : { due: null }); apply.setMap(op.taskId, null); r.unscheduled++; }
        else if (op.type === "import") {
          const t = apply.create(importFields(op.event, cfg));
          const body = taskToEvent(t);
          const ev = await adapter.update(op.event.id, { description: body.description });
          const full = Object.assign({}, op.event, ev || {}, { description: body.description });
          apply.setMap(t.id, { id: op.event.id, field: body.field, sig: taskSig(t), esig: evSig(full), upd: full.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
          r.imported++;
        }
      } catch (e) { r.errors.push({ op: op.type, taskId: op.taskId || null, code: (e && e.code) || "error", message: String((e && e.message) || e).slice(0, 200) }); if (e && ["needs_reauth", "no_mcp", "server_not_connected", "not_in_manifest", "blocked_by_policy", "no_network", "consent_required", "approval_required"].includes(e.code)) throw e; }
    }
    return r;
  }

  /* ---------- calendar adapters ---------- */
  const unwrap = r => (r && typeof r === "object" && "payload" in r ? r.payload : r);
  function arrOf(p) {
    if (Array.isArray(p)) return p; if (!p || typeof p !== "object") { if (typeof p === "string") { try { return arrOf(JSON.parse(p)); } catch (e) { return []; } } return []; }
    return p.events || p.items || p.value || (p.data && (p.data.events || p.data.items)) || (p.result && (p.result.events || p.result.items)) || [];
  }
  function eventIdOf(r) {
    const p = unwrap(r); if (!p) return null;
    if (typeof p === "string") { try { return eventIdOf(JSON.parse(p)); } catch (e) { const m = /"?(?:eventId|id)"?\s*[:=]\s*"?([A-Za-z0-9_]{5,})/.exec(p); return m ? m[1] : null; } }
    return p.eventId || p.id || (p.event && (p.event.id || p.event.eventId)) || null;
  }
  function normGoogle(e) {
    if (!e || e.status === "cancelled") return null;
    const allDay = !!(e.start && e.start.date && !e.start.dateTime) || e.allDay === true;
    const start = wall(e.start && typeof e.start === "object" ? e.start : e.startTime || e.start, allDay); if (!start) return null;
    const end = wall(e.end && typeof e.end === "object" ? e.end : e.endTime || e.end, allDay);
    return { id: e.id || e.eventId, title: e.summary != null ? String(e.summary) : String(e.title || ""), start, end, allDay, description: e.description != null ? String(e.description) : "", updated: msOf(e.updated || e.updateTime), url: e.htmlLink || "", location: e.location || "" };
  }
  /** Google Calendar through the claude.ai connector (tool names and arguments from the connector's published schemas). */
  function gcalAdapter({ mcp, server = "Google Calendar", calendarId = "" }) {
    const call = async (tool, args) => { const m = typeof mcp === "function" ? await mcp() : mcp; if (!m) throw { code: "no_mcp" }; return unwrap(await m.callTool(server, tool, args)); };
    const cal = calendarId ? { calendarId } : {};
    const times = b => (b.allDay ? { startTime: `${b.start.slice(0, 10)}T00:00:00`, endTime: `${(b.end || addDays(b.start, 1)).slice(0, 10)}T00:00:00`, allDay: true } : { startTime: `${b.start}:00`, endTime: `${b.end}:00`, allDay: false });
    return {
      async list(lo, hi) {
        const out = []; let token = null, n = 0;
        do {
          const args = Object.assign({ startTime: `${lo}T00:00:00`, endTime: `${hi}T23:59:59`, pageSize: 250, orderBy: "startTime" }, cal); if (token) args.pageToken = token;
          const p = await call("list_events", args);
          out.push(...arrOf(p).map(normGoogle).filter(Boolean)); token = p && p.nextPageToken; n++;
        } while (token && n < 10);
        return out;
      },
      async create(b) {
        const r = await call("create_event", Object.assign({ summary: b.title, description: b.description, availability: b.allDay ? "AVAILABILITY_FREE" : "AVAILABILITY_BUSY", notificationLevel: "NONE" }, times(b), cal));
        const id = eventIdOf(r); if (!id) throw { code: "tool_error", message: "Google Calendar didn't return the new event's id." };
        const ev = normGoogle(Object.assign({ id }, typeof r === "object" ? (r.event || r) : {}));
        return { id, updated: (ev && ev.updated) || 0 };
      },
      async update(id, b) {
        const args = Object.assign({ eventId: id, notificationLevel: "NONE" }, cal);
        if (b.title != null) args.summary = b.title;
        if (b.description != null) args.description = b.description;
        if (b.start) Object.assign(args, times(b));
        const r = await call("update_event", args);
        const ev = normGoogle(Object.assign({ id }, r && typeof r === "object" ? (r.event || r) : {}));
        return { id, updated: (ev && ev.updated) || 0 };
      },
      async remove(id) { try { await call("delete_event", Object.assign({ eventId: id, notificationLevel: "NONE" }, cal)); } catch (e) { if (!(e && (e.code === "tool_error" || e.code === "not_found"))) throw e; } },
    };
  }
  /** Outlook / Microsoft 365 calendar through Microsoft Graph (apps and the sync server; the claude.ai page can't reach Graph). */
  function graphAdapter({ fetch: f, auth, base = "https://graph.microsoft.com/v1.0", calendarId = "", timeZone }) {
    const tz = timeZone || (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC") || "UTC";
    const root = `${base.replace(/\/+$/, "")}/me${calendarId ? `/calendars/${encodeURIComponent(calendarId)}` : ""}`;
    const norm = e => {
      if (!e || e.isCancelled) return null;
      const allDay = !!e.isAllDay; const st = e.start && e.start.dateTime ? String(e.start.dateTime).slice(0, 16) : null; if (!st) return null;
      const en = e.end && e.end.dateTime ? String(e.end.dateTime).slice(0, 16) : null;
      return { id: e.id, title: e.subject || "", start: allDay ? st.slice(0, 10) : st, end: allDay ? (en || "").slice(0, 10) : en, allDay, description: e.body && e.body.content != null ? String(e.body.content).replace(/\r\n/g, "\n").trim() : "", updated: msOf(e.lastModifiedDateTime), url: e.webLink || "" };
    };
    const payload = b => {
      const o = {};
      if (b.title != null) o.subject = b.title;
      if (b.description != null) o.body = { contentType: "text", content: b.description };
      if (b.start) { o.isAllDay = !!b.allDay; o.start = { dateTime: b.allDay ? `${b.start.slice(0, 10)}T00:00:00` : `${b.start}:00`, timeZone: tz }; o.end = { dateTime: b.allDay ? `${(b.end || addDays(b.start, 1)).slice(0, 10)}T00:00:00` : `${b.end}:00`, timeZone: tz }; o.showAs = b.allDay ? "free" : "busy"; }
      return o;
    };
    const H = tok => Object.assign({ Prefer: `outlook.timezone="${tz}", outlook.body-content-type="text"` }, bearer(tok));
    return {
      async list(lo, hi) { return auth.with(async tok => (await pages(f, `${root}/calendarView?startDateTime=${lo}T00:00:00&endDateTime=${hi}T23:59:59&$top=200&$select=id,subject,body,start,end,isAllDay,lastModifiedDateTime,isCancelled,webLink`, H(tok), j => (j && j.value) || [], 20)).map(norm).filter(Boolean)); },
      async create(b) { return auth.with(async tok => { const r = await http(f, `${root}/events`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, H(tok)), body: JSON.stringify(payload(b)) }); return { id: r.json.id, updated: msOf(r.json.lastModifiedDateTime) }; }); },
      async update(id, b) { return auth.with(async tok => { const r = await http(f, `${base.replace(/\/+$/, "")}/me/events/${encodeURIComponent(id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, H(tok)), body: JSON.stringify(payload(b)) }); return { id, updated: msOf(r.json && r.json.lastModifiedDateTime) }; }); },
      async remove(id) { return auth.with(async tok => { await http(f, `${base.replace(/\/+$/, "")}/me/events/${encodeURIComponent(id)}`, { method: "DELETE", headers: H(tok), okStatus: [404] }); }); },
    };
  }

  /* ---------------- External calendar feeds: categories, colours, Show in Areas (Mindwtr) ---------------- */
  const PALETTE = ["#3B7DD8", "#2C9A6A", "#C2562B", "#8A56C2", "#C23B6E", "#2A8FA0", "#9A7A1E", "#5A6B7D", "#B5452F", "#3D8F3D"];
  const autoColor = key => PALETTE[parseInt(fnv(String(key)), 36) % PALETTE.length];
  /** Category calendars of a feed: distinct first categories (in first-seen order); more than eight → the feed stays one calendar. */
  function calendarsOf(events) {
    const seen = []; const colors = {};
    for (const e of events || []) { const c = (e.categories || [])[0]; if (c && !seen.includes(c)) seen.push(c); if (c && e.catColor && !colors[c]) colors[c] = e.catColor; }
    return seen.length > 8 ? [] : seen.map(name => ({ name, color: colors[name] || null }));
  }
  const keyOf = (feedId, e, split) => (split && e.categories && e.categories[0] ? `${feedId}::${e.categories[0]}` : feedId);
  /** Colour: the user's pick, else the feed's own (COLOR / X-APPLE-CALENDAR-COLOR / category colour), else a stable automatic one. */
  function colorOf(cfg, feedId, e, split) {
    const fc = (cfg && cfg[feedId]) || {}; const cat = split && e.categories && e.categories[0];
    if (cat && fc.cats && fc.cats[cat] && fc.cats[cat].color) return fc.cats[cat].color;
    if (cat && e.catColor) return e.catColor;
    if (!cat && fc.color) return fc.color;
    if (cat) return autoColor(feedId + "::" + cat);
    return e.color || e.feedColor || autoColor(feedId);
  }
  /** Visible under the global Area filter (sel: selected area ids, exc: excluded); feeds with no (live) areas show in All areas. */
  function inAreas(areas, liveAreaIds, sel, exc) {
    const a = (areas || []).filter(x => !liveAreaIds || liveAreaIds.includes(x));
    if (!a.length) return true;
    if (sel && sel.length && !a.some(x => sel.includes(x))) return false;
    if (exc && exc.length && a.every(x => exc.includes(x))) return false;
    return true;
  }

  /** Auto-sync retry delay after `failures` consecutive failures: 1, 2, 4, 8, then 10 minutes. */
  const backoffMs = failures => failures <= 0 ? 0 : Math.min(10 * 60000, 60000 * Math.pow(2, failures - 1));

  return {
    http, OAUTH, pkcePair, authUrl, exchangeCode, refreshToken, makeAuth, dbxArg, DropboxTransport, OneDriveTransport,
    SOURCES, normalizeGithub, normalizeGitlab, normalizeTodo, normalizeMail, normalizePlanner, planSource, sourceFields, itemSig, pushFields, todoBody,
    cal: { MARKER, markerLine, eligible, taskToEvent, eventToPatch, evSig, taskSig, plan: planCal, run: runCal, importFields, gcalAdapter, graphAdapter, normGoogle, eventIdOf },
    feeds: { calendarsOf, keyOf, colorOf, autoColor, inAreas, PALETTE },
    backoffMs, wall, fnv, addDays, addMin,
  };
})();
if (typeof module !== "undefined") module.exports = GX;

/* ======================================================================================================================
   Browser UI
   ====================================================================================================================== */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("gx." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.GXUI = { msg: {}, busy: {}, calRuns: 0, last: {}, hiddenAreaCap: 0, autoRuns: [], fetch: null };
  const META = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("gx-meta-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("gx-meta-" + k, JSON.stringify(v)); } catch (e) {} }, patch(k, v) { this.set(k, Object.assign({}, this.get(k, {}), v)); } });
  const apps = () => !!window.TRELLIS_PLATFORM;
  /* Plain web page / self-hosted web app (not the claude.ai artifact, whose CSP blocks other hosts): Dropbox and Microsoft
     Graph answer browser CORS requests, so Dropbox / OneDrive sync, Graph task sources and Outlook calendar run directly here. */
  const webDirect = () => !apps() && !(window.claude && window.claude.use) && typeof fetch === "function";
  const direct = () => apps() || webDirect();
  W.direct = direct;
  const net = () => W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); scheduleRender(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} gx-msg" role="status" data-gx-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const when = ms => ms ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : IT("never", "never");
  const sw = (act, on, label, sub, extra = "") => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""} ${extra}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  const liveProjects = () => Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived").sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const areas = () => visibleAreas().filter(a => a && !a.deleted && !a.deletedAt);
  const getMcp = () => (typeof syncGetMcp === "function" ? syncGetMcp() : (window.claude && window.claude.use ? Promise.resolve(window.claude.use("mcp")).catch(() => null) : Promise.resolve(null)));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "gx-cal": "calendar", "gx-feeds": "calendar", "gx-ms": "integrations", "gx-sources": "integrations", "gx-auto": "sync" });
  function errText(e, service) {
    const c = e && e.code;
    if (c === "needs_server") return String((e && e.message) || IT("errNeedsServer", "{service} can't be reached from a web page. Connect a Trellis Sync server (Settings → Sync), or use the Trellis desktop app.", { service }));
    if (c === "no_mcp") return IT("errNoMcp", "{service} works through your claude.ai connector. Open this page in claude.ai.", { service });
    if (c === "no_network") return direct() ? IT("errNet", "Couldn't reach {service}. Check the connection and try again.", { service }) : IT("errNetPage", "This page can't reach {service} directly. Use the Trellis apps, or let your Trellis Sync server fetch it.", { service });
    if (c === "needs_reauth") return IT("errAuth", "{service} refused the sign-in. Sign in again or paste a new token.", { service });
    if (c === "server_not_connected" || c === "server_not_found") return IT("errConn", "Add the {service} connector in claude.ai Settings → Connectors first.", { service });
    if (c === "not_in_manifest" || c === "approval_required" || c === "consent_required") return IT("errConsent", "This page isn't allowed to use {service} yet. Allow it when claude.ai asks, then try again.", { service });
    if (c === "rate_limited") return IT("errRate", "{service} is limiting requests. Try again in a few minutes.", { service });
    if (c === "forbidden") return IT("errForbidden", "{service} says this token can't do that. Check its scopes.", { service });
    return IT("errOther", "{service} reported a problem: {msg}", { service, msg: String((e && e.message) || c || "unknown error").slice(0, 200) });
  }

  /* ---------------- Microsoft and Dropbox accounts (device meta; tokens never sync) ---------------- */
  const acct = k => META().get(k, {}) || {};
  const setAcct = (k, v) => META().set(k, v);
  const authFor = (k, provider) => GX.makeAuth(acct(k), { fetch: net(), provider, onUpdate: c => setAcct(k, Object.assign(acct(k), c)) });
  const redirectUri = () => location.origin + location.pathname;
  async function signIn(k, provider) {
    const a = acct(k);
    if (!a.clientId) { say(k, IT("needClientId", "Enter the app's client ID (app key) first."), "err"); return; }
    try {
      const p = await GX.pkcePair();
      META().set("gxPkce", { k, provider, verifier: p.verifier, state: p.state, clientId: a.clientId, tenant: a.tenant || "", redirectUri: redirectUri() });
      const url = GX.authUrl(provider, { clientId: a.clientId, redirectUri: redirectUri(), challenge: p.challenge, state: p.state, tenant: a.tenant });
      W.lastAuthUrl = url;
      if (!W.noRedirect) location.assign(url);
    } catch (e) { say(k, errText(e, provider === "dropbox" ? "Dropbox" : "Microsoft"), "err"); }
  }
  /** Finish a PKCE sign-in when the provider redirects back with ?code=…&state=… */
  async function finishSignIn() {
    const q = new URLSearchParams(location.search); const code = q.get("code"), state = q.get("state");
    const pend = META().get("gxPkce", null);
    if (!code || !pend || pend.state !== state) return;
    META().set("gxPkce", null);
    try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {}
    try {
      const tok = await GX.exchangeCode(net(), pend.provider, { clientId: pend.clientId, code, verifier: pend.verifier, redirectUri: pend.redirectUri, tenant: pend.tenant });
      setAcct(pend.k, Object.assign(acct(pend.k), tok));
      toast(IT("signedIn", "Signed in."));
    } catch (e) { toast(errText(e, pend.provider === "dropbox" ? "Dropbox" : "Microsoft")); }
    refresh();
  }
  W.finishSignIn = finishSignIn;
  function accountHTML(k, provider, name) {
    const a = acct(k); const signed = !!(a.accessToken || a.refreshToken);
    return `<div class="gx-acct" data-gx-acct="${k}"><div class="fl-grid">
        <label>${esc(provider === "dropbox" ? IT("appKey", "App key (client ID)") : IT("clientId", "Application (client) ID"))}<input class="ctl" data-gx-acct-f="${k}:clientId" value="${esc(a.clientId || "")}" autocomplete="off" spellcheck="false"></label>
        ${provider === "microsoft" ? `<label>${esc(IT("tenant", "Tenant (optional)"))}<input class="ctl" data-gx-acct-f="${k}:tenant" value="${esc(a.tenant || "")}" placeholder="common" autocomplete="off"></label>` : ""}
        <label>${esc(IT("accessToken", "Or paste an access token"))}<input class="ctl" type="password" data-gx-acct-f="${k}:accessToken" value="" placeholder="${signed ? esc(IT("tokenSaved", "Saved — paste to replace")) : ""}" autocomplete="off"></label></div>
      <div class="fl-inline"><button type="button" class="btn sm" data-act="gx-signin" data-v="${k}:${provider}" ${direct() ? "" : "disabled"}>${esc(IT("signIn", "Sign in with {name}", { name }))}</button>${signed ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span><button type="button" class="btn sm" data-act="gx-signout" data-v="${k}">${esc(IT("signOut", "Sign out"))}</button>` : ""}</div>
      <p class="muted gx-note">${esc(direct() ? IT("acctNoteApps", "Saved on this device only. Sign-in uses PKCE (no app secret); register this page's address as the redirect URI.") : IT("acctNotePage", "The claude.ai page can't reach {name}. Use the Trellis apps, or a token pasted here is used by the apps on this device.", { name }))}</p>${msgHTML(k)}</div>`;
  }
  document.addEventListener("change", e => {
    const f = e.target && e.target.dataset && e.target.dataset.gxAcctF; if (!f) return;
    const [k, field] = f.split(":"); const v = e.target.value.trim(); const a = acct(k);
    if (field === "accessToken") { if (!v) return; Object.assign(a, { accessToken: v, expiresAt: null }); e.target.value = ""; } else a[field] = v;
    setAcct(k, a); refresh();
  });
  ACT["gx-signin"] = (el) => { const [k, provider] = String(el.dataset.v).split(":"); signIn(k, provider); };
  ACT["gx-signout"] = (el) => { const a = acct(el.dataset.v); setAcct(el.dataset.v, { clientId: a.clientId, tenant: a.tenant }); refresh(); };

  /* ---------------- Dropbox / OneDrive sync providers (SP-D04) ---------------- */
  if (typeof registerSyncProvider === "function" && typeof TrellisSync !== "undefined") {
    registerSyncProvider({
      id: "dropbox", get label() { return direct() ? "Dropbox" : "Dropbox (apps only)"; }, kind: "files", appsOnly: true, available: () => direct(),
      settingsHTML: () => accountHTML("gxDropbox", "dropbox", "Dropbox") + `<p class="muted gx-note">${esc(IT("dbxNote", "Trellis keeps one file per device in the Dropbox folder “Trellis Sync” (inside the app folder for app-folder keys)."))}</p>`,
      sync: (local, ctx) => TrellisSync.runFileSync({ transport: GX.DropboxTransport(Object.assign({ fetch: net(), auth: authFor("gxDropbox", "dropbox") }, acct("gxDropbox").apiBase ? { apiBase: acct("gxDropbox").apiBase, contentBase: acct("gxDropbox").contentBase } : {})), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
    });
    registerSyncProvider({
      id: "onedrive", get label() { return direct() ? "OneDrive" : "OneDrive (apps only)"; }, kind: "files", appsOnly: true, available: () => direct(),
      settingsHTML: () => accountHTML("gxMs", "microsoft", "Microsoft") + `<p class="muted gx-note">${esc(IT("odNote", "Trellis keeps one file per device in OneDrive → Apps → (your app) → Trellis Sync."))}</p>`,
      sync: (local, ctx) => TrellisSync.runFileSync({ transport: GX.OneDriveTransport(Object.assign({ fetch: net(), auth: authFor("gxMs", "microsoft") }, acct("gxMs").graphBase ? { base: acct("gxMs").graphBase } : {})), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
    });
  }

  /* ---------------- Two-way calendar sync (Todoist 96 / 97, TickTick 68) ---------------- */
  const calCfg = () => S.settings.gxCal || {};
  const calCfgW = patch => { S.settings.gxCal = Object.assign({}, calCfg(), patch); saveSettings(); };
  function calAdapter() {
    const c = calCfg();
    if (c.provider === "outlook") return GX.cal.graphAdapter({ fetch: net(), auth: authFor("gxMs", "microsoft"), base: acct("gxMs").graphBase || undefined, calendarId: c.calendarId || "", timeZone: S.settings.timeZone || undefined });
    return GX.cal.gcalAdapter({ mcp: getMcp, calendarId: c.calendarId || "" });
  }
  let calQuiet = false;
  async function calSyncNow(manual) {
    const c = calCfg(); if (W.busy.cal) return;
    if (!c.on) { if (manual) say("cal", IT("calOff", "Turn on two-way calendar sync first."), "err"); return; }
    W.busy.cal = true; if (manual) say("cal", IT("syncing", "Syncing…"));
    const service = c.provider === "outlook" ? "Outlook" : "Google Calendar";
    try {
      const r = await GX.cal.run({
        adapter: calAdapter(), tasks: Object.values(S.tasks), projects: S.projects, cfg: c, now: typeof wallNow === "function" ? wallNow() : new Date(),
        apply: {
          get: id => S.tasks[id],
          patch: (id, patch) => { calQuiet = true; try { updateTask(id, patch, { by: "calendar" }); } finally { calQuiet = false; } },
          setMap: (id, m) => { const t = S.tasks[id]; if (!t) return; if (m) t.gxCal = m; else delete t.gxCal; calQuiet = true; try { saveTask(t); } finally { calQuiet = false; } },
          create: f => { calQuiet = true; try { return createTask(f, { by: "calendar" }); } finally { calQuiet = false; } },
        },
      });
      W.calRuns++; W.last.cal = r; calCfgW({ lastRun: Date.now(), lastResult: r, consent: true });
      const parts = IT("calResult", "{created} added to the calendar, {updatedRemote} updated there, {updatedLocal} updated here, {deletedRemote} removed, {imported} imported", r);
      say("cal", parts + (r.conflicts ? " · " + IT("calConflicts", "{count} conflicts (newest change kept)", { count: r.conflicts }) : "") + (r.errors.length ? " · " + IT("calErrors", "{count} failed", { count: r.errors.length }) : "") + ".", r.errors.length ? "err" : "ok");
    } catch (e) { W.last.calErr = e; say("cal", errText(e, service), "err"); }
    finally { W.busy.cal = false; refresh(); scheduleRender(); }
  }
  W.calSyncNow = calSyncNow;
  let calTimer = null;
  function calEdited(t) {
    if (calQuiet || !t) return; const c = calCfg(); if (!c.on || !c.auto || !c.consent) return;
    if (!(t.gxCal || GX.cal.eligible(t, c, S.projects))) return;
    clearTimeout(calTimer); calTimer = setTimeout(() => calSyncNow(false), W.calDebounceMs || 20000);
  }
  if (typeof saveTask === "function") saveTask = (orig => function (t) { const r = orig.apply(this, arguments); try { calEdited(t); } catch (e) {} return r; })(saveTask); // eslint-disable-line no-global-assign
  setInterval(() => { const c = calCfg(); if (c.on && c.auto && c.consent && !document.hidden && Date.now() - (c.lastRun || 0) >= 15 * 60000) calSyncNow(false); }, 60000);
  function calHTML() {
    const c = calCfg(); const r = c.lastResult;
    const gcalOk = !apps() && !!(window.claude && window.claude.use);
    return `<p class="muted gx-note">${esc(IT("calSub", "Tasks with a date in the projects you choose become calendar events. Edits on either side carry over: move or rename the event and the task follows; change the task and the event follows. When both changed, the newest change wins. Completing or deleting a task removes its event; deleting the event removes the task's date."))}</p>
      ${sw("gx-cal-on", !!c.on, IT("calOn", "Two-way calendar sync"), "")}
      <div class="fl-grid"><label>${esc(IT("calWith", "Calendar"))}<select class="ctl" data-act-change="gx-cal-provider"><option value="gcal" ${c.provider !== "outlook" ? "selected" : ""}>${esc(IT("gcalConn", "Google Calendar (claude.ai connector)"))}${gcalOk ? "" : " — " + esc(IT("claudeOnly", "claude.ai only"))}</option><option value="outlook" ${c.provider === "outlook" ? "selected" : ""}>${esc(direct() && typeof LX === "function" ? LX("w5d.outlookDirect", "Outlook / Microsoft 365") : IT("outlookGraph", "Outlook / Microsoft 365 (apps)"))}</option></select></label>
        <label>${esc(IT("calId", "Calendar ID (empty = main calendar)"))}<input class="ctl" data-act-change="gx-cal-id" value="${esc(c.calendarId || "")}" placeholder="primary" spellcheck="false"></label></div>
      <div class="gx-projs" role="group" aria-label="${esc(IT("calProjects", "Projects that sync"))}"><div class="lbl">${esc(IT("calProjects", "Projects that sync"))}</div>
        <label class="switch"><input type="checkbox" data-act-change="gx-cal-inbox" ${c.inbox ? "checked" : ""}><span>${esc(IT("noProject", "Tasks without a project"))}</span></label>
        ${liveProjects().map(p => `<label class="switch"><input type="checkbox" data-act-change="gx-cal-proj" data-v="${esc(p.id)}" ${p.gxCalSync ? "checked" : ""}><span>${esc(p.name)}</span></label>`).join("")}</div>
      ${sw("gx-cal-import", !!c.importNew, IT("calImport", "Turn new events in this calendar into tasks"), IT("calImportSub", "Use a calendar of its own for this (set its ID above), or every meeting becomes a task."))}
      ${sw("gx-cal-auto", !!c.auto, IT("calAuto", "Sync automatically"), IT("calAutoSub", "Every 15 minutes and shortly after you change a synced task, while Trellis is open (on claude.ai after the first sync you start)."))}
      <div class="fl-inline"><button type="button" class="btn primary" data-act="gx-cal-sync" ${W.busy.cal || !c.on ? "disabled" : ""}>${esc(W.busy.cal ? IT("syncing", "Syncing…") : IT("syncNow", "Sync now"))}</button><span class="muted">${esc(IT("lastRun", "Last run: {when}", { when: when(c.lastRun) }))}</span></div>
      ${c.provider === "outlook" ? accountHTML("gxMs", "microsoft", "Microsoft") : ""}${msgHTML("cal")}
      <p class="muted gx-note">${esc(IT("calCaldav", "Apple Calendar / Reminders, Thunderbird, DAVx5 and Tasks.org: add your Trellis Sync server as a CalDAV account (address https://your-server/dav/, your sync token as the password)."))}</p>`;
  }
  ACT["gx-cal-on"] = el => calCfgW({ on: !!el.checked });
  ACT["gx-cal-provider"] = el => { calCfgW({ provider: el.value }); refresh(); };
  ACT["gx-cal-id"] = el => calCfgW({ calendarId: el.value.trim() });
  ACT["gx-cal-inbox"] = el => calCfgW({ inbox: !!el.checked });
  ACT["gx-cal-import"] = el => calCfgW({ importNew: !!el.checked });
  ACT["gx-cal-auto"] = el => calCfgW({ auto: !!el.checked });
  ACT["gx-cal-proj"] = el => { const p = S.projects[el.dataset.v]; if (!p) return; p.gxCalSync = !!el.checked; saveProject(p); };
  ACT["gx-cal-sync"] = () => calSyncNow(true);
  // Trellis's own synced events stay out of the read-only Google Calendar overlay.
  if (typeof pxNormEvents === "function") {
    const oNorm = pxNormEvents;
    pxNormEvents = function (list) { const mine = new Set((typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks)).map(t => t.gxCal && t.gxCal.id).filter(Boolean)); return oNorm.call(this, (list || []).filter(e => e && !mine.has(e.id) && !GX.cal.MARKER.test(String(e.description || "")))); }; // eslint-disable-line no-global-assign
  }

  /* ---------------- Task sources: GitHub / GitLab / Microsoft 365 (SP-D07, MS To Do 47 / 12 / 48) ---------------- */
  const srcList = () => META().get("gxSources", []) || [];
  const srcSave = l => META().set("gxSources", l);
  const SRC_LABEL = () => Object.assign({ github: IT("srcGithub", "GitHub issues assigned to me"), gitlab: IT("srcGitlab", "GitLab issues assigned to me"), mstodo: IT("srcTodo", "Microsoft To Do"), outlookMail: IT("srcMail", "Flagged email (Outlook)"), planner: IT("srcPlanner", "Microsoft Planner") }, typeof window.GX_SRC_LABELS === "function" ? window.GX_SRC_LABELS() : {}); // + Gitea / Redmine (js/wave5-big.js)
  function srcProject(src, def) {
    const name = src.projectName || def.label;
    const ex = liveProjects().find(p => String(p.name).toLowerCase() === name.toLowerCase());
    return (ex || createProject({ name })).id;
  }
  async function syncSource(src) {
    const def = GX.SOURCES[src.type]; if (!def) return null;
    if (typeof W.serverRunner === "function") { const viaServer = await W.serverRunner(src); if (viaServer) return viaServer; } // Jira / OpenProject on a web page: the sync server runs them (js/wave10-int.js)
    const o = { fetch: net() };
    if (def.graph) o.auth = authFor("gxMs", "microsoft");
    const p = Object.assign({}, src, def.graph && acct("gxMs").graphBase ? { graphBase: acct("gxMs").graphBase } : {});
    const items = await def.fetch(p, o);
    const dpush = typeof def.pushFor === "function" ? def.pushFor(src) : def.push; // Planner: true once a default plan is set
    const pushOn = !!(src.writeBack && dpush);
    // a shared space's record is matched only when this member made it (red team R11-03: no other member can plant a match)
    const plan = GX.planSource(items, (typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks)).filter(t => typeof TrellisSpaces === "undefined" || TrellisSpaces.ownRec(t)), { system: def.system, now: Date.now(), writeBack: !!src.writeBack, sourceId: src.id, push: pushOn ? dpush : false, projectId: pushOn && dpush === true ? srcProject(src, def) : null });
    const r = { created: 0, updated: 0, completed: 0, reopened: 0, closedRemote: 0, reopenedRemote: 0, pushed: 0, createdRemote: 0, deletedRemote: 0, unchanged: plan.unchanged, conflicts: plan.conflicts };
    const stamp = (id, ext) => { const t = S.tasks[id]; if (t) { t.ext = Object.assign({}, t.ext, ext, { syncedAt: Date.now() + 5 }); saveTask(t); } };
    for (const op of plan.ops) {
      if (op.type === "create") { const f = Object.assign({}, op.fields); const done = f.status === "done"; f.status = "next"; f.projectId = srcProject(src, def); f.ext = op.ext; const t = createTask(f, { by: def.system }); if (done) completeTask(t.id); stamp(t.id, op.ext); r.created++; }
      else if (op.type === "update") { if (Object.keys(op.patch).length) { updateTask(op.id, op.patch, { by: def.system }); r.updated++; } stamp(op.id, op.ext); }
      else if (op.type === "complete") { completeTask(op.id); stamp(op.id, op.ext); r.completed++; }
      else if (op.type === "reopen") { reopenTask(op.id); stamp(op.id, op.ext); r.reopened++; }
      else if (op.type === "close-remote" || op.type === "reopen-remote") { await def[op.type === "close-remote" ? "close" : "reopen"](p, op.item, o); stamp(op.id, op.ext); r[op.type === "close-remote" ? "closedRemote" : "reopenedRemote"]++; }
      else if (op.type === "update-remote") { const u = await def.update(p, op.item, op.fields, o); const it2 = Object.assign({}, op.item, op.fields); stamp(op.id, Object.assign({}, op.ext, { sig: GX.itemSig(it2), updatedAt: Math.max(op.ext.updatedAt || 0, (u && u.updatedAt) || 0) })); r.pushed++; }
      else if (op.type === "create-remote") { const it = await def.create(p, op.fields, o, op.hint); stamp(op.id, { system: def.system, id: it.key, url: it.url || "", updatedAt: it.updatedAt || 0, sig: GX.itemSig(it), state: it.state, ref: it.ref || null, source: src.id }); r.createdRemote++; }
      else if (op.type === "delete-remote") { await def.remove(p, op.item, o); const t = S.tasks[op.id]; if (t) { t.ext = Object.assign({}, t.ext, op.ext); if (typeof persistTask === "function") persistTask(t); else saveTask(t); } r.deletedRemote++; }
    }
    return r;
  }
  async function syncSources(ids, manual) {
    if (W.busy.src) return; W.busy.src = true; if (manual) say("src", IT("syncing", "Syncing…"));
    const list = srcList().filter(s => !ids || ids.includes(s.id)); const out = [];
    try {
      for (const s of list) {
        const name = SRC_LABEL()[s.type] || s.type;
        try { const r = await syncSource(s); out.push(IT("srcResult", "{name}: {created} new, {updated} updated, {completed} completed, {closedRemote} closed there", Object.assign({ name }, r))); s.lastSync = Date.now(); s.lastError = null; }
        catch (e) { out.push(errText(e, name)); s.lastError = (e && e.code) || "error"; }
      }
      const all = srcList().map(x => list.find(y => y.id === x.id) || x); srcSave(all);
      W.last.src = out; say("src", out.join(" · ") || IT("noSources", "Add a source first."), list.some(s => s.lastError) ? "err" : "ok");
    } finally { W.busy.src = false; refresh(); scheduleRender(); }
  }
  W.syncSources = syncSources;
  W.srcList = srcList; W.srcSave = srcSave; W.authFor = authFor; W.net = net; W.acct = acct; // used by js/wave6-data.js (Planner plan/bucket)
  /** claude.ai page: the self-hosted Trellis Sync server fetches the sources (MCP tool), then a normal sync brings the tasks here. */
  async function syncSourcesOnServer() {
    if (W.busy.src) return; W.busy.src = true; say("src", IT("syncingServer", "Asking your Trellis Sync server…"));
    try {
      const m = await getMcp(); if (!m) throw { code: "no_mcp" };
      const ms = acct("gxMs");
      const sources = srcList().map(s => {
        const o = { id: s.id, type: s.type, baseUrl: s.baseUrl || undefined, user: s.user || undefined /* w10i: Jira e-mail */, projectName: s.projectName || undefined, writeBack: !!s.writeBack, planId: s.planId || undefined, bucketId: s.bucketId || undefined, includeUnassigned: s.includeUnassigned ? true : undefined };
        if (!s.sentToServer && s.token) o.token = s.token;
        if (!s.sentToServer && GX.SOURCES[s.type] && GX.SOURCES[s.type].graph && ms.accessToken) Object.assign(o, { token: ms.accessToken, refreshToken: ms.refreshToken || undefined, clientId: ms.clientId || undefined, tenant: ms.tenant || undefined });
        return o;
      });
      const res = await m.callTool("Trellis Sync", "trellis_sync_sources", sources.length ? { sources } : {});
      const p = res && typeof res === "object" && "payload" in res ? res.payload : res;
      const sc = (p && (p.structuredContent || p)) || {};
      if (p && p.isError) throw { code: "tool_error", message: (sc && sc.error) || "the server refused" };
      srcSave(srcList().map(s => Object.assign(s, { sentToServer: true })));
      const results = sc.results || [];
      say("src", results.map(x => IT("srcServerResult", "{type}: {created} new, {updated} updated, {completed} completed{err}", Object.assign({}, x, { err: x.error ? " (" + x.error + ")" : "" }))).join(" · ") + (typeof syncNow === "function" ? " " + IT("srcThenSync", "Syncing to bring them here…") : ""), results.some(x => x.error) ? "err" : "ok");
      if (typeof syncNow === "function") { try { await syncNow((META().get("sync", {}) || {}).provider || "trellis-connector"); } catch (e) { W.last.srcSyncErr = e; } }
    } catch (e) { say("src", errText(e, "Trellis Sync"), "err"); }
    finally { W.busy.src = false; refresh(); }
  }
  function sourcesHTML() {
    const L = SRC_LABEL(); const list = srcList();
    const row = s => `<div class="gx-src" data-gx-src="${esc(s.id)}"><b>${esc(L[s.type] || s.type)}</b>${s.baseUrl ? `<span class="muted mono">${esc(s.baseUrl.replace(/^https?:\/\//, ""))}</span>` : ""}<span class="muted">${esc(IT("intoProject", "into {name}", { name: s.projectName || GX.SOURCES[s.type].label }))}</span>
      ${s.lastError ? `<span class="chip warnchip">${esc(s.lastError)}</span>` : s.lastSync ? `<span class="muted">${esc(IT("lastRun", "Last run: {when}", { when: when(s.lastSync) }))}</span>` : ""}
      <label class="switch"><input type="checkbox" data-act-change="gx-src-wb" data-v="${esc(s.id)}" ${s.writeBack ? "checked" : ""}><span>${esc(IT("writeBack", "Completing the task closes it there"))}</span></label>
      <button type="button" class="btn sm danger" data-act="gx-src-del" data-v="${esc(s.id)}">${esc(IT("remove", "Remove"))}</button></div>`;
    const anyGraph = list.some(s => GX.SOURCES[s.type] && GX.SOURCES[s.type].graph);
    return `<p class="muted gx-note">${esc(IT("srcSub", "Bring issues assigned to you on GitHub or GitLab, and Microsoft To Do tasks, flagged Outlook email and Planner tasks into Trellis. Each item becomes a task with a link back; changes and closing carry over on every sync, and when both sides changed the newest change wins."))}</p>
      ${list.map(row).join("") || `<p class="muted">${esc(IT("noSources", "Add a source first."))}</p>`}
      <form class="gx-src-add" data-form="gx-src-add"><div class="fl-grid">
        <label>${esc(IT("srcType", "Source"))}<select class="ctl" name="type">${Object.entries(L).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></label>
        <label>${esc(IT("srcToken", "Personal access token (GitHub / GitLab)"))}<input class="ctl" type="password" name="token" autocomplete="off"></label>
        <label>${esc(IT("srcBase", "Server address (GitHub Enterprise / self-managed GitLab)"))}<input class="ctl" name="baseUrl" placeholder="https://api.github.com · https://gitlab.com" spellcheck="false"></label>
        <label>${esc(IT("srcProject", "Project in Trellis"))}<input class="ctl" name="projectName" placeholder="${esc(IT("srcProjectPh", "Default: the source's name"))}"></label></div>
        <div class="fl-inline"><button class="btn sm" type="submit">${esc(IT("addSource", "Add source"))}</button></div></form>
      <div class="fl-inline">${direct() ? `<button type="button" class="btn primary" data-act="gx-src-sync" ${W.busy.src || !list.length ? "disabled" : ""}>${esc(W.busy.src ? IT("syncing", "Syncing…") : IT("syncNow", "Sync now"))}</button>` : ""}
        <button type="button" class="btn ${direct() ? "sm" : "primary"}" data-act="gx-src-server" ${W.busy.src || (direct() && !list.length) ? "disabled" : ""}>${esc(IT("viaServer", "Sync through my Trellis Sync server"))}</button></div>
      ${direct() ? sw("gx-src-auto", !!META().get("gxSourcesAuto", false), IT("srcAuto", "Sync sources every 30 minutes while Trellis is open"), "") : `<p class="muted gx-note">${esc(IT("srcPage", "This page can't reach GitHub, GitLab or Microsoft directly. With the Trellis Sync server connected (Settings → Sync), the server fetches them for you; tokens you add here are sent to your server once and kept there."))}</p>`}
      ${anyGraph ? accountHTML("gxMs", "microsoft", "Microsoft") : ""}${msgHTML("src")}`;
  }
  ACT["form:gx-src-add"] = f => {
    const type = f.type.value; const def = GX.SOURCES[type]; if (!def) return;
    const base = f.baseUrl.value.trim(); if (base && !/^https?:\/\//i.test(base)) { say("src", IT("badBase", "The server address must start with https://"), "err"); return; }
    if (def.needsToken && !f.token.value.trim()) { say("src", IT("needToken", "Paste a personal access token for this source."), "err"); return; }
    const l = srcList(); l.push({ id: newId(), type, token: f.token.value.trim(), baseUrl: base, projectName: f.projectName.value.trim(), writeBack: false });
    srcSave(l); f.reset(); say("src", IT("srcAdded", "Source added. Press Sync now to import."), "ok");
  };
  ACT["gx-src-del"] = el => { srcSave(srcList().filter(s => s.id !== el.dataset.v)); refresh(); };
  ACT["gx-src-wb"] = el => { srcSave(srcList().map(s => (s.id === el.dataset.v ? Object.assign(s, { writeBack: !!el.checked, sentToServer: false }) : s))); };
  ACT["gx-src-sync"] = () => syncSources(null, true);
  ACT["gx-src-server"] = () => syncSourcesOnServer();
  ACT["gx-src-auto"] = el => META().set("gxSourcesAuto", !!el.checked);
  setInterval(() => { if (direct() && META().get("gxSourcesAuto", false) && !document.hidden && srcList().length && Date.now() - Math.max(0, ...srcList().map(s => s.lastSync || 0)) >= 30 * 60000) syncSources(null, false); }, 60000);

  /* ---------------- External calendars: categories, colours, Show in Areas (Mindwtr 199 / 200) ---------------- */
  const HID_KEY = "trellis-gx-hidden-cal-v1";
  const hidden = () => { try { return JSON.parse(localStorage.getItem(HID_KEY) || "{}") || {}; } catch (e) { return {}; } };
  const setHidden = h => { try { localStorage.setItem(HID_KEY, JSON.stringify(h)); } catch (e) {} };
  const feedCfg = () => S.settings.gxFeeds || {};
  const feedCfgW = (id, patch) => { const all = Object.assign({}, feedCfg()); all[id] = Object.assign({}, all[id] || {}, patch); S.settings.gxFeeds = all; saveSettings(); };
  const feedIdOf = e => e.feedId || (/Google Calendar/.test(e.source || "") || (typeof PX !== "undefined" && PX.gcal && (PX.gcal.events || []).includes(e)) ? "gcal" : null) || (e.source ? "src:" + e.source : null);
  /** Feeds known to the page: ICS subscriptions (js/views-extra.js) + the Google Calendar overlay. */
  function feedsList() {
    const out = (S.settings.vxIcs || []).map(f => ({ id: f.id, name: f.name || IT("calendar", "Calendar") }));
    if (S.settings.gcalOverlay) out.push({ id: "gcal", name: "Google Calendar" });
    return out;
  }
  let splitCache = { at: 0, map: {} };
  function splitOf(feedId, list) {
    if (Date.now() - splitCache.at > 2000) splitCache = { at: Date.now(), map: {} };
    if (!(feedId in splitCache.map)) splitCache.map[feedId] = GX.feeds.calendarsOf((list || []).filter(e => feedIdOf(e) === feedId)).length > 0;
    return splitCache.map[feedId];
  }
  /** Decorate and filter events: colour, calendar key; hide per-device hidden calendars; apply Show in Areas (not for capacity). */
  function filterEvents(list) {
    if (!Array.isArray(list) || !list.length) return list;
    const cfg = feedCfg(); const hid = hidden(); const af = S.ui.areaFilter || {};
    const sel = Object.keys(af).filter(k => af[k] === "in"), exc = Object.keys(af).filter(k => af[k] === "out");
    const live = areas().map(a => a.id);
    const out = [];
    for (const e of list) {
      const fid = feedIdOf(e); if (!fid) { out.push(e); continue; }
      const split = splitOf(fid, list); const key = GX.feeds.keyOf(fid, e, split);
      if (hid[fid] || hid[key]) continue;
      if (!W.hiddenAreaCap && (sel.length || exc.length) && !GX.feeds.inAreas((cfg[fid] || {}).areas, live, sel, exc)) continue;
      out.push(Object.assign({}, e, { calKey: key, color: GX.feeds.colorOf(cfg, fid, e, split), calName: split && e.categories && e.categories[0] ? e.categories[0] : e.source }));
    }
    return out;
  }
  W.filterEvents = filterEvents;
  if (typeof listCalEvents === "function") { const o = listCalEvents; listCalEvents = function () { return filterEvents(o.apply(this, arguments)); }; } // eslint-disable-line no-global-assign
  if (typeof pxAllEvents === "function") { const o = pxAllEvents; pxAllEvents = function () { return filterEvents(o.apply(this, arguments)); }; } // eslint-disable-line no-global-assign
  // Area choices never change free-time / capacity: events hidden by the Area filter still block time.
  if (typeof calCapHTML === "function") { const o = calCapHTML; calCapHTML = function () { W.hiddenAreaCap++; try { return o.apply(this, arguments); } finally { W.hiddenAreaCap--; } }; } // eslint-disable-line no-global-assign
  // Paint rendered event chips with their calendar colour (matched on title + calendar name in their label).
  AFTER.push(() => {
    const root = document.getElementById("viewBody"); if (!root) return;
    const els = root.querySelectorAll(".gc-chip,.gc-row,.gc-block,.ev-row,.vx-ev"); if (!els.length) return;
    let evs = []; try { const T0 = typeof today === "function" ? today() : GX.addDays(new Date().toISOString().slice(0, 10), 0); const d0 = typeof calDay === "function" && /^calendar/.test(S.route || "") ? calDay() : T0; evs = typeof listCalEvents === "function" ? listCalEvents(GX.addDays(d0, -40), GX.addDays(d0, 70)) : []; } catch (e) { evs = []; }
    if (!evs.some(e => e.color)) return;
    els.forEach(el => {
      const lab = el.getAttribute("title") || el.getAttribute("aria-label") || "";
      const e = evs.find(x => x.color && lab.includes(x.title) && (!x.source || lab.includes(x.source)));
      if (e) { el.style.setProperty("--gx-ev", e.color); el.classList.add("gx-col"); el.dataset.gxCal = e.calKey || ""; }
    });
  });
  // Calendar view: one toggle chip per calendar (per device), like Mindwtr's calendar list.
  AFTER.push(meta => {
    if (!meta || meta.kind !== "calendar") return;
    const root = document.querySelector("#viewBody .tcal"); const bar = root && root.querySelector(".tc-bar"); if (!bar || root.querySelector(".gx-cals")) return;
    const cals = calendarsShown(); if (cals.length < 2) return;
    const hid = hidden();
    bar.insertAdjacentHTML("afterend", `<div class="gx-cals filters" role="group" aria-label="${esc(IT("calendars", "Calendars"))}">${cals.map(c => `<button type="button" class="chip btnchip gx-calchip ${hid[c.key] ? "" : "on"}" data-act="gx-cal-toggle" data-v="${esc(c.key)}" aria-pressed="${!hid[c.key]}" style="--gx-ev:${esc(c.color)}"><span class="dot" style="background:${esc(c.color)}"></span>${esc(c.name)}</button>`).join("")}</div>`);
  });
  function calendarsShown() {
    const cfg = feedCfg(); const out = [];
    let raw = []; try { const d = typeof today === "function" ? today() : "2026-01-01"; W.hiddenAreaCap++; const h = hidden(); setHidden({}); try { raw = typeof listCalEvents === "function" ? listCalEvents(GX.addDays(d, -45), GX.addDays(d, 120)) : []; } finally { setHidden(h); W.hiddenAreaCap--; } } catch (e) { raw = []; }
    for (const f of feedsList()) {
      const evs = raw.filter(e => feedIdOf(e) === f.id); const cats = GX.feeds.calendarsOf(evs);
      if (cats.length) cats.forEach(c => out.push({ key: `${f.id}::${c.name}`, name: c.name, color: GX.feeds.colorOf(cfg, f.id, { categories: [c.name], catColor: c.color }, true), feed: f.id }));
      else out.push({ key: f.id, name: f.name, color: GX.feeds.colorOf(cfg, f.id, evs[0] || {}, false), feed: f.id });
    }
    return out;
  }
  W.calendarsShown = calendarsShown;
  ACT["gx-cal-toggle"] = el => { const h = hidden(); if (h[el.dataset.v]) delete h[el.dataset.v]; else h[el.dataset.v] = true; setHidden(h); if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; scheduleRender(); };
  function feedsHTML() {
    const fl = feedsList(); if (!fl.length) return `<p class="muted gx-note">${esc(IT("feedsNone", "Subscribe to a calendar (iCal URL) or show Google Calendar first; then choose its colour, its categories and the areas it shows in here."))}</p>`;
    const cfg = feedCfg(); const cals = calendarsShown(); const hid = hidden();
    return `<p class="muted gx-note">${esc(IT("feedsSub", "Show in Areas: with an Area filter on, a calendar shows only in the areas you pick (none = all areas); hidden events still count as busy time. A feed whose events carry up to eight CATEGORIES is split into one calendar per category, each with its own colour and switch. Feed colours (COLOR, Apple calendar colour) are used unless you pick one."))}</p>` + fl.map(f => {
      const c = cfg[f.id] || {}; const mine = cals.filter(x => x.feed === f.id); const split = mine.some(x => x.key !== f.id);
      return `<div class="gx-feed" data-gx-feed="${esc(f.id)}"><div class="hstack"><b>${esc(f.name)}</b>${!split ? `<input type="color" class="gx-color" aria-label="${esc(IT("feedColor", "Colour of {name}", { name: f.name }))}" data-act-change="gx-feed-color" data-v="${esc(f.id)}" value="${esc(c.color || (mine[0] && mine[0].color) || "#3B7DD8")}">${c.color ? `<button type="button" class="btn sm" data-act="gx-feed-auto" data-v="${esc(f.id)}">${esc(IT("auto", "Auto"))}</button>` : ""}` : ""}</div>
        ${split ? `<div class="gx-cats">${mine.map(x => { const cat = x.key.split("::")[1]; return `<span class="gx-cat"><label class="switch"><input type="checkbox" data-act-change="gx-cat-show" data-v="${esc(x.key)}" ${hid[x.key] ? "" : "checked"}><span>${esc(cat)}</span></label><input type="color" class="gx-color" aria-label="${esc(IT("feedColor", "Colour of {name}", { name: cat }))}" data-act-change="gx-cat-color" data-v="${esc(x.key)}" value="${esc(x.color)}"></span>`; }).join("")}</div>` : ""}
        <div class="gx-areas" role="group" aria-label="${esc(IT("showInAreas", "Show in Areas"))}"><span class="lbl">${esc(IT("showInAreas", "Show in Areas"))}</span>${areas().length ? areas().map(a => `<label class="switch"><input type="checkbox" data-act-change="gx-feed-area" data-v="${esc(f.id)}" data-area="${esc(a.id)}" ${(c.areas || []).includes(a.id) ? "checked" : ""}><span>${esc(a.name)}</span></label>`).join("") : `<span class="muted">${esc(IT("noAreas", "No areas yet"))}</span>`}<span class="muted">${esc((c.areas || []).filter(x => areas().some(a => a.id === x)).length ? "" : IT("allAreas", "All areas"))}</span></div></div>`;
    }).join("");
  }
  ACT["gx-feed-color"] = el => { feedCfgW(el.dataset.v, { color: el.value }); scheduleRender(); };
  ACT["gx-feed-auto"] = el => { feedCfgW(el.dataset.v, { color: null }); refresh(); scheduleRender(); };
  ACT["gx-cat-color"] = el => { const [fid, cat] = el.dataset.v.split("::"); const cats = Object.assign({}, (feedCfg()[fid] || {}).cats || {}); cats[cat] = Object.assign({}, cats[cat] || {}, { color: el.value }); feedCfgW(fid, { cats }); scheduleRender(); };
  ACT["gx-cat-show"] = el => { const h = hidden(); if (el.checked) delete h[el.dataset.v]; else h[el.dataset.v] = true; setHidden(h); scheduleRender(); };
  ACT["gx-feed-area"] = el => { const c = feedCfg()[el.dataset.v] || {}; const set = new Set(c.areas || []); if (el.checked) set.add(el.dataset.area); else set.delete(el.dataset.area); feedCfgW(el.dataset.v, { areas: [...set] }); refresh(); scheduleRender(); };

  /* ---------------- Project ↔ calendar event link (Mindwtr 128) ---------------- */
  function upcomingEvents() {
    const d = typeof today === "function" ? today() : new Date().toISOString().slice(0, 10);
    let l = []; try { l = typeof listCalEvents === "function" ? listCalEvents(d, GX.addDays(d, 90)) : []; } catch (e) { l = []; }
    const nowS = typeof nowStr === "function" ? nowStr() : d;
    return l.filter(e => (e.end || e.start) >= nowS.slice(0, (e.end || e.start).length)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }
  const evIdentity = e => String(e.id || e.title).replace(/@\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "");
  /** Current details of a project's linked event: follows the event's identity (UID) when it moves; else last-known. */
  function linkedNow(p) {
    const L = p.calLink; if (!L) return null;
    const evs = upcomingEvents().filter(e => evIdentity(e) === L.uid && (e.source || "") === (L.source || ""));
    const cur = evs[0];
    return cur ? { live: true, title: cur.title, start: cur.start, end: cur.end, source: cur.source || L.source } : { live: false, title: L.title, start: L.start, end: L.end, source: L.source };
  }
  W.linkedNow = linkedNow;
  const fmtEvWhen = e => (String(e.start).length > 10 ? `${typeof fmtDate === "function" ? fmtDate(e.start.slice(0, 10)) : e.start.slice(0, 10)} ${typeof fmtTime === "function" ? fmtTime(e.start.slice(11, 16)) : e.start.slice(11, 16)}` : (typeof fmtDate === "function" ? fmtDate(e.start) : e.start));
  AFTER.push(meta => {
    if (!meta || meta.kind !== "project" || !/^project-/.test(S.route || "")) return;
    const p = S.projects[String(S.route).slice(8)]; const body = document.getElementById("viewBody"); if (!p || !body || body.querySelector(".gx-plink")) return;
    const cur = linkedNow(p);
    const html = cur
      ? `<div class="gx-plink card" role="note">${ic("cal")}<span><span class="lbl">${esc(IT("nextCommit", "Next scheduled commitment"))}</span> <b>${esc(cur.title)}</b> · ${esc(fmtEvWhen(cur))}${cur.source ? ` <span class="muted">(${esc(cur.source)})</span>` : ""}${cur.live ? "" : ` <span class="chip warnchip">${esc(IT("lastKnown", "Last known details"))}</span>`}</span><span style="flex:1"></span><button type="button" class="btn sm" data-act="gx-plink-pick">${esc(IT("replace", "Replace"))}</button><button type="button" class="btn sm" data-act="gx-plink-clear">${esc(IT("unlink", "Unlink"))}</button></div>`
      : `<div class="gx-plink gx-plink-empty"><button type="button" class="btn sm" data-act="gx-plink-pick">${ic("cal")}${esc(IT("linkEvent", "Link calendar event"))}</button></div>`;
    body.insertAdjacentHTML("afterbegin", html);
  });
  ACT["gx-plink-pick"] = () => {
    const p = S.projects[String(S.route).slice(8)]; if (!p) return;
    const evs = upcomingEvents(); W.pickEvents = evs;
    openModal(`<div class="modal gx-pick"><h2>${esc(IT("linkEvent", "Link calendar event"))}</h2><p class="sub">${esc(IT("linkSub", "Pick an event in the next 90 days as this project's next scheduled commitment. Nothing is created: the calendar keeps the event."))}</p>
      <div class="stack gx-pick-list">${evs.length ? evs.slice(0, 80).map((e, i) => `<button type="button" class="btn gx-pick-ev" data-act="gx-plink-set" data-v="${i}"><span class="mono">${esc(fmtEvWhen(e))}</span> ${esc(e.title)}${e.source ? ` <span class="muted">(${esc(e.source)})</span>` : ""}</button>`).join("") : `<p class="muted">${esc(IT("noEvents", "No upcoming events. Subscribe to a calendar in Settings → Calendar first."))}</p>`}</div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div></div>`);
  };
  ACT["gx-plink-set"] = el => {
    const p = S.projects[String(S.route).slice(8)]; const e = (W.pickEvents || [])[+el.dataset.v]; if (!p || !e) return;
    p.calLink = { uid: evIdentity(e), title: e.title, start: e.start, end: e.end || null, source: e.source || "", linkedAt: Date.now() }; saveProject(p); closeModal();
    toast(IT("linked", "Linked “{title}” to the project.", { title: String(e.title).slice(0, 40) }));
  };
  ACT["gx-plink-clear"] = () => { const p = S.projects[String(S.route).slice(8)]; if (!p) return; delete p.calLink; saveProject(p); scheduleRender(); };

  /* ---------------- Event → task copies the calendar's name (Mindwtr 198) ---------------- */
  if (typeof window.eventToTask === "function") {
    const oE = window.eventToTask;
    const wrapped = function (e) {
      const t = oE.apply(this, arguments);
      const cal = e && (e.calName || e.source);
      if (t && cal && S.tasks[t.id] && !String(S.tasks[t.id].notes || "").includes(cal)) updateTask(t.id, { notes: [IT("fromCal", "Calendar: {name}", { name: cal }), S.tasks[t.id].notes || ""].filter(Boolean).join("\n\n") });
      return t;
    };
    window.eventToTask = wrapped;
    const oAct = ACT["ev-task"];
    if (oAct) ACT["ev-task"] = (el, e, c) => {
      const before = new Set(Object.keys(S.tasks)); oAct(el, e, c);
      const ev = (typeof MG !== "undefined" && MG.evs) ? MG.evs[+el.dataset.v] : null;
      const evs = ev ? [ev] : []; try { if (!ev && typeof calDay === "function" && typeof listCalEvents === "function") evs.push(...calEventsOn(calDay(), listCalEvents(calDay(), calDay()))); } catch (x) {}
      const id = Object.keys(S.tasks).find(k => !before.has(k)); const t = id && S.tasks[id];
      const src = evs.find(x => x && t && String(x.title || "").slice(0, 300) === t.title);
      const cal = src && (src.calName || src.source);
      if (t && cal && !String(t.notes || "").includes(cal)) { updateTask(t.id, { notes: [IT("fromCal", "Calendar: {name}", { name: cal }), t.notes || ""].filter(Boolean).join("\n\n"), location: t.location || src.location || "" }); if (S.openId === t.id && typeof renderDrawer === "function") renderDrawer(); }
    };
  }

  /* ---------------- Auto-sync on the claude.ai page (Mindwtr 228): on open, heartbeat, retry backoff ---------------- */
  const autoCfg = () => META().get("gxAutoSync", {}) || {};
  function autoHTML() {
    const a = autoCfg();
    return `${sw("gx-auto-open", a.onOpen !== false, IT("autoOpen", "Sync when this page opens"), IT("autoOpenSub", "With automatic sync on (above) and after one sync on this device, Trellis also syncs as soon as the page opens, every 15 minutes while it is open, and retries failed syncs after 1, 2, 4, 8 and then every 10 minutes."))}
      ${a.failures ? `<p class="muted gx-note">${esc(IT("autoRetry", "Last automatic sync failed {count} time(s); next try {when}.", { count: a.failures, when: when(a.nextAt) }))}</p>` : ""}`;
  }
  ACT["gx-auto-open"] = el => META().patch("gxAutoSync", { onOpen: !!el.checked });
  async function autoRun(reason) {
    const sc = META().get("sync", {}) || {};
    if (apps() || !sc.auto || !sc.provider || typeof pxRunSync !== "function" || typeof PX === "undefined" || PX.syncBusy) return false;
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) return false;
    PX.syncConsent = true; // the viewer opted in to automatic sync and has synced on this device before
    W.autoRuns.push({ reason, at: Date.now() });
    const before = (META().get("sync", {}) || {}).lastSyncAt || 0;
    await pxRunSync(false);
    const after = META().get("sync", {}) || {};
    const ok = (after.lastSyncAt || 0) > before && !(after.lastError && after.lastError.at >= (after.lastSyncAt || 0));
    const a = autoCfg();
    if (ok) META().set("gxAutoSync", Object.assign(a, { failures: 0, nextAt: null }));
    else { const n = (a.failures || 0) + 1; META().set("gxAutoSync", Object.assign(a, { failures: n, nextAt: Date.now() + GX.backoffMs(n) })); }
    return ok;
  }
  W.autoRun = autoRun;
  function autoTick() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || !sc.auto || !sc.provider || !S.ready || document.hidden) return;
    if (a.failures && a.nextAt && Date.now() >= a.nextAt) { autoRun("retry"); return; }
    if (!a.failures && sc.lastSyncAt && Date.now() - sc.lastSyncAt >= 15 * 60000 && (typeof PX === "undefined" || PX.syncConsent)) autoRun("heartbeat");
  }
  setInterval(autoTick, 30000);
  function autoOnOpen() {
    const sc = META().get("sync", {}) || {}; const a = autoCfg();
    if (apps() || a.onOpen === false || !sc.auto || !sc.provider || !sc.lastSyncAt) return;
    autoRun("open");
  }
  W.autoOnOpen = autoOnOpen;

  /* ---------------- Settings sections ---------------- */
  SETTINGS_SECTIONS.push(
    { id: "gx-cal", title: () => IT("calTitle", "Two-way calendar sync"), html: calHTML },
    { id: "gx-feeds", title: () => IT("feedsTitle", "External calendars: areas, categories and colours"), html: feedsHTML },
    { id: "gx-sources", title: () => IT("srcTitle", "Issues and Microsoft 365 tasks"), html: sourcesHTML },
    { id: "gx-auto", title: () => IT("autoTitle", "Automatic sync on this page"), html: autoHTML },
  );

  addStyle(`
.gx-note{margin:0;font-size:12px}
.gx-projs,.gx-areas,.gx-cats{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center}
.gx-projs .lbl,.gx-areas .lbl{width:100%}
.gx-src,.gx-feed{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.gx-feed{flex-direction:column;align-items:stretch}
.gx-cat{display:inline-flex;gap:6px;align-items:center}
.gx-color{width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface)}
.gx-acct{border:1px dashed var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.gx-plink{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;padding:8px 12px;font-size:13px}
.gx-plink-empty{padding:0}
.gx-pick-list{max-height:60vh;overflow:auto}
.gx-pick-ev{justify-content:flex-start;text-align:left;white-space:normal}
.gx-cals{margin:6px 0}
.gx-calchip:not(.on){opacity:.55;text-decoration:line-through}
.gx-col{border-left:3px solid var(--gx-ev)!important}
.gc-block.gx-col{background:color-mix(in srgb,var(--gx-ev) 18%,var(--surface))!important}
`);

  /* boot */
  setTimeout(() => {
    finishSignIn();
    const go = () => { if (S.ready) autoOnOpen(); else setTimeout(go, 300); };
    setTimeout(go, W.bootDelayMs || 1200);
  }, 0);
})();
