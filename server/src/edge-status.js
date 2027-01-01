"use strict";
/**
 * The public status page (package p-edge; TRELLIS_SYNC_STATUS_PAGE=1). Node built-ins only. Docs: docs/OPERATIONS.md
 * "Hosted service: status page and abuse controls".
 *
 *   GET|HEAD <path>            HTML: no script, no external assets, light and dark (prefers-color-scheme), CSP by hash
 *   GET|HEAD <path>.json       the same as JSON (CORS: any origin; it is public)
 *   GET|HEAD <path>/feed.atom  incidents and maintenance as an Atom feed
 * <path> is TRELLIS_SYNC_STATUS_PATH (default /status). Answers are cacheable (public, max-age 30; the feed 300).
 *
 * What it shows (nothing secret: no addresses, library counts, tenants or versions): an overall state and one per
 * component, uptime over 24 hours, 7 days and 90 days, a 90-day bar per component, active and recent incidents (14 days)
 * and scheduled or running maintenance. Components: "api" (Sync API: this server answers /ready), "web" (Web app: only
 * when the server serves it), "push" (Web Push and webhooks job), "email" (e-mail delivery: only when SMTP or GOV.UK Notify
 * is configured; the reminders job that sends it), "jobs" (integrations jobs), and in a cluster each node's ready state by
 * its node id (probed GET /ready, never its address). A job counts degraded after 3 failed runs in a row, partial outage
 * after 10. An open incident's component states and running maintenance override the measured state.
 *
 * Uptime samples. Once a minute each component's state is sampled: 1 up (operational, degraded), 3 partial outage (half
 * up), 0 down, 2 maintenance (left out of the sums). Per component the last 1440 minute samples and 2161 hourly sums
 * [2 × up, samples, maintenance] are kept (bounded) in DATA_DIR/_status-samples.json (written every 5 minutes and on
 * shutdown). A minute without a sample after the first one (the server was not running) counts as down; the current
 * minute counts once it is sampled. uptime =
 * up / (expected minutes − maintenance minutes); 24 hours from the minutes, 7 and 90 days from the hourly sums.
 *
 * Incidents and maintenance (operators, through the admin authentication of src/admin.js; every change audited
 * status.incident-*): DATA_DIR/_status.json (mode 0600, replicated). At most 500 entries (the oldest closed ones go
 * first), 100 updates each; a title of at most 200 and a message of at most 5000 characters, shown as escaped text.
 *   GET    /admin/api/status/incidents                 → {incidents}
 *   POST   /admin/api/status/incidents                 {kind: incident | maintenance, title, impact, status, message,
 *                                                       components: [id] | {id: degraded | partial_outage | major_outage},
 *                                                       startsAt?, endsAt?} → 201 the entry
 *   PATCH  /admin/api/status/incidents/<id>            {title?, impact?, components?, startsAt?, endsAt?}
 *   POST   /admin/api/status/incidents/<id>/updates    {status, message} → the entry (resolved / completed closes it)
 *   DELETE /admin/api/status/incidents/<id>
 * Incident statuses: investigating, identified, monitoring, resolved; impact minor | major | critical (the default
 * component state: degraded | partial_outage | major_outage). Maintenance: scheduled (active between startsAt and endsAt),
 * in_progress, completed.
 *
 * API: createStatus({config, dataDir, clock, audit, logger, probes}) with probes: {api() → Promise<bool>, jobs() →
 * {name: {fails, lastOkAt, lastRunAt}}, nodes() → Promise<[{id, ready}]>} → {route(req, res, url, send) → handled?,
 * adminRoute(req, res, part, M, {readJson, send, authorize}) → handled?, sample() → Promise, view(), start(), stop()};
 * pure helpers createSamples, uptimeOf, render, atom. Tests: server/test/status-page.test.js, status-page-uptime.test.js, http-error-coded.test.js (HEC-02: each admin refusal).
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");
const { dropTrailingSlash, HttpError, htmlEsc: esc } = require("./http-util");
const HAF = require("./ha-feed");
const { createRouteTable } = require("./route-table");
const { writeState } = require("./durable-file"); // temporary file 0600, fsynced, renamed over it (SRV-05)

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const FILE = "_status.json", SAMPLES = "_status-samples.json";
const MAX_ENTRIES = 500, MAX_UPDATES = 100, TITLE_MAX = 200, MSG_MAX = 5000, RECENT_MS = 14 * DAY, AHEAD_MS = 30 * DAY;
const MINUTES = 1440, HOURS = 90 * 24 + 1;
const STATES = ["operational", "degraded", "partial_outage", "major_outage", "maintenance"];
const RANK = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, major_outage: 4 };
const LABEL = { operational: "Operational", degraded: "Degraded performance", partial_outage: "Partial outage", major_outage: "Major outage", maintenance: "Under maintenance" };
const OVERALL = { operational: "All systems operational", degraded: "Some systems are degraded", partial_outage: "Partial outage", major_outage: "Major outage", maintenance: "Maintenance in progress" };
const INC_STATUS = ["investigating", "identified", "monitoring", "resolved"], MNT_STATUS = ["scheduled", "in_progress", "completed"];
const IMPACT = { minor: "degraded", major: "partial_outage", critical: "major_outage" };
const COMP_NAMES = { api: "Sync API", web: "Web app", push: "Push notifications", email: "E-mail delivery", jobs: "Integrations" };
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NODE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, n);
const iso = t => new Date(t).toISOString();

/* ---------- uptime samples ---------- */
/** A sample code for a state: 1 up, 3 partial, 0 down, 2 maintenance. */
const codeOf = st => (st === "maintenance" ? 2 : st === "partial_outage" ? 3 : st === "major_outage" ? 0 : 1);
/**
 * The rolling sample store: per component a ring of minute samples [minute, code] (≤ 1440) and hourly sums
 * [hour, 2·up, n, maint] (≤ 2161). add(comp, code, t) ignores a second sample of the same minute.
 * @param {object} [snap] a saved store (toJSON())
 */
