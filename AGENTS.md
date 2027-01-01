# AGENTS.md

Instructions for coding agents (and people) changing this repository. [CONTRIBUTING.md](CONTRIBUTING.md) is the full
guide; this page is the short list of rules that a change must keep. Security problems go to the private channel in
[SECURITY.md](SECURITY.md), never to a public issue or pull request.

## What the code is

- **The app (`app/`) is classic browser scripts with no bundler.** `app/index.html` loads `js/<feature>/*.js` in order;
  each file is an IIFE or plain top-level code and they share globals. No ES modules, no `import`, no build step to run
  it (open `app/index.html` or serve the folder). Extension points (`Hooks`, `Pipes`, `Layers`, registries, `Lazy`
  groups) are described in [app/CONTRACT.md](app/CONTRACT.md) and [app/UI-CONTRACT.md](app/UI-CONTRACT.md): use one;
  never reassign another file's functions.
- **`app/lib/` is generated** from the ES modules in `app/src/lib/` (`node scripts/esm-lib.js`). Edit `app/src/lib/`.
- **The sync server (`server/`) uses Node.js built-ins and a short, named list of npm packages**
  (`scripts/server-deps.test.js` holds the list and the reason for each; today `jose`, loaded only by
  `server/src/jws.js`). Exact versions, hashes in `server/package-lock.json`, no install scripts, and the root
  package pins the same versions. A new package needs the maintainer's agreement and a row in that test; CI fails
  otherwise. Node 24 or later (`.nvmrc`).
- **`server/vendor/` is generated** from `app/lib/` and app scripts (`cd server && node scripts/vendor.js ../app`).
- Desktop is Tauri v2 (`desktop/`, Rust); mobile is Capacitor (`mobile/`).

## The clean-room rule

Trellis reimplements behaviour that other tools document; it contains no code from them. Read user documentation and
public behaviour, never the source of Plane, Mindwtr, Vikunja, AppFlowy, AFFiNE, Anytype, Zettlr or any other tool whose
licence is incompatible with MIT. Describe borrowed behaviour in your own words in the test and the commit. Code adapted
from permissively licensed projects needs a marked block naming the original and a row in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Details: CONTRIBUTING.md "The clean-room rule".

## Tests

| What | Command |
|---|---|
| Sync server | `cd server && node --test test/*.test.js` |
| App unit tests | `node scripts/run-tests.js --unit` (one suite: `node app/test/<name>.test.js`) |
| App smoke tests (Playwright, slow) | `node scripts/run-tests.js --smoke` (needs `npx playwright install chromium`) |
| Build, version, SBOM, notices | `node scripts/build-web.test.js` |
| Tooling and repository files | `node --test scripts/*.test.js` (minus `build-web` and `typecheck`, which run on their own) |
| Deploy files (Compose, Helm, Dockerfile) | `node --test deploy/test/*.test.js` |
| Type check (per-file ratchet) | `npm run typecheck` |
| Lint the tooling (`scripts/`, `server/scripts/`; ESLint recommended) | `npm run lint:tools` |
| Every tier this machine can run | `npm run test:all-tiers` (`-- --fast` leaves out the slow ones) |

Generated files and ratchets CI checks; run them before a pull request. `npm run gen` rewrites every generated file in
dependency order (app/lib, server/vendor, locales, the preload block, CODEMAP, the env table, TESTMAP) and `npm run
gen:check` runs all their checks plus the version check (`scripts/gen.js`; deploy/k8s is left out, it needs Helm):

```bash
npm run gen:check                      # every generator's check at once (the next five lines and more)
node scripts/codemap.js --check        # docs/CODEMAP.md
node scripts/testmap.js --check        # docs/TESTMAP.md (every test file, its header's first sentence, its ids)
node scripts/env-reference.js --check  # the environment table in docs/OPERATIONS.md
node scripts/version.js --check        # one version in every file that carries one
node scripts/i18n-embed.js --check && node scripts/preload-sync.js --check
node app/test/arch.test.js && node app/test/dups.test.js && node app/test/comments.test.js
```

Functions stay small: a new function has at most 20 decision paths (`scripts/complexity.js`), and the ones above that from
before the rule may only shrink. For a list of routes use a table (`server/src/route-table.js`) with one handler per row.

Every bug fix comes with a regression test that fails without the fix. Use `TMPDIR` on a fast disk for the server suite
if `/tmp` is small.

## Where the security-sensitive code lives

