"use strict";
/**
 * The library's secrets over /v1 (clean code audit SRV-02 step 4, moved unchanged out of v1 in src/app.js): in-app API
 * tokens (/v1/api-tokens), recovery-phrase sign-in (/v1/recovery), capture-only tokens (/v1/capture-tokens), the secret
 * URLs of the calendar feed, MCP connector, broker and e-mail capture (/v1/calendar-feed, mcp-url, broker-url, email-in)
 * and named MCP secrets (/v1/mcp-keys). They run after v1's checks: the role gate refuses members and checkScope refuses
 * API tokens on these routes (src/auth.js), so only the library's own credentials reach them. Secrets are stored hashed
 * (src/store.js createSecret); creating and revoking one is audited through the store's secret hooks (src/security.js).
 * handlers maps each gate entry the file serves to its handler; v1 reaches them through the handler registry
 * (src/route-handlers.js; clean code audit SRV-01).
 *
 * Loaded by: src/app.js (the handler registry). Tests: server/test/public-api.test.js, recovery-signin.test.js, mcp-keys.test.js,
 * inert-capture.test.js, refusal-order.test.js, token-request.test.js and the HTTP suite.
 */
const { sha256 } = require("../store");
const { SCOPES: PUBLIC_API_SCOPES } = require("../int-api"); // named in the API token refusal
const { SCOPES: MCP_SCOPES } = require("../mcp");
const { readJson, send, HttpError } = require("../http-util");
const { byMethod } = require("../route-handlers");

/**
 * The project limits and the expiry of a new API token or MCP secret (both routes take the same fields) → {projects,
 * expiresAt}: projects a list of at most 100 project ids; expiresAt an ISO date from `expiresAt` or `expiresInDays`
 * (1-3650), never in the past; neither sent: in defaultDays days (0 = never); either sent as null: never. Throws HttpError 400 with the field's message. Tests: test/token-request.test.js.
 */
function parseTokenLimits(body, nowMs, defaultDays = 0) {
  const projects = [...new Set(Array.isArray(body.projects) ? body.projects : [])];
  if (projects.some(x => typeof x !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(x)) || projects.length > 100) throw new HttpError(400, "`projects` must be a list of project ids");
  const said = body.expiresAt !== undefined || body.expiresInDays !== undefined;
  let expiresAt = !said && defaultDays > 0 ? new Date(nowMs + defaultDays * 864e5).toISOString() : null;
  if (body.expiresAt != null && body.expiresAt !== "") { const t = Date.parse(body.expiresAt); if (!Number.isFinite(t)) throw new HttpError(400, "`expiresAt` must be a date"); expiresAt = new Date(t).toISOString(); }
  else if (body.expiresInDays != null) { const d = Number(body.expiresInDays); if (!(d > 0 && d <= 3650)) throw new HttpError(400, "`expiresInDays` must be 1-3650"); expiresAt = new Date(nowMs + d * 864e5).toISOString(); }
  if (expiresAt && Date.parse(expiresAt) <= nowMs) throw new HttpError(400, "the expiry date is in the past");
  return { projects, expiresAt };
}

