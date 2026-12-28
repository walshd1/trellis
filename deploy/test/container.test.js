/* The container image and the Compose deployments, run for real with Docker (package o-ops).
 * Image (OOPS-C01): non-root user, no shell, health check, entrypoint, ports, OCI labels.
 * Single (OOPS-C02..C04): server/docker-compose.yml + deploy/test/compose.single.test.yml started with
 *   `docker compose up --wait`; `docker inspect` shows read-only root, no capabilities, no-new-privileges, init, pids and
 *   memory limits, user 1000, healthy; sync works on the read-only root; X-Request-Id; the metrics listener needs its
 *   token; SIGTERM (docker stop) drains: the open live-update stream gets `event: bye`, the container exits 0 well inside
 *   the grace, and a restart takes the data-directory lock again.
 * HA (OOPS-C05): server/docker-compose.ha.yml + deploy/test/compose.ha.test.yml: the standby replicates and is healthy
 *   while not ready, promotion in the running container serves the replicated data, the old primary fences itself.
 * Config only (OOPS-C06): the cluster file (its proxy / control code is package o-scale) and the observability profile
 *   pass `docker compose config`.
 * Needs Docker and the image (TRELLIS_TEST_IMAGE, default trellis-sync-server:local; build it with
 *   docker compose -f server/docker-compose.yml build, see deploy/test/README.md). Skips without them.
 * Run: node --test deploy/test/container.test.js
 * Test ids: OOPS-C01..C06.
 */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const http = require("node:http");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { dockerUp, docker } = require("./docker-util");

