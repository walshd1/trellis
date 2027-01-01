"use strict";
/**
 * The cluster sub-commands of `trellis-sync-server` (package o-scale; docs/OPERATIONS.md "Cluster" and its runbooks).
 * Node built-ins only.
 *
 *   trellis-sync-server proxy                     the routing proxy (src/cluster/proxy.js; with TRELLIS_PROXY_WITH_CONTROL=1
 *                                                 also the control node, src/cluster/control.js)
 *   trellis-sync-server control                   the control node
 *   trellis-sync-server cluster <command> …       talk to the control node (TRELLIS_CLUSTER_CONTROL_URL or --control,
 *                                                 default http://127.0.0.1:8788; the node token from TRELLIS_PROXY_NODE_TOKEN)
 *     init --node ID --url URL [--standby URL]    build the map from one existing server (migration step 1)
 *     add-node ID URL [--standby URL] [--weight N] [--dedicated]
 *     set-node ID [--state active|draining|down] [--weight N] [--url URL] [--standby URL] [--dedicated true|false]
 *     remove-node ID [--force]                    only an empty node (--force: one that can't be reached)
 *     status | moves | history [--n N]
 *     move <namespace-prefix> <node> [--max N]    queue moves of every placed namespace starting with the prefix
 *     drain <node>                                draining, then every library moved off it
 *     rebalance [--max-moves N]                   rate-limited (TRELLIS_CONTROL_REBALANCE_MIN_MS)
 *     cancel <move id>                            a queued move
 *     weight <namespace> <weight|none>            a library's load weight for the rebalancer
 *     place <namespace>                           where an unplaced namespace goes (the control node places it)
 * Prints JSON (status: a short table first); exit 0 on success, 1 on an error, 2 on a usage error.
 *
 * Runners: runProxy(env, logger), runControl(env, logger) start the component and stop it gracefully on SIGTERM / SIGINT
 * (exit 0). Tests: test/cluster.test.js, test/cluster-control.test.js, test/cluster-api-routes.test.js.
 */
const net = require("./net");

const USAGE = `usage: trellis-sync-server cluster <init|add-node|set-node|remove-node|status|moves|history|move|drain|rebalance|cancel|weight|place> …
  init --node ID --url URL [--standby URL]
  add-node ID URL [--standby URL] [--weight N] [--dedicated]
  set-node ID [--state active|draining|down] [--weight N] [--url URL] [--standby URL] [--dedicated true|false]
  remove-node ID [--force]
  status | moves | history [--n N]
  move <namespace-prefix> <node> [--max N]
  drain <node>
  rebalance [--max-moves N]
  cancel <move id>
  weight <namespace> <weight|none>
  place <namespace>
options: --control URL (or TRELLIS_CLUSTER_CONTROL_URL); the node token comes from TRELLIS_PROXY_NODE_TOKEN`;

/** Split argv into positional arguments and --options (a flag without a value is true). */
function parse(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) { const k = a.slice(2); const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) opt[k] = true; else { opt[k] = v; i++; } }
    else pos.push(a);
  }
  return { pos, opt };
}

/** An option's number: undefined when it was not given (or has no value), so the control node uses its own default. */
const num = v => (v === undefined || v === true ? undefined : Number(v));
const isTrue = v => v === true || v === "true";
/** The fields `set-node` changes: only the options that were given; --standby none clears the standby. */
function nodeChanges(opt) {
  const set = {};
  if (opt.state) set.state = opt.state;
  if (opt.weight !== undefined) set.weight = num(opt.weight);
  if (opt.url) set.url = opt.url;
  if (opt.standby) set.standby = opt.standby === "none" ? null : opt.standby;
  if (opt.dedicated !== undefined) set.dedicated = isTrue(opt.dedicated);
  return set;
}
/** One node's line of the table `status` prints before its JSON. */
function nodeLine(n) {
  const member = n.health && n.health.member ? "(" + n.health.member + ")" : "";
  return `${n.id.padEnd(16)} ${n.state.padEnd(9)} w=${n.weight} libraries=${n.libraries} load=${n.load} ready=${n.health ? n.health.ready : "?"} ${member}`;
}
/**
 * The sub-commands: args: how many positional arguments it needs, options: the --options it needs (fewer of either: the
 * usage text and exit code 2), run({call, pos, opt, out}): the call to the control node → the JSON to print.
 */
