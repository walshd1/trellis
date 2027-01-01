"use strict";
/**
 * Organisation-grade Microsoft 365 and Google Workspace connections held by the sync server (wave Q, builder qb;
 * docs/integrations/microsoft-365.md and docs/integrations/google-workspace.md). Off unless the operator configures an OAuth
 * client (TRELLIS_SYNC_MS_CLIENT_ID + _SECRET, TRELLIS_SYNC_GOOGLE_CLIENT_ID + _SECRET) and the account owner connects.
 * The individual-level pieces stay where they are (task sources in src/integrations.js, the app's Google Calendar / Tasks
 * sync, src/oauth-google.js); this module adds what an organisation needs on top:
 *
 *   - Delegated OAuth held here: authorization code + PKCE (S256) + a one-use 256-bit state bound to the browser by a
 *     SameSite=Lax cookie set on this server's own /oauth/ws/begin page; the code exchange with the client secret; access
 *     and refresh tokens stored in DATA_DIR/<ns>/workspace.json, refreshed before they expire, never returned by the API.
 *     Microsoft: the ID token's tid must be on TRELLIS_SYNC_MS_TENANTS when that is set (the token comes straight from the
 *     token endpoint over TLS, OIDC Core 3.1.3.7). Google: TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN must equal userinfo's hd.
 *     Only the features whose scopes were granted are switched on (Google lets people untick scopes).
 *   - Microsoft (src/int-m365.js): Outlook calendar two-way for tasks with due dates (delta queries), OneDrive / SharePoint
 *     file links, Graph change notifications for Microsoft To Do (validation handshake, clientState, renewal).
 *   - Google (src/int-gws.js): Drive file links (drive.file), starred / labelled Gmail to Inbox tasks, Calendar and Drive
 *     push channels (token check, message numbers, renewal).
 *   - Notifications: the daily digest and reminders posted to a Microsoft Teams incoming webhook / Workflows URL or a Google
 *     Chat incoming webhook (host checked against the services' own domains, then the SSRF-safe fetcher).
 *
 * Every request leaves through src/safe-fetch.js: provider requests only to the configured endpoints (their hosts are the
 * only ones allowed, and every URL a provider hands back, such as a Graph nextLink, must keep that origin); chat webhooks only
 * to Teams / Chat hosts (or TRELLIS_SYNC_HOOK_ALLOW_HOSTS). Connect and disconnect are written to the audit log.
 *
 * Routes, full sync tokens only (API tokens and members are refused by the caller):
 *   GET    /v1/workspace                                  status (no tokens, no webhook addresses)
 *   PATCH  /v1/workspace                                  {microsoft: {calendar: {on, tz}}, google: {gmail: {on, label},
 *                                                         calendarWatch: {on, calendarId}}, notify: {teams|gchat: {url,
 *                                                         digest, reminders, time}}}
 *   POST   /v1/workspace/<microsoft|google>/connect       {features: [...]} → {url, code} (open the url in a browser; its
 *                                                         page asks for the six-digit code, which only the caller has:
 *                                                         a link sent to another person connects nothing. QBW-12)
 *   DELETE /v1/workspace/<microsoft|google>               disconnect (subscriptions / channels stopped, Google token revoked)
 *   POST   /v1/workspace/<microsoft|google>/link          {url | fileId | driveId+itemId, taskId?} → {file, task?}
 *   POST   /v1/workspace/microsoft/calendar/sync          run the Outlook calendar sync now
 *   POST   /v1/workspace/microsoft/subscriptions          create / renew the To Do change subscriptions now
 *   GET    /v1/workspace/google/gmail/labels              the account's labels (to choose one)
 *   POST   /v1/workspace/google/gmail/import              import starred / labelled mail now
 *   POST   /v1/workspace/google/watch                     create / renew the push channels now
 *   POST   /v1/workspace/notify/test                      {channel: "teams" | "gchat"} post the digest now
 * Public: GET /oauth/ws/begin?s=…, GET /oauth/ws/callback, POST /hooks/ws/graph/<secret>, POST /hooks/ws/google/<secret>.
 * Tests: test/workspace-connections.test.js (fakes in test/fakes/qb-*.js), test/admin-oidc-providers.test.js (sign-in).
 */
const crypto = require("node:crypto");
const { sha256 } = require("./store");
const { readBody, send, HttpError, cookieValue, htmlEsc } = require("./http-util");
const { isBlocked } = require("./safe-fetch");
const { workspaceChatFetch, workspaceProviderFetch } = require("./fetch-profiles");
const { createNsJob } = require("./ns-jobs");
const { safeJsonParse, safeEqual, secureRequest, hostCookie, setCookie } = require("./security");
const { digestOf, reminderTimes, openTask } = require("./integrations");
const { createM365 } = require("./int-m365");
const { createGws } = require("./int-gws");
const { sealerFor, SEALED_FILES } = require("./sealed-secrets");
const { createNsState } = require("./ns-state"); // the library's state file (src/ns-state.js; EXT-04)

