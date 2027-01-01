"use strict";
/**
 * A sync server node in a cluster (package o-scale; docs/SCALING-PLAN.md step 2; docs/OPERATIONS.md "Cluster";
 * docs/SECURITY-MODEL.md "Cluster"). On when TRELLIS_NODE_ID and TRELLIS_PROXY_NODE_TOKEN are set (src/config.js
 * clusterConfig); src/app.js builds it. Node built-ins only.
 *
 * Trust. A request carrying X-Trellis-Node-Token with the right token (constant time; over TLS, or plain http from a
 * loopback / private address unless TRELLIS_CLUSTER_ALLOW_HTTP=1: net.plainHttpOk) came from a routing proxy or the control
 * node: its X-Trellis-Client-IP (validated) becomes the client address for rate limits and the audit log, its
 * X-Request-Id is echoed, its X-Forwarded-Proto / -Host are believed, and the control node's X-Trellis-Admin-Actor opens
 * the library, device, space, audit, hosted-account, billing and feature routes of the admin API (src/admin/sessions.js current). A wrong token is refused (403
 * bad_node_token) and counted; without the header those client headers are removed before anything reads them.
 *
 * Ownership and moves. DATA_DIR/_cluster.json (replicated to the node's standby) keeps {away: {ns: {to, move, at,
 * deleteAfter, deleted?}}, incoming: {ns: {move, from, at}}, adopted: [ns]}. The store's guard (src/store.js _guarded,
 * clusterGuard below) runs before every read and write of a namespace and before the /v1 and CalDAV routes (gate):
 * - away (moved to another node): 421 {code: "moved"} with X-Trellis-Replayable: 1 when the request changed nothing yet
 *   (the proxy replays it on the new node), else 503 + Retry-After: 1 (the client retries);
 * - incoming (a move onto this node in progress): 503 {code: "moving"} + Retry-After;
 * - frozen (a move's write pause on the source): the request waits until the pause ends, at most TRELLIS_CLUSTER_PAUSE_MS
 *   (default 5000), then 503 {code: "moving"} + Retry-After: 1;
 * - placed on another node by the node map (a stale proxy): 421 {code: "misdirected"} (replayable).
 * A namespace the map does not list yet is served, and its placement on this node is reported to the control node.
 * Background jobs (reminders, digests, task sources, Web Push, IMAP) run only for namespaces this node serves (nsActive).
 *
 * The move protocol (driven by the control node, src/cluster/control.js; every call needs the node token):
 *   destination  POST /_cluster/move/in {move, ns: [group], from}   copy each namespace (src/cluster/move-pull.js)
 *                GET  /_cluster/move/status?move=                  copied, lag, errors
 *   source       POST /_cluster/move/freeze {move, ns: [group]}     write pause; waits for writers in flight (their locks),
 *                                                                   ends the group's event streams → {seq, exports, digest}
 *   destination  POST /_cluster/move/final {move, seq, exports}     catch up to seq, verify every file against a fresh
 *                                                                   manifest, take in the root entries, adopt
 *   source       POST /_cluster/move/check {move, seq, digest}      nothing of the group changed since the freeze
 *   (control flips the map)
 *   destination  POST /_cluster/move/activate {move, version}       serve the group even before its map copy catches up
 *   source       POST /_cluster/move/release {move, to}             away; waiting requests get 421 (replayed elsewhere)
 *   either       POST /_cluster/move/abort {move}                   destination: drop the copy; source: end the pause
 * A pause that outlives TRELLIS_CLUSTER_PAUSE_MS without a release or abort asks the control node's map: flipped → away,
 * not flipped → thawed, unreachable → still paused (503s) and asked again every second, so the source never serves a
 * library the map gave to another node. The old copy stays (refused, unchanged) for TRELLIS_CLUSTER_GRACE_MS, then it
 * and its root entries are deleted.
 * "Root entries" are a library's lines in the shared files: its secrets (_secrets.json), its setup-key state (_setup.json),
 * its published slugs (_published.json) and the shared spaces it created (_spaces.json); a library moves with the spaces
 * it created (companions), never a space alone.
 *
 * The secret index the proxies follow (never secrets): the first 32 hex digits of each secret's sha256 (and of each
 * published slug's) → namespace, from _secrets.json and _published.json, as GET /_cluster/index (NDJSON: everything) and
 * GET /_cluster/index/changes?since=&instance=&wait= (long poll); GET /_cluster/lookup?h=<sha256> answers one hash
 * (secret, library here or not, or unknown). Pairing requests hand over between nodes: /_cluster/pair/export, /import.
 * Hosted accounts and abuse controls across nodes (src/cluster/peer.js): POST /_cluster/peer/<name> answers the handlers
 * other modules register on `peer` (sessions, organisations, passkey challenges held here).
 *
 * API: createClusterNode({config, store, logger, clock, nsSet, devices, eventStream, live, ha, audit, spaces, bus, hooks}) → {preRoute(req,
 * res) → handled?, gate(ns) → Promise, stats(), stop(), state(), index, peer}. stats(): {node_libraries,
 * node_index_publish_failures_total}. hooks.beforeFinalCopy({move}) → Promise: a test seam awaited at the start of a
 * move's final copy (createApp opts.clusterHooks; test/cluster-slow-final.js). Tests: test/cluster*.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const nodeNet = require("node:net");
const { atomicWrite, sha256, onWrite } = require("../store");
const { safeJsonParse, createLimiter, ipKey } = require("../security");
const HAF = require("../ha-feed");
const { sealerFor } = require("../sealed-secrets");
const net = require("./net");
const { createMapClient } = require("./map-client");
const { createNsPuller } = require("./move-pull");
const { createPeer } = require("./peer");
const { optionalLog } = require("../log");
const { lockKey } = require("../lock-keys"); // the lock names (SRV-18)

const NS_RE = /^[a-f0-9]{64}$/;
const MOVE_RE = /^[A-Za-z0-9_-]{8,40}$/;
const SPACE_ID_RE = /^[A-Za-z0-9_-]{22}$/;
const KEY_FILES = ["_w10i.key", "_imap.key", "_publish.key", "_vapid.json"];
const INDEX_RING = 50000;
const ADMIN_FWD = /^\/admin\/api\/(libraries|devices|spaces|audit|accounts|billing|features)(\/|$)/;

/** An error the store guard throws (status, code, headers). */
function clusterError(status, code, message, headers = {}) {
  return Object.assign(new Error(message), { status, expose: true, extra: { code }, headers: Object.assign({ "Cache-Control": "no-store" }, headers) });
}

