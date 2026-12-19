"use strict";
/**
 * Process-wide failure policy for the long-running server processes (src/server.js: node, witness, proxy, control).
 *
 *   uncaughtException  → one structured "fatal" log line (scrubbed like every other, src/log.js), then exit 1. After a
 *                        synchronous throw nobody caught the process state is unknown (a lock half taken, a write half
 *                        done), so it does not keep serving; the supervisor (systemd Restart=, Docker restart policy,
 *                        Kubernetes) starts a clean one. process.on("exit") handlers still run (the data-dir lock is released).
 *   unhandledRejection → logged with its stack and the process keeps serving. A promise nobody awaited is a bug to fix
 *                        (the log line says where), but it does not leave shared state half-changed the way a throw out of
 *                        a callback does, and one stray rejection must not take every library offline.
 *
 * Without these, Node prints an unstructured stack to stderr (no request id, nothing the log pipeline or the metrics'
 * error counter sees) and exits on either. Tests: test/process-guard.test.js.
 */

const describe = e => {
  if (e instanceof Error) return { err: String(e.message), name: e.name, stack: String(e.stack || "").split("\n").slice(0, 12).join("\n") };
  return { err: String(e) };
};

/**
 * Install the policy on proc (process by default). logger: {error}; exit(code): how to leave (process.exit by default).
 * Idempotent per proc. Returns a function that removes the handlers (tests).
 */
function installProcessGuard({ logger, proc = process, exit = code => proc.exit(code) } = {}) {
  if (proc.__trellisGuard) return proc.__trellisGuard;
  const log = (msg, fields) => {
    try { logger.error(msg, fields); } catch (e) { try { process.stderr.write(`trellis-sync: ${msg}: ${fields && fields.err}\n`); } catch (e2) { /* nowhere to write */ } }
  };
  let exiting = false;
  const onException = (e, origin) => {
    log("fatal: uncaught exception; exiting so the supervisor restarts the server", Object.assign({ origin: origin || "uncaughtException" }, describe(e)));
    if (exiting) return; exiting = true;
    // one turn of the event loop for the log line to be handed to stdout, then out (nothing else is scheduled first)
    setImmediate(() => exit(1));
  };
  const onRejection = reason => { log("unhandled promise rejection (a bug: a promise nobody awaited or caught)", describe(reason)); };
  proc.on("uncaughtException", onException);
  proc.on("unhandledRejection", onRejection);
  const remove = () => { proc.removeListener("uncaughtException", onException); proc.removeListener("unhandledRejection", onRejection); delete proc.__trellisGuard; };
  proc.__trellisGuard = remove;
  return remove;
}

module.exports = { installProcessGuard };
