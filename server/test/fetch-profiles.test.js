"use strict";
/**
 * The server's outgoing request profiles (src/fetch-profiles.js, clean code audit EXT-04 step 3): one definition of
 * each allow-list and limit. Run: node --test test/fetch-profiles.test.js
 *   FP-01  no module in src/ builds a safe fetch of its own: createSafeFetch( appears only in safe-fetch.js and
 *          fetch-profiles.js (the ratchet's baseline is 0 and may not rise)
 *   FP-02  every profile names its allow-list, and those that set limits set a redirect rule, a time limit, a size
 *          limit and a User-Agent; the operator's allow-lists reach the profile that uses them
 *   FP-03  the values the modules used before this step: the webhook, before-write, source, Nextcloud and workspace
 *          profiles keep their limits, and Nextcloud and the WebDAV relay keep HTTPS-only
 * The suites of the modules that use the profiles cover the requests themselves.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../src/fetch-profiles");

const SRC = path.join(__dirname, "..", "src");
const jsFiles = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? jsFiles(path.join(dir, d.name)) : d.name.endsWith(".js") ? [path.join(dir, d.name)] : []));

test("FP-01 createSafeFetch( only in safe-fetch.js and fetch-profiles.js", () => {
  const BASELINE = 0;
  const outside = jsFiles(SRC).filter(f => !/[\\/](safe-fetch|fetch-profiles)\.js$/.test(f))
    .flatMap(f => (fs.readFileSync(f, "utf8").match(/createSafeFetch\(/g) || []).map(() => path.relative(SRC, f)));
  assert.ok(outside.length <= BASELINE, "build a safe fetch through src/fetch-profiles.js: " + outside.join(", "));
});

const config = { hookAllowHosts: ["hook.lan"], sourceAllowHosts: ["src.lan"], webdavAllowHosts: ["dav.lan"], notifyAllowHosts: ["notify.lan"], oidcAllowHosts: ["idp.lan"], icsFetchAllowHosts: ["ics.lan"], maxBody: 1234 };
const lookup = () => {};
const built = {
  hook: P.PROFILES.hook(config, lookup), hookBefore: P.PROFILES.hookBefore(config, lookup, 3000), sources: P.PROFILES.sources(config, lookup),
  nextcloud: P.PROFILES.nextcloud(config, lookup), omniproject: P.PROFILES.omniproject(config, lookup), notify: P.PROFILES.notify(config, lookup),
  govOidc: P.PROFILES.govOidc(config), oidc: P.PROFILES.oidc(config), googleOAuth: P.PROFILES.googleOAuth("oauth2.googleapis.com"), workspaceProvider: P.PROFILES.workspaceProvider(["graph.lan"]),
  workspaceChat: P.PROFILES.workspaceChat(config), webdav: P.PROFILES.webdav(config, ["dav.lan"], lookup), prs: P.PROFILES.prs(["git.lan"], lookup),
  unsplash: P.PROFILES.unsplash(lookup), ics: P.PROFILES.ics(config, lookup), imap: P.PROFILES.imap(lookup),
};

test("FP-02 every profile names its allow-list and its limits", () => {
  assert.deepEqual(Object.keys(built).sort(), Object.keys(P.PROFILES).sort(), "every profile is checked here");
  for (const [name, o] of Object.entries(built)) {
    assert.ok(Array.isArray(o.allowHosts), name + ": allowHosts");
    if (name === "ics" || name === "imap") continue; // vet() and pinnedLookup() only
    assert.ok(["manual", "error", "follow"].includes(o.redirect), name + ": redirect");
    assert.ok(o.timeoutMs > 0 && o.maxBytes > 0 && o.agent, name + ": limits and agent");
  }
  assert.deepEqual(built.hook.allowHosts, ["hook.lan"]); assert.deepEqual(built.sources.allowHosts, ["src.lan"]);
  assert.deepEqual(built.nextcloud.allowHosts, ["src.lan", "dav.lan"]); assert.deepEqual(built.notify.allowHosts, ["notify.lan"]);
  assert.deepEqual(built.govOidc.allowHosts, ["idp.lan"]); assert.deepEqual(built.oidc.allowHosts, ["idp.lan"]); assert.equal(built.oidc.redirect, "error"); assert.deepEqual(built.ics.allowHosts, ["ics.lan"]);
  assert.deepEqual(built.googleOAuth.allowHosts, ["oauth2.googleapis.com"]); assert.deepEqual(P.PROFILES.googleOAuth("").allowHosts, []);
  assert.deepEqual(P.PROFILES.hook({}, null).allowHosts, []);
  const ctor = { hook: "hookFetch", hookBefore: "hookBeforeFetch", sources: "sourceFetch", nextcloud: "nextcloudFetch", omniproject: "omniprojectFetch", notify: "notifyFetch", govOidc: "govOidcFetch", oidc: "oidcFetch", googleOAuth: "googleOAuthFetch", workspaceProvider: "workspaceProviderFetch", workspaceChat: "workspaceChatFetch", webdav: "webdavFetch", prs: "prsFetch", unsplash: "unsplashFetch", ics: "icsFetch", imap: "imapFetch" };
  for (const name of Object.keys(P.PROFILES)) assert.equal(typeof P[ctor[name]], "function", name);
  assert.equal(typeof P.hookFetch(config, lookup).fetch, "function");
});

test("FP-03 the limits the modules used before", () => {
  const pick = o => ({ redirect: o.redirect, timeoutMs: o.timeoutMs, maxBytes: o.maxBytes, agent: o.agent, allowEnv: o.allowEnv, httpsOnly: o.httpsOnly });
  assert.deepEqual(pick(built.hook), { redirect: "manual", timeoutMs: 10000, maxBytes: 256 * 1024, agent: "TrellisSync-Webhooks/1", allowEnv: "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.hookBefore), { redirect: "manual", timeoutMs: 3000, maxBytes: 64 * 1024, agent: "TrellisSync-Webhooks/1", allowEnv: "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.sources), { redirect: "follow", timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, agent: "TrellisSync-sources", allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.nextcloud), { redirect: "follow", timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, agent: "Trellis", allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", httpsOnly: true });
  assert.deepEqual(pick(built.workspaceChat), { redirect: "manual", timeoutMs: 10000, maxBytes: 64 * 1024, agent: "TrellisSync-workspace/1", allowEnv: undefined, httpsOnly: undefined });
  assert.equal(built.webdav.httpsOnly, true); assert.equal(built.webdav.maxBytes, 1234);
  assert.equal(P.PROFILES.webdav({}, [], null).maxBytes, 50 * 1024 * 1024);
});
