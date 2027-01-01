# scripts/

Build, code generation, ratchets and test runners for the whole repository. Node built-ins only unless a row says
otherwise. `npm run gen` runs every generator in dependency order and `npm run gen:check` checks them all
(`scripts/gen.js`). `scripts/index.test.js` checks that every file at the top of this folder has a row here and that
every row names a file that exists.

Kinds: **build** (makes something shipped), **generate** (writes a committed file; has `--check`), **check** (a ratchet
or a lint), **runner** (runs tests or benchmarks), **library** (used by other scripts), **deploy** (deployment files),
**test** (tests of the scripts themselves; `node --test scripts/*.test.js`), **data** (a baseline or table a script reads).

| File | Kind | What it does | Run | Called by |
|---|---|---|---|---|
| `arch-metrics.js` | check | Architecture metrics of `app/js` (overrides, wrappers, `typeof` guards) and their baseline | `npm run arch`; `--write-baseline` lowers it | `app/test/arch.test.js`, `codemap.js` |
| `build-web.js` | build | The web, PWA, desktop and mobile builds (HTML assembly, vendored libraries, service worker, icons) | `npm run build:web`, `node scripts/build-web.js <target>` | CI, `pages.yml`, `release.yml`, `container.yml` |
| `build-web.test.js` | test | Tests of the build (runs on its own: slow) | `node scripts/build-web.test.js` | CI |
| `bundle-baseline.json` | data | Start-up ratchet of the bundled build | | `bundle.test.js` |
| `bundle.js` | build | Bundles the build's start-up scripts | through `build-web.js` | `build-web.js` |
| `bundle.test.js` | test | Tests of the bundler and its budget (BND-xx) | `node --test scripts/bundle.test.js` | CI |
| `ci-policy.test.js` | test | Repository and CI policy read from the files (CIP-xx) | `node --test scripts/ci-policy.test.js` | `test-all.js` |
| `codemap-areas.json` | data | Feature area of every app script, for the code map | | `codemap.js` |
| `codemap.js` | generate | `docs/CODEMAP.md` | `node scripts/codemap.js [--check]` | `gen.js`, CI |
| `comment-metrics.js` | check | Comment-coverage ratchet of `app/js` | through the test | `app/test/comments.test.js` |
| `contract-check.js` | check | Checks of `app/CONTRACT.md` | through the test | `app/test/contract.test.js` |
| `complexity-baseline.json` | data | Per file: how many functions have more than 20 paths, and the largest | | `complexity.js` |
| `complexity.js` | check | Ways through each function, and the ratchet that keeps functions small | `node scripts/complexity.js`; `--write-baseline` lowers it | `complexity.test.js` |
| `complexity.test.js` | test | No function grows beyond the baseline (CPX-xx) | `node --test scripts/complexity.test.js` | CI |
| `coverage-baseline.json` | data | Coverage floors per folder and named file | | `coverage.js` |
| `coverage.js` | check | Code coverage with a ratchet | `node scripts/coverage.js [--check\|--write-baseline]` | CI |
| `coverage.test.js` | test | Tests of the coverage tool | `node --test scripts/coverage.test.js` | CI |
| `doc-anchors.test.js` | test | Links to headings in `docs/SECURITY-MODEL.md` resolve, from inside it and from other Markdown files (DA-xx) | `node --test scripts/doc-anchors.test.js` | CI |
| `docs-index.test.js` | test | `docs/README.md` lists every file under `docs/` with a status (DIX-xx) | `node --test scripts/docs-index.test.js` | CI |
| `dup-metrics.js` | check | Duplicate-function ratchet of `app/js` | through the test | `app/test/dups.test.js` |
| `env-reference.js` | generate | The environment table in `docs/OPERATIONS.md` | `node scripts/env-reference.js [--check]` | `gen.js` |
| `esm-lib.js` | generate | `app/lib/` from the ES modules in `app/src/lib/` | `node scripts/esm-lib.js [--check]` | `gen.js`, CI |
| `esm-lib.test.js` | test | Every generated `app/lib` file matches its module | `node --test scripts/esm-lib.test.js` | CI |
| `fn-scan.js` | library | Shared parse for the duplicate and comment ratchets | | `dup-metrics.js`, `comment-metrics.js` |
| `gen.js` | runner | Every generator in order, or every check | `npm run gen`, `npm run gen:check` | contributors, CI |
| `gen.test.js` | test | Tests of `gen.js` (GEN-xx) | `node --test scripts/gen.test.js` | CI |
| `grafana-dashboards.js` | deploy | The Grafana dashboards under `deploy/` | `node scripts/grafana-dashboards.js [--check]` | CI |
| `helm-toyaml.js` | library | Helm's `toYaml` for the rendered rules | | `k8s-render.js` |
| `lib-bundle.js` | generator | The third-party libraries npm ships as many files, one classic script each: `app/lib/hpke.js` (`@hpke/core`, `@hpke/common`) and `app/lib/yjs.js` (`yjs`, `lib0`) | `node scripts/lib-bundle.js [--check]` | `gen.js`, CI |
| `lib-bundle.test.js` | test | Tests of the bundled libraries, HPKE and Yjs (HPB-xx) | `node --test scripts/lib-bundle.test.js` | CI |
| `i18n-embed.js` | generate | `app/locales/*.js` from the JSON catalogues | `node scripts/i18n-embed.js [--check]` | `gen.js`, `build-web.js` |
| `i18n-sweep.js` | check | Moves strings only lazy code shows out of the start-up catalogue | `node scripts/i18n-sweep.js` | `app/test/i18n-sweep.test.js` |
| `index.test.js` | test | This index lists every file here, and only files that exist (SIX-xx) | `node --test scripts/index.test.js` | CI |
| `k8s-render.js` | deploy | Renders the Helm chart into `deploy/k8s/` (needs Helm) | `node scripts/k8s-render.js [--check]` | CI deploy job |
| `k8s-schemas.js` | deploy | Vendors the Kubernetes schemas the deploy tests use | `node scripts/k8s-schemas.js [--check]` | CI |
| `lint-tools.test.js` | test | ESLint over the tooling and the unreachable-code lints (LNT-xx) | `npm run lint:tools` | CI |
| `mutate.js` | runner | Mutation testing | `node scripts/mutate.js` | `mutation.yml` |
| `mutate.test.js` | test | Tests of the mutation tester | `node --test scripts/mutate.test.js` | CI |
| `perf.js` | runner | Performance benchmark against the real server | `npm run perf` | `perf.yml` |
| `preload-sync.js` | generate | The preload block of `app/index.html` | `node scripts/preload-sync.js [--check]` | `gen.js`, `build-web.js` |
| `prop.test.js` | test | Tests of the property and model-check harness in `prop/` | `node --test scripts/prop.test.js` | CI |
| `README.md` | data | This index | | `index.test.js` |
| `repo-meta.test.js` | test | Repository catalogue and disclosure files (RM-xx) | `node --test scripts/repo-meta.test.js` | CI |
| `retry-lib.js` | library | The retry rule and known-flaky list of `run-tests.js` | | `run-tests.js` |
| `retry-lib.test.js` | test | Tests of the retry rule | `node --test scripts/retry-lib.test.js` | CI |
| `run-tests.js` | runner | App unit and smoke suites | `node scripts/run-tests.js --unit\|--smoke` | CI, `test-all.js` |
| `sbom.js` | build | CycloneDX software bill of materials | `npm run sbom` | `release.yml`, CI |
| `server-deps.test.js` | test | The server's npm packages: a named, pinned list (SDEP-xx) | `node --test scripts/server-deps.test.js` | CI |
| `startup-metrics.js` | library | Start-up weight measures | | `codemap.js`, `app/test/startup.test.js` |
| `strip-comments.js` | library | Token-safe comment stripper | | `build-web.js`, `bundle.js`, `esm-lib.js` |
| `test-all.js` | runner | Every test tier this machine can run | `npm run test:all-tiers` | CI |
| `testmap.js` | generate | `docs/TESTMAP.md` | `node scripts/testmap.js [--check]` | `gen.js` |
| `testmap.test.js` | test | Tests of the test map (TMAP-xx) | `node --test scripts/testmap.test.js` | CI |
| `tf-check.sh` | deploy | Validates the Terraform modules | `scripts/tf-check.sh` | CI, `test-all.js` |
| `typecheck.js` | check | Type check with a per-file ratchet | `npm run typecheck` | CI |
| `typecheck.test.js` | test | Tests of the type-check ratchet (runs on its own) | `node scripts/typecheck.test.js` | CI |
| `version.js` | generate | One version in every file that carries one | `node scripts/version.js [set <v>\|--check]` | `gen.js`, `release.yml` |
| `version.test.js` | test | Tests of the version targets (VER-xx) | `node --test scripts/version.test.js` | CI |
| `visual-lib.js` | library | PNG codec and pixel diff for the visual check | | `visual.js` |
| `visual-views.js` | library | The views the visual check renders | | `visual.js` |
| `visual.js` | runner | Visual regression check | `node scripts/visual.js` | CI |
| `visual.test.js` | test | Tests of the visual check's pure parts | `node --test scripts/visual.test.js` | CI |
| `web-manifest.js` | build | File manifest of a build, and a check of a running server against it | `node scripts/web-manifest.js` | `release.yml` |
| `web-manifest.test.js` | test | Tests of the file manifest (WMF-xx) | `node --test scripts/web-manifest.test.js` | CI |

Folders: `fuzz/` (fuzz corpus and runner), `loadtest/` (server load test and benchmark), `prop/` (property-based and
model-based test harness). More tooling lives next to what it serves: `server/scripts/vendor.js` (the server's copy of
app code), `mobile/scripts/setup-native.js`, `desktop/src-tauri/testdata/regenerate.js`.
