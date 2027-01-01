"use strict";
/**
 * The server's append-only, hash-chained audit log (package l-auth; server/README.md "Audit log"; docs/SECURITY-MODEL.md
 * §4 "Unaccountable token changes" and "Audit log tampering"). Node built-ins only.
 *
 * DATA_DIR/_audit.log holds one JSON object per line (file mode 0600): seq (1, 2, 3 … across files), t (ISO time), event
 * (the action, e.g. "admin.signin", "secret.create", "device.remove"), actor (who: "admin:<id>", "device:<id>",
 * "token:<ns prefix>", "setup:<ns prefix>", "api:<id>", "cli"; never a secret), ip (coarse: IPv4 /24, IPv6 /48), ua (120
 * characters), result ("ok" or "fail"), target and the event's own fields, then prev (the h of the line before, 64 zeros
 * for the very first) and h = SHA-256 hex of prev + "\n" + the line's JSON without h. Every string passes the log scrubber
 * (src/log.js scrub, with the configured tokens), so a secret a caller passed by mistake is masked before it is written.
 *
 * Rotation: past auditMaxBytes the file becomes _audit.log.1 (.1 → .2 …), auditKeep older files kept; the chain goes on
 * across files (the first line of a new file names the last line of the previous one). DATA_DIR/_audit.head keeps the
 * newest {seq, h}, so lines cut from the end are noticed too. Lines written before this format (no h) at the start of
 * the oldest file are counted as "legacy" and not checked; an unchained line after a chained one is an error.
 *
 * verify(dataDir) → {ok, entries, legacy, files, anchored, errors: [{file, line, problem}]}: recomputes every hash, checks
 * prev links and seq, and the head file. `trellis-sync-server audit verify [--data-dir DIR]` prints it (exit 1 on a
 * problem); the admin page and GET /admin/api/audit/verify show it; the backup tool runs it on a backup's copy.
 *
 * API: createAudit(config, logger, {clock}) → audit(event, fields) (t comes from clock, the app's own clock) (fields.result / fields.target / fields.actor optional; the
 * request's actor and address come from requestContext), verify(dataDir), read(dataDir, filter), auditFiles(dataDir),
 * main(argv, env) (the command line), stats() → {writeFailures}. A write that fails never fails the caller; it logs
 * "audit write failed" at error level (code and place only) and counts. Tests: test/audit-log.test.js.
 *
 * The append is synchronous on purpose: reading the head, chaining and appending in one step keeps the chain in order
 * inside one process (no two events can take the same prev). Audit events are few, so the blocking cost is small.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { requestContext, coarseIp, safeJsonParse } = require("./security");
const { scrub } = require("./log");
const HAF = require("./ha-feed"); // replication change feed (package n-ha)
const { writeState } = require("./durable-file"); // temporary file 0600, fsynced, renamed over it (SRV-05)

const FILE = "_audit.log", HEAD = "_audit.head";
const GENESIS = "0".repeat(64);
const lineHash = (prev, body) => crypto.createHash("sha256").update(prev + "\n" + body).digest("hex");

/** scrub every string of an audit record (a few levels deep), with the configured tokens as exact secrets. */
function scrubDeep(v, secrets, depth = 0) {
  if (typeof v === "string") return scrub(v, secrets);
  if (!v || typeof v !== "object" || depth > 4) return v;
  if (Array.isArray(v)) return v.map(x => scrubDeep(x, secrets, depth + 1));
  const o = {}; for (const [k, x] of Object.entries(v)) o[k] = scrubDeep(x, secrets, depth + 1); return o;
}
/** The last complete line of a file (its last 64 kB read), or null. */
function lastLine(file) {
  let fd; try { fd = fs.openSync(file, "r"); } catch (e) { return null; }
  try {
    const size = fs.fstatSync(fd).size; if (!size) return null;
    const n = Math.min(size, 65536); const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, size - n);
    const lines = buf.toString("utf8").split("\n").filter(l => l.trim()); return lines.length ? lines[lines.length - 1] : null;
  } finally { fs.closeSync(fd); }
}
/** The audit files of dataDir, oldest first: _audit.log.N … _audit.log.1, _audit.log (those that exist). */
function auditFiles(dataDir) {
  let names = []; try { names = fs.readdirSync(dataDir); } catch (e) { return []; }
  const rotated = names.map(n => /^_audit\.log\.(\d+)$/.exec(n)).filter(Boolean).map(m => Number(m[1])).sort((a, b) => b - a).map(i => `${FILE}.${i}`);
  return rotated.concat(names.includes(FILE) ? [FILE] : []);
}
const parse = l => { try { return safeJsonParse(l); } catch (e) { return null; } };

