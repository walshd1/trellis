# Deploy tests

Tests for the container image, the Compose files, the Helm chart and its rendered manifests, and the observability
configuration (package o-ops). They use `node:test` and the root devDependencies `yaml` and `@cfworker/json-schema`
(`npm ci` at the repository root).

| File | Needs | What it checks | Ids |
|---|---|---|---|
| `k8s.test.js` | nothing (helm or Docker for K11–K12) | every object of `deploy/k8s/*/trellis.yaml` against the Kubernetes v1.33.4 strict JSON schemas; securityContext, limits, probes, preStop, grace, pinned images, secrets, Services, NetworkPolicies, RBAC; the chart's rules equal `deploy/observability/rules`; with helm: the committed render is current, `helm lint`, the chart refuses unsafe values; the Ingress is controller neutral and the optional Gateway API HTTPRoute renders and validates | OOPS-K01–K14 |
| `observability.test.js` | nothing | alerts have severity, summary, description and a `runbook_url` that resolves in `docs/RUNBOOKS.md`; every metric in rules and dashboards exists; SLO windows; dashboards current (and the chart's copy, its ConfigMap off by default); Prometheus / Alertmanager / Grafana config; the rendered manifests carry the current rules (`scripts/helm-toyaml.js`); every signal family has an alert and per-node panels | OOPS-B01–B11 |
| `monitoring-live.test.js` | nothing (binds 127.0.0.1) | starts the real server with the metrics listener, sends traffic, scrapes and parses `/metrics`: every metric the rules and dashboards use is exported (cluster-only names via `STATS_SPECS`), the traffic shows in the alerting series, the token is enforced | OOPS-M01–M03 |
| `docker-static.test.js` | nothing | Dockerfile lint; the hardening set of every Trellis service in every Compose file; digests; `.dockerignore` | OOPS-L01–L04 |
| `tools.test.js` | Docker | `promtool check rules` + `promtool test rules deploy/observability/tests/`, `promtool check config`, `amtool check-config`, `caddy validate` (pinned images, offline) | OOPS-T01–T04 |
| `container.test.js` | Docker + the image | the image (user, no shell, health check); single mode via `docker compose up --wait` with `docker inspect` of the hardening, a sync round trip, request ids, the metrics token, a SIGTERM drain; ha mode with replication, promotion and fencing; cluster and observability `docker compose config` | OOPS-C01–C06 |
| `k3s.test.js` | `OOPS_K3S=1`, Docker (privileged) + the image | k3s in Docker: single and ha manifests applied under the restricted Pod Security Standard, pods Ready / standby live, probes, replication through the NetworkPolicies, drain on delete; cluster manifests by server dry run | OOPS-S01–S03 |

Without Docker the Docker-based tests skip (`OOPS_SKIP_DOCKER=1` forces it); `k3s.test.js` also skips unless
`OOPS_K3S=1`.

```sh
node --test deploy/test/*.test.js               # everything that can run here
OOPS_K3S=1 node --test deploy/test/k3s.test.js  # the k3s run (a privileged container, ~1 GB of images, ~5 minutes)
```

## The image

`container.test.js` and `k3s.test.js` use `TRELLIS_TEST_IMAGE` (default `trellis-sync-server:local`, the name the Compose
files give a local build). Build it from the repository root:

```sh
docker build -f server/Dockerfile -t trellis-sync-server:local .
```

## Networks that need help

- **Docker Hub rate limit (429).** Pull the same digests through a mirror: `DOCKER_MIRROR=mirror.gcr.io` for the tool
  images, `--build-arg NODE_IMAGE=mirror.gcr.io/library/node:22-alpine@sha256:<digest in server/Dockerfile>` for the build,
  `HELM_IMAGE=mirror.gcr.io/alpine/helm:3.16.4@sha256:…` for the chart render, `K3S_IMAGE=mirror.gcr.io/rancher/k3s:v1.31.4-k3s1`.
- **A TLS-inspecting proxy.** Build with the proxy's CA as a BuildKit secret (never in a layer):
  `docker build --network host --secret id=build_ca,src=/path/ca.pem --build-arg HTTPS_PROXY=$HTTPS_PROXY …`.
  For k3s, `K3S_CA_FILE=/path/ca.pem` makes its containerd trust it and `K3S_REGISTRY_MIRROR=https://mirror.gcr.io`
  sends its docker.io pulls (pause, coredns, local-path-provisioner) to the mirror.

## Regenerating

- `node scripts/k8s-render.js` renders the chart into `deploy/k8s/<mode>/trellis.yaml` (helm, or the pinned helm image
  through Docker); `--check` compares.
- `node scripts/k8s-schemas.js` refreshes the vendored schemas in `schemas/` (licences in `schemas/NOTICE`); `--check`
  verifies them against `schemas/SOURCES.json`.
- `node scripts/grafana-dashboards.js` regenerates the dashboards; `--check` compares.
- The chart's `files/rules/` is a copy of `deploy/observability/rules/` (K10 fails when they differ).

Clean up after a manual run: `docker compose -p <project> down -v` for a Compose project the tests left (they remove
their own), `docker rm -f -v trellis-oops-k3s-<pid>` for a kept k3s container (`OOPS_K3S_KEEP=1`).
