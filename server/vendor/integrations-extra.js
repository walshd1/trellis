/* Vendored from the Trellis app (js/integrations/sources.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* HTTP, OAuth, file transports, task sources, calendar sync (GX: pure; Node, server vendor). Loads at start-up (index.html).
 * Tests: test/integrations-extra.smoke.js, test/integrations-extra.test.js, test/wave9-data.smoke.js. */
"use strict";
const GX = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || (() => { try { return require("../../lib/sync-merge.js"); } catch (e) { return require("./sync-merge.js"); } })()).safeJSON; // safe JSON (lib/sync-merge.js; required in Node; ./ in the server's vendor/)
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const localIso = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const toDate = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), s.length > 10 ? +s.slice(11, 13) : 0, s.length > 10 ? +s.slice(14, 16) : 0);
  const addDays = (s, n) => { const d = toDate(s.slice(0, 10)); d.setDate(d.getDate() + n); return ymd(d); };
  const addMin = (s, n) => localIso(new Date(toDate(s).getTime() + n * 60000));
  // dup-ok: server-vendored (integrations-extra.js) without lib/sync-merge.js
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
  // the inbound boundary (lib/inbound.js) for every integration answer read through http(): JSON-like values only, depth /
  // node / size capped, no prototype keys and no NUL anywhere (rejected whole: json is then null). The server's vendored
  // copy (vendor/integrations-extra.js) has no lib/inbound.js and keeps the safe JSON parser alone.
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || (() => { try { return require("../../lib/inbound.js"); } catch (e) { return null; } })();
  /** An integration answer's JSON through the inbound boundary (or SafeJSON's limits in the server copy), else null. */
  const answerJSON = text => (IN ? (IN.json("int.http", text, { type: "any" }, { maxBytes: 16777216, maxDepth: 64, maxNodes: 4e6, maxChars: 16777216 }) ?? null) : SJ.or(text, null, { maxBytes: 16777216, maxDepth: 64 }));
  /** fetch wrapper → {status, ok, json, text}. Network failures and HTTP errors become {code, status, message}. */
  async function http(f, url, o = {}) {
    if (typeof f !== "function") throw { code: "no_network", message: "Network requests aren't available here." };
    let r;
    try { r = await f(url, { method: o.method || "GET", headers: o.headers || {}, body: o.body }); }
    catch (e) { throw { code: "no_network", message: String((e && e.message) || e || "network error") }; }
    const text = r.status === 204 ? "" : await r.text();
    const json = text ? answerJSON(text) : null;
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
    google: { auth: () => "https://accounts.google.com/o/oauth2/v2/auth", token: () => "https://oauth2.googleapis.com/token", scope: "https://www.googleapis.com/auth/calendar.events", extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" } }, // two-way calendar sync and Google Tasks sync outside claude.ai (js/calendar/google-calendar.js, js/integrations/google-tasks.js): a sign-in keeps the scopes granted before
  };
  /** Base64url (no padding) of bytes: PKCE challenges and state values. */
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
  /** The OAuth authorize URL of a provider (google, microsoft, …) with PKCE challenge, state, scope and tenant (endpoint: another authorize URL, such as a local fake). */
  function authUrl(provider, { clientId, redirectUri, challenge, state, scope, tenant, endpoint }) {
    const P = OAUTH[provider]; if (!P) throw new Error("unknown provider " + provider);
    const q = Object.assign({ client_id: clientId, response_type: "code", redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state }, P.extra, (scope || P.scope) ? { scope: scope || P.scope } : {});
    return (endpoint || P.auth(tenant)) + "?" + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  }
  const form = o => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  /** A token response as the stored account fields {accessToken, refreshToken (kept from prev when absent), expiresAt,
   *  tokenType, scope (the granted scopes, when the provider says)}. */
  const tokenOut = (j, now, prev) => Object.assign({ accessToken: j.access_token, refreshToken: j.refresh_token || (prev && prev.refreshToken) || null, expiresAt: j.expires_in ? now + j.expires_in * 1000 : null, tokenType: j.token_type || "bearer" }, typeof j.scope === "string" && j.scope ? { scope: j.scope.slice(0, 2000) } : {});
  /** Trade an OAuth authorization code (with the PKCE verifier) for tokens at the provider's token URL. → account fields */
  async function exchangeCode(f, provider, { clientId, code, verifier, redirectUri, tenant, tokenUrl, headers, now = Date.now() }) {
    const r = await http(f, tokenUrl || OAUTH[provider].token(tenant), { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, headers), body: form({ grant_type: "authorization_code", code, client_id: clientId, code_verifier: verifier, redirect_uri: redirectUri }) });
    if (!r.json || !r.json.access_token) throw { code: "tool_error", message: "The sign-in didn't return an access token." };
    return tokenOut(r.json, now);
  }
  /** Get a fresh access token with the refresh token (a new refresh token replaces the old one when sent). → account fields */
  async function refreshToken(f, provider, { clientId, refreshToken: rt, tenant, tokenUrl, headers, scope, now = Date.now() }) {
    let r; try { r = await http(f, tokenUrl || OAUTH[provider].token(tenant), { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, headers), body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: clientId, scope: provider === "microsoft" ? (scope || OAUTH.microsoft.scope) : null }) }); } catch (e) { throw e && e.json && e.json.error === "invalid_grant" ? { code: "needs_reauth", message: "Sign in again." } : e; } // revoked or expired refresh token
    if (!r.json || !r.json.access_token) throw { code: "needs_reauth", message: "Sign in again." };
    return tokenOut(r.json, now, { refreshToken: rt });
  }
  /** Token holder: cred {accessToken, refreshToken, expiresAt, clientId, tenant}; refreshes before expiry and once on 401.
   *  via: optional async () → {tokenUrl, headers} (refresh through the sync server, which adds the client secret). */
  function makeAuth(cred, { fetch: f, provider, onUpdate, via, clock = () => Date.now() } = {}) {
    const c = Object.assign({}, cred || {});
    const canRefresh = () => !!(c.refreshToken && c.clientId);
    async function refresh() { const t = await refreshToken(f, provider, Object.assign({ clientId: c.clientId, refreshToken: c.refreshToken, tenant: c.tenant, tokenUrl: c.tokenUrl, now: clock() }, via ? await via() : {})); Object.assign(c, t); if (onUpdate) onUpdate(Object.assign({}, c)); return c.accessToken; }
    return {
      cred: c,
      async token() { if (!c.accessToken && !canRefresh()) throw { code: "needs_reauth", message: "Sign in first." }; if ((!c.accessToken || (c.expiresAt && c.expiresAt - clock() < 60000)) && canRefresh()) await refresh(); return c.accessToken; },
      /** Run fn(token); on needs_reauth refresh once and retry. */
      async with(fn) { try { return await fn(await this.token()); } catch (e) { if (e && e.code === "needs_reauth" && canRefresh()) return fn(await refresh()); throw e; } },
    };
  }
  const bearer = tok => ({ Authorization: "Bearer " + tok });
  const jh = tok => Object.assign({ "Content-Type": "application/json" }, bearer(tok)); // JSON body + bearer

  /* ---------------- Dropbox (API v2) file transport ---------------- */
  /** Dropbox-API-Arg must be ASCII: escape everything outside 0x20–0x7e as \uXXXX. */
  const dbxArg = o => JSON.stringify(o).replace(/[\u007f-￿]/g, ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  /** The Dropbox sync transport: list, read and write trellis-sync-*.json files in the app folder (default "Trellis Sync") over the Dropbox API, with opts.auth tokens and opts.fetch. */
  function DropboxTransport(opts = {}) {
    const f = opts.fetch, auth = opts.auth; const folder = "/" + String(opts.folder || "Trellis Sync").replace(/^\/+|\/+$/g, "");
    const api = (opts.apiBase || "https://api.dropboxapi.com").replace(/\/+$/, ""), content = (opts.contentBase || "https://content.dropboxapi.com").replace(/\/+$/, "");
    const isSync = n => /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
    return {
      kind: "dropbox",
      async list() {
        return auth.with(async tok => {
          const out = []; let r;
          try { r = await http(f, `${api}/2/files/list_folder`, { method: "POST", headers: jh(tok), body: JSON.stringify({ path: folder, limit: 2000 }) }); }
          catch (e) { if (e && e.status === 409 && /not_found/.test(JSON.stringify(e.json || e.message))) return []; throw e; }
          for (let page = 0; page < 20; page++) {
            for (const x of (r.json && r.json.entries) || []) if (x[".tag"] === "file" && isSync(x.name)) out.push({ id: x.id || x.path_lower, name: x.name, modifiedTime: x.server_modified || "" });
            if (!(r.json && r.json.has_more)) break;
            r = await http(f, `${api}/2/files/list_folder/continue`, { method: "POST", headers: jh(tok), body: JSON.stringify({ cursor: r.json.cursor }) });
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
      async remove(id) { return auth.with(async tok => { await http(f, `${api}/2/files/delete_v2`, { method: "POST", headers: jh(tok), body: JSON.stringify({ path: id }), okStatus: [409] }); }); },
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
          const r = await http(f, `${base}/me/drive/special/approot:/${encPath(folder + "/" + name)}:/content`, { method: "PUT", headers: jh(tok), body: text });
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
  /** Fetch a paged list (next link or Link header) and collect pick(json) from each page, at most max pages. */
  async function pages(f, url, headers, pick, max = 10) {
    const out = [];
    for (let i = 0; url && i < max; i++) {
      const r = await http(f, url, { headers });
      const list = pick(r.json); out.push(...list);
      const link = r.headers && typeof r.headers.get === "function" ? r.headers.get("link") : null;
      const next = (r.json && r.json["@odata.nextLink"]) || (link && (/<([^>]+)>;\s*rel="next"/.exec(link) || [])[1]) || null;
      // a next link is followed only on the same origin: the token goes with it (a hostile or compromised self-hosted server
      // could otherwise send it to any host it names)
      const sameOrigin = u => { try { return new URL(u, url).origin === new URL(url).origin; } catch (e) { return false; } };
      url = (next && sameOrigin(next) ? new URL(next, url).href : null) || (!next && list.length >= 100 && /[?&]page=\d+/.test(url) ? url.replace(/([?&]page=)(\d+)/, (m, a, n) => a + (+n + 1)) : null);
    }
    return out;
  }
  const GH = p => (p.baseUrl || "https://api.github.com").replace(/\/+$/, "");
  const GL = p => (p.baseUrl || "https://gitlab.com").replace(/\/+$/, "").replace(/\/api\/v4$/, "");
  const GRAPH = p => (p.graphBase || p.baseUrl || "https://graph.microsoft.com/v1.0").replace(/\/+$/, "");
  const VAL = j => (j && j.value) || []; // a Graph list's items
  const TT = (p, item) => `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(item.ref.listId)}/tasks/${encodeURIComponent(item.ref.id)}`; // a To Do task
  const ghHeaders = tok => ({ Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + tok });
  const glHeaders = tok => ({ "PRIVATE-TOKEN": tok });
  /** GitHub issues (pull requests left out) as source items {key, title, notes, url, state, updatedAt, due, labels, list, ref}. */
  function normalizeGithub(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && !i.pull_request && i.number != null).map(i => {
      const repo = (i.repository && i.repository.full_name) || String(i.repository_url || "").split("/repos/")[1] || "";
      return { key: `${repo}#${i.number}`, title: `${i.title || "Issue"} (${repo}#${i.number})`, notes: trimNotes(i.body), url: i.html_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.milestone && i.milestone.due_on ? wall(i.milestone.due_on).slice(0, 10) : null, labels: (i.labels || []).map(l => (typeof l === "string" ? l : l && l.name) || "").filter(Boolean), list: repo, ref: { repo, number: i.number } };
    });
  }
  /** GitLab issues as source items (same shape as normalizeGithub). */
  function normalizeGitlab(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.iid != null).map(i => {
      const ref = (i.references && i.references.full) || `${i.project_id}#${i.iid}`;
      return { key: ref, title: `${i.title || "Issue"} (${ref})`, notes: trimNotes(i.description), url: i.web_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.due_date || null, labels: (i.labels || []).map(String), list: ref.split("#")[0], ref: { projectId: i.project_id, iid: i.iid } };
    });
  }
  const IMPORTANCE = { high: 3, normal: 0, low: 1 };
  /** Microsoft To Do tasks of one list as source items: importance as priority, body text as notes, due date, completion. */
  function normalizeTodo(list, listName, listId, isDefault) {
    return (Array.isArray(list) ? list : []).filter(t => t && t.id).map(t => ({ defaultList: !!isDefault,
      key: t.id, title: t.title || "Task", notes: t.body && t.body.content && t.body.contentType !== "html" ? trimNotes(t.body.content) : t.body && t.body.content ? trimNotes(String(t.body.content).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")) : "",
      url: "", state: t.status === "completed" ? "closed" : "open", updatedAt: msOf(t.lastModifiedDateTime), due: t.dueDateTime ? wall(t.dueDateTime.dateTime, true) : null,
      labels: (t.categories || []).map(String), priority: IMPORTANCE[t.importance] || 0, list: listName || "", ref: { listId, id: t.id },
      steps: (t.checklistItems || []).map(c => ({ text: c.displayName || "", done: !!c.isChecked })),
    }));
  }
  /** Flagged Outlook messages as source items (subject, preview, link, flag due date; a completed flag closes it). */
  function normalizeMail(list) {
    return (Array.isArray(list) ? list : []).filter(m => m && m.id && m.flag && m.flag.flagStatus && m.flag.flagStatus !== "notFlagged").map(m => ({
      key: m.id, title: m.subject || "(no subject)", notes: trimNotes(m.bodyPreview), url: m.webLink || "", state: m.flag.flagStatus === "complete" ? "closed" : "open",
      updatedAt: msOf(m.lastModifiedDateTime), due: m.flag.dueDateTime ? wall(m.flag.dueDateTime.dateTime, true) : null, labels: [], list: "Outlook", ref: { id: m.id },
    }));
  }
  /** The signed-in user's id for Planner assignments: GET /me, else the one assignee shared by every task in
   *  /me/planner/tasks (all of them are assigned to the user). Cached per Graph base + token. */
  const plannerMeCache = {};
  /** This account's Microsoft Graph user id (Planner "assigned to me"), cached per Graph base and token. */
  async function plannerMe(p, tok, o) {
    const k = GRAPH(p) + "|" + String(tok).slice(-24);
    if (plannerMeCache[k]) return plannerMeCache[k];
    let id = "";
    try { const r = await http(o.fetch, `${GRAPH(p)}/me?$select=id`, { headers: bearer(tok) }); id = (r.json && r.json.id) || ""; } catch (e) { id = ""; }
    if (!id) {
      try {
        const list = await pages(o.fetch, `${GRAPH(p)}/me/planner/tasks`, bearer(tok), VAL, 2);
        let common = null;
        for (const t of list) { const ks = Object.keys((t && t.assignments) || {}); if (!ks.length) continue; common = common ? common.filter(x => ks.includes(x)) : ks; }
        if (common && common.length === 1) id = common[0];
      } catch (e) { id = ""; }
    }
    if (id) plannerMeCache[k] = id;
    return id;
  }
  /** names: {plans: {id: title}, buckets: {id: name}}; me: the signed-in user's id (ref.mine: assigned to me). The plan and
   *  bucket ids and names ride on ref, so imported tasks can show them (js/integrations/microsoft-planner.js, MS To Do 48).
   *  nt: {id: notes}; dt: {id: the details' ETag} (ref.detailsEtag: a notes write needs no read first, plannerNote). */
  function normalizePlanner(list, names = {}, me = "", nt = {}, dt = {}) {
    const pl = names.plans || {}, bk = names.buckets || {};
    return (Array.isArray(list) ? list : []).filter(t => t && t.id).map(t => {
      const who = Object.keys(t.assignments || {});
      const ref = { id: t.id, etag: t["@odata.etag"] || "" };
      if (dt[t.id]) ref.detailsEtag = dt[t.id];
      if (t.planId) { ref.planId = t.planId; if (pl[t.planId]) ref.plan = String(pl[t.planId]).slice(0, 120); }
      if (t.bucketId) { ref.bucketId = t.bucketId; if (bk[t.bucketId]) ref.bucket = String(bk[t.bucketId]).slice(0, 120); }
      ref.mine = me ? who.includes(me) : who.length > 0 ? true : false;
      if (!who.length) ref.unassigned = true;
      return {
        key: t.id, title: t.title || "Planner task", notes: trimNotes(nt[t.id]), url: "", state: t.percentComplete === 100 ? "closed" : "open", updatedAt: msOf(t.completedDateTime || t.createdDateTime),
        due: t.dueDateTime ? wall(t.dueDateTime).slice(0, 10) : null, labels: [], priority: t.priority != null && t.priority <= 1 ? 4 : t.priority <= 4 ? 3 : 0, list: ref.plan || "Planner", ref,
      };
    });
  }
  /* Planner notes are a task's details' description (GET / PATCH /planner/tasks/{id}/details; a PATCH needs the details'
     own ETag). PT: a task's URL (sub "/details"); pW: JSON write headers with If-Match. */
  const PT = (p, id, sub = "") => `${GRAPH(p)}/planner/tasks/${encodeURIComponent(id)}${sub}`;
  const pW = (tok, etag) => Object.assign({ "If-Match": etag || "*" }, jh(tok));
  /** Run fn over items with at most n in flight (a rolling pool: the next starts as soon as one ends); the first failure
   *  stops new starts and rejects once the ones in flight have ended. */
  async function pool(items, n, fn) {
    let next = 0, failed = null;
    const worker = async () => { while (!failed && next < items.length) { const x = items[next++]; try { await fn(x); } catch (e) { failed = failed || { e }; } } };
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
    if (failed) throw failed.e;
  }
  /** Promise.allSettled, then the first rejection (so a retry never overlaps a request still in flight). */
  async function settle(ps) { const r = await Promise.allSettled(ps); const bad = r.find(x => x.status === "rejected"); if (bad) throw bad.reason; return r.map(x => x.value); }
  /** The notes of Planner tasks: each one's details description where Planner says it has one, 8 reads in flight →
   *  {notes: {id: text}, etags: {id: the details' ETag}}. Every listed task's details are read on every sync: a details
   *  edit leaves the task's own ETag as it was, so nothing cheaper shows that a note changed. */
  async function plannerNotes(p, o, tok, list) {
    const notes = {}, etags = {};
    await pool(list.filter(t => t.hasDescription !== false), 8, async t => {
      const r = await http(o.fetch, PT(p, t.id, "/details"), { headers: bearer(tok), okStatus: [404] });
      notes[t.id] = (r.ok && r.json && r.json.description) || "";
      if (r.ok && r.json && r.json["@odata.etag"]) etags[t.id] = r.json["@odata.etag"];
    });
    return { notes, etags };
  }
  /** Write a Planner task's notes: PATCH the details' description with their ETag (etag: the one read with the notes, else
   *  read first). A 412 (changed since) reads the ETag and tries once more: two attempts in all. */
  async function plannerNote(p, o, tok, id, text, etag) {
    const attempt = async e => {
      if (!e) { const d = await http(o.fetch, PT(p, id, "/details"), { headers: bearer(tok) }); e = d.json && d.json["@odata.etag"]; }
      return http(o.fetch, PT(p, id, "/details"), { method: "PATCH", headers: pW(tok, e), body: JSON.stringify({ description: String(text || "") }) });
    };
    try { return await attempt(etag); } catch (e) { if (e.status !== 412) throw e; }
    return attempt(null);
  }
  /** Plan titles and bucket names for the plans in `list` (GET /me/planner/plans, /planner/plans/{id}/buckets), cached
   *  for 10 minutes per Graph base + token; failures just leave the names out. */
  const plannerNameCache = {};
  /** Plan and bucket names for Planner tasks (at most 20 plans, cached for 10 minutes per account), so items show where they live. */
  async function plannerNames(p, tok, o, list) {
    const k = GRAPH(p) + "|" + String(tok).slice(-24); const now = Date.now();
    let c = plannerNameCache[k]; if (!c || now - c.at > 600000) c = plannerNameCache[k] = { at: now, plans: {}, buckets: {}, loaded: {}, listed: false };
    const ids = [...new Set((list || []).map(t => t && t.planId).filter(Boolean))].slice(0, 20);
    if (!ids.length) return c;
    if (!c.listed) { c.listed = true; try { (await pages(o.fetch, `${GRAPH(p)}/me/planner/plans`, bearer(tok), VAL, 2)).forEach(x => { if (x && x.id) c.plans[x.id] = x.title || ""; }); } catch (e) { /* names are optional */ } }
    for (const id of ids) {
      if (c.loaded[id]) continue; c.loaded[id] = true;
      if (!c.plans[id]) { try { const r = await http(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(id)}?$select=id,title`, { headers: bearer(tok) }); if (r.json && r.json.title) c.plans[id] = r.json.title; } catch (e) { /* */ } }
      try { (await pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(id)}/buckets`, bearer(tok), VAL, 2)).forEach(b => { if (b && b.id) c.buckets[b.id] = b.name || ""; }); } catch (e) { /* */ }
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
  /** A Microsoft Graph token helper for an account (makeAuth: refreshes and reports new tokens). */
  const graphAuth = (p, o) => o.auth || makeAuth({ accessToken: p.token, refreshToken: p.refreshToken, clientId: p.clientId, tenant: p.tenant, expiresAt: p.expiresAt }, { fetch: o.fetch, provider: "microsoft", onUpdate: o.onTokens });
  const gw = (p, o, fn) => graphAuth(p, o).with(fn); // a Graph call with the account's token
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
        return gw(p, o, async tok => {
          const lists = await pages(o.fetch, `${GRAPH(p)}/me/todo/lists`, bearer(tok), VAL);
          const out = [];
          for (const l of lists) out.push(...normalizeTodo(await pages(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(l.id)}/tasks?$top=100&$expand=checklistItems`, bearer(tok), VAL), l.displayName, l.id, l.wellknownListName === "defaultList" || /^tasks$/i.test(l.displayName || "")));
          return out;
        });
      },
      async close(p, item, o) { await gw(p, o, tok => http(o.fetch, TT(p, item), { method: "PATCH", headers: jh(tok), body: JSON.stringify({ status: "completed" }) })); },
      async reopen(p, item, o) { await gw(p, o, tok => http(o.fetch, TT(p, item), { method: "PATCH", headers: jh(tok), body: JSON.stringify({ status: "notStarted" }) })); },
      // Two-way (MS To Do 47): Trellis edits, new tasks in the source's project and deletions are written to To Do.
      push: true,
      async update(p, item, fields, o) {
        const r = await gw(p, o, tok => http(o.fetch, TT(p, item), { method: "PATCH", headers: jh(tok), body: JSON.stringify(todoBody(fields)) }));
        return { updatedAt: msOf(r.json && r.json.lastModifiedDateTime) || 0 };
      },
      async create(p, fields, o, hint = {}) {
        return gw(p, o, async tok => {
          let listId = hint.listId || null, listName = hint.list || "";
          if (!listId) {
            const lists = await pages(o.fetch, `${GRAPH(p)}/me/todo/lists`, bearer(tok), VAL);
            const l = lists.find(x => x.wellknownListName === "defaultList") || lists[0];
            if (!l) throw { code: "not_found", message: "Microsoft To Do has no task list." };
            listId = l.id; listName = l.displayName || "";
          }
          const r = await http(o.fetch, `${GRAPH(p)}/me/todo/lists/${encodeURIComponent(listId)}/tasks`, { method: "POST", headers: jh(tok), body: JSON.stringify(todoBody(fields, true)) });
          if (!r.json || !r.json.id) throw { code: "tool_error", message: "To Do didn't return the new task." };
          return normalizeTodo([r.json], listName, listId, !hint.listId)[0];
        });
      },
      async remove(p, item, o) { await gw(p, o, tok => http(o.fetch, TT(p, item), { method: "DELETE", headers: bearer(tok), okStatus: [404] })); },
    },
    outlookMail: {
      label: "Flagged email (Outlook)", system: "outlook-mail", graph: true,
      async fetch(p, o) {
        return gw(p, o, async tok => normalizeMail(await pages(o.fetch, `${GRAPH(p)}/me/messages?$filter=${encodeURIComponent("flag/flagStatus ne 'notFlagged'")}&$select=id,subject,bodyPreview,webLink,flag,lastModifiedDateTime&$top=50`, bearer(tok), VAL, 4)));
      },
      async close(p, item, o) { await gw(p, o, tok => http(o.fetch, `${GRAPH(p)}/me/messages/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: jh(tok), body: JSON.stringify({ flag: { flagStatus: "complete" } }) })); },
      async reopen(p, item, o) { await gw(p, o, tok => http(o.fetch, `${GRAPH(p)}/me/messages/${encodeURIComponent(item.ref.id)}`, { method: "PATCH", headers: jh(tok), body: JSON.stringify({ flag: { flagStatus: "flagged" } }) })); },
    },
    planner: {
      label: "Microsoft Planner", system: "planner", graph: true,
      // GET /me/planner/tasks lists only tasks assigned to the signed-in user (Graph docs), so with a default plan the
      // plan's own tasks (/planner/plans/{id}/tasks) are read too (w7d: MS To Do 48) and merged by id.
      // My tasks, the plan's tasks and my id are read together; then the plan / bucket names and every task's notes together.
      async fetch(p, o) {
        return gw(p, o, async tok => {
          const [mine, plan, me] = await Promise.all([
            pages(o.fetch, `${GRAPH(p)}/me/planner/tasks`, bearer(tok), VAL),
            p.planId ? pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(p.planId)}/tasks`, bearer(tok), VAL).catch(() => []) : [],
            plannerMe(p, tok, o).catch(() => ""),
          ]);
          // from the plan: tasks assigned to me, and unassigned tasks only when the source opts in (p.includeUnassigned,
          // Settings → Integrations → Microsoft Planner: new tasks); never other people's work (w9d: MS To Do 48 / 11)
          const seen = new Set(mine.map(t => t && t.id));
          const all = mine.concat(plan.filter(t => t && t.id && !seen.has(t.id) && (() => { const ks = Object.keys(t.assignments || {}); return ks.length ? !!(me && ks.includes(me)) : !!p.includeUnassigned; })()));
          const [names, details] = await Promise.all([plannerNames(p, tok, o, all).catch(() => ({})), plannerNotes(p, o, tok, all)]);
          return normalizePlanner(all, names, me, details.notes, details.etags);
        });
      },
      async close(p, item, o) { await gw(p, o, tok => http(o.fetch, PT(p, item.ref.id), { method: "PATCH", headers: pW(tok, item.ref.etag), body: JSON.stringify({ percentComplete: 100 }) })); },
      async reopen(p, item, o) { await gw(p, o, tok => http(o.fetch, PT(p, item.ref.id), { method: "PATCH", headers: pW(tok, item.ref.etag), body: JSON.stringify({ percentComplete: 0 }) })); },
      // Planner (MS To Do 48): title, due-date and priority edits are written back (If-Match ETag). With a default plan
      // (and bucket) picked for the source (src.planId / src.bucketId, Settings → Integrations, js/integrations/planner-plan-bucket.js) the sync
      // is fully two-way: tasks created in the source's project are created in Planner, deleted ones are deleted there.
      push: "edit",
      pushFor: p => (p && p.planId ? true : "edit"),
      // Planner tasks carry no change time, so the notes are part of the item's signature (itemSig, planSource).
      sigNotes: true,
      // The task (If-Match its ETag) and its details (If-Match the details' ETag read with the notes) are written together;
      // a step that went through is not sent again when the account's token is refreshed and the call retried.
      async update(p, item, fields, o) {
        const body = {}, done = {};
        if ("title" in fields) body.title = fields.title;
        if ("due" in fields) body.dueDateTime = fields.due ? String(fields.due).slice(0, 10) + "T00:00:00Z" : null;
        if ("priority" in fields) body.priority = fields.priority >= 4 ? 1 : fields.priority === 3 ? 3 : fields.priority === 1 ? 9 : 5;
        await gw(p, o, tok => settle([
          Object.keys(body).length && !done.task ? http(o.fetch, PT(p, item.ref.id), { method: "PATCH", headers: pW(tok, item.ref.etag), body: JSON.stringify(body) }).then(() => { done.task = true; }) : null,
          "notes" in fields && !done.notes ? plannerNote(p, o, tok, item.ref.id, fields.notes, item.ref.detailsEtag).then(() => { done.notes = true; }) : null, // the task's details
        ]));
        return { updatedAt: 0 };
      },
      async create(p, fields, o) {
        if (!p.planId) throw { code: "selection_required", message: "Pick a Planner plan for new tasks first (Settings → Integrations)." };
        const body = { planId: p.planId, title: String(fields.title || "Untitled").slice(0, 255) };
        if (p.bucketId) body.bucketId = p.bucketId;
        if (fields.due) body.dueDateTime = String(fields.due).slice(0, 10) + "T00:00:00Z";
        if (fields.priority) body.priority = fields.priority >= 4 ? 1 : fields.priority === 3 ? 3 : fields.priority === 1 ? 9 : 5;
        let made = null; // the new task, once POSTed: a retry after a token refresh never creates it twice
        return gw(p, o, async tok => {
          if (!made) {
            // Assign the new task to the signed-in user (as Planner does for "Assigned to me" tasks), so it stays in
            // /me/planner/tasks and later completions/deletions reach Planner (w7d: MS To Do 48).
            const me = await plannerMe(p, tok, o).catch(() => "");
            if (me) body.assignments = { [me]: { "@odata.type": "#microsoft.graph.plannerAssignment", orderHint: " !" } };
            const r = await http(o.fetch, `${GRAPH(p)}/planner/tasks`, { method: "POST", headers: jh(tok), body: JSON.stringify(body) });
            if (!r.json || !r.json.id) throw { code: "tool_error", message: "Planner didn't return the new task." };
            made = r.json;
          }
          if (fields.notes) await plannerNote(p, o, tok, made.id, fields.notes);
          return normalizePlanner([made], {}, "", { [made.id]: fields.notes })[0];
        });
      },
      async remove(p, item, o) { await gw(p, o, tok => http(o.fetch, PT(p, item.ref.id), { method: "DELETE", headers: pW(tok, item.ref.etag), okStatus: [404] })); },
      /** Plans the user can see (GET /me/planner/plans) and a plan's buckets, for the default plan/bucket setting. */
      async plans(p, o) { return gw(p, o, async tok => (await pages(o.fetch, `${GRAPH(p)}/me/planner/plans`, bearer(tok), VAL)).map(x => ({ id: x.id, title: x.title || "Plan" }))); },
      async buckets(p, planId, o) { return gw(p, o, async tok => (await pages(o.fetch, `${GRAPH(p)}/planner/plans/${encodeURIComponent(planId)}/buckets`, bearer(tok), VAL)).map(x => ({ id: x.id, name: x.name || "Bucket" }))); },
    },
  };
  const NOTES_SIG = "n:";
  /** An item's content signature: title, due date and state; with sigNotes (a source that declares it, such as Planner, whose
   *  tasks carry no change time) the notes too, marked NOTES_SIG so a signature from before a source signed its notes shows. */
  const itemSig = (it, sigNotes) => (sigNotes ? NOTES_SIG + fnv(JSON.stringify([it.title, it.due || null, it.state, it.notes || ""])) : fnv(JSON.stringify([it.title, it.due || null, it.state])));
  /** Whether a source of this system signs its notes (SOURCES[…].sigNotes). */
  const sigNotesOf = system => Object.keys(SOURCES).some(k => SOURCES[k].system === system && SOURCES[k].sigNotes);
  /** Migration for a source that started signing its notes: a link stored before then (its signature has no notes) meets the
   *  remote notes for the first time, so a task's own notes stay rather than being replaced by them. */
  const firstNotesRead = (sigNotes, prev) => !!sigNotes && !String((prev && prev.sig) || "").startsWith(NOTES_SIG);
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
  /** The fields of a Trellis task that differ from its source item (title, notes, due, done), as the patch to write back.
   *  Notes compare with the item's notes as given (the sync server passes them inert, the remote's own text as it.raw); a
   *  changed note goes back through
   *  R(raw remote text, edited text) when given, which puts the remote's own image markup back where it was not edited (an
   *  item without raw text passes undefined, and R then returns the edit as it is). */
  function pushDiff(t, it, kind, R) {
    const a = pushFields(t), out = {};
    if (a.title !== String(it.title || "")) out.title = a.title;
    if ((a.due || null) !== (it.due ? String(it.due).slice(0, 10) : null)) out.due = a.due;
    if (kind && a.notes !== String(it.notes || "")) out.notes = R ? R(it.raw, a.notes) : a.notes;
    if (kind === true ? IMP_OUT(a.priority) !== IMP_OUT(it.priority || 0) : (a.priority >= 3) !== ((it.priority || 0) >= 3)) out.priority = a.priority;
    return out;
  }
  /** The project name for a source item of its own remote list (Microsoft To Do: each list but the default "Tasks" list,
   *  when the source names no project of its own); null = the source's project. */
  const listProjectName = (src, item) => (src && src.type === "mstodo" && !src.projectName && item && item.list && !item.defaultList ? String(item.list) : null);
  /** The sync plan between a source's items and the tasks linked to it (t.ext): create, update, close, reopen or push back, with conflicts counted; opts {system, now, writeBack, push, sigNotes (default: the source's own SOURCES[…].sigNotes)}. → {ops, unchanged, conflicts}
   *  Items may carry notes made inert by the caller and the remote's own text as raw, with opts.restore(raw, edited) (the
   *  sync server, src/integrations.js and src/email-in.js): notes are compared and written back as such (pushDiff), so an
   *  unchanged note is never written and an edited one keeps the remote's own image markup. */
  function planSource(items, tasks, opts = {}) {
    const system = opts.system; const now = opts.now || Date.now(); const ops = []; let unchanged = 0, conflicts = 0;
    // opts.push: the source writes Trellis changes back (true = edits, new tasks and deletions; "edit" = edits only); needs writeBack.
    const push = opts.writeBack ? opts.push || false : false;
    const sigNotes = opts.sigNotes != null ? !!opts.sigNotes : sigNotesOf(system); // notes in the signature (itemSig)
    const byKey = new Map(); (tasks || []).forEach(t => { if (t && t.ext && t.ext.system === system && t.ext.id != null && (!t.deletedAt || !byKey.has(String(t.ext.id)))) byKey.set(String(t.ext.id), t); });
    const seen = new Set();
    for (const it of items || []) {
      const t = byKey.get(String(it.key)); seen.add(String(it.key));
      const ext = { system, id: it.key, url: it.url || "", updatedAt: it.updatedAt || 0, sig: itemSig(it, sigNotes), state: it.state, syncedAt: now, ref: it.ref || null, source: opts.sourceId || null };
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
        if (it.notes && nf.notes !== t.notes && !localChanged && !(firstNotesRead(sigNotes, prev) && t.notes)) patch.notes = nf.notes;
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
      const pushed = push && localChanged && !remoteWins ? pushDiff(t, it, push, opts.restore) : {};
      if (Object.keys(pushed).length) ops.push({ type: "update-remote", id: t.id, item: it, fields: pushed, ext });
      if (stateOp === "complete" || stateOp === "reopen") ops.push({ type: stateOp, id: t.id, ext });
      if (stateOp === "close-remote" || stateOp === "reopen-remote") ops.push({ type: stateOp, id: t.id, item: it, ext: Object.assign({}, ext, { state: stateOp === "close-remote" ? "closed" : "open" }) });
      if (!Object.keys(patch).length && !stateOp && !Object.keys(pushed).length) { unchanged++; if (remoteChanged) ops.push({ type: "update", id: t.id, patch: {}, ext }); }
    }
    // New open tasks in the source's project (opts.projectId) that aren't linked yet → create them there. opts.listProjects
    // {projectId: {listId, list}}: a project made for one remote list (Microsoft To Do) creates its new tasks in that list.
    const lp = push === true && opts.listProjects ? opts.listProjects : {};
    if (push === true && (opts.projectId || Object.keys(lp).length)) {
      const hint = (items || []).find(it => it.ref && it.ref.listId && it.defaultList) || (items || []).find(it => it.ref && it.ref.listId) || null;
      for (const t of tasks || []) if (t && !t.deletedAt && !t.ext && (t.projectId === opts.projectId || lp[t.projectId]) && !isDone(t) && !t.cancelled && String(t.title || "").trim())
        ops.push({ type: "create-remote", id: t.id, fields: pushFields(t), hint: lp[t.projectId] || (hint ? { listId: hint.ref.listId, list: hint.list || "" } : {}) });
    }
    return { ops, unchanged, conflicts };
  }

  /* ---------------- Two-way calendar sync ----------------
     Settings {provider, calendarId, inbox, importNew, importProjectId}; a project opts in with project.gxCalSync.
     Task ↔ event mapping lives on the task (synced): t.gxCal = {id, field, sig, esig, upd, at, start}. */
  const MARKER = /trellis:task\/([A-Za-z0-9_-]+)/;
  const markerLine = id => `Trellis task: trellis:task/${id}`;
  /** Whether a task goes to the calendar: open, not reference, dated (start, due or planned), and in a project that opted in (gxCalSync), or without a project when cfg.inbox. */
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
  /** A calendar event as new task fields: all-day → due, else start and an estimate from its length; into cfg.importProjectId. */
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
  /** The event list of a connector response (an array, or events / items / value inside it, or JSON text). */
  function arrOf(p) {
    if (Array.isArray(p)) return p; if (!p || typeof p !== "object") { if (typeof p === "string") { const r = SJ.parse(p, { maxBytes: 1048576, maxDepth: 32 }); return r.ok ? arrOf(r.value) : []; } return []; }
    return p.events || p.items || p.value || (p.data && (p.data.events || p.data.items)) || (p.result && (p.result.events || p.result.items)) || [];
  }
  /** The event id in a connector's create response (eventId or id, also inside JSON text), or null. */
  function eventIdOf(r) {
    const p = unwrap(r); if (!p) return null;
    if (typeof p === "string") { const r = SJ.parse(p, { maxBytes: 1048576, maxDepth: 32 }); if (r.ok) return eventIdOf(r.value); { const m = /"?(?:eventId|id)"?\s*[:=]\s*"?([A-Za-z0-9_]{5,})/.exec(p); return m ? m[1] : null; } }
    return p.eventId || p.id || (p.event && (p.event.id || p.event.eventId)) || null;
  }
  /** A Google Calendar event (or a connector's copy of one) as {id, title, start, end, allDay, description, updated} in wall-clock time; null for cancelled or undated ones. */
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
      async list(lo, hi) { return auth.with(async tok => (await pages(f, `${root}/calendarView?startDateTime=${lo}T00:00:00&endDateTime=${hi}T23:59:59&$top=200&$select=id,subject,body,start,end,isAllDay,lastModifiedDateTime,isCancelled,webLink`, H(tok), VAL, 20)).map(norm).filter(Boolean)); },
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
    SOURCES, normalizeGithub, normalizeGitlab, normalizeTodo, normalizeMail, normalizePlanner, planSource, listProjectName, sourceFields, itemSig, pushFields, todoBody,
    cal: { MARKER, markerLine, eligible, taskToEvent, eventToPatch, evSig, taskSig, plan: planCal, run: runCal, importFields, gcalAdapter, graphAdapter, normGoogle, eventIdOf },
    feeds: { calendarsOf, keyOf, colorOf, autoColor, inAreas, PALETTE },
    backoffMs, wall, fnv, addDays, addMin, bearer, isDone,
  };
})();
if (typeof module !== "undefined") module.exports = GX;
