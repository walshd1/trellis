"use strict";
/**
 * A cached copy of the node map for proxies and nodes (package o-scale; src/cluster/map.js has the model). Node built-ins
 * only.
 *
 * Two sources:
 * - a JSON file (TRELLIS_PROXY_MAP=<path>): read and validated at start, re-read when it changes (polled every second);
 *   a file that does not validate keeps the last good map and logs why.
 * - the control node (TRELLIS_PROXY_MAP=control, TRELLIS_PROXY_CONTROL_URL, comma-separated for several control
 *   replicas: the one whose /ready answers 200 is the leader): GET /cluster/map for the whole map, then a long poll
 *   GET /cluster/map?since=<version>&wait=25 that answers with the operations after that version (or the whole map when
 *   they are too old). Requests carry the node token. A failed poll is retried after pollMs; the last map stays in use.
 * refresh() asks at once (a node answered "moved": the map changed). place(ns) asks the control node to place an unplaced
 * namespace (idempotent: it answers the node already listed); without a control node it is the ring's home.
 *
 * API: createMapClient({source, controlUrls, token, pollMs, logger, onChange(ops | null)}) → {start() → Promise (first map),
 * stop(), refresh() → Promise, place(ns) → Promise<node id | null>, map (the createMap object), ready(), stats()}.
 */
const fs = require("node:fs");
const { createMap, validateMap } = require("./map");
const net = require("./net");
const { safeJsonParse } = require("../security");
const { optionalLog } = require("../log");

function createMapClient({ source, controlUrls = [], token = "", pollMs = 5000, logger = null, onChange = () => {} }) {
  let map = createMap();
  let loaded = false, stopped = false, timer = null, leader = null, inflight = null, ctl = null;
  const log = optionalLog(logger);
  const st = { fetches: 0, failures: 0, lastOk: null, lastError: null };
  const fileMode = source && source !== "control";

  /** Read the map file (file mode) → true when a new valid map was taken. */
  function readFile() {
    let snap;
    try { snap = validateMap(safeJsonParse(fs.readFileSync(source, "utf8"), { maxBytes: 1 << 30, maxNodes: 1e8 })); }
    catch (e) { st.failures++; st.lastError = String(e.message).slice(0, 200); log("error", "node map file not usable; keeping the last good map", { err: st.lastError }); return false; }
    if (loaded && snap.version === map.version) return false;
    map = createMap(snap); loaded = true; st.lastOk = Date.now(); onChange(null); return true;
  }
  /** The control URL to use: the cached leader, else the first replica whose /ready answers 200. */
  async function controlBase() {
    if (leader) return leader;
    for (const u of controlUrls) {
      try { const r = await net.request(u + "/ready", { timeoutMs: 2000 }); if (r.status === 200) { leader = u; return u; } } catch (e) { /* next */ }
    }
    if (controlUrls.length === 1) return controlUrls[0];
    throw Object.assign(new Error("no control node is ready"), { code: "no_control" });
  }
  /** Fetch the whole map, or the operations after our version (wait: long poll seconds). */
  async function fetchOnce(wait = 0) {
    const base = await controlBase();
    st.fetches++;
    const q = loaded ? `?since=${map.version}&wait=${wait}` : "";
    let r;
    try { r = await net.request(base + "/cluster/map" + q, { token, timeoutMs: (wait + 10) * 1000, maxBytes: 512 * 1024 * 1024 }); }
    catch (e) { leader = null; throw e; }
    if (r.status !== 200 || !r.json) { leader = null; throw Object.assign(new Error("control node answered " + r.status), { code: "bad_status" }); }
    if (r.json.map) { map = createMap(validateMap(r.json.map)); loaded = true; onChange(null); }
    else if (Array.isArray(r.json.ops)) {
      if (r.json.ops.length) {
        try { map.applyRemote(r.json.ops); onChange(r.json.ops); }
        catch (e) { loaded = false; log("warn", "node map change list not applied; fetching the whole map", { err: String(e.message).slice(0, 200) }); return fetchOnce(0); }
      }
    } else throw new Error("unexpected map answer");
    st.lastOk = Date.now(); st.lastError = null;
  }
  /** The polling loop (control mode). */
  async function loop() {
    while (!stopped) {
      try { await fetchOnce(loaded ? 25 : 0); }
      catch (e) { st.failures++; st.lastError = String(e.message).slice(0, 200); await new Promise(r => { timer = setTimeout(r, pollMs); if (timer.unref) timer.unref(); }); }
    }
  }
  return {
    get map() { return map; },
    ready: () => loaded,
    /** Load the first map (file: synchronously; control: waits up to 10 s, then keeps trying in the background). */
    async start() {
      if (fileMode) { readFile(); fs.watchFile(source, { interval: 1000 }, () => readFile()); return; }
      if (!controlUrls.length) throw new Error("TRELLIS_PROXY_MAP=control needs TRELLIS_PROXY_CONTROL_URL");
      const t0 = Date.now();
      while (!loaded && Date.now() - t0 < 10000 && !stopped) { try { await fetchOnce(0); } catch (e) { st.lastError = String(e.message).slice(0, 200); await new Promise(r => setTimeout(r, 300)); } }
      ctl = loop();
    },
    stop() { stopped = true; clearTimeout(timer); if (fileMode) fs.unwatchFile(source); },
    /** Ask for changes now (one request at a time; callers share it). */
    refresh() {
      if (fileMode) { readFile(); return Promise.resolve(); }
      if (!inflight) inflight = fetchOnce(0).catch(e => { st.failures++; st.lastError = String(e.message).slice(0, 200); }).finally(() => { inflight = null; });
      return inflight;
    },
    /** A message on the bus (trellis.cluster.map-changed, src/bus/index.js) says the control node is at `version`: ask now
     *  when that is newer than ours. Only a hint: what the control node answers is what counts. → true when it asked. */
    hint(version) {
      if (stopped || !(Number.isSafeInteger(version) && (!loaded || version > map.version))) return false;
      this.refresh(); return true;
    },
    /** The node for an unplaced namespace: the control node places it (idempotent); without one, the ring's home. */
    async place(ns) {
      const cur = map.lookup(ns); if (cur) return cur;
      if (fileMode) return map.placeHome(ns);
      try {
        const base = await controlBase();
        const r = await net.request(base + "/cluster/place", { token, body: { ns }, timeoutMs: 5000 });
        if (r.status === 200 && r.json && typeof r.json.node === "string") { if (r.json.op) { try { map.applyRemote([r.json.op]); } catch (e) { /* the poll catches up */ } } return r.json.node; }
      } catch (e) { leader = null; }
      return map.placeHome(ns); // control unreachable: the ring over the cached node list (every proxy with this map agrees)
    },
    stats: () => Object.assign({ version: map.version, loaded }, st),
  };
}

module.exports = { createMapClient };
