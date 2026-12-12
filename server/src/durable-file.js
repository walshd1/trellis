"use strict";
/**
 * Reading and writing the small state files of the data directory (the administrator accounts _admin.json, the hosted
 * accounts key _saas.key, the HA epoch and fence file _epoch.json, the retired configured tokens _setup.json, billing.json,
 * the control node's map, moves and shared limits, _transport.json, _untied-tokens.json, the witness's lease). Node
 * built-ins only.
 *
 * Writing: a temporary file next to the target (mode 0600), fsynced, renamed over it, then the folder fsynced so the
 * rename itself is on disk (where the platform can fsync a folder). A crash leaves the old file or the new one, never a
 * half-written one.
 *
 * Reading fails closed: only "the file does not exist" (ENOENT) gives the caller's default. Any other read error, a parse
 * error or a value the caller's check refuses throws a StateFileError (code "state_damaged") that names the file and the
 * kind of fault, never its content. Before throwing, a copy of the damaged file is kept beside it as
 * <name>.damaged-<time>; the file itself stays in place, so the server keeps refusing (it does not start again with empty
 * state) until an operator restores it (docs/OPERATIONS.md "Damaged state files").
 *
 * API: writeDurable(file, text), writeState(file, text), readState(file, {missing, parse, valid}),
 * readStateAsync(file, opts), StateFileError. Tests: test/state-file.test.js, test/n-ha-witness.test.js,
 * test/o-cluster-breaker.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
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

/** Write a state file: its folder made (mode 0700) when missing, then writeDurable. */
function writeState(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeDurable(file, text);
}

/** The error a damaged or unreadable state file raises (code "state_damaged"; file, reason and kept name it). */
class StateFileError extends Error {
  constructor(file, reason, kept) {
    super(`state file ${file} cannot be used (${reason})${kept ? `; a copy is kept at ${kept}` : ""}. The server will not continue with empty state in its place: restore the file from a backup (docs/OPERATIONS.md "Damaged state files")`);
    this.name = "StateFileError"; this.code = "state_damaged"; this.file = file; this.reason = reason; this.kept = kept || null;
  }
}

const keptOnce = new Map(); // file → "size:mtime" of the copy last kept (a fault seen on every request is copied once)
/** Keep a copy of a damaged file beside it (<name>.damaged-<time>, mode 0600) → the copy's path, or null. */
function keepCopy(file) {
  try {
    const st = fs.statSync(file); if (!st.isFile()) return null;
    const sig = `${st.size}:${st.mtimeMs}`; if (keptOnce.has(file) && keptOnce.get(file).sig === sig) return keptOnce.get(file).kept;
    const kept = `${file}.damaged-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    fs.copyFileSync(file, kept, fs.constants.COPYFILE_EXCL); try { fs.chmodSync(kept, 0o600); } catch (e) { /* best effort */ }
    keptOnce.set(file, { sig, kept }); return kept;
  } catch (e) { return null; } // unreadable or no room: the error below still names the file
}

const missingOf = opts => (typeof opts.missing === "function" ? opts.missing() : opts.missing === undefined ? null : opts.missing);
/** The value of a state file's text (opts.parse, then opts.valid), or a StateFileError. */
function decode(file, text, opts) {
  let v;
  try { v = (opts.parse || JSON.parse)(text); } catch (e) { return new StateFileError(file, "not readable as stored", keepCopy(file)); }
  if (opts.valid && !opts.valid(v)) return new StateFileError(file, "unexpected content", keepCopy(file));
  return { v };
}
/** The error for a failed read (anything but ENOENT): the error code only. */
const readFault = (file, e) => new StateFileError(file, `read failed: ${(e && e.code) || "error"}`, e && (e.code === "EISDIR" || e.code === "EACCES" || e.code === "EPERM") ? null : keepCopy(file));

/**
 * Read a state file (see the header). opts: {missing (the value, or a function giving it, when the file does not
 * exist; default null), parse(text) → value (default JSON.parse; throws for a damaged file), valid(value) → false for a
 * damaged file}. → the value, or missing. Throws StateFileError.
 */
function readState(file, opts = {}) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { if (e && e.code === "ENOENT") return missingOf(opts); throw readFault(file, e); }
  const r = decode(file, text, opts); if (r instanceof Error) throw r; return r.v;
}
/** readState, reading without blocking (for request paths). */
async function readStateAsync(file, opts = {}) {
  let text;
  try { text = await fsp.readFile(file, "utf8"); } catch (e) { if (e && e.code === "ENOENT") return missingOf(opts); throw readFault(file, e); }
  const r = decode(file, text, opts); if (r instanceof Error) throw r; return r.v;
}

module.exports = { writeDurable, writeState, readState, readStateAsync, StateFileError };
