/* Kubernetes manifests: schema validation and policy checks (package o-ops).
 * Validates every object of the rendered manifests deploy/k8s/{single,ha,cluster}/trellis.yaml against the vendored
 * Kubernetes v1.33.4 "standalone-strict" JSON schemas (deploy/test/schemas, refreshed by scripts/k8s-schemas.js; strict =
 * unknown fields are errors), then checks the hardening policy the chart promises: non-root, read-only root file system,
 * all capabilities dropped, seccomp RuntimeDefault, limits, probes, pinned images, a termination grace longer than the
 * drain, no secret material in ConfigMaps, Secrets or values defaults, Services that select pods, a NetworkPolicy per
 * workload. When helm (or Docker for the alpine/helm image) is available it also renders the chart afresh (the
 * committed files must be current) and checks the chart's refusals (no Secret, :latest, a secret-looking config key),
 * and renders the optional Gateway API HTTPRoute. OOPS-K13 checks without helm that the Ingress stays controller
 * neutral and that the chart's kubeVersion, the render and the vendored schemas name the same Kubernetes release.
 * Run: node --test deploy/test/k8s.test.js
 * Test ids: OOPS-K01..K14.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const YAML = require("yaml");
const { Validator } = require("@cfworker/json-schema");

const ROOT = path.join(__dirname, "..", "..");
const SCHEMAS = path.join(__dirname, "schemas");
const SOURCES = JSON.parse(fs.readFileSync(path.join(SCHEMAS, "SOURCES.json"), "utf8"));
const MODES = ["single", "ha", "cluster"];
const WORKLOADS = new Set(["Deployment", "StatefulSet"]);

/** Parse a multi-document YAML file → its non-empty objects (throws on a YAML error). */
function loadDocs(file) {
  const docs = YAML.parseAllDocuments(fs.readFileSync(file, "utf8"));
  for (const d of docs) if (d.errors.length) throw new Error(`${file}: ${d.errors[0].message}`);
  return docs.map(d => d.toJS()).filter(o => o && typeof o === "object");
}
const manifests = Object.fromEntries(MODES.map(m => [m, loadDocs(path.join(ROOT, "deploy", "k8s", m, "trellis.yaml"))]));
const validators = new Map();
/** apiVersion + kind → a cached validator for the vendored schema (undefined when none is vendored). */
function validatorFor(obj) {
  const key = `${obj.apiVersion}/${obj.kind}`;
  if (!validators.has(key)) {
    const src = SOURCES.files[key];
    validators.set(key, src ? new Validator(JSON.parse(fs.readFileSync(path.join(SCHEMAS, src.file), "utf8")), "7", false) : undefined);
  }
  return validators.get(key);
}
/** The pod templates of the workloads among objs → [{name, obj, spec, labels}]. */
const podSpecs = objs => objs.filter(o => WORKLOADS.has(o.kind)).map(o => ({ name: `${o.kind}/${o.metadata.name}`, obj: o, spec: o.spec.template.spec, labels: o.spec.template.metadata.labels }));
const envOf = c => Object.fromEntries((c.env || []).map(e => [e.name, e.value]));
const SECRETISH = /(TOKEN|SECRET|PASSWORD|PSK|KEY)$/i;

test("OOPS-K01 every rendered object validates against the Kubernetes v1.33.4 strict schemas", () => {
  assert.equal(SOURCES.kubernetes, "v1.33.4");
  for (const m of MODES) {
    assert.ok(manifests[m].length > 5, `${m}: rendered objects`);
    for (const o of manifests[m]) {
      const v = validatorFor(o);
      assert.ok(v, `${m}: no vendored schema for ${o.apiVersion}/${o.kind} (add it to scripts/k8s-schemas.js)`);
      const r = v.validate(o);
      assert.ok(r.valid, `${m}: ${o.kind}/${o.metadata && o.metadata.name}: ${r.errors.slice(-3).map(e => `${e.instanceLocation} ${e.error}`).join("; ")}`);
      assert.equal(o.metadata.namespace, undefined, `${m}: ${o.kind}/${o.metadata.name} must not pin a namespace (kubectl -n decides)`);
    }
  }
});

