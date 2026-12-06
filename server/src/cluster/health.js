"use strict";
/**
 * Health checks of the nodes for the proxy and the control node (package o-scale; docs/SCALING-PLAN.md §4). Node
 * built-ins only.
 *
 * Every intervalMs each node of the map and its standby (wave N: url and standby) are asked GET /ready (timeout 1.5 s).
 * The member that answers 200 is the one to use, so a promotion needs no address change; when both answer 200 (two
 * primaries for a moment) the higher epoch (X-Trellis-Epoch) wins and the pair is flagged split. A node with no ready
 * member answers null (the proxy says 503 + Retry-After for its libraries). The first check of a node runs at once.
 *
 * API: createHealth({nodes: () => [{id, url, standby}], intervalMs, logger}) → {base(id) → url | null, ready(id),
 * check() → Promise, start(), stop(), view() → {id: {ready, member, epoch, split, at}}}. Tests: test/o-cluster.test.js.
 */
const net = require("./net");

function createHealth({ nodes, intervalMs = 2000, logger = null }) {
  const state = new Map(); // id → {ready, member, epoch, split, at, url, standby}
  let timer = null, running = null;
  /** Ask one address's /ready → {ok, epoch}. */
  async function probe(url) {
    if (!url) return { ok: false, epoch: -1 };
    try { const r = await net.request(url + "/ready", { timeoutMs: 1500 }); return { ok: r.status === 200, epoch: Number(r.headers["x-trellis-epoch"]) || 0 }; }
    catch (e) { return { ok: false, epoch: -1 }; }
  }
  /** Check every node once (the checks of one round run in parallel). */
  async function check() {
    if (running) return running;
    running = (async () => {
      const list = nodes();
      const seen = new Set();
      await Promise.all(list.map(async n => {
        seen.add(n.id);
        const [a, b] = await Promise.all([probe(n.url), probe(n.standby)]);
        let member = null, epoch = -1;
        if (a.ok && (!b.ok || a.epoch >= b.epoch)) { member = n.url; epoch = a.epoch; } else if (b.ok) { member = n.standby; epoch = b.epoch; }
        const prev = state.get(n.id);
        const s = { ready: !!member, member, epoch, split: a.ok && b.ok, at: Date.now(), url: n.url, standby: n.standby || null };
        if (prev && prev.ready !== s.ready && logger) logger[s.ready ? "info" : "warn"]("node readiness changed", { node: n.id, ready: s.ready });
        state.set(n.id, s);
      }));
      for (const id of [...state.keys()]) if (!seen.has(id)) state.delete(id);
    })().finally(() => { running = null; });
    return running;
  }
  return {
    /** The address to use for node id (its ready member), or null. A node never checked yet: its primary address. */
    base(id) { const s = state.get(id); if (s) return s.member; const n = nodes().find(x => x.id === id); return n ? n.url : null; },
    ready: id => !!(state.get(id) || {}).ready,
    check,
    /** Mark a node not ready now (a connection to it failed); the next round checks it again. */
    fail(id) { const s = state.get(id); if (s) { s.member = null; s.ready = false; } setImmediate(() => check().catch(() => {})); },
    start() { check().catch(() => {}); timer = setInterval(() => { check().catch(() => {}); }, intervalMs); if (timer.unref) timer.unref(); },
    stop() { clearInterval(timer); },
    view: () => Object.fromEntries([...state].map(([id, s]) => [id, { ready: s.ready, member: s.member === s.url ? "primary" : s.member ? "standby" : null, epoch: s.epoch, split: s.split, at: new Date(s.at).toISOString() }])),
  };
}

module.exports = { createHealth };
