#!/usr/bin/env node
"use strict";
/**
 * The container health check (package o-ops; server/Dockerfile HEALTHCHECK): the image has no shell or wget, so this
 * script asks the component itself. GET http://127.0.0.1:<PORT>/ready (TRELLIS_HEALTHCHECK_PATH overrides the path,
 * TRELLIS_HEALTHCHECK_PORT the port; the control node listens on 8788) with a 4 s timeout:
 *   200                         → healthy (exit 0)
 *   503 with role "standby"     → healthy: a warm standby is not ready by design, but it is alive and replicating
 *   anything else, or no answer → unhealthy (exit 1); a fenced or draining node is reported unhealthy.
 * Tests: server/test/o-healthcheck.test.js, deploy/test/container.test.js.
 */
const http = require("node:http");
const { safeJsonParse } = require("./security");

/** Decide from a /ready answer (status, parsed body or null) → 0 healthy / 1 unhealthy. */
function verdict(status, body) {
  if (status === 200) return 0;
  if (status === 503 && body && body.role === "standby" && body.reason === "standby") return 0;
  return 1;
}

/** Run the check against env → Promise<exit code>. */
function check(env = process.env) {
  const port = Number(env.TRELLIS_HEALTHCHECK_PORT || env.PORT || env.TRELLIS_SYNC_PORT || 8787);
  const p = String(env.TRELLIS_HEALTHCHECK_PATH || "/ready");
  return new Promise(resolve => {
    const req = http.get({ host: "127.0.0.1", port, path: p.startsWith("/") ? p : "/" + p, timeout: 4000, headers: { "User-Agent": "trellis-healthcheck" } }, res => {
      let b = ""; res.setEncoding("utf8");
      res.on("data", c => { if (b.length < 4096) b += c; });
      res.on("end", () => { let j = null; try { j = safeJsonParse(b); } catch (e) { j = null; } resolve(verdict(res.statusCode, j)); });
    });
    req.on("timeout", () => { req.destroy(); resolve(1); });
    req.on("error", () => resolve(1));
  });
}

if (require.main === module) check().then(code => process.exit(code));
module.exports = { check, verdict };