test("OOPS-K02 the schema validator rejects what Kubernetes rejects (unknown field, wrong type)", () => {
  const sts = structuredClone(manifests.single.find(o => o.kind === "StatefulSet"));
  sts.spec.template.spec.containers[0].securityContex = {};
  assert.equal(validatorFor(sts).validate(sts).valid, false, "a misspelt field must fail the strict schema");
  const svc = structuredClone(manifests.single.find(o => o.kind === "Service"));
  svc.spec.ports[0].port = "eighty";
  assert.equal(validatorFor(svc).validate(svc).valid, false, "a string port must fail");
});

test("OOPS-K03 pod and container securityContext: non-root, read-only root, no capabilities, seccomp, no privilege escalation", () => {
  for (const m of MODES) for (const p of podSpecs(manifests[m])) {
    const psc = p.spec.securityContext || {};
    assert.equal(psc.runAsNonRoot, true, `${m} ${p.name}: runAsNonRoot`);
    assert.ok(psc.runAsUser > 0, `${m} ${p.name}: runAsUser`);
    assert.equal(psc.seccompProfile && psc.seccompProfile.type, "RuntimeDefault", `${m} ${p.name}: seccomp`);
    assert.notEqual(p.spec.hostNetwork, true); assert.notEqual(p.spec.hostPID, true); assert.notEqual(p.spec.hostIPC, true);
    assert.equal(p.spec.enableServiceLinks, false, `${m} ${p.name}: enableServiceLinks`);
    for (const c of (p.spec.initContainers || []).concat(p.spec.containers)) {
      const sc = c.securityContext || {};
      assert.equal(sc.readOnlyRootFilesystem, true, `${m} ${p.name}/${c.name}: readOnlyRootFilesystem`);
      assert.equal(sc.allowPrivilegeEscalation, false, `${m} ${p.name}/${c.name}: allowPrivilegeEscalation`);
      assert.notEqual(sc.privileged, true, `${m} ${p.name}/${c.name}: privileged`);
      assert.deepEqual(sc.capabilities && sc.capabilities.drop, ["ALL"], `${m} ${p.name}/${c.name}: drop ALL`);
      assert.equal((sc.capabilities.add || []).length, 0, `${m} ${p.name}/${c.name}: no added capabilities`);
      assert.ok(c.volumeMounts.some(v => v.mountPath === "/tmp"), `${m} ${p.name}/${c.name}: a writable /tmp (read-only root)`);
    }
  }
});

test("OOPS-K04 containers: pinned image, resources, probes, preStop, grace longer than the drain", () => {
  for (const m of MODES) for (const p of podSpecs(manifests[m])) {
    for (const c of p.spec.containers) {
      assert.match(c.image, /^[^:@]+(:[\w][\w.-]*)?(@sha256:[0-9a-f]{64})?$/, `${m} ${p.name}: image reference`);
      assert.ok(/[:@]/.test(c.image.split("/").pop()), `${m} ${p.name}: image has a tag or digest`);
      assert.doesNotMatch(c.image, /:latest(@|$)/, `${m} ${p.name}: no :latest`);
      assert.ok(c.resources && c.resources.limits && c.resources.limits.memory, `${m} ${p.name}: memory limit`);
      assert.ok(c.resources.requests && c.resources.requests.cpu && c.resources.requests.memory, `${m} ${p.name}: requests`);
      assert.ok(c.readinessProbe && c.readinessProbe.httpGet, `${m} ${p.name}: readinessProbe`);
      assert.ok(c.livenessProbe && c.livenessProbe.httpGet, `${m} ${p.name}: livenessProbe`);
      assert.equal(c.livenessProbe.httpGet.path, "/health", `${m} ${p.name}: liveness on /health (never /ready: a standby is not Ready)`);
      const sleep = c.lifecycle && c.lifecycle.preStop && c.lifecycle.preStop.sleep;
      assert.ok(sleep && sleep.seconds >= 1, `${m} ${p.name}: preStop sleep (endpoints drop the pod before SIGTERM)`);
      const graceMs = Number(envOf(c).TRELLIS_SHUTDOWN_GRACE_MS || 20000);
      assert.ok(p.spec.terminationGracePeriodSeconds > sleep.seconds + graceMs / 1000, `${m} ${p.name}: terminationGracePeriodSeconds ${p.spec.terminationGracePeriodSeconds} must exceed preStop ${sleep.seconds}s + drain ${graceMs / 1000}s`);
    }
  }
});

