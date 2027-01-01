"use strict";
/**
 * The routes of the control node's own API: /cluster/* (docs/OPERATIONS.md "Cluster"), one table row and one handler per
 * route. Who may call it is decided before: src/cluster/control.js handle() checks the node token, adminCluster() a full
 * admin session (for /admin/api/cluster/…, which it maps onto these paths). What is refused here is a control node that
 * does not lead, and a path no row names.
 *
 * createClusterApi(core) → clusterApi(req, res, url, actor). actor: who a change is recorded under ("cli" or "admin:<id>").
 * core, from src/cluster/control.js: {cfg, store (the map), st (does this node lead), health, audit} and four groups:
 *   http       answering: {send, readBody, notLeader}
 *   libraries  where each library is: {init, commit, place, placeHeld, statusView}
 *   counters   what the nodes count together: {run, abuse, snapshot}
 *   moves      libraries on their way to another node: {all() → {queue, done}, view, enqueue, finish, drain, rebalance}
 *
 * Loaded by: src/cluster/control.js. Tests: test/cluster-control.test.js, test/cluster-remove.test.js, test/cluster-ops.test.js,
 * test/cluster-api-routes.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const { NODE_RE } = require("./map");
const { createRouteTable } = require("../route-table");

/** What the ":name" parts of the paths below may hold; anything else is an unknown route. */
const PARAMS = { node: NODE_RE, move: /^mv_[A-Za-z0-9_-]{12}$/ };
const refuse = (status, message, code) => Object.assign(new Error(message), code ? { status, code } : { status });

