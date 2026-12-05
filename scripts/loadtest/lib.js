"use strict";
/**
 * Load-test building blocks (scripts/loadtest/, docs/CAPACITY.md): a mergeable latency histogram, a keep-alive HTTP
 * client, the open-loop arrival scheduler and the report formatter. Node built-ins only, no dependencies.
 *
 * Histogram: log-linear buckets 1 % wide over microseconds, kept as {bucket: count}, so histograms from several worker
 * processes or machines merge by adding counts (distributed mode) and percentiles stay within 1 %.
 * Open loop: arrival k is due at start + k / rate whatever earlier requests are doing, and its latency counts from that
 * due time (no coordinated omission); an arrival that would exceed the in-flight cap is counted as "dropped".
 * Used by scripts/loadtest/loadtest.js and scripts/loadtest/bench.js; tests: scripts/loadtest/loadtest.test.js.
 */
const http = require("node:http");
const https = require("node:https");

const GROWTH = Math.log(1.01);

/** A new, empty histogram of one operation: counts per latency bucket, per status and error, and the bytes moved. */
function newStat() { return { n: 0, ok: 0, buckets: {}, status: {}, errors: {}, bytes: 0, maxUs: 0 }; }

/** Record one result in a stat: its latency in ms, the HTTP status (0: no answer) and an error code, if any. */
function record(st, ms, status, err, bytes = 0) {
  const us = Math.max(1, Math.round(ms * 1000));
  const b = Math.floor(Math.log(us) / GROWTH);
  st.n++; st.buckets[b] = (st.buckets[b] || 0) + 1; st.bytes += bytes; if (us > st.maxUs) st.maxUs = us;
  st.status[status] = (st.status[status] || 0) + 1;
  if (err) st.errors[err] = (st.errors[err] || 0) + 1; else st.ok++;
}

/** Add stat b into stat a (distributed mode: one aggregate per operation from every worker's stats). */
function mergeStat(a, b) {
  a.n += b.n; a.ok += b.ok; a.bytes += b.bytes || 0; a.maxUs = Math.max(a.maxUs, b.maxUs || 0);
  for (const k of ["buckets", "status", "errors"]) for (const [x, c] of Object.entries(b[k] || {})) a[k][x] = (a[k][x] || 0) + c;
  return a;
}

/** The latency in ms at quantile q (0..1) of a stat, the upper edge of its bucket (within 1 %), capped at the maximum. */
function quantile(st, q) {
  if (!st.n) return 0;
  const keys = Object.keys(st.buckets).map(Number).sort((x, y) => x - y);
  const want = Math.max(1, Math.ceil(q * st.n)); let seen = 0;
  for (const k of keys) { seen += st.buckets[k]; if (seen >= want) return Math.min(Math.exp((k + 1) * GROWTH), st.maxUs) / 1000; }
  return st.maxUs / 1000;
}

/**
 * A keep-alive HTTP(S) client. request(method, url, {headers, body, timeoutMs, maxBody}) resolves
 * {status, headers, body: Buffer, ms} and never rejects: a failed request resolves status 0 and err (the error code).
 */
function createClient({ maxSockets = 512, ca = null } = {}) {
  const agents = { "http:": new http.Agent({ keepAlive: true, maxSockets }), "https:": new https.Agent({ keepAlive: true, maxSockets, ca: ca || undefined }) };
  function request(method, url, { headers = {}, body = null, timeoutMs = 30000, maxBody = 1 << 20 } = {}) {
    const u = new URL(url); const t0 = performance.now();
    return new Promise(resolve => {
      let done = false; const finish = r => { if (done) return; done = true; resolve(Object.assign({ ms: performance.now() - t0 }, r)); };
      const h = Object.assign({}, headers);
      let data = body;
      if (body != null && !Buffer.isBuffer(body) && typeof body !== "string") { data = JSON.stringify(body); h["Content-Type"] = h["Content-Type"] || "application/json"; }
      if (data != null) h["Content-Length"] = Buffer.byteLength(data);
      const req = (u.protocol === "https:" ? https : http).request(u, { method, headers: h, agent: agents[u.protocol] }, res => {
        const chunks = []; let n = 0;
        res.on("data", c => { n += c.length; if (n <= maxBody) chunks.push(c); });
        res.on("end", () => finish({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), size: n }));
        res.on("error", e => finish({ status: 0, err: e.code || "response_error" }));
      });
      req.setTimeout(timeoutMs, () => { req.destroy(Object.assign(new Error("timeout"), { code: "timeout" })); });
      req.on("error", e => finish({ status: 0, err: e.code || "request_error" }));
      req.end(data == null ? undefined : data);
    });
  }
  return { request, close() { for (const a of Object.values(agents)) a.destroy(); } };
}