| Area | Files |
|---|---|
| Sign-in, tokens, scopes, throttling | `server/src/security.js`, `server/src/devices.js` (pairing steps in `server/src/pair-steps.js`), `server/src/transport-sec.js`, `server/src/accounts.js`, `server/src/account-routes.js` (who may use each route) and `server/src/account-challenge.js`, `server/src/admin.js` and `server/src/admin/` (who may use each route: `routes.js`), `server/src/oidc.js` and `server/src/oidc-core.js`, `server/src/webauthn.js`, `server/src/auth.js` (`authenticate`, `checkScope`), `server/src/request-stages.js` and `server/src/v1.js` (the order of the checks in `route` and `v1`), `server/src/request-pipeline.js`, `server/src/handlers/secrets.js` (API tokens, phrase sign-in, secret URLs), `server/src/handlers/services.js` (the device routes and their key proof) |
| Request gate (every route declared) | `server/src/inbound.js`, `server/src/inbound-routes.js`, `server/src/route-handlers.js` (the handler of each gate entry), `server/src/cluster/control-api.js` (the cluster's control routes) |
| Who reads a library, and cutting it off | `server/src/access-watch.js`, `server/src/decoy.js`, `server/src/handlers/access.js`, `app/js/sync/access-ui.js`, `app/js/platform/desktop-images.js`, `app/js/security/host-lock.js` |
| Shared spaces and roles | `server/src/space-authz.js`, `server/src/space-e2e.js`, `server/src/spaces.js` |
| MCP connector (scopes per tool, audit) | `server/src/mcp.js`; the local helper `server/src/mcp-stdio.js` |
| Outgoing requests (SSRF) | `server/src/safe-fetch.js`, `server/src/fetch-profiles.js` (every allow-list and limit) |
| Credentials at rest | `server/src/sealed-secrets.js` (integration credentials), `server/src/store.js` (hashed secrets) |
| State files and audit log | `server/src/store.js`, `server/src/durable-file.js`, `server/src/ns-state.js` (integration state files), `server/src/audit-log.js`, `server/src/backup.js` |
| Merge and sync | `app/src/lib/sync-merge.js`, `app/src/lib/sync-delta.js`, `app/src/lib/crdt-fields.js`, `server/src/merge.js`, `server/src/delta.js`, `server/src/delta-request.js`, `server/src/handlers/sync.js` (the /v1 sync routes) |
| App cryptography | `app/src/lib/atrest.js`, `app/src/lib/applock.js`, `app/src/lib/kdf.js`, `app/src/lib/device-auth.js`, `app/src/lib/roster.js`, `app/js/security/`, `app/js/sync/e2e-setup.js` |
| Signed file and command bookmarks (desktop) | `desktop/src-tauri/src/signed_marks.rs`, `desktop/src-tauri/src/local_open.rs` |
| Rendering untrusted text | `app/js/security/sanitizer.js` and the DOMPurify pin in `scripts/build-web.js` |

The threat model and the guarantees a change must keep are in [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md).
`.github/CODEOWNERS` names the paths that need the maintainer's review.

## Do not touch (without being asked)

- **Persisted names.** Storage keys, settings keys, sync and record fields, state-file names and fields, plug-in API
  names, i18n keys, `data-act` names and URL actions never change. Add a new field; never rename one.
- **Generated files:** `app/lib/`, `server/vendor/`, `docs/CODEMAP.md`, `docs/TESTMAP.md`, the env block in `docs/OPERATIONS.md`,
  `app/locales/*.js`, `app/js/core/version.js`, `deploy/k8s/` (rendered from the Helm chart). Change the source and run
  its generator (`npm run gen` runs them all but the Helm render).
- **Pinned libraries:** versions and SHA-384 values in `scripts/build-web.js` `VENDOR` and the `<script>` tags of
  `app/index.html`; base-image digests in `server/Dockerfile` and the Compose files.
- **Ratchet baselines** (`app/test/*-baseline.json`, `app/types/tsc-baseline.json`, `scripts/coverage-baseline.json`,
  `scripts/complexity-baseline.json`,
  `server/test/sync-io-baseline.json`):
  lower them when a number falls; never raise one to make a change pass.
- **Validation, limits and the order of checks** on the server (body sizes, rate limits, the inbound gate, origin checks,
  the refusal to serve encrypted libraries): never loosen them.
- **`.github/workflows/`**: changes need the maintainer's review (CODEOWNERS).
- Secrets never go into logs, audit records, error messages or test fixtures that look real.

## Start-up budget

The app's start-up code weight (index.html without its generated preload block and start-up script tags, plus the token
bytes of every start-up `js/` and `lib/` script: the length of its code tokens, so comments, indentation and line breaks
are free) has a hard limit in `app/test/startup-baseline.json` (`codeWeightLimit` = `codeWeight` + `headroom`), checked
by `app/test/startup.test.js`; the start-up request count and the PWA precache count may only fall. Both counts are
taken on the bundled build (`scripts/bundle.js` joins consecutive start-up files), so splitting a start-up file by
responsibility is free, but a new feature still loads through a `Lazy` group, not as new start-up code; new English strings that only lazy code uses go to
`app/locales/lazy.json`. The timing budgets are in `app/test/perf-budget.json` (`node scripts/perf.js`).

## Writing

Plain wording in code comments, docs and commit messages: what changed and why, the tests that cover it. This is a
public repository: no personal data, no internal names, no tokens. Every new file gets a header saying what it is, what
loads it and which tests cover it. Small commits, one concern each.