test("OOPS-K05 secrets: nothing secret in ConfigMaps or env values; Secret files mounted read-only with 0440", () => {
  for (const m of MODES) {
    assert.equal(manifests[m].filter(o => o.kind === "Secret").length, 0, `${m}: the examples use existingSecret, no Secret object`);
    for (const cm of manifests[m].filter(o => o.kind === "ConfigMap")) for (const [k, v] of Object.entries(cm.data || {})) {
      assert.doesNotMatch(k, SECRETISH, `${m}: ConfigMap key ${k} looks secret`);
      assert.doesNotMatch(String(v), /[A-Za-z0-9_-]{32,}/, `${m}: ConfigMap ${k} holds a token-like value`);
    }
    for (const p of podSpecs(manifests[m])) {
      for (const c of p.spec.containers) for (const e of c.env || []) {
        if (SECRETISH.test(e.name)) assert.ok(e.valueFrom && e.valueFrom.secretKeyRef, `${m} ${p.name}: ${e.name} must come from a secretKeyRef`);
      }
      for (const vol of p.spec.volumes.filter(v => v.secret)) {
        assert.equal(vol.secret.defaultMode, 0o440, `${m} ${p.name}: secret volume mode`);
        for (const c of p.spec.containers) for (const vm of c.volumeMounts.filter(x => x.name === vol.name)) assert.equal(vm.readOnly, true);
      }
    }
  }
});

test("OOPS-K06 values.yaml defaults hold no secret and create no Secret", () => {
  const values = YAML.parse(fs.readFileSync(path.join(ROOT, "deploy", "helm", "trellis", "values.yaml"), "utf8"));
  assert.equal(values.existingSecret, "");
  assert.equal(values.secrets.create, false);
  for (const [k, v] of Object.entries(values.secrets)) if (k !== "create") assert.equal(v, "", `secrets.${k} default must be empty`);
  for (const k of Object.keys(values.config || {})) assert.doesNotMatch(k, SECRETISH);
  assert.notEqual(values.image.tag, "latest");
});

test("OOPS-K07 Services select pods that exist, on ports the pods name; the client entry is right per mode", () => {
  for (const m of MODES) {
    const pods = podSpecs(manifests[m]);
    for (const svc of manifests[m].filter(o => o.kind === "Service")) {
      const sel = svc.spec.selector || {};
      const hits = pods.filter(p => Object.entries(sel).every(([k, v]) => p.labels[k] === v));
      assert.ok(hits.length > 0, `${m}: Service ${svc.metadata.name} selects no pod template`);
      for (const port of svc.spec.ports) if (typeof port.targetPort === "string") {
        assert.ok(hits.every(p => p.spec.containers.some(c => c.ports.some(cp => cp.name === port.targetPort))), `${m}: ${svc.metadata.name} targetPort ${port.targetPort}`);
      }
    }
    const client = manifests[m].find(o => o.kind === "Service" && o.metadata.name === "trellis");
    assert.ok(client, `${m}: the client Service`);
    const entry = pods.filter(p => Object.entries(client.spec.selector).every(([k, v]) => p.labels[k] === v)).map(p => p.labels["app.kubernetes.io/component"]).sort();
    assert.deepEqual(entry, m === "cluster" ? ["proxy"] : m === "ha" ? ["node", "standby"] : ["node"], `${m}: client Service endpoints`);
  }
});

