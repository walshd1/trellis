#!/usr/bin/env node
"use strict";
/**
 * Local benchmarks for docs/CAPACITY.md: starts a topology of real server processes on this machine, drives it with
 * scripts/loadtest/loadtest.js in distributed mode (--workers worker processes and one aggregator, all local) and
 * writes one JSON file with the machine spec, every step's report and the servers' memory.
 *
 *   node scripts/loadtest/bench.js --topology node|proxy1|proxy2 [--libraries 3000] [--workers 2] [--out file.json]
 *        [--rates 250,500,1000,1500,2000] [--keep-going] [--step-seconds 15] [--sse 5000] [--only steady,sse,pairing,attachments,burst]
 *
 * node: one sync node (no cluster). proxy1: control node + routing proxy + 1 node. proxy2: control + proxy + 2 nodes
 * (libraries split between them). Steady steps go up the --rates list and stop after the first step that misses
 * p99 < 300 ms, has more than 1 % errors or drops arrivals; the highest passing rate is reported as maxSteadyRate.
 * The SSE soak samples each server's resident memory before and with the streams open (KiB per stream).
 * Data folders are made under --dir (default: the OS temp folder) and deleted at the end.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { parseArgs, aggregate } = require("./loadtest");

const ROOT = path.join(__dirname, "..", "..");
const SERVER = path.join(ROOT, "server", "src", "server.js");
const LOADTEST = path.join(__dirname, "loadtest.js");
const num = (v, d) => (v === undefined ? d : Number(v));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Resident memory of a process in KiB (Linux /proc; 0 elsewhere). */
function rssKiB(pid) {
  try { const m = /VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8")); return m ? +m[1] : 0; } catch { return 0; }
}

/** CPU seconds (user + system) a process has used (Linux /proc; 0 elsewhere). */
function cpuSec(pid) {
  try { const f = fs.readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" "); return (Number(f[11]) + Number(f[12])) / 100; } catch { return 0; }
}

/** A free TCP port on 127.0.0.1. */
function freePort() {
  return new Promise((res, rej) => { const s = require("node:net").createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); s.on("error", rej); });
}

