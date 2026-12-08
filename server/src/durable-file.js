"use strict";
/**
 * One durable, atomic file write for the small state files that must survive a power cut as written (the HA epoch
 * src/ha.js _epoch.json, the witness's lease src/witness.js witness.json, the control node's map, moves and shared
 * limits src/cluster/control.js): a temporary file next to it (mode 0600), fsynced, renamed over it, then the folder
 * fsynced so the rename itself is on disk (where the platform can fsync a folder). Node built-ins only.
 * API: writeDurable(file, text). Tests: test/n-ha-witness.test.js, test/o-cluster-breaker.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/** Write text to file atomically and durably (see the header). */
function writeDurable(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  try { const d = fs.openSync(path.dirname(file), "r"); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch (e) { /* not every platform fsyncs folders */ }
}

module.exports = { writeDurable };