test("OOPS-K08 a NetworkPolicy selects every workload; metrics only from the monitoring namespace", () => {
  for (const m of MODES) {
    const nps = manifests[m].filter(o => o.kind === "NetworkPolicy");
    for (const p of podSpecs(manifests[m])) {
      assert.ok(nps.some(np => Object.entries(np.spec.podSelector.matchLabels).every(([k, v]) => p.labels[k] === v)), `${m}: no NetworkPolicy for ${p.name}`);
    }
    for (const np of nps) for (const rule of np.spec.ingress) {
      if (rule.ports.some(pt => pt.port === "metrics")) assert.ok(rule.from && rule.from.every(f => f.namespaceSelector && !f.podSelector), `${m}: ${np.metadata.name} metrics rule`);
    }
  }
});

test("OOPS-K09 ha and cluster shapes: StatefulSets with volumes, standby peer wiring, control RBAC limited to its Lease", () => {
  const ha = manifests.ha;
  const sts = ha.filter(o => o.kind === "StatefulSet").map(o => o.metadata.name).sort();
  assert.deepEqual(sts, ["trellis-node", "trellis-standby"]);
  for (const s of ha.filter(o => o.kind === "StatefulSet")) assert.ok(s.spec.volumeClaimTemplates.length === 1);
  const standby = ha.find(o => o.kind === "StatefulSet" && o.metadata.name === "trellis-standby").spec.template.spec.containers[0];
  assert.equal(envOf(standby).TRELLIS_SYNC_ROLE, "standby");
  assert.match(envOf(standby).TRELLIS_SYNC_REPLICA_FROM, /^http:\/\/trellis-node-\$\(TRELLIS_POD_INDEX\)\.trellis-node-headless:8787$/);
  const role = manifests.cluster.find(o => o.kind === "Role");
  for (const r of role.rules) {
    assert.deepEqual(r.apiGroups, ["coordination.k8s.io"]); assert.deepEqual(r.resources, ["leases"]);
    if (!r.verbs.includes("create")) assert.ok(r.resourceNames && r.resourceNames.length === 1, "lease verbs are limited by resourceName");
    assert.ok(!r.verbs.includes("*") && !r.verbs.includes("delete") && !r.verbs.includes("list"));
  }
  for (const p of podSpecs(manifests.cluster)) {
    const comp = p.labels["app.kubernetes.io/component"];
    assert.equal(p.spec.automountServiceAccountToken, comp === "control", `${p.name}: only control mounts a service account token`);
  }
  for (const m of ["single", "ha"]) for (const p of podSpecs(manifests[m])) assert.equal(p.spec.automountServiceAccountToken, false);
});

test("OOPS-K10 the chart's alert rules are the same as deploy/observability/rules", () => {
  const a = path.join(ROOT, "deploy", "helm", "trellis", "files", "rules");
  const b = path.join(ROOT, "deploy", "observability", "rules");
  assert.deepEqual(fs.readdirSync(a).sort(), fs.readdirSync(b).sort());
  for (const f of fs.readdirSync(b)) assert.equal(fs.readFileSync(path.join(a, f), "utf8"), fs.readFileSync(path.join(b, f), "utf8"), `files/rules/${f} differs: copy deploy/observability/rules/${f}`);
  const rule = manifests.single.find(o => o.kind === "PrometheusRule");
  const names = rule.spec.groups.flatMap(g => g.rules.map(r => r.alert || r.record));
  const want = fs.readdirSync(b).flatMap(f => YAML.parse(fs.readFileSync(path.join(b, f), "utf8")).groups.flatMap(g => g.rules.map(r => r.alert || r.record)));
  assert.deepEqual(names.slice().sort(), want.slice().sort());
  const alerts = rule.spec.groups.flatMap(g => g.rules.filter(r => r.alert).map(r => r.alert));
  assert.equal(new Set(alerts).size, alerts.length, "alert names are unique");
});

// The remaining tests need helm: a local binary or Docker (the pinned alpine/helm image; HELM_IMAGE for a mirror).
const render = require(path.join(ROOT, "scripts", "k8s-render.js"));
const run = process.env.OOPS_SKIP_HELM ? null : render.helmRunner();
const helmSkip = run ? false : "helm and Docker unavailable";