const COMMANDS = {
  init: { options: ["node", "url"], run: ({ call, opt }) => call("POST", "/cluster/init", { node: opt.node, url: opt.url, standby: opt.standby || null }) },
  "add-node": { args: 2, run: ({ call, pos, opt }) => call("POST", "/cluster/nodes", { id: pos[0], url: pos[1], standby: opt.standby || null, weight: num(opt.weight), dedicated: isTrue(opt.dedicated) }) },
  "set-node": { args: 1, run: ({ call, pos, opt }) => call("POST", "/cluster/nodes/" + encodeURIComponent(pos[0]), nodeChanges(opt)) },
  "remove-node": { args: 1, run: ({ call, pos, opt }) => call("DELETE", "/cluster/nodes/" + encodeURIComponent(pos[0]) + (opt.force ? "?force=1" : "")) },
  status: { async run({ call, out }) { const r = await call("GET", "/cluster/status"); for (const n of r.nodes) out(nodeLine(n)); return r; } },
  moves: { run: ({ call }) => call("GET", "/cluster/moves") },
  history: { run: ({ call, opt }) => call("GET", "/cluster/history?n=" + (num(opt.n) || 50)) },
  move: { args: 2, run: ({ call, pos, opt }) => call("POST", "/cluster/moves", { prefix: pos[0], to: pos[1], max: num(opt.max) }) },
  drain: { args: 1, run: ({ call, pos }) => call("POST", "/cluster/drain", { node: pos[0] }) },
  rebalance: { run: ({ call, opt }) => call("POST", "/cluster/rebalance", { maxMoves: num(opt["max-moves"]) || 10 }) },
  cancel: { args: 1, run: ({ call, pos }) => call("POST", `/cluster/moves/${encodeURIComponent(pos[0])}/cancel`, {}) },
  weight: { args: 2, run: ({ call, pos }) => call("POST", "/cluster/weight", { ns: pos[0], weight: pos[1] === "none" ? null : Number(pos[1]) }) },
  place: { args: 1, run: ({ call, pos }) => call("POST", "/cluster/place", { ns: pos[0] }) },
};
/** The sub-command's row when it exists and was given what it needs, else null (a usage error). */
function commandFor(cmd, pos, opt) {
  const c = Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd] : null;
  return c && pos.length >= (c.args || 0) && (c.options || []).every(o => opt[o]) ? c : null;
}
/** Calls to the control node at base with the node token; any answer but 2xx throws with its status and error. */
const controlCaller = (base, token) => async (method, p, body) => {
  const r = await net.request(base + p, { method, token, body, timeoutMs: 600000, maxBytes: 1024 * 1024 * 1024 });
  if (r.status < 200 || r.status > 299) throw new Error(`${r.status} ${(r.json && (r.json.error || r.json.code)) || r.text.slice(0, 200)}`);
  return r.json;
};

/** `trellis-sync-server cluster …` → exit code. out / err: line printers (tests). */
async function main(argv, env = process.env, out = s => console.log(s), err = s => console.error(s)) {
  const { pos, opt } = parse(argv);
  const cmd = pos.shift();
  if (!cmd || cmd === "help" || opt.help) { (cmd ? out : err)(USAGE); return cmd ? 0 : 2; }
  const token = String(env.TRELLIS_PROXY_NODE_TOKEN || "");
  if (token.length < 32) { err("trellis-sync: set TRELLIS_PROXY_NODE_TOKEN (the cluster's node token) to talk to the control node"); return 2; }
  const command = commandFor(cmd, pos, opt);
  if (!command) { err(USAGE); return 2; }
  const base = String(opt.control || env.TRELLIS_CLUSTER_CONTROL_URL || "http://127.0.0.1:8788").replace(/(?<!\/)\/+$/, "");
  let r;
  try { r = await command.run({ call: controlCaller(base, token), pos, opt, out }); }
  catch (e) { err("trellis-sync: " + e.message); return 1; }
  out(JSON.stringify(r, null, 2));
  return 0;
}

