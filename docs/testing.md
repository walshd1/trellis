# Testing

Trellis has several test tiers, from fast unit tests to real containers and Kubernetes. `node scripts/test-all.js`
(or `npm run test:all-tiers`) runs every tier this machine can run, in order, skips the others with a reason, and
prints a summary table. The fuzzers have their own page: [testing-fuzz.md](testing-fuzz.md).

```sh
node scripts/test-all.js --list               # which tiers would run here, and why the others would not
node scripts/test-all.js                      # everything available (an hour or more with smoke, k3s and chaos)
node scripts/test-all.js --fast               # leave out the slow tiers
node scripts/test-all.js --only=server,chaos-ha --json=test-all.json
node scripts/test-all.js --skip=smoke --build-image
```

| Option | Effect |
|---|---|
| `--only=a,b` | run only these tiers (also slow ones under `--fast`) |
| `--skip=a,b` | leave these out |
| `--fast` | leave out the slow tiers: `smoke`, `containers`, `k3s`, `loadtest`, `chaos-ha` |
| `--json=path` | write a JSON report: per tier the status (`PASS` / `FAIL` / `SKIP`), seconds, reason, command and log file |
| `--smoke-shards=N` | run the Playwright smoke suites in N parallel shards (default half the CPUs, 1 to 4) |
| `--build-image` | build `trellis-sync-server:local` first when Docker is up and the image is missing |
| `--verbose` | stream each tier's output; by default it goes to a log file per tier (the path is printed) |

The exit status is 1 when any tier that ran failed. A skipped tier never fails the run, so read the table: "13 tiers,
5 skipped" on a laptop without Docker is not the same as a full run.

## Tiers

| Tier | What | Needs | Command it runs |
|---|---|---|---|
| `unit` | app unit tests, including the architecture, duplication and comment ratchets | `npm ci` | `node scripts/run-tests.js --unit` |
| `smoke` (slow) | Playwright smoke suites of the app, in parallel shards | `npm ci`, `npx playwright install chromium`, a checkout outside hidden folders | `node scripts/run-tests.js --smoke --shard=K/N` |
| `server` | the sync server suite without the HA chaos tests | Node 22 | `cd server && node --test test/*.test.js` (minus `n-ha*`) |
| `build` | build script tests (bundles, version, SBOM, notices) | `npm ci` | `node scripts/build-web.test.js` |
| `fuzz` | the fuzzers' regression corpus and a fixed-seed run per target | Node 22 | `node scripts/fuzz/run.js --ci` |
| `regex-lint` | ESLint with `eslint-plugin-regexp` over app and server code (where the branch has it) | `npm ci` | `npm run lint:regex` |
| `typecheck` | TypeScript over the `// @ts-check` files | `npm ci` | `npm run typecheck` |
| `deploy` | Helm chart and rendered manifests against the Kubernetes schemas and policy, Compose / Dockerfile hardening, alert rules and dashboards | `npm ci` | `node --test deploy/test/{k8s,observability,docker-static}.test.js` |
| `containers` (slow) | promtool / amtool / caddy in their pinned images; with the image built, the image itself and real Compose stacks (single and HA: sync round trip, drain, promotion, fencing) | Docker (and `trellis-sync-server:local`) | `node --test deploy/test/tools.test.js deploy/test/container.test.js` |
| `k3s` (slow) | k3s in a privileged container: the single and HA manifests under the restricted Pod Security Standard | Docker, the image | `OOPS_K3S=1 node --test deploy/test/k3s.test.js` |
| `terraform` | `terraform fmt`, `init -backend=false`, `validate` and `terraform test` with mock providers for every module and example (`TF_CHECK_DIRS="proxmox bare-metal"` for some) | `terraform` or `tofu` (`TERRAFORM=...`), registry access or a mirror (`TF_CLI_CONFIG_FILE`) | `scripts/tf-check.sh` |
| `loadtest` (slow) | the load-test tool: histograms, the open-loop scheduler and a short distributed run against a real node (where the branch has it) | Node 22 | `node --test scripts/loadtest/loadtest.test.js` |
| `chaos-ha` (slow) | warm standby: replication, promotion, epoch fencing, partitions; `n-ha-model.test.js` model-checks the failover rules exhaustively within small bounds (about 1.4 million states, 10 s; SECURITY-MODEL.md §7) | Node 22 | `cd server && node --test test/n-ha*.test.js` |

Details per tier: [deploy/test/README.md](../deploy/test/README.md) (deploy, containers, k3s),
[deploy/terraform/README.md](../deploy/terraform/README.md) ("Running the checks", including offline validation with a
provider mirror), [testing-fuzz.md](testing-fuzz.md), [CAPACITY.md](CAPACITY.md) (load tests and benchmarks beyond the
smoke run).

