"use strict";
/**
 * Where the sync server's own code meets the message bus (src/bus/index.js; docs/OPERATIONS.md "Message bus"). src/app.js
 * calls these once at start; every hook only adds a publish next to what the code did before, never in its place, and
 * never fails or delays the operation it watches (bus.emit does not reject and is not awaited).
 *
 *   libraryChanged(service)  after every write path of the service (putData, mutate, capture, emailIn, a delta that changed
 *                            something): trellis.event.library-changed {ns, seq, kind, by, at, node}. Ids and a sequence
 *                            number only: never a title, a note or a snapshot.
 *   audit(fn) → fn′          the audit function, also emitting trellis.event.audit for each chained line (seq, hash, event,
 *                            actor, result, time, namespace prefix), trellis.event.connect for the connect endpoint's
 *                            events, and trellis.cluster.revoke for revocations (secret.revoke, device.remove,
 *                            admin.session-revoke).
 *   secretsCreated(store)    in a cluster with a broker: trellis.cluster.cache-invalidate {scope: "lookup", h} after a secret
 *                            is created (sealed topic), so routing proxies forget a cached "unknown" answer for its hash.
 *   email(send)              the trellis.job.email handler (src/integrations.js and the hosted accounts' mail publish jobs).
 *
 * API: createWiring({bus, config, logger}) → {libraryChanged, audit, secretsCreated, email}. Tests: test/bus-wiring.test.js.
 */
const crypto = require("node:crypto");

const NS_RE = /^[a-f0-9]{64}$/;
const DEV_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const KINDS = ["putData", "mutate", "capture", "emailIn", "formIn", "delta"]; // every write path of src/service.js (test/write-hooks.test.js)
const REVOKE = { "secret.revoke": "secret", "device.remove": "device", "admin.session-revoke": "admin-session" };

function createWiring({ bus, config = {}, logger = null }) {
  const node = config.cluster && config.cluster.nodeId ? config.cluster.nodeId : undefined;
  let seq = 0;
  const cleanDev = v => (typeof v === "string" && DEV_RE.test(v) ? v : null);

  function libraryChanged(service) {
    for (const kind of KINDS) {
      const f = service[kind]; if (typeof f !== "function") continue;
      service[kind] = async function (ns, ...args) {
        const r = await f.call(this, ns, ...args);
        try {
          if (typeof ns === "string" && NS_RE.test(ns) && !(kind === "delta" && !(r && r.changed))) {
            const by = kind === "putData" ? cleanDev((args[1] && args[1].device) || (args[0] && args[0].deviceId)) : kind === "delta" ? cleanDev((args[1] && args[1].device) || (args[0] && args[0].device)) : null;
            bus.emit("trellis.event.library-changed", Object.assign({ ns, seq: ++seq, kind, at: Date.now() }, by ? { by } : {}, node ? { node } : {}), { key: ns });
          }
        } catch (e) { /* never fail the write */ }
        return r;
      };
    }
    return service;
  }

  function audit(fn) {
    return function busAudit(event, fields = {}) {
      const rec = fn(event, fields);
      try {
        const f = fields || {};
        if (rec && Number.isSafeInteger(rec.seq) && /^[A-Za-z0-9._:-]{1,80}$/.test(String(event))) {
          bus.emit("trellis.event.audit", Object.assign({ seq: rec.seq, event: String(event), actor: String(rec.actor || "server").slice(0, 120), result: /^[a-z_]{1,16}$/.test(String(rec.result)) ? rec.result : "other", at: String(rec.t || new Date().toISOString()) },
            typeof rec.h === "string" && NS_RE.test(rec.h) ? { h: rec.h } : {}, typeof rec.ns === "string" && /^[a-f0-9]{1,12}$/.test(rec.ns) ? { ns: rec.ns } : {}, node ? { node } : {}), { key: node || "server" });
        }
        if (/^connect\./.test(String(event)) && typeof f.ns === "string" && NS_RE.test(f.ns)) {
          const c = { event: String(event).slice(0, 64), ns: f.ns, at: Date.now() };
          if (typeof f.provider === "string") c.provider = f.provider;
          if (typeof f.operation === "string") c.operation = f.operation;
          if (typeof f.connection === "string") c.connection = f.connection;
          if (Number.isInteger(f.status)) c.status = f.status;
          if (typeof f.result === "string" && /^[a-z_]{1,16}$/.test(f.result)) c.result = f.result;
          bus.emit("trellis.event.connect", c, { key: f.ns });
        }
        const scope = REVOKE[event];
        if (scope) {
          const r = { scope };
          if (typeof f.ns === "string" && NS_RE.test(f.ns)) r.ns = f.ns;
          if (typeof f.kind === "string" && /^[a-z0-9-]{1,40}$/.test(f.kind)) r.kind = f.kind;
          const id = f.id || f.device || (typeof f.target === "string" && scope === "admin-session" ? (/^session:(\S+)/.exec(f.target) || [])[1] : undefined);
          if (typeof id === "string" && id !== "all" && /^[A-Za-z0-9_.:-]{1,200}$/.test(id)) r.id = id;
          bus.emit("trellis.cluster.revoke", r, { key: r.ns || null });
        }
      } catch (e) { /* never fail the audited action */ }
      return rec;
    };
  }

  function secretsCreated(store) {
    if (!bus.brokered || !config.cluster) return store;
    const c0 = store.createSecret.bind(store);
    store.createSecret = async function (ns, kind, opts = {}) {
      const r = await c0(ns, kind, opts);
      try { if (r && typeof r.secret === "string") bus.emit("trellis.cluster.cache-invalidate", { scope: "lookup", h: crypto.createHash("sha256").update(r.secret).digest("hex") }); } catch (e) { /* never fail */ }
      return r;
    };
    return store;
  }

  /** Register the e-mail job's handler: send(to, subject, text, kind) → Promise (the server's mailer). */
  function email(send) {
    return bus.subscribe("trellis.job.email", { group: "trellis-jobs", handler: m => send(m.payload.to, m.payload.subject, m.payload.text, m.payload.kind || "") });
  }
  void logger;
  return { libraryChanged, audit, secretsCreated, email };
}

module.exports = { createWiring };
