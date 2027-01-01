"use strict";
/**
 * /v1/access: the secrets that open a library from outside, with how much each one read (src/access-watch.js;
 * docs/ASSUMED-BREACH.md). GET /v1/access → {secrets: [...], days}. Only a full sign-in of the library (the gate's scope and
 * role checks refuse API, capture and member tokens before this). Loaded by: src/app.js (the /v1 handler registry).
 * Tests: server/test/access-watch.test.js.
 */
const { send, HttpError } = require("../http-util");

/** deps: {accessWatch} → {handlers}. */
function createAccess({ accessWatch }) {
  const libraryOnly = auth => { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); };
  /** GET /v1/access. */
  async function list(req, res, { ns, auth }) { libraryOnly(auth); return send(res, 200, { secrets: await accessWatch.list(ns), days: 30 }, { "Cache-Control": "no-store" }); }
  return { handlers: { "GET /v1/access": list } };
}

module.exports = { createAccess };
