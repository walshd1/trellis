"use strict";
/**
 * The in-process message adapter (src/bus/index.js; the ADAPTER CONTRACT is in that file's header). It moves bytes between
 * subscriptions in this process exactly as a broker adapter would: queue (competing consumers, one delivery per group,
 * kept until a group consumes it), broadcast (every subscription, nothing kept), log (an ordered, retained list per
 * topic; a new group reads it from the start, each group in order). A rejected delivery is redelivered with attempt + 1.
 * Node built-ins only, no I/O.
 *
 * Used by the tests as the fake broker (several adapters on one hub stand for several processes on one broker; hub.down
 * stands for an outage; hub.inject puts raw bytes on a topic: a forged or tampered message), and by anyone who wants the
 * whole bus pipeline (envelope, signature, retries, dead letters, outbox) without a broker: TRELLIS_BUS=memory itself does
 * not use it (src/bus/index.js dispatches in-process directly, keeping today's semantics).
 *
 * API: create(opts = {hub, redeliveryMs}, {logger}) → Adapter; createHub() → {down, setDown(bool), inject(topic, value,
 * {key, id, headers}), records(topic) → [record], stats()}.
 */

/** A shared "broker": topics with their retained records and consumer groups. */
function createHub() {
  const topics = new Map(); // name → {log: [records] (log mode), orphan: [records] (queue records no group took yet), groups: Map}
  const pumps = new Set();
  let seq = 0;
  const hub = {
    down: false,
    published: 0,
    topic(name) { let t = topics.get(name); if (!t) { t = { log: [], all: [], orphan: [], groups: new Map(), mode: null }; topics.set(name, t); } return t; },
    setDown(v) { hub.down = !!v; if (!hub.down) for (const p of [...pumps]) p(); },
    /** Raw bytes onto a topic, as if a producer had published them (tests: forged and tampered messages). */
    inject(name, value, { key = null, id = "raw-" + (++seq), headers = {}, mode = null } = {}) { return hub.put(name, { id, key, value: Buffer.from(value), headers: Object.assign({}, headers), attempt: 1 }, mode); },
    put(name, rec, mode) {
      const t = hub.topic(name); if (mode && !t.mode) t.mode = mode;
      hub.published++; t.all.push(rec); if (t.all.length > 10000) t.all.shift();
      const m = t.mode || mode || "queue";
      if (m === "log") t.log.push(rec);
      if (m === "queue") { if (!t.groups.size) t.orphan.push(rec); else for (const g of t.groups.values()) g.pending.push(Object.assign({}, rec)); }
      if (m === "broadcast") for (const g of t.groups.values()) g.pending.push(Object.assign({}, rec));
      for (const g of t.groups.values()) g.pump();
    },
    records: name => (topics.get(name) ? topics.get(name).all.slice() : []), // everything published on a topic (tests)
    addPump: p => pumps.add(p), dropPump: p => pumps.delete(p),
    stats: () => ({ topics: topics.size, published: hub.published }),
  };
  return hub;
}

/** One adapter on a hub (see the header). */
function create(opts = {}, { logger = null } = {}) {
  void logger;
  const hub = opts.hub || createHub();
  const redeliveryMs = opts.redeliveryMs == null ? 5 : opts.redeliveryMs;
  let started = false;
  const mine = new Set(); // this adapter's subscriptions
  const unavailable = () => Object.assign(new Error("message broker unavailable"), { code: "bus_unavailable" });

  return {
    hub,
    async start() { if (hub.down) throw unavailable(); started = true; },
    async stop() { started = false; for (const s of [...mine]) await s.close(); },
    async publish(topic, value, { key = null, id, headers = {} } = {}) {
      if (!started || hub.down) throw unavailable();
      if (!Buffer.isBuffer(value)) throw new TypeError("value must be a Buffer");
      hub.put(topic, { id, key, value: Buffer.from(value), headers: Object.assign({}, headers), attempt: 1 });
    },
    async subscribe(topic, { group, mode, concurrency = 1, onMessage }) {
      if (!started || hub.down) throw unavailable();
      const t = hub.topic(topic); if (!t.mode) t.mode = mode;
      let g = t.groups.get(group);
      const fresh = !g;
      if (!g) {
        g = { subs: [], pending: [], inflight: 0, rr: 0, offset: 0, pump: null };
        g.pump = () => pump(t, g);
        t.groups.set(group, g); hub.addPump(g.pump);
        if (mode === "queue" && t.orphan.length) { g.pending.push(...t.orphan); t.orphan = []; }
      }
      const sub = { onMessage, concurrency: mode === "log" ? 1 : Math.max(1, concurrency), open: true };
      g.subs.push(sub);
      if (fresh && mode === "log") g.offset = 0;
      const handle = {
        async close() {
          sub.open = false; g.subs = g.subs.filter(s => s !== sub); mine.delete(handle);
          if (!g.subs.length && mode === "broadcast") { t.groups.delete(group); hub.dropPump(g.pump); }
        },
      };
      mine.add(handle);
      g.pump();
      return handle;
    },
    health: () => ({ ok: started && !hub.down, detail: hub.down ? "broker down" : started ? "in-process" : "not started" }),
  };

  /** Deliver what a group may take now. */
  function pump(t, g) {
    if (hub.down) return;
    const live = g.subs.filter(s => s.open);
    if (!live.length) return;
    const cap = live.reduce((n, s) => n + s.concurrency, 0);
    while (g.inflight < cap) {
      let rec;
      if (t.mode === "log") { if (g.inflight || g.offset >= t.log.length) return; rec = Object.assign({}, t.log[g.offset], { attempt: g.attempt || t.log[g.offset].attempt || 1 }); }
      else { rec = g.pending.shift(); if (!rec) return; }
      const sub = live[g.rr++ % live.length];
      g.inflight++;
      Promise.resolve().then(() => sub.onMessage({ id: rec.id, key: rec.key, value: Buffer.from(rec.value), headers: Object.assign({}, rec.headers), attempt: rec.attempt }))
        .then(() => { g.inflight--; if (t.mode === "log") { g.offset++; g.attempt = 1; } setImmediate(g.pump); },
          () => {
            g.inflight--;
            if (t.mode === "log") g.attempt = (g.attempt || 1) + 1; else g.pending.unshift(Object.assign({}, rec, { attempt: rec.attempt + 1 }));
            const tm = setTimeout(g.pump, redeliveryMs); if (tm.unref) tm.unref();
          });
    }
  }
}

module.exports = { create, createHub };