function createClusterApi({ cfg, store, st, health, audit, http, libraries, counters, moves }) {
  const { send, readBody, notLeader } = http;
  const { init, commit, place, placeHeld, statusView } = libraries;
  const map = () => store.map;
  /** The answer to a change: the version the map has now (o: the committed operation, or null when nothing changed). */
  const changed = (o, more = {}) => Object.assign({ ok: true, version: o ? o.version : map().version }, more);

  /* ---------- the map and its numbers ---------- */
  /** GET mirror: everything a follower with its own data directory keeps a copy of. */
  function mirror({ res }) {
    let admin = null; try { admin = fs.readFileSync(path.join(cfg.dataDir, "_admin.json"), "utf8"); } catch (e) { admin = null; }
    return send(res, 200, { map: map().toJSON(), moves: moves.all(), admin, limits: counters.snapshot() });
  }
  /** GET map: the whole map, or with ?since=<version>&wait=<s> the operations after it (a long poll; the whole map when too old). */
  async function readMap({ req, res, q }) {
    if (!q.has("since")) return send(res, 200, { map: map().toJSON() });
    const since = Number(q.get("since")); const wait = Math.min(25, Math.max(0, Number(q.get("wait")) || 0)) * 1000;
    let ops = Number.isSafeInteger(since) ? map().since(since) : null;
    if (ops && !ops.length && wait) {
      let closed = false; req.on("close", () => { closed = true; });
      await store.wait(since, wait);
      if (closed) return res.destroy();
      if (!st.leader) return notLeader(res);
      ops = map().since(since);
    }
    return ops ? send(res, 200, { version: map().version, ops: ops.slice(0, 20000) }) : send(res, 200, { map: map().toJSON() });
  }
  /** GET history: the last ?n operations, namespaces shortened. */
  function history({ res, q }) {
    return send(res, 200, { version: map().version, history: map().history(Math.min(1000, Number(q.get("n")) || 100)).map(o => Object.assign({}, o, o.ns ? { ns: o.ns.slice(0, 12) } : {})) });
  }

  /* ---------- nodes ---------- */
  /** POST nodes: add a node to the map. */
  async function addNode({ req, res, actor }) {
    const b = await readBody(req); const id = String(b.id || "");
    const o = commit({ op: "node.add", node: id, set: { url: b.url, standby: b.standby || null, weight: b.weight === undefined ? 1 : Number(b.weight), dedicated: b.dedicated === true, state: b.state || "active" } }, actor);
    health.check().catch(() => {});
    return send(res, 200, { ok: true, version: o.version, node: map().node(id) });
  }
  /** POST nodes/:node: change the fields the body names. */
  async function setNode({ req, res, actor, params }) {
    const b = await readBody(req); const set = {};
    for (const k of ["url", "standby", "weight", "state", "dedicated"]) if (b[k] !== undefined) set[k] = b[k];
    const o = commit({ op: "node.set", node: params.node, set }, actor); health.check().catch(() => {});
    return send(res, 200, changed(o, { node: map().node(params.node) }));
  }
  /**
   * DELETE nodes/:node. Libraries the node holds but hasn't reported yet are placed first, so the map's "still holds
   * libraries" rule sees them; a node that can't be asked is removed only with ?force=1 (it is gone, its libraries come
   * from backups).
   */
  async function removeNode({ req, res, actor, params }) {
    const id = params.node;
    if (map().node(id)) {
      try { const k = await placeHeld(id); if (k) audit("cluster.place", { node: id, libraries: k, reason: "remove", actor }); }
      catch (e) { if (!/[?&]force=1(&|$)/.test(req.url || "")) return send(res, 409, { error: "node " + id + " can't be asked which libraries it holds; drain it, or remove it with ?force=1 if it is gone for good", code: "node_unreachable" }); }
    }
    return send(res, 200, changed(commit({ op: "node.remove", node: id }, actor)));
  }
  /** POST weight: a library's load weight (null: the default again). */
  async function setWeight({ req, res, actor }) {
    const b = await readBody(req);
    return send(res, 200, changed(commit({ op: "ns.weight", ns: String(b.ns || ""), weight: b.weight === null ? null : Number(b.weight) }, actor)));
  }

  /* ---------- moves ---------- */
  /** POST moves: queue a move of every placed namespace that starts with the prefix. */
  async function queueMoves({ req, res, actor }) {
    const b = await readBody(req); const prefix = String(b.prefix || "").toLowerCase(); const to = String(b.to || "");
    if (!/^[a-f0-9]{1,64}$/.test(prefix)) throw refuse(400, "prefix must be 1 to 64 hex digits of a namespace");
    if (!map().node(to)) throw refuse(404, "no node " + to);
    const matches = map().entries().filter(([ns]) => ns.startsWith(prefix));
    if (!matches.length) throw refuse(404, "no placed namespace starts with " + prefix, "no_match");
    const limit = Math.min(10000, Math.max(1, Number(b.max) || 1000));
    if (matches.length > limit) throw refuse(409, `${matches.length} namespaces match; give a longer prefix or max`, "too_many");
    const queued = []; for (const [ns] of matches) { const mv = moves.enqueue(ns, to, "move", actor); if (mv) queued.push(mv.id); }
    return send(res, 200, { queued, matched: matches.length });
  }
  /** POST moves/:move/cancel: only a move that has not started. */
  function cancelMove({ res, actor, params }) {
    const mv = moves.all().queue.find(m => m.id === params.move);
    if (!mv) return send(res, 404, { error: "no such queued move" });
    if (mv.phase !== "queued") return send(res, 409, { error: "the move is running; it finishes or fails on its own", code: "running" });
    moves.finish(mv, "cancelled", "cancelled by " + actor); return send(res, 200, { ok: true });
  }
  /** POST rebalance: at most maxMoves moves (1 to 1000, 10 when unset). */
  async function startRebalance({ req, res, actor }) {
    const b = await readBody(req); const max = Math.min(1000, Math.max(1, Number(b.maxMoves) || 10));
    return send(res, 200, moves.rebalance(max, actor));
  }

  const SMALL = 64 * 1024; // the largest body of the shared counters and abuse checks
  const ROUTES = createRouteTable([
    { on: "GET cluster/mirror", run: mirror },
    { on: "GET cluster/map", run: readMap },
    { on: "GET cluster/status", run: ({ res }) => send(res, 200, statusView()) },
    { on: "GET cluster/history", run: history },
    { on: "POST cluster/place", run: async ({ req, res }) => send(res, 200, place(await readBody(req))) },
    { on: "POST cluster/counters", run: async ({ req, res }) => send(res, 200, counters.run(await readBody(req, SMALL))) },
    { on: "POST cluster/abuse", run: async ({ req, res }) => send(res, 200, counters.abuse(await readBody(req, SMALL))) },
    { on: "POST cluster/init", run: async ({ req, res, actor }) => send(res, 200, await init(await readBody(req), actor)) },
    { on: "POST cluster/nodes", run: addNode },
    { on: "POST cluster/nodes/:node", run: setNode },
    { on: "DELETE cluster/nodes/:node", run: removeNode },
    { on: "POST cluster/weight", run: setWeight },
    { on: "GET cluster/moves", run: ({ res }) => { const { queue, done } = moves.all(); return send(res, 200, { queue: queue.map(moves.view), done: done.map(moves.view) }); } },
    { on: "POST cluster/moves", run: queueMoves },
    { on: "POST cluster/moves/:move/cancel", run: cancelMove },
    { on: "POST cluster/drain", run: async ({ req, res, actor }) => { const b = await readBody(req); return send(res, 200, await moves.drain(String(b.node || ""), actor)); } },
    { on: "POST cluster/rebalance", run: startRebalance },
  ]);
  const paramsOk = params => Object.entries(params).every(([name, v]) => PARAMS[name].test(v));

  /** Answer one /cluster/… request (its caller has checked who asks; see the header). */
  return async function clusterApi(req, res, url, actor) {
    if (!st.leader) return notLeader(res); // a follower's map, moves and limits may be behind
    const hit = ROUTES.find(req.method, url.pathname.split("/").slice(1));
    if (!hit || !paramsOk(hit.params)) return send(res, 404, { error: "not found" });
    return hit.route.run({ req, res, q: url.searchParams, actor, params: hit.params });
  };
}

module.exports = { createClusterApi };
