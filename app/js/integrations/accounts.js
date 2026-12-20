/* Microsoft and Dropbox accounts and sync providers (SourcesUI: test hook; prefix gx). Loads at start-up (index.html). ACT: gx-signin,
 * gx-signout. Tests: test/integrations-extra.smoke.js, test/wave9-data.smoke.js. */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = LXP("gx.");
  /** @type {any} open namespace: other code adds members (window.SourcesUI is any in app/types/globals.d.ts) */ const W = window.SourcesUI = { msg: {}, busy: {}, calRuns: 0, last: {}, hiddenAreaCap: 0, autoRuns: [], fetch: null };
  /** Device meta (TrellisStorage.meta, else localStorage under "gx-meta-"): account tokens stay on this device. */
  const META = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => { try { const v = SafeJSON.or(localStorage.getItem("gx-meta-" + k), null); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("gx-meta-" + k, JSON.stringify(v)); } catch (e) {} }, patch(k, v) { this.set(k, Object.assign({}, this.get(k, {}), v)); } });
  const apps = () => !!window.TRELLIS_PLATFORM;
  /* Plain web page / self-hosted web app (not the claude.ai artifact, whose CSP blocks other hosts): Dropbox and Microsoft
     Graph answer browser CORS requests, so Dropbox / OneDrive sync, Graph task sources and Outlook calendar run directly here. */
  const webDirect = () => !apps() && !(window.claude && window.claude.use) && typeof fetch === "function";
  const direct = () => apps() || webDirect();
  W.direct = direct;
  const net = () => W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
  const refresh = refreshSettingsPage; // js/core/core.js
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); scheduleRender(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} gx-msg" role="status" data-gx-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const when = ms => ms ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : IT("never", "never");
  /** A switch row (checkbox with label, optional sub-line and extra attributes) bound to ACT act. */
  const sw = (act, on, label, sub, extra = "") => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""} ${extra}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  const liveProjects = () => Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived").sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const areas = () => visibleAreas().filter(a => a && !a.deleted && !a.deletedAt);
  /** The viewer's MCP client (js/sync/sync-settings.js syncGetMcp, else claude.ai's), or null. */
  const getMcp = () => (typeof syncGetMcp === "function" ? syncGetMcp() : (window.claude && window.claude.use ? Promise.resolve(window.claude.use("mcp")).catch(() => null) : Promise.resolve(null)));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "gx-cal": "calendar", "gx-feeds": "calendar", "gx-ms": "integrations", "gx-sources": "integrations", "gx-gtasks": "integrations", "gx-auto": "sync" });
  /** A readable message for an account or provider error of service (needs a sync server, sign-in expired, refused …). */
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
  /** Token endpoint of account k: the sync server's /v1/oauth/<provider>/token when the account says so (it adds the client secret). */
  async function tokenVia(k, provider) {
    if (!acct(k).viaServer) return {};
    const s = window.W6D && W6D.syncServer ? await W6D.syncServer().catch(() => null) : null;
    if (!s) throw { code: "needs_server" };
    return { tokenUrl: s.base + "/v1/oauth/" + provider + "/token", headers: { Authorization: "Bearer " + s.token } };
  }
  const authFor = (k, provider) => Sources.makeAuth(acct(k), { fetch: net(), provider, via: () => tokenVia(k, provider), onUpdate: c => setAcct(k, Object.assign(acct(k), c)) });
  const redirectUri = () => location.origin + location.pathname;
  /** Sign in to account k with provider (OAuth with PKCE in a redirect, or through the sync server); the tokens stay in
   *  device meta. scope: the scopes to ask for (default: the provider's; Google keeps those granted before). */
  async function signIn(k, provider, scope) {
    const a = acct(k);
    if (!a.clientId) { say(k, IT("needClientId", "Enter the app's client ID (app key) first."), "err"); return; }
    try {
      const p = await Sources.pkcePair();
      META().set("gxPkce", { k, provider, verifier: p.verifier, state: p.state, clientId: a.clientId, tenant: a.tenant || "", redirectUri: redirectUri() });
      const url = Sources.authUrl(provider, { clientId: a.clientId, redirectUri: redirectUri(), challenge: p.challenge, state: p.state, tenant: a.tenant, endpoint: a.authUrl, scope });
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
      const tok = await Sources.exchangeCode(net(), pend.provider, Object.assign({ clientId: pend.clientId, code, verifier: pend.verifier, redirectUri: pend.redirectUri, tenant: pend.tenant, tokenUrl: acct(pend.k).tokenUrl }, await tokenVia(pend.k, pend.provider)));
      setAcct(pend.k, Object.assign(acct(pend.k), tok));
      toast(IT("signedIn", "Signed in."));
      if (pend.provider === "dropbox") LinkTitles.dbxFirstRun();
    } catch (e) { toast(errText(e, ({ dropbox: "Dropbox", google: "Google" })[pend.provider] || "Microsoft")); }
    refresh();
  }
  W.finishSignIn = finishSignIn;
  W.dbxDeps = () => ({ fetch: net(), auth: authFor("gxDropbox", "dropbox"), acct: acct("gxDropbox") });
  /** The Settings rows of one account: client ID, sign in / out and its state. */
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
  ACT["gx-signout"] = (el) => { const k = el.dataset.v, a = acct(k); setAcct(k, { clientId: a.clientId, tenant: a.tenant }); refresh(); if (k === "gxDropbox" && (a.accessToken || a.refreshToken)) LinkTitles.call("dbxRevoke", a, net()).catch(() => {}); }; // Dropbox: revoke too (js/sync/dropbox-files.js)

  /* ---------------- Dropbox / OneDrive sync providers (SP-D04) ---------------- */
  if (typeof registerSyncProvider === "function" && typeof TrellisSync !== "undefined") {
    registerSyncProvider({
      id: "dropbox", get label() { return direct() ? "Dropbox" : "Dropbox (apps only)"; }, kind: "files", appsOnly: true, available: () => direct(),
      settingsHTML: () => accountHTML("gxDropbox", "dropbox", "Dropbox") + LinkTitles.dbxHTML(), // attachments, Test connection, first run: js/sync/dropbox-files.js
      sync: (local, ctx) => LinkTitles.dbxSync(local, ctx),
    });
    registerSyncProvider({
      id: "onedrive", get label() { return direct() ? "OneDrive" : "OneDrive (apps only)"; }, kind: "files", appsOnly: true, available: () => direct(),
      settingsHTML: () => accountHTML("gxMs", "microsoft", "Microsoft") + `<p class="muted gx-note">${esc(IT("odNote", "Trellis keeps one file per device in OneDrive → Apps → (your app) → Trellis Sync."))}</p>`,
      sync: (local, ctx) => TrellisSync.runFileSync({ transport: Sources.OneDriveTransport(Object.assign({ fetch: net(), auth: authFor("gxMs", "microsoft") }, acct("gxMs").graphBase ? { base: acct("gxMs").graphBase } : {})), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
    });
  }
  W._h = { IT, accountHTML, acct, setAcct, apps, authFor, direct, errText, getMcp, liveProjects, msgHTML, net, refresh, say, sw, when, META, areas, finishSignIn, signIn };

  addStyle(`
.gx-note{margin:0;font-size:12px}
.gx-projs,.gx-areas,.gx-cats{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center}
.gx-projs .lbl,.gx-areas .lbl{width:100%}
.gx-src,.gx-feed{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.gx-feed{flex-direction:column;align-items:stretch}
.gx-cat{display:inline-flex;gap:6px;align-items:center}
.gx-color{width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface)}
.gx-acct{border:1px dashed var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
`);
})();