function createSamples(snap) {
  const s = { first: null, c: {} };
  if (snap && typeof snap === "object") {
    s.first = Number.isFinite(snap.first) ? snap.first : null;
    for (const [k, v] of Object.entries(snap.c || {})) {
      if (!/^[a-z0-9:-]{1,40}$/.test(k) || !v) continue;
      const m = Array.isArray(v.m) ? v.m.filter(x => Array.isArray(x) && Number.isInteger(x[0]) && [0, 1, 2, 3].includes(x[1])).slice(-MINUTES) : [];
      const h = Array.isArray(v.h) ? v.h.filter(x => Array.isArray(x) && x.length === 4 && x.every(Number.isInteger)).slice(-HOURS) : [];
      s.c[k] = { m, h };
    }
  }
  return {
    add(comp, code, t) {
      const mi = Math.floor(t / MIN), hi = Math.floor(t / HOUR);
      if (s.first === null) s.first = mi;
      const c = s.c[comp] || (s.c[comp] = { m: [], h: [] });
      const lastM = c.m[c.m.length - 1];
      if (lastM && lastM[0] >= mi) return false;
      c.m.push([mi, code]); if (c.m.length > MINUTES) c.m.splice(0, c.m.length - MINUTES);
      let lastH = c.h[c.h.length - 1];
      if (!lastH || lastH[0] !== hi) { lastH = [hi, 0, 0, 0]; c.h.push(lastH); if (c.h.length > HOURS) c.h.splice(0, c.h.length - HOURS); }
      lastH[1] += code === 1 ? 2 : code === 3 ? 1 : 0; lastH[2]++; if (code === 2) lastH[3]++;
      return true;
    },
    /** Uptime of comp over the last windowMs at t, in percent (null before the first sample). */
    uptime(comp, windowMs, t) { return uptimeOf(s, comp, windowMs, t); },
    /** Per day (oldest first, n days ending today): uptime percent or null without samples that day. */
    days(comp, n, t) {
      const c = s.c[comp]; const today = Math.floor(t / DAY); const out = [];
      for (let d = today - n + 1; d <= today; d++) {
        let u2 = 0, k = 0, mt = 0;
        if (c) for (const h of c.h) if (Math.floor(h[0] / 24) === d) { u2 += h[1]; k += h[2]; mt += h[3]; }
        out.push(k ? (k - mt > 0 ? Math.round((u2 / 2) / (k - mt) * 10000) / 100 : 100) : null);
      }
      return out;
    },
    comps: () => Object.keys(s.c),
    toJSON: () => s,
  };
}
/** Uptime percent of comp in store s over the windowMs before t (see the header); null without samples. */
function uptimeOf(s, comp, windowMs, t) {
  const c = s.c[comp]; if (!c || s.first === null) return null;
  const nowMin = Math.floor(t / MIN);
  let u2 = 0, mt = 0, from;
  if (windowMs <= DAY) {
    from = nowMin - Math.floor(windowMs / MIN) + 1;
    for (const [m, code] of c.m) if (m >= from && m <= nowMin) { u2 += code === 1 ? 2 : code === 3 ? 1 : 0; if (code === 2) mt++; }
  } else {
    const nowHour = Math.floor(t / HOUR), fromHour = nowHour - Math.floor(windowMs / HOUR) + 1;
    from = fromHour * 60;
    for (const h of c.h) if (h[0] >= fromHour && h[0] <= nowHour) { u2 += h[1]; mt += h[3]; }
  }
  const lastM = c.m[c.m.length - 1];
  const endMin = lastM && lastM[0] >= nowMin ? nowMin : nowMin - 1; // the current minute counts once it has its sample
  const expected = endMin - Math.max(from, s.first) + 1;
  if (expected <= 0) return null;
  const denom = expected - mt;
  if (denom <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((u2 / 2) / denom * 10000) / 100));
}