const ROOT = path.join(__dirname, "..", "..");
const IMAGE = process.env.TRELLIS_TEST_IMAGE || "trellis-sync-server:local";
const haveImage = dockerUp() && docker(["image", "inspect", IMAGE], { check: false }).status === 0;
const skip = !dockerUp() ? "Docker unavailable" : !haveImage ? `image ${IMAGE} not built (deploy/test/README.md)` : false;
const rand = () => crypto.randomBytes(24).toString("hex");
const ENV = { TRELLIS_SYNC_DOMAIN: "sync.example.test", TRELLIS_TEST_IMAGE: IMAGE, TRELLIS_TEST_TOKEN: rand(), TRELLIS_TEST_METRICS_TOKEN: rand(), TRELLIS_TEST_REPLICA_TOKEN: rand() };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A Compose project over the given files → {run(args), port(service, port), container(service), down()}. */
function project(name, files) {
  const base = ["compose", "-p", name].concat(files.flatMap(f => ["-f", path.join(ROOT, f)]));
  const run = (args, opts = {}) => {
    const r = spawnSync("docker", base.concat(args), { encoding: "utf8", env: Object.assign({}, process.env, ENV), timeout: opts.timeout || 300000 });
    if (opts.check !== false && r.status !== 0) throw new Error(`docker compose ${args.join(" ")}: ${(r.stderr || r.stdout).slice(-3000)}`);
    return r;
  };
  return {
    run,
    port: (svc, p) => run(["port", svc, String(p)]).stdout.trim().split("\n")[0],
    container: svc => run(["ps", "-a", "-q", svc]).stdout.trim(),
    down: () => run(["down", "-v", "--remove-orphans", "-t", "30"], { check: false }),
  };
}
/** HTTP request → {status, headers, text, json}. */
async function req(base, method, p, { token, body, headers = {} } = {}) {
  const h = Object.assign({}, headers);
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h["Content-Type"] = "application/json";
  const r = await fetch(`http://${base}${p}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch (e) { json = undefined; }
  return { status: r.status, headers: r.headers, text, json };
}
/** Poll fn until it returns a truthy value (or throw after ms). */
async function until(fn, ms, what) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await sleep(500); }
  throw new Error(`timed out waiting for ${what}: ${last && last.message ? last.message : JSON.stringify(last)}`);
}
/** A one-task sync snapshot (the format PUT /v1/data takes). */
const snap = (id, title) => ({ format: "trellis-sync", version: 1, deviceId: "dev-" + id, deviceName: "dev", savedAt: Date.now(), tasks: { [id]: { v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: 1, updatedAt: Date.now(), deletedAt: null } }, projects: {}, settings: {}, tombstones: {} });
const inspect = id => JSON.parse(docker(["inspect", id]).stdout)[0];

test("OOPS-C01 image: user 1000, no shell, health check, entrypoint, ports, labels", { skip }, () => {
  const img = JSON.parse(docker(["image", "inspect", IMAGE]).stdout)[0];
  assert.equal(img.Config.User, "1000:1000");
  assert.deepEqual(img.Config.Entrypoint, ["/usr/local/bin/node", "/app/src/server.js"]);
  assert.deepEqual(img.Config.Healthcheck.Test, ["CMD", "/usr/local/bin/node", "/app/src/healthcheck.js"]);
  assert.deepEqual(Object.keys(img.Config.ExposedPorts).sort(), ["8787/tcp", "9464/tcp"]);
  assert.equal(img.Config.StopSignal, "SIGTERM");
  assert.ok(img.Config.Volumes && img.Config.Volumes["/data"]);
  assert.match(img.Config.Labels["org.opencontainers.image.source"], /github\.com\/walshd1\/trellis/);
  assert.ok(img.Config.Env.includes("NODE_ENV=production"));
  const sh = docker(["run", "--rm", "--network", "none", "--entrypoint", "/bin/sh", IMAGE, "-c", "id"], { check: false });
  assert.notEqual(sh.status, 0, "the image must not contain a shell");
  const id = docker(["run", "--rm", "--network", "none", "--entrypoint", "/usr/local/bin/node", IMAGE, "-e", "console.log(process.getuid()+':'+process.getgid())"]);
  assert.equal(id.stdout.trim(), "1000:1000");
});

describe("single mode (docker-compose.yml)", { skip }, () => {
  const p = project(`trellis-oops-single-${process.pid}`, ["server/docker-compose.yml", "deploy/test/compose.single.test.yml"]);
  let base, metrics, cid;
  before(() => {
    p.down();
    p.run(["up", "-d", "--wait", "--wait-timeout", "120", "trellis-sync"]);
    base = p.port("trellis-sync", 8787); metrics = p.port("trellis-sync", 9464); cid = p.container("trellis-sync");
  });
  after(() => { p.down(); });

  test("OOPS-C02 docker inspect: read-only root, no capabilities, no-new-privileges, init, limits, user, healthy", () => {
    const c = inspect(cid);
    assert.equal(c.HostConfig.ReadonlyRootfs, true);
    assert.deepEqual(c.HostConfig.CapDrop, ["ALL"]);
    assert.equal((c.HostConfig.CapAdd || []).length, 0);
    assert.ok(c.HostConfig.SecurityOpt.includes("no-new-privileges:true"));
    assert.equal(c.HostConfig.Init, true);
    assert.equal(c.HostConfig.PidsLimit, 256);
    assert.equal(c.HostConfig.Memory, 1024 * 1024 * 1024);
    assert.equal(c.HostConfig.Privileged, false);
    assert.equal(c.Config.User, "1000:1000");
    assert.match(Object.keys(c.HostConfig.Tmpfs).join(), /\/tmp/);
    assert.match(c.HostConfig.Tmpfs["/tmp"], /noexec/);
    assert.equal(c.HostConfig.LogConfig.Type, "json-file");
    assert.equal(c.State.Health.Status, "healthy");
    assert.equal(c.Config.StopTimeout, 30);
  });

  test("OOPS-C03 serves on a read-only root: health, ready, a sync round trip, request ids, metrics behind a token", async () => {
    assert.equal((await req(base, "GET", "/health")).status, 200);
    assert.deepEqual((await req(base, "GET", "/ready")).json, { ready: true, role: "primary" });
    const put = await req(base, "PUT", "/v1/data", { token: ENV.TRELLIS_TEST_TOKEN, body: snap("c1", "written in a container") });
    assert.equal(put.status, 200, put.text);
    const get = await req(base, "GET", "/v1/data", { token: ENV.TRELLIS_TEST_TOKEN, headers: { "X-Request-Id": "test-request-0001" } });
    assert.equal(get.json.tasks.c1.title, "written in a container");
    assert.notEqual(get.headers.get("x-request-id"), "test-request-0001", "SRV-CLUSTER-02: the request id is the server's own");
    assert.match((await req(base, "GET", "/health")).headers.get("x-request-id"), /^[A-Za-z0-9._:-]{8,128}$/);
    assert.equal((await req(metrics, "GET", "/metrics")).status, 401);
    assert.equal((await req(metrics, "GET", "/metrics", { token: "wrong-token-0123456789" })).status, 401);
    const m = await req(metrics, "GET", "/metrics", { token: ENV.TRELLIS_TEST_METRICS_TOKEN });
    assert.equal(m.status, 200);
    assert.match(m.text, /^trellis_ready 1$/m);
    assert.match(m.text, /^trellis_sync_requests_total\{op="data_put",outcome="ok"\} 1$/m);
    assert.match(m.text, /^trellis_build_info\{component="node",version="[^"]+"\} 1$/m);
    assert.doesNotMatch(m.text, new RegExp(ENV.TRELLIS_TEST_TOKEN), "no token in the metrics");
    const logs = p.run(["logs", "--no-color", "trellis-sync"]).stdout;
    const rid = get.headers.get("x-request-id");
    assert.ok(logs.includes(`"rid":"${rid}"`), "the request log line carries the server's own request id");
    assert.doesNotMatch(logs, /"rid":"test-request-0001"/, "a client's X-Request-Id is never logged as the request id");
    assert.doesNotMatch(logs, new RegExp(ENV.TRELLIS_TEST_TOKEN));
  });

  test("OOPS-C04 SIGTERM drains: the open stream gets bye, exit 0 inside the grace, the lock is taken again on restart", async () => {
    const stream = new Promise((resolve, reject) => {
      const r = http.get(`http://${base}/v1/events`, { headers: { Authorization: `Bearer ${ENV.TRELLIS_TEST_TOKEN}` } }, res => {
        let buf = ""; res.on("data", c => { buf += c; }); res.on("end", () => resolve(buf)); res.on("close", () => resolve(buf));
      });
      r.on("error", reject);
    });
    await sleep(500);
    const t0 = Date.now();
    docker(["stop", "-t", "30", cid]);
    const took = Date.now() - t0;
    const text = await stream;
    assert.match(text, /retry: 1000/); assert.match(text, /event: bye/);
    const c = inspect(cid);
    assert.equal(c.State.ExitCode, 0, "a drained stop exits 0");
    assert.equal(c.State.OOMKilled, false);
    assert.ok(took < 20000, `stopped in ${took} ms (the grace is 20 s, Docker kills at 30 s)`);
    const logs = p.run(["logs", "--no-color", "trellis-sync"]).stdout;
    assert.match(logs, /shutting down: draining/); assert.match(logs, /"msg":"stopped"/);
    docker(["start", cid]);
    base = p.port("trellis-sync", 8787); // a random host port is chosen again on start
    await until(async () => (await req(base, "GET", "/ready")).status === 200, 60000, "ready after the restart");
    assert.equal((await req(base, "GET", "/v1/data", { token: ENV.TRELLIS_TEST_TOKEN })).json.tasks.c1.title, "written in a container", "data kept in the volume");
  });
});

