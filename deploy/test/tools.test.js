/* Upstream tools check the observability and proxy configuration (package o-ops): promtool (rule syntax and the unit
 * tests in deploy/observability/tests), promtool check config (prometheus.yml), amtool (alertmanager.yml) and caddy
 * validate (the three Caddyfiles). Each runs from the pinned image the Compose files use, offline (--network none),
 * with the repository mounted read-only. Skips when Docker is unavailable (OOPS_SKIP_DOCKER=1 forces the skip).
 * DOCKER_MIRROR=mirror.gcr.io pulls through a mirror when Docker Hub rate limits.
 * Run: node --test deploy/test/tools.test.js
 * Test ids: OOPS-T01..T04.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { dockerUp, mirrored, docker, ensureImage } = require("./docker-util");

const ROOT = path.join(__dirname, "..", "..");
const compose = fs.readFileSync(path.join(ROOT, "server", "docker-compose.observability.yml"), "utf8") + fs.readFileSync(path.join(ROOT, "server", "docker-compose.yml"), "utf8");
/** The pinned image reference a Compose file uses for `name` (so the tests check with the version that runs). */
const pinned = name => { const m = compose.match(new RegExp(`image: (${name}:[^\\s]+@sha256:[0-9a-f]{64})`)); assert.ok(m, `pinned ${name} image`); return m[1]; };
const skip = dockerUp() ? false : "Docker unavailable";
/** Run a tool from `image` with the repo at /repo (read-only, no network, a tmpfs /tmp) → {status, out}. */
function tool(image, entrypoint, args, env = {}) {
  const envArgs = Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  const ref = ensureImage(mirrored(image));
  const r = docker(["run", "--rm", "--network", "none", "--user", "65534:65534", "-v", `${ROOT}:/repo:ro`, "-w", "/repo", "--tmpfs", "/tmp"].concat(envArgs, ["--entrypoint", entrypoint, ref], args), { check: false });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test("OOPS-T01 promtool: the rule files are valid and their unit tests pass", { skip }, () => {
  const img = pinned("prom/prometheus");
  const c = tool(img, "promtool", ["check", "rules", "deploy/observability/rules/trellis-alerts.rules.yml", "deploy/observability/rules/trellis-slo.rules.yml"]);
  assert.equal(c.status, 0, c.out);
  const t = tool(img, "promtool", ["test", "rules", "deploy/observability/tests/trellis-rules.test.yml"]);
  assert.equal(t.status, 0, t.out);
  assert.match(t.out, /SUCCESS/);
});

test("OOPS-T02 promtool: prometheus.yml is a valid configuration", { skip }, () => {
  // --syntax-only: skip opening the rule files and credentials_file at their in-container paths (T01 checks the rules)
  const r = tool(pinned("prom/prometheus"), "promtool", ["check", "config", "--syntax-only", "deploy/observability/prometheus/prometheus.yml"]);
  assert.equal(r.status, 0, r.out);
});

test("OOPS-T03 amtool: alertmanager.yml is a valid configuration", { skip }, () => {
  const r = tool(pinned("prom/alertmanager"), "amtool", ["check-config", "deploy/observability/alertmanager/alertmanager.yml"]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /SUCCESS/);
});

test("OOPS-T04 caddy validate: the single, ha and cluster Caddyfiles", { skip }, () => {
  for (const f of ["Caddyfile", "Caddyfile.ha", "Caddyfile.cluster"]) {
    const r = tool(pinned("caddy"), "caddy", ["validate", "--adapter", "caddyfile", "--config", `server/${f}`], { TRELLIS_SYNC_DOMAIN: "sync.example.com", XDG_DATA_HOME: "/tmp", XDG_CONFIG_HOME: "/tmp", HOME: "/tmp" });
    // the domain comes from the environment, as in the Compose files; validate provisions the apps without serving
    assert.equal(r.status, 0, `${f}: ${r.out.slice(-1500)}`);
  }
});
