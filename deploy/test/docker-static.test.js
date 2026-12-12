/* Dockerfile and Compose files, checked without Docker (package o-ops).
 * Dockerfile lint (OOPS-L01): the hadolint-style rules this project relies on: every FROM pinned by digest (or a build
 * stage / scratch), a non-root numeric USER in the final stage, a HEALTHCHECK, an exec-form ENTRYPOINT, STOPSIGNAL, no
 * ADD of URLs, no secrets in ARG / ENV, no `latest`, no `curl | sh`, apt / apk caches not kept, the build CA only as a
 * BuildKit secret. Compose (OOPS-L02..L04): every Trellis service has the full hardening set (read-only root, tmpfs /tmp,
 * cap_drop ALL, no-new-privileges, pids and memory limits, init, user 1000, health check, stop grace longer than the
 * drain, rotated logs), every third-party image is pinned by digest, no secret is written into a Compose file, the
 * observability ports bind to loopback, .dockerignore keeps secrets and the deploy folder out of the build context.
 * The four reverse-proxy configurations (OOPS-L05: server/Caddyfile, Caddyfile.ha, Caddyfile.cluster and the Terraform
 * module's Caddyfile.tftpl) carry the same common directives: compression, the body limit, the dropped client request id
 * and trace context, flush_interval -1 for the live-update stream, HSTS and no Server header.
 * Run: node --test deploy/test/docker-static.test.js
 * Test ids: OOPS-L01..L05.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const YAML = require("yaml");

const ROOT = path.join(__dirname, "..", "..");
const SERVER = path.join(ROOT, "server");
const COMPOSE = ["docker-compose.yml", "docker-compose.ha.yml", "docker-compose.cluster.yml", "docker-compose.observability.yml"];
const load = f => YAML.parse(fs.readFileSync(path.join(SERVER, f), "utf8"), { merge: true });
const DIGEST = /@sha256:[0-9a-f]{64}$/;

/** Dockerfile → instructions [{op, args, line}] with continuation lines joined and comments dropped. */
function instructions(text) {
  const out = []; let cur = null;
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    if (!cur && (/^\s*#/.test(line) || !line.trim())) return;
    if (cur && /^\s*#/.test(line)) return;
    const body = line.endsWith("\\") ? line.slice(0, -1) : line;
    if (cur) cur.args += " " + body.trim(); else { const m = body.trim().match(/^(\w+)\s*(.*)$/); cur = { op: m[1].toUpperCase(), args: m[2], line: i + 1 }; }
    if (!line.endsWith("\\")) { out.push(cur); cur = null; }
  });
  return out;
}

test("OOPS-L01 Dockerfile lint: pinned base, scratch runtime, non-root USER, HEALTHCHECK, exec ENTRYPOINT, no secrets", () => {
  const text = fs.readFileSync(path.join(SERVER, "Dockerfile"), "utf8");
  const ins = instructions(text);
  const args = Object.fromEntries(ins.filter(i => i.op === "ARG").map(i => i.args.split("=")).map(([k, ...v]) => [k.trim(), v.join("=")]));
  assert.match(args.NODE_IMAGE, /^node:22-alpine@sha256:[0-9a-f]{64}$/, "the default base is docker.io-compatible and pinned by digest");
  const stages = new Set();
  for (const f of ins.filter(i => i.op === "FROM")) {
    const [ref, , alias] = f.args.split(/\s+/);
    const resolved = ref.replace(/^\$\{(\w+)\}$/, (_, k) => args[k]);
    assert.ok(resolved === "scratch" || stages.has(resolved) || DIGEST.test(resolved), `line ${f.line}: FROM ${ref} must be pinned by digest`);
    assert.doesNotMatch(resolved, /:latest(@|$)/);
    if (alias) stages.add(alias);
  }
  const lastFrom = ins.map(i => i.op).lastIndexOf("FROM");
  assert.equal(ins[lastFrom].args.trim(), "scratch", "the runtime stage is FROM scratch");
  const final = ins.slice(lastFrom);
  const user = final.filter(i => i.op === "USER").pop();
  assert.ok(user, "USER in the final stage"); assert.match(user.args, /^[1-9]\d*:[1-9]\d*$/, "numeric non-root user:group");
  assert.ok(final.some(i => i.op === "HEALTHCHECK" && /CMD \[/.test(i.args)), "exec-form HEALTHCHECK");
  const ep = final.find(i => i.op === "ENTRYPOINT"); assert.ok(ep && ep.args.trim().startsWith("["), "exec-form ENTRYPOINT (signals reach node)");
  assert.ok(final.some(i => i.op === "STOPSIGNAL" && i.args.trim() === "SIGTERM"));
  for (const i of ins) {
    assert.ok(!(i.op === "ADD" && /https?:\/\//.test(i.args)), `line ${i.line}: no ADD of a URL`);
    assert.doesNotMatch(i.args, /curl[^|]*\|\s*(ba)?sh|wget[^|]*\|\s*(ba)?sh/, `line ${i.line}: no pipe to a shell`);
    if (i.op === "ARG" || i.op === "ENV") assert.doesNotMatch(i.args, /(TOKEN|SECRET|PASSWORD|_KEY)\s*[= ]/i, `line ${i.line}: no secrets in ${i.op}`);
    if (i.op === "RUN") { assert.doesNotMatch(i.args, /apt-get install(?![^&]*--no-install-recommends)/); assert.doesNotMatch(i.args, /apk add(?![^&]*--no-cache)/); }
    if (i.op === "COPY") assert.doesNotMatch(i.args, /\.env\b|secrets|ca-bundle|\.pem/, `line ${i.line}: never copy secrets or the build CA`);
  }
  assert.match(text, /--mount=type=secret,id=build_ca,required=false/, "the build CA is a BuildKit secret");
  for (const d of ["NODE_ENV=production", "TMPDIR=/tmp"]) assert.ok(text.includes(d), d);
});

test("OOPS-L02 every Trellis service in every Compose file carries the full hardening set", () => {
  for (const f of COMPOSE) {
    const c = load(f);
    for (const [name, s] of Object.entries(c.services).filter(([n]) => n.startsWith("trellis-"))) {
      const at = `${f} ${name}`;
      assert.equal(s.read_only, true, `${at}: read_only`);
      assert.ok((s.tmpfs || []).some(t => /^\/tmp:.*noexec/.test(t)), `${at}: tmpfs /tmp noexec`);
      assert.deepEqual(s.cap_drop, ["ALL"], `${at}: cap_drop`);
      assert.equal(s.cap_add, undefined, `${at}: no cap_add`);
      assert.ok((s.security_opt || []).includes("no-new-privileges:true"), `${at}: no-new-privileges`);
      assert.ok(s.pids_limit > 0 && s.mem_limit, `${at}: pids and memory limits`);
      assert.equal(s.init, true, `${at}: init`);
      assert.equal(s.user, "1000:1000", `${at}: user`);
      assert.notEqual(s.privileged, true); assert.equal(s.network_mode, undefined, `${at}: no host network`);
      assert.deepEqual(s.healthcheck.test, ["CMD", "/usr/local/bin/node", "/app/src/healthcheck.js"], `${at}: health check`);
      const grace = parseInt(s.stop_grace_period, 10); const drain = Number((s.environment || {}).TRELLIS_SHUTDOWN_GRACE_MS || 20000) / 1000;
      assert.ok(grace > drain, `${at}: stop_grace_period ${grace}s must exceed the drain ${drain}s`);
      assert.equal(s.logging.driver, "json-file"); assert.ok(s.logging.options["max-size"], `${at}: log rotation`);
      for (const v of s.volumes || []) assert.doesNotMatch(String(v), /docker\.sock/, `${at}: no Docker socket`);
      for (const [k, v] of Object.entries(s.environment || {})) if (/(TOKEN|SECRET|PASSWORD)$/.test(k)) assert.match(String(v), /^\$\{/, `${at}: ${k} only from the environment / .env`);
    }
  }
});

test("OOPS-L03 third-party images pinned by digest; the Trellis image from a build arg with a pinned default", () => {
  for (const f of COMPOSE) {
    const c = load(f);
    for (const [name, s] of Object.entries(c.services)) {
      if (name.startsWith("trellis-")) { assert.match(s.image, /^\$\{TRELLIS_IMAGE:-[^}]+\}$/, `${f} ${name}: image`); if (s.build) assert.match(s.build.args.NODE_IMAGE, /^\$\{NODE_IMAGE:-node:22-alpine@sha256:[0-9a-f]{64}\}$/); continue; }
      assert.match(s.image, DIGEST, `${f} ${name}: ${s.image} must be pinned by digest`);
      assert.equal(s.privileged, undefined);
    }
  }
  const obs = load("docker-compose.observability.yml");
  for (const [name, s] of Object.entries(obs.services)) {
    assert.deepEqual(s.profiles, ["observability"], `${name}: only with --profile observability`);
    for (const p of s.ports || []) assert.match(String(p), /^127\.0\.0\.1:/, `${name}: ${p} must bind to loopback`);
  }
  assert.ok(Object.values(obs.secrets).every(x => x.file && x.file.startsWith("./secrets/")), "observability secrets come from files");
});

test("OOPS-L04 build context and repository keep secrets out", () => {
  const di = fs.readFileSync(path.join(ROOT, ".dockerignore"), "utf8").split("\n").map(l => l.trim());
  for (const p of ["**/secrets", "deploy", ".env"].filter(Boolean)) assert.ok(di.some(l => l === p || l === `**/${p}` || l === `${p}/`), `.dockerignore: ${p}`);
  const gi = fs.readFileSync(path.join(SERVER, ".gitignore"), "utf8");
  assert.match(gi, /^secrets\/?$/m, "server/.gitignore: secrets/");
  for (const f of ["Caddyfile", "Caddyfile.ha", "Caddyfile.cluster"]) assert.match(fs.readFileSync(path.join(SERVER, f), "utf8"), /\{\$TRELLIS_SYNC_DOMAIN\}/, `${f}: domain from the environment`);
});

// The directives every proxy configuration shares, in order; anything else (the upstreams, health checks, TLS) may differ.
const PROXY_COMMON = /^(encode|max_size|request_header|flush_interval|Strict-Transport-Security|-Server)\b/;
const PROXIES = ["server/Caddyfile", "server/Caddyfile.ha", "server/Caddyfile.cluster", "deploy/terraform/modules/trellis-vm-cloudinit/templates/Caddyfile.tftpl"];
test("OOPS-L05 the four proxy configurations share the same common directives (flush_interval -1 included)", () => {
  const common = f => fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").map(l => l.trim()).filter(l => PROXY_COMMON.test(l));
  const want = common(PROXIES[0]);
  for (const l of ["encode gzip", "max_size 60MB", "request_header -X-Request-Id", "request_header -Traceparent", "request_header -Tracestate", "flush_interval -1", 'Strict-Transport-Security "max-age=31536000"', "-Server"])
    assert.ok(want.includes(l), `${PROXIES[0]}: ${l}`);
  for (const f of PROXIES.slice(1)) assert.deepEqual(common(f), want, `${f}: the common directives differ from ${PROXIES[0]} (change all four together)`);
  for (const f of PROXIES) {
    const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
    const rp = txt.slice(txt.indexOf("reverse_proxy"), txt.indexOf("\theader {"));
    assert.match(rp, /^\s*flush_interval -1\s*$/m, `${f}: flush_interval -1 inside the reverse_proxy block (the live-update stream)`);
  }
});
