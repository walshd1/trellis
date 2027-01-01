/* Two-way calendar sync with Google Calendar outside claude.ai (prefix gx, global GCalDirect; pure part runs in Node).
 * Loads lazily with js/calendar/two-way-sync.js (Lazy group "calsync", js/sync/auto-sync.js). The sync engine is Sources.cal.run
 * (js/integrations/sources.js); this file only adds the transport: Google Calendar API v3 over HTTPS with an OAuth 2.0 token.
 *   Plain web page / PWA / self-hosted web app: authorization code with PKCE in a redirect (js/integrations/accounts.js signIn /
 *     finishSignIn, account "gxGoogle" in device meta; tokens in the vault, js/security/secrets-and-allowlists.js). Google's
 *     token endpoint wants a client secret for Web clients, so the account can exchange and refresh through the sync server
 *     ("viaServer": POST /v1/oauth/google/token, server/src/oauth-google.js, which holds the secret in an environment variable).
 *   Desktop / mobile apps: TrellisPlatform.google (js/platform/platform.js: loopback or app-scheme redirect, OS keychain,
 *     refresh token "gcal-refresh"), native HTTP.
 * The same account serves Google Tasks sync (js/integrations/google-tasks-ui.js, Lazy group "gtasks", which needs this group):
 *   SourcesUI.gAuth / gFetch / gSignedIn / gHasTasks, and gcalDirectHTML("tasks"). The Tasks scope is asked for only from there or
 *   while Tasks sync is on; a calendar-only sign-in keeps working and is asked to consent again only then.
 * ACT handlers: gx-gcal-signin (data-v "cal" | "tasks"), gx-gcal-signout, gx-gcal-via. Strings: gx.gc*, gt.consent / allow /
 *   page / apps. Setup: docs/google-calendar.md, docs/google-tasks.md.
 * Tests: test/d-integrations.test.js (adapter and PKCE against test/fixtures/fake-google.js), test/d-integrations.smoke.js (page).
 */
"use strict";
const GCalDirect = (() => {
  const G = (() => { try { return Sources; } catch (e) { return require("../integrations/sources.js"); } })(); // the page's Sources, else Node
  const API = "https://www.googleapis.com/calendar/v3";
  const SCOPE = G.OAUTH.google.scope;
  const bearer = G.bearer;
  const msOf = v => { const n = Date.parse(v || ""); return Number.isFinite(n) ? n : 0; };
  /** Wall-clock day "YYYY-MM-DD" (start of day in this device's zone) → RFC 3339 with offset, as timeMin / timeMax want. */
  const dayIso = (d, end) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), end ? 23 : 0, end ? 59 : 0, end ? 59 : 0).toISOString();
  /**
   * The Google Calendar API v3 adapter for Sources.cal.run: {list(lo, hi), create(body), update(id, body), remove(id)} with events
   * normalised by Sources.cal.normGoogle. opts: {fetch, auth ({with(fn(token))}), base, calendarId ("" = primary), timeZone}.
   * Writes send sendUpdates=none (no e-mails to guests) and all-day events are free time, as the connector path does.
   */
  function restAdapter({ fetch: f, auth, base = API, calendarId = "", timeZone } = {}) {
    const tz = timeZone || (globalThis.Intl ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC") || "UTC";
    const root = `${String(base || API).replace(/(?<!\/)\/+$/, "")}/calendars/${encodeURIComponent(calendarId || "primary")}/events`;
    const J = tok => Object.assign({ "Content-Type": "application/json" }, bearer(tok));
    const when = (d, allDay) => (allDay ? { date: d.slice(0, 10) } : { dateTime: `${d}:00`, timeZone: tz });
    const payload = b => {
      const o = {};
      if (b.title != null) o.summary = b.title;
      if (b.description != null) o.description = b.description;
      if (b.start) { o.start = when(b.start, b.allDay); o.end = when(b.end || (b.allDay ? G.addDays(b.start, 1) : G.addMin(b.start, 30)), b.allDay); o.transparency = b.allDay ? "transparent" : "opaque"; }
      return o;
    };
    const one = j => ({ id: j && j.id, updated: msOf(j && j.updated) });
    return {
      async list(lo, hi) {
        return auth.with(async tok => {
          const out = []; let page = null, n = 0;
          do {
            const q = new URLSearchParams({ timeMin: dayIso(lo), timeMax: dayIso(hi, true), singleEvents: "true", maxResults: "250", orderBy: "startTime" }); if (page) q.set("pageToken", page);
            const r = await G.http(f, `${root}?${q}`, { headers: bearer(tok) });
            out.push(...((r.json && r.json.items) || []).map(G.cal.normGoogle).filter(Boolean)); page = r.json && r.json.nextPageToken; n++;
          } while (page && n < 40);
          if (page) throw G.cal.incomplete("Google Calendar");
          return out;
        });
      },
      async create(b) { return auth.with(async tok => one((await G.http(f, `${root}?sendUpdates=none`, { method: "POST", headers: J(tok), body: JSON.stringify(payload(b)) })).json)); },
      async update(id, b) { return auth.with(async tok => Object.assign(one((await G.http(f, `${root}/${encodeURIComponent(id)}?sendUpdates=none`, { method: "PATCH", headers: J(tok), body: JSON.stringify(payload(b)) })).json), { id })); },
      async remove(id) { return auth.with(async tok => { await G.http(f, `${root}/${encodeURIComponent(id)}?sendUpdates=none`, { method: "DELETE", headers: bearer(tok), okStatus: [404, 410] }); }); },
    };
  }
  return { API, SCOPE, restAdapter, dayIso };
})();
try { module.exports = GCalDirect; } catch (e) { /* browser */ }