const STATE_TTL_MS = 10 * 60 * 1000, MAX_PENDING = 500;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PROVIDERS = ["microsoft", "google"];
const MS_FEATURES = { calendar: ["Calendars.ReadWrite"], files: ["Files.Read.All"], todo: ["Tasks.ReadWrite"] };
const MS_BASE = ["openid", "profile", "offline_access", "User.Read"];
const G = s => "https://www.googleapis.com/auth/" + s;
const G_BASE = ["openid", "email", "profile"];
// Teams: incoming webhooks (*.webhook.office.com, being retired by Microsoft) and Workflows (Power Automate) URLs
const TEAMS_SUFFIXES = [".webhook.office.com", ".logic.azure.com", ".api.powerplatform.com"];
const MS_SOURCE_TYPES = ["mstodo", "outlookMail", "planner"];
const { pad, ymd: localDay, stamp: localIso } = require("../vendor/engine.js"); // local "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM", as the app writes them
const b64u = b => Buffer.from(b).toString("base64url");
const rand = (n = 32) => b64u(crypto.randomBytes(n));
const DEFAULT = () => ({ microsoft: null, google: null, notify: { teams: chatDefault(), gchat: chatDefault() }, hookSecret: "" });
const chatDefault = () => ({ url: "", digest: false, reminders: false, time: "08:00", lastDigest: null, sent: {}, lastError: null });

/** The Teams / Google Chat webhook address a person pasted → its URL string, or HttpError(400). */
function checkChatUrl(kind, raw, allowHosts = []) {
  let u; try { u = new URL(String(raw || "").trim()); } catch { throw new HttpError(400, "paste the whole webhook address (https://…)"); }
  if (u.username || u.password) throw new HttpError(400, "the webhook address must not contain a user name or password");
  const host = u.hostname.toLowerCase();
  const allowed = allowHosts.map(h => String(h).trim().toLowerCase()).includes(host);
  if (!allowed) {
    if (u.protocol !== "https:" || (u.port && u.port !== "443")) throw new HttpError(400, "the webhook address must start with https://");
    const ok = kind === "teams" ? TEAMS_SUFFIXES.some(s => host.endsWith(s)) : host === "chat.googleapis.com" && u.pathname.startsWith("/v1/spaces/");
    if (!ok) throw new HttpError(400, kind === "teams" ? "that is not a Microsoft Teams incoming webhook or Workflows address" : "that is not a Google Chat incoming webhook address (https://chat.googleapis.com/v1/spaces/…)");
  } else if (u.protocol !== "https:" && u.protocol !== "http:") throw new HttpError(400, "the webhook address must be http(s)");
  const s = u.toString();
  if (s.length > 2048) throw new HttpError(400, "the webhook address is too long");
  return s;
}
/** Unverified claims of a JWT that came straight from the token endpoint over TLS (used only for tid / hd). */
function jwtClaims(t) {
  const p = String(t || "").split(".");
  if (p.length < 2) return {};
  try { const c = safeJsonParse(Buffer.from(p[1], "base64url").toString("utf8"), { maxDepth: 4 }); return c && typeof c === "object" ? c : {}; } catch { return {}; }
}