/**
 * Run an open-loop arrival process: arrive(k, dueAt) is called for k = 0, 1, … at `rate` arrivals per second for
 * `seconds` (an optional `profile(tSec) → rate multiplier` shapes it, e.g. a burst). Arrivals past maxInFlight are not
 * started and are counted in dropped. Resolves {arrivals, dropped, startedAt, endedAt} after every started arrival ends.
 */
function openLoop({ rate, seconds, maxInFlight = 10000, profile = null, arrive }) {
  return new Promise(resolve => {
    const startedAt = Date.now(); const t0 = performance.now(); const endAt = seconds * 1000;
    let k = 0, inFlight = 0, dropped = 0, ended = false;
    const finish = () => { if (ended && inFlight === 0) resolve({ arrivals: k, dropped, startedAt, endedAt: Date.now() }); };
    const dues = shapedDues(rate, endAt, profile);
    const tick = () => {
      const now = performance.now() - t0;
      for (let next = dues(k); next <= now && next < endAt; next = dues(k)) {
        const dueAt = t0 + next; k++;
        if (inFlight >= maxInFlight) { dropped++; continue; }
        inFlight++;
        Promise.resolve().then(() => arrive(k - 1, dueAt)).catch(() => {}).finally(() => { inFlight--; finish(); });
      }
      if (now >= endAt) { ended = true; finish(); return; }
      setTimeout(tick, 2);
    };
    tick();
  });
}

/** dues(i): the due time in ms of arrival i: i / rate, or with a profile the 1 ms integral of rate × profile(t) (Infinity past endAt). */
function shapedDues(rate, endAt, profile) {
  if (!profile) return i => i * 1000 / rate;
  const cache = []; let acc = 0, at = 0;
  return i => {
    while (cache.length <= i && at <= endAt) { acc += rate * Math.max(0, profile(at / 1000)) / 1000; at += 1; while (acc >= 1) { acc -= 1; cache.push(at); } }
    return i < cache.length ? cache[i] : Infinity;
  };
}

/** Report rows from a stats map {op: stat} over `seconds`: count, ok, error rate, throughput and percentiles in ms. */
function summarize(stats, seconds) {
  const rows = {};
  for (const [op, st] of Object.entries(stats)) {
    rows[op] = { count: st.n, ok: st.ok, errorRate: st.n ? +((st.n - st.ok) / st.n).toFixed(4) : 0, perSec: +(st.n / Math.max(seconds, 0.001)).toFixed(1),
      p50: +quantile(st, 0.5).toFixed(2), p90: +quantile(st, 0.9).toFixed(2), p99: +quantile(st, 0.99).toFixed(2), p999: +quantile(st, 0.999).toFixed(2), max: +(st.maxUs / 1000).toFixed(2),
      mbPerSec: st.bytes ? +(st.bytes / 1048576 / Math.max(seconds, 0.001)).toFixed(2) : undefined, status: st.status, errors: Object.keys(st.errors).length ? st.errors : undefined };
  }
  return rows;
}

/** A fixed-width text table of summarize() rows, for the terminal. */
function formatTable(rows) {
  const cols = ["count", "perSec", "errorRate", "p50", "p90", "p99", "p999", "max"];
  const lines = [["op", ...cols].map((c, i) => i ? c.padStart(10) : c.padEnd(18)).join("")];
  for (const [op, r] of Object.entries(rows)) lines.push([op.padEnd(18), ...cols.map(c => String(r[c]).padStart(10))].join("") + (r.errors ? "  errors " + JSON.stringify(r.errors) : "") + (r.mbPerSec ? "  " + r.mbPerSec + " MB/s" : ""));
  return lines.join("\n");
}

module.exports = { newStat, record, mergeStat, quantile, createClient, openLoop, summarize, formatTable };