(function () {
  if (!globalThis.document || !globalThis.SourcesUI || !globalThis.SourcesUI._h) return;
  const W = SourcesUI;
  const { IT, acct, setAcct, authFor, direct, msgHTML, net, refresh, say, signIn, sw } = W._h;
  const K = "gxGoogle", KEY = "gcal-refresh";
  const TASKS = "https://www.googleapis.com/auth/tasks"; // Google Tasks sync (js/integrations/google-tasks.js), asked for only once it is switched on
  const PF =() => { try { return TrellisPlatform.google ? TrellisPlatform : null; } catch (e) { return null; } }; // apps only (js/platform/platform.js)
  const native = () => !!(PF() && PF().env().app); // desktop / mobile shells; the installed web app (PWA) signs in like the page
  /** The token holder: the apps' keychain-backed Google sign-in, else the page's PKCE account (optionally refreshed by the sync server). */
  function gAuth() {
    if (!native()) return authFor(K, "google");
    const o = { key: KEY, clientId: acct(K).clientId || undefined };
    return { async with(fn) { try { return await fn(await PF().google.token(o)); } catch (e) { if (e && e.code === "needs_reauth") return fn(await PF().google.token(Object.assign({ force: true }, o))); throw e; } } };
  }
  /** The Google Calendar adapter for the two-way sync settings c (js/calendar/two-way-sync.js calAdapter). */
  W.gcalDirect = c => GCalDirect.restAdapter({ fetch: W.gFetch(), auth: gAuth(), base: acct(K).calBase || undefined, calendarId: c.calendarId || "", timeZone: (S.settings && S.settings.timeZone) || undefined });
  const signedIn = () => (native() ? PF().google.signedIn(KEY) : !!(acct(K).accessToken || acct(K).refreshToken));
  /** The scopes this sign-in holds (a sign-in from before scopes were recorded held the Calendar scope only). */
  const granted = () => new Set(signedIn() ? String(acct(K).scope || GCalDirect.SCOPE).split(/\s+/).filter(Boolean) : []);
  /** The scopes a sign-in started from the calendar ("cal") or the Google Tasks ("tasks") section asks for: its own, plus
   *  the other one only when that sync is switched on or was granted before, so a calendar-only sign-in never asks for Tasks. */
  function scopesFor(what) {
    const s = S.settings || {}; const had = granted();
    const cal = what !== "tasks" || had.has(GCalDirect.SCOPE) || !!(s.gxCal && s.gxCal.on && s.gxCal.provider === "google");
    const tasks = what === "tasks" || had.has(TASKS) || !!(s.gxTasks && s.gxTasks.on);
    return [cal ? GCalDirect.SCOPE : "", tasks ? TASKS : ""].filter(Boolean).join(" ");
  }
  /* Shared with Google Tasks sync (js/integrations/google-tasks-ui.js): the same account, token holder and transport. */
  Object.assign(W, { gAuth, gFetch: () => (native() ? PF().nativeFetch : net()), gSignedIn: signedIn, gHasTasks: () => granted().has(TASKS), gNative: native });
  /** Settings rows of the Google account used by two-way calendar sync ("cal") and Google Tasks sync ("tasks"): client ID,
   *  token exchange through the server, sign in / out, and for Tasks the extra consent a calendar-only sign-in still needs. */
  W.gcalDirectHTML = (what = "cal") => {
    const a = acct(K); const on = signedIn(); const ok = direct(); const tk = what === "tasks";
    const needTasks = tk && on && !granted().has(TASKS);
    const note = !ok ? (tk ? LX("gt.page", "Google Tasks sync works in the web page you open yourself and in the apps, not on claude.ai.") : IT("gcPage", "On claude.ai, choose the Google Calendar connector instead."))
      : native() ? (tk ? LX("gt.apps", "Uses your Google OAuth client with the Google Tasks API turned on (docs/google-tasks.md). The sign-in stays in this device's keychain.") : IT("gcApps", "Uses your Google OAuth client with the Calendar API turned on (docs/google-calendar.md). The sign-in stays in this device's keychain."))
      : IT("gcWeb", "Saved on this device only. Add this page's address as an authorized redirect URI of your OAuth client (docs/google-calendar.md).");
    return `<div class="gx-acct" data-gx-acct="${K}"><div class="fl-grid"><label>${esc(IT("gcClient", "Google OAuth client ID"))}<input class="ctl" data-gx-acct-f="${K}:clientId" value="${esc(a.clientId || "")}" placeholder="1234-abc.apps.googleusercontent.com" data-ix-skip autocomplete="off" spellcheck="false"></label></div>
      ${native() || !ok ? "" : sw("gx-gcal-via", !!a.viaServer, IT("gcVia", "Exchange sign-in codes through my Trellis Sync server"), IT("gcViaSub", "Google wants a client secret for web clients. Your server keeps it (TRELLIS_SYNC_GOOGLE_CLIENT_SECRET); this page never sees it."))}
      ${needTasks ? `<p class="muted gx-note" data-gt-consent>${esc(LX("gt.consent", "Your Google sign-in covers Google Calendar only. Allow Google Tasks once to sync your task lists; calendar sync keeps working either way."))}</p>` : ""}
      <div class="fl-inline"><button type="button" class="btn sm${needTasks ? " primary" : ""}" data-act="gx-gcal-signin" data-v="${tk ? "tasks" : "cal"}" ${ok ? "" : "disabled"}>${esc(needTasks ? LX("gt.allow", "Allow Google Tasks") : IT("signIn", "Sign in with {name}", { name: "Google" }))}</button>${on ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span><button type="button" class="btn sm" data-act="gx-gcal-signout">${esc(IT("signOut", "Sign out"))}</button>` : ""}</div>
      <p class="muted gx-note">${esc(note)}</p>${msgHTML(K)}</div>`;
  };
  ACT["gx-gcal-via"] = el => { setAcct(K, Object.assign(acct(K), { viaServer: !!el.checked })); refresh(); };
  ACT["gx-gcal-signin"] = async el => {
    const scope = scopesFor(el && el.dataset ? el.dataset.v : "cal");
    if (!native()) { signIn(K, "google", scope); return; }
    try { await PF().google.signIn({ scope, key: KEY, clientId: acct(K).clientId || undefined }); setAcct(K, Object.assign(acct(K), { scope })); say(K, IT("signedIn", "Signed in."), "ok"); }
    catch (e) { say(K, String((e && e.message) || e).slice(0, 200), "err"); }
  };
  ACT["gx-gcal-signout"] = async () => { const a = acct(K); if (native() && await PF().google.signOut(KEY) === false) return; // the key is still on this device, and the person was told
    setAcct(K, { clientId: a.clientId, viaServer: a.viaServer, authUrl: a.authUrl, tokenUrl: a.tokenUrl, calBase: a.calBase, tasksBase: a.tasksBase }); refresh(); };
})();
