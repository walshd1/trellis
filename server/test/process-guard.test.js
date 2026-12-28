"use strict";
/* The process-wide failure policy (src/process-guard.js, installed by src/server.js for the node, witness, proxy and control).

   PG-01  an uncaught exception is logged as one structured error record (scrubbed) and the process exits 1, so the supervisor
          restarts it; exit handlers still run
   PG-02  an unhandled rejection is logged with its stack and the process keeps serving
   PG-03  installing twice is a no-op; the returned function removes the handlers; a logger that throws never hides the exit */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { installProcessGuard } = require("../src/process-guard");

const GUARD = JSON.stringify(path.join(__dirname, "..", "src", "process-guard.js"));
const LOG = JSON.stringify(path.join(__dirname, "..", "src", "log.js"));
const run = code => spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 20000 });

test("PG-01 uncaught exception: one structured fatal record, exit handlers run, exit code 1", () => {
  const r = run(`
    const logger = require(${LOG}).createLogger("info", undefined, { secrets: ["super-secret-token-value-123"] });
    require(${GUARD}).installProcessGuard({ logger });
    process.on("exit", c => process.stdout.write(JSON.stringify({ exitHandler: c }) + "\\n"));
    setInterval(() => {}, 1000); // a live server: something keeps the loop alive
    setTimeout(() => { throw new Error("boom with super-secret-token-value-123"); }, 5);
  `);
  assert.equal(r.status, 1, r.stderr);
  const lines = r.stdout.trim().split("\n").map(l => JSON.parse(l));
  const fatal = lines.find(l => l.level === "error");
  assert.ok(fatal, r.stdout);
  assert.match(fatal.msg, /uncaught exception/);
  assert.equal(fatal.origin, "uncaughtException");
  assert.match(fatal.err, /boom with <redacted>/, "scrubbed like every log line");
  assert.match(fatal.stack, /Error: boom/);
  assert.ok(!r.stdout.includes("super-secret-token-value-123"));
  assert.deepEqual(lines[lines.length - 1], { exitHandler: 1 }, "exit handlers (the data-dir lock release) still run");
});

test("PG-02 unhandled rejection: logged with its stack, the process keeps serving", () => {
  const r = run(`
    const logger = require(${LOG}).createLogger("info");
    require(${GUARD}).installProcessGuard({ logger });
    Promise.reject(new Error("nobody awaited me"));
    setTimeout(() => { process.stdout.write(JSON.stringify({ stillHere: true }) + "\\n"); process.exit(0); }, 50);
  `);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split("\n").map(l => JSON.parse(l));
  const rec = lines.find(l => l.level === "error");
  assert.match(rec.msg, /unhandled promise rejection/);
  assert.equal(rec.err, "nobody awaited me");
  assert.match(rec.stack, /nobody awaited me/);
  assert.deepEqual(lines[lines.length - 1], { stillHere: true });
});

test("PG-03 idempotent install, removable, a throwing logger still exits", async () => {
  const proc = new EventEmitter(); const exits = []; const logs = [];
  const remove = installProcessGuard({ logger: { error: (m, f) => logs.push([m, f]) }, proc, exit: c => exits.push(c) });
  assert.equal(installProcessGuard({ logger: { error() {} }, proc, exit() {} }), remove, "a second install returns the first");
  assert.equal(proc.listenerCount("uncaughtException"), 1); assert.equal(proc.listenerCount("unhandledRejection"), 1);
  proc.emit("unhandledRejection", "a plain string");
  assert.deepEqual(logs[0][1], { err: "a plain string" });
  assert.deepEqual(exits, []);
  proc.emit("uncaughtException", new TypeError("x"), "uncaughtException");
  await new Promise(r => setImmediate(r));
  assert.deepEqual(exits, [1]);
  remove();
  assert.equal(proc.listenerCount("uncaughtException"), 0); assert.equal(proc.listenerCount("unhandledRejection"), 0);
  const proc2 = new EventEmitter(); const exits2 = [];
  installProcessGuard({ logger: { error() { throw new Error("log sink broken"); } }, proc: proc2, exit: c => exits2.push(c) });
  proc2.emit("uncaughtException", new Error("y"));
  await new Promise(r => setImmediate(r));
  assert.deepEqual(exits2, [1], "the exit does not depend on the log line");
});
