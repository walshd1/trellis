"use strict";
/**
 * /v1 service routes as a handler family (clean code audit SRV-01, moved unchanged out of v1 in src/v1.js): the
 * connections of the connect endpoint (/v1/connectors, src/connect.js manage), the speech models (/v1/models,
 * src/models.js), devices and setup keys (/v1/devices, /v1/setup-key, src/devices.js), the workspace integrations
 * (/v1/workspace, src/int-ws.js) and Google sign-in for them (/v1/oauth, src/oauth-google.js). Each is a tree: one
 * handler for every gate entry under its path, and the module answers its own 404. They run after every check of v1
 * that comes before the handler registry (authentication, the capture-only check, the shared-space role gate, the API
 * token scope, the gate's second stage); workspace and oauth then still need a full sync token (403), as before.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/route-handlers.test.js
 * (RH-08), connect.test.js, models*.test.js, devices*.test.js, int-ws*.test.js, oauth-google*.test.js.
 */
const { readJson, send, HttpError } = require("../http-util");

/** deps: {connect, models, devices, ws, oauthGoogle, clientIp, tsec, bearerOf, publicBase} → {handlers, trees}. */
function createServices({ connect, models, devices, ws, oauthGoogle, clientIp, tsec, bearerOf, publicBase }) {
  /** Connections of the connect endpoint (library token only). */
  const connectors = (req, res, { seg, M, ns, auth }) => connect.manage(req, res, { seg, M, ns, auth, readJson });
  /** Speech models: members are refused by the gate, capture tokens before it. */
  const speechModels = (req, res, { seg, M }) => models.route(req, res, { seg, M });
  /** Devices and setup keys (API tokens: refused by the scope check); proveKey checks a device's proof of its key. */
  const deviceRoutes = (req, res, { seg, M, ns, auth, q }) => devices.route(req, res, { seg, M, ns, auth, q, readJson, send, ip: clientIp(req), proveKey: (spki, keyId) => tsec.verifyProof(req, spki, keyId, bearerOf(req)) });
  /** The workspace integrations (a full sync token only). */
  function workspace(req, res, { seg, M, ns, auth }) { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return ws.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); }
  /** Google sign-in for the workspace integrations (a full sync token only). */
  function oauth(req, res, { seg, M, auth }) { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return oauthGoogle.route(req, res, { seg, M }); }
  return { handlers: {}, trees: { "/v1/connectors": connectors, "/v1/models": speechModels, "/v1/devices": deviceRoutes, "/v1/setup-key": deviceRoutes, "/v1/workspace": workspace, "/v1/oauth": oauth } };
}

module.exports = { createServices };
