"use strict";
/**
 * Every outgoing request profile of the server in one place (clean code audit EXT-04 step 3): which hosts an operator
 * may allow on a private network, how redirects are handled, the time limit, the size limit and the User-Agent. Each
 * profile is written once in PROFILES and built with src/safe-fetch.js createSafeFetch (the SSRF checks: public
 * addresses only unless allow-listed, the connection pinned to the checked address). Modules call the named
 * constructors below instead of createSafeFetch, so a limit or an allow-list is changed here and reviewed here.
 * server/test/fetch-profiles.test.js fails if createSafeFetch( appears in src/ outside this file and safe-fetch.js.
 *
 * Loaded by: src/integrations.js, int-nextcloud.js, int-omniproject.js, int-ws.js, int-gov-notify.js, int-gov-oidc.js,
 * oidc.js, push-hooks.js, imap-watch.js, prsync.js, oauth-google.js, fetch-ics.js, compose.js, webdav-proxy.js, billing-stripe.js, audit-anchor.js.
 * Tests: server/test/fetch-profiles.test.js (FP-01 to FP-03) and the suites of those modules.
 */
const { createSafeFetch } = require("./safe-fetch");

const KB = 1024, MB = 1024 * 1024;
const HOOK_ENV = "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", SOURCE_ENV = "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS";