describe("ha mode (docker-compose.ha.yml)", { skip }, () => {
  const p = project(`trellis-oops-ha-${process.pid}`, ["server/docker-compose.ha.yml", "deploy/test/compose.ha.test.yml"]);
  let prim, stby;
  before(() => {
    p.down();
    p.run(["up", "-d", "--wait", "--wait-timeout", "120", "trellis-primary", "trellis-standby"]);
    prim = p.port("trellis-primary", 8787); stby = p.port("trellis-standby", 8787);
  });
  after(() => { p.down(); });

  test("OOPS-C05 replicate, stay healthy while not ready, promote in place, the old primary fences itself", async () => {
    assert.equal((await req(prim, "GET", "/ready")).status, 200);
    const r = await req(stby, "GET", "/ready");
    assert.equal(r.status, 503); assert.equal(r.json.reason, "standby");
    assert.equal(inspect(p.container("trellis-standby")).State.Health.Status, "healthy", "a standby is healthy (not ready)");
    assert.equal((await req(prim, "PUT", "/v1/data", { token: ENV.TRELLIS_TEST_TOKEN, body: snap("h1", "replicated") })).status, 200);
    await until(async () => { const h = await req(stby, "GET", "/v1/health", { token: ENV.TRELLIS_TEST_REPLICA_TOKEN }); return h.json && h.json.ha && h.json.ha.replica && h.json.ha.replica.following && h.json.ha.replica.lagChanges === 0; }, 30000, "the standby caught up");
    p.run(["exec", "-T", "trellis-standby", "/usr/local/bin/node", "/app/src/server.js", "promote", "--data", "/data"]);
    await until(async () => (await req(stby, "GET", "/ready")).status === 200, 30000, "the promoted standby is ready");
    assert.equal((await req(stby, "GET", "/v1/data", { token: ENV.TRELLIS_TEST_TOKEN })).json.tasks.h1.title, "replicated");
    const fenced = await until(async () => { const x = await req(prim, "GET", "/ready"); return x.status === 503 && x.json.reason === "fenced" && x.json; }, 30000, "the old primary fenced");
    assert.equal(fenced.role, "fenced");
  });
});

