"use strict";
/**
 * The server's outgoing request profiles (src/fetch-profiles.js, clean code audit EXT-04 step 3): one definition of
 * each allow-list and limit. Run: node --test test/fetch-profiles.test.js
 *   FP-01  no module in src/ builds a safe fetch of its own: createSafeFetch( appears only in safe-fetch.js and
 *          fetch-profiles.js (the ratchet's baseline is 0 and may not rise); no module outside a named list makes an
 *          HTTP request of its own with node:http or node:https (the list says why each one may)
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

/** The modules that may call http(s).request / .get themselves, and why. Any other outgoing request goes through a profile. */
const RAW_HTTP = {
  "safe-fetch.js": "the SSRF-safe fetch itself",
  "fetch-ics.js": "vet() and pinnedLookup() of its own profile on every hop",
  "healthcheck.js": "the container health check of this server on 127.0.0.1",
  "cluster/net.js": "cluster peers the operator configures, over the cluster CA",
  "cluster/proxy.js": "cluster peers the operator configures, over the cluster CA",
  "cluster/move-pull.js": "cluster peers the operator configures, over the cluster CA",
  "cluster/lock.js": "cluster peers the operator configures, over the cluster CA",
};
test("FP-01 no module outside the named list makes its own node:http or node:https request", () => {
  const found = jsFiles(SRC).filter(f => {
    const t = fs.readFileSync(f, "utf8");
    return /require\("node:https?"\)/.test(t) && /\b(https?|mod|lib|transport|client)\.(request|get)\(/.test(t.replace(/\bclient\.request\("(GET|POST|PUT|DELETE)"/g, ""));
  }).map(f => path.relative(SRC, f).split(path.sep).join("/"));
  const extra = found.filter(f => !RAW_HTTP[f]);
  assert.deepEqual(extra, [], "route these through src/fetch-profiles.js (or name them in RAW_HTTP with the reason): " + extra.join(", "));
  for (const f of Object.keys(RAW_HTTP)) assert.ok(found.includes(f), f + " no longer makes requests of its own: take it off RAW_HTTP");
});

const config = { hookAllowHosts: ["hook.lan"], sourceAllowHosts: ["src.lan"], webdavAllowHosts: ["dav.lan"], notifyAllowHosts: ["notify.lan"], oidcAllowHosts: ["idp.lan"], icsFetchAllowHosts: ["ics.lan"], maxBody: 1234 };
const lookup = () => {};
const built = {
  hook: P.PROFILES.hook(config, lookup), hookBefore: P.PROFILES.hookBefore(config, lookup, 3000), sources: P.PROFILES.sources(config, lookup),
  nextcloud: P.PROFILES.nextcloud(config, lookup), omniproject: P.PROFILES.omniproject(config, lookup), notify: P.PROFILES.notify(config, lookup),
  govOidc: P.PROFILES.govOidc(config), oidc: P.PROFILES.oidc(config), googleOAuth: P.PROFILES.googleOAuth("oauth2.googleapis.com"), workspaceProvider: P.PROFILES.workspaceProvider(["graph.lan"]),
  workspaceChat: P.PROFILES.workspaceChat(config), webdav: P.PROFILES.webdav(config, ["dav.lan"], lookup), prs: P.PROFILES.prs(["git.lan"], lookup),
  unsplash: P.PROFILES.unsplash(lookup), ics: P.PROFILES.ics(config, lookup), imap: P.PROFILES.imap(lookup),
  stripe: P.PROFILES.stripe("api.stripe.com", 20000), auditHead: P.PROFILES.auditHead("log.lan"),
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
  const ctor = { hook: "hookFetch", hookBefore: "hookBeforeFetch", sources: "sourceFetch", nextcloud: "nextcloudFetch", omniproject: "omniprojectFetch", notify: "notifyFetch", govOidc: "govOidcFetch", oidc: "oidcFetch", googleOAuth: "googleOAuthFetch", workspaceProvider: "workspaceProviderFetch", workspaceChat: "workspaceChatFetch", webdav: "webdavFetch", prs: "prsFetch", unsplash: "unsplashFetch", ics: "icsFetch", imap: "imapFetch", stripe: "stripeFetch", auditHead: "auditHeadFetch" };
  for (const name of Object.keys(P.PROFILES)) assert.equal(typeof P[ctor[name]], "function", name);
  assert.equal(typeof P.hookFetch(config, lookup).fetch, "function");
});

test("FP-03 the limits the modules used before", () => {
  // the one profile TRELLIS_SYNC_OUTGOING_HOSTS leaves alone: the operator's own address for the audit log's hash
  assert.deepEqual(Object.keys(built).filter(n => built[n].own), ["auditHead"]); assert.equal(built.auditHead.redirect, "error");
  const pick = o => ({ redirect: o.redirect, timeoutMs: o.timeoutMs, maxBytes: o.maxBytes, agent: o.agent, allowEnv: o.allowEnv, httpsOnly: o.httpsOnly });
  assert.deepEqual(pick(built.hook), { redirect: "manual", timeoutMs: 10000, maxBytes: 256 * 1024, agent: "TrellisSync-Webhooks/1", allowEnv: "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.hookBefore), { redirect: "manual", timeoutMs: 3000, maxBytes: 64 * 1024, agent: "TrellisSync-Webhooks/1", allowEnv: "TRELLIS_SYNC_HOOK_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.sources), { redirect: "follow", timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, agent: "TrellisSync-sources", allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", httpsOnly: undefined });
  assert.deepEqual(pick(built.nextcloud), { redirect: "follow", timeoutMs: 30000, maxBytes: 20 * 1024 * 1024, agent: "Trellis", allowEnv: "TRELLIS_SYNC_SOURCE_ALLOW_HOSTS", httpsOnly: true });
  assert.deepEqual(pick(built.workspaceChat), { redirect: "manual", timeoutMs: 10000, maxBytes: 64 * 1024, agent: "TrellisSync-workspace/1", allowEnv: undefined, httpsOnly: undefined });
  assert.equal(built.webdav.httpsOnly, true); assert.equal(built.webdav.maxBytes, 1234);
  assert.equal(P.PROFILES.webdav({}, [], null).maxBytes, 50 * 1024 * 1024);
  // the Stripe client's limits before it moved to a profile: no redirect followed, 20 s, 1 MB; private only for a loopback base
  assert.deepEqual(pick(built.stripe), { redirect: "manual", timeoutMs: 20000, maxBytes: 1024 * 1024, agent: "TrellisSync-billing", allowEnv: undefined, httpsOnly: undefined });
  assert.deepEqual(built.stripe.allowHosts, []);
  for (const h of ["127.0.0.1", "localhost", "[::1]"]) assert.deepEqual(P.PROFILES.stripe(h).allowHosts, [h], h);
  for (const h of ["0.0.0.0", "10.0.0.1", "169.254.169.254", "127.0.0.1.example.com"]) assert.deepEqual(P.PROFILES.stripe(h).allowHosts, [], h);
});
