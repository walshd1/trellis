"use strict";
/**
 * Graceful shutdown of an HTTP server component on SIGTERM / SIGINT (package o-ops; contract: "graceful shutdown on
 * SIGTERM"). The node uses it in src/server.js; the proxy and control can use the same helper.
 *
 * On the first signal: draining starts (readiness answers 503 "draining", so load balancers and Kubernetes take the
 * process out of rotation; every answer carries `Connection: close`), onDrain() runs (stop background jobs, HA timers),
 * the listener closes (no new connections; live-update streams end with a retry hint, see event-stream.js closeAll), idle
 * keep-alive connections are closed, and requests in flight (and the writes they make) get up to graceMs
 * (TRELLIS_SHUTDOWN_GRACE_MS, default 20000) to finish. Then onClosed() runs (release locks, flush traces) and the process
 * exits 0. Past the grace the remaining connections are cut, it is logged, and the exit is still 0 (the orchestrator asked
 * for the stop). A second signal while draining exits at once with code 1.
 *
 * API: createDrain({server, graceMs, logger, inFlight, onDrain, onClosed, exit}) → {start(signal) → Promise, draining()}.
 * graceFromEnv(env) → ms. Tests: server/test/o-drain.test.js (helper and a real server.js process).
 */

/** TRELLIS_SHUTDOWN_GRACE_MS as a number of ms (default 20000, at most 10 minutes). */
function graceFromEnv(env = process.env) {
  const n = Number(env.TRELLIS_SHUTDOWN_GRACE_MS);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 600000) : 20000;
}

/**
 * The drain controller for one server (see the header).
 * @param {{server: any, graceMs?: number, logger?: any, inFlight: () => number, onDrain?: () => any, onClosed?: () => any, exit?: (code: number) => void}} o
 */
function createDrain(o) {
  const graceMs = o.graceMs === undefined ? graceFromEnv() : o.graceMs;
  const exit = o.exit || (code => process.exit(code));
  const log = (lvl, msg, f) => { try { if (o.logger) o.logger[lvl](msg, f || {}); } catch (e) { /* never fail */ } };
  let draining = false, done = null;

  /** Begin draining (idempotent; a second call while draining exits 1 at once). → Promise of the exit. */
  function start(signal = "SIGTERM") {
    if (draining) { log("warn", "second signal while draining: exiting now", { signal }); exit(1); return done; }
    draining = true;
    const t0 = Date.now();
    log("info", "shutting down: draining", { signal, graceMs, inFlight: o.inFlight() });
    done = (async () => {
      try { if (o.onDrain) await o.onDrain(); } catch (e) { log("error", "while stopping background work", { err: String(e && e.message) }); }
      const closed = new Promise(r => { try { o.server.close(() => r()); } catch (e) { r(); } });
      if (o.server.closeIdleConnections) o.server.closeIdleConnections();
      const deadline = t0 + graceMs;
      // wait for in-flight requests (a keep-alive socket that turns idle after its last answer is closed too)
      while (o.inFlight() > 0 && Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 50));
        if (o.server.closeIdleConnections) o.server.closeIdleConnections();
      }
      const left = o.inFlight();
      if (left > 0) { log("warn", "shutdown grace over: cutting the remaining requests", { inFlight: left, graceMs }); if (o.server.closeAllConnections) o.server.closeAllConnections(); }
      await Promise.race([closed, new Promise(r => { const t = setTimeout(r, 1000); if (t.unref) t.unref(); })]);
      try { if (o.onClosed) await o.onClosed(); } catch (e) { log("error", "while releasing", { err: String(e && e.message) }); }
      log("info", "stopped", { ms: Date.now() - t0, cut: left });
      exit(0);
    })();
    return done;
  }
  return { start, draining: () => draining };
}

module.exports = { createDrain, graceFromEnv };