test("OOPS-C06 cluster and observability Compose files are valid (config only: the cluster code is package o-scale)", { skip: dockerUp() ? false : "Docker unavailable" }, () => {
  const env = Object.assign({}, process.env, ENV, { TRELLIS_SYNC_NODE_TOKEN: rand(), TRELLIS_METRICS_TOKEN: rand() });
  const override = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-oops-")), "no-env-file.yml");
  try {
    for (const files of [["docker-compose.cluster.yml"], ["docker-compose.yml", "docker-compose.observability.yml"]]) {
      const base = ["compose", "-p", "trellis-oops-config"].concat(files.flatMap(f => ["-f", path.join(ROOT, "server", f)]), ["--profile", "observability"]);
      const services = spawnSync("docker", base.concat(["config", "--services"]), { encoding: "utf8", env }).stdout.trim().split("\n");
      // the files read server/.env (the operator's secrets): replace it with nothing for the check
      fs.writeFileSync(override, "services:\n" + services.map(n => `  ${n}:\n    env_file: !reset []\n`).join(""));
      const r = spawnSync("docker", base.concat(["-f", override, "config", "--format", "json"]), { encoding: "utf8", env });
      assert.equal(r.status, 0, `${files.join(" + ")}: ${r.stderr}`);
      const cfg = JSON.parse(r.stdout);
      for (const [name, svc] of Object.entries(cfg.services).filter(([n]) => n.startsWith("trellis-"))) {
        assert.equal(svc.read_only, true, `${name}: read_only`);
        assert.deepEqual(svc.cap_drop, ["ALL"], `${name}: cap_drop`);
        assert.equal(svc.user, "1000:1000", `${name}: user`);
      }
      if (files[0] === "docker-compose.cluster.yml") {
        assert.deepEqual(cfg.services["trellis-proxy"].command, ["proxy"]);
        assert.deepEqual(cfg.services["trellis-control"].command, ["control"]);
        assert.deepEqual(cfg.services["trellis-node-1"].command, ["serve"]);
      } else {
        for (const n of ["prometheus", "alertmanager", "grafana", "blackbox"]) assert.ok(Object.keys(cfg.services).some(k => k.includes(n)), n);
        for (const svc of Object.values(cfg.services)) for (const pt of svc.ports || []) {
          if (![80, 443].includes(pt.target)) assert.equal(pt.host_ip, "127.0.0.1", "observability ports only on loopback");
        }
      }
    }
  } finally { fs.unlinkSync(override); fs.rmdirSync(path.dirname(override)); }
});