function createClusterNode({ config, store, logger = null, clock = () => new Date(), nsSet, devices = null, eventStream = null, live = null, ha = null, audit = () => {}, spaces = null, bus = null, hooks = {} }) {
  const C = config.cluster; const me = C.nodeId; const token = C.nodeToken; const dir = config.dataDir;
  const log = optionalLog(logger);
  const now = () => clock().getTime();
  const stateFile = path.join(dir, "_cluster.json");
  const tokenFails = createLimiter(15 * 60 * 1000, 20);
  const counters = { publishFailures: 0, libraries: 0 };

  /* ---------- persistent state ---------- */
  let state = { v: 1, away: {}, incoming: {}, adopted: [] };
  try { const j = safeJsonParse(fs.readFileSync(stateFile, "utf8")); if (j && typeof j === "object") state = { v: 1, away: j.away && typeof j.away === "object" ? j.away : {}, incoming: j.incoming && typeof j.incoming === "object" ? j.incoming : {}, adopted: Array.isArray(j.adopted) ? j.adopted.filter(x => NS_RE.test(x)) : [] }; } catch (e) { /* none yet */ }
  const saveState = () => atomicWrite(stateFile, JSON.stringify(state));
  const configured = new Set(config.tokenHashes || []); // this node's own configured libraries (before any adoption)
  /** Accept a moved-in library's configured token here (the namespace joins nsSet and the configured list jobs walk). */
  function adoptLocal(ns) {
    nsSet.add(ns);
    if (Array.isArray(config.tokenHashes) && !config.tokenHashes.includes(ns)) config.tokenHashes.push(ns);
  }
  /** Undo adoptLocal for a library this node was not configured with (an aborted move). */
  function unadoptLocal(ns) {
    if (configured.has(ns)) return;
    nsSet.delete(ns);
    if (Array.isArray(config.tokenHashes)) { const i = config.tokenHashes.indexOf(ns); if (i >= 0) config.tokenHashes.splice(i, 1); }
  }
  for (const ns of state.adopted) adoptLocal(ns);
  // an interrupted move onto this node (a restart mid-copy): its copy is incomplete; the control node aborts or restarts it

  /* ---------- the node map (from the control node) ---------- */
  const owned = new Map(); // ns → the map version from which this node serves it (a move's activate)
  const mapc = C.controlUrl ? createMapClient({ source: "control", controlUrls: [C.controlUrl], token, pollMs: C.mapPollMs, logger }) : null;
  if (mapc) mapc.start().then(() => reportLocal(), e => log("warn", "node map not loaded", { err: String(e.message) }));
  // the message bus (src/bus/index.js): the control node's trellis.cluster.map-changed broadcast makes this node ask for
  // the new map at once; the long poll above stays the source of truth (and the fallback without a broker)
  let busMap = null;
  if (mapc && bus) bus.subscribe("trellis.cluster.map-changed", { group: "trellis-node", handler: m => { mapc.hint(m.payload.version); } }).then(h => { busMap = h; if (stopped) h.close(); }, () => {});
  // calls to the other members for the hosted service (src/cluster/peer.js): sessions, organisations, challenges, limits
  const peer = createPeer({ config, store, mapc, logger });
  /** Report the namespaces held here that the map does not list yet (a server that joined, a restart): placed on this node. */
  async function reportLocal() {
    if (!mapc || !mapc.ready()) return;
    let names = []; try { names = await fsp.readdir(dir); } catch (e) { names = []; }
    for (const n of names) if (NS_RE.test(n) && !state.away[n] && !state.incoming[n] && !mapc.map.lookup(n)) reportPlacement(n);
  }

  /* ---------- the guard ---------- */
  const frozen = new Map(); // ns → {move, until, waiters: Set, timer}
  const movedError = (wrote) => (wrote
    ? clusterError(503, "moved", "this library moved to another node; try again", { "Retry-After": "1" })
    : clusterError(421, "moved", "this library moved to another node", { "X-Trellis-Replayable": "1", "Retry-After": "1" }));
  const wroteNow = () => { const c = require("../security").requestContext.getStore(); return !!(c && c.wrote); };
  /** The error for a namespace this node does not serve at all (away / incoming), or null (store.clusterAway). */
  function awayError(ns) {
    if (state.away[ns]) return movedError(wroteNow());
    if (state.incoming[ns]) return clusterError(503, "moving", "this library is being moved; try again shortly", { "Retry-After": "2" });
    return null;
  }
  const placing = new Set(); // namespaces whose placement here is being reported
  /** The store guard (see the header): undefined = go on now; a promise = wait, then ask again; throws = refused. */
  function guard(ns, mode) {
    const err = awayError(ns); if (err) throw err;
    const f = frozen.get(ns);
    if (f) return waitThaw(ns, f);
    if (mapc && mapc.ready()) {
      const where = mapc.map.lookup(ns);
      if (where && where !== me) {
        const o = owned.get(ns);
        if (!(o !== undefined && mapc.map.version < o)) throw clusterError(421, "misdirected", "this library is served by another node", { "X-Trellis-Replayable": wroteNow() ? "0" : "1", "Retry-After": "1" });
      } else if (!where && !placing.has(ns) && mode === "write") reportPlacement(ns);
    }
    return undefined;
  }
  /** Wait for the end of ns's pause (at most the pause length) → resolves to go on; rejects with 503 when it lasts. */
  function waitThaw(ns, f) {
    return new Promise((resolve, reject) => {
      const ms = Math.max(50, Math.min(C.pauseMs, f.until - now() + 50));
      const w = () => { clearTimeout(t); resolve(); };
      const t = setTimeout(() => { f.waiters.delete(w); reject(clusterError(503, "moving", "this library is being moved; try again shortly", { "Retry-After": "1" })); }, ms);
      f.waiters.add(w);
    });
  }
  /** End ns's pause: every waiting request asks the guard again. */
  function endFreeze(ns) { const f = frozen.get(ns); if (!f) return; frozen.delete(ns); clearTimeout(f.timer); for (const w of [...f.waiters]) w(); }
  store.clusterGuard = guard;
  store.clusterAway = awayError;
  /** Whether background jobs run for ns here (see the header). */
  config.nsActive = ns => {
    if (state.away[ns] || state.incoming[ns] || frozen.has(ns)) return false;
    if (mapc && mapc.ready()) { const where = mapc.map.lookup(ns); if (where && where !== me && !owned.has(ns)) return false; }
    return true;
  };

  /* ---------- placements reported to the control node (retry queue) ---------- */
  const queue = new Map(); // ns → tries
  let flushing = false, flushTimer = null;
  function reportPlacement(ns) { if (!C.controlUrl || queue.has(ns)) return; queue.set(ns, 0); placing.add(ns); scheduleFlush(50); }
  function scheduleFlush(ms) { if (flushTimer || stopped) return; flushTimer = setTimeout(() => { flushTimer = null; flush().catch(() => {}); }, ms); if (flushTimer.unref) flushTimer.unref(); }
  /** Send the queued placements (idempotent at the control node: a namespace placed already keeps its node). */
  async function flush() {
    if (flushing || !queue.size) return; flushing = true;
    let backoff = 0;
    try {
      for (const [ns, tries] of [...queue]) {
        try {
          const r = await net.request(C.controlUrl + "/cluster/place", { token, body: { ns, node: me }, timeoutMs: 5000 });
          if (r.status !== 200) throw new Error("control answered " + r.status);
          queue.delete(ns); placing.delete(ns);
        } catch (e) { counters.publishFailures++; queue.set(ns, tries + 1); backoff = Math.min(30000, 500 * 2 ** Math.min(tries, 6)); }
      }
    } finally { flushing = false; }
    if (queue.size) scheduleFlush(backoff || 1000);
  }

  /* ---------- the secret index the proxies follow ---------- */
  const index = (() => {
    const map = new Map(); // h32 → ns
    const ring = []; let seq = 0; const instance = crypto.randomBytes(9).toString("base64url");
    const waiters = new Set();
    let published = new Map(); // h32 → ns from _published.json
    let ready = null;
    const wake = () => { for (const w of [...waiters]) w(); };
    function note(h32, ns) { const cur = map.get(h32); if (ns ? cur === ns : cur === undefined) return; if (ns) map.set(h32, ns); else map.delete(h32); ring.push([++seq, h32, ns || null]); if (ring.length > INDEX_RING) ring.shift(); wake(); }
    async function readPublished() {
      const out = new Map();
      try { const ix = safeJsonParse(await fsp.readFile(path.join(dir, "_published.json"), "utf8")) || {}; for (const [h, v] of Object.entries(ix)) if (NS_RE.test(h) && v && NS_RE.test(String(v.ns))) out.set(h.slice(0, 32), v.ns); } catch (e) { /* none */ }
      return out;
    }
    async function load() {
      const all = await store.loadSecrets();
      for (const [h, e] of Object.entries(all)) if (e && NS_RE.test(String(e.ns))) map.set(h.slice(0, 32), e.ns);
      published = await readPublished();
      for (const [h, ns] of published) map.set(h, ns);
    }
    store.onSecrets = changes => { for (const [h, e] of changes) note(h.slice(0, 32), e && NS_RE.test(String(e.ns)) ? e.ns : null); };
    async function publishedChanged() {
      const next = await readPublished();
      for (const [h, ns] of next) if (published.get(h) !== ns) note(h, ns);
      for (const h of published.keys()) if (!next.has(h)) note(h, null);
      published = next;
    }
    return {
      start() { return ready || (ready = load()); },
      publishedChanged,
      lookup: h32 => map.get(h32) || null,
      size: () => map.size,
      instance, seq: () => seq,
      /** Changes after since for a follower that saw inst → {instance, seq, changes} | {instance, seq, resync: true}. */
      since(since, inst) {
        const s = Number(since);
        if (inst !== instance || !Number.isInteger(s) || s < 0 || s > seq) return { instance, seq, resync: true };
        const oldest = ring.length ? ring[0][0] : seq + 1;
        if (s < oldest - 1) return { instance, seq, resync: true };
        const changes = []; let last = s;
        for (const [q, h, ns] of ring) { if (q <= s) continue; if (changes.length >= 5000) break; changes.push([h, ns]); last = q; }
        return { instance, seq: changes.length ? last : seq, changes, more: last < seq };
      },
      wait(since, ms) { if (seq > since) return Promise.resolve(); return new Promise(r => { const done = () => { clearTimeout(t); waiters.delete(done); r(); }; const t = setTimeout(done, ms); waiters.add(done); }); },
      entries: () => map.entries(),
      close() { wake(); },
    };
  })();
  index.start().catch(e => log("error", "secret index not built", { err: String(e.message) }));

  /* ---------- spaces created here: placed on this node ---------- */
  let knownSpaces = null;
  async function readSpaces() { try { const o = safeJsonParse(await fsp.readFile(path.join(dir, "_spaces.json"), "utf8")); return o && o.spaces && typeof o.spaces === "object" ? o.spaces : {}; } catch (e) { return {}; } }
  async function spacesChanged() {
    const s = await readSpaces();
    const ids = new Set(Object.keys(s).filter(id => SPACE_ID_RE.test(id)));
    if (knownSpaces) for (const id of ids) if (!knownSpaces.has(id)) reportPlacement(sha256("space:" + id));
    knownSpaces = ids;
  }
  spacesChanged().catch(() => {});
  const unhook = onWrite(file => {
    if (file === path.join(dir, "_published.json")) index.publishedChanged().catch(() => {});
    else if (file === path.join(dir, "_spaces.json")) spacesChanged().catch(() => {});
  });

  /* ---------- root entries of a group of namespaces ---------- */
  async function readJson(name, d) { try { return safeJsonParse(await fsp.readFile(path.join(dir, name), "utf8")) || d; } catch (e) { return d; } }
  /** The group's lines in the shared files (see the header) → {libraries, secrets, setup, published, spaces}. */
  async function exportRoot(group) {
    const set = new Set(group);
    await store.loadSecrets();
    const secrets = [];
    for (const ns of group) for (const [h, e] of store.secretsOf(ns)) secrets.push([h, e]);
    secrets.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const pub = await readJson("_published.json", {}); const published = {};
    for (const h of Object.keys(pub).sort()) if (pub[h] && set.has(pub[h].ns)) published[h] = pub[h];
    const sp = await readSpaces(); const spacesOut = {};
    for (const id of Object.keys(sp).sort()) if (sp[id] && set.has(sp[id].creator)) spacesOut[id] = sp[id];
    return { libraries: group.filter(ns => nsSet.has(ns)), secrets, setup: devices ? devices.exportSetup(group) : {}, published, spaces: spacesOut };
  }
  const digestOf = exp => sha256(JSON.stringify(exp));
  /** Validate exports from a source against the group (shape, namespaces) → the cleaned exports; throws otherwise. */
  function checkExports(exp, group) {
    const set = new Set(group); const bad = m => { throw clusterError(400, "bad_exports", "invalid move exports: " + m); };
    if (!exp || typeof exp !== "object") bad("not an object");
    const libraries = Array.isArray(exp.libraries) ? exp.libraries.filter(ns => set.has(ns)) : [];
    const secrets = [];
    for (const x of Array.isArray(exp.secrets) ? exp.secrets : []) { if (!Array.isArray(x) || !NS_RE.test(String(x[0])) || !x[1] || typeof x[1] !== "object" || !set.has(x[1].ns)) bad("secret entry"); secrets.push([x[0], x[1]]); }
    const published = {};
    for (const [h, v] of Object.entries(exp.published || {})) { if (!NS_RE.test(h) || !v || !set.has(v.ns) || !/^[a-f0-9]{32}$/.test(String(v.id))) bad("published entry"); published[h] = { ns: v.ns, id: v.id }; }
    const spacesIn = {};
    for (const [id, v] of Object.entries(exp.spaces || {})) { if (!SPACE_ID_RE.test(id) || !v || !set.has(v.creator)) bad("space entry"); spacesIn[id] = { creator: v.creator, createdAt: Number(v.createdAt) || 0 }; }
    const setup = {};
    for (const [ns, v] of Object.entries(exp.setup || {})) { if (!set.has(ns) || !v || typeof v !== "object") bad("setup entry"); setup[ns] = v; }
    return { libraries, secrets, setup, published, spaces: spacesIn };
  }
  /** Take a moved group's root entries in (under each file's own lock); a secret hash held by another namespace refuses. */
  async function importRoot(exp) {
    await store.withLock("secrets", async () => {
      const all = await store.loadSecrets();
      for (const [h, e] of exp.secrets) if (all[h] && all[h].ns !== e.ns) throw clusterError(409, "secret_clash", "a secret of the moved library is in use here by another library");
      await store.persistSecrets(exp.secrets.map(([h, e]) => [h, e]));
    });
    if (devices && Object.keys(exp.setup).length) await devices.importSetup(exp.setup);
    if (Object.keys(exp.published).length) await store.withLock("published-index", async () => { const ix = await readJson("_published.json", {}); Object.assign(ix, exp.published); await atomicWrite(path.join(dir, "_published.json"), JSON.stringify(ix)); });
    if (Object.keys(exp.spaces).length) await store.withLock("spaces-index", async () => { const idx = await readJson("_spaces.json", { v: 1, spaces: {} }); if (!idx.spaces || typeof idx.spaces !== "object") idx.spaces = {}; idx.v = 1; Object.assign(idx.spaces, exp.spaces); await atomicWrite(path.join(dir, "_spaces.json"), JSON.stringify(idx)); });
  }
  /** Remove a group's root entries (its old copy deleted after the grace period, or an aborted move undone). */
  async function removeRoot(group) {
    const set = new Set(group);
    await store.withLock("secrets", async () => { await store.loadSecrets(); const ch = []; for (const ns of group) for (const [h] of store.secretsOf(ns)) ch.push([h, null]); await store.persistSecrets(ch); });
    if (devices) await devices.dropSetup(group);
    await store.withLock("published-index", async () => { const ix = await readJson("_published.json", null); if (!ix) return; let n = 0; for (const h of Object.keys(ix)) if (ix[h] && set.has(ix[h].ns)) { delete ix[h]; n++; } if (n) await atomicWrite(path.join(dir, "_published.json"), JSON.stringify(ix)); });
    await store.withLock("spaces-index", async () => { const idx = await readJson("_spaces.json", null); if (!idx || !idx.spaces) return; let n = 0; for (const id of Object.keys(idx.spaces)) if (idx.spaces[id] && set.has(idx.spaces[id].creator)) { delete idx.spaces[id]; n++; } if (n) await atomicWrite(path.join(dir, "_spaces.json"), JSON.stringify(idx)); });
  }
  /** Delete a namespace's folder (the copy that moved away, or a copy abandoned by an aborted move). */
  async function removeDir(ns) {
    const abs = path.join(dir, ns);
    try { const st = await fsp.lstat(abs); if (!st.isDirectory()) return; } catch (e) { return; }
    await fsp.rm(abs, { recursive: true, force: true }); HAF.noteDelete(abs);
  }
  /** The namespaces that move with ns (the spaces it created that live here), and whether ns is itself a space. */
  async function companions(ns) {
    const sp = await readSpaces(); let spaceOf = null; const out = [];
    for (const [id, v] of Object.entries(sp)) {
      if (!SPACE_ID_RE.test(id) || !v) continue;
      const sns = sha256("space:" + id);
      if (sns === ns) spaceOf = v.creator || null;
      if (v.creator === ns && fs.existsSync(path.join(dir, sns))) out.push(sns);
    }
    return { ns, spaces: out, spaceOf };
  }

  /* ---------- moves: source side ---------- */
  async function freeze(b) {
    const group = b.ns;
    for (const ns of group) if (state.away[ns] || state.incoming[ns] || frozen.has(ns)) throw clusterError(409, "busy", "a namespace of this group is moving or gone");
    const until = now() + C.pauseMs;
    for (const ns of group) {
      const f = { move: b.move, until, waiters: new Set(), timer: null };
      f.timer = setTimeout(() => expire(ns, b.move), C.pauseMs + 100); if (f.timer.unref) f.timer.unref();
      frozen.set(ns, f);
    }
    // writers that passed the guard before the pause are queued on these locks: the barrier waits for them
    const keys = ["secrets", "published-index", "spaces-index"];
    for (const ns of group) keys.push(lockKey("ns", ns), lockKey("devices", ns), lockKey("space", ns));
    await Promise.all(keys.map(k => store.withLock(k, () => null)));
    // the change feed: every write noted so far is hashed (its seq ready)
    const feed = ha && ha.feed;
    if (feed) { const t0 = Date.now(); const want = feed.noted(); while (feed.seq() < want && Date.now() - t0 < 2000) await new Promise(r => setTimeout(r, 10)); }
    let streams = 0;
    for (const ns of group) { if (eventStream && eventStream.endNs) streams += eventStream.endNs(ns); if (live && live.closeSpace) { try { streams += live.closeSpace(ns, "moved") || 0; } catch (e) { /* closed anyway: not counted */ } } }
    const exports = await exportRoot(group);
    audit("cluster.move.freeze", { move: b.move, namespaces: group.length, streams });
    return { seq: feed ? feed.seq() : 0, instance: feed ? feed.instance : null, exports, digest: digestOf(exports) };
  }
  /** A pause that lasted past its end with no release or abort: follow the map (see the header). */
  async function expire(ns, move) {
    const f = frozen.get(ns); if (!f || f.move !== move) return;
    try {
      if (!mapc) throw new Error("no control node");
      await mapc.refresh();
      const where = mapc.map.lookup(ns); const mv = mapc.map.moving(ns);
      if (where && where !== me) { await markAway([ns], where, move); log("warn", "move pause ended by the map: away", { ns: ns.slice(0, 8), to: where }); return; }
      if (!mv || mv.id !== move) { endFreeze(ns); log("warn", "move pause ended: the move did not finish", { ns: ns.slice(0, 8) }); return; }
      throw new Error("the move is still listed");
    } catch (e) {
      if (!mv0(ns, move)) return;
      f.timer = setTimeout(() => expire(ns, move), 1000); if (f.timer.unref) f.timer.unref();
    }
  }
  const mv0 = (ns, move) => { const f = frozen.get(ns); return !!f && f.move === move; };
  async function markAway(group, to, move) {
    const t = now();
    for (const ns of group) state.away[ns] = { to, move, at: new Date(t).toISOString(), deleteAfter: t + C.graceMs };
    state.adopted = state.adopted.filter(ns => !group.includes(ns));
    await saveState();
    for (const ns of group) endFreeze(ns);
    audit("cluster.move.out", { move, to, namespaces: group.length });
  }
  async function check(b) {
    for (const ns of b.ns) if (!mv0(ns, b.move)) throw clusterError(409, "not_frozen", "the group is not paused for this move");
    const feed = ha && ha.feed;
    if (feed) {
      let since = b.seq;
      for (;;) {
        const out = feed.since(since, b.instance || feed.instance, 1000);
        if (out.resync) throw clusterError(409, "changed", "cannot prove the group is unchanged since the pause");
        if (out.changes.some(c => b.ns.some(ns => c.path.startsWith(ns + "/")))) throw clusterError(409, "changed", "the group changed during the pause");
        if (!out.more) break; since = out.seq;
      }
    }
    if (digestOf(await exportRoot(b.ns)) !== b.digest) throw clusterError(409, "changed", "the group's root entries changed during the pause");
    return { ok: true };
  }

  /* ---------- moves: destination side ---------- */
  const pullers = new Map(); // move id → {group, from, pulls: [puller], started, imported, error}
  async function moveIn(b) {
    // Resolve against the authenticated map, then persist and pull only its canonical address.
    const from = net.resolveKnownSource(b.from, mapc && mapc.map ? mapc.map.nodes() : []);
    if (!from) throw clusterError(400, "bad_from", "from is not a valid node address the cluster map lists");
    for (const ns of b.ns) {
      if (state.incoming[ns] && state.incoming[ns].move !== b.move) throw clusterError(409, "busy", "a namespace of this group is moving here already");
      if (fs.existsSync(path.join(dir, ns)) && !state.away[ns] && !state.incoming[ns]) throw clusterError(409, "exists", "this node holds a live copy of a namespace of this group");
    }
    if (pullers.has(b.move)) return { ok: true, already: true };
    for (const ns of b.ns) { state.incoming[ns] = { move: b.move, from, at: new Date(now()).toISOString() }; delete state.away[ns]; }
    await saveState();
    const job = { group: b.ns, from, pulls: b.ns.map(ns => createNsPuller({ dataDir: dir, from, token, ns })), copied: false, imported: false, error: null };
    pullers.set(b.move, job);
    Promise.all(job.pulls.map(p => p.start())).then(() => { job.copied = true; }, e => { job.error = String(e.message).slice(0, 200); log("error", "move copy failed", { move: b.move, err: job.error }); });
    audit("cluster.move.in", { move: b.move, namespaces: b.ns.length });
    return { ok: true };
  }
  function moveStatus(move) {
    const job = pullers.get(move); if (!job) throw clusterError(404, "no_move", "no such move here");
    const st = job.pulls.map(p => Object.assign({ ns: p.ns.slice(0, 8) }, p.status()));
    return { copied: job.copied, error: job.error, lag: st.reduce((a, s) => a + s.lag, 0), files: st.reduce((a, s) => a + s.files, 0), bytes: st.reduce((a, s) => a + s.bytes, 0), namespaces: st };
  }
  /** The final copy (one at a time per move; an abort waits for it, then undoes what it did). */
  function final(b) {
    const job = pullers.get(b.move); if (!job) return Promise.reject(clusterError(404, "no_move", "no such move here"));
    if (job.finalP) return Promise.reject(clusterError(409, "busy", "the final copy of this move is running"));
    job.finalP = finalRun(job, b).finally(() => { job.finalP = null; });
    return job.finalP;
  }
  async function finalRun(job, b) {
    const stillOn = () => { if (job.aborted) throw clusterError(409, "aborted", "the move was aborted"); };
    if (!job.copied) throw clusterError(409, "not_copied", "the first copy is not finished");
    if (hooks && typeof hooks.beforeFinalCopy === "function") await hooks.beforeFinalCopy({ move: b.move }); // tests: a slow final copy (test/cluster-slow-final.js)
    stillOn();
    const exp = checkExports(b.exports, job.group);
    let files = 0, bytes = 0;
    for (const p of job.pulls) { await p.catchUp(b.seq); stillOn(); const v = await p.verify(); files += v.files; bytes += v.bytes; }
    stillOn();
    await importRoot(exp); job.imported = exp;
    for (const ns of exp.libraries) { adoptLocal(ns); if (!state.adopted.includes(ns)) state.adopted.push(ns); }
    for (const ns of job.group) delete state.incoming[ns];
    await saveState();
    return { ok: true, files, bytes };
  }
  async function abortMove(move) {
    // source side: end the pause (the map was not flipped, or the control node would have released)
    let thawed = 0; for (const [ns, f] of [...frozen]) if (f.move === move) { endFreeze(ns); thawed++; }
    const job = pullers.get(move); let dropped = 0;
    if (job) {
      job.aborted = true;
      if (job.finalP) await job.finalP.catch(() => {}); // a final copy in flight finishes or stops first, then is undone
      for (const p of job.pulls) await p.stop();
      if (job.imported) { await removeRoot(job.group); state.adopted = state.adopted.filter(ns => !job.group.includes(ns)); for (const ns of job.imported.libraries) unadoptLocal(ns); }
      for (const ns of job.group) { if (state.incoming[ns] && state.incoming[ns].move === move || job.imported) { await removeDir(ns); dropped++; } delete state.incoming[ns]; }
      await saveState(); pullers.delete(move);
    } else {
      // after a restart: incoming entries of this move with no job
      let n = 0; for (const [ns, v] of Object.entries(state.incoming)) if (v.move === move) { await removeDir(ns); delete state.incoming[ns]; n++; }
      if (n) { await saveState(); dropped = n; }
    }
    if (thawed || dropped) audit("cluster.move.abort", { move, thawed, dropped });
    return { ok: true, thawed, dropped };
  }

  /* ---------- grace-period clean-up of copies that moved away ---------- */
  let cleaning = false;
  async function cleanup(force = null) {
    if (cleaning) return 0; cleaning = true; let n = 0;
    try {
      const t = now();
      const due = Object.entries(state.away).filter(([ns, a]) => !a.deleted && (force ? force.includes(ns) : a.deleteAfter <= t)).map(([ns]) => ns);
      if (due.length) {
        await removeRoot(due);
        for (const ns of due) { await removeDir(ns); state.away[ns].deleted = new Date(t).toISOString(); n++; }
      }
      for (const [ns, a] of Object.entries(state.away)) if (a.deleted && t - Date.parse(a.deleted) > 30 * 86400e3) delete state.away[ns];
      if (n) { await saveState(); audit("cluster.copy.delete", { namespaces: n }); }
    } finally { cleaning = false; }
    return n;
  }
  const cleanTimer = setInterval(() => { cleanup().catch(e => log("warn", "clean-up failed", { err: String(e.message) })); }, Math.min(3600e3, Math.max(5000, C.graceMs / 4 || 5000)));
  if (cleanTimer.unref) cleanTimer.unref();

  /* ---------- libraries held here (stats, the admin page) ---------- */
  async function countLibraries() {
    let names = []; try { names = await fsp.readdir(dir); } catch (e) { names = []; }
    counters.libraries = names.filter(n => NS_RE.test(n) && !(state.away[n])).length;
    return counters.libraries;
  }
  countLibraries().catch(() => {});
  const countTimer = setInterval(() => { countLibraries().catch(() => {}); }, 60000); if (countTimer.unref) countTimer.unref();

  /* ---------- the internal API ---------- */
  const body = req => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", c => { size += c.length; if (size > 64 * 1024 * 1024) { reject(clusterError(413, "too_large", "body too large")); req.destroy(); return; } chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? safeJsonParse(Buffer.concat(chunks).toString("utf8"), { maxBytes: 64 * 1024 * 1024, maxDepth: 12 }) : {}); } catch (e) { reject(clusterError(400, "bad_json", "invalid JSON")); } });
    req.on("error", reject);
  });
  const send = (res, status, obj, headers = {}) => { const b = Buffer.from(JSON.stringify(obj)); res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Content-Length": String(b.length), "Cache-Control": "no-store" }, headers)); res.end(b); };
  const groupOf = b => { if (!MOVE_RE.test(String(b.move || ""))) throw clusterError(400, "bad_move", "move must be a move id"); const g = Array.isArray(b.ns) ? b.ns : null; if (!g || !g.length || g.length > 200 || !g.every(x => NS_RE.test(String(x)))) throw clusterError(400, "bad_ns", "ns must list namespaces"); return [...new Set(g)]; };

  /** GET status: this node's role, readiness and counts. */
  async function nodeStatus({ res }) {
    return send(res, 200, { node: me, role: ha ? ha.role() : "primary", epoch: ha ? ha.epoch() : 0, ready: ha ? (await ha.readyAnswer()).ready : true, libraries: counters.libraries, away: Object.keys(state.away).length, incoming: Object.keys(state.incoming).length, frozen: frozen.size, index: index.size(), mapVersion: mapc ? mapc.map.version : null, pauseMs: C.pauseMs });
  }
  /** GET lookup?h=<sha256>: what this node knows a secret's or library token's hash as. */
  async function lookup({ res, q }) {
    const h = String(q.get("h") || "");
    if (!NS_RE.test(h)) return send(res, 400, { error: "h must be a sha256 (64 hex)" });
    await index.start();
    const ns = index.lookup(h.slice(0, 32));
    if (ns) return send(res, 200, { kind: "secret", ns, here: !state.away[ns] });
    if (nsSet.has(h)) return send(res, 200, { kind: "library", ns: h, here: fs.existsSync(path.join(dir, h)) && !state.away[h], away: state.away[h] ? state.away[h].to : null });
    return send(res, 200, { kind: null });
  }
  /** GET index: the whole secret index as NDJSON, ended by a line with the count (a cut-short answer has none). */
  async function dumpIndex({ res }) {
    await index.start();
    res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
    res.write(JSON.stringify({ node: me, instance: index.instance, seq: index.seq(), count: index.size() }) + "\n");
    let n = 0, batch = [];
    for (const e of index.entries()) {
      batch.push(JSON.stringify(e)); n++;
      if (batch.length >= 500) { if (!res.write(batch.join("\n") + "\n")) await new Promise(r => { res.once("drain", r); res.once("close", r); }); batch = []; if (res.destroyed) return; }
    }
    if (batch.length) res.write(batch.join("\n") + "\n");
    return res.end(JSON.stringify({ end: true, count: n }) + "\n");
  }
  /** GET index/changes?since=&instance=&wait=: the index entries after a sequence number (a long poll of up to 25 s). */
  async function indexChanges({ req, res, q }) {
    await index.start();
    const since = Number(q.get("since")); const inst = String(q.get("instance") || "");
    const wait = Math.min(25000, Math.max(0, Number(q.get("wait")) * 1000 || 0));
    let out = index.since(since, inst);
    if (!out.resync && !out.changes.length && wait > 0) {
      let closed = false; req.on("close", () => { closed = true; });
      await index.wait(since, wait);
      if (closed) { res.destroy(); return; }
      out = index.since(since, inst);
    }
    return send(res, 200, Object.assign({ node: me }, out));
  }
  /** GET companions?ns=: the namespaces that travel with a library. */
  async function companionsOf({ res, q }) {
    const ns = String(q.get("ns") || ""); if (!NS_RE.test(ns)) return send(res, 400, { error: "ns" });
    return send(res, 200, Object.assign(await companions(ns), { here: fs.existsSync(path.join(dir, ns)) && !state.away[ns] }));
  }
  /** GET keys: the hash of every key file the nodes must share (null: no such file here). */
  async function keyHashes({ res }) {
    const out = {};
    for (const f of KEY_FILES) { try { out[f] = f === "_imap.key" && config.sealKeyFile ? sha256(sealerFor(dir).key()) : sha256(await fsp.readFile(path.join(dir, f))); } catch (e) { out[f] = null; } }
    return send(res, 200, { node: me, keys: out });
  }
  /** GET libraries?after=&limit=: the namespaces held here, in pages. */
  async function listLibraries({ res, q }) {
    let names = []; try { names = await fsp.readdir(dir); } catch (e) { names = []; }
    const after = String(q.get("after") || ""); const limit = Math.min(5000, Math.max(1, Number(q.get("limit")) || 500));
    const list = names.filter(n => NS_RE.test(n) && !state.away[n] && n > after).sort().slice(0, limit);
    return send(res, 200, { node: me, libraries: list.map(ns => ({ ns, library: nsSet.has(ns) })), more: list.length === limit });
  }
  /** POST pair/export: take a pairing request off this node (the proxy hands it to the library's node). */
  async function pairExport({ req, res }) {
    const b = await body(req); if (!devices) return send(res, 404, { error: "no devices" });
    const r = devices.exportPair({ id: typeof b.id === "string" ? b.id : null, code: typeof b.code === "string" && /^\d{8}$/.test(b.code) ? b.code : "-" });
    return send(res, r ? 200 : 404, r ? { record: r } : { error: "no such pairing request" });
  }

  /**
   * The steps of a move between two nodes (see the header), named by the last part of POST move/<step>; the control node
   * sends them in this order. group: the checked namespaces of the body, which travel together.
   */
  const MOVE_STEPS = {
    in: async (res, b, group) => send(res, 200, await moveIn(Object.assign({}, b, { ns: group }))),
    freeze: async (res, b, group) => send(res, 200, await freeze(Object.assign({}, b, { ns: group }))),
    async final(res, b) { if (!Number.isSafeInteger(b.seq) || b.seq < 0) return send(res, 400, { error: "seq" }); return send(res, 200, await final(b)); },
    check: async (res, b, group) => send(res, 200, await check(Object.assign({}, b, { ns: group }))),
    activate(res, b, group) { const v = Number(b.version); for (const ns of group) owned.set(ns, Number.isSafeInteger(v) ? v : 0); return send(res, 200, { ok: true }); },
    async release(res, b, group) {
      for (const ns of group) if (!mv0(ns, b.move)) throw clusterError(409, "not_frozen", "the group is not paused for this move");
      await markAway(group, String(b.to || "").slice(0, 32), b.move); return send(res, 200, { ok: true });
    },
  };
  /** POST move/<step>: abort and cleanup work on whatever is left of a move; every other step needs the whole group named. */
  async function moveStep(req, res, step) {
    const b = await body(req);
    if (step === "abort") { if (!MOVE_RE.test(String(b.move || ""))) return send(res, 400, { error: "move" }); return send(res, 200, await abortMove(b.move)); }
    if (step === "cleanup") { const g = Array.isArray(b.ns) ? b.ns.filter(x => NS_RE.test(String(x))) : []; return send(res, 200, { deleted: await cleanup(g) }); }
    const group = groupOf(b);
    return Object.hasOwn(MOVE_STEPS, step) ? MOVE_STEPS[step](res, b, group) : send(res, 404, { error: "not found" });
  }

  const PEER = "/_cluster/peer/", MOVE = "/_cluster/move/";
  /** The internal API, by method and path; POST peer/<name> and move/<step> are looked up below. */
  const INTERNAL = {
    "GET /_cluster/status": nodeStatus,
    "GET /_cluster/lookup": lookup,
    "GET /_cluster/index": dumpIndex,
    "GET /_cluster/index/changes": indexChanges,
    "GET /_cluster/companions": companionsOf,
    "GET /_cluster/keys": keyHashes,
    "GET /_cluster/libraries": listLibraries,
    "POST /_cluster/pair/export": pairExport,
    "POST /_cluster/pair/import": async ({ req, res }) => { const b = await body(req); return send(res, devices && devices.importPair(b.record) ? 200 : 409, { ok: true }); },
    "GET /_cluster/pair/has": ({ res, q }) => send(res, 200, { here: !!(devices && devices._pairs.has(String(q.get("id") || ""))) }),
    "GET /_cluster/move/status": ({ res, q }) => send(res, 200, moveStatus(String(q.get("move") || ""))),
  };
  /** Answer one /_cluster/… request. Only preRoute calls it, after it has checked the node token. */
  async function internal(req, res, url) {
    const p = url.pathname; const key = req.method + " " + p;
    if (Object.hasOwn(INTERNAL, key)) return INTERNAL[key]({ req, res, q: url.searchParams });
    if (req.method === "POST" && p.startsWith(PEER)) return send(res, 200, await peer.handle(p.slice(PEER.length), await body(req)));
    if (req.method === "POST" && p.startsWith(MOVE)) return moveStep(req, res, p.slice(MOVE.length));
    return send(res, 404, { error: "not found" });
  }

  /* ---------- request entry ---------- */
  let stopped = false;
  /** Check the node token on a proxied request, strip client-set trust headers, answer the internal API. → true when this
   * function answered (a refusal, or /_cluster/…). */
  function preRoute(req, res) {
    const h = req.headers;
    const presented = h[net.NODE_HEADER];
    const url = String(req.url || "");
    const internalPath = url === "/_cluster" || url.startsWith("/_cluster/");
    let trusted = false;
    if (presented !== undefined || (internalPath && h.authorization)) {
      const value = presented !== undefined ? String(presented) : net.bearerOf(req);
      delete h[net.NODE_HEADER];
      const ip = ipKey(req.socket.remoteAddress || "unknown");
      if (tokenFails.over(ip)) { send(res, 429, { error: "too many wrong node tokens", code: "bad_node_token" }, { "Retry-After": "60" }); return true; }
      if (!net.plainHttpOk(req, config) || !net.nodeTokenOk(value, token)) {
        tokenFails.hit(ip);
        try { audit("cluster.token.fail", { result: "fail", reason: net.plainHttpOk(req, config) ? "token" : "transport" }); } catch (e) { /* the audit log reports its own failures */ }
        send(res, 403, { error: "invalid node token", code: "bad_node_token" }); return true;
      }
      trusted = true;
      req.trellisProxied = true;
      res.setHeader("X-Trellis-Node", me); // which node answered (operators, tests); only on proxied requests
      const cip = String(h["x-trellis-client-ip"] || "").trim();
      if (cip && nodeNet.isIP(cip)) req.trellisClientIp = cip;
      const rid = String(h["x-request-id"] || "");
      if (/^[A-Za-z0-9._:-]{8,128}$/.test(rid)) { req.trellisRequestId = rid; res.setHeader("X-Request-Id", rid); }
      const actor = String(h["x-trellis-admin-actor"] || "");
      if (actor && /^[A-Za-z0-9_-]{1,64}$/.test(actor) && ADMIN_FWD.test(url.split("?")[0])) req.trellisAdmin = { id: actor, name: String(h["x-trellis-admin-name"] || "").replace(/[^\w .@+-]/g, "").slice(0, 64) || actor };
    }
    if (!trusted) { delete h["x-trellis-client-ip"]; delete h["x-trellis-admin-actor"]; delete h["x-trellis-admin-name"]; delete h["x-trellis-upstream-id"]; }
    if (internalPath) {
      if (!trusted) { send(res, 404, { error: "not found" }); return true; }
      const u = new URL("http://local" + url);
      internal(req, res, u).catch(e => { if (res.headersSent) { res.destroy(); return; } send(res, e.status || 500, Object.assign({ error: e.status ? e.message : "internal error" }, e.extra || {}), e.headers || {}); if (!e.status) log("error", "cluster API error", { path: u.pathname, err: String(e && e.stack || e).slice(0, 1000) }); });
      return true;
    }
    return false;
  }

  return {
    preRoute,
    gate: ns => store._guarded(ns, "read", () => null),
    state: () => structuredClone(state),
    frozen: () => [...frozen.keys()],
    index, peer,
    map: () => (mapc ? mapc.map : null),
    cleanup,
    /** The node's numbers for the metrics layer (docs/OPERATIONS.md "Cluster"): {node_libraries, node_index_publish_failures_total}. */
    stats: () => ({ node_libraries: counters.libraries, node_index_publish_failures_total: counters.publishFailures }),
    stop() {
      stopped = true; unhook(); clearInterval(cleanTimer); clearInterval(countTimer); clearTimeout(flushTimer);
      if (mapc) mapc.stop(); index.close(); if (busMap) busMap.close();
      for (const ns of [...frozen.keys()]) { const f = frozen.get(ns); clearTimeout(f.timer); }
      for (const job of pullers.values()) for (const p of job.pulls) p.stop().catch(() => {});
    },
  };
}

module.exports = { createClusterNode, clusterError, KEY_FILES };
