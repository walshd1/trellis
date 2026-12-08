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
| visual regression | `visual` job on pull requests: head against merge base, report only (see [Visual regression](#visual-regression)) | `node scripts/visual.js --base main` before a UI change lands |
| performance | nightly and on demand, `.github/workflows/perf.yml`, informative (see [Performance in CI](#performance-in-ci)) | `node scripts/perf.js --quick` after performance work |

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

## Visual regression

`scripts/visual.js` renders a fixed set of views and compares them pixel by pixel. The views (`scripts/visual-views.js`):
the inbox with nested subtasks, next actions, a project with sections, today, the calendar month, a page in the
editor, a whiteboard with shapes and connectors, settings, the task drawer, a modal (keyboard shortcuts), the inbox in
dark mode and next actions in Arabic (right to left). Each is shot at a desktop (1280×800) and a phone (390×844)
viewport: 24 screenshots per render.

Every shot is deterministic on one machine: a fresh browser context, the clock installed at 2026-11-18 10:00 UTC,
`Math.random` and `crypto.getRandomValues` / `randomUUID` replaced by a seeded generator before the app loads (the same
ids every run), the built-in example data plus a few fixed records, reduced motion and a style sheet that stops
animations, transitions and the caret, toasts and alerts hidden, outside hosts blocked, every eager Lazy group loaded
and no script still loading before the shot, software rasterisation without partial re-raster (otherwise anti-aliased
button corners can differ by a level or two), and the screenshot repeated until two in a row match. A shot is taken
again (at most twice) when the page threw, an app script failed to load or the picture never settled: on a heavily
loaded machine Chromium now and then fails a `file://` script load, and the log shows `[retried 1×: …]` when that
happened.

Font rendering differs between machines, so **no baseline images are committed**. Both sides are rendered on the same
machine in the same run. The renderer drives whichever checkout it is given only through the app's public globals
(`S`, `go`, `ACT.examples`, `createTask`, `makeSubtask`, `AFP`, `Lazy`, `openDrawer`, `helpSheet`), so an older base
commit needs no fixture helper of its own. A view the base cannot show is reported as `new`.

```sh
node scripts/visual.js --self-check          # the working tree twice: exit 1 unless all 24 shots match to the pixel
node scripts/visual.js --base main           # main (git worktree add of that commit) against the working tree
node scripts/visual.js --base HEAD~1 --only inbox,task-drawer
node scripts/visual.js --base-dir ../other-checkout
node scripts/visual.js --render app /tmp/shots   # just render one app folder
```

Output goes to `visual-out/` (`--out` changes it; it is git-ignored): `base/`, `head/`, `diff/` (the base faded to grey,
changed pixels in magenta), `report.html` (base / head / diff side by side with the changed-pixel share per shot,
changes and failures first), `results.json` and `summary.md`. `--threshold n` ignores per-channel differences up to
n (default 0: exact). Rendering takes about a minute per side; both sides render in parallel (`--serial` turns that
off). The PNG decoder and encoder (Node's zlib, no extra package) and the diff are tested in `scripts/visual.test.js`
on synthetic images; that file runs in the unit loop, the renderer does not run in the smoke shards.

The `visual` job in `.github/workflows/ci.yml` runs on pull requests: it checks out the PR head with full history
(`fetch-depth: 0`), finds the merge base with the base branch, runs `node scripts/visual.js --base <merge base>`,
writes the summary table to the job summary and uploads `visual-out` as the `visual-report` artifact (open
`report.html`). It does not fail on visual changes, which are often intended: read the table and the report. It
fails only when a view cannot render from the head (a view that needs updating belongs in the same PR as the change
that broke it). Expect about 4 to 5 minutes (install, then two renders side by side).

To add a view, add an entry to `VIEWS` in `scripts/visual-views.js` (setup runs in the page after the shared fixture),
run `--self-check` to confirm it is stable, and add its id to VIS-09 in `scripts/visual.test.js`.

## Performance in CI

`.github/workflows/perf.yml` runs the benchmark (`scripts/perf.js` → `app/test/perf-app.js`, budgets in
`app/test/perf-budget.json`) nightly and from **Actions → Performance → Run workflow**: `node scripts/perf.js --quick
--json perf.json` (20 s memory soak; the manual run can choose the full 5-minute soak). It uploads `perf.json`
(the raw results plus `tolerance` and `rows`: metric, value, budget, limit, status) as the `perf-results` artifact and
writes a summary table (metric, value, budget, limit, status) to the job summary.

GitHub runners are noisier than the container the budgets were measured on, so the job is informative first:

- it runs with `PERF_TOLERANCE=1.0` (a metric is `OVER` above twice its budget; locally the default is 0.2, so 1.2×);
- the benchmark step is `continue-on-error`, so an over-budget night shows as a warning annotation and in the table
  without failing the workflow. Only a run that produced no results at all fails.

To tighten it, once a couple of weeks of nightly tables show the runner's spread: lower the `tolerance` input's
default and the `PERF_TOLERANCE` fallback in `perf.yml` (1.0 → 0.5 → the local 0.2), then remove `continue-on-error`
from the benchmark step so a regression fails the run. If the runner's numbers settle consistently above the local
ones, a separate CI budget file is the alternative to a wide tolerance.

## Typical runs

```sh
# a laptop without Docker, before pushing
node scripts/test-all.js --fast

# after changes to deploy/ (chart, Compose, Terraform), with Docker and Terraform installed
node scripts/test-all.js --only=deploy,containers,k3s,terraform --build-image

# before a release: everything, with a report to attach
node scripts/test-all.js --build-image --json=test-all.json
```
