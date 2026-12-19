#!/usr/bin/env node
"use strict";
/**
 * Trellis sync load tester (docs/CAPACITY.md "Load-test tool"): open-loop load against a sync node or a routing proxy.
 * Node built-ins only; run it on any machine with Node 20+.
 *
 *   node scripts/loadtest/loadtest.js run --target http://proxy:8787 --scenario steady --rate 500 --seconds 60 \
 *        --token-pattern 'lib-{i}-secret' --libraries 2000 [--pad 4] [--out report.json]
 *   node scripts/loadtest/loadtest.js aggregate --port 9100 --expect 3 --report-token T [--out all.json]
 *   (each worker:) … run … --report-to http://aggregator:9100 --report-token T --worker-id w1 [--start-at <epoch ms>]
 *
 * Scenarios (--scenario):
 *   steady       a device sync per arrival on a random library: --write-share (0.15) of them add a task (POST /v1/tasks),
 *                the rest pull the delta log (POST /v1/delta with the device's epoch and vector; a fallback re-runs the
 *                snapshot exchange, op "resync"). Libraries are seeded first with --tasks (200) tasks each (op "seed");
 *                with --state-dir the device's epoch and vector per library are saved after a run and reused by the next.
 *   burst        steady with a burst after an outage: --burst-factor (5) × the rate for the first --burst-seconds (10).
 *   pairing      a whole device pairing per arrival: request, poll, claim by a library, poll (ops pair.*).
 *   attachments  a new --blob-bytes (262144) blob per arrival (PUT /v1/attachments/blobs/<sha256>).
 *   sse          an event-stream soak: --connections streams opened at --rate per second and held for --seconds; with
 *                --write-rate, task writes on libraries with streams measure the "changed" notification's delay.
 * Tokens: --tokens-file (one per line) or --token-pattern with {i} (1 … --libraries, zero-padded to --pad); --slice i/n
 *   keeps every n-th library from i (workers with disjoint libraries, e.g. so sse.notify only times its own writes).
 * Distributed: start one aggregator with --expect N, then N workers with --report-to; each worker posts its mergeable
 * histograms, the aggregator prints and writes the combined report. --start-at lines up the workers' start.
 * Latency counts from each arrival's due time (op "<scenario>.arrival"); per request ops count from their send.
 * Building blocks: scripts/loadtest/lib.js; local benchmarks: scripts/loadtest/bench.js; tests: loadtest.test.js.
 */
const fs = require("node:fs");
const http = require("node:http");
const crypto = require("node:crypto");
const L = require("./lib");

/** Parse --key value / --flag arguments into an object (numbers stay strings; num() converts). */
function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { out._.push(a); continue; }
    const k = a.slice(2); const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) out[k] = "1"; else { out[k] = v; i++; }
  }
  return out;
}
const num = (v, d) => { const n = Number(v); return v === undefined || v === "" || !Number.isFinite(n) ? d : n; };