/** Stop a component on SIGTERM / SIGINT (once), then exit 0. */
function onSignals(stop, logger) {
  let done = false;
  const h = sig => { if (done) return; done = true; logger.info("shutting down", { signal: sig }); Promise.resolve(stop()).catch(e => logger.error("shutdown failed", { err: String(e && e.message) })).finally(() => process.exit(0)); };
  process.on("SIGTERM", () => h("SIGTERM")); process.on("SIGINT", () => h("SIGINT"));
}
/**
 * The metrics listener of a proxy or control process (TRELLIS_METRICS=1; src/metrics.js): process metrics plus each
 * component's stats() under the contract names → stop().
 * @param {Array<[string, {stats: () => object}]>} parts [[component, object with stats()], …]
 */
async function startMetrics(parts, env, logger) {
  const M = require("../metrics");
  if (!M.metricsConfig(env)) return () => {};
  const reg = M.createRegistry();
  const proc = M.registerProcessMetrics(reg, { component: parts[0][0], version: require("../../package.json").version });
  for (const [kind, c] of parts) M.registerStats(reg, () => c.stats(), M.STATS_SPECS[kind]);
  const srv = await M.startMetricsServer({ registry: reg, env, logger });
  return () => { proc.stop(); if (srv) srv.close(); };
}
/**
 * The message bus of a proxy or control process (src/bus/index.js; TRELLIS_BUS and friends, the same settings as the
 * nodes'): null with TRELLIS_BUS unset or memory (nothing to share between processes). dataDir: where its outbox lives (the
 * control node publishes; a proxy only listens and has none).
 */
async function startBus(env, logger, { dataDir = null, role, also }) {
  const { busConfig } = require("../bus/config");
  const { bus: cfg } = busConfig(env);
  if (cfg.kind === "memory") return null;
  const bus = require("../bus").createBus(cfg, { logger, dataDir, role, also });
  await bus.start();
  return bus;
}
/** `trellis-sync-server control`. */
async function runControl(env, logger) {
  const { controlConfig, createControl, controlAdminApp } = require("./control");
  const cfg = controlConfig(env);
  const app = controlAdminApp(cfg, env, logger);
  const bus = await startBus(env, logger, { dataDir: cfg.dataDir, role: "control" });
  const control = createControl({ cfg, logger, app, bus });
  await control.start();
  const stopMetrics = await startMetrics([["control", control]].concat(bus ? [["bus", bus]] : []), env, logger);
  onSignals(async () => { await control.stop(); if (bus) await bus.stop(); stopMetrics(); }, logger);
  return control;
}
/** `trellis-sync-server proxy` (with the control node inside when TRELLIS_PROXY_WITH_CONTROL=1). */
async function runProxy(env, logger) {
  const { proxyConfig, createProxy } = require("./proxy");
  const cfg = proxyConfig(env);
  let control = null, bus = null;
  if (cfg.withControl) {
    const { controlConfig, createControl, controlAdminApp } = require("./control");
    const ccfg = controlConfig(Object.assign({}, env, { TRELLIS_CONTROL_HOST: env.TRELLIS_CONTROL_HOST || "127.0.0.1" }));
    bus = await startBus(env, logger, { dataDir: ccfg.dataDir, role: "proxy", also: ["control"] }); // one bus for both parts of this process
    control = createControl({ cfg: ccfg, logger, app: controlAdminApp(ccfg, env, logger), bus });
    await control.start();
  } else bus = await startBus(env, logger, { role: "proxy" });
  const proxy = createProxy({ cfg, logger, bus });
  await proxy.start();
  const stopMetrics = await startMetrics([["proxy", proxy]].concat(control ? [["control", control]] : [], bus ? [["bus", bus]] : []), env, logger);
  onSignals(async () => { await proxy.stop(); if (control) await control.stop(); if (bus) await bus.stop(); stopMetrics(); }, logger);
  return { proxy, control };
}

module.exports = { main, runProxy, runControl, parse, USAGE };