test("OOPS-K11 the committed manifests are a fresh render of the chart", { skip: helmSkip }, () => {
  for (const m of MODES) assert.equal(fs.readFileSync(path.join(ROOT, "deploy", "k8s", m, "trellis.yaml"), "utf8"), render.render(run, m), `deploy/k8s/${m} is stale: node scripts/k8s-render.js`);
  for (const l of render.lint(run)) assert.ok(l.ok, `helm lint ${l.mode}: ${l.out}`);
});

test("OOPS-K14 egress is off by default; on, every pod reaches DNS, its release and public addresses on the listed ports only", { skip: helmSkip }, () => {
  for (const m of MODES) {
    assert.ok(manifests[m].filter(o => o.kind === "NetworkPolicy").every(o => o.spec.policyTypes.join() === "Ingress"), `${m}: egress is not limited unless asked`);
    const nps = YAML.parseAllDocuments(render.render(run, m, ["--set", "networkPolicy.egress.enabled=true", "--set-json", 'networkPolicy.egress.extra=[{"to":[{"ipBlock":{"cidr":"10.1.2.3/32"}}]}]'])).map(d => d.toJSON()).filter(o => o && o.kind === "NetworkPolicy");
    assert.ok(nps.length);
    for (const np of nps) {
      assert.deepEqual(np.spec.policyTypes, ["Ingress", "Egress"]); const [dns, peers, net, extra] = np.spec.egress;
      assert.deepEqual(dns.ports.map(p => p.port), [53, 53]); assert.equal(peers.to[0].podSelector.matchLabels["app.kubernetes.io/instance"], "trellis");
      assert.ok(["10.0.0.0/8", "169.254.0.0/16", "192.168.0.0/16"].every(c => net.to[0].ipBlock.except.includes(c)), "no local network, no metadata address");
      assert.deepEqual(net.ports.map(p => p.port), [443, 465, 587, 993]); assert.equal(extra.to[0].ipBlock.cidr, "10.1.2.3/32"); assert.equal(np.spec.egress.length, 4);
    }
  }
});

test("OOPS-K12 the chart refuses unsafe values: no Secret, image :latest, a secret in config, an unknown mode, a weakened securityContext", { skip: helmSkip }, () => {
  const tryRender = sets => { try { render.render(run, "single", sets.flatMap(s => ["--set", s])); return ""; } catch (e) { return e.message; } };
  assert.match(tryRender(["existingSecret="]), /set existingSecret/);
  assert.match(tryRender(["image.tag=latest"]), /image\.tag/);
  assert.match(tryRender(["config.TRELLIS_SMTP_PASSWORD=x"]), /looks like a secret/);
  assert.match(tryRender(["mode=multi"]), /mode/);
  assert.match(tryRender(["securityContext.readOnlyRootFilesystem=false"]), /readOnlyRootFilesystem/, "values.schema.json refuses a writable root");
  assert.match(tryRender(["securityContext.capabilities.add={NET_ADMIN}"]), /add/, "no added capabilities");
  assert.match(tryRender(["podSecurityContext.runAsNonRoot=false"]), /runAsNonRoot/);
  assert.equal(tryRender(["existingSecret=", "secrets.create=true", "secrets.tokens=a", "secrets.metricsToken=b"]), "", "secrets.create renders");
});

