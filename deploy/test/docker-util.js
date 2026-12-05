/* Docker helpers for the deploy tests (package o-ops): skip cleanly without Docker, pull through a mirror.
 * DOCKER_MIRROR (e.g. "mirror.gcr.io" or "public.ecr.aws/docker") is put in front of Docker Hub image names when Docker
 * Hub is rate limited; the digest stays, so the image is the same. Used by deploy/test/{promtool,container,k3s}*.js.
 */
"use strict";
const { spawnSync } = require("node:child_process");

/** True when a Docker daemon answers (cached). */
let up;
function dockerUp() {
  if (up === undefined) up = !process.env.OOPS_SKIP_DOCKER && spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8", timeout: 15000 }).status === 0;
  return up;
}
/** A Docker Hub reference ("prom/prometheus:v3.1.0@sha256:…", "caddy:2@sha256:…") → the same through DOCKER_MIRROR. */
function mirrored(ref) {
  const m = (process.env.DOCKER_MIRROR || "").replace(/\/+$/, "");
  if (!m) return ref;
  const first = ref.split("/")[0];
  if (ref.includes("/") && (first.includes(".") || first.includes(":"))) return ref; // already on another registry
  return `${m}/${ref.includes("/") ? ref : "library/" + ref}`;
}
/** Run docker with args → {status, stdout, stderr}; throws with the output when `check` and the exit is non-zero. */
function docker(args, { check = true, input, timeout = 600000 } = {}) {
  const r = spawnSync("docker", args, { encoding: "utf8", input, timeout, maxBuffer: 64 * 1024 * 1024 });
  if (check && r.status !== 0) throw new Error(`docker ${args.slice(0, 3).join(" ")} … exited ${r.status}: ${(r.stderr || r.stdout || String(r.error || "")).slice(-3000)}`);
  return r;
}
/** Pull an image (quietly) unless it is already present. */
function ensureImage(ref) {
  if (docker(["image", "inspect", ref], { check: false }).status === 0) return ref;
  docker(["pull", "-q", ref]);
  return ref;
}
module.exports = { dockerUp, mirrored, docker, ensureImage };
