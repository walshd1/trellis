"use strict";
/**
 * /v1, the sync and REST API (clean code audit SRV-02 step 5, moved unchanged out of createApp in src/app.js). v1(req, res,
 * url, auth) runs after the request stage "v1" (src/request-stages.js) has signed the caller in. Its checks come first and
 * keep their order: the signalling relay (full tokens only), capture-only tokens (POST /v1/capture only), the role gate of
 * shared spaces, the API token scope, then the inbound gate's second stage (src/inbound.js prepare: the route, its query
 * and body). Then the handler registry (src/route-handlers.js): the handler the families of src/handlers/ (and
 * src/event-stream.js) registered for the gate's entry of the request. ctx carries the server's parts (src/compose.js),
 * sign-in (src/auth.js) and the handler registry.
 *
 * Loaded by: src/app.js. Tests: server/test/refusal-order.test.js (the order of the checks), rest.test.js,
 * inbound-routes.test.js, space-authz.test.js and the HTTP suite.
 */
const { dropTrailingSlash, readJson, send, parseQuery, HttpError } = require("./http-util");

function createV1(ctx) {
  const { routes, signal, gate, spaces, checkScope } = ctx;
  /* ---------------- REST: /v1 ---------------- */
  async function v1(req, res, url, auth) {
    const p = dropTrailingSlash(url.pathname) || "/";
    const seg = p.split("/").slice(2); // after "v1"
    const q = parseQuery(url);
    const M = req.method;
    const ns = auth.ns;

    // direct sync's signalling relay (src/signal.js; off: 404): full tokens only (members meet the role gate's 403)
    if (seg[0] === "signal" && seg.length === 1 && auth.kind !== "member") { if (!signal) throw new HttpError(404, "not found"); await gate.prepare(req); return signal.route(req, res, { M, auth, q, readJson, send }); }
    if (auth.kind === "capture" && !(seg[0] === "capture" && seg.length === 1 && M === "POST")) throw new HttpError(403, "capture-only token: accepted on POST /v1/capture only");
    if (auth.kind === "member") await spaces.authorize(auth, M, seg); // default-deny role gate of shared spaces (src/space-authz.js)
    checkScope(auth, M, seg);
    // the inbound gate's second stage for /v1 (src/inbound.js prepare): after authentication, the role gate and the scope
    // check, before any handler: a route no entry describes is refused (404 / 405), a JSON body is read and checked here
    await gate.prepare(req);
    const lim = auth.kind === "api" && auth.projects.length ? new Set(auth.projects) : null; // project-limited API token
    // the handler registry (src/route-handlers.js; SRV-01): the gate's entry for this request, after every check above
    { const h = routes.get(req.inbound && req.inbound.entry); if (h) return h(req, res, { url, seg, M, ns, q, auth, lim, params: req.inbound.params }); }
    throw new HttpError(404, "not found"); // an entry no family serves (route-handlers.js unserved(): none but the relay above)
  }

  return { v1 };
}

module.exports = { createV1 };