/* ---------- incidents ---------- */
/** A component-state map from a request: [id] (impact's default state) or {id: state}; only known ids. */
function cleanComponents(v, impact, known) {
  const def = IMPACT[impact] || "degraded"; const out = {};
  if (Array.isArray(v)) { for (const id of v.slice(0, 50)) if (typeof id === "string" && known(id)) out[id] = def; }
  else if (v && typeof v === "object") { for (const [id, st] of Object.entries(v).slice(0, 50)) if (known(id) && ["degraded", "partial_outage", "major_outage"].includes(st)) out[id] = st; }
  else if (v !== undefined && v !== null) throw HttpError.coded(400, "bad_components", "components is a list of component ids or {id: degraded | partial_outage | major_outage}");
  return out;
}
/** An optional ISO time from a request → ms, or null; 400 when malformed. */
function timeOf(v, name) {
  if (v === undefined || v === null || v === "") return null;
  const t = Date.parse(String(v).slice(0, 40));
  if (!Number.isFinite(t) || t < Date.UTC(2000, 0, 1) || t > Date.UTC(2200, 0, 1)) throw HttpError.coded(400, "bad_time", `${name} is not a date and time`);
  return t;
}
/** Whether entry e is open (an unresolved incident, or maintenance not completed). */
const isOpen = e => (e.kind === "maintenance" ? e.status !== "completed" : e.status !== "resolved");
/** Whether maintenance e is running at t. */
const running = (e, t) => e.kind === "maintenance" && (e.status === "in_progress" || (e.status === "scheduled" && e.startsAt && e.startsAt <= t && (!e.endsAt || t < e.endsAt)));

