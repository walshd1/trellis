"use strict";
/**
 * The destination side of a library move: per-namespace replication (package o-scale; docs/SCALING-PLAN.md §2 "Moving a
 * library"; src/cluster/node.js runs it). Node built-ins only.
 *
 * It follows the source node's replica API (src/ha.js) scoped to one namespace with the node token (?ns=<64 hex>): the
 * manifest of DATA_DIR/<ns>/ first (every file fetched whose sha256 differs, every local file the source lacks removed),
 * then the change feed (long poll), keeping only that namespace's paths. Every file is fetched whole, checked against the
 * X-Trellis-Sha256 the source sent (a mismatch is refused, nothing written) and written atomically (temporary file, fsync,
 * rename), then reported to this node's own change feed (its standby copies it too). Paths go through ha-feed.js safeRel /
 * resolveInside and must lie inside DATA_DIR/<ns>/: never a symlink, never outside.
 *
 * catchUp(seq) pulls until the source's feed position seq is applied (the position the source had when it froze the
 * namespace); verify() compares a fresh manifest with the local files and fixes any difference, so a move never relies on
 * the feed alone.
 *
 * API: createNsPuller({dataDir, from, token, ns}) → {start() → Promise (first copy done), status(), catchUp(seq),
 * verify() → {files, bytes, fetched, removed}, stop() → Promise}. Tests: test/cluster.test.js (O-CL-05), test/cluster-ops.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const HAF = require("../ha-feed");
const RP = require("../replica-pull");
const net = require("./net");

function createNsPuller({ dataDir, from, token, ns, maxFileBytes = 512 * 1024 * 1024 }) {
  if (!/^[a-f0-9]{64}$/.test(ns)) throw new Error("bad namespace");
  // The move handler resolves the trusted roster entry; validate again before constructing any request.
  const source = net.canonicalNodeBase(from);
  if (!source) throw Object.assign(new Error("invalid cluster source address"), { code: "bad_from" });
  const base = source + "/v1/replica/";
  const prefix = ns + "/";
  const st = { instance: null, seq: 0, headSeq: 0, copied: false, files: 0, bytes: 0, deletes: 0, lastError: null, lastOkAt: null };
  let stopped = false, loop = null;

  const inside = rel => typeof rel === "string" && rel.startsWith(prefix) && HAF.safeRel(rel);
  let poll = null; // the long poll in flight (aborted by catchUp)
  /** GET a file as raw bytes (request() decodes text, so this uses a raw read). → {buf, sha} | null (404). */
  function getBytes(rel) {
    return new Promise((resolve, reject) => {
      const u = new URL(base + "file?ns=" + ns + "&path=" + encodeURIComponent(rel));
      const mod = u.protocol === "https:" ? require("node:https") : require("node:http");
      const req = mod.request(u, { headers: { Authorization: "Bearer " + token, Accept: "application/octet-stream" }, agent: net.agentFor(u.origin), ca: u.protocol === "https:" ? net.clusterCa() : undefined }, res => {
        if (res.statusCode === 404) { res.resume(); resolve(null); return; }
        if (res.statusCode !== 200) { res.resume(); reject(Object.assign(new Error("file fetch answered " + res.statusCode), { code: "fetch" })); return; }
        const chunks = []; let size = 0;
        res.on("data", c => { size += c.length; if (size > maxFileBytes) { req.destroy(new Error("file too large")); return; } chunks.push(c); });
        res.on("end", () => resolve({ buf: Buffer.concat(chunks), sha: String(res.headers["x-trellis-sha256"] || "") }));
        res.on("error", reject);
      });
      const t = setTimeout(() => req.destroy(new Error("timed out")), 120000);
      req.on("error", e => { clearTimeout(t); reject(e); });
      req.on("close", () => clearTimeout(t));
      req.end();
    });
  }
  /** Copy one file: fetch, check, write atomically, report. → true when written. */
  async function copy(rel, wantSha) {
    if (!inside(rel)) throw Object.assign(new Error("path outside the namespace"), { code: "bad_path" });
    const got = await getBytes(rel);
    if (!got) return false;
    const sha = crypto.createHash("sha256").update(got.buf).digest("hex");
    if (sha !== got.sha) throw Object.assign(new Error("checksum mismatch for a copied file"), { code: "sha" });
    const abs = HAF.resolveInside(dataDir, rel, true);
    if (!abs) throw Object.assign(new Error("unsafe destination path"), { code: "bad_path" });
    await fsp.mkdir(path.dirname(abs), { recursive: true, mode: 0o700 });
    const again = HAF.resolveInside(dataDir, rel, true); if (again !== abs) throw Object.assign(new Error("unsafe destination path"), { code: "bad_path" });
    const tmp = `${abs}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const fh = await fsp.open(tmp, "w", 0o600);
    try { await fh.writeFile(got.buf); await fh.sync(); } finally { await fh.close(); }
    await fsp.rename(tmp, abs);
    HAF.noteWrite(abs);
    st.files++; st.bytes += got.buf.length;
    return true;
  }
  /** Remove a local file (or folder) the source no longer has. */
  async function remove(rel) {
    if (!inside(rel)) return;
    const abs = HAF.resolveInside(dataDir, rel);
    if (!abs) return;
    await fsp.rm(abs, { recursive: true, force: true });
    HAF.noteDelete(abs); st.deletes++;
  }
  /** The local files under the namespace as rel → sha256. */
  async function localFiles() {
    const out = new Map();
    for (const f of await HAF.listFiles(dataDir, ns)) { try { out.set(f.rel, (await HAF.hashFile(f.abs)).sha256); } catch (e) { /* gone */ } }
    return out;
  }
  /** Sync with a fresh manifest → {files, bytes, fetched, removed}; sets the feed position from its header. */
  async function syncManifest() {
    const entries = []; let header = null, end = null;
    const status = await net.readNdjson(base + "manifest?ns=" + ns, { token, timeoutMs: 600000 }, async o => {
      if (!header) { header = RP.parseManifestHeader(o); return; }
      const e = RP.parseManifestEntry(o);
      if (e.end) { end = e; return; }
      if (!e.path.startsWith(prefix)) throw Object.assign(new Error("manifest entry outside the namespace"), { code: "bad_path" });
      entries.push(e);
    });
    if (status !== 200) throw Object.assign(new Error("manifest answered " + status), { code: "manifest" });
    if (!header || !end || end.count !== entries.length) throw Object.assign(new Error("manifest incomplete"), { code: "manifest" });
    const local = await localFiles();
    let fetched = 0, removed = 0, bytes = 0;
    const want = new Set();
    for (const e of entries) {
      want.add(e.path); bytes += e.size;
      if (local.get(e.path) !== e.sha256) { if (await copy(e.path, e.sha256)) fetched++; }
    }
    for (const rel of local.keys()) if (!want.has(rel)) { await remove(rel); removed++; }
    st.instance = header.instance; st.seq = header.seq; st.headSeq = Math.max(st.headSeq, header.seq);
    return { files: entries.length, bytes, fetched, removed };
  }
  /** One changes request (wait seconds) → applied count; a resync answer takes the manifest again. */
  async function pullOnce(wait, signal) {
    const r = await net.request(base + `changes?ns=${ns}&since=${st.seq}&instance=${encodeURIComponent(st.instance || "")}&wait=${wait}`, { token, timeoutMs: (wait + 15) * 1000, signal });
    if (signal && signal.aborted) return 0;
    if (r.status !== 200 || !r.json) throw Object.assign(new Error("changes answered " + r.status), { code: "changes" });
    const c = RP.parseChanges(r.json);
    st.headSeq = Math.max(st.headSeq, c.seq);
    if (c.resync) { await syncManifest(); return 1; }
    let n = 0;
    for (const e of c.changes) {
      if (!e.path.startsWith(prefix)) continue;
      if (e.deleted) await remove(e.path); else if (!e.dir) await copy(e.path, e.sha256);
      n++;
    }
    st.seq = c.seq; st.lastOkAt = Date.now();
    return n;
  }
  return {
    ns,
    /** First copy (the manifest), then follow the feed in the background. */
    async start() {
      await syncManifest(); st.copied = true; st.lastOkAt = Date.now();
      loop = (async () => {
        while (!stopped) {
          poll = new AbortController();
          try { await pullOnce(10, poll.signal); st.lastError = null; }
          catch (e) { if (!stopped) { st.lastError = String(e.message).slice(0, 200); await new Promise(r => setTimeout(r, 500)); } }
        }
      })();
    },
    status: () => Object.assign({}, st, { lag: Math.max(0, st.headSeq - st.seq) }),
    /** Pull (no waiting) until the source's position seq is applied. */
    async catchUp(seq, deadline = Date.now() + 10000) {
      stopped = true; if (poll) poll.abort(); if (loop) await loop; // the background poll ends before this one starts
      while (st.seq < seq) {
        if (Date.now() > deadline) throw Object.assign(new Error("catch-up took too long"), { code: "timeout" });
        await pullOnce(0);
      }
    },
    verify: () => syncManifest(),
    async stop() { stopped = true; if (poll) poll.abort(); if (loop) await loop.catch(() => {}); },
  };
}

module.exports = { createNsPuller };