/** deps: {config, store, devices, eventStream, nsSet, clock, publicBase(req), API_SCOPES} → {handlers: {gate entry id: fn(req, res, {seg, M, ns, auth, …})}}. */
function createSecrets({ config, store, devices, eventStream, nsSet, clock, publicBase, API_SCOPES }) {
  // ---- in-app API tokens (wave 9): named, scoped (read / write / capture), optional project limits and expiry ----
  /** POST /v1/api-tokens: a new token, shown once. */
  async function createApiToken(req, res, { ns }) {
    const body = await readJson(req, config.maxJsonBody);
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
    if (!label) throw new HttpError(400, "send a `label` (a name for the token)");
    const scopes = [...new Set(Array.isArray(body.scopes) ? body.scopes : [])];
    if (!scopes.length || scopes.some(s => !API_SCOPES.includes(s))) throw new HttpError(400, "`scopes` must list one or more of read, write, capture, library (or the /api/v1 scopes: " + PUBLIC_API_SCOPES.join(", ") + ")");
    const { projects, expiresAt } = parseTokenLimits(body, clock().getTime(), config.tokenDays);
    const { secret, entry } = await store.createSecret(ns, "api", { label, prefix: "tapi_", max: 50, extra: { scopes, projects, expiresAt } });
    return send(res, 201, { id: entry.id, token: secret, label: entry.label, scopes, projects, expiresAt, createdAt: entry.createdAt });
  }
  /** GET /v1/api-tokens: the API tokens and the capture-only ones. */
  async function listApiTokens(req, res, { ns }) {
    const api = await store.listSecrets(ns, "api"); const cap = await store.listSecrets(ns, "capture");
    return send(res, 200, { tokens: api.map(t => Object.assign({ kind: "api" }, t)).concat(cap.map(t => Object.assign({ kind: "capture", scopes: ["capture"], projects: [], expiresAt: null }, t))) });
  }
  /** DELETE /v1/api-tokens/:id: an API token or a capture-only one. */
  async function revokeApiToken(req, res, { ns, seg }) {
    const n = (await store.revokeSecret(ns, "api", seg[1])) + (await store.revokeSecret(ns, "capture", seg[1]));
    if (!n) throw new HttpError(404, "token not found");
    return send(res, 200, { ok: true });
  }

  // ---- recovery-phrase sign-in (wave G, FULL-ANYTYPE 103; docs/SECURITY-MODEL.md "Recovery phrase as the account"): the
  //      device registers the token its 12 words derive (HKDF, never the words or the sync key); a new device that types
  //      the words derives it again and signs in with it. One per library; the library's own token (or that sign-in) only.
  //      Revoke semantics: DELETE (the library's token, or a device signed in with the words revoking itself) removes the
  //      sign-in, every secret created through it (tagRecoverySecrets) and its open event streams at once; a device
  //      signed in with the words may NOT register or replace a sign-in token (403): only the library's own token can,
  //      so a revoked device can't re-register itself. Replacing the token (a changed phrase) drops the same things.
  /** Every /v1/recovery route is for the library's own sign-ins; then it is handler's. */
  const ownSignInOnly = handler => async (req, res, c) => {
    if (c.auth.kind !== "full") throw new HttpError(403, "only the library's own token manages phrase sign-in");
    return handler(req, res, c);
  };
  /** Drop what the old sign-in left: secrets made through it and event streams it opened. Returns how many secrets. */
  const dropOldSignIn = async ns => { eventStream.endVia(ns, "recovery"); return store.revokeViaRecovery(ns); };
  /** GET /v1/recovery. devices: the devices the words added (src/devices.js addedByWords), which turning phrase sign-in off removes too. */
  async function showRecovery(req, res, { ns, auth }) {
    const l = await store.listSecrets(ns, "recovery");
    return send(res, 200, { set: l.length > 0, createdAt: l.length ? l[0].createdAt : null, via: auth.via || "token", devices: await devices.addedByWords(ns, auth) }, { "Cache-Control": "no-store" });
  }
  /** PUT /v1/recovery: register or replace the sign-in token. */
  async function setRecovery(req, res, { ns, auth }) {
    if (auth.via === "recovery") throw new HttpError(403, "a device signed in with the recovery phrase can't register a sign-in token; use the library's own token", { code: "recovery_self" });
    const body = await readJson(req, 4096); const tok = body && body.token;
    if (typeof tok !== "string" || !/^trp_[A-Za-z0-9_-]{43}$/.test(tok)) throw new HttpError(400, "`token` must be the sign-in token a recovery phrase derives (trp_ + 43 characters)");
    if (nsSet.has(sha256(tok))) throw new HttpError(409, "that token is in use");
    const mine = (await store.lookupSecret(tok)); if (mine && mine.ns === ns && mine.kind === "recovery") return send(res, 200, { ok: true, createdAt: mine.createdAt }); // already registered
    const had = (await store.listSecrets(ns, "recovery")).length;
    const { entry } = await store.createSecret(ns, "recovery", { replace: true, secret: tok, label: "Recovery phrase sign-in" });
    const dropped = had ? await dropOldSignIn(ns) : 0;
    return send(res, 201, { ok: true, createdAt: entry.createdAt, replaced: had > 0, dropped });
  }
  /** DELETE /v1/recovery: turn phrase sign-in off. */
  async function removeRecovery(req, res, { ns, auth }) {
    const removed = await store.revokeSecret(ns, "recovery"); const dropped = await dropOldSignIn(ns); const gone = await devices.removeAddedByWords(ns, auth);
    return send(res, 200, { ok: true, removed, dropped, devices: gone });
  }

  // ---- capture-only tokens ----
  /** POST /v1/capture-tokens: a new one, shown once. */
  async function createCaptureToken(req, res, { ns }) {
    const body = await readJson(req, config.maxJsonBody);
    const { secret, entry } = await store.createSecret(ns, "capture", { label: body.label, prefix: "tcap_", max: 20 });
    return send(res, 201, { id: entry.id, token: secret, label: entry.label, createdAt: entry.createdAt });
  }
  /** GET /v1/capture-tokens. */
  const listCaptureTokens = async (req, res, { ns }) => send(res, 200, { tokens: await store.listSecrets(ns, "capture") });
  /** DELETE /v1/capture-tokens/:id. */
  async function revokeCaptureToken(req, res, { ns, seg }) {
    const n = await store.revokeSecret(ns, "capture", seg[1]);
    if (!n) throw new HttpError(404, "capture token not found");
    return send(res, 200, { ok: true });
  }

  // ---- secret URLs: calendar feed, MCP connector, OmniProject broker ----
  const SECRET_URLS = {
    "calendar-feed": { kind: "calendar", prefix: "tcal_", url: (b, s) => `${b}/calendar/${s}.ics` },
    "mcp-url": { kind: "mcp", prefix: "tmcp_", url: (b, s) => `${b}/mcp/${s}` },
    "broker-url": { kind: "broker", prefix: "tbrk_", url: (b, s) => `${b}/broker/${s}` },
    "email-in": { kind: "email", prefix: "tmail_", url: (b, s) => `${b}/v1/email-in/${s}` },
  };
  /** /v1/:secretUrl, one of the names above: handler gets its row as d. */
  const secretUrl = handler => async (req, res, { seg, ns }) => {
    if (!Object.hasOwn(SECRET_URLS, seg[0])) throw new HttpError(404, "not found");
    return handler({ req, res, ns, d: SECRET_URLS[seg[0]] });
  };
  /** GET: when it was made (never the address itself). */
  const showSecretUrl = secretUrl(async ({ res, ns, d }) => { const l = await store.listSecrets(ns, d.kind); return send(res, 200, { [d.kind]: l.length ? { createdAt: l[0].createdAt, id: l[0].id } : null }); });
  /** POST: a new address, in place of the old one; shown once. */
  const newSecretUrl = secretUrl(async ({ req, res, ns, d }) => {
    const { secret, entry } = await store.createSecret(ns, d.kind, { replace: true, prefix: d.prefix });
    const full = d.url(publicBase(req), secret);
    return send(res, 201, { [d.kind]: { url: full, path: new URL(full).pathname, createdAt: entry.createdAt } });
  });
  /** DELETE: the address stops working. */
  const revokeSecretUrl = secretUrl(async ({ res, ns, d }) => { const n = await store.revokeSecret(ns, d.kind); return send(res, 200, { ok: true, revoked: n }); });

  // ---- named MCP secrets (src/mcp.js; server/README.md "MCP connector"): sent as "Authorization: Bearer" to the fixed /mcp. Each has a
  //      name, scopes (read, capture, write; read only unless asked), an optional project limit and expiry, and only
  //      with pathForm: true also works in the older /mcp/<secret> address. Full tokens only (checkScope refuses API
  //      tokens, the role gate refuses members); creating and revoking one is audited (auditSecrets). ----
  /** POST /v1/mcp-keys: a new secret, shown once. */
  async function createMcpKey(req, res, { ns }) {
    const body = await readJson(req, config.maxJsonBody);
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
    if (!name) throw new HttpError(400, "send a `name` for the MCP secret");
    const scopes = body.scopes === undefined ? ["read"] : [...new Set(Array.isArray(body.scopes) ? body.scopes : [])];
    if (!scopes.length || scopes.some(x => !MCP_SCOPES.includes(x))) throw new HttpError(400, "`scopes` must list one or more of " + MCP_SCOPES.join(", "));
    const { projects, expiresAt } = parseTokenLimits(body, clock().getTime(), config.tokenDays);
    const pathForm = body.pathForm === true;
    const { secret, entry } = await store.createSecret(ns, "mcpkey", { label: name, prefix: "tmcp_", max: 20, extra: { scopes, projects, expiresAt, pathForm } });
    const base = publicBase(req);
    return send(res, 201, Object.assign({ id: entry.id, name: entry.label, token: secret, scopes, projects, expiresAt, pathForm, createdAt: entry.createdAt, url: base + "/mcp" }, pathForm ? { pathUrl: `${base}/mcp/${secret}` } : {}), { "Cache-Control": "no-store" });
  }
  /** GET /v1/mcp-keys: the named secrets, and when the older connector address was made. */
  async function listMcpKeys(req, res, { ns }) {
    await store.loadSecrets();
    const keys = store.secretsOf(ns, "mcpkey").map(([, e]) => ({ id: e.id, name: e.label, scopes: e.scopes || ["read"], projects: e.projects || [], expiresAt: e.expiresAt || null, pathForm: e.pathForm === true, createdAt: e.createdAt })).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
    const legacy = await store.listSecrets(ns, "mcp");
    return send(res, 200, { keys, connectorUrl: legacy.length ? { id: legacy[0].id, createdAt: legacy[0].createdAt, scopes: MCP_SCOPES } : null });
  }
  /** DELETE /v1/mcp-keys/:id. */
  async function revokeMcpKey(req, res, { ns, seg }) {
    const n = await store.revokeSecret(ns, "mcpkey", seg[1]);
    if (!n) throw new HttpError(404, "MCP secret not found");
    return send(res, 200, { ok: true });
  }

  /* One handler for each of the family's gate entries (src/route-handlers.js; clean code audit SRV-01). */
  const handlers = {
    "GET POST /v1/api-tokens": byMethod({ GET: listApiTokens, POST: createApiToken }, 404, "not found"), "DELETE /v1/api-tokens/:id": revokeApiToken,
    "GET PUT DELETE /v1/recovery": ownSignInOnly(byMethod({ GET: showRecovery, PUT: setRecovery, DELETE: removeRecovery }, 405, "method not allowed")),
    "GET POST /v1/capture-tokens": byMethod({ GET: listCaptureTokens, POST: createCaptureToken }, 404, "not found"), "DELETE /v1/capture-tokens/:id": revokeCaptureToken,
    "GET POST DELETE /v1/:secretUrl": byMethod({ GET: showSecretUrl, POST: newSecretUrl, DELETE: revokeSecretUrl }, 405, "method not allowed"),
    "GET POST /v1/mcp-keys": byMethod({ GET: listMcpKeys, POST: createMcpKey }, 404, "not found"), "DELETE /v1/mcp-keys/:id": revokeMcpKey,
  };
  return { handlers };
}

module.exports = { createSecrets, parseTokenLimits };
