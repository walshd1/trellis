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
| `server` | the sync server suite without the HA chaos tests | Node 24 and 26 | `cd server && node --test test/*.test.js` (minus `ha.test.js` and `ha-*.test.js`) |
| `build` | build script tests (bundles, version, SBOM, notices) | `npm ci` | `node scripts/build-web.test.js` |
| `tools` | the tests of the tooling scripts: every `scripts/*.test.js` not in another tier (bundle, coverage, mutation, property harness, retry, version, visual, and the CI policy test that checks the workflows themselves); all run even when one fails | `npm ci` | `node scripts/test-all.js --only=tools` |
| `fuzz` | the fuzzers' regression corpus and a fixed-seed run per target | Node 24 | `node scripts/fuzz/run.js --ci` |
| `regex-lint` | ESLint with `eslint-plugin-regexp` over app and server code (where the branch has it) | `npm ci` | `npm run lint:regex` |
| `typecheck` | TypeScript over every app script: per-file ratchet, strict tier at zero (see [Type check](#type-check)) | `npm ci` | `npm run typecheck`, `node scripts/typecheck.test.js` |
| `deploy` | Helm chart and rendered manifests against the Kubernetes schemas and policy, Compose / Dockerfile hardening, alert rules and dashboards | `npm ci` | `node --test deploy/test/{k8s,observability,docker-static}.test.js` |
| `containers` (slow) | promtool / amtool / caddy in their pinned images; with the image built, the image itself and real Compose stacks (single and HA: sync round trip, drain, promotion, fencing) | Docker (and `trellis-sync-server:local`) | `node --test deploy/test/tools.test.js deploy/test/container.test.js` |
| `k3s` (slow) | k3s in a privileged container: the single and HA manifests under the restricted Pod Security Standard | Docker, the image | `OOPS_K3S=1 node --test deploy/test/k3s.test.js` |
| `terraform` | `terraform fmt`, `init -backend=false`, `validate` and `terraform test` with mock providers for every module and example (`TF_CHECK_DIRS="proxmox bare-metal"` for some) | `terraform` or `tofu` (`TERRAFORM=...`), registry access or a mirror (`TF_CLI_CONFIG_FILE`) | `scripts/tf-check.sh` |
| `loadtest` (slow) | the load-test tool: histograms, the open-loop scheduler and a short distributed run against a real node (where the branch has it) | Node 24 | `node --test scripts/loadtest/loadtest.test.js` |
| `chaos-ha` (slow) | warm standby: replication, promotion, epoch fencing, partitions; `ha-model.test.js` model-checks the failover rules exhaustively within small bounds (about 1.4 million states, 10 s; SECURITY-MODEL.md §7) | Node 24 | `cd server && node --test test/ha.test.js test/ha-*.test.js` |

Details per tier: [deploy/test/README.md](../deploy/test/README.md) (deploy, containers, k3s),
[deploy/terraform/README.md](../deploy/terraform/README.md) ("Running the checks", including offline validation with a
provider mirror), [testing-fuzz.md](testing-fuzz.md), [CAPACITY.md](CAPACITY.md) (load tests and benchmarks beyond the
smoke run).

## What CI runs and what the owner runs

| Tier | CI on every push (`.github/workflows/ci.yml`) | Owner, before a release or after deploy changes |
|---|---|---|
| unit, typecheck | `app-unit` job | yes (fast) |
| smoke | `smoke` job, 6 shards (Chromium) | yes, or rely on CI |
| smoke against the bundled build | `smoke-bundled` job: builds `dist/web`, then the smoke suites against it, 6 shards (see [The bundled build](#the-bundled-build)) | after changes to the bundler, script order or lazy groups |
| smoke in Firefox and WebKit | `cross-browser` job: the 131 suites in `CROSS_BROWSER`, allowed to fail for now (see below) | optional: `TRELLIS_BROWSER=firefox` |
| server | `server` job (all of `server/test`, the `ha*` chaos tests included) | yes (fast) |
| build | `build` job (plus the PWA build and platform smoke) | yes |
| tools | `build` job, step "Tooling tests" | yes (fast) |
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
| coverage | `coverage` job: `node scripts/coverage.js --check`, the ratchet (see "Coverage" below) | `node scripts/coverage.js --files` |
| mutation | nightly, `.github/workflows/mutation.yml`, not gating (see "Mutation testing" below) | `node scripts/mutate.js --preset=<module>` after changing one |

### Skipped checks

A unit suite that cannot run a check where it is (no vendored libraries, no browser engine, no Docker) prints
`SKIP <id>: <reason>` through `app/test/skip-lib.js`, and `scripts/run-tests.js` lists every skip after its summary, so a
run that skipped something says so. With `TRELLIS_NO_SKIP=1` a skip is a failure instead; CI sets it in the `app-unit`
and `server` jobs (and fills `app/vendor` first), so nothing is skipped there silently. Server tests that can skip
(R14S-02) fail under `TRELLIS_NO_SKIP=1` too.

`app/test/shell.smoke.js` and `app/test/final.smoke.js` assert what they print (a quick add, a recurrence's next date,
the views' counts) and end with "N checks passed"; a wrong value fails them.

`scripts/ci-policy.test.js` (tools tier) checks the workflows themselves: every action pinned by commit SHA,
`persist-credentials: false` on checkouts, the release and publish jobs behind the `release` environment with
attestations that fail closed, cosign 3.1.6 or later, Dependabot's cooldown, `TRELLIS_NO_SKIP` in CI, service images
pinned by digest, every tooling test in a tier, and no tracked symlink or ignored file. It also checks CodeQL language
coverage, native build order and result uploads.

### CodeQL

`.github/workflows/codeql.yml` analyzes JavaScript/TypeScript, Rust and GitHub Actions without a build, and Java/Kotlin
(Android) and Swift (iOS) with manual builds. The mobile jobs generate their Capacitor projects before initializing
CodeQL, then compile the Android debug app or unsigned iOS app so CodeQL can resolve native dependencies. It runs on
pull requests to main, pushes to main, weekly and by hand. Findings are uploaded to GitHub code scanning.

When migrating from default setup, a maintainer must switch to advanced setup in **Settings → Code security → CodeQL
analysis** (disable default setup). GitHub rejects advanced-workflow uploads while default setup is enabled. After merging,
make sure the new workflow is enabled and run it on main from Actions → CodeQL. Check all five analyses in Security → Code
scanning, including the Android extraction-quality metrics; review any stale default-setup configurations only after the
replacement scans are working. No signing credentials are needed.

### The bundled build

A build joins the app's scripts into bundles ([build.md](build.md)), so a bug can exist only in a build: a file that
probes a later global, a duplicate declaration, a lazy file missing from the map. The smoke suites can therefore run
against a built output folder instead of `app/`:

```sh
node scripts/build-web.js web                         # dist/web, bundled
node scripts/run-tests.js --smoke --bundled           # TRELLIS_APP_DIR=dist/web, minus BUNDLE_SKIP
TRELLIS_APP_DIR=dist/web node app/test/lazy.smoke.js  # one suite
```

With `TRELLIS_APP_DIR` set, `app/test/browser-lib.js` serves that folder over HTTP, as a deployment serves it, and
opens it there instead of from `file://`: a build loads its interface languages with `fetch()` from
`locales/<code>.json` (it drops the plain page's `locales/<code>.js` script fallback), which a `file://` page cannot do.

- **The server** (`serveApp`): a small static server on `127.0.0.1` with an ephemeral port, started when the suite
  loads `browser-lib.js` (every browser launch waits for it), unreferenced so it never keeps the suite running. GET and
  HEAD only, a content type per extension (`.js`, `.json`, `.wasm`, `.webmanifest`, fonts, images, ...), `no-cache`,
  404 for anything missing and for any path outside its roots. It serves the build's own files, `test/...` from
  `app/test` (the suites' fixtures, also those a suite writes at run time), `js/platform/platform.js` and its three parts from `app/` when
  the build lacks them (`STAND_IN`: suites load it by hand to stand in for an app target; the web build ships it only in
  the app targets), and `__repo/...` from the repository for a script or style sheet a suite injects itself.
- **URLs**: every `page.goto` of `file://.../app/<path>` in every engine goes to `http://127.0.0.1:<port>/<path>`
  (`mapAppUrl`; `appUrl()` is the origin), and `page.addScriptTag` / `addStyleTag` with a `file://` URL go to the
  build's copy or to `__repo/` (`sourceUrl`). The sync-server helpers (`TRELLIS_SYNC_WEB_DIR=app`) serve the build
  folder instead, and `<dir>/test` is linked to `app/test` for them.
- **Routes**: most suites block the network with `page.route(/^https?:\/\//, r => r.abort())`, which would now block
  the app too. A `page.route` / `context.route` handler sees a request for the served build only when its matcher
  (glob, RegExp or predicate) matches the same file's `file://.../app/...` URL; any other such request falls through
  (`servedRoute`), so routes behave as they did on the `file://` page (`"**/vendor/purify.min.js"` still matches).
- **Origin**: pages run at `http://127.0.0.1:<port>`, a secure context with its own storage, like a deployment. The
  built web page registers no service worker (the PWA does; `sw-cache.smoke.js` builds and serves its own), and its CSP
  (`script-src 'self'` plus hashes) allows the served fixtures, which are same-origin.

`appPath(url)` (the path of a `file://` app URL or a served one) and `bundled(file)` (the bundle that holds a file, from
`b/manifest.json`) let a suite that counts requests or script tags translate a source file to what the build loads
(`features`, `lazy`, `d-plugins`, `d-ai`, `w13-org`, `w13-tasks`, `w13-cal` do). A build also ships SortableJS, marked
and DOMPurify in `vendor/`; a suite that blocks the CDN to test the app without them blocks `**/vendor/...min.js` too
(`appflowy-editor`, `extension-order`, `parity3`, `redteam-client`, `ui-extra`, `w13-hooks`, `wave6-ui`, `wave11-sec`).
`node scripts/build-web.js web --no-bundle` gives the same build without bundles, which separates "the build" from
"the bundling" when a check fails.

What does not run against a build, and why:

| Left out | Where | Why |
|---|---|---|
| `lazy-groups.smoke.js` | `BUNDLE_SKIP` (whole suite) | it counts the requests and preload hints of individual lazy-group files; a build loads one bundle per group |

`BUILD_SKIP` (check groups a suite's runner skips through `buildSkip(id)` with `TRELLIS_APP_DIR` set) is empty: the
language switches (XO-15, CHO-07, LK-04), the fallback-renderer checks (XO-25, XO-52) and AR4-05 run against the served
build. Add an id only for a check that truly cannot apply to a build, with the reason (`TRELLIS_BUILD_SKIP=0` runs the
listed ones anyway). `scripts/run-tests.js --bundled` checks that every `BUNDLE_SKIP` suite exists, `browser-lib.test.js`
BRL-11 that every `BUILD_SKIP` id is a check group of a suite whose runner calls `buildSkip`, and BRL-12 the server
(content types, roots, nothing outside them) and the route matching.

### Firefox and WebKit

The smoke suites run in Chromium. `TRELLIS_BROWSER=firefox` or `TRELLIS_BROWSER=webkit` (default `chromium`; anything
else stops the suite) switches the suites that take their browser from `app/test/browser-lib.js`: the cross-browser
subset listed there as `CROSS_BROWSER` (shell, ui-layout, calendar-reload, ui-calendar, docs-editor, delta-sync,
crdt-sync, edgeless-sync, k-a11y, a11y-gaps: core render, the editor, sync, accessibility, the calendar and the
whiteboard) and every suite built on `app/test/docs-lib.js`. Chromium-only features (CDP sessions such as touch input or
a virtual authenticator, clipboard permissions, Chromium launch flags) are used only behind the guards described below,
so the rest of such a suite runs in every engine. `app/test/browser-lib.test.js` checks that the subset avoids unguarded
uses of those APIs and that `run-tests.js --cross-browser` (the CI job) runs exactly that list.

```sh
npx playwright install firefox webkit     # once
TRELLIS_BROWSER=firefox node scripts/run-tests.js --smoke --cross-browser
```

Every other smoke suite also takes its browser from `browser-lib.js` unless it needs a Chromium-only feature
(`chromiumOnly`: CDP sessions, clipboard permissions, launch flags, microphone / camera permissions, `page.pdf`,
service-worker or coverage APIs; `browser-lib.test.js` BRL-07 keeps it that way). `node scripts/run-tests.js --smoke
--cross-browser-all` runs all of them with `TRELLIS_BROWSER`; the manual `cross-browser-all` CI job (Actions → CI → Run
workflow) does that in Firefox and WebKit, four shards each, without gating, to show which suites can join
`CROSS_BROWSER`.

A suite that needs a Chromium-only feature for some checks keeps them for Chromium and runs the rest everywhere, with
these from `browser-lib.js` (`chromiumOnly` does not count a use guarded this way; BRL-08 tests the rules):

- `isChromium`: put the Chromium-only checks in `if (isChromium) { ... } else skipChromiumOnly(id, what);` (or a one-line
  `if (isChromium) ...;`, `isChromium ? ... : ...`, `isChromium && ...`). `skipChromiumOnly` prints
  `skip - <id>: needs Chromium (<what>)`, so the log of a Firefox or WebKit run shows what was not checked. `!isChromium`
  guards nothing: a CDP session in the `else` of `if (!isChromium)` still counts.
- `launchOptions(chromiumArgs, opts)`: launch options with Chromium's command-line flags (for example the fake microphone)
  only when the engine is Chromium.
- `grantClipboard(context, origin)`: the clipboard permissions in Chromium; in Firefox and WebKit, which have no such
  permission, a `navigator.clipboard` stand-in on every page of the context, so the app's copy and paste code still runs
  and its result can be read back. A real Ctrl+V reads the system clipboard, which the stand-in does not fill: outside
  Chromium a suite sends what Ctrl+V would (`page.evaluate(firePaste, text)`: the paste event, then the default insertion
  unless the app cancels it).

Prefer a standard Playwright feature that works in every engine where one exists (`context.setOffline` rather than CDP
network emulation, `page.clock` rather than CDP time). What stays Chromium-only in the converted suites: CDP touch input
(swipes, pinch-zoom), the CDP virtual WebAuthn authenticator (passkeys), the fake microphone (recordings) and Playwright's
service-worker objects (`context.serviceWorkers()`).

Three differences the harness evens out, so a suite need not:

- The app loads its pinned libraries (Sortable, marked, DOMPurify …) from the CDN with an SRI hash. Every context
  `launch()` makes answers those requests with the same pinned file from `app/vendor` (`vendorFile`, from
  `scripts/build-web.js` `VENDOR`; `run-tests.js` fills the folder first), so no suite depends on the real CDN, and the
  SRI check still runs on the real bytes. A slow or empty CDN answer used to fail a suite now and then (Firefox: "None of
  the sha384 hashes … match" for an empty `Sortable.min.js`). A suite's own `page.route` for the CDN still wins, and a
  pinned file `app/vendor` lacks goes to the network.

- Firefox and WebKit leave rows styled `content-visibility: auto` (long lists and kanban cards, js/core/render-perf.js) out
  of `innerText` until they are scrolled near. Outside Chromium, `launch()` adds `ALL_ROWS` to every page as a constructed
  stylesheet (`adoptedStyleSheets`, which a strict `style-src` allows where an injected `<style>` would be a CSP
  violation); BRL-10 checks it covers each such rule.
- Firefox emits no Playwright `request` events for `file://` pages. A suite that checks which scripts or files a page loads
  uses `onLoad(page, (url, type) => ...)`: request events where they exist, and in Firefox an init script that reports
  added `<script>` and stylesheet elements and `fetch` calls.

**Retry.** `run-tests.js` runs a smoke suite that failed once more (`scripts/retry-lib.js`). Failing twice fails the
run. Failing then passing is reported as `FLAKY` in the log and in the CI job summary, and the run passes: the
intermittent failure stays visible without blocking a merge, and a suite that shows up there repeatedly needs a fix.
Unit suites are never run again. `--no-retry` makes a first failure final, to reproduce one.

**Finding flaky suites.** A suite that fails only now and then usually has a fixed sleep (`await wait(300)` before a
check) that is just long enough on an idle machine. `run-tests.js` finds them before CI does:

```sh
node scripts/run-tests.js --smoke --match='^(wave9-|collab\.)' --repeat=5            # each suite 5 times, never retried
node scripts/run-tests.js --smoke --match='^wave9-' --repeat=3 --stress=2           # ... while 2 busy processes spin
node scripts/run-tests.js --smoke --sleeps                                          # fixed sleeps per suite, and the total
```

`--repeat=N` runs every selected suite N times in a row with no retry and ends with each suite that failed in any run,
how often and in which runs (`FAILED` when every run failed, `FLAKY` otherwise; the exit code is 1 when there is one).
`--stress[=W]` keeps W busy processes running while the suites run (default: one per CPU), so the page has to share
the CPU: the condition a short sleep fails under. Keep W below the number of cores on a shared machine, or the run
measures the machine rather than the suite. Both use `scripts/retry-lib.js` (`runRepeated`, `repeatReport`,
`startStress`; tests: `scripts/retry-lib.test.js` RTY-04…07).

**Known-flaky suites.** `app/test/known-flaky.json` lists the smoke suites known to fail now and then. Each entry has the
suite's file name, a reason (`why`: what fails and the fix planned) and an expiry date (`until`, at most 90 days ahead).
A flaky result in a run names the suite as on the list (with its date) or not on it. A run with more flaky suites than
the list's `cap` (3) fails, so intermittent failures cannot pile up behind the retry. An entry past its date fails
`scripts/retry-lib.test.js` RTY-09: fix the suite and remove the entry, or renew it with a new reason. The list is empty
when no suite is known to be flaky (`scripts/retry-lib.js` `loadKnown`, `checkKnown`; tests: RTY-08, RTY-09).

**Waiting.** A smoke check waits for the condition it checks, not for a fixed time. `app/test/wait-lib.js` has the
condition waits, also exported by `browser-lib.js` (`const { browserType, until, poll } = require("./browser-lib.js")`;
tests: `app/test/wait-lib.test.js` WTL-xx):

| Helper | Waits for | Gives |
|---|---|---|
| `until(page, fn, arg, ms)` | `fn(arg)` truthy in the page (read with `page.evaluate` every 30 ms; `fn` throwing counts as not yet and raises no page error), then `settle` | `true`, or `false` at the timeout (default 10 s); never throws |
| `value(page, fn, arg, opts)` | the same, reading `fn(arg)` every 50 ms | the first truthy value, or the last one read |
| `poll(fn, opts)` | `fn()` truthy on the Node side (requests a route logged, a file the server wrote) | its value, or the last one |
| `settle(page, opts)` | no lazy file loading and no redraw queued (`lzP`, `scheduleRender`) | `true`, or `false` at the timeout (default 5 s); answers at once on a page whose `page.clock` is paused |
| `lazyIdle(page)` | every lazy file asked for has loaded, including those its callbacks ask for | `true` / `false` |

The usual rewrite is `await p.click(x); await wait(300); ok(await ev(fn), m)` → `await p.click(x); ok(await until(p, fn),
m)`: the check passes as soon as the app is there and fails with its own message when it never gets there. `until`
settles before it returns because state often changes a frame before the view that shows it: without that, the next
click can land on an element the queued redraw is about to replace (pass `{ settle: false }` to skip it). Keep a fixed
sleep only where the check is that something does *not* happen (a refused approval, a debounced write that must not
fire yet): waiting for "not running" passes at once, before the thing could have started. `--sleeps` counts what is
left: 5,055 fixed sleeps in 188 suites before this kind of rewrite started, 4,647 after the first pass (2026-12-11). The count
may only fall: `app/test/sleep-ratchet.test.js` (unit tier) fails when the smoke suites and their `*-lib.js` helpers hold
more fixed sleeps than `app/test/sleep-baseline.json` (4,881 on 2026-12-12, once page wrappers' `X.wait(n)` counted
too); when it falls, `node app/test/sleep-ratchet.test.js --update` lowers the baseline.

**Timing checks.** A check of how much work something does (a ReDoS guard, a parser that must stay linear, the cost of
a merge) compares the elapsed time with `timeLimit(ms)` from `app/test/wait-lib.js` or `server/test/helpers.js`, not a
plain number. The limit is ms on a developer machine, ×3 when `CI` is set, or × `TRELLIS_TEST_TIME_SCALE` (at least 1)
when that is set, so a slow runner does not fail a check whose fault would be many times slower. A bound that tells a
deadline from a longer one (answered at the hook's deadline, not per batch; within the grace) keeps its plain number,
because stretching it would let the slower wrong behaviour pass. SLP-03 in `app/test/sleep-ratchet.test.js` holds the
number of plain bounds (25), which may only fall.

**Secrets scan.** The CI job "Secrets scan" runs gitleaks with its default rules over the history, then greps for the
key shapes Trellis handles. `.gitleaks.toml` holds four exceptions, each for a false positive in old commits: the generated
translation files `app/locales/*.js` (message keys such as `i7.s.CSVsaved` look like API keys to the generic rule; the
second step still greps those files), the fixed fake secret of the server's account tests, and the fake Trello key a smoke
test types (0-9a-f twice), and a Jira tool name. `.gitleaksignore` skips single findings by fingerprint
(commit, file, rule, line), for a false positive in one past commit that a rule change would cover too widely: today
two in `server/test/oidc-tokens.test.js` at c39482b, where a variable holding a test key read as a key (and two in commit 13e67ea, which quoted it). A new
exception needs the same kind of reason written next to it.

Shared scaffolding for the smoke suites lives next to them in `app/test/*-lib.js` (not suites: `run-tests.js` runs only
`*.test.js` and `*.smoke.js`): `sync-server-lib.js` starts the real sync server as a child process on a free port with a
fresh data folder (`startSyncServer({env, tmpPrefix, probe})`; the suite passes what it configures), `device-lib.js` opens
a browser context with one page on the served app and every other host blocked (`openServedApp`), `wait-lib.js` has the
condition waits and `docs-lib.js` the harness of the docs suites. A new suite uses these instead of its own copy. The
server and device helpers launch no browser: the suite's own `require("./browser-lib.js")` still decides the engine.

`smoke-lib.js` is the shared per-case runner: `const { T, run } = suite("name")`, then `run(async () => { await T(id,
fn, options) })`. Each case gets a fresh context and page, every http(s) request is aborted (the addresses are kept in
`p.blocked`; `allow`, `route` and `server` are the named ways out), a page error fails the case, and `ONLY=ID1,ID2` or
`ONLY=PREFIX*` (also as the first argument) selects cases. A case that needs a second device calls `open()` for one more
page in its own context (with `server`, both talk to the same sync server); its errors count and it closes with the
case. `http: true` serves the app folder over HTTP on 127.0.0.1 and opens the page there, for code that fetches files
next to the page. It launches through `browser-lib.js`, so `TRELLIS_BROWSER` still picks the engine. A new suite uses it
instead of its own `T`; `app/test/smoke-lib.test.js` (SML-07) holds the number of suites with their own runner, which
may only fall.

A serial smoke script, one that runs its steps in order without cases, takes its checks from `serialChecks()` in the
same file: `const SC = require("./smoke-lib.js").serialChecks()`, then `SC.check(cond, message)`. A failed check is
logged as `FAIL` and the script goes on, so one run shows every failing check; at exit the failures are listed again
and the exit code is 1. SML-12 fails when a serial script's `ok()` throws or calls `assert.ok` instead.

The `cross-browser` CI job (matrix: firefox, webkit) runs that command on a GitHub runner. It is marked
`continue-on-error: true`: the subset has passed in Chromium but has not yet been seen running in Firefox and WebKit, so
its first results may show engine differences (or test assumptions) to fix. Once it is green, drop `continue-on-error`
so it gates merges like the Chromium shards.

A manual workflow, **CI → Run workflow** (`workflow_dispatch`), runs `node scripts/test-all.js --fast` on a GitHub
runner and uploads the JSON report: a quick check that every tier the runner can do still passes, without waiting for
the full matrix. Tiers a runner cannot do (no Terraform binary, no image) show up as skipped in the report.

Nothing in any tier talks to a real cloud: Terraform runs against mock providers, the container and k3s tests use
local images, and the integrations are tested against local fakes.

## Type check

`npm run typecheck` runs `scripts/typecheck.js`, which runs TypeScript (`tsc`, no emit) over four configs at once:

| Config | What it checks | Rule |
|---|---|---|
| `app/tsconfig.check.json` | every script under `app/js` and `app/lib` (`checkJs`; no `// @ts-check` line needed) | ratchet |
| `app/tsconfig.worker.json` | the two Web Worker scripts, against the worker library instead of the DOM | ratchet |
| `app/tsconfig.strict.json` | its `strictFiles` list (store, storage, ids, sync merge and channels, the CRDT, delta sync, encryption at rest, app lock, the sanitizer) with `strict` on | zero errors |
| `app/src/tsconfig.json` | the ES-module sources of `app/lib` (`app/src/lib`), `strict` | zero errors |

The ratchet is per file: `app/types/tsc-baseline.json` holds each file's error count. The check fails when a file has
more errors than its count, or a file not in the baseline has any; it prints how many errors were fixed against the
baseline. After fixing some, `node scripts/typecheck.js --update` lowers the counts (and drops clean files).
`--update` refuses to raise a count or add a file; `--update --allow-increase` does it anyway, for a deliberate reset
(say, a TypeScript upgrade). A strict-tier file has no baseline entry: any error there fails. Shared types and the
declarations of cross-file globals are in `app/types/globals.d.ts` (its header says where a new one goes). `app/lib` is
generated from `app/src/lib` (`scripts/esm-lib.js`) and is not in the whole-app check: `globals.d.ts` declares each lib
global as `typeof import("../src/lib/<name>.js").default`, so `app/js` is checked against the strictly typed sources
(`app/src/tsconfig.json`, zero errors) rather than the generated code.
`scripts/typecheck.test.js` tests the ratchet logic with fixtures (no `tsc` run).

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

## Coverage

`scripts/coverage.js` measures line, branch and function coverage of `app/lib`, `app/js` and `server/src`. It runs the
server suite (`node --test server/test/*.test.js`) and the app unit tests (`app/test/*.test.js`, a few at a time) with
`NODE_V8_COVERAGE` set, then reads and merges the raw V8 coverage itself, with Node built-ins only (no c8 or nyc). Its
tests are in `scripts/coverage.test.js`.

```sh
node scripts/coverage.js                   # both suites, the per-folder table, dist/coverage/summary.json
node scripts/coverage.js --files --lines   # ... plus a per-file table with the uncovered line ranges
node scripts/coverage.js --check           # ... and exit 1 if coverage fell below the baseline (what CI runs)
node scripts/coverage.js --write-baseline  # ... and raise scripts/coverage-baseline.json (after coverage rose)
node scripts/coverage.js --only=unit --files   # one suite only (faster; --check and --write-baseline need both)
```

How the numbers are counted:

- **Lines.** A line counts when it holds code: not blank, not only a comment, and not only closing punctuation such as
  `)]};,`. A line is covered when any of its code characters ran.
- **Branches.** Every block range V8 reported in any process counts: branch arms, the code after an early return, and
  the right-hand side of `&&` or `||`. A branch is covered when any code inside it ran. V8 does not report a block that
  ran exactly as often as its parent, so such blocks count neither way. The branch share is therefore over the blocks
  V8 could tell apart, not over every `if` in the source.
- **Functions.** A function is covered when it was called at least once.
- **Nesting.** Ranges nest, and the innermost range that contains a character sets its count. The counts are then added
  up over all processes.
- **Files never loaded.** A file that no test loads counts all its code lines as uncovered. This is why the line share
  of `app/js` is low: most of the UI is tested by the Playwright smoke suites, which this script does not run.
- **Vendored copies.** The server's copies in `server/vendor` (see `server/scripts/vendor.js`) are the app file plus a
  one-line header comment. Their coverage counts toward the app file, shifted back by the length of that header.

V8 has a quirk in coverage mode. Inside a `vm` script, `typeof` of a global `const` that a later script declares can
return a stale value (`app/test/sync-split.test.js` hits it). When a unit test fails under coverage, the script runs it
again without coverage. If it passes then, the summary lists it as a note, not as a failure.

**The ratchet.** `scripts/coverage-baseline.json` holds the line, branch and function share of each folder. `--check`
fails when a folder's line, branch or function share is more than 0.5 points below its baseline (functions since
TST-15, COV-10). When the CI job prints "coverage rose", raise the baseline to its numbers: a stale baseline lets
coverage fall by the whole rise without failing (on 2026-12-18 that was 1.5 points of server lines). An optional `files` block in the baseline (path to `lines`, `branches`, `functions`) adds the same floor
for single files, so a drop in one of them cannot hide inside its folder's share (COV-08). It names the state
machines whose refusal tests pin every check: `app/js/spaces/spaces-e2e.js`, `app/js/spaces/peer-sync.js`,
`app/js/sync/sync-delta.js` and `app/js/integrations/sources.js`.
`--write-baseline` writes the current numbers, and re-measures the files already listed. Use it when coverage rose, and commit the file with the tests
that raised it; it is never a way to accept a drop. The script refuses `--write-baseline` with `--only` or when a suite
failed. The CI job **Coverage (ratchet)** in `.github/workflows/ci.yml` runs `node scripts/coverage.js --check --files`
in parallel with the other jobs (about 4 minutes on 4 cores; a server test may take 5 minutes and the server suite
20, so a hung test is named before the job's 30-minute limit, COV-09) and uploads `dist/coverage/summary.json` as the
`coverage-summary` artifact.

Current numbers (December 2026, the baseline):

| Folder | Lines | Branches | Functions | Files loaded |
|---|---|---|---|---|
| `app/lib` | 98.26% (5762 / 5864) | 86.34% | 96.59% | 33 of 33 |
| `app/js` | 29.92% (20821 / 69594) | 76.33% | 73.4% | 63 of 381 |
| `server/src` | 93.15% (20060 / 21536) | 76.93% | 88.7% | 119 of 121 |

## Property-based and model-based tests

The sync core (the hybrid logical clock, the snapshot and per-field merge, delta sync, tombstone collection)
has two suites that check its guarantees on generated inputs instead of hand-picked examples. Both run in the unit tier
(`node scripts/run-tests.js --unit`) and need no dependencies.

| File | IDs | What it checks | Default time |
|---|---|---|---|
| `app/test/sync-props.test.js` | SPR-01…16, SPR-R1…R5 | properties of the real modules on generated Trellis-shaped data | under 10 s |
| `app/test/sync-model.test.js` | SMC-01…05, SMC-K1 | every interleaving of a small system of replicas, up to a bound | about 20 s |
| `scripts/prop.test.js` | PRP-01…06, MC-01…03 | the harness and the model checker themselves | under 1 s |

### The harness

`scripts/prop/prop.js` is a small property-testing library written for this repository (fast-check is not a
dependency). It follows the Hypothesis design:

- **Generators** (`G.int`, `G.nat`, `G.bool`, `G.elements`, `G.oneOf`, `G.frequency`, `G.array`, `G.uniqueArray`,
  `G.string`, `G.record`, `G.tuple`, `G.option`, `G.shuffle`, `G.subset`, `G.lazy`, and `.map`, `.chain`, `.filter`) turn
  a sequence of small integers ("choices") into a value. The choices come from a seeded PRNG (sfc32 seeded through
  splitmix32), and the harness records them.
- **Shrinking** edits the recorded choice list, not the value. It deletes spans, zeroes spans, lowers single choices
  (binary search, then every small value), lowers equal choices together and moves value between nearby choices. It
  replays the generator on each edited list and keeps any edit for which the property still fails. Every generator gives
  a simpler value for fewer and smaller choices, so composed generators (records of arrays of strings, `chain`) shrink
  with no shrinking code of their own.
- **Strings** include hostile cases on purpose: NUL, CRLF, combining marks, right-to-left text, zero-width joiners, lone
  surrogates, `__proto__`, block-id lookalikes (` ^b1x`) and, in some properties, 20,000-character values.

The sync properties drive replicas through `app/test/fixtures/sync-replica.js`. A simulated replica writes through the
real stamper (`js/sync/crdt.js`) and receives through the real `mergeSnapshots` and delta `incoming()`. Each replica has
its own clock skew (pairwise within `SKEW_MS`).

### Seeds and reproducing a failure

Each property's runs are seeded from `PROP_SEED` (default 1, so CI is reproducible), the property's name and the run
number, so adding or reordering properties never changes another property's inputs. A failure prints the seed, a
reproduce line and the shrunk counterexample:

```
PropertyFailure: property "SPR-11 delta sync: …" failed on run 2197 (base seed 12; 4000 shrink steps)
  reproduce: PROP_SEED=12 PROP_ONLY='SPR-11 delta sync: …' node app/test/sync-props.test.js
  counterexample: { … }
  error: delta = snapshot …
```

Run the reproduce line to replay that exact failure. Then turn the counterexample into a fixed regression test next to
the others (SPR-R1…R5 were found this way) before you fix the code.

| Variable | Meaning |
|---|---|
| `PROP_SEED=<n>` | base seed (default 1) |
| `PROP_RUNS=<n>` | runs per property, overriding each property's own count |
| `PROP_SCALE=<x>` | multiplies each property's own count instead (`PROP_SCALE=20` is the nightly run) |
| `PROP_ONLY=<regex>` | only properties whose name matches |
| `PROP_SHRINKS=<n>` | most evaluations spent shrinking one failure (default 4000) |

To look for bugs locally, run with a few new seeds and a larger scale:

```sh
for s in 101 102 103; do PROP_SEED=$s PROP_SCALE=8 node app/test/sync-props.test.js || break; done   # about 45 s each
```

### The model checker

`scripts/prop/model-check.js` is an explicit-state, breadth-first model checker. It hashes each state (SHA-1 of its
canonical JSON) so that each distinct state is explored once. It checks an invariant on every reachable state and, on a
violation, prints the shortest trace of actions that reaches it. `app/test/sync-model.test.js` models 2 or 3 replicas
of one task with:

- bounded local edits (title, tags) and deletes (trash or purge), each through the real stamper;
- a network that delivers messages in any order, delivers a message twice, or drops it (a sender may send again);
- snapshot exchange (SMC-01…03) or delta ops with the WANT fallback and retransmission (SMC-04).

Its invariants are convergence once quiescent (within 4 anti-entropy rounds), no lost writes, a delete made after every
write wins, and no resurrection on any state. SMC-05 plants a broken merge and checks that the checker finds it.

The checker is exhaustive, so it has no seed. The bound is set per configuration:

| Bound | How | Size |
|---|---|---|
| `ci` (default) | every push | about 50,000 states in all, about 20 s |
| `large` | `SMC_BOUND=large`; nightly in `.github/workflows/fuzz.yml` | about 1,060,000 states in all (SMC-01 279k, SMC-02 106k, SMC-03 133k, SMC-04 545k), about 10 min on a loaded 4-core machine |

`SMC_MAX_STATES` caps each configuration (default 400,000; a configuration that reaches it fails as incomplete; the
nightly run sets 800,000, because SMC-04 needs 545,451 states at the large bound, measured with
`SMC_BOUND=large SMC_ONLY=SMC-04 SMC_MAX_STATES=800000 node app/test/sync-model.test.js`, about 6 minutes),
`SMC_ONLY=<regex>` picks configurations and `SMC_CFG='{"edits":3,"sends":3}'` overrides the bound of the selected ones.
The large bound found a real bug that the CI bound is too small to reach (sync-props SPR-R5).

SMC-K1 pins an accepted limit rather than a guarantee. A second trash, made after every write, can come back live when
the trashing device's own earlier edit was replaced whole by a newer concurrent edit and another device then merges both
edits per field. Deletes stay whole-record by decision (app/CONTRACT.md "Deletes" says why), so SMC-K1 asserts this
behaviour and the model's bounds keep one delete in SMC-02, where the case would otherwise fail SMC-I3.

### Nightly

The Fuzz workflow (`.github/workflows/fuzz.yml`) runs `sync-props.test.js` with `PROP_SCALE=20` and the night's seed,
then `sync-model.test.js` with `SMC_BOUND=large` and `SMC_MAX_STATES=800000`. A failure there prints the same reproduce line; replay it locally with
that seed.

## Mutation testing

`scripts/mutate.js` is a small mutation tester for the critical modules, written with Node built-ins only. Its tests are
in `scripts/mutate.test.js`. For each module it makes one small fault (a "mutant") at a time and runs the module's tests
against it:

- **Killed:** the tests failed. Good.
- **Survived:** the tests passed. Either no test pins that behaviour, or the mutant is equivalent (the code behaves the
  same).
- **Timed out:** the tests hung. This counts as killed.

The score is (killed + timed out) / run.

```sh
node scripts/mutate.js --preset=hlc                       # one module and its tests (PRESETS in the script)
node scripts/mutate.js --preset=all --jobs=3 --json=dist/mutation/report.json
node scripts/mutate.js --preset=sync-merge --seed=1 --max=200   # a fixed random sample of 200 mutants
node scripts/mutate.js --preset=live-text --lines=200-240  # only mutants on these lines
node scripts/mutate.js --file=server/src/ha.js --region=ha-lease --test="..."  # only the marked region (see below)
node scripts/mutate.js --preset=hlc --list                # print the mutants without running anything
node scripts/mutate.js --file=app/lib/bytes.js --test="node app/test/bytes.test.js"
```

**Marked regions.** A preset that covers only part of a file (`ha-lease`: the lease and fencing code of
`server/src/ha.js`; `enc-sync`: the encrypted delta run of `app/js/sync/sync-delta.js`; `trusted-fetch`: the key
document, signature checks and `trustedFetch` of `app/js/sync/server-trust.js`) selects it by comment markers in the source, `// mutate:begin ha-lease` and `// mutate:end
ha-lease`, never by line numbers: line numbers drift when code above them moves, and the preset then mutates other code
without anyone noticing. A preset with a missing or unbalanced marker fails (`scripts/mutate.test.js` MUT-06), and
MUT-06 refuses a preset that still uses `lines`.

**Floors.** A preset may carry a `min` score (`enc-sync` 72 %, measured 74.8 %; `trusted-fetch` 67 %, measured 69.5 %;
`security`, `server/src/security.js`, 75 %, and `safe-fetch`, `server/src/safe-fetch.js`, 80 %: 84.3 % and 90 % of a sample of 70).
A full run of that preset below its floor exits 1; a run narrowed with `--max`, `--lines` or `--region` is never held
to it. Raise a floor when new tests lift the score; never lower one to let a change pass (`scripts/mutate.test.js`
MUT-08).

**Operators.** Each mutant changes one token or statement:

| Operator | Change |
|---|---|
| `cmp` | `<` ↔ `<=`, `>` ↔ `>=` |
| `eq` | `===` ↔ `!==`, `==` ↔ `!=` |
| `logic` | `&&` ↔ `\|\|` |
| `negate` | `if (c)` → `if (!(c))` |
| `bound` | binary `+ 1` ↔ `- 1` |
| `bool` | `true` ↔ `false` |
| `return` | `return x;` → `return;` |
| `guard` | an `if (c) return …;` with no `else` is removed |
| `body` | a function's body is emptied |

Strings, comments, template text and regular expressions are never mutated. A mutant that no longer compiles is
dropped. Mutants run in file order, or in a seeded shuffle with `--seed`, so a run with the same options always tests
the same mutants.

**Isolation.** The repository is never written. Each worker (`--jobs`) gets a temporary copy of the code and tests it
needs, with `node_modules` linked rather than copied. A mutant of an app file is also written into its `server/vendor`
copy, as re-vendoring would do, so the tests that compare the two still pass. Each run has a timeout: by default three
times the unmutated run, and at least 5 seconds. On a timeout the whole process group is killed. The trees are removed
at the end, also on Ctrl-C. `--root=DIR` takes the source and tests from another checkout; that is how the "before"
numbers below were measured against the commit before the new tests.

**Nightly.** `.github/workflows/mutation.yml` runs every preset each night, and on demand (**Run workflow**, with
presets, max and seed). It uploads the text and JSON reports as the `mutation-report` artifact. It never gates a merge.
A surviving mutant calls for a test, or a note here if it is equivalent.

Scores. The "before" column is the tests as they were; the "after" column adds the tests written for the survivors.
sync-merge has 1,212 mutants and a slow test command, so its numbers come from the same seeded sample (`--seed=1
--max=200`) in both columns:

| Module (preset) | Tests | Before | After |
|---|---|---|---|
| hlc (`app/lib/hlc.js`) | `hlc.test.js` | 67.6% (69 of 102) | 95.1% (97 of 102) |
| live-text (`app/lib/live-text.js`: the layer around Yjs that replaced the hand-written seq-text module, which scored 92.2% before it was removed) | `live-text.test.js` | not measured yet | not measured yet |
| sync-delta (`app/lib/sync-delta.js`) | `sync-delta.test.js` | 68.5% (315 of 460) | 95.7% (440 of 460) |
| witness (`server/src/witness.js`) | `ha-witness.test.js` | 61.6% (114 of 185) | 98.9% (183 of 185) |
| ha-lease (`server/src/ha.js`, the regions marked `mutate:begin ha-lease`; 194 mutants since the markers replaced the line ranges, whose 190 the numbers here were measured on) | `n-ha-witness`, `n-ha-fence`, `n-ha` | 68.9% (131 of 190) | 88.9% (169 of 190) |
| sync-merge (`app/lib/sync-merge.js`), sample of 200 | `sync-merge.test.js`, `crdt-converge 2 250 2`, and the fast suites in the preset | 45.5% (91 of 200); 29.0% with only `sync-merge.test.js` and `crdt-converge` | 73.0% (146 of 200) |

**Equivalent and accepted survivors.** These mutants survive and are not bugs in the tests:

- **hlc.js** (5): `>=` → `>` in the zero-pad (line 33) and in `max` (49); `>` → `>=` in `compare` (47; differs only for
  two different non-string falsy values), in the floor's counter (77) and in `recv`'s counter (93). Each pair of values
  where the two forms differ cannot occur.
- **sync-delta.js** (20):
  - `applyArray` guards that `checkPatch` already applied, which `patch()` always runs first (105).
  - `return null` → `undefined` (86, 162, 167).
  - The encoder's verify-and-fall-back step: line 163 repeats the check at 167, so removing either changes nothing.
  - The diff's size heuristics: which of set-whole, splice or per-item encoding is shorter (142, 151, 153, 154, 156).
    The patch stays exact either way (DL-01 checks that `patch(base, diff(base, next))` equals `next` byte for byte);
    only its size changes.
  - Prefix-scan bound (124); `incoming`'s fast path (297; the merge path gives the same record); the settings hash
    input (339); the module-export test (364); the array-field check in `patch` behind `checkPatch` (191).
- **witness.js** (2): `closeAllConnections` is always there on Node 22 (138); the client's `timeoutMs > 0` vs `>= 0`
  (149; 0 is not a valid timeout).
- **ha.js lease and fencing** (21):
  - The readiness probe's timing and its unused return value (225, 226).
  - `return false` → `undefined` in the gate (243).
  - The min-epoch guard for a missing header, which the next check repeats (252).
  - Log-only expressions (346, 369, 377, 390).
  - `hooks.onFenced`, which only `server.js` sets (350); the `noteLease` guard without a witness, which no caller reaches
    (387).
  - The "lease lost" log and alert after a held lease (393, 394). This needs a witness that answers and then stops;
    `ha-witness.test.js` covers the 503 it causes, not the alert.
  - `promote()` while a promotion is running, its audit fields and its hooks (404, 413, 415, 416, 422). These are tested
    through a running server, not line by line.
- **sync-merge.js** (54 of the sample of 200): the page-body merge internals (`mergePageBodies` and `pageUnits`, 517-576),
  the record-merge tie-breaks between two copies whose JSON is equal (245, 248, 255, 283-290, 304, 490), the validator's
  depth and size limits that `safe-json.test.js` tests with other inputs (601-680), and several `||` ↔ `&&` changes on
  guards for malformed input that earlier checks already removed (200, 206, 427, 428, 738-742). They are not all
  equivalent. The page merge in particular is tested end to end (`crdt-converge`, `edit-merge`) more than line by line,
  and is the next place to add tests.

## Writing a test

The pages above describe each harness in detail; this is the short path for a new test.

- **Pick the harness by what you check.** Pure code (a parser, a merge rule, a `app/lib` module): a Node unit test,
  `app/test/<name>.test.js`. Something a user sees or does in the page: a smoke suite, `app/test/<name>.smoke.js`, on
  `smoke-lib.js` (`const { T, run } = suite("name")`) with the shared helpers in `app/test/*-lib.js`. The sync server:
  `server/test/<name>.test.js` on `node:test`, starting the server with `server/test/helpers.js` (`startApp`). Tooling:
  `scripts/<name>.test.js` on `node:test`.
- **Name and number the checks.** Every check has an id that stays put, a short prefix of the suite plus a number
  (`XO-01`, `SIX-02`). The file header lists each id with one line on what it proves; `docs/TESTMAP.md` is generated from
  those headers (`node scripts/testmap.js`), and `docs/SECURITY-MODEL.md` and source comments cite the ids. Never reuse or
  renumber an id.
- **Header.** Say what is tested, which files it covers, its ids and how to run it: `Run: node app/test/<name>.smoke.js`
  (from the repository root), plus `ONLY=<id>` when the suite supports it.
- **Wait for conditions, never for time.** Use the waits of `app/test/wait-lib.js` (re-exported by `browser-lib.js`):
  `until`, `value`, `poll`, `settle`, `lazyIdle`. A new fixed sleep raises the sleep count, which may only fall.
- **No network, no real secrets.** Smoke cases block every outside host; fakes under `app/test/fixtures/` and
  `server/test/fakes/` stand in for outside services. Test secrets are visibly fake.
- **Run one suite:** `node app/test/<name>.smoke.js`, or `node scripts/run-tests.js --match='^<name>\.'`. **One case:**
  `ONLY=<id> node app/test/<name>.smoke.js`. Server: `cd server && node --test test/<name>.test.js`
  (`--test-name-pattern=<id>` for one case).
- **A bug fix brings its regression test**, which fails without the fix.

## Screenshots

A smoke suite saves a screenshot through `saveShot(page, name)` from `app/test/browser-lib.js`, and only when `SHOTS`
is set: `SHOTS=1` writes to `trellis-shots` in the temporary folder, `SHOTS=<dir>` to that folder. A normal run writes
no file, and nothing lands in `app/test/` (BRL-14 checks it). A few suites keep their own variable for a folder
(`LF_SHOTS`, `ZK_SHOTS`, `W11S_SHOTS`, `W12U_SHOTS`).

## Pinned outputs

`app/test/extension-order.smoke.js` compares what the user sees with outputs pinned in
`app/test/fixtures/extension-order/<id>.json`: one file per check, `[{check, want}]` in the order the check calls
`same()`. After an intended change, `PRINT=1 node app/test/extension-order.smoke.js` (with `ONLY=XO-nn` for one check)
rewrites the files; review the change in `git diff` before committing it, since these pins hold the order in which
extensions run.

## Typical runs

```sh
# a laptop without Docker, before pushing
node scripts/test-all.js --fast

# after changes to deploy/ (chart, Compose, Terraform), with Docker and Terraform installed
node scripts/test-all.js --only=deploy,containers,k3s,terraform --build-image

# before a release: everything, with a report to attach
node scripts/test-all.js --build-image --json=test-all.json
```
