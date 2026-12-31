"use strict";
/**
 * The hosted-service edge (package p-edge): the public status page (src/edge-status.js), abuse controls
 * (src/edge-abuse.js) and abuse reports on published pages (src/edge-reports.js), wired into the app with three small
 * hooks in src/app.js (adminRoute, publicRoute, the returned `edge`) and one in src/node-metrics.js (metrics, job state).
 * Settings: src/edge-config.js. Everything is off by default; off, no route answers (they fall through to 404) and no
 * timer runs. Node built-ins only. Docs: docs/OPERATIONS.md "Hosted service: status page and abuse controls".
 *
 * Routes when on:
 *   status page   GET <TRELLIS_SYNC_STATUS_PATH>, .json, /feed.atom             (src/edge-status.js)
 *   abuse         GET /v1/abuse/challenge?kind=<kind>  → a proof-of-work challenge (only with TRELLIS_SYNC_ABUSE_POW on)
 *   reports       GET|POST /p/<slug>/report                                      (src/edge-reports.js)
 *   admin         /admin/api/status/incidents…, /admin/api/abuse/{bans,stats,reports}… (src/admin.js authorize: a full
 *                 administrator session; writes need the CSRF header for a cookie session; 401 without one)
 *     GET    /admin/api/abuse/bans                    → {bans: [{key, kind, until, at, reason, by}]}
 *     POST   /admin/api/abuse/bans  {key, minutes?, reason?}   ban (key: ip:… | net:… | email:… | domain:… | ns:…)
 *     DELETE /admin/api/abuse/bans/<key>              lift a ban (key percent-encoded)
 *     GET    /admin/api/abuse/stats                   → counters (checks, refusals, proof of work, bans)
 *
 * Other modules (the accounts code) reach the abuse controls as app.edge.abuse (always present: check() answers allow
 * while TRELLIS_SYNC_ABUSE is off) and read the client address with app.edge.clientIp(req).
 *
 * API: createEdge({config, store, audit, logger, clock, admin, ha, publish, clientIp, publicBase, nodeMap, isDraining}) →
 * {enabled, abuse, status, reports, adminRoute, publicRoute, setJobSource(fn), start(), stop(), clientIp};
 * registerMetrics(registry, getApp). Tests: server/test/status-page*.test.js, abuse*.test.js.
 */
const { createAbuse, KINDS } = require("./edge-abuse");
const { createStatus } = require("./edge-status");
const { createReports } = require("./edge-reports");
const { dropTrailingSlash, HttpError } = require("./http-util");
const { createLimiter, ipKey } = require("./security");