/** name → (…inputs) → createSafeFetch options. Every entry states its allow-list; most also their limits. */
const PROFILES = {
  /** Outgoing webhooks and the Slack digest and reminders (src/push-hooks.js, src/int-omniproject.js). */
  hook: (config, lookup) => ({ allowHosts: config.hookAllowHosts || [], allowEnv: HOOK_ENV, redirect: "manual", timeoutMs: 10000, maxBytes: 256 * KB, agent: "TrellisSync-Webhooks/1", lookup: lookup || undefined }),
  /** The before-write hook: answered within the write's deadline, a small answer (src/push-hooks.js). */
  hookBefore: (config, lookup, timeoutMs) => ({ allowHosts: config.hookAllowHosts || [], allowEnv: HOOK_ENV, redirect: "manual", timeoutMs, maxBytes: 64 * KB, agent: "TrellisSync-Webhooks/1", lookup: lookup || undefined }),
  /** Task sources: GitHub, GitLab, Jira, … (src/integrations.js). */
  sources: (config, lookup) => ({ allowHosts: config.sourceAllowHosts || [], allowEnv: SOURCE_ENV, redirect: "follow", timeoutMs: 30000, maxBytes: 20 * MB, agent: "TrellisSync-sources", lookup: lookup || undefined }),
  /** Nextcloud and CalDAV/CardDAV servers, HTTPS unless allow-listed (src/int-nextcloud.js). */
  nextcloud: (config, lookup) => ({ allowHosts: [...(config.sourceAllowHosts || []), ...(config.webdavAllowHosts || [])], allowEnv: SOURCE_ENV, httpsOnly: true, redirect: "follow", timeoutMs: 30000, maxBytes: 20 * MB, agent: "Trellis", lookup: lookup || undefined }),
  /** An OmniProject server (src/int-omniproject.js). */
  omniproject: (config, lookup) => ({ allowHosts: config.sourceAllowHosts || [], allowEnv: SOURCE_ENV, redirect: "manual", timeoutMs: 15000, maxBytes: 4 * MB, agent: "TrellisSync-omniproject", lookup: lookup || undefined }),
  /** GOV.UK Notify (src/int-gov-notify.js). */
  notify: (config, lookup) => ({ allowHosts: config.notifyAllowHosts || [], allowEnv: "TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS", redirect: "error", timeoutMs: 15000, maxBytes: 64 * KB, agent: "TrellisSync-Notify", lookup: lookup || undefined }),
  /** The administrator sign-in provider: discovery, keys and the token call; never follows a redirect (src/oidc.js). */
  oidc: config => ({ allowHosts: config.oidcAllowHosts || [], allowEnv: "TRELLIS_SYNC_OIDC_ALLOW_HOSTS", redirect: "error", timeoutMs: 10000, maxBytes: 1 * MB, agent: "TrellisSync-OIDC" }),
  /** Government sign-in providers' discovery, keys and token calls (src/int-gov-oidc.js). */
  govOidc: config => ({ allowHosts: config.oidcAllowHosts || [], allowEnv: "TRELLIS_SYNC_OIDC_ALLOW_HOSTS", redirect: "manual", timeoutMs: 10000, maxBytes: 1 * MB, agent: "TrellisSync-OIDC" }),
  /** Google sign-in for the connect endpoint; only its own host may be private (src/oauth-google.js). */
  googleOAuth: host => ({ allowHosts: host ? [host] : [], redirect: "error", timeoutMs: 15000, maxBytes: 64 * KB, agent: "TrellisSync-OAuth/1" }),
  /** Microsoft 365 and Google Workspace APIs (src/int-ws.js). */
  workspaceProvider: hosts => ({ allowHosts: hosts, redirect: "error", timeoutMs: 20000, maxBytes: 5 * MB, agent: "TrellisSync-workspace/1" }),
  /** Teams and Google Chat incoming webhooks (src/int-ws.js). */
  workspaceChat: config => ({ allowHosts: config.hookAllowHosts || [], redirect: "manual", timeoutMs: 10000, maxBytes: 64 * KB, agent: "TrellisSync-workspace/1" }),
  /** The WebDAV relay, HTTPS unless allow-listed (src/webdav-proxy.js). */
  webdav: (config, allowHosts, lookup) => ({ redirect: "manual", timeoutMs: 20000, maxBytes: config.maxBody || 50 * MB, agent: "TrellisSync-webdav", allowHosts, httpsOnly: true, allowEnv: "TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS", lookup: lookup || undefined }),
  /** Pull-request status for linked tasks (src/prsync.js). */
  prs: (allowHosts, lookup) => ({ redirect: "error", timeoutMs: 15000, maxBytes: 8 * MB, agent: "TrellisSync-prs", lookup: lookup || undefined, allowHosts: allowHosts || [] }),
  /** The Unsplash proxy with the operator's key (src/compose.js). */
  unsplash: lookup => ({ allowHosts: [], redirect: "follow", timeoutMs: 10000, maxBytes: 5 * MB, agent: "TrellisSync-unsplash", lookup: lookup || undefined }),
  /** Calendar feeds, link previews and plug-in downloads: vet() and pinnedLookup() only; src/fetch-ics.js sets its own limits. */
  ics: (config, lookup) => ({ allowHosts: config.icsFetchAllowHosts || [], lookup: lookup || undefined }),
  /** The Stripe API (src/billing-stripe.js): never follows a redirect (a 3xx is an error answer), 20 s, 1 MB; only a
   *  loopback base (the local fake, which billing-config.js alone lets through) is allowed to be private. */
  stripe: (host, timeoutMs) => ({ allowHosts: /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)$/.test(String(host || "")) ? [host] : [], redirect: "manual", timeoutMs: timeoutMs || 20000, maxBytes: 1 * MB, agent: "TrellisSync-billing" }),
  /** Where the operator sends the audit log's newest hash (src/audit-anchor.js): their own setting, so it may be private and is
   *  not limited by TRELLIS_SYNC_OUTGOING_HOSTS. */
  auditHead: host => ({ allowHosts: [host], own: true, redirect: "error", timeoutMs: 15000, maxBytes: 64 * KB, agent: "TrellisSync-audit" }),
  /** The IMAP watcher: vet() of the mail server's name only (src/imap-watch.js). */
  imap: lookup => ({ allowHosts: [], lookup: lookup || undefined }),
};

const build = name => (...inputs) => createSafeFetch(PROFILES[name](...inputs));

module.exports = {
  PROFILES,
  hookFetch: build("hook"), hookBeforeFetch: build("hookBefore"), sourceFetch: build("sources"), nextcloudFetch: build("nextcloud"),
  omniprojectFetch: build("omniproject"), notifyFetch: build("notify"), govOidcFetch: build("govOidc"), oidcFetch: build("oidc"), googleOAuthFetch: build("googleOAuth"),
  workspaceProviderFetch: build("workspaceProvider"), workspaceChatFetch: build("workspaceChat"), webdavFetch: build("webdav"),
  prsFetch: build("prs"), unsplashFetch: build("unsplash"), icsFetch: build("ics"), imapFetch: build("imap"), stripeFetch: build("stripe"), auditHeadFetch: build("auditHead"),
};
