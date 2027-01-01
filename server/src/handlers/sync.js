"use strict";
/**
 * /v1 sync routes as a handler family (clean code audit SRV-01, moved unchanged out of v1 in src/v1.js): the whole
 * library snapshot (GET/HEAD/PUT /v1/data), delta sync (POST /v1/delta, src/delta.js), the shared spaces' live channel
 * (GET/POST /v1/live, src/live.js) and the shared spaces' routes (/v1/spaces and below, src/spaces.js). Each runs after
 * every check of v1 that comes before the handler registry (authentication, the device proof, the shared-space role
 * gate, the API token scope, the gate's second stage). The checks inside keep their order: the API token's read
 * permission for a whole-library PUT, the member's own node, the e2e space's signed batches, then the write.
 * The live channel and the spaces answer 404 when they are off, as v1 did.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/route-handlers.test.js
 * (RH-07), sync.test.js, delta*.test.js, live*.test.js, spaces*.test.js and the HTTP suite.
 */
const { readJson, send, HttpError } = require("../http-util");
const { noteFullCopy } = require("../access-watch");

/** deps: {config, service, spaces, live} → {handlers, trees}: handlers by gate id; trees: one handler for every entry under a path. */
function createSync({ config, service, spaces, live }) {
  /** GET/HEAD: the snapshot and its ETag (304 when If-None-Match names it); PUT: store a snapshot (src/service.js putData). */
  async function data(req, res, { M, ns, q, auth }) {
    if (M === "PUT" && auth.kind === "api" && !auth.scopes.includes("read")) throw new HttpError(403, "syncing the whole library needs the read and write permissions");
    if (M === "GET" || M === "HEAD") {
      const { snapshot, etag } = await service.getData(ns);
      const inm = req.headers["if-none-match"];
      if (inm && inm.split(",").map(s => s.trim().replace(/^W\//, "")).includes(etag)) return send(res, 304, null, { ETag: etag });
      if (M === "GET") noteFullCopy(); // the reading ledger (src/access-watch.js)
      return send(res, 200, snapshot, { ETag: etag, "Cache-Control": "no-store" });
    }
    if (M === "PUT") {
      if (auth.kind === "member" && typeof q.delta === "string") spaces.checkNode(auth, q.delta.split(":")[0]); // claims for own nodes only
      const body = await readJson(req, config.maxBody);
      if (auth.kind === "member") await spaces.checkSync(auth, "data", body); // step S8: an e2e space takes its members' own signed v4 snapshots only
      const r = await service.putData(ns, body, { hook: auth.kind === "api", ifMatch: req.headers["if-match"] || null, device: req.headers["x-trellis-device"] || null, deltaAck: typeof q.delta === "string" ? q.delta : null, deltaVector: typeof q.vector === "string" ? q.vector : null, deltaKey: typeof q.dk === "string" ? q.dk : null });
      const { etag, ...out } = r;
      return send(res, 200, out, { ETag: etag });
    }
    throw new HttpError(405, "method not allowed");
  }

  /** Delta sync (README "Delta sync"): the entries since a version vector, both ways. */
  async function delta(req, res, { M, ns, auth }) {
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    const body = await readJson(req, config.deltaMaxBody || 8 * 1024 * 1024);
    if (!body || !body.vector || !Object.keys(body.vector).length) noteFullCopy(); // "everything you have"
    const canWrite = auth.kind === "full" || (auth.kind === "api" && auth.scopes.includes("write")) || (auth.kind === "member" && spaces.canWrite(auth));
    if (auth.kind === "member") spaces.checkNode(auth, body && body.node); // a member speaks for its own nodes only
    if (auth.kind === "member") await spaces.checkSync(auth, "delta", body); // step S8: sealed v4 batches signed by the member's own kid in an e2e space
    return send(res, 200, await service.delta(ns, body, { canWrite, haves: auth.kind === "member", hook: auth.kind === "api", device: req.headers["x-trellis-device"] || null }), { "Cache-Control": "no-store" }); // R11-04: an API token's push runs the before-write hook
  }

  /** The shared spaces' live channel (viewers and up by the gate; off: 404). */
  function liveChannel(req, res, { M, auth, q }) {
    if (!live) throw new HttpError(404, "not found");
    return live.route(req, res, { M, auth, q, send });
  }

  /** The shared spaces (off: 404); src/spaces.js route answers its own 404 for a path it does not serve. */
  function sharedSpaces(req, res, { seg, M, auth, q }) {
    if (!spaces) throw new HttpError(404, "not found");
    return spaces.route(req, res, { seg, M, auth, readJson, send, q });
  }

  const handlers = { "GET PUT /v1/data": data, "POST /v1/delta": delta, "GET /v1/live": liveChannel, "POST /v1/live": liveChannel };
  return { handlers, trees: { "/v1/spaces": sharedSpaces } };
}

module.exports = { createSync };