let writeFailures = 0; // audit records that could not be written to the file, in this process (stats())
/** {writeFailures}: the counter behind trellis_audit_write_failures_total. */
const stats = () => ({ writeFailures });

/**
 * The audit writer. config: {dataDir, auditMaxBytes (default 10 MB, 0 = no cap), auditKeep (default 5), tokens (masked)}.
 * Returns audit(event, fields) → the written record.
 */
function createAudit(config, logger, { clock = () => new Date() } = {}) {
  const dir = config.dataDir, file = path.join(dir, FILE), headFile = path.join(dir, HEAD);
  const maxBytes = config.auditMaxBytes == null ? 10 * 1024 * 1024 : config.auditMaxBytes, keep = config.auditKeep == null ? 5 : config.auditKeep;
  const secrets = config.allowInsecureDev ? [] : (config.tokens || []).filter(s => typeof s === "string" && s.length >= 8);
  /** Move _audit.log to .1 (.1 → .2 …), keeping `keep` older files. */
  function rotate() {
    try { fs.rmSync(`${file}.${keep}`, { force: true }); } catch (e) { /* ignore */ }
    for (let i = keep - 1; i >= 1; i--) { try { fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`); } catch (e) { /* no such file */ } }
    try { if (keep > 0) fs.renameSync(file, `${file}.1`); else fs.rmSync(file, { force: true }); } catch (e) { /* nothing to rotate */ }
    for (let i = keep + 1; i <= keep + 20; i++) { try { fs.rmSync(`${file}.${i}`, { force: true }); } catch (e) { /* none */ } } // a lowered keep
    for (let i = 1; i <= keep + 20; i++) (fs.existsSync(`${file}.${i}`) ? HAF.noteWrite : HAF.noteDelete)(`${file}.${i}`);
    HAF.noteDelete(file);
  }
  /** Where the chain stands: the newest chained line of the live file, else of .1, else the head file, else the start. */
  function tip() {
    for (const f of [file, `${file}.1`]) { const o = parse(lastLine(f) || ""); if (o && typeof o.h === "string") return { seq: Number(o.seq) || 0, h: o.h }; }
    const hd = parse((() => { try { return fs.readFileSync(headFile, "utf8"); } catch (e) { return ""; } })());
    return hd && typeof hd.h === "string" ? { seq: Number(hd.seq) || 0, h: hd.h } : { seq: 0, h: GENESIS };
  }
  return function audit(event, fields = {}) {
    const ctx = requestContext.getStore() || {};
    const f = Object.assign({}, fields);
    const actor = f.actor || ctx.actor || (ctx.ip ? "anonymous" : "server"); delete f.actor;
    const result = f.result || "ok"; delete f.result;
    if (f.ns) f.ns = String(f.ns).slice(0, 12); // a namespace is sha256(token): a prefix only
    const base = Object.assign({ t: clock().toISOString(), event, actor }, ctx.ip ? { ip: coarseIp(ctx.ip) || "local" } : {}, ctx.ua ? { ua: String(ctx.ua).slice(0, 120) } : {}, { result }, f);
    const clean = scrubDeep(base, secrets);
    let rec = clean, place = "folder";
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      place = "chain"; let at = tip();
      rec = Object.assign({ seq: at.seq + 1 }, clean, { prev: at.h });
      let text = JSON.stringify(Object.assign({}, rec, { h: lineHash(at.h, JSON.stringify(rec)) })) + "\n";
      if (maxBytes > 0) { // audit events are rare: a stat per line is cheap and right with several writers (the server, the CLI)
        let size = 0; try { size = fs.statSync(file).size; } catch (e) { size = 0; }
        if (size > 0 && size + Buffer.byteLength(text) > maxBytes) {
          place = "rotate"; rotate();
          // with keep 0 the previous file is gone: the head file carries the chain on
          if (keep === 0) { try { writeState(headFile, JSON.stringify({ seq: at.seq, h: at.h })); } catch (e) { /* best effort */ } }
          at = tip(); rec = Object.assign({ seq: at.seq + 1 }, clean, { prev: at.h });
          text = JSON.stringify(Object.assign({}, rec, { h: lineHash(at.h, JSON.stringify(rec)) })) + "\n";
        }
      }
      place = "append"; fs.appendFileSync(file, text, { mode: 0o600 });
      rec = safeJsonParse(text);
      place = "head"; writeState(headFile, JSON.stringify({ seq: rec.seq, h: rec.h }));
      HAF.noteWrite(file); HAF.noteWrite(headFile);
    } catch (e) {
      // the request never fails for it, but the fault is visible: an error line (code and place, never the record) and
      // the counter trellis_audit_write_failures_total (src/node-metrics.js); the info line below still records the event
      writeFailures++;
      const f = { code: String((e && e.code) || "error").slice(0, 40), place, event: String(event).slice(0, 80) };
      try { if (logger) logger.error("audit write failed", f); else process.stderr.write(`audit write failed: ${f.code} at ${f.place}\n`); } catch (e2) { /* never fail the request */ }
    }
    try { if (logger) logger.info("audit", rec); } catch (e) { /* never fail the request */ }
    return rec;
  };
}

/** Where the chain of dataDir's audit log stands: {seq, h}, or null without one. */
function headOf(dataDir) {
  for (const f of [FILE, FILE + ".1"]) { const o = parse(lastLine(path.join(dataDir, f)) || ""); if (o && typeof o.h === "string") return { seq: Number(o.seq) || 0, h: o.h }; }
  return null;
}
/** What the log says about a hash noted elsewhere ({seq, h}; src/audit-anchor.js) → the problem, or "" when it is in the chain.
 *  seen: the hash found under that number, if any; first, last: the numbers the files hold. */
function anchorProblem(noted, seen, first, last) {
  if (seen) return seen === noted.h ? "" : `entry ${noted.seq} is not the one whose hash was noted: the log was rewritten`;
  if (last === null || noted.seq > last) return `the log ends before entry ${noted.seq}, whose hash was noted: entries were removed`;
  return noted.seq < first ? `entry ${noted.seq} is older than the files that are kept (from entry ${first}): use a newer hash` : `entry ${noted.seq} is missing`;
}

/** Check the chain of every audit file in dataDir (see the header). noted: a hash kept elsewhere, {seq, h}. */
function verify(dataDir, { noted = null } = {}) {
  const files = auditFiles(dataDir); const errors = [];
  let entries = 0, legacy = 0, last = null, anchored = null, first = null, seen = null;
  for (const name of files) {
    let text = ""; try { text = fs.readFileSync(path.join(dataDir, name), "utf8"); } catch (e) { errors.push({ file: name, line: 0, problem: "unreadable" }); continue; }
    const lines = text.split("\n"); if (lines[lines.length - 1] === "") lines.pop();
    lines.forEach((l, i) => {
      const at = { file: name, line: i + 1 };
      const o = parse(l);
      if (!o || typeof o !== "object") { errors.push(Object.assign(at, { problem: "not a JSON line" })); return; }
      if (typeof o.h !== "string") { if (last) errors.push(Object.assign(at, { problem: "a line without a hash after the chain started (inserted?)" })); else legacy++; return; }
      const h = o.h; delete o.h;
      if (lineHash(String(o.prev), JSON.stringify(o)) !== h) errors.push(Object.assign({}, at, { problem: "hash mismatch (line edited)" }));
      if (!last) anchored = o.prev === GENESIS ? "start" : "rotated";
      else {
        if (o.prev !== last.h) errors.push(Object.assign({}, at, { problem: "does not follow the line before (line deleted, inserted or moved)" }));
        if (Number(o.seq) !== last.seq + 1) errors.push(Object.assign({}, at, { problem: `sequence ${o.seq} after ${last.seq}` }));
      }
      last = { seq: Number(o.seq), h }; entries++;
      if (first === null) first = last.seq;
      if (noted && last.seq === noted.seq) seen = h;
    });
  }
  let head = null; try { head = safeJsonParse(fs.readFileSync(path.join(dataDir, HEAD), "utf8")); } catch (e) { head = null; }
  if (head && typeof head.h === "string") {
    if (!last) errors.push({ file: HEAD, line: 0, problem: "the head names entries but no audit file holds any (files removed)" });
    else if (head.h !== last.h || Number(head.seq) !== last.seq) errors.push({ file: HEAD, line: 0, problem: `the log ends at entry ${last.seq} but the head names entry ${head.seq} (lines removed at the end?)` });
  }
  const wrong = noted ? anchorProblem(noted, seen, first, last && last.seq) : "";
  if (wrong) errors.push({ file: "the noted hash", line: 0, problem: wrong });
  return { ok: errors.length === 0, entries, legacy, files, anchored, errors };
}

/**
 * Entries of the audit log, newest first. filter: {action (prefix of event), actor (substring), result, q (substring of
 * the line), since (ISO / ms), limit (default 200, at most 1000)}.
 */
function read(dataDir, filter = {}) {
  const limit = Math.min(1000, Math.max(1, Number(filter.limit) || 200)); const since = filter.since ? Date.parse(filter.since) || Number(filter.since) || 0 : 0;
  const out = [];
  for (const name of auditFiles(dataDir).reverse()) {
    let text = ""; try { text = fs.readFileSync(path.join(dataDir, name), "utf8"); } catch (e) { continue; }
    const lines = text.split("\n").filter(l => l.trim());
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
      const o = parse(lines[i]); if (!o) continue;
      if (filter.action && !String(o.event || "").startsWith(filter.action)) continue;
      if (filter.actor && !String(o.actor || "").includes(filter.actor)) continue;
      if (filter.result && o.result !== filter.result) continue;
      if (filter.q && !lines[i].toLowerCase().includes(String(filter.q).toLowerCase())) continue;
      if (since && Date.parse(o.t) < since) continue;
      out.push(o);
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** `trellis-sync-server audit verify [--data-dir DIR]` → exit code (0 intact, 1 a problem, 2 usage). */
function main(argv, env = process.env, out = console.log, err = console.error) {
  const args = argv.slice(1); const i = args.indexOf("--data-dir");
  const dataDir = path.resolve(i >= 0 ? args[i + 1] || "" : env.TRELLIS_SYNC_DATA_DIR || "./data");
  const j = args.indexOf("--head"), noted = j >= 0 ? /^(\d{1,15}):([0-9a-f]{64})$/i.exec(args[j + 1] || "") : null;
  if (args[0] !== "verify" || (j >= 0 && !noted)) { err("usage: trellis-sync-server audit verify [--data-dir DIR] [--head <seq>:<hash noted elsewhere>]"); return 2; }
  const r = verify(dataDir, { noted: noted && { seq: Number(noted[1]), h: noted[2].toLowerCase() } });
  out(`audit log in ${dataDir}: ${r.entries} chained entries in ${r.files.length} file(s)${r.legacy ? `, ${r.legacy} older unchained line(s) not checked` : ""}${r.anchored === "rotated" ? "; the oldest files were rotated away, the chain starts after them" : ""}`);
  for (const e of r.errors) err(`  ${e.file}${e.line ? ":" + e.line : ""}: ${e.problem}`);
  out(r.ok ? "OK: the chain is intact" : `FAILED: ${r.errors.length} problem(s)`);
  return r.ok ? 0 : 1;
}

module.exports = { createAudit, verify, headOf, read, auditFiles, main, stats, FILE, HEAD, GENESIS };
