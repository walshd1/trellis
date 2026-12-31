"use strict";
/**
 * The standby's side of warm-standby replication (package n-ha; src/ha.js has the overview; docs/OPERATIONS.md "High
 * availability (warm standby)"). It pulls the primary's replica API (TRELLIS_SYNC_REPLICA_FROM, Bearer
 * TRELLIS_SYNC_REPLICA_TOKEN): a full resync from the manifest first, then the change feed (long poll), and every
 * reconcileMs (default 30 minutes) the manifest again as a check.
 *
 * Every file is fetched whole, its bytes checked against the X-Trellis-Sha256 the primary sent (a mismatch is refused and
 * nothing is written), and written atomically (a temporary file, fsynced, renamed over the target); removed files are
 * deleted. Paths are checked with ha-feed.js safeRel / resolveInside before anything is written or deleted: relative,
 * normalised, inside DATA_DIR, never through a symlink, never the lock file, temporary files or the standby's own state.
 * The position is kept in DATA_DIR/_replica.json {instance, seq, epoch, lastOk, from (host only)}.
 *
 * Consistency: each file is whole, but an operation that writes several files (a sync that writes data.json and the delta
 * log, a device added to the registry and the secrets file) can be seen half-applied on the standby for a moment, and after
 * a failover the standby holds what had arrived (the recovery point). Devices merge and re-push after a failover (the
 * promoted standby starts a new epoch in every delta log), which closes that gap for synced data.
 *
 * The first resync of a data directory that already holds files but has no _replica.json moves them aside into
 * DATA_DIR/_before-standby-<UTC time>/ (never deleted: an old primary re-seeded as a standby keeps its own copy for a manual
 * look). A primary whose epoch is lower than the standby's own is not followed (onAlert "primary_epoch_lower").
 *
 * Parsers (also fuzz targets, scripts/fuzz): parseChanges(obj) and parseManifestHeader / parseManifestEntry(obj) validate
 * the primary's answers and throw on anything unexpected; readNdjson(stream, onLine, {maxLine}) splits a byte stream.
 *
 * API: createPuller({dataDir, from, token, logger, fetch, reconcileMs, ownEpoch(), setEpoch(e), onAlert(code, fields),
 * maxFileBytes}) → {start(), stop() → Promise, status(), resyncNow() → Promise}. Tests: test/ha.test.js.
 */
const { dropTrailingSlash } = require("./http-util");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const HAF = require("./ha-feed");
const { safeJsonParse } = require("./security");
const { optionalLog } = require("./log");

const REPLICA_FILE = "_replica.json";
const INSTANCE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SHA_RE = /^[a-f0-9]{64}$/;
const MAX_CHANGES = 1000;
const isCount = n => Number.isSafeInteger(n) && n >= 0;
const bad = what => Object.assign(new Error("the primary sent an invalid " + what), { code: "bad_answer" });

/** Validate a changes answer → {epoch, instance, seq, resync} | {epoch, instance, seq, changes, more}; throws otherwise. */
function parseChanges(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw bad("change list");
  if (!isCount(o.epoch) || typeof o.instance !== "string" || !INSTANCE_RE.test(o.instance) || !isCount(o.seq)) throw bad("change list header");
  const head = { epoch: o.epoch, instance: o.instance, seq: o.seq };
  if (o.resync === true) return Object.assign(head, { resync: true });
  if (!Array.isArray(o.changes) || o.changes.length > MAX_CHANGES) throw bad("change list");
  let last = -1;
  const changes = o.changes.map(c => {
    if (!c || typeof c !== "object" || !isCount(c.seq) || c.seq <= last || c.seq > o.seq) throw bad("change");
    last = c.seq;
    const rel = HAF.safeRel(c.path); if (!rel) throw bad("path");
    if (c.deleted === true) return { seq: c.seq, path: rel, deleted: true };
    if (c.dir === true) return { seq: c.seq, path: rel, dir: true };
    if (typeof c.sha256 !== "string" || !SHA_RE.test(c.sha256) || !isCount(c.size)) throw bad("change");
    return { seq: c.seq, path: rel, sha256: c.sha256, size: c.size };
  });
  return Object.assign(head, { changes, more: o.more === true });
}
/** Validate the manifest's first line → {epoch, instance, seq}. */
function parseManifestHeader(o) {
  if (!o || typeof o !== "object" || Array.isArray(o) || !isCount(o.epoch) || typeof o.instance !== "string" || !INSTANCE_RE.test(o.instance) || !isCount(o.seq)) throw bad("manifest header");
  return { epoch: o.epoch, instance: o.instance, seq: o.seq };
}
/** Validate one manifest line → {path, sha256, size} | {end: true, count}. */
function parseManifestEntry(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw bad("manifest line");
  if (o.end === true) { if (!isCount(o.count)) throw bad("manifest end"); return { end: true, count: o.count }; }
  const rel = HAF.safeRel(o.path);
  if (!rel || typeof o.sha256 !== "string" || !SHA_RE.test(o.sha256) || !isCount(o.size)) throw bad("manifest line");
  return { path: rel, sha256: o.sha256, size: o.size };
}
/** Split a web ReadableStream (or async iterable of byte chunks) into lines; onLine(text) for each non-empty one. A line
 * longer than maxLine bytes throws. */