/** The library tokens of a run: --tokens-file lines, or --token-pattern expanded for 1 … --libraries. */
function loadTokens(a) {
  let list;
  if (a["tokens-file"]) list = fs.readFileSync(a["tokens-file"], "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  else if (a["token-pattern"]) { const n = num(a.libraries, 1), pad = num(a.pad, 0); list = Array.from({ length: n }, (_, i) => a["token-pattern"].replace("{i}", String(i + 1).padStart(pad, "0"))); }
  else throw new Error("give --tokens-file or --token-pattern");
  const m = /^(\d+)\/(\d+)$/.exec(a.slice || ""); // --slice i/n: this worker's own share of the libraries (k % n === i)
  if (m) list = list.filter((_, k) => k % +m[2] === +m[1]);
  if (!list.length) throw new Error("no library tokens");
  return list;
}

/** A run's shared context: the client, the stats per op and op(), one recorded request. */
function makeCtx(a, tokens) {
  const client = L.createClient({ maxSockets: num(a["max-sockets"], 1024), ca: a.ca ? fs.readFileSync(a.ca) : null });
  const stats = {}; const stat = name => stats[name] || (stats[name] = L.newStat());
  const base = String(a.target || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const timeoutMs = num(a["timeout-ms"], 30000);
  /** One request recorded under name: an answer outside okStatus (default < 400) counts as error http_<status>. */
  async function op(name, method, path, { token = null, body = null, headers = {}, ok = s => s > 0 && s < 400, bytes = 0 } = {}) {
    const h = Object.assign({}, headers); if (token) h.Authorization = "Bearer " + token;
    const r = await client.request(method, base + path, { headers: h, body, timeoutMs });
    L.record(stat(name), r.ms, r.status, r.err || (ok(r.status) ? null : "http_" + r.status), bytes || r.size || 0);
    r.json = () => { try { return JSON.parse(r.body.toString("utf8")); } catch { return null; } };
    return r;
  }
  return { a, tokens, client, stats, stat, base, op, worker: String(a["worker-id"] || "w1").replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8) || "w1" };
}

/** A library snapshot with n tasks (the steady scenario's seed). */
function seedSnapshot(n, dev) {
  const tasks = {}; const now = Date.now();
  for (let i = 0; i < n; i++) { const id = "lt" + i; tasks[id] = { v: 2, id, title: "Load-test task " + i, notes: "x".repeat(80), status: i % 5 ? "next" : "done", contexts: [], tags: ["load"], priority: i % 3, createdAt: now, updatedAt: now, deletedAt: null }; }
  return { format: "trellis-sync", version: 1, deviceId: dev, deviceName: "load test", savedAt: now, tasks, projects: {}, settings: {}, tombstones: {} };
}

/** Run f(i) for i in 0..n-1 with at most `width` at a time. */
async function pool(n, width, f) {
  let next = 0; const run = async () => { while (next < n) { const i = next++; await f(i); } };
  await Promise.all(Array.from({ length: Math.min(width, n) }, run));
}

/** The steady / burst scenario: seed, then per arrival a delta pull or a task write on a random library. */
function steadyScenario(ctx) {
  const node = ("lt" + ctx.worker).slice(0, 16); const libs = ctx.tokens.map(() => ({ epoch: null, vector: {} }));
  const share = num(ctx.a["write-share"], 0.15), tasks = num(ctx.a.tasks, 200);
  const exchange = async (i, name) => {
    const r = await ctx.op(name, "PUT", "/v1/data?delta=" + node + ":0", { token: ctx.tokens[i], body: seedSnapshot(name === "seed" ? tasks : 0, node) });
    const d = r.status === 200 && r.json(); if (d && d.delta) { libs[i].epoch = d.delta.epoch; libs[i].vector = d.delta.vector || {}; }
  };
  return {
    // --state-dir: the device state (epoch, vector per library) is kept between runs, so later runs start in sync
    async prepare() {
      const saved = stateFile(ctx) ? readState(stateFile(ctx)) : {};
      await pool(ctx.tokens.length, num(ctx.a["seed-concurrency"], 16), async i => { const st = saved[libKey(ctx.tokens[i])]; if (st && st.epoch) { libs[i] = st; return; } await exchange(i, "seed"); });
    },
    finish() { if (stateFile(ctx)) fs.writeFileSync(stateFile(ctx), JSON.stringify(Object.fromEntries(ctx.tokens.map((t, i) => [libKey(t), libs[i]])))); },
    async arrive() {
      const i = Math.floor(Math.random() * ctx.tokens.length); const lib = libs[i];
      if (Math.random() < share) { await ctx.op("write", "POST", "/v1/tasks", { token: ctx.tokens[i], body: { title: "load " + crypto.randomBytes(4).toString("hex") } }); return; }
      const r = await ctx.op("pull", "POST", "/v1/delta", { token: ctx.tokens[i], body: { v: 1, node, epoch: lib.epoch, vector: lib.vector, entries: [] } });
      const d = r.status === 200 && r.json(); if (!d) return;
      if (d.fallback) await exchange(i, "resync"); else if (d.vector) lib.vector = d.vector;
    },
  };
}

const libKey = t => crypto.createHash("sha256").update(t).digest("hex").slice(0, 16); // never the token itself on disk
const stateFile = ctx => (ctx.a["state-dir"] ? require("node:path").join(ctx.a["state-dir"], "device-" + ctx.worker + ".json") : null);
/** A saved device state file ({libKey: {epoch, vector}}), or {} when it is missing or unreadable. */
function readState(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch { return {}; } }

/** The pairing scenario: one whole pairing per arrival (request → poll → claim → poll). */
function pairingScenario(ctx) {
  const pub = () => crypto.createECDH("prime256v1").generateKeys().toString("base64url");
  return {
    async arrive(k) {
      const rq = await ctx.op("pair.request", "POST", "/v1/devices/pair-request", { body: { pub: pub(), name: "Load phone", platform: "load" } });
      const p = rq.status === 201 && rq.json(); if (!p) return;
      const sec = { "X-Pair-Secret": p.secret };
      await ctx.op("pair.poll", "GET", "/v1/devices/pair-request/" + p.id, { headers: sec });
      await ctx.op("pair.claim", "POST", "/v1/devices/pair/claim", { token: ctx.tokens[k % ctx.tokens.length], body: { code: p.code, pub: pub() } });
      await ctx.op("pair.poll", "GET", "/v1/devices/pair-request/" + p.id, { headers: sec });
    },
  };
}

/** The attachments scenario: one new random blob per arrival, named by its SHA-256. */
function attachmentsScenario(ctx) {
  const size = num(ctx.a["blob-bytes"], 262144);
  return {
    async arrive(k) {
      const buf = crypto.randomBytes(size); const h = crypto.createHash("sha256").update(buf).digest("hex");
      await ctx.op("blob.put", "PUT", "/v1/attachments/blobs/" + h, { token: ctx.tokens[k % ctx.tokens.length], body: buf, headers: { "Content-Type": "application/octet-stream" }, bytes: size });
    },
  };
}

/**
 * The SSE soak: open --connections event streams (library i % libraries, device lt<worker>-<i>) at --rate per second,
 * hold them --seconds, optionally write tasks at --write-rate and time each "changed" event from its write. Records
 * sse.connect (to the "hello" event), sse.notify, write; the result adds held / closedEarly / failed counts.
 */
async function runSse(ctx) {
  const n = num(ctx.a.connections, 100), rate = num(ctx.a.rate, 100), hold = num(ctx.a.seconds, 30), wrate = num(ctx.a["write-rate"], 0);
  const lastWrite = new Map(); const streams = []; let closedEarly = 0, failed = 0, holding = false;
  const agent = new http.Agent({ keepAlive: false, maxSockets: Infinity });
  const open = (i, dueAt) => new Promise(resolve => {
    const lib = i % ctx.tokens.length; const t0 = performance.now();
    const req = http.get(ctx.base + "/v1/events?device=lt" + ctx.worker + "-" + i, { agent, headers: { Authorization: "Bearer " + ctx.tokens[lib], Accept: "text/event-stream" } }, res => {
      if (res.statusCode !== 200) { L.record(ctx.stat("sse.connect"), performance.now() - t0, res.statusCode, "http_" + res.statusCode); failed++; res.resume(); return resolve(); }
      let buf = "", hello = false; const s = { req, res, lib, open: true }; streams.push(s);
      res.setEncoding("utf8");
      res.on("data", c => {
        buf += c; let at;
        while ((at = buf.indexOf("\n\n")) >= 0) {
          const ev = buf.slice(0, at); buf = buf.slice(at + 2);
          if (!hello && ev.includes("event: hello")) { hello = true; L.record(ctx.stat("sse.connect"), performance.now() - Math.min(t0, dueAt), 200, null); resolve(); }
          if (ev.includes("event: changed") && lastWrite.has(lib)) L.record(ctx.stat("sse.notify"), performance.now() - lastWrite.get(lib), 200, null);
        }
      });
      res.on("close", () => { if (s.open && holding) closedEarly++; s.open = false; resolve(); });
    });
    req.on("error", e => { if (req.timedOut) return; failed++; L.record(ctx.stat("sse.connect"), performance.now() - t0, 0, e.code || "error"); resolve(); });
    // a stream that has not said hello within --timeout-ms counts as failed (a stalled server must not hang the run)
    const guard = setTimeout(() => { if (streams.some(x => x.req === req)) return; req.timedOut = true; failed++; L.record(ctx.stat("sse.connect"), performance.now() - t0, 0, "connect_timeout"); req.destroy(); resolve(); }, num(ctx.a["timeout-ms"], 30000));
    guard.unref();
  });
  holding = true;
  const ramp = await L.openLoop({ rate, seconds: n / rate, arrive: (k, dueAt) => (k < n ? open(k, dueAt) : null) });
  let writes = null;
  if (wrate > 0) {
    const libsWithStreams = Math.min(ctx.tokens.length, n);
    writes = L.openLoop({ rate: wrate, seconds: hold, arrive: async () => { const lib = Math.floor(Math.random() * libsWithStreams); lastWrite.set(lib, performance.now()); await ctx.op("write", "POST", "/v1/tasks", { token: ctx.tokens[lib], body: { title: "sse load" } }); } });
  }
  await new Promise(r => setTimeout(r, hold * 1000)); if (writes) await writes;
  const held = streams.filter(s => s.open).length; holding = false;
  for (const s of streams) { s.open = false; s.req.destroy(); }
  agent.destroy();
  return { seconds: hold, extra: { connections: n, held, closedEarly, failed, rampDropped: ramp.dropped } };
}

const SCENARIOS = { steady: steadyScenario, burst: steadyScenario, pairing: pairingScenario, attachments: attachmentsScenario };

/** Run one scenario on this machine; resolves the report {meta, seconds, stats, rows, extra}. */
async function run(a) {
  const tokens = loadTokens(a); const ctx = makeCtx(a, tokens); const name = a.scenario || "steady";
  const meta = { scenario: name, target: ctx.base, worker: ctx.worker, rate: num(a.rate, 100), libraries: tokens.length, startedAt: null, node: process.version };
  let seconds, extra = {}, sc = null;
  if (name === "sse") {
    if (a["start-at"]) await new Promise(r => setTimeout(r, Math.max(0, num(a["start-at"], 0) - Date.now())));
    meta.startedAt = Date.now(); ({ seconds, extra } = await runSse(ctx));
  } else {
    const mk = SCENARIOS[name]; if (!mk) throw new Error("unknown scenario " + name + " (steady, burst, pairing, attachments, sse)");
    sc = mk(ctx);
    if (sc.prepare && a["no-seed"] !== "1") await sc.prepare();
    if (a["start-at"]) await new Promise(r => setTimeout(r, Math.max(0, num(a["start-at"], 0) - Date.now())));
    const factor = num(a["burst-factor"], 5), bsec = num(a["burst-seconds"], 10);
    const profile = name === "burst" ? t => (t < bsec ? factor : 1) : null;
    const arrival = ctx.stat(name + ".arrival");
    meta.startedAt = Date.now();
    const r = await L.openLoop({ rate: meta.rate, seconds: num(a.seconds, 30), maxInFlight: num(a["max-in-flight"], 4096), profile, arrive: async (k, dueAt) => { await sc.arrive(k); L.record(arrival, performance.now() - dueAt, 200, null); } });
    seconds = (r.endedAt - r.startedAt) / 1000; extra = { arrivals: r.arrivals, dropped: r.dropped };
  }
  if (sc && sc.finish) sc.finish();
  ctx.client.close();
  const stats = ctx.stats; delete stats.seed;
  return { meta, seconds, stats, rows: L.summarize(stats, seconds), extra };
}

/** Post a worker's report to the aggregator (Bearer --report-token). */
async function postReport(a, rep) {
  const c = L.createClient(); const r = await c.request("POST", String(a["report-to"]).replace(/\/+$/, "") + "/report", { headers: { Authorization: "Bearer " + (a["report-token"] || "") }, body: rep }); c.close();
  if (r.status !== 200) throw new Error("aggregator answered " + r.status + " " + (r.err || r.body));
}

/**
 * The aggregator: an HTTP server taking POST /report from --expect workers (Bearer --report-token, compared in constant
 * time), merging their histograms per op; resolves the combined report once all have reported (or --wait-s passes).
 */
function aggregate(a, onListen = () => {}) {
  const want = num(a.expect, 1), token = String(a["report-token"] || "");
  if (token.length < 16) throw new Error("--report-token must have at least 16 characters");
  const reports = [];
  return new Promise((resolve, reject) => {
    const finish = () => {
      srv.close();
      const stats = {}; for (const r of reports) for (const [op, st] of Object.entries(r.stats)) L.mergeStat(stats[op] || (stats[op] = L.newStat()), st);
      const seconds = Math.max(...reports.map(r => r.seconds), 0.001);
      const extra = {}; for (const r of reports) for (const [k, v] of Object.entries(r.extra || {})) if (typeof v === "number") extra[k] = (extra[k] || 0) + v;
      resolve({ meta: { scenario: reports[0] && reports[0].meta.scenario, workers: reports.map(r => r.meta.worker) }, seconds, stats, rows: L.summarize(stats, seconds), extra });
    };
    const srv = http.createServer((req, res) => {
      const got = Buffer.from(String(req.headers.authorization || "").replace(/^Bearer /, "")); const exp = Buffer.from(token);
      if (req.method !== "POST" || req.url !== "/report" || got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) { res.writeHead(403).end(); req.resume(); return; }
      const chunks = []; let n = 0;
      req.on("data", c => { n += c.length; if (n > 64 << 20) req.destroy(); else chunks.push(c); });
      req.on("end", () => {
        let rep; try { rep = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { res.writeHead(400).end(); return; }
        if (!rep || typeof rep.stats !== "object") { res.writeHead(400).end(); return; }
        reports.push(rep); res.writeHead(200).end("ok");
        if (reports.length >= want) finish();
      });
    });
    srv.on("error", reject);
    srv.listen(num(a.port, 9100), a.host || "0.0.0.0", () => onListen(srv.address().port));
    const waitS = num(a["wait-s"], 0); if (waitS > 0) setTimeout(() => (reports.length ? finish() : reject(new Error("no worker reported"))), waitS * 1000).unref();
  });
}

/** Print a report's table and write it to --out as JSON. */
function emit(a, rep) {
  process.stdout.write(L.formatTable(rep.rows) + "\n" + JSON.stringify(rep.extra) + "\n");
  if (a.out) fs.writeFileSync(a.out, JSON.stringify(rep, null, 2));
}

/** The command line: run (default) or aggregate. */
async function main(argv) {
  const a = parseArgs(argv); const cmd = a._[0] || "run";
  if (cmd === "aggregate") { const rep = await aggregate(a, port => process.stderr.write("aggregator listening on " + port + "\n")); emit(a, rep); return 0; }
  if (cmd !== "run") { process.stderr.write("usage: loadtest.js run|aggregate … (see the file header)\n"); return 2; }
  const rep = await run(a);
  if (a["report-to"]) await postReport(a, rep);
  emit(a, rep);
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code), e => { process.stderr.write(String(e && e.stack || e) + "\n"); process.exit(1); });

module.exports = { parseArgs, loadTokens, run, aggregate, main, seedSnapshot };
