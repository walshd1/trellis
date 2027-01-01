"use strict";
/**
 * /v1/access: the secrets that open a library from outside, and how to stop them (src/access-watch.js;
 * docs/ASSUMED-BREACH.md stages 1 to 3). Only a full sign-in of the library (the gate's scope and role checks refuse API,
 * capture and member tokens before this). Loaded by: src/app.js (the /v1 handler registry).
 *
 *   GET  /v1/access              {secrets: [{kind, id, name, createdAt, expiresAt, pausedAt, reads, last, n, b, f, nets}], days,
 *                                outgoingPaused}: what each one read in the last `days` days
 *   POST /v1/access/:kind/:id    {action: "pause" | "resume" | "revoke"}
 *   POST /v1/access/cut-off      {devices?: true}: every secret revoked and what the server sends out stopped; with devices,
 *                                every other device signed out too (not erased) → {revoked: {<kind>: n}, devices: n}
 *   POST /v1/access/outgoing     what the server sends out (integrations, webhooks) goes on again
 * Tests: server/test/access-watch.test.js.
 */
const { readJson, send, HttpError } = require("../http-util");

const NO_STORE = { "Cache-Control": "no-store" };

/** deps: {accessWatch, devices, config} → {handlers}. */
function createAccess({ accessWatch, devices, config }) {
  const library = run => async (req, res, ctx) => { if (ctx.auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return send(res, 200, await run(req, ctx), NO_STORE); };
  const list = library(async (req, { ns }) => ({ secrets: await accessWatch.list(ns), days: 30, outgoingPaused: await accessWatch.paused(ns) }));
  const act = library(async (req, { ns, params }) => {
    const { action } = await readJson(req, config.maxJsonBody);
    if (!(await accessWatch.act(ns, params.kind, params.id, action))) throw new HttpError(404, "no such secret");
    return { ok: true };
  });
  const cutOff = library(async (req, { ns, auth }) => {
    const all = (await readJson(req, config.maxJsonBody)).devices === true, by = { by: auth.deviceId ? "device:" + auth.deviceId : null, byName: await devices.actorName(ns, auth) };
    const r = await accessWatch.cutOff(ns, by);
    const others = all ? (await devices.entries(ns)).live.map(e => e.id).filter(id => id !== auth.deviceId) : [];
    return Object.assign({ ok: true, devices: others.length ? await devices.removeAllFor(ns, others, { byName: by.byName, wipe: false }) : 0 }, r);
  });
  const outgoing = library(async (req, { ns }) => { await accessWatch.resumeOut(ns); return { ok: true }; });
  return { handlers: { "GET /v1/access": list, "POST /v1/access/cut-off": cutOff, "POST /v1/access/outgoing": outgoing, "POST /v1/access/:kind/:id": act } };
}

module.exports = { createAccess };