/* ---------- rendering ---------- */
const CSS = `:root{color-scheme:light dark;--bg:#fff;--fg:#1d1d1f;--mut:#5f6368;--line:#d9dce1;--card:#f6f7f9;--ok:#1a7f37;--warn:#9a6700;--bad:#cf222e;--mnt:#0969da;--none:#d9dce1}
@media (prefers-color-scheme:dark){:root{--bg:#111316;--fg:#e8eaed;--mut:#a0a6ad;--line:#30353b;--card:#1a1d21;--ok:#3fb950;--warn:#d29922;--bad:#f85149;--mnt:#58a6ff;--none:#30353b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:52rem;margin:0 auto;padding:1.5rem 1rem 3rem}h1{font-size:1.6rem;margin:0 0 1rem}h2{font-size:1.2rem;margin:2rem 0 .75rem}h3{font-size:1rem;margin:0}
.banner{padding:1rem 1.25rem;border-radius:.5rem;border:2px solid var(--st);background:var(--card);font-weight:600;font-size:1.1rem}
.st-operational{--st:var(--ok)}.st-degraded{--st:var(--warn)}.st-partial_outage{--st:var(--bad)}.st-major_outage{--st:var(--bad)}.st-maintenance{--st:var(--mnt)}
ul.comp{list-style:none;padding:0;margin:0;border:1px solid var(--line);border-radius:.5rem}ul.comp>li{padding:.75rem 1rem;border-top:1px solid var(--line)}ul.comp>li:first-child{border-top:0}
.row{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}.state{color:var(--st);font-weight:600}.state::before{content:"";display:inline-block;width:.7em;height:.7em;border-radius:50%;background:var(--st);margin-right:.4em}
.bars{display:flex;gap:1px;margin-top:.5rem;height:1.6rem}.bars span{flex:1;border-radius:1px;background:var(--none)}.b-ok{background:var(--ok)!important}.b-warn{background:var(--warn)!important}.b-bad{background:var(--bad)!important}
.mut{color:var(--mut);font-size:.9rem}table{border-collapse:collapse;width:100%}caption{text-align:left;font-weight:600;margin-bottom:.5rem}th,td{text-align:left;padding:.4rem .6rem;border-bottom:1px solid var(--line)}td.n{font-variant-numeric:tabular-nums}
article{border:1px solid var(--line);border-left:4px solid var(--st);border-radius:.5rem;padding:.75rem 1rem;margin:.75rem 0;background:var(--card)}article p{margin:.35rem 0;white-space:pre-line}
footer{margin-top:2.5rem}a{color:var(--mnt)}.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;
const CSS_HASH = "sha256-" + crypto.createHash("sha256").update(CSS).digest("base64");
const HTML_CSP = `default-src 'none'; style-src '${CSS_HASH}'; img-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; sandbox`;
const pct = v => (v === null || v === undefined ? "—" : v.toFixed(v === 100 ? 0 : 2) + " %");
/** The status page's HTML for view v (from view()). Every value is escaped. */
function render(v, o = {}) {
  const st = s => `st-${STATES.includes(s) ? s : "operational"}`;
  const bar = d => `<span class="${d === null ? "" : d >= 99.5 ? "b-ok" : d >= 95 ? "b-warn" : "b-bad"}"></span>`;
  const comps = v.components.map(c => `<li class="${st(c.status)}"><div class="row"><h3>${esc(c.name)}</h3><span class="state">${esc(LABEL[c.status] || c.status)}</span></div>${c.days ? `<div class="bars" aria-hidden="true">${c.days.map(bar).join("")}</div><p class="mut">90 days ago … today · ${esc(pct(c.uptime["90d"]))} uptime</p>` : ""}</li>`).join("");
  const nodes = v.nodes && v.nodes.length ? `<h2>Nodes</h2><ul class="comp">${v.nodes.map(n => `<li class="${st(n.ready ? "operational" : "major_outage")}"><div class="row"><h3>${esc(n.id)}</h3><span class="state">${n.ready ? "Ready" : "Not ready"}</span></div></li>`).join("")}</ul>` : "";
  const upRows = v.components.filter(c => c.uptime).map(c => `<tr><th scope="row">${esc(c.name)}</th><td class="n">${esc(pct(c.uptime["24h"]))}</td><td class="n">${esc(pct(c.uptime["7d"]))}</td><td class="n">${esc(pct(c.uptime["90d"]))}</td></tr>`).join("");
  const entry = e => {
    const sev = e.kind === "maintenance" ? "maintenance" : IMPACT[e.impact] || "degraded";
    const when = e.kind === "maintenance" && e.startsAt ? `<p class="mut">${esc("Scheduled " + e.startsAt.replace("T", " ").slice(0, 16) + " UTC" + (e.endsAt ? " – " + e.endsAt.replace("T", " ").slice(0, 16) + " UTC" : ""))}</p>` : "";
    const ups = e.updates.slice().reverse().map(u => `<p><strong>${esc(cap(u.status))}</strong> <span class="mut">${esc(u.at.replace("T", " ").slice(0, 16))} UTC</span><br>${esc(u.message)}</p>`).join("");
    const affected = e.components.length ? `<p class="mut">Affects: ${esc(e.components.map(id => (v.components.find(c => c.id === id) || { name: id }).name).join(", "))}</p>` : "";
    return `<article class="${st(sev)}"><h3>${esc(e.title)}</h3>${when}${affected}${ups}</article>`;
  };
  const active = v.incidents.filter(e => e.open), past = v.incidents.filter(e => !e.open);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(v.title)}</title><meta name="referrer" content="no-referrer"><link rel="alternate" type="application/atom+xml" title="Incidents" href="${esc(o.feedHref || "")}"><style>${CSS}</style></head><body><main>
<h1>${esc(v.title)}</h1>
<p class="banner ${st(v.status.state)}">${esc(v.status.description)}</p>
${active.length ? `<h2>Current incidents</h2>${active.map(entry).join("")}` : ""}
${v.maintenance.length ? `<h2>Maintenance</h2>${v.maintenance.map(entry).join("")}` : ""}
<h2>Components</h2><ul class="comp">${comps}</ul>
${nodes}
${upRows ? `<h2>Uptime</h2><table><caption class="vh">Uptime by component</caption><thead><tr><th scope="col">Component</th><th scope="col">24 hours</th><th scope="col">7 days</th><th scope="col">90 days</th></tr></thead><tbody>${upRows}</tbody></table>` : ""}
<h2>Past incidents</h2>${past.length ? past.map(entry).join("") : `<p class="mut">No incidents in the last 14 days.</p>`}
<footer class="mut"><p>Updated ${esc(v.updatedAt.replace("T", " ").slice(0, 19))} UTC · <a href="${esc(o.jsonHref || "")}">JSON</a> · <a href="${esc(o.feedHref || "")}">Atom feed</a></p></footer>
</main></body></html>`;
}
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1).replace(/_/g, " ");
/** XML text escape (Atom). */
const xesc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
/** The Atom feed of entries (newest first). base: the page's absolute URL. */
function atom({ title, feedId, base, entries, updatedAt }) {
  const items = entries.map(e => `<entry><id>urn:uuid:${xesc(e.id)}</id><title>${xesc((e.kind === "maintenance" ? "Maintenance: " : "") + e.title)}</title><updated>${xesc(e.updatedAt)}</updated><published>${xesc(e.createdAt)}</published><link rel="alternate" type="text/html" href="${xesc(base)}"/><content type="text">${xesc(e.updates.slice().reverse().map(u => `${cap(u.status)} (${u.at}): ${u.message}`).join("\n\n"))}</content></entry>`).join("");
  return `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><id>urn:uuid:${xesc(feedId)}</id><title>${xesc(title)} – incidents</title><updated>${xesc(updatedAt)}</updated><link rel="self" type="application/atom+xml" href="${xesc(base + "/feed.atom")}"/><link rel="alternate" type="text/html" href="${xesc(base)}"/><author><name>${xesc(title)}</name></author>${items}</feed>\n`;
}