test("OOPS-K13 the Ingress is controller neutral; kubeVersion, the render and the schemas agree", () => {
  const chartDir = path.join(ROOT, "deploy", "helm", "trellis");
  const values = YAML.parse(fs.readFileSync(path.join(chartDir, "values.yaml"), "utf8"));
  assert.equal(values.ingress.className, "", "no controller is assumed: \"\" = the cluster's default IngressClass");
  assert.deepEqual(values.ingress.annotations, {}, "no controller-specific annotations by default");
  assert.equal(values.gateway.enabled, false);
  assert.deepEqual(values.gateway.parentRefs, []);
  for (const m of MODES) {
    const ing = manifests[m].find(o => o.kind === "Ingress");
    assert.ok(ing, `${m}: the example Ingress is rendered`);
    assert.equal(ing.spec.ingressClassName, undefined, `${m}: no ingressClassName`);
    assert.equal(ing.metadata.annotations, undefined, `${m}: no controller annotations`);
    assert.ok(ing.spec.tls && ing.spec.tls.length, `${m}: TLS only`);
  }
  const chart = YAML.parse(fs.readFileSync(path.join(chartDir, "Chart.yaml"), "utf8"));
  assert.equal(chart.kubeVersion, ">=1.33.0-0");
  const renderSrc = fs.readFileSync(path.join(ROOT, "scripts", "k8s-render.js"), "utf8");
  const kv = /"--kube-version", "([0-9.]+)"/.exec(renderSrc);
  assert.ok(kv, "k8s-render.js passes --kube-version");
  assert.equal(`v${kv[1]}`, SOURCES.kubernetes, "the render and the vendored schemas use the same Kubernetes release");
  assert.ok(Number(kv[1].split(".")[1]) >= 33, "the render satisfies kubeVersion");
  const schema = JSON.parse(fs.readFileSync(path.join(chartDir, "values.schema.json"), "utf8"));
  const g = schema.properties.gateway;
  assert.deepEqual(g.properties.parentRefs.items.required, ["name"]);
  assert.equal(g.properties.parentRefs.items.additionalProperties, false);
  assert.equal(g.then.properties.parentRefs.minItems, 1, "an enabled route needs a Gateway");
  assert.ok(SOURCES.files["gateway.networking.k8s.io/v1/HTTPRoute"], "the HTTPRoute schema is vendored");
});

test("OOPS-K14 the optional Gateway API HTTPRoute renders, validates and is refused without a Gateway", { skip: helmSkip }, () => {
  const docsOf = text => YAML.parseAllDocuments(text).map(d => d.toJS()).filter(o => o && typeof o === "object");
  for (const m of MODES) assert.equal(docsOf(render.render(run, m)).filter(o => o.kind === "HTTPRoute").length, 0, `${m}: off by default`);
  const sets = ["gateway.enabled=true", "gateway.parentRefs[0].name=public", "gateway.parentRefs[0].namespace=gateway", "gateway.parentRefs[0].sectionName=https", "gateway.timeouts.request=0s"];
  for (const m of MODES) {
    const objs = docsOf(render.render(run, m, sets.flatMap(s => ["--set", s])));
    const route = objs.find(o => o.kind === "HTTPRoute");
    assert.ok(route, `${m}: HTTPRoute rendered`);
    const r = validatorFor(route).validate(route);
    assert.ok(r.valid, `${m}: ${r.errors.slice(-3).map(e => `${e.instanceLocation} ${e.error}`).join("; ")}`);
    assert.deepEqual(route.spec.parentRefs, [{ name: "public", namespace: "gateway", sectionName: "https" }]);
    assert.deepEqual(route.spec.hostnames, ["sync.example.com"], "defaults to ingress.host");
    assert.equal(route.spec.rules[0].timeouts.request, "0s");
    const entry = objs.find(o => o.kind === "Service" && o.metadata.name === route.spec.rules[0].backendRefs[0].name);
    assert.ok(entry, `${m}: the route's backend is a rendered Service`);
    assert.ok(entry.spec.ports.some(p => p.port === route.spec.rules[0].backendRefs[0].port), `${m}: on its port`);
  }
  const tryRender = extra => { try { render.render(run, "single", extra.flatMap(s => ["--set", s])); return ""; } catch (e) { return e.message; } };
  assert.match(tryRender(["gateway.enabled=true"]), /parentRefs/, "no Gateway to attach to");
  assert.match(tryRender(["gateway.enabled=true", "gateway.parentRefs[0].namespace=x"]), /name/, "a parentRef needs a name");
  assert.match(tryRender(["gateway.enabled=true", "gateway.parentRefs[0].name=x", "gateway.hostnames[0]=Not_A_Host"]), /hostnames/);
  assert.match(tryRender(["gateway.enabled=true", "gateway.parentRefs[0].name=x", "gateway.timeouts.request=forever"]), /request/);
});
