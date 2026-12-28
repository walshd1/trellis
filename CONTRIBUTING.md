# Contributing to Trellis

Thanks for helping. This page covers how to set up, test and send a change. By taking part you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md). Security problems go to the private channel in [SECURITY.md](SECURITY.md), never to a
public issue.

## Set up

- Node.js 24 or newer (`.nvmrc` names it). `npm ci` at the repository root installs the test and build tooling (Playwright, TypeScript) and the
  browser libraries the builds vendor.
- The web app in `app/` has no build step: open `app/index.html`, or serve the folder.
- The sync server in `server/` uses Node.js built-ins and a short, named list of npm packages (see "Dependencies of
  the server" below): `cd server && npm ci && npm start`. The root `npm ci` installs the same versions, so the tests
  and the smokes run the server from the checkout without a second install.
- Desktop (`desktop/`, Tauri v2) needs Rust; mobile (`mobile/`, Capacitor) needs Android Studio or Xcode. See
  [docs/native.md](docs/native.md).

## Run the tests

| What | Command |
|---|---|
| Every test tier this machine can run, with a summary ([docs/testing.md](docs/testing.md)) | `npm run test:all-tiers` (`-- --fast` to leave out the slow ones) |
| Everything (unit + Playwright smoke suites, slow) | `npm test` |
| Unit tests only (fast) | `npm run test:unit` |
| One suite | `node app/test/<name>.test.js` or `node app/test/<name>.smoke.js` |
| Suites matching a pattern | `node scripts/run-tests.js --match='^docs-'` |
| Build scripts, version, SBOM, notices | `node scripts/build-web.test.js` |
| Sync server | `cd server && node --test test/*.test.js` |
| Type check: every app script, per-file ratchet, strict tier at zero ([docs/testing.md](docs/testing.md#type-check)) | `npm run typecheck` (`node scripts/typecheck.js --update` after fixing errors) |
| Desktop Rust code | `cd desktop/src-tauri && cargo test --lib` |

The smoke suites need Chromium: `npx playwright install chromium` once. Suites that serve the page through the sync server
refuse a checkout inside a hidden folder (a path containing `/.something/`); run them from a normal path.

Before you open a pull request, also run the generated-file and ratchet checks that CI runs:

```bash
npm run gen:check                      # every generated file below is current, and one version everywhere
node app/test/arch.test.js && node app/test/dups.test.js && node app/test/comments.test.js
```

### Generated files

The app runs without a build step, so these files are generated and committed. Change the source, then run `npm run gen`
(it runs every generator in dependency order, `scripts/gen.js`). On a merge conflict in one of them, take either side
and run `npm run gen`. `.gitattributes` marks them `linguist-generated`, so review views fold them.

| File | Source | Generator |
|---|---|---|
| `app/lib/*.js` | `app/src/lib/*.js` | `node scripts/esm-lib.js` |
| `server/vendor/*` | `app/lib/` and some app scripts | `cd server && node scripts/vendor.js ../app` |
| `app/locales/*.js`, the English block of `app/index.html` | `app/locales/*.json` | `node scripts/i18n-embed.js` |
| The preload block of `app/index.html` | its `<script>` tags | `node scripts/preload-sync.js` |
| `docs/CODEMAP.md` | the app scripts, `scripts/codemap-areas.json` | `node scripts/codemap.js` |
| The environment table in `docs/OPERATIONS.md` | the server's settings | `node scripts/env-reference.js` |
| `docs/TESTMAP.md` | every test file's header | `node scripts/testmap.js` |
| `docs/api/openapi.json` | `server/src/int-api-openapi.js` | `node server/src/int-api-openapi.js --write` |
| `deploy/k8s/*/trellis.yaml` | the Helm chart, `deploy/k8s/values-*.yaml` | `node scripts/k8s-render.js` (needs Helm or Docker; not in `npm run gen`) |
| `deploy/test/schemas/*.json` | Kubernetes API schemas | `node scripts/k8s-schemas.js` (fetches them; not in `npm run gen`) |

## How the code is organised

- [app/CONTRACT.md](app/CONTRACT.md) and [app/UI-CONTRACT.md](app/UI-CONTRACT.md): extension points (`Hooks`, `Pipes`,
  `Layers`, registries), lazy groups and shared helpers. Use an extension point; never reassign another file's functions
  (the architecture ratchet counts wrappers and only lets the number fall).
- [docs/CODEMAP.md](docs/CODEMAP.md): every script, its feature folder and its tests.
- [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md): the guarantees a change must keep.
- New interface strings go through i18n in one form: a helper for the file's key prefix, `const IT = LXP("area.")`, then
  `esc(IT("key", "English text"))`. The English must equal the key's text in `app/locales/en.json` (checked by
  `app/test/i18n-literals.test.js`); add the key to every `app/locales/<code>.json`, or list it in
  `app/locales/pending.json` until it is translated, and run `node scripts/i18n-embed.js`. Strings only lazy code uses go
  to `app/locales/lazy.json`. Do not add `I7s("English")` calls or bare English in markup.
- Every function of 160 bytes or more gets a doc comment; every new file gets a header saying what it is, what loads it and
  which tests cover it.

## Dependencies of the server

The server started with none and keeps as few as it can. A package earns its place only where it replaces code that
parses or checks input an attacker controls and that a well-tested, widely used implementation does better than ours:
today that is `jose` for compact JWS (identity-provider tokens, client assertions, VAPID), loaded by `server/src/jws.js`
and by no other file. The ciphers, hashes, signatures and key exchange themselves stay Node's own (`node:crypto`).

Rules a change must keep (`scripts/server-deps.test.js` checks them):

- the package is named in that test with its reason, has no packages of its own, and is MIT or similarly licensed (a row
  in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md));
- one exact version in `server/package.json`, its hash in `server/package-lock.json`, the same version in the root
  `package.json` and lockfile; installs run with `--ignore-scripts`;
- one file of `server/src/` loads it, and the command-line client (`src/cli.js`) and the MCP helper
  (`src/mcp-stdio.js`) run without it;
- `npm audit` for the server fails CI at moderate severity or higher.

## The clean-room rule

Trellis reimplements *behaviour* that other tools document; it contains no code from them. When you work on a feature that
another product has:

- **Do** read that product's user documentation, help pages, screenshots and public behaviour, and describe the behaviour in
  your own words in the test and the commit.
- **Do not** read, copy or translate the source code of Plane, Mindwtr, Vikunja, AppFlowy, AFFiNE, Anytype or Zettlr (all
  under copyleft licences), or of any other tool whose licence is incompatible with MIT. If you have read such code for the
  feature you are building, say so in the pull request and let someone else write it.
- Code adapted from permissively licensed projects (for example Super Productivity, MIT) is allowed only with a marked block
  in the source naming the original path, and an entry in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- A new runtime library needs a licence compatible with MIT, an exact version pin with a SHA-384 in `scripts/build-web.js`
  `VENDOR`, and a row in THIRD_PARTY_NOTICES.md (`node scripts/build-web.test.js` checks both).

## Commits and pull requests

- **Small pull requests.** One fix or one feature per pull request; split refactors from behaviour changes. A reviewer should
  be able to read the diff in one sitting.
- **Every bug fix comes with a regression test** that fails without the fix, in the existing suite of that area.
- **Commit messages:** a short summary line in the imperative or as a noun phrase (`Fix reminder at planned time`,
  `build: one version for every deliverable`), an optional `area:` prefix (`build:`, `server:`, `docs:`, `ci:`, `deps:`),
  a blank line, then what changed and why, and the tests that cover it.
- Don't commit build output or local files: `node_modules`, `dist/`, `app/vendor/`, screenshots, logs or `.env` files.
  The generated files above are the exception: they are committed, refreshed with `npm run gen`.
- Fill in the pull request template; CI must pass (see [.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Releases

Maintainers cut releases as described in [docs/RELEASING.md](docs/RELEASING.md); user-visible changes go into
[CHANGELOG.md](CHANGELOG.md) under "Unreleased" in the pull request that makes them.