function createWorkspace({ store, service, config, clock = () => new Date(), logger = null, audit = () => {}, integrations = null, notify = null }) {
  const msOn = () => !!(config.msClientId && config.msClientSecret);
  const gOn = () => !!(config.googleClientId && config.googleClientSecret);
  const tenantSeg = encodeURIComponent(config.msTenant || "organizations");
  const EP = {
    microsoft: { auth: `${config.msAuthority}/${tenantSeg}/oauth2/v2.0/authorize`, token: `${config.msAuthority}/${tenantSeg}/oauth2/v2.0/token`, api: config.msGraphUrl, id: () => config.msClientId, secret: () => config.msClientSecret },
    google: { auth: config.googleAuthUrl, token: config.googleTokenUrl, api: config.googleApiUrl, id: () => config.googleClientId, secret: () => config.googleClientSecret },
  };
  const originOf = u => { try { return new URL(u).origin; } catch { return ""; } };
  const hostOf = u => { try { return new URL(u).hostname; } catch { return ""; } };
  // provider requests: only the configured endpoints' hosts are allowed through (they may be loopback fakes in tests)
  const provHosts = [...new Set([EP.microsoft.auth, EP.microsoft.token, EP.microsoft.api, EP.google.token, EP.google.api].map(hostOf).filter(Boolean))];
  const provFetch = workspaceProviderFetch(provHosts).fetch;
  const chatFetch = workspaceChatFetch(config).fetch;
  const scopesFor = (p, features) => p === "microsoft" ? MS_BASE.concat(...features.map(f => MS_FEATURES[f])) : G_BASE.concat(...features.map(f => gFeatures()[f]));
  const gFeatures = () => ({ drive: [G("drive.file")], gmail: [config.googleGmailScope], calendar: [G("calendar.events.readonly")] });
  const featureList = p => Object.keys(p === "microsoft" ? MS_FEATURES : gFeatures());

  /* ---------- per-account state ---------- */
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["workspace.json"]; // tokens sealed at rest (src/sealed-secrets.js)
  const shape = c => { c.notify = { teams: Object.assign(chatDefault(), c.notify && c.notify.teams), gchat: Object.assign(chatDefault(), c.notify && c.notify.gchat) }; return c; };
  const { load, update } = createNsState({ store, name: "workspace.json", lock: SEALED.lock, defaults: DEFAULT, shape, sealed: SEALED.paths, sealer });

  /** The public view: who is connected, which features, sync state; never a token, a secret or a webhook address. */
  function view(c) {
    const conn = (p, x) => x ? { connected: true, account: x.account || null, features: x.features || [], needsReauth: !!x.needsReauth, connectedAt: x.connectedAt || null, lastError: x.lastError || null } : { connected: false };
    const ms = c.microsoft, g = c.google;
    const chat = n => ({ configured: !!n.url, host: n.url ? hostOf(n.url) : null, digest: !!n.digest, reminders: !!n.reminders, time: n.time, lastDigest: n.lastDigest || null, lastError: n.lastError || null });
    return {
      available: { microsoft: msOn(), google: gOn(), push: !!config.publicUrl },
      microsoft: Object.assign(conn("microsoft", ms), ms ? { calendar: { on: !!ms.calendar.on, tz: ms.calendar.tz || null, linked: Object.keys(ms.calendar.map || {}).length, lastSync: ms.calendar.lastSync || null, lastError: ms.calendar.lastError || null }, subscriptions: (ms.subs || []).map(s => ({ resource: s.resource, expiresAt: s.expiresAt })), lastPush: ms.lastPush || null } : {}),
      google: Object.assign(conn("google", g), g ? { gmail: { on: !!g.gmail.on, label: g.gmail.label, imported: (g.gmail.seen || []).length, lastPoll: g.gmail.lastPoll || null, lastError: g.gmail.lastError || null }, calendarWatch: { on: !!g.calendarWatch.on, calendarId: g.calendarWatch.calendarId }, channels: (g.channels || []).map(x => ({ kind: x.kind, expiresAt: x.expiresAt })), driveLinks: (g.driveLinks || []).length, lastPush: g.lastPush || null } : {}),
      notify: { teams: chat(c.notify.teams), gchat: chat(c.notify.gchat) },
    };
  }

  /* ---------- OAuth: connect, callback, tokens ---------- */
  const pending = new Map(); // state → {ns, provider, features, verifier, redirectUri, at, begun, bindHash, code, tries}
  const CODE_TRIES = 5;
  function sweep() {
    const t = clock().getTime();
    for (const [k, v] of pending) if (t - v.at > STATE_TTL_MS) pending.delete(k);
    while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
  }
  function connectStart(ns, provider, body, base) {
    if (provider === "microsoft" ? !msOn() : !gOn()) throw new HttpError(501, provider === "microsoft" ? "Microsoft 365 isn't set up on this server (TRELLIS_SYNC_MS_CLIENT_ID and TRELLIS_SYNC_MS_CLIENT_SECRET)" : "Google Workspace isn't set up on this server (TRELLIS_SYNC_GOOGLE_CLIENT_ID and TRELLIS_SYNC_GOOGLE_CLIENT_SECRET)");
    const all = featureList(provider);
    const want = Array.isArray(body && body.features) ? body.features.filter(f => all.includes(f)) : all;
    if (!want.length) throw new HttpError(400, `features must list some of ${all.join(", ")}`);
    sweep();
    const state = rand(), verifier = rand();
    const redirectUri = `${base}/oauth/ws/callback`;
    // the code the app shows and the begin page asks for: the person in the browser must also be looking at the app that
    // asked, so a link passed to someone else does not connect their account to this library by a click alone
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
    pending.set(state, { ns, provider, features: [...new Set(want)], verifier, redirectUri, at: clock().getTime(), begun: false, bindHash: null, code, tries: 0 });
    return { url: `${base}/oauth/ws/begin?s=${state}`, code, expiresIn: STATE_TTL_MS / 1000 };
  }
  /** The provider's authorization URL for a pending connection. */
  function authUrl(p) {
    const u = new URL(EP[p.provider].auth);
    const q = { response_type: "code", client_id: EP[p.provider].id(), redirect_uri: p.redirectUri, scope: scopesFor(p.provider, p.features).join(" "), state: p.state, code_challenge: b64u(crypto.createHash("sha256").update(p.verifier).digest()), code_challenge_method: "S256" };
    if (p.provider === "microsoft") q.response_mode = "query";
    else { q.access_type = "offline"; q.prompt = "consent"; q.include_granted_scopes = "true"; if (config.googleHostedDomain) q.hd = config.googleHostedDomain; }
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return u.toString();
  }
  /** POST a form to a provider's token endpoint → its JSON (status kept). */
  async function tokenCall(provider, form) {
    const f = new URLSearchParams(Object.assign({ client_id: EP[provider].id(), client_secret: EP[provider].secret() }, form));
    let r, text;
    try { r = await provFetch(EP[provider].token, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: f.toString() }); text = await r.text(); }
    catch (e) { throw new HttpError(502, "the sign-in service couldn't be reached"); }
    let j = null; try { j = safeJsonParse(text || "{}", { maxDepth: 6 }); } catch { j = null; }
    return { status: r.status, json: j && typeof j === "object" ? j : {} };
  }
  const tokenFields = (j, now, prev) => ({ accessToken: String(j.access_token || ""), refreshToken: j.refresh_token ? String(j.refresh_token) : (prev && prev.refreshToken) || "", expiresAt: now + Math.max(60, Number(j.expires_in) || 3600) * 1000, scope: typeof j.scope === "string" ? j.scope.slice(0, 4000) : (prev && prev.scope) || "" });
  /** Which requested features the granted scope string covers. */
  function grantedFeatures(provider, features, scope) {
    if (!scope) return features;
    const have = new Set(scope.split(/\s+/).map(s => s.replace("https://graph.microsoft.com/", "").toLowerCase()));
    return features.filter(f => (provider === "microsoft" ? MS_FEATURES[f] : gFeatures()[f]).every(s => have.has(s.toLowerCase())));
  }
  async function finish(p, code) {
    const now = clock().getTime();
    const t = await tokenCall(p.provider, Object.assign({ grant_type: "authorization_code", code, code_verifier: p.verifier, redirect_uri: p.redirectUri }, p.provider === "microsoft" ? { scope: scopesFor(p.provider, p.features).join(" ") } : {}));
    if (t.status !== 200 || !t.json.access_token) throw new HttpError(400, "the sign-in service refused the code" + (t.json.error ? ` (${String(t.json.error).slice(0, 60)})` : ""));
    const tok = tokenFields(t.json, now, null);
    let account;
    if (p.provider === "microsoft") {
      const c = jwtClaims(t.json.id_token); const tid = typeof c.tid === "string" ? c.tid.toLowerCase() : "";
      if ((config.msTenants || []).length && !config.msTenants.includes(tid)) throw new HttpError(403, "this organisation's Microsoft 365 directory is not allowed on this server (TRELLIS_SYNC_MS_TENANTS)");
      const me = await rawGet(EP.microsoft.api + "/me?$select=id,displayName,mail,userPrincipalName", tok.accessToken);
      account = { id: String(me.id || "").slice(0, 100), name: String(me.displayName || "").slice(0, 100), email: String(me.mail || me.userPrincipalName || "").slice(0, 200), tenantId: tid || null };
    } else {
      const me = await rawGet(EP.google.api + "/oauth2/v3/userinfo", tok.accessToken);
      const hd = typeof me.hd === "string" ? me.hd.toLowerCase() : "";
      if (config.googleHostedDomain && hd !== config.googleHostedDomain) throw new HttpError(403, "this Google account is not in the Workspace domain this server allows (TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN)");
      account = { id: String(me.sub || "").slice(0, 100), name: String(me.name || "").slice(0, 100), email: String(me.email || "").slice(0, 200), domain: hd || null };
    }
    const features = grantedFeatures(p.provider, p.features, tok.scope);
    await update(p.ns, c => {
      const prev = c[p.provider];
      const base = p.provider === "microsoft" ? { calendar: { on: false, tz: "", deltaLink: "", map: {}, detached: {}, lastSync: null, lastError: null }, subs: [], lastPush: null } : { gmail: { on: false, label: "STARRED", seen: [], lastPoll: null, lastError: null }, calendarWatch: { on: false, calendarId: "primary" }, channels: [], driveLinks: [], lastPush: null };
      c[p.provider] = Object.assign(base, prev && prev.account && prev.account.id === account.id ? prev : {}, tok, { account, features, connectedAt: new Date(now).toISOString(), needsReauth: false, lastError: null });
    });
    audit("integration.connect", { ns: p.ns, target: "workspace:" + p.provider, provider: p.provider, features, result: "ok" });
    return { provider: p.provider, account, features };
  }
  /** GET with a given access token (during the callback, before anything is stored). */
  async function rawGet(url, token) {
    let r, text; try { r = await provFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }); text = await r.text(); } catch { throw new HttpError(502, "the account service couldn't be reached"); }
    let j = null; try { j = safeJsonParse(text || "{}"); } catch { j = null; }
    if (r.status !== 200 || !j || typeof j !== "object") throw new HttpError(502, `the account service answered ${r.status}`);
    return j;
  }
  const refreshing = new Map(); // ns|provider → promise
  /** A usable access token for ns's provider connection (refreshed when it expires within 2 minutes, or when force). */
  async function accessToken(ns, provider, force = false) {
    const c = await load(ns); const x = c[provider];
    if (!x) throw new HttpError(409, `${provider === "microsoft" ? "Microsoft 365" : "Google"} isn't connected`);
    if (x.needsReauth) throw new HttpError(409, "connect the account again: its sign-in has expired or was revoked");
    if (!force && x.accessToken && x.expiresAt - clock().getTime() > 120000) return x.accessToken;
    const key = ns + "|" + provider;
    if (!refreshing.has(key)) refreshing.set(key, (async () => {
      if (!x.refreshToken) { await update(ns, cc => { if (cc[provider]) cc[provider].needsReauth = true; }); throw new HttpError(409, "connect the account again: no refresh token was given"); }
      const t = await tokenCall(provider, Object.assign({ grant_type: "refresh_token", refresh_token: x.refreshToken }, provider === "microsoft" ? { scope: x.scope || scopesFor(provider, x.features || []).join(" ") } : {}));
      if (t.status !== 200 || !t.json.access_token) {
        const bad = t.json.error === "invalid_grant" || t.status === 400 || t.status === 401;
        await update(ns, cc => { if (cc[provider]) { cc[provider].needsReauth = bad || cc[provider].needsReauth; cc[provider].lastError = "token refresh failed" + (t.json.error ? ` (${String(t.json.error).slice(0, 60)})` : ""); } });
        throw new HttpError(bad ? 409 : 502, bad ? "connect the account again: its sign-in has expired or was revoked" : "the sign-in service didn't refresh the token");
      }
      const tok = tokenFields(t.json, clock().getTime(), x);
      await update(ns, cc => { if (cc[provider]) Object.assign(cc[provider], tok, { lastError: null }); });
      return tok.accessToken;
    })().finally(() => refreshing.delete(key)));
    return refreshing.get(key);
  }
  /**
   * A provider API call as ns: the URL must keep the configured API origin; one retry after a forced refresh on 401.
   * → {status, json, headers}
   */
  async function call(ns, provider, method, url, { body, headers = {} } = {}) {
    if (originOf(url) !== originOf(EP[provider].api)) throw new HttpError(502, "the provider pointed at another address");
    let tok = await accessToken(ns, provider);
    for (let i = 0; i < 2; i++) {
      let r, text;
      try {
        r = await provFetch(url, { method, headers: Object.assign({ Authorization: `Bearer ${tok}`, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}, headers), body: body !== undefined ? JSON.stringify(body) : undefined });
        text = await r.text();
      } catch (e) { if (logger && isBlocked(e)) logger.warn("workspace request refused", { reason: "private address" }); throw new HttpError(502, "the provider couldn't be reached"); }
      if (r.status === 401 && i === 0) { tok = await accessToken(ns, provider, true); continue; }
      let j = null; if (text) { try { j = safeJsonParse(text); } catch { j = null; } }
      return { status: r.status, json: j && typeof j === "object" ? j : {}, headers: r.headers };
    }
    throw new HttpError(502, "the provider refused the token");
  }

  /* ---------- the public hook address (one per account; secret kept here to build subscription URLs) ---------- */
  async function hookUrl(ns, kind) {
    if (!config.publicUrl) throw new HttpError(409, "push notifications need TRELLIS_SYNC_PUBLIC_URL (the server's public https address)");
    let { hookSecret } = await load(ns);
    if (!hookSecret) {
      const { secret } = await store.createSecret(ns, "wshook", { replace: true, prefix: "tws_" });
      hookSecret = secret; await update(ns, c => { c.hookSecret = secret; });
    }
    return `${config.publicUrl}/hooks/ws/${kind}/${hookSecret}`;
  }

  /** Something changed at the provider: open apps hear it on the events stream (src/event-stream.js notify). */
  function changed(ns, data) { try { if (notify) notify(ns, "integration", Object.assign({ at: clock().getTime() }, data)); } catch { /* best effort */ } }
  const ctx = { call, load, update, service, config, clock, logger, hookUrl, changed, api: p => EP[p].api };
  const m365 = createM365(ctx);
  ctx.attach = m365.attach; // file links on tasks, shared by both providers
  const gws = createGws(ctx);

  /** Task sources (src/integrations.js) that ask for the workspace connection get its Microsoft token. */
  async function tokenFor(ns, type) {
    if (!MS_SOURCE_TYPES.includes(type)) return null;
    return accessToken(ns, "microsoft");
  }
  /** Debounced pull of the account's Microsoft task sources after a change notification. */
  const pullTimers = new Map();
  function pullSoon(ns, what) {
    changed(ns, { provider: what });
    if (pullTimers.has(ns) || !integrations) return;
    pullTimers.set(ns, setTimeout(async () => {
      pullTimers.delete(ns);
      try { const c = await integrations.load(ns); const ids = c.sources.filter(s => s.type === "mstodo").map(s => s.id); if (ids.length) await integrations.syncSources(ns, { only: ids }); }
      catch (e) { if (logger) logger.warn("workspace push pull failed", { err: String(e && e.message || e).slice(0, 200) }); }
    }, 2000).unref());
  }

  /* ---------- Teams / Google Chat ---------- */
  const chatSafe = s => String(s == null ? "" : s).replace(/</g, "‹").replace(/>/g, "›").slice(0, 300);
  /** Post a title and lines to a channel → {ok, status, error}. */
  async function chatPost(kind, url, title, lines) {
    const base = config.publicUrl ? config.publicUrl + "/" : null;
    const body = kind === "teams"
      ? { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", contentUrl: null, content: { $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body: [{ type: "TextBlock", text: chatSafe(title), weight: "Bolder", size: "Medium", wrap: true }].concat(lines.map(l => ({ type: "TextBlock", text: chatSafe(l), wrap: true, spacing: "Small" }))), actions: base ? [{ type: "Action.OpenUrl", title: "Open Trellis", url: base }] : [] } }] }
      : { text: [`*${chatSafe(title)}*`].concat(lines.map(chatSafe), base ? [`<${base}|Open Trellis>`] : []).join("\n") };
    let r; try { r = await chatFetch(url, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(body) }); await r.text(); }
    catch (e) { if (logger && isBlocked(e)) logger.warn("chat webhook refused", { reason: "private address" }); return { ok: false, status: 0, error: "couldn't reach the webhook" }; } // a private address reads like a missing one
    const ok = r.status >= 200 && r.status < 300;
    return { ok, status: r.status, error: ok ? null : `HTTP ${r.status}` };
  }
  function digestLines(snapshot, now) {
    const d = digestOf(snapshot, now);
    const pn = t => (t.projectId && snapshot.projects && snapshot.projects[t.projectId] ? ` (${snapshot.projects[t.projectId].name})` : "");
    const line = t => `• ${t.title}${pn(t)}${t.due ? `, due ${String(t.due).replace("T", " ")}` : ""}`;
    const lines = [];
    if (d.overdue.length) lines.push(`Overdue (${d.overdue.length}):`, ...d.overdue.slice(0, 20).map(line));
    if (d.today.length) lines.push(`Due today (${d.today.length}):`, ...d.today.slice(0, 20).map(line));
    if (!lines.length) lines.push("Nothing is overdue or due today.");
    return { d, lines };
  }
  async function chatDigest(ns, kind, now = clock()) {
    const c = await load(ns); const n = c.notify[kind];
    if (!n.url) throw new HttpError(400, "save the webhook address first");
    const { snapshot } = await service.getPlain(ns);
    const { d, lines } = digestLines(snapshot, now);
    const r = await chatPost(kind, n.url, `Trellis: ${d.overdue.length} overdue, ${d.today.length} due today`, lines);
    await update(ns, cc => { cc.notify[kind].lastDigest = localDay(now); cc.notify[kind].lastError = r.error; });
    return Object.assign(r, { overdue: d.overdue.length, today: d.today.length });
  }
  async function chatReminders(ns, kind, now) {
    const c = await load(ns); const n = c.notify[kind];
    const { snapshot } = await service.getPlain(ns);
    const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000)); const due = [];
    for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of reminderTimes(t)) if (r.at <= nowS && r.at > floor && !n.sent[r.key]) due.push({ t, r });
    if (!due.length) return 0;
    const res = await chatPost(kind, n.url, due.length === 1 ? "Trellis reminder" : `Trellis: ${due.length} reminders`, due.slice(0, 20).map(({ t, r }) => `${r.label} ${r.at.replace("T", " ")}: ${t.title}`));
    await update(ns, cc => { const s = cc.notify[kind].sent; const cut = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(s)) if (v < cut) delete s[k]; if (res.ok) for (const { r } of due) s[r.key] = now.getTime(); cc.notify[kind].lastError = res.error; });
    return res.ok ? due.length : 0;
  }

  /* ---------- PATCH ---------- */
  const isRecord = x => !!x && typeof x === "object";
  /** Turning a feature on needs its permission, which was asked for when the account was connected. */
  function needFeature(account, feature, message) { if (!(account.features || []).includes(feature)) throw new HttpError(409, message); }
  function patchMicrosoft(cc, ms) {
    if (!ms || !isRecord(ms.calendar)) return;
    if (!cc.microsoft) throw new HttpError(409, "connect Microsoft 365 first");
    if ("on" in ms.calendar) { if (ms.calendar.on) needFeature(cc.microsoft, "calendar", "connect Microsoft 365 again with the calendar permission"); cc.microsoft.calendar.on = !!ms.calendar.on; }
    if ("tz" in ms.calendar) cc.microsoft.calendar.tz = String(ms.calendar.tz || "").slice(0, 80);
  }
  function patchGmail(google, gmail) {
    if ("label" in gmail) { const l = String(gmail.label || "STARRED"); if (!/^[A-Za-z0-9_-]{1,100}$/.test(l)) throw new HttpError(400, "gmail.label must be a label id such as STARRED or Label_12"); google.gmail.label = l; }
    if ("on" in gmail) { if (gmail.on) needFeature(google, "gmail", "connect Google again with the Gmail permission"); google.gmail.on = !!gmail.on; }
  }
  function patchCalendarWatch(google, watch) {
    if ("calendarId" in watch) { const id = String(watch.calendarId || "primary"); if (id.length > 200 || /[\s/]/.test(id)) throw new HttpError(400, "calendarId must be a calendar id"); google.calendarWatch.calendarId = id; }
    if ("on" in watch) { if (watch.on) needFeature(google, "calendar", "connect Google again with the calendar permission"); google.calendarWatch.on = !!watch.on; }
  }
  function patchGoogle(cc, g) {
    if (!isRecord(g)) return;
    if ((g.gmail || g.calendarWatch) && !cc.google) throw new HttpError(409, "connect Google first");
    if (isRecord(g.gmail)) patchGmail(cc.google, g.gmail);
    if (isRecord(g.calendarWatch)) patchCalendarWatch(cc.google, g.calendarWatch);
  }
  /** One chat channel's settings x. url: the checked webhook address, "" to remove it (the digest and reminders go with it). */
  function patchChannel(x, n, url) {
    if ("url" in n) { x.url = url; if (!x.url) { x.digest = false; x.reminders = false; } }
    if ("digest" in n) x.digest = !!n.digest;
    if ("reminders" in n) x.reminders = !!n.reminders;
    if ("time" in n) { if (!TIME_RE.test(String(n.time))) throw new HttpError(400, "time must be HH:MM"); x.time = n.time; }
    if ((x.digest || x.reminders) && !x.url) throw new HttpError(400, "save the webhook address before turning on the digest or reminders");
  }
  /** What can be checked before the settings are read: the time zone, and the webhook addresses → {teams?, gchat?}. */
  function checkPatch(body) {
    const urls = {};
    if (isRecord(body.notify)) for (const k of ["teams", "gchat"]) { const n = body.notify[k]; if (isRecord(n) && "url" in n && n.url) urls[k] = checkChatUrl(k, n.url, config.hookAllowHosts || []); }
    if (body.microsoft && body.microsoft.calendar && !isRecord(body.microsoft.calendar)) throw new HttpError(400, "microsoft.calendar must be an object");
    if (body.microsoft && body.microsoft.calendar && "tz" in body.microsoft.calendar && body.microsoft.calendar.tz) { try { new Intl.DateTimeFormat("en", { timeZone: String(body.microsoft.calendar.tz) }); } catch { throw new HttpError(400, "calendar.tz must be a time zone name like Europe/London"); } }
    return urls;
  }
  /** PATCH: change the settings named in the body; a webhook address set or removed is audited. */
  async function patch(ns, body) {
    if (!isRecord(body)) throw new HttpError(400, "send a JSON object");
    const urls = checkPatch(body);
    const changedNotify = [];
    const c = await update(ns, cc => {
      patchMicrosoft(cc, body.microsoft);
      patchGoogle(cc, body.google);
      for (const k of isRecord(body.notify) ? ["teams", "gchat"] : []) {
        const n = body.notify[k]; if (!isRecord(n)) continue;
        patchChannel(cc.notify[k], n, urls[k] || "");
        if ("url" in n) changedNotify.push({ k, change: urls[k] ? "set" : "removed" });
      }
    });
    for (const { k, change } of changedNotify) audit("integration.notify", { ns, target: "workspace:" + k, change, result: "ok" });
    return view(c);
  }

  /* ---------- disconnect ---------- */
  async function disconnect(ns, provider) {
    const c = await load(ns); const x = c[provider];
    if (x) {
      try { if (provider === "microsoft") await m365.stopAll(ns, x); else await gws.stopAll(ns, x); } catch { /* best effort: they expire on their own */ }
      if (provider === "google" && (x.refreshToken || x.accessToken)) {
        try { const rv = new URL("/revoke", EP.google.token).toString(); const r = await provFetch(rv, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: x.refreshToken || x.accessToken }).toString() }); await r.text(); } catch { /* best effort */ }
      }
    }
    await update(ns, cc => { cc[provider] = null; });
    if (!c[provider === "microsoft" ? "google" : "microsoft"] && c.hookSecret) { await store.revokeSecret(ns, "wshook"); await update(ns, cc => { cc.hookSecret = ""; }); }
    audit("integration.disconnect", { ns, target: "workspace:" + provider, provider, result: "ok" });
    return view(await load(ns));
  }

  /* ---------- routes ---------- */
  async function route(req, res, { seg, M, ns, readJson, base }) {
    const body = async () => (M === "GET" ? {} : readJson(req, config.maxJsonBody));
    if (seg.length === 1) {
      if (M === "GET") return send(res, 200, view(await load(ns)), { "Cache-Control": "no-store" });
      if (M === "PATCH") return send(res, 200, await patch(ns, await body()));
      throw new HttpError(405, "method not allowed");
    }
    const p = seg[1];
    if (p === "notify" && seg[2] === "test" && M === "POST") { const b = await body(); const k = b.channel === "gchat" ? "gchat" : "teams"; return send(res, 200, await chatDigest(ns, k)); }
    if (!PROVIDERS.includes(p)) throw new HttpError(404, "not found");
    if (seg.length === 2 && M === "DELETE") return send(res, 200, await disconnect(ns, p));
    if (seg[2] === "connect" && seg.length === 3 && M === "POST") return send(res, 200, connectStart(ns, p, await body(), config.publicUrl || base), { "Cache-Control": "no-store" });
    if (seg[2] === "link" && seg.length === 3 && M === "POST") return send(res, 200, p === "microsoft" ? await m365.link(ns, await body()) : await gws.link(ns, await body()));
    if (p === "microsoft" && seg[2] === "calendar" && seg[3] === "sync" && M === "POST") return send(res, 200, await m365.calendarSync(ns));
    if (p === "microsoft" && seg[2] === "subscriptions" && seg.length === 3 && M === "POST") return send(res, 200, await m365.ensureSubs(ns));
    if (p === "google" && seg[2] === "gmail" && seg[3] === "labels" && M === "GET") return send(res, 200, await gws.labels(ns));
    if (p === "google" && seg[2] === "gmail" && seg[3] === "import" && M === "POST") return send(res, 200, await gws.gmailPoll(ns));
    if (p === "google" && seg[2] === "watch" && seg.length === 3 && M === "POST") return send(res, 200, await gws.ensureChannels(ns));
    throw new HttpError(404, "not found");
  }

  /** The binding cookie's name and path: over https "__Host-trellis-ws" at "/" (the prefix means no sibling host and no
      plain-http page can set it); "trellis-ws" at "/oauth/ws" over plain http (development). */
  const cookieOf = req => hostCookie("trellis-ws", secureRequest(req, config), "/oauth/ws"); // the rule of every cookie (src/security.js)
  const bindCookie = (req, value, maxAge) => setCookie("trellis-ws", secureRequest(req, config), value, { maxAge, sameSite: "Lax", devPath: "/oauth/ws" });
  /** A small page. form: markup after the text (the code form of the begin page; the only caller passes fixed markup). */
  function page(res, status, title, text, form = "") {
    send(res, status, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${htmlEsc(title)}</title><h1>${htmlEsc(title)}</h1><p>${htmlEsc(text)}</p>${form}</html>`,
      { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'" + (form ? "; form-action 'self'" : ""), "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Set-Cookie": bindCookie(res.req, "", 0) });
  }
  /** The begin page before the code was typed: what is about to happen, a warning, and the code field. */
  function askCode(res, st, x, wrong) {
    const name = x.provider === "microsoft" ? "Microsoft 365" : "Google Workspace";
    page(res, wrong ? 400 : 200, `Connect ${name} to Trellis`,
      `${wrong ? "That code is not the one Trellis shows. " : ""}You are about to connect your ${name} account to a Trellis library on this server. Type the 6-digit code that your own Trellis app shows next to its Connect button. If someone sent you this link or a code, close this page: continuing would give their library access to your account.`,
      `<form method="get" action="/oauth/ws/begin"><input type="hidden" name="s" value="${htmlEsc(st)}"><label>Code <input name="c" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required autofocus></label> <button>Continue</button></form>`);
  }
  /** Unauthenticated routes: the OAuth begin / callback pages and the two push receivers. → true when handled. */
  async function publicRoute(req, res, p, url, { throttled, authFailed }) {
    const q = url.searchParams;
    if (p === "/oauth/ws/begin" && req.method === "GET") {
      const st = q.get("s") || ""; const x = pending.get(st);
      if (!x || x.begun || clock().getTime() - x.at > STATE_TTL_MS) { page(res, 400, "Link expired", "This connection link has expired or was already used. Start again from Trellis."); return true; }
      const typed = q.get("c");
      if (typed === null) { askCode(res, st, x, false); return true; }
      if (!safeEqual(sha256(String(typed)), sha256(x.code))) {
        authFailed();
        if (++x.tries >= CODE_TRIES) { pending.delete(st); page(res, 400, "Link expired", "Too many wrong codes. Start again from Trellis."); } else askCode(res, st, x, true);
        return true;
      }
      const bind = rand(); x.begun = true; x.bindHash = sha256(bind);
      send(res, 302, "", { Location: authUrl(Object.assign({ state: st }, x)), "Cache-Control": "no-store", "Set-Cookie": bindCookie(req, bind, 600) });
      return true;
    }
    if (p === "/oauth/ws/callback" && req.method === "GET") {
      const st = q.get("state") || ""; const x = pending.get(st); pending.delete(st);
      const bind = cookieValue(req, cookieOf(req).name);
      if (!x || !x.begun || clock().getTime() - x.at > STATE_TTL_MS || !bind || !safeEqual(sha256(bind), x.bindHash)) { authFailed(); page(res, 400, "Connection not completed", "This sign-in is unknown, was already used, or was started in another browser. Start again from Trellis."); return true; }
      if (q.get("error")) { page(res, 400, "Connection cancelled", `The sign-in service said: ${String(q.get("error_description") || q.get("error")).slice(0, 200)}`); return true; }
      const code = q.get("code") || "";
      if (!code || code.length > 4096) { page(res, 400, "Connection not completed", "The sign-in service sent no code."); return true; }
      try { const r = await finish(x, code); page(res, 200, "Connected", `${r.provider === "microsoft" ? "Microsoft 365" : "Google Workspace"} is connected${r.account.email ? " as " + r.account.email : ""}. You can close this tab and go back to Trellis.`); }
      catch (e) { audit("integration.connect", { ns: x.ns, target: "workspace:" + x.provider, provider: x.provider, result: "fail", reason: String(e.message || e).slice(0, 120) }); page(res, e.status && e.status < 500 ? e.status : 502, "Connection not completed", e.status && e.status < 500 ? e.message : "The sign-in service couldn't be reached. Try again."); }
      return true;
    }
    const m = /^\/hooks\/ws\/(graph|google)\/([A-Za-z0-9_-]{16,200})$/.exec(p);
    if (!m) return false;
    if (throttled()) { send(res, 429, { error: "too many requests" }); return true; }
    const e = await store.lookupSecret(m[2]);
    const ns = e && e.kind === "wshook" ? e.ns : null;
    if (!ns || req.method !== "POST") { if (!ns) authFailed(); send(res, 404, { error: "not found" }); return true; }
    if (m[1] === "graph") {
      const vt = q.get("validationToken");
      if (vt !== null) { // the subscription handshake: echo the token as text/plain, only while this account is creating one
        if (!m365.validating(ns) || vt.length > 4096) { send(res, 404, { error: "not found" }); return true; }
        await readBody(req, 64 * 1024).catch(() => null);
        send(res, 200, vt, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }); return true;
      }
      let b; try { b = safeJsonParse((await readBody(req, 512 * 1024)).toString("utf8")); } catch (err) { if (err && err.status === 413) throw err; send(res, 400, { error: "invalid JSON body" }); return true; }
      const n = await m365.onNotify(ns, b, { pull: () => pullSoon(ns, "microsoft-todo") });
      if (!n) { authFailed(); send(res, 403, { error: "unknown subscription or clientState" }); return true; }
      send(res, 202, ""); return true;
    }
    await readBody(req, 64 * 1024).catch(() => null);
    const ok = await gws.onPush(ns, req.headers);
    if (!ok) { authFailed(); send(res, 404, { error: "not found" }); return true; }
    send(res, 200, ""); return true;
  }

  /* ---------- the scheduler ---------- */
  const job = createNsJob({ name: "workspace", config, logger, clock, pass: async (each, now) => {
    const out = { calendar: 0, subs: 0, gmail: 0, channels: 0, digests: 0, reminders: 0 };
    await each(async ns => {
      let c; try { c = await load(ns); } catch { return; }
      const at = now.getTime(), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const step = async (name, fn) => { try { out[name] += (await fn()) ? 1 : 0; } catch (e) { if (logger) logger.warn("workspace job failed", { job: name, err: String(e && e.message || e).slice(0, 200) }); } };
      const ms = c.microsoft, g = c.google;
      if (ms && !ms.needsReauth) {
        if (ms.calendar.on && at - Date.parse(ms.calendar.lastSync || 0) >= 5 * 60000) await step("calendar", () => m365.calendarSync(ns));
        if ((ms.features || []).includes("todo") && config.publicUrl && m365.needsRenewal(ms, at)) await step("subs", () => m365.ensureSubs(ns));
      }
      if (g && !g.needsReauth) {
        if (g.gmail.on && at - Date.parse(g.gmail.lastPoll || 0) >= 5 * 60000) await step("gmail", () => gws.gmailPoll(ns));
        if (config.publicUrl && gws.needsRenewal(g, at)) await step("channels", () => gws.ensureChannels(ns));
      }
      for (const k of ["teams", "gchat"]) {
        const n = c.notify[k]; if (!n.url) continue;
        if (n.digest && n.lastDigest !== localDay(now) && hm >= n.time) await step("digests", () => chatDigest(ns, k, now));
        if (n.reminders) await step("reminders", () => chatReminders(ns, k, now));
      }
    });
    return out;
  } });
  const { tick, start } = job;
  function stop() { job.stop(); for (const t of pullTimers.values()) clearTimeout(t); pullTimers.clear(); }

  return { route, publicRoute, tick, start, stop, load, view, tokenFor, accessToken, call, chatPost, checkChatUrl: (k, u) => checkChatUrl(k, u, config.hookAllowHosts || []), m365, gws, _pending: pending };
}

module.exports = { createWorkspace, checkChatUrl, TEAMS_SUFFIXES };
