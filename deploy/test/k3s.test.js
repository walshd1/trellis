/* The rendered Kubernetes manifests on a real cluster: k3s in a privileged Docker container (package o-ops).
 * Starts rancher/k3s (K3S_IMAGE; the default goes through DOCKER_MIRROR when set), imports the local Trellis image into
 * its containerd under the chart's image name, creates the Secret, applies deploy/k8s/single and deploy/k8s/ha (without
 * the ServiceMonitor / PrometheusRule, whose CRDs need the Prometheus Operator) and checks that the API server accepts
 * every object (securityContext, preStop sleep, NetworkPolicies, ...), the pods start under the restricted Pod Security
 * Standard, the probes pass (node Ready; the standby Running and live but not Ready, by design), a write on the primary
 * reaches the standby through the headless Services and the NetworkPolicies k3s enforces, and the pod drains on delete.
 * Cluster mode is not installed: its proxy / control code is package o-scale (its manifests are schema-checked in
 * deploy/test/k8s.test.js).
 * Heavy (a privileged container, ~1 GB of images): runs only with OOPS_K3S=1 and Docker and the image
 * (TRELLIS_TEST_IMAGE, default trellis-sync-server:local). The k3s container is removed afterwards
 * (OOPS_K3S_KEEP=1 keeps it for a look).
 * Run: OOPS_K3S=1 node --test deploy/test/k3s.test.js
 * Test ids: OOPS-S01..S03.
 */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const YAML = require("yaml");
const { dockerUp, docker, mirrored, ensureImage } = require("./docker-util");

const ROOT = path.join(__dirname, "..", "..");
const IMAGE = process.env.TRELLIS_TEST_IMAGE || "trellis-sync-server:local";
// The manifests are applied with kubectl (the chart's kubeVersion is not checked here). k3s stays on v1.31 until
// k3s-containerd.toml.tmpl is regenerated for the containerd 2 config of k3s v1.33 and later.
const K3S = process.env.K3S_IMAGE || mirrored("rancher/k3s:v1.31.4-k3s1");
const NAME = `trellis-oops-k3s-${process.pid}`;
const skip = !process.env.OOPS_K3S ? "set OOPS_K3S=1 to run (starts a privileged k3s container)" : !dockerUp() ? "Docker unavailable" : docker(["image", "inspect", IMAGE], { check: false }).status !== 0 ? `image ${IMAGE} not built` : false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = () => crypto.randomBytes(24).toString("hex");
const TOKEN = rand(), REPLICA = rand(), METRICS = rand();

/** docker run arguments that give k3s's containerd a registry mirror and a CA when the network needs them:
 * K3S_REGISTRY_MIRROR (e.g. https://mirror.gcr.io) is used for docker.io (k3s pulls pause, coredns and local-path from
 * there), K3S_CA_FILE (a PEM bundle on this host) is trusted for both, for a TLS-inspecting proxy. Neither is needed on
 * an ordinary network. The registries.yaml is written next to the CA file's copy in a temporary folder. */
function registryArgs() {
  const mirror = process.env.K3S_REGISTRY_MIRROR, ca = process.env.K3S_CA_FILE;
  if (!mirror && !ca) return [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-k3s-"));
  const tls = ca ? { tls: { ca_file: "/etc/rancher/k3s/ca.pem" } } : undefined;
  const conf = { mirrors: mirror ? { "docker.io": { endpoint: [mirror] } } : {}, configs: {} };
  if (tls) { for (const h of ["registry-1.docker.io", mirror && new URL(mirror).host].filter(Boolean)) conf.configs[h] = tls; fs.copyFileSync(ca, path.join(dir, "ca.pem")); }
  fs.writeFileSync(path.join(dir, "registries.yaml"), YAML.stringify(conf));
  const args = ["-v", `${path.join(dir, "registries.yaml")}:/etc/rancher/k3s/registries.yaml:ro`];
  if (tls) args.push("-v", `${path.join(dir, "ca.pem")}:/etc/rancher/k3s/ca.pem:ro`);
  return args;
}
/** kubectl inside the k3s container → stdout (throws on failure unless check is false). */
function kubectl(args, { input, check = true } = {}) {
  const r = docker(["exec", "-i", NAME, "kubectl"].concat(args), { check: false, input, timeout: 300000 });
  if (check && r.status !== 0) throw new Error(`kubectl ${args.join(" ")}: ${r.stderr || r.stdout}`);
  return check ? r.stdout : r;
}
/** Poll fn until truthy (or throw with the last value after ms). */
async function until(fn, ms, what) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { last = fn(); if (last) return last; } catch (e) { last = e; } await sleep(2000); }
  throw new Error(`timed out waiting for ${what}: ${last && last.message ? last.message : JSON.stringify(last)}`);
}
/** The rendered manifest of a mode with the Prometheus Operator objects left out, as a JSON v1 List (JSON, not
 * re-serialised YAML: kubectl reads YAML 1.1, where an unquoted off / on / yes is a boolean). */