async function readNdjson(stream, onLine, { maxLine = 8192 } = {}) {
  const dec = new TextDecoder("utf-8", { fatal: true });
  let buf = "";
  for await (const chunk of stream) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) await onLine(line); }
    if (buf.length > maxLine) throw bad("manifest line (too long)");
  }
  buf += dec.decode();
  if (buf.trim()) await onLine(buf);
}

/** The standby's puller (see the header). */
function createPuller({ dataDir, from, token, logger = null, fetch: fetchImpl = null, reconcileMs = 30 * 60 * 1000, ownEpoch = () => 0, setEpoch = () => {}, onAlert = () => {}, maxFileBytes = 0 }) {
  const doFetch = fetchImpl || globalThis.fetch;
  const base = dropTrailingSlash(String(from || ""));
  const maxBytes = maxFileBytes > 0 ? maxFileBytes : 512 * 1024 * 1024;
  const id = crypto.randomBytes(6).toString("base64url");
  const log = optionalLog(logger);
  let state = readState();
  let stopped = false, running = false, loop = null, ctl = null; // stopped: stop() was called; running: the loop is on
  const st = { following: false, headSeq: null, appliedSeq: state ? state.seq : null, epoch: state ? state.epoch : null, lastOk: state ? state.lastOk : null, lastError: null, caughtUpAt: null, pollStartedAt: null, resyncs: 0, files: 0, deletes: 0, refused: 0, alert: null };
  let lastReconcile = Date.now();

  function readState() { try { const j = safeJsonParse(fs.readFileSync(path.join(dataDir, REPLICA_FILE), "utf8")); return j && typeof j === "object" && INSTANCE_RE.test(String(j.instance || "")) && isCount(j.seq) ? j : null; } catch (e) { return null; } }
  async function saveState(s) {
    state = s;
    const f = path.join(dataDir, REPLICA_FILE), tmp = `${f}.${process.pid}.tmp`;
    const fh = await fsp.open(tmp, "w", 0o600);
    try { await fh.writeFile(JSON.stringify(Object.assign({}, s, { from: hostOf(base) }))); await fh.sync(); } finally { await fh.close(); }
    await fsp.rename(tmp, f);
  }
  const hostOf = u => { try { return new URL(u).host; } catch (e) { return null; } };
  /** A GET to the primary's replica API → the Response (not ok: throws with .status). */
  async function get(sub, timeoutMs = 60000) {
    ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs); if (t.unref) t.unref();
    let r;
    try { r = await doFetch(base + "/v1/replica/" + sub, { headers: { Authorization: "Bearer " + token, Accept: "application/json", "X-Trellis-Standby": id }, signal: ctl.signal, cache: "no-store" }); }
    catch (e) { clearTimeout(t); throw Object.assign(new Error("the primary is unreachable"), { code: "unreachable", status: 0 }); }
    clearTimeout(t);
    if (!r.ok) { let j = null; try { j = await r.json(); } catch (e) { /* no JSON body: the status names the error */ } throw Object.assign(new Error((j && typeof j.error === "string" ? j.error.slice(0, 200) : "HTTP " + r.status)), { status: r.status, code: j && j.code }); }
    return r;
  }
  /** Refuse a primary whose epoch is below this standby's own; learn a higher one. → whether to go on. */
  function epochOk(e) {
    const own = ownEpoch();
    if (e < own) { if (st.alert !== "primary_epoch_lower") onAlert("primary_epoch_lower", { primaryEpoch: e, ownEpoch: own }); st.alert = "primary_epoch_lower"; st.following = false; return false; }
    if (st.alert === "primary_epoch_lower") st.alert = null;
    if (e > own) setEpoch(e);
    st.epoch = e; return true;
  }
  /** Fetch one file and write it in place after the sha256 check → "written" | "gone". */
  async function pull(rel) {
    const abs = HAF.resolveInside(dataDir, rel, true); if (!abs) throw Object.assign(new Error("unsafe path refused"), { code: "bad_path" });
    let r;
    try { r = await get("file?path=" + encodeURIComponent(rel)); } catch (e) { if (e.status === 404) return "gone"; throw e; }
    const want = String(r.headers.get("x-trellis-sha256") || "");
    const len = Number(r.headers.get("content-length"));
    if (Number.isFinite(len) && len > maxBytes) { await r.body.cancel().catch(() => {}); throw Object.assign(new Error("file too large"), { code: "too_large" }); }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) throw Object.assign(new Error("file too large"), { code: "too_large" });
    const got = crypto.createHash("sha256").update(buf).digest("hex");
    if (!SHA_RE.test(want) || got !== want) { st.refused++; throw Object.assign(new Error("checksum mismatch: " + rel + " was not written"), { code: "sha_mismatch" }); }
    await fsp.mkdir(path.dirname(abs), { recursive: true, mode: 0o700 });
    if (HAF.resolveInside(dataDir, rel, true) !== abs) throw Object.assign(new Error("unsafe path refused"), { code: "bad_path" }); // a symlink planted meanwhile
    try { const cur = await fsp.lstat(abs); if (cur.isDirectory()) await fsp.rm(abs, { recursive: true, force: true }); } catch (e) { /* new */ }
    const tmp = `${abs}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const fh = await fsp.open(tmp, "w", 0o600);
    try { await fh.writeFile(buf); await fh.sync(); } finally { await fh.close(); }
    await fsp.rename(tmp, abs);
    st.files++;
    return "written";
  }
  /** Delete a file or folder the primary removed (after the path checks). */
  async function remove(rel) {
    const abs = HAF.resolveInside(dataDir, rel); if (!abs) return; // missing already, or unsafe: nothing to do
    await fsp.rm(abs, { recursive: true, force: true }); st.deletes++;
  }
  /** Full resync from the manifest (see the header). */
  async function resync() {
    const r = await get("manifest", 10 * 60 * 1000);
    let header = null; const remote = new Map(); let end = null;
    await readNdjson(r.body, line => {
      let o; try { o = safeJsonParse(line, { maxDepth: 4 }); } catch (e) { throw bad("manifest line"); }
      if (!header) { header = parseManifestHeader(o); return; }
      if (end) throw bad("manifest (data after the end)");
      const x = parseManifestEntry(o);
      if (x.end) end = x; else { if (remote.size >= 5000000) throw bad("manifest (too many files)"); remote.set(x.path, x); }
    });
    if (!header || !end || end.count !== remote.size) throw bad("manifest (cut short)");
    if (!epochOk(header.epoch)) return false;
    if (!state) await seedAside();
    const local = new Map();
    for (const f of await HAF.listFiles(dataDir)) local.set(f.rel, f);
    for (const [rel, x] of remote) {
      if (stopped) return false;
      const l = local.get(rel);
      if (l && l.st.size === x.size) { try { if ((await HAF.hashFile(l.abs)).sha256 === x.sha256) continue; } catch (e) { /* re-fetch */ } }
      await pull(rel);
    }
    for (const rel of local.keys()) if (!remote.has(rel)) await remove(rel);
    st.resyncs++; lastReconcile = Date.now();
    await saveState({ instance: header.instance, seq: header.seq, epoch: header.epoch, lastOk: new Date().toISOString() });
    st.appliedSeq = header.seq; st.lastOk = state.lastOk;
    log("info", "replica resync done", { files: remote.size, seq: header.seq });
    return true;
  }
  /** First seeding of a data directory with files of its own: move them into _before-standby-<time>/. */
  async function seedAside() {
    const mine = await HAF.listFiles(dataDir);
    if (!mine.length) return;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const aside = path.join(dataDir, "_before-standby-" + stamp);
    await fsp.mkdir(aside, { recursive: true, mode: 0o700 });
    const tops = new Set(mine.map(f => f.rel.split("/")[0]));
    for (const t of tops) await fsp.rename(path.join(dataDir, t), path.join(aside, t));
    log("warn", "this data directory held files of its own: they were moved aside before the first copy from the primary", { folder: path.basename(aside), entries: tops.size });
    onAlert("seeded_aside", { folder: path.basename(aside) });
  }
  /** One round of the change feed (long poll) → applied. */
  async function follow() {
    st.pollStartedAt = Date.now();
    const r = await get(`changes?since=${state.seq}&instance=${encodeURIComponent(state.instance)}&wait=25`, 40000);
    let j; try { j = safeJsonParse(await r.text(), { maxDepth: 6 }); } catch (e) { throw bad("change list"); }
    const c = parseChanges(j);
    st.pollStartedAt = null;
    if (!epochOk(c.epoch)) return;
    if (c.resync) { log("info", "the primary asks for a resync", { instance: c.instance === state.instance ? "same" : "new" }); await resync(); return; }
    st.headSeq = c.seq;
    // the newest entry per path wins (a file written ten times is fetched once)
    // (re-inserted, so the order stays the feed's: a folder removed before a newer write inside it is applied first)
    const last = new Map(); for (const ch of c.changes) { last.delete(ch.path); last.set(ch.path, ch); }
    for (const ch of last.values()) {
      if (stopped) return;
      if (ch.deleted) await remove(ch.path);
      else if (ch.dir) { const abs = HAF.resolveInside(dataDir, ch.path, true); if (abs) await fsp.mkdir(abs, { recursive: true, mode: 0o700 }); }
      else await pull(ch.path);
    }
    await saveState({ instance: c.instance, seq: c.seq, epoch: c.epoch, lastOk: new Date().toISOString() });
    st.appliedSeq = c.seq; st.lastOk = state.lastOk; st.following = true; st.lastError = null;
    if (!c.more) st.caughtUpAt = Date.now();
  }
  async function run() {
    let backoff = 1000;
    while (!stopped) {
      try {
        if (!state || Date.now() - lastReconcile > reconcileMs) { const ok = await resync(); if (!ok && !stopped) { await sleep(30000); continue; } st.following = true; st.caughtUpAt = Date.now(); }
        else await follow();
        backoff = 1000;
        if (st.alert === "primary_epoch_lower") await sleep(30000);
      } catch (e) {
        if (stopped) break;
        st.pollStartedAt = null; st.following = false;
        st.lastError = { code: e.code || "error", message: String(e.message).slice(0, 200), at: new Date().toISOString() };
        if (e.code === "fenced" || e.code === "standby") { if (st.alert !== "primary_unavailable") onAlert("primary_unavailable", { code: e.code }); st.alert = "primary_unavailable"; }
        log("warn", "replication round failed", { code: e.code || "error", status: e.status || 0 });
        await sleep(backoff); backoff = Math.min(backoff * 2, 30000);
      }
    }
  }
  let wakeSleep = null;
  const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); wakeSleep = () => { clearTimeout(t); r(); }; });
  return {
    start() { if (running) return; running = true; stopped = false; loop = run(); },
    async stop() { stopped = true; running = false; try { if (ctl) ctl.abort(); } catch (e) { /* already aborted */ } if (wakeSleep) wakeSleep(); try { await loop; } catch (e) { /* stopping: the loop logs its own failures */ } },
    resyncNow: () => resync(),
    /** Lag and state for the admin page / an admin's /v1/health. */
    status() {
      const now = Date.now();
      const lagChanges = st.headSeq != null && st.appliedSeq != null ? Math.max(0, st.headSeq - st.appliedSeq) : null;
      const live = st.following && lagChanges === 0 && st.pollStartedAt && now - st.pollStartedAt < 30000;
      const lagSeconds = live ? 0 : st.caughtUpAt ? Math.round((now - st.caughtUpAt) / 1000) : null;
      return { from: hostOf(base), following: st.following, epoch: st.epoch, appliedSeq: st.appliedSeq, headSeq: st.headSeq, lagChanges, lagSeconds, lastOk: st.lastOk, lastError: st.lastError, resyncs: st.resyncs, files: st.files, deletes: st.deletes, refused: st.refused, alert: st.alert };
    },
  };
}

module.exports = { createPuller, parseChanges, parseManifestHeader, parseManifestEntry, readNdjson };