function createEdge({ config, store, audit = () => {}, logger = null, clock = () => new Date(), admin, ha, publish, clientIp, publicBase, nodeMap = null, isDraining = () => false }) {
  const dataDir = store.dataDir;
  // in a cluster: every node of the node map probed at GET /ready (src/cluster/health.js), reported by node id only
  let health = null;
  const nodes = nodeMap ? async () => {
    if (!health) health = require("./cluster/health").createHealth({ nodes: () => { const m = nodeMap(); return m ? m.nodes() : []; } });
    await health.check();
    return Object.entries(health.view()).map(([id, v]) => ({ id, ready: !!v.ready }));
  } : null;
  const abuse = createAbuse({ config, dataDir, clock, audit, logger });
  let jobSource = null;
  const status = config.statusPage ? createStatus({ config, dataDir, clock, audit, logger, probes: {
    api: async () => { if (isDraining()) return false; const r = await ha.readyAnswer(); return !!r.ready; },
    jobs: () => (jobSource ? jobSource() : {}),
    nodes: nodes ? async () => nodes() : null,
  } }) : null;
  const reports = config.abuseReports && config.publish !== false ? createReports({ config, dataDir, clock, audit, publish, abuse: abuse.enabled ? abuse : null }) : null;
  const enabled = !!(status || abuse.enabled || reports);
  const challengeRate = createLimiter(60000, 30, () => clock().getTime());

  /** /admin/api/status/… and /admin/api/abuse/… → whether it answered (the rest goes on to src/admin.js). */
  async function adminRoute(req, res, url, { readJson, send }) {
    const p = dropTrailingSlash(url.pathname);
    const m = /^\/admin\/api\/(status|abuse)(\/.*)?$/.exec(p); if (!m) return false;
    const part = (m[2] || "").split("/").slice(1).map(s => { try { return decodeURIComponent(s); } catch (e) { throw new HttpError(400, "invalid percent-encoding in the path"); } });
    const M = req.method;
    res.setHeader("Cache-Control", "no-store");
    const authorize = write => admin.authorize(req, write);
    if (m[1] === "status") { if (status && await status.adminRoute(req, res, part, M, { readJson, send, authorize })) return true; return false; }
    if (reports && await reports.adminRoute(req, res, part, M, { readJson, send, authorize })) return true;
    if (!abuse.enabled) return false;
    if (part[0] === "stats" && part.length === 1 && M === "GET") { await authorize(false); send(res, 200, abuse.stats()); return true; }
    if (part[0] !== "bans") return false;
    if (part.length === 1 && M === "GET") { await authorize(false); send(res, 200, { bans: abuse.bans() }); return true; }
    const me = await authorize(true);
    if (part.length === 1 && M === "POST") {
      const b = await readJson(req, 4096);
      if (!b || typeof b.key !== "string") throw new HttpError(400, "send {key, minutes?, reason?}", { code: "bad_request" });
      if (b.minutes !== undefined && !(Number.isInteger(b.minutes) && b.minutes >= 1 && b.minutes <= 43200)) throw new HttpError(400, "minutes is 1 to 43200", { code: "bad_minutes" });
      let ban; try { ban = abuse.ban(b.key.trim(), b.minutes, typeof b.reason === "string" ? b.reason : "", "admin:" + me.id); } catch (e) { throw new HttpError(400, e.message, { code: "bad_key" }); }
      send(res, 201, Object.assign({}, ban, { until: new Date(ban.until).toISOString(), at: new Date(ban.at).toISOString() })); return true;
    }
    if (part.length === 2 && M === "DELETE") {
      if (!abuse.unban(part[1])) throw new HttpError(404, "no such ban");
      send(res, 200, { ok: true }); return true;
    }
    throw new HttpError(405, "method not allowed");
  }

  /** The public routes (status page, challenges, reports) → whether it answered. ctx: {ip (rate-limit key), send, tooMany}. */
  async function publicRoute(req, res, url, { ip, send, tooMany }) {
    const p = url.pathname;
    if (status && (p === config.statusPath || p.startsWith(config.statusPath + ".") || p.startsWith(config.statusPath + "/"))) {
      if (tooMany && tooMany()) return true;
      if (await status.route(req, res, url, send, publicBase(req))) return true;
    }
    if (abuse.enabled && config.abusePow !== "off" && (p === "/v1/abuse/challenge" || p === "/v1/abuse/challenge/")) {
      if (req.method !== "GET") { send(res, 405, { error: "GET only" }, { Allow: "GET" }); return true; }
      if (challengeRate.exceeded(ip)) { send(res, 429, { error: "too many challenges; try again later" }, { "Retry-After": "60", "Cache-Control": "no-store" }); return true; }
      const kind = url.searchParams.get("kind") || "";
      if (!KINDS.includes(kind)) throw new HttpError(400, "kind is one of " + KINDS.join(", "), { code: "bad_kind" });
      send(res, 200, abuse.challenge(kind, clientIp(req)), { "Cache-Control": "no-store" }); return true;
    }
    if (reports && p.startsWith("/p/") && p.includes("/report") && await reports.publicRoute(req, res, p, { ip: clientIp(req), send })) return true;
    return false;
  }

  return {
    enabled, abuse, status, reports, adminRoute, publicRoute,
    /** The job counters' source (src/node-metrics.js jobState): {name: {fails, lastOkAt, lastRunAt}}. */
    setJobSource(fn) { jobSource = typeof fn === "function" ? fn : null; },
    start() { if (status) status.start(); },
    stop() { if (status) status.stop(); if (abuse.enabled) abuse.flush(); },
    /** The client address of a request as the server's limits see it (behind trusted proxies, in a cluster), and its key. */
    clientIp, ipKey: req => ipKey(clientIp(req)),
  };
}

/* ---------- metrics (src/node-metrics.js calls this once per registry) ---------- */
const ACTIONS = ["allow", "delay", "deny"];
/**
 * The edge's metrics on reg, read from the live app at every scrape: trellis_abuse_checks_total{kind, action},
 * trellis_abuse_denied_total{reason}, trellis_abuse_bans, trellis_abuse_bans_total, trellis_abuse_pow_total{result}.
 * @param {any} reg @param {() => any} getApp
 */
function registerMetrics(reg, getApp) {
  const { REASONS } = require("./edge-abuse");
  const checks = reg.counter("trellis_abuse_checks_total", "Abuse-control checks, by kind and verdict.", { labels: { kind: KINDS, action: ACTIONS }, maxSeries: KINDS.length * ACTIONS.length });
  const denied = reg.counter("trellis_abuse_denied_total", "Abuse-control refusals and delays, by reason.", { labels: { reason: REASONS }, maxSeries: REASONS.length + 1 });
  const bans = reg.gauge("trellis_abuse_bans", "Temporary bans in force.");
  const bansTotal = reg.counter("trellis_abuse_bans_total", "Temporary bans made since start (automatic and by administrators).");
  const pow = reg.counter("trellis_abuse_pow_total", "Proof-of-work challenges, by result.", { labels: { result: ["issued", "solved", "failed"] }, maxSeries: 3 });
  reg.addCollector(() => {
    const a = getApp(); const ab = a && a.edge && a.edge.abuse;
    if (!ab || !ab.enabled) return;
    const s = ab.stats();
    for (const [k, n] of Object.entries(s.checks)) { const [kind, action] = k.split("|"); checks.set({ kind, action }, n); }
    for (const [reason, n] of Object.entries(s.denied)) denied.set({ reason }, n);
    bans.set({}, s.bans); bansTotal.set({}, s.bansTotal);
    for (const r of ["issued", "solved", "failed"]) pow.set({ result: r }, s.pow[r]);
  });
}

module.exports = { createEdge, registerMetrics };