/**
 * The status page (see the header). probes: {api, jobs, nodes} (src/edge.js builds them).
 */
function createStatus({ config, dataDir, clock = () => new Date(), audit = () => {}, logger = null, probes = {} }) {
  const now = () => clock().getTime();
  const file = path.join(dataDir, FILE), sampleFile = path.join(dataDir, SAMPLES);
  const readJson = f => { try { return safeJsonParse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } };
  const writeJson = (f, j) => { writeState(f, JSON.stringify(j)); HAF.noteWrite(f); };
  const db0 = readJson(file);
  const db = { feedId: db0 && typeof db0.feedId === "string" && ID_RE.test(db0.feedId) ? db0.feedId : crypto.randomUUID(), entries: db0 && Array.isArray(db0.entries) ? db0.entries.filter(e => e && ID_RE.test(e.id)).slice(-MAX_ENTRIES) : [] };
  const samples = createSamples(readJson(sampleFile));
  const mailOn = !!(config.smtp && config.smtp.host) || !!config.notifyApiKey;
  /** The components this server reports, in order. */
  const compIds = () => ["api"].concat(config.webDir ? ["web"] : [], ["push"], mailOn ? ["email"] : [], ["jobs"]);
  const known = id => compIds().includes(id) || /^node:[a-z0-9][a-z0-9-]{0,31}$/.test(id);
  let nodeCache = { at: 0, list: [] };

  /** A job group's state from the job counters ({fails, lastOkAt}): degraded after 3 failures in a row, partial after 10. */
  function jobsState(names) {
    let jobs = {}; try { jobs = (probes.jobs && probes.jobs()) || {}; } catch (e) { jobs = {}; }
    let worst = "operational";
    for (const n of names) { const j = jobs[n]; if (!j) continue; const s = j.fails >= 10 ? "partial_outage" : j.fails >= 3 ? "degraded" : "operational"; if (RANK[s] > RANK[worst]) worst = s; }
    return worst;
  }
  /** Each node's ready state (cluster; cached 15 s): [{id, ready}] with ids only. */
  async function nodes() {
    if (!probes.nodes) return [];
    if (now() - nodeCache.at < 15000) return nodeCache.list;
    let list = []; try { list = (await probes.nodes()) || []; } catch (e) { list = []; }
    nodeCache = { at: now(), list: list.filter(n => n && NODE_RE.test(String(n.id))).slice(0, 200).map(n => ({ id: String(n.id), ready: !!n.ready })).sort((a, b) => a.id.localeCompare(b.id)) };
    return nodeCache.list;
  }
  /** The measured state of every component now. */
  async function measure() {
    let api = false; try { api = probes.api ? !!(await probes.api()) : true; } catch (e) { api = false; }
    const out = { api: api ? "operational" : "major_outage", push: jobsState(["push_webhooks"]), jobs: jobsState(["integrations", "omniproject", "workspace", "imap"]) };
    if (config.webDir) out.web = api ? "operational" : "major_outage";
    if (mailOn) out.email = jobsState(["integrations"]);
    for (const n of await nodes()) out["node:" + n.id] = n.ready ? "operational" : "major_outage";
    return out;
  }
  /** The states with open incidents and running maintenance applied → {comp: state}. */
  function effective(measured, t) {
    const out = Object.assign({}, measured);
    for (const e of db.entries) {
      if (!isOpen(e)) continue;
      if (running(e, t)) { for (const id of Object.keys(e.components)) if (id in out) out[id] = "maintenance"; continue; }
      if (e.kind !== "incident") continue;
      for (const [id, st] of Object.entries(e.components)) if (id in out && RANK[st] > RANK[out[id]] && out[id] !== "maintenance") out[id] = st;
    }
    return out;
  }
  /** Take one sample of every component (once a minute). */
  async function sample() {
    const t = now();
    const eff = effective(await measure(), t);
    for (const [id, st] of Object.entries(eff)) samples.add(id, codeOf(st), t);
    return eff;
  }
  /** An entry as the public sees it. */
  const pub = e => ({ id: e.id, kind: e.kind, title: e.title, impact: e.kind === "incident" ? e.impact : undefined, status: e.status, open: isOpen(e), components: Object.keys(e.components), startsAt: e.startsAt ? iso(e.startsAt) : null, endsAt: e.endsAt ? iso(e.endsAt) : null, createdAt: iso(e.createdAt), updatedAt: iso(e.updatedAt), resolvedAt: e.resolvedAt ? iso(e.resolvedAt) : null, updates: e.updates.map(u => ({ at: iso(u.at), status: u.status, message: u.message })) });
  /** The public view: overall state, components with uptime, nodes, incidents, maintenance. */
  async function view() {
    const t = now();
    const eff = effective(await measure(), t);
    const components = compIds().map(id => ({ id, name: COMP_NAMES[id], status: eff[id] || "operational", uptime: { "24h": samples.uptime(id, DAY, t), "7d": samples.uptime(id, 7 * DAY, t), "90d": samples.uptime(id, 90 * DAY, t) }, days: samples.days(id, 90, t) }));
    const nodeList = (await nodes()).map(n => ({ id: n.id, ready: eff["node:" + n.id] === "operational" || eff["node:" + n.id] === "degraded" ? n.ready : false, status: eff["node:" + n.id] }));
    const worst = Object.values(eff).reduce((a, s) => (RANK[s] > RANK[a] ? s : a), "operational");
    const incidents = db.entries.filter(e => e.kind === "incident" && (isOpen(e) || t - (e.resolvedAt || e.updatedAt) < RECENT_MS)).sort((a, b) => b.updatedAt - a.updatedAt).map(pub);
    const maintenance = db.entries.filter(e => e.kind === "maintenance" && isOpen(e) && (running(e, t) || !e.startsAt || e.startsAt - t < AHEAD_MS) && !(e.endsAt && e.endsAt <= t && e.status === "scheduled")).sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0)).map(pub);
    return { title: config.statusTitle || "Service status", updatedAt: iso(t), status: { state: worst, indicator: { operational: "none", degraded: "minor", partial_outage: "major", major_outage: "critical", maintenance: "maintenance" }[worst], description: OVERALL[worst] }, components, nodes: nodeList, incidents, maintenance };
  }
  const sampleTimed = sample;

  /* ---- timers ---- */
  let tick = null, saver = null;
  function save() { try { writeJson(sampleFile, samples.toJSON()); } catch (e) { if (logger) logger.warn("status samples could not be saved", { err: String(e && e.message).slice(0, 200) }); } }
  function start() {
    if (tick) return;
    sampleTimed().catch(() => {});
    tick = setInterval(() => { sampleTimed().catch(() => {}); }, MIN); if (tick.unref) tick.unref();
    saver = setInterval(save, 5 * MIN); if (saver.unref) saver.unref();
  }
  function stop() { clearInterval(tick); clearInterval(saver); tick = saver = null; save(); }

  /* ---- public routes ---- */
  const base = config.statusPath || "/status";
  /** GET <path>, <path>.json, <path>/feed.atom → whether it answered. */
  async function route(req, res, url, send, publicBase) {
    const p = url.pathname;
    const which = p === base || p === base + "/" ? "html" : p === base + ".json" ? "json" : p === base + "/feed.atom" ? "atom" : null;
    if (!which) return false;
    if (req.method !== "GET" && req.method !== "HEAD") { send(res, 405, { error: "method not allowed" }, { Allow: "GET, HEAD" }); return true; }
    const v = await view();
    const common = { "Cache-Control": `public, max-age=${which === "atom" ? 300 : 30}`, "X-Robots-Tag": which === "html" ? "index" : "noindex", Vary: "Accept-Encoding" };
    if (which === "json") { send(res, 200, Object.assign({}, v, { components: v.components.map(c => Object.assign({}, c, { days: undefined })) }), Object.assign(common, { "Access-Control-Allow-Origin": "*" })); return true; }
    if (which === "atom") {
      const all = db.entries.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50).map(pub);
      const abs = dropTrailingSlash(String(publicBase || "")) + base;
      send(res, 200, atom({ title: v.title, feedId: db.feedId, base: abs, entries: all, updatedAt: all.length ? all[0].updatedAt : v.updatedAt }), Object.assign(common, { "Content-Type": "application/atom+xml; charset=utf-8", "Access-Control-Allow-Origin": "*" }));
      return true;
    }
    send(res, 200, render(v, { jsonHref: base + ".json", feedHref: base + "/feed.atom" }), Object.assign(common, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": HTML_CSP }));
    return true;
  }

  /* ---- admin routes (/admin/api/status/…) ---- */
  const persist = () => { try { writeJson(file, { v: 1, feedId: db.feedId, entries: db.entries }); } catch (e) { throw new HttpError(500, "the status file could not be written"); } };
  const find = id => { const e = ID_RE.test(String(id)) ? db.entries.find(x => x.id === id) : null; if (!e) throw new HttpError(404, "no such incident"); return e; };
  const adminView = e => Object.assign(pub(e), { componentStates: Object.assign({}, e.components) });
  const NO_STORE = { "Cache-Control": "no-store" };
  /** The JSON object a change was sent with, or 400. */
  async function readObject({ req, readJson: rj }) {
    const b = await rj(req, 64 * 1024); if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "send a JSON object");
    return b;
  }
  /** What a new entry is: an incident (the default) or maintenance. */
  function kindOf(b) {
    const kind = b.kind === "maintenance" ? "maintenance" : b.kind === undefined || b.kind === "incident" ? "incident" : null;
    if (!kind) throw HttpError.coded(400, "bad_kind", "kind is incident or maintenance");
    return kind;
  }
  /** One of the names of IMPACT itself, not one every object inherits ("constructor"). */
  const isImpact = v => typeof v === "string" && Object.hasOwn(IMPACT, v);
  /** An incident's impact (minor when none was sent); maintenance has none. */
  function impactOf(b, kind) {
    if (kind !== "incident") return undefined;
    const impact = b.impact === undefined ? "minor" : b.impact;
    if (!isImpact(impact)) throw HttpError.coded(400, "bad_impact", "impact is minor, major or critical");
    return impact;
  }
  const statusesOf = kind => (kind === "incident" ? INC_STATUS : MNT_STATUS);
  /** The status sent, which must be one of this kind of entry; unset: the given default. */
  function statusOf(b, kind, unset) {
    const statuses = statusesOf(kind);
    const status = b.status === undefined ? unset : b.status;
    if (!statuses.includes(status)) throw HttpError.coded(400, "bad_status", `status is one of ${statuses.join(", ")}`);
    return status;
  }
  /** A new entry from what the administrator sent, every field checked. */
  function newEntry(b, by, t) {
    const kind = kindOf(b);
    const title = clean(b.title, TITLE_MAX); if (!title) throw HttpError.coded(400, "bad_title", "a title is needed");
    const impact = impactOf(b, kind);
    const status = statusOf(b, kind, statusesOf(kind)[0]);
    const startsAt = timeOf(b.startsAt, "startsAt"), endsAt = timeOf(b.endsAt, "endsAt");
    if (startsAt && endsAt && endsAt <= startsAt) throw HttpError.coded(400, "bad_time", "endsAt must be after startsAt");
    if (kind === "maintenance" && status === "scheduled" && !startsAt) throw HttpError.coded(400, "bad_time", "scheduled maintenance needs startsAt");
    const e = { id: crypto.randomUUID(), kind, title, impact, status, components: cleanComponents(b.components, impact, known), startsAt, endsAt, createdAt: t, updatedAt: t, resolvedAt: null, by, updates: [{ at: t, status, message: clean(b.message, MSG_MAX) || title }] };
    if (!isOpen(e)) e.resolvedAt = t;
    return e;
  }
  /** GET incidents. */
  function listEntries({ res, send }) {
    send(res, 200, { incidents: db.entries.slice().sort((a, b) => b.createdAt - a.createdAt).map(adminView), components: compIds().map(id => ({ id, name: COMP_NAMES[id] })) }, NO_STORE);
  }
  /** POST incidents: past MAX_ENTRIES the oldest closed entry goes (the oldest of all when none is closed). */
  async function createEntry(c) {
    const e = newEntry(await readObject(c), c.me.id, c.t);
    db.entries.push(e);
    while (db.entries.length > MAX_ENTRIES) { const i = db.entries.findIndex(x => !isOpen(x)); db.entries.splice(i < 0 ? 0 : i, 1); }
    persist();
    audit("status.incident-create", { target: "incident:" + e.id, kind: e.kind, status: e.status, impact: e.impact || null, components: Object.keys(e.components) });
    c.send(c.res, 201, adminView(e), NO_STORE);
  }
  /** The fields an edit b changes on the entry e, every one checked before any is used: a refused edit changes nothing. */
  function editsOf(e, b) {
    const ch = {};
    if (b.title !== undefined) { ch.title = clean(b.title, TITLE_MAX); if (!ch.title) throw HttpError.coded(400, "bad_title", "a title is needed"); }
    if (b.impact !== undefined) { if (e.kind !== "incident" || !isImpact(b.impact)) throw HttpError.coded(400, "bad_impact", "impact is minor, major or critical (incidents only)"); ch.impact = b.impact; }
    if (b.components !== undefined) ch.components = cleanComponents(b.components, ch.impact || e.impact, known);
    for (const k of ["startsAt", "endsAt"]) if (b[k] !== undefined) ch[k] = timeOf(b[k], k);
    const { startsAt, endsAt } = { ...e, ...ch };
    if (startsAt && endsAt && endsAt <= startsAt) throw HttpError.coded(400, "bad_time", "endsAt must be after startsAt");
    return ch;
  }
  /** PATCH incidents/:id: only the fields that were sent. */
  async function editEntry(c) {
    const e = find(c.params.id); const b = await readObject(c);
    Object.assign(e, editsOf(e, b));
    e.updatedAt = c.t; persist();
    audit("status.incident-edit", { target: "incident:" + e.id, fields: Object.keys(b).filter(k => ["title", "impact", "components", "startsAt", "endsAt"].includes(k)) });
    c.send(c.res, 200, adminView(e), NO_STORE);
  }
  /** POST incidents/:id/updates: a message, and the entry's new status (resolved / completed closes it). */
  async function addUpdate(c) {
    const e = find(c.params.id); const b = await readObject(c);
    const status = statusOf(b, e.kind, e.status);
    const message = clean(b.message, MSG_MAX); if (!message) throw HttpError.coded(400, "bad_message", "a message is needed");
    if (e.updates.length >= MAX_UPDATES) throw HttpError.coded(409, "too_many_updates", `an incident keeps at most ${MAX_UPDATES} updates`);
    e.updates.push({ at: c.t, status, message }); e.status = status; e.updatedAt = c.t; e.resolvedAt = isOpen(e) ? null : c.t;
    persist();
    audit("status.incident-update", { target: "incident:" + e.id, status });
    c.send(c.res, 200, adminView(e), NO_STORE);
  }
  /** DELETE incidents/:id. */
  function removeEntry({ res, send, params }) {
    const e = find(params.id); db.entries = db.entries.filter(x => x !== e); persist();
    audit("status.incident-delete", { target: "incident:" + e.id });
    send(res, 200, { ok: true }, NO_STORE);
  }
  const ADMIN_ROUTES = createRouteTable([
    { on: "GET incidents", readOnly: true, run: listEntries },
    { on: "POST incidents", run: createEntry },
    { on: "PATCH incidents/:id", run: editEntry },
    { on: "POST incidents/:id/updates", run: addUpdate },
    { on: "DELETE incidents/:id", run: removeEntry },
  ]);
  /** part: the path after /admin/api/status. authorize(write) → {id, name} or throws 401; it is asked before anything else,
   *  also for a request no row matches (405). */
  async function adminRoute(req, res, part, M, { readJson: rj, send, authorize }) {
    if (part[0] !== "incidents") return false;
    const hit = ADMIN_ROUTES.find(M, part);
    const me = await authorize(!(hit && hit.route.readOnly));
    if (!hit) throw new HttpError(405, "method not allowed");
    await hit.route.run({ req, res, readJson: rj, send, me, t: now(), params: hit.params });
    return true;
  }

  return { route, adminRoute, sample: sampleTimed, view, start, stop, save, samples };
}

module.exports = { createStatus, createSamples, uptimeOf, render, atom, CSS_HASH, HTML_CSP, STATES };