function manifest(mode) {
  const docs = YAML.parseAllDocuments(fs.readFileSync(path.join(ROOT, "deploy", "k8s", mode, "trellis.yaml"), "utf8")).map(d => d.toJS()).filter(Boolean);
  const kept = docs.filter(o => !String(o.apiVersion).startsWith("monitoring.coreos.com/"));
  return { text: JSON.stringify({ apiVersion: "v1", kind: "List", items: kept }), objects: kept, image: kept.find(o => o.kind === "StatefulSet").spec.template.spec.containers[0].image };
}
const pod = name => JSON.parse(kubectl(["-n", "trellis", "get", "pod", name, "-o", "json"]));
const ready = p => (p.status.conditions || []).some(c => c.type === "Ready" && c.status === "True");
/** Run a Node one-liner in a pod (the image has no shell) → stdout. */
const nodeIn = (podName, code) => kubectl(["-n", "trellis", "exec", podName, "--", "/usr/local/bin/node", "-e", code]).trim();

describe("k3s", { skip }, () => {
  before(async () => {
    docker(["rm", "-f", NAME], { check: false });
    ensureImage(K3S);
    // containerd settings for k3s inside Docker (restrict_oom_score_adj, the native snapshotter): see the file
    const containerd = ["-v", `${path.join(__dirname, "k3s-containerd.toml.tmpl")}:/var/lib/rancher/k3s/agent/etc/containerd/config.toml.tmpl:ro`];
    docker(["run", "-d", "--privileged", "--name", NAME, "--tmpfs", "/run", "--tmpfs", "/var/run"].concat(containerd, registryArgs(), [K3S, "server", "--disable", "traefik", "--disable", "metrics-server", "--write-kubeconfig-mode", "644",
      // a throwaway cluster on a shared disk: evict only when it is really full, not at the default 10-15 % free
      "--kubelet-arg=eviction-hard=imagefs.available<300Mi,nodefs.available<300Mi", "--kubelet-arg=image-gc-high-threshold=99", "--kubelet-arg=image-gc-low-threshold=98"]));
    await until(() => kubectl(["get", "nodes"], { check: false }).stdout.includes(" Ready"), 180000, "the k3s node");
    // the Trellis image under the name the chart renders (imagePullPolicy IfNotPresent uses it)
    const img = manifest("single").image;
    const save = spawnSync("sh", ["-c", `docker save ${IMAGE} | docker exec -i ${NAME} ctr -n k8s.io images import --snapshotter native -`], { encoding: "utf8", timeout: 300000 });
    assert.equal(save.status, 0, save.stderr);
    const imported = docker(["exec", NAME, "ctr", "-n", "k8s.io", "images", "ls", "-q"]).stdout.split("\n").find(l => l.includes(IMAGE.split(":")[0]));
    assert.ok(imported, "image imported");
    docker(["exec", NAME, "ctr", "-n", "k8s.io", "images", "tag", "--force", imported, img]);
    kubectl(["create", "namespace", "trellis"]);
    // the restricted Pod Security Standard: the API server rejects pods that are not hardened
    kubectl(["label", "namespace", "trellis", "pod-security.kubernetes.io/enforce=restricted", "pod-security.kubernetes.io/enforce-version=v1.31"]);
    kubectl(["-n", "trellis", "create", "secret", "generic", "trellis-secrets", `--from-literal=tokens=${TOKEN}`, `--from-literal=metrics-token=${METRICS}`, `--from-literal=replica-token=${REPLICA}`, `--from-literal=node-token=${rand()}`]);
  });
  after(() => { if (!process.env.OOPS_K3S_KEEP) docker(["rm", "-f", "-v", NAME], { check: false }); });

  test("OOPS-S01 single: every object accepted (restricted PSS), the pod becomes Ready, probes pass, drains on delete", async () => {
    const m = manifest("single");
    kubectl(["-n", "trellis", "apply", "-f", "-"], { input: m.text });
    const p = await until(() => { const x = pod("trellis-node-0"); return ready(x) && x; }, 240000, "trellis-node-0 Ready");
    const cs = p.status.containerStatuses[0];
    assert.equal(cs.restartCount, 0, "no restarts: liveness and startup probes pass");
    assert.equal(p.spec.containers[0].securityContext.readOnlyRootFilesystem, true);
    assert.equal(p.spec.securityContext.runAsUser, 1000);
    const put = nodeIn("trellis-node-0", `const t=require("fs").readFileSync("/run/secrets/trellis/tokens","utf8").trim();fetch("http://127.0.0.1:8787/v1/data",{method:"PUT",headers:{authorization:"Bearer "+t,"content-type":"application/json"},body:JSON.stringify({format:"trellis-sync",version:1,deviceId:"k",deviceName:"k",savedAt:Date.now(),tasks:{k1:{v:2,id:"k1",title:"in k3s",notes:"",status:"next",contexts:[],tags:[],priority:0,createdAt:1,updatedAt:Date.now(),deletedAt:null}},projects:{},settings:{},tombstones:{}})}).then(r=>console.log(r.status))`);
    assert.equal(put, "200");
    const metrics = nodeIn("trellis-node-0", `fetch("http://127.0.0.1:9464/metrics",{headers:{authorization:"Bearer "+require("fs").readFileSync("/run/secrets/trellis/metrics-token","utf8").trim()}}).then(r=>r.text()).then(t=>console.log(t.match(/^trellis_ready .*/m)[0]))`);
    assert.equal(metrics, "trellis_ready 1");
    // delete: preStop sleep, SIGTERM, drain; the pod's logs end with "stopped"
    const t0 = Date.now();
    kubectl(["-n", "trellis", "delete", "pod", "trellis-node-0", "--wait=true", "--timeout=120s"]);
    const took = Date.now() - t0;
    assert.ok(took < p.spec.terminationGracePeriodSeconds * 1000, `deleted in ${took} ms, inside the grace`);
    await until(() => ready(pod("trellis-node-0")), 240000, "the recreated pod Ready (lock taken again, data kept)");
    kubectl(["-n", "trellis", "delete", "-f", "-", "--wait=true", "--timeout=180s"], { input: m.text });
    kubectl(["-n", "trellis", "delete", "pvc", "--all", "--wait=true", "--timeout=120s"]);
  });

  test("OOPS-S02 ha: primary Ready, standby live but not Ready, a write replicates through the NetworkPolicies", async () => {
    const m = manifest("ha");
    kubectl(["-n", "trellis", "apply", "-f", "-"], { input: m.text });
    await until(() => ready(pod("trellis-node-0")), 240000, "trellis-node-0 Ready");
    const s = await until(() => { const x = pod("trellis-standby-0"); return x.status.containerStatuses && x.status.containerStatuses[0].started && x; }, 240000, "trellis-standby-0 started");
    assert.equal(ready(s), false, "the standby is never Ready");
    const put = nodeIn("trellis-node-0", `const t=require("fs").readFileSync("/run/secrets/trellis/tokens","utf8").trim();fetch("http://127.0.0.1:8787/v1/data",{method:"PUT",headers:{authorization:"Bearer "+t,"content-type":"application/json"},body:JSON.stringify({format:"trellis-sync",version:1,deviceId:"k",deviceName:"k",savedAt:Date.now(),tasks:{h1:{v:2,id:"h1",title:"replicated in k3s",notes:"",status:"next",contexts:[],tags:[],priority:0,createdAt:1,updatedAt:Date.now(),deletedAt:null}},projects:{},settings:{},tombstones:{}})}).then(r=>console.log(r.status))`);
    assert.equal(put, "200");
    const rep = await until(() => {
      const out = nodeIn("trellis-standby-0", `fetch("http://127.0.0.1:8787/v1/health",{headers:{authorization:"Bearer "+process.env.TRELLIS_SYNC_REPLICA_TOKEN}}).then(r=>r.json()).then(j=>console.log(JSON.stringify(j.ha&&j.ha.replica||{})))`);
      const j = JSON.parse(out); return j.following && j.lagChanges === 0 && j.lastOk && j;
    }, 120000, "the standby caught up");
    assert.equal(rep.following, true);
    await sleep(15000);
    assert.equal(pod("trellis-standby-0").status.containerStatuses[0].restartCount, 0, "liveness on /health keeps a not-Ready standby running");
    const eps = JSON.parse(kubectl(["-n", "trellis", "get", "endpoints", "trellis", "-o", "json"]));
    const addrs = (eps.subsets || []).flatMap(x => (x.addresses || []).map(a => a.targetRef.name));
    assert.deepEqual(addrs, ["trellis-node-0"], "only the primary is an endpoint of the client Service");
  });

  test("OOPS-S03 the cluster manifests pass the API server's dry run (objects only; nothing runs)", () => {
    const m = manifest("cluster");
    const r = kubectl(["-n", "trellis", "apply", "--dry-run=server", "-f", "-"], { input: m.text, check: false });
    assert.equal(r.status, 0, r.stderr);
  });
});