## What CI runs and what the owner runs

| Tier | CI on every push (`.github/workflows/ci.yml`) | Owner, before a release or after deploy changes |
|---|---|---|
| unit, typecheck | `app-unit` job | yes (fast) |
| smoke | `smoke` job, 6 shards (Chromium) | yes, or rely on CI |
| smoke in Firefox and WebKit | `cross-browser` job: a curated subset, allowed to fail for now (see below) | optional: `TRELLIS_BROWSER=firefox` |
| server | `server` job (all of `server/test`, `n-ha*` included) | yes (fast) |
| build | `build` job (plus the PWA build and platform smoke) | yes |
| fuzz | through `app/test/fuzz.test.js` in the unit run (fixed seed, a few seconds per target); nightly, `.github/workflows/fuzz.yml` runs every target for a time budget with a fresh seed and uploads failing inputs | `node scripts/fuzz/run.js --long` now and then |
| regex-lint | where the branch's CI has it | yes |
| deploy | `deploy` job | yes |
| containers | the image is built, run and scanned by `.github/workflows/container.yml` | yes, with Docker: `--build-image` |
| k3s | no (privileged, about 5 minutes and 1 GB of images) | yes, after chart or manifest changes |
| terraform | no (needs the providers) | yes, after changes under `deploy/terraform` |
| loadtest | no | the smoke run here; real numbers with `scripts/loadtest/bench.js` (docs/CAPACITY.md) |
| chaos-ha | inside the `server` job | yes (also its own tier here) |

### Firefox and WebKit

The smoke suites run in Chromium. `TRELLIS_BROWSER=firefox` or `TRELLIS_BROWSER=webkit` (default `chromium`; anything
else stops the suite) switches the suites that take their browser from `app/test/browser-lib.js`: the cross-browser
subset listed there as `CROSS_BROWSER` (shell, ui-layout, calendar-reload, ui-calendar, docs-editor, delta-sync,
crdt-sync, edgeless-sync, k-a11y, a11y-gaps: core render, the editor, sync, accessibility, the calendar and the
whiteboard) and every suite built on `app/test/docs-lib.js`. Suites that need Chromium-only features (CDP sessions such
as touch input or CPU throttling, clipboard permissions, Chromium launch flags) stay Chromium-only (such suites keep
Playwright's own `chromium`; cross-browser ones import `browserType`). `app/test/browser-lib.test.js` checks that the
subset avoids those APIs and that `run-tests.js --cross-browser` (the CI job) runs exactly that list.

```sh
npx playwright install firefox webkit     # once
TRELLIS_BROWSER=firefox node scripts/run-tests.js --smoke --cross-browser
```

Every other smoke suite also takes its browser from `browser-lib.js` unless it needs a Chromium-only feature
(`chromiumOnly`: CDP sessions, clipboard permissions, launch flags, `page.pdf`, service-worker or coverage APIs;
`browser-lib.test.js` BRL-07 keeps it that way). `node scripts/run-tests.js --smoke --cross-browser-all` runs all of them
with `TRELLIS_BROWSER`; the manual `cross-browser-all` CI job (Actions → CI → Run workflow) does that in Firefox and WebKit,
four shards each, without gating, to show which suites can join `CROSS_BROWSER`.

The `cross-browser` CI job (matrix: firefox, webkit) runs that command on a GitHub runner. It is marked
`continue-on-error: true`: the subset has passed in Chromium but has not yet been seen running in Firefox and WebKit, so
its first results may show engine differences (or test assumptions) to fix. Once it is green, drop `continue-on-error`
so it gates merges like the Chromium shards.

A manual workflow, **CI → Run workflow** (`workflow_dispatch`), runs `node scripts/test-all.js --fast` on a GitHub
runner and uploads the JSON report: a quick check that every tier the runner can do still passes, without waiting for
the full matrix. Tiers a runner cannot do (no Terraform binary, no image) show up as skipped in the report.

Nothing in any tier talks to a real cloud: Terraform runs against mock providers, the container and k3s tests use
local images, and the integrations are tested against local fakes.

## Typical runs

```sh
# a laptop without Docker, before pushing
node scripts/test-all.js --fast

# after changes to deploy/ (chart, Compose, Terraform), with Docker and Terraform installed
node scripts/test-all.js --only=deploy,containers,k3s,terraform --build-image

# before a release: everything, with a report to attach
node scripts/test-all.js --build-image --json=test-all.json
```
