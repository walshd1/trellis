"use strict";
/**
 * Sign-in for the HTTP surfaces (clean code audit SRV-02 step 2): bearer and HTTP Basic credentials, the device proof rule,
 * API token scopes, the audit actor and the path secrets of calendar feeds, MCP and the broker. createAuth(ctx) holds the
 * code moved unchanged out of createApp; the order of each check is the order it always had. The routes that call these,
 * and the order in which they call them (throttle, authenticate, 401, removed device, proof, scope, gate), stay in
 * src/app.js. docs/SECURITY-MODEL.md lists this file with the sign-in code.
 *
 * ctx: {store, nsSet, devices, tsec, clock, publicApi, spaces, authFails} from src/compose.js buildContext.
 * Loaded by: src/app.js. Tests: the HTTP suite (sign-in, devices, scopes, recovery, spaces), server/test/auth.test.js.
 */
const { sha256 } = require("./store");
const { HttpError } = require("./http-util");
const { requestContext } = require("./security");
const { SCOPES: PUBLIC_API_SCOPES } = require("./int-api");

function createAuth({ store, nsSet, devices, tsec, clock, publicApi, spaces, authFails, accessWatch = null }) {
  /** What an HTTP Basic header may carry as the credential (CalDAV clients): the password, then the user name; [] without one. */
  function basicCredentials(req) {
    const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(req.headers.authorization || "");
    if (!m) return [];
    const dec = Buffer.from(m[1], "base64").toString("utf8"); const i = dec.indexOf(":");
    const user = i < 0 ? dec : dec.slice(0, i), pass = i < 0 ? "" : dec.slice(i + 1);
    return [pass, user].filter(Boolean);
  }
  /** Full token from HTTP Basic: the password, or the user name when the password is empty. */
  function basicToken(req) {
    for (const tok of basicCredentials(req)) { const h = sha256(tok); if (nsSet.has(h) && !devices.retired(h)) return h; } // a set lookup of the hash (see authenticate)
    return null;
  }
  /** CalDAV with HTTP Basic: a device credential or the setup key as the password also works (looked up by hash). */
  async function basicSecret(req) {
    for (const tok of basicCredentials(req)) {
      const e = await store.lookupSecret(tok);
      if (e && e.kind === "setup" && nsSet.has(e.ns)) return e.ns;
      const a = e && (e.kind === "device" || e.kind === "device-removed") ? devices.auth(e, clientIpOf()) : null;
      if (a && a.ns && !(a.proofKey && tsec.policy !== "off")) return a.ns; // a credential bound to a device key needs its proof (5h): no Basic downgrade
    }
    return null;
  }
  const clientIpOf = () => { const c = requestContext.getStore(); return c ? c.ip : null; };
  /** The bearer token of a request ("" without one): what a device proof binds (src/transport-sec.js). */
  const bearerOf = req => { const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || ""); return m ? m[1] : ""; };
  /** Record on the request which credential signed it in (tagRecoverySecrets): every secret the request creates is then
   *  revoked with that device or phrase sign-in. Called by every route that authenticates a library credential and can
   *  create secrets (/v1, the public API /api/v1). */
  function noteCredential(auth) {
    const c = requestContext.getStore(); if (!c || !auth || auth.removed) return;
    if (accessWatch) accessWatch.noteLibrary(c, auth); // who reads the library (src/access-watch.js)
    if (auth.via === "recovery") c.viaRecovery = auth.ns;
    if (auth.via === "device") { c.viaDevice = auth.ns + ":" + auth.deviceId; c.deviceId = auth.deviceId; } // push subscriptions too
    if (auth.kind === "full") c.lib = auth.ns; // a space creator's member token
  }
  /** authenticate, then the device proof rule: a refused proof answers like a missing token (null), never as the credential. */
  async function authenticateProven(req) {
    const a = await authenticate(req);
    if (!a || a.removed) return a;
    try { tsec.checkProof(req, a, bearerOf(req)); return a; } catch (e) { return null; }
  }
  /** Bearer auth: full tokens (constant-time over every configured token) or capture-only tokens. */
  async function authenticate(req) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
    if (!m) return null;
    // a configured token: its sha256 looked up in the set of configured namespaces (package o-scale: a node with many
    // libraries no longer compares against every one; timing can only tell about the hash, never the token itself)
    const presented = sha256(m[1]);
    if (nsSet.has(presented) && !devices.retired(presented)) return { ns: presented, kind: "full" }; // a retired configured token (a setup-key rotation) no longer signs in
    const e = await store.lookupSecret(m[1]);
    // per-device credentials (src/devices.js): a live device acts as the library's own token, a removed one gets device_removed
    if (e && (e.kind === "device" || e.kind === "device-removed")) return devices.auth(e, clientIpOf());
    if (e && e.kind === "setup" && nsSet.has(e.ns)) return { ns: e.ns, kind: "full", via: "setup" }; // the rotated setup key (admin)
    if (e && e.kind === "capture" && nsSet.has(e.ns)) return { ns: e.ns, kind: "capture", id: e.id };
    // wave 9: in-app API tokens with scopes (read / write / capture), optional project limits and an expiry
    if (e && e.kind === "api" && nsSet.has(e.ns)) {
      if (e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime()) return null;
      publicApi.touch(e.ns, e.id); // last use, shown in Settings and the admin page (at most one write a minute)
      return { ns: e.ns, kind: "api", id: e.id, scopes: Array.isArray(e.scopes) ? e.scopes : [], projects: Array.isArray(e.projects) ? e.projects : [] };
    }
    // wave G (FULL-ANYTYPE 103): the sign-in token a recovery phrase derives acts as the library's own token while that token is configured
    if (e && e.kind === "recovery" && nsSet.has(e.ns)) return { ns: e.ns, kind: "full", via: "recovery" };
    if (e && e.kind === "member" && spaces) return spaces.authMember(e); // a shared space's member (src/spaces.js); never in nsSet
    return null;
  }
  /* ---- API token scopes (wave 9, Vikunja-style API tokens) ----
     library: with read, the whole library at once (GET /v1/data, POST /v1/delta), which read alone does not give.
     read: GET/HEAD of tasks, projects, areas, sections, search, pages, attachments, link previews, Unsplash search
     (fetch-ics stays with full tokens).
     write: everything else on those (and PUT /v1/data, which also needs read). capture: POST /v1/capture (write includes it).
     Token management, secret URLs, capture tokens and integrations stay with the server-config (full) tokens.
     A token limited to projects sees and changes only those projects and their tasks (capture still lands in the Inbox). */
  const API_SCOPES = ["read", "write", "capture", "library"].concat(PUBLIC_API_SCOPES); // tasks:read … webhooks:manage: the public API's scopes (src/int-api.js)
  const LIMITED_OK = new Set(["tasks", "projects", "search", "capture"]);
  function checkScope(auth, M, seg) {
    if (auth.kind !== "api") return;
    const has = s => auth.scopes.includes(s);
    const top = seg[0] || "";
    const deny = msg => { throw new HttpError(403, msg || "this API token is not allowed to do that"); };
    if (auth.projects.length && !LIMITED_OK.has(top)) deny("this API token is limited to some projects: it can use /v1/tasks, /v1/projects, /v1/search and /v1/capture only");
    if (top === "capture" && M === "POST" && seg.length === 1) { if (!has("capture") && !has("write")) deny("this API token has no capture permission"); return; }
    // delta sync (POST /v1/delta) needs read like the snapshot; pushing entries needs write too (checked by the route)
    // the whole library at once (the snapshot and delta sync) is a permission of its own: docs/ASSUMED-BREACH.md stage 2
    if ((top === "delta" || top === "data") && has("read") && !has("library")) deny("this API token can't copy the whole library: that needs the `library` permission");
    if (top === "delta") { if (!has("read")) deny("syncing the library needs the read permission"); return; }
    const readish = ["contexts", "import", "tasks", "projects", "areas", "sections", "people", "search", "pages", "attachments", "data", "link-preview", "unsplash", "convert", "publish", "models"]; // publish: listing needs read; publishing, updating, unpublishing need write
    if (!readish.includes(top)) deny("API tokens can't manage tokens, secret addresses or integrations; use the server's own token");
    const write = !(M === "GET" || M === "HEAD") && !(top === "unsplash" && seg[1] === "download") && top !== "convert"; // converting stores nothing: read is enough
    if (!has("read") && (!write || top === "data")) deny("this API token has no read permission");
    if (write && !has("write")) deny("this API token has no write permission");
  }
  /** The audit log's actor for an authenticated request: a device id, a token id or a namespace prefix, never a secret. */
  function actorOf(auth) {
    const n = String(auth.ns || "").slice(0, 12);
    if (auth.via === "device") return "device:" + auth.deviceId;
    if (auth.kind === "full") return (auth.via === "setup" ? "setup:" : auth.via === "recovery" ? "recovery:" : "token:") + n;
    if (auth.kind === "member") return "member:" + (auth.memberId || "?");
    return auth.kind + ":" + (auth.id || n);
  }
  /** Path-secret auth (calendar, MCP, broker). The owning token must still be configured. */
  async function secretNs(secret, kind) {
    const e = await store.lookupSecret(secret);
    return e && e.kind === kind && nsSet.has(e.ns) ? e.ns : null;
  }
  /** The namespace a secret address of this kind names. A client past the failed-sign-in limit gets 429; an unknown
   *  secret counts as one more failure for the client and gets 404. */
  async function pathSecretNs(secret, kind, ip) {
    if (authFails.over(ip)) throw new HttpError(429, "too many requests");
    const ns = await secretNs(secret, kind);
    if (!ns) { authFails.hit(ip); throw new HttpError(404, "not found"); }
    return ns;
  }
  return { basicCredentials, basicToken, basicSecret, clientIpOf, bearerOf, noteCredential, authenticateProven, authenticate, API_SCOPES, checkScope, actorOf, secretNs, pathSecretNs };
}

module.exports = { createAuth };