/** Start the server binary with args and env; resolves {base, proc, stop} once readyPath answers below 500. */
async function startProc(args, env, readyPath = "/health") {
  const port = await freePort(); const logs = [];
  const proc = spawn(process.execPath, [SERVER, ...args], { env: Object.assign({ PATH: process.env.PATH }, env, { PORT: String(port), TRELLIS_CONTROL_PORT: String(port) }), stdio: ["ignore", "pipe", "pipe"] });
  proc.stdout.on("data", d => logs.push(String(d))); proc.stderr.on("data", d => logs.push(String(d)));
  let exited = null; proc.on("exit", c => { exited = c; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 400; i++) {
    if (exited !== null) throw new Error(args.join(" ") + " exited " + exited + ": " + logs.join("").slice(-2000));
    try { const r = await fetch(base + readyPath); if (r.status < 500) return { base, proc, logs, stop: () => new Promise(r2 => { if (exited !== null) return r2(); proc.once("exit", r2); proc.kill("SIGKILL"); }) }; } catch { /* not yet */ }
    await sleep(50);
  }
  throw new Error(args.join(" ") + " did not start: " + logs.join("").slice(-2000));
}

/** POST/GET JSON with the node token (cluster set-up calls to the control node). */
async function ctl(base, method, p, token, body) {
  const r = await fetch(base + p, { method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); if (r.status !== 200) throw new Error(method + " " + p + ": " + r.status + " " + text); return JSON.parse(text);
}

/**
 * Start a topology. Returns {target, procs: {name: proc}, stop()}. Every node gets the benchmark's limits: no request
 * rate limits, open pairing limits, TRELLIS_SYNC_EVENTS_MAX 50000.
 */
async function startTopology(kind, dir, tokens) {
  const nodeToken = crypto.randomBytes(32).toString("base64url");
  const common = { TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_LIBREOFFICE: "", TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_CONTROL_HOST: "127.0.0.1", TRELLIS_SYNC_EVENTS_MAX: "50000",
    TRELLIS_SYNC_PAIR_RATE_MAX: "1000000", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "1000000", TRELLIS_SYNC_PAIR_MAX_PENDING: "1000000", TRELLIS_SYNC_PAIR_POLL_MAX: "1000000", TRELLIS_SYNC_PAIR_STEP_MAX: "1000000", TRELLIS_SYNC_PAIR_CLAIM_MAX: "1000000", TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY: "1000000", TRELLIS_SYNC_PAIR_LIBRARY_HOURLY: "1000000", TRELLIS_SYNC_PAIR_LIMITER_KEYS: "1000000" };
  const nNodes = kind === "proxy2" ? 2 : 1; const procs = {}; const all = [];
  // the server identity key every cluster node shares (a cluster node refuses to start without one)
  const keyFile = path.join(dir, "server-key.json"); if (kind !== "node" && !fs.existsSync(keyFile)) require(path.join(ROOT, "server", "src", "server-key.js")).init(keyFile);
  const tokFile = i => { const f = path.join(dir, `tokens-${i}.txt`); fs.writeFileSync(f, tokens.filter((_, k) => k % nNodes === i).join("\n")); return f; };
  try {
    if (kind === "node") {
      procs.node1 = await startProc([], Object.assign({}, common, { TRELLIS_SYNC_TOKENS_FILE: tokFile(0), TRELLIS_SYNC_DATA_DIR: path.join(dir, "n1") }));
      all.push(procs.node1);
      return { target: procs.node1.base, procs, stop: () => Promise.all(all.map(p => p.stop())) };
    }
    procs.control = await startProc(["control"], Object.assign({}, common, { TRELLIS_CONTROL_DATA_DIR: path.join(dir, "control"), TRELLIS_PROXY_NODE_TOKEN: nodeToken, TRELLIS_CONTROL_MOVE_GAP_MS: "100" })); all.push(procs.control);
    for (let i = 0; i < nNodes; i++) {
      const id = "n" + (i + 1);
      procs["node" + (i + 1)] = await startProc([], Object.assign({}, common, { TRELLIS_SYNC_TOKENS_FILE: tokFile(i), TRELLIS_SYNC_DATA_DIR: path.join(dir, id), TRELLIS_NODE_ID: id, TRELLIS_PROXY_NODE_TOKEN: nodeToken, TRELLIS_SYNC_SERVER_KEY_FILE: keyFile, TRELLIS_NODE_CONTROL_URL: procs.control.base }));
      all.push(procs["node" + (i + 1)]);
    }
    await ctl(procs.control.base, "POST", "/cluster/init", nodeToken, { node: "n1", url: procs.node1.base });
    if (nNodes > 1) await ctl(procs.control.base, "POST", "/cluster/nodes", nodeToken, { id: "n2", url: procs.node2.base });
    procs.proxy = await startProc(["proxy"], Object.assign({}, common, { TRELLIS_PROXY_MAP: "control", TRELLIS_PROXY_CONTROL_URL: procs.control.base, TRELLIS_PROXY_NODE_TOKEN: nodeToken }), "/ready"); all.push(procs.proxy);
    // wait until the proxy has the control node's map (libraries without data yet are placed on their first request)
    for (let i = 0; i < 300; i++) {
      const m = await ctl(procs.control.base, "GET", "/cluster/map", nodeToken);
      const h = await (await fetch(procs.proxy.base + "/health")).json();
      if (m.map && h.mapVersion >= m.map.version) break;
      await sleep(100);
    }
    return { target: procs.proxy.base, procs, stop: () => Promise.all(all.map(p => p.stop())) };
  } catch (e) { await Promise.all(all.map(p => p.stop())); throw e; }
}

/**
 * One distributed load step: an in-process aggregator, `workers` loadtest.js worker processes each running args with
 * its share of the rate (and of --connections), resolves the combined report plus each server's CPU seconds used.
 */
async function step(topo, workers, args, procs) {
  const token = crypto.randomBytes(24).toString("base64url");
  let port; const agg = aggregate({ port: "0", host: "127.0.0.1", expect: String(workers), "report-token": token, "wait-s": "900" }, p => { port = p; });
  while (!port) await sleep(10);
  const t0 = Date.now(); const startAt = Date.now() + 2500;
  // CPU is counted from the common start (after the workers' set-up exchanges) to the last report
  let cpu0 = null; const cpuTimer = setTimeout(() => { cpu0 = Object.fromEntries(Object.entries(procs).map(([k, p]) => [k, cpuSec(p.proc.pid)])); }, Math.max(0, startAt - Date.now()));
  const kids = [];
  for (let w = 0; w < workers; w++) {
    const a = Object.assign({}, args);
    for (const k of ["rate", "connections", "write-rate"]) if (a[k] !== undefined) a[k] = String(+a[k] / workers);
    const argv = ["run", "--target", topo.target, "--report-to", `http://127.0.0.1:${port}`, "--report-token", token, "--start-at", String(startAt)];
    if (!a["worker-id"]) a["worker-id"] = "w" + (w + 1);
    if (a.scenario === "sse") a.slice = w + "/" + workers; // disjoint libraries: each worker times only its own writes
    for (const [k, v] of Object.entries(a)) if (k !== "tokens-count") argv.push("--" + k, String(v));
    const kid = spawn(process.execPath, [LOADTEST, ...argv], { stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; kid.stderr.on("data", d => { err += d; });
    kids.push(new Promise(r => kid.on("exit", c => r(c ? "worker " + w + " exit " + c + ": " + err.slice(-800) : null))));
  }
  const [rep, ...errs] = await Promise.all([agg, ...kids]);
  const wall = (Date.now() - t0) / 1000; clearTimeout(cpuTimer);
  if (cpu0) rep.cpuSec = Object.fromEntries(Object.entries(procs).map(([k, p]) => [k, +(cpuSec(p.proc.pid) - cpu0[k]).toFixed(2)]));
  rep.wallSec = +wall.toFixed(1);
  if (errs.some(Boolean)) rep.workerErrors = errs.filter(Boolean);
  delete rep.stats;
  return rep;
}

/** The SSE soak with resident memory sampled before, while held (via a timer mid-hold) and after. */
async function sseStep(topo, workers, args, procs) {
  const before = Object.fromEntries(Object.entries(procs).map(([k, p]) => [k, rssKiB(p.proc.pid)]));
  let held = null; const at = (num(args.connections, 1000) / num(args.rate, 500) + num(args.seconds, 20) * 0.7 + 1.5) * 1000;
  const timer = setTimeout(() => { held = Object.fromEntries(Object.entries(procs).map(([k, p]) => [k, rssKiB(p.proc.pid)])); }, at);
  const rep = await step(topo, workers, args, procs); clearTimeout(timer);
  const n = num(args.connections, 1000);
  rep.rssKiB = { before, held };
  if (held) rep.kibPerStream = Object.fromEntries(Object.keys(procs).map(k => [k, +((held[k] - before[k]) / n).toFixed(2)]));
  return rep;
}

/** The benchmark run: machine spec, topology, the steps of --only, a JSON report. */
async function main() {
  const a = parseArgs(process.argv.slice(2));
  const kind = a.topology || "node"; const L = num(a.libraries, 3000), W = num(a.workers, 2), S = num(a["step-seconds"], 15);
  const only = new Set(String(a.only || "steady,burst,sse,pairing,attachments").split(","));
  const dir = fs.mkdtempSync(path.join(a.dir || os.tmpdir(), "trellis-bench-"));
  const tokens = Array.from({ length: L }, (_, i) => `bench-lib-${String(i + 1).padStart(5, "0")}-${crypto.createHash("sha256").update("b" + i).digest("hex").slice(0, 20)}`);
  const tf = path.join(dir, "all-tokens.txt"); fs.writeFileSync(tf, tokens.join("\n"));
  const spec = { cpus: os.cpus().length, cpuModel: os.cpus()[0] && os.cpus()[0].model, memGiB: +(os.totalmem() / 2 ** 30).toFixed(1), os: os.type() + " " + os.release(), node: process.version, nofile: require("node:child_process").spawnSync("sh", ["-c", "ulimit -n"], { encoding: "utf8" }).stdout.trim() };
  const out = { spec, topology: kind, libraries: L, workers: W, startedAt: new Date().toISOString(), steps: {} };
  const log = (...x) => process.stderr.write(x.join(" ") + "\n");
  const topo = await startTopology(kind, dir, tokens);
  try {
    const base = { "tokens-file": tf, "max-in-flight": "4096", "tokens-count": L, "state-dir": dir };
    log("seeding", L, "libraries");
    // every worker id gets its device state once (the first also writes the tasks); later steps start in sync
    for (let w = 1; w <= W; w++) out.steps["seed" + w] = await step(topo, 1, Object.assign({}, base, { scenario: "steady", seconds: "0", tasks: w === 1 ? num(a.tasks, 200) : 0, "seed-concurrency": "32", "worker-id": "w" + w }), topo.procs);
    let best = 0;
    if (only.has("steady")) {
      out.steps.steady = [];
      for (const rate of String(a.rates || "250,500,1000,1500,2000").split(",").map(Number)) {
        const r = await step(topo, W, Object.assign({}, base, { scenario: "steady", rate, seconds: S, tasks: 0 }), topo.procs);
        const arr = r.rows["steady.arrival"] || {}; const errs = Object.values(r.rows).reduce((s, x) => s + (x.count - x.ok), 0); const n = Object.values(r.rows).reduce((s, x) => s + x.count, 0);
        r.pass = !!arr.count && arr.p99 < 300 && errs / Math.max(n, 1) <= 0.01 && !(r.extra.dropped > 0);
        out.steps.steady.push(Object.assign({ rate }, r)); log("steady", rate, JSON.stringify({ p99: arr.p99, perSec: arr.perSec, errs, pass: r.pass, cpu: r.cpuSec }));
        if (r.pass) best = Math.max(best, rate); else if (a["keep-going"] !== "1") break;
      }
      out.maxSteadyRate = best;
    }
    if (only.has("burst")) {
      const rate = Math.max(100, Math.round((best || 500) / 3));
      out.steps.burst = await step(topo, W, Object.assign({}, base, { scenario: "burst", rate, seconds: S, "burst-factor": "3", "burst-seconds": "5", tasks: 0 }), topo.procs);
      out.steps.burst.rate = rate; log("burst", rate, JSON.stringify(out.steps.burst.rows["burst.arrival"]));
    }
    if (only.has("pairing")) { out.steps.pairing = await step(topo, W, Object.assign({}, base, { scenario: "pairing", rate: num(a["pair-rate"], 50), seconds: S }), topo.procs); log("pairing", JSON.stringify(out.steps.pairing.rows["pairing.arrival"])); }
    if (only.has("attachments")) { out.steps.attachments = await step(topo, W, Object.assign({}, base, { scenario: "attachments", rate: num(a["blob-rate"], 40), seconds: S, "blob-bytes": "262144" }), topo.procs); log("attachments", JSON.stringify(out.steps.attachments.rows["blob.put"])); }
    if (only.has("sse")) { out.steps.sse = await sseStep(topo, W, Object.assign({}, base, { scenario: "sse", connections: num(a.sse, 5000), rate: "1000", seconds: "20", "write-rate": "20" }), topo.procs); log("sse", JSON.stringify(out.steps.sse.extra), JSON.stringify(out.steps.sse.kibPerStream)); }
    out.rssKiBEnd = Object.fromEntries(Object.entries(topo.procs).map(([k, p]) => [k, rssKiB(p.proc.pid)]));
    out.diskBytes = dirBytes(dir);
  } finally {
    await topo.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const json = JSON.stringify(out, null, 2);
  if (a.out) fs.writeFileSync(a.out, json); else process.stdout.write(json + "\n");
}

/** Total size of the files under a folder (the data written by a run). */
function dirBytes(d) {
  let n = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) n += dirBytes(p); else if (e.isFile()) n += fs.statSync(p).size; }
  return n;
}

if (require.main === module) main().catch(e => { process.stderr.write(String(e && e.stack || e) + "\n"); process.exit(1); });

module.exports = { startTopology, step };
