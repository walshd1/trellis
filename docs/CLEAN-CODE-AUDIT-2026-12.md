# Clean code audit, open items (December 2026)

Date: 2026-12-19. Commit audited: `70b0ce6` (feat/sync-and-native). This document is the plan for the clean code audit
items that are still open. It replaces the audit report of 2026-12-15, which was kept outside the repository and lost;
the items closed since then are recorded in CHANGELOG.md under their ids. No code was changed for this audit. It was
redone by reading the code and tests; nothing was run except `node scripts/run-tests.js --smoke --sleeps`, which
only counts sleeps.

Each item lists what was checked, what was found (with `file:line` at the audited commit) and an ordered list of steps.
Each step is meant to be one commit with the tests it names. The project rules still apply to every step: persisted
names never change, validation and limits are never loosened, the server keeps zero npm dependencies, the start-up
code weight stays under its limit, and `.github/workflows/` changes need the maintainer's review.

## Contents

| Section | Items |
|---|---|
| [Defects found during this audit](#defects-found-during-this-audit) | Five concrete problems, all fixed (D1–D5) |
| [A7. Security state machines](#a7-security-state-machines) | A7 |
| [A11. Names that record history](#a11-names-that-record-history) | A11 |
| [A15. Pure logic in browser-only files](#a15-pure-logic-in-browser-only-files) | A15, CORE-12, FEB-15 |
| [Server add-ons](#server-add-ons) | EXT-13, EXT-15, EXT-17 step 2, EXT-18 |
| [Tooling and documents](#tooling-and-documents) | TOOL-04, TOOL-05 step 2, TOOL-09, TOOL-10 |
| [Tests and CI](#tests-and-ci) | TST-01, TST-11 |
| [Long functions](#long-functions) | FN-01 to FN-05 |
| [Review after the split](#review-after-the-split) | UB-01 to UB-09 |
| [Start-up minimum](#start-up-minimum) | What start-up still loads that only Settings or a click needs |
| [Waiting on the owner](#waiting-on-the-owner) | EXT-10, Q9, the release tag, the macOS job |

## Defects found during this audit

These were confirmed by reading the code at the audited commit. Each needs a regression test that fails without the fix.

**All five are fixed** (2026-12-19), each in its own commit with a regression test that was seen to fail without the
fix: D1 PA-18 (`ce480bc`), D2 PRF-04 (`e26e27f`), D3 W13I-16 (`ede4679`), D4 EM-06 (`b759496`), D5 PB-11 and the
extended FP-01 (`955d3c2`). The table keeps the findings as they were found.

| # | Where | Problem | Fix and test |
|---|---|---|---|
| D1 | `server/test/accounts.test.js:213` (PA-18) | The wrong-origin passkey sign-in reuses the challenge `so`, which the successful sign-in at line 210 already spent. The request is refused for the spent challenge, so the origin check is never reached over HTTP. | Use a fresh challenge and assert the refusal reason; add cases for a replayed and a wrong-purpose challenge, an unknown user, another account's credential and an expired challenge. |
| D2 | `server/src/devices.js:416` | The approver's `deny` step has no state guard: it is accepted in every state, including `approved` and `completing`. Every other step checks `r.state` first. | Decide which states may be denied (likely all before `completing`), add the guard, and add PRF-04: deny in each state. |
| D3 | `server/src/imap-watch.js:57` `mailToTask` (and `headerOnlyTask`) | Mail read over IMAP keeps control characters. The webhook path (`email-in.js:200` `emailToTask`) drops them, following the input gate's `CTRL_TEXT` rule (`inbound.js:44`); `trellis.js:166` `createTask` does not clean them either. | Share `emailToTask`'s cleaning; test W13I-16: a message with U+0001 and U+007F gives a clean task. |
| D4 | `server/src/smtp.js:140` and its TLS paths | SMTP sets no `minVersion`; IMAP (`imap-watch.js:209`), Kafka and AMQP require TLS 1.2. | Add `minVersion: "TLSv1.2"` on both SMTP TLS paths, keeping the explicit opt-out; tests EM-06 (TLS 1.1 refused) and EM-07 (port 465 against a local TLS fake). |
| D5 | `server/src/billing-stripe.js:19-20,50` | The Stripe client calls `node:http`/`node:https` directly instead of going through `safe-fetch.js` and a profile in `fetch-profiles.js`. FP-01 only looks for `createSafeFetch(`, so it does not notice. | Add a `stripe` fetch profile (no redirects, 20 s, 1 MB, loopback allowed only for the fake) and route the client through it; extend FP-01 to fail on `http.request`/`https.request` in `server/src` outside a short named list. |

## A7. Security state machines

**Checked:** the flows in `app/js/security/`, `app/js/sync/e2e-setup.js`, `app/js/sync/server-trust.js`,
`app/src/lib/{applock,atrest,device-auth,roster}.js`, and on the server `accounts.js`, `devices.js`, `webauthn.js`,
`oidc.js`/`oidc-core.js`, `auth.js` and `handlers/secrets.js`, with a search of the tests for each refusal code or
message. `recovery-phrase.js`, `secrets-and-allowlists.js` and `client-hardening.js` were not read.

**Already in the shape A7 asks for:** `webauthn.js` (one test per error code, WAR-01…14, and WAR-15 checks every code
has one), `server-trust.js` (STR-02…13), `roster.js` (RO-02/03/17), OIDC (every code asserted), device pairing
(PRF-01…03, DV-05/06) and `auth.js` `authenticate`/`checkScope` (AUT-02/05).

**Gaps**

| Flow | Size and shape | Untested refusals |
|---|---|---|
| App lock, `app/js/security/applock.js:31-413` | One ~383-line closure; nine closure `let`s (line 40). The rule "count the attempt, then check" is copied in `unlock` (:101), `confirm` (:117) and `checkCur` (:361). | `pkVerify` (:186-201): wrong `rawId`, wrong type, challenge, origin, RP id hash and signature have no test; only missing user verification does (AR5-11). Passkey and biometric unlocks skip the PIN back-off; no test or note says whether that is intended. The three copies are tested by smoke tests only. |
| At-rest encryption, `app/js/security/atrest.js` | `boot` :216, `enable` :273, `disable` :301 with inline transitions over `enabling / on / disabling`. | The `verify` rollback, a record found under another id, and the API codes `unavailable` and `need_pass`. |
| Account sign-in, `server/src/accounts.js:101-~930` | One ~830-line closure; challenges at :396-440 use the closure Map `usedChallenges`. | Codes `signup_closed`, `bad_email`, `weak_passphrase`, `link_expired`, `bad_passphrase`, `exists`, step-up `locked`, `throttled` (statuses are partly asserted, codes are not); passkey sign-in reasons beyond PA-18 (see D1). |
| E2E setup, `app/js/sync/e2e-setup.js` | Explicit state object; the decision is tested (E2D-03). | Mismatched passphrases; a wrong passphrase when joining. |
| Tokens, `server/src/handlers/secrets.js:23-151` | One ~129-line function; the API-token and MCP branches repeat the same checks (:29-37, :124-132). | Label, scopes, projects, expiry range and format messages (only `recovery_self`, RS-06). |
| OIDC pending state | Small closure Map. | The state time-out message. |

**Ranking (impact × missing tests × size):** app lock passkey; account passkey sign-in and challenges; at-rest
migration; the app lock's count-first rule; account refusal codes; the pairing deny guard (D2); token input checks;
the OIDC time-out.

**Steps**

1. Fix PA-18 and add the missing passkey sign-in refusal cases (D1).
2. Move `pkVerify`'s checks into `app/src/lib/applock.js` as `checkAssertion(...) → "" | "id" | "type" | "challenge" |
   "origin" | "rp_id" | "flags" | "signature"`, with LKU-06…12 signing with a `node:crypto` P-256 key. `lib/applock.js`
   is loaded on demand, so this adds no start-up weight. **Done:** LKU-06…12.
3. Add `begin(rec, now)` and `settle(rec, ok)` to `lib/applock.js` and use them in `unlock`, `confirm` and `checkCur`
   (LKU-13). Decide and document whether passkey and biometric failures count and respect the wait. **Done** as `begin` (LKU-13); today a failed passkey or biometric unlock neither counts nor waits, which is
   written down in `applock.js` and listed under "Waiting on the owner".
4. At rest: `bootPlan(rec)` and `afterUnlock(rec)` in `lib/atrest.js` (ARU-09); a `test.failVerify` hook with smoke
   checks that enable and disable roll back; cases for `need_pass`, `unavailable` and a moved record. **Done:** ARU-09, AR5-13; AR5-13 found
   that a failed turn-on left the sealed database behind (fixed). The moved-record case is AR5-14: another tab turning it
   on freezes an open tab (its edits reach no storage), and turning it off reloads an unlocked tab, which opens plain.
5. Move account challenges to `server/src/account-challenge.js` (`issue`, `parse`, `spend`) with unit tests for tag,
   expiry, purpose, binding, node and double spend. **Done:** ACH-01…05.
6. `server/test/accounts-refusals.test.js`: one case per account refusal code, plus a check that every code thrown in
   `accounts.js` has a test (as WAR-15 does). **Done:** PAR-01…07; it found `passkeys_max` untested.
7. Pairing transitions as a table (`server/src/pair-steps.js`) with a test over every state and step (D2 first). **Done:** PST-01…03.
8. `parseTokenRequest` shared by the API-token and MCP branches, one test per message. **Done** as `parseTokenLimits` (the label and scope messages differ per route, so they stay in each branch): TRQ-01, TRQ-02.
9. The OIDC time-out test (fake clock) and the two e2e-setup smoke checks. **Done:** OPD-01…04 (OIDC); E2S-03 (mismatched passphrases) and E2S-06 (a wrong
   passphrase when joining).

## A11. Names that record history

**Checked:** the file lists of `app/test`, `server/test`, `server/src`, `app/js`, `app/src/lib` and `server/vendor`,
name counts across `app/js`, `app/index.html` and the tests, `app/types/globals.d.ts`, and `docs/RESTRUCTURE-PLAN.md`.
Counts come from regular expressions and are close, not exact.

RESTRUCTURE-PLAN steps 1–4 already moved the round-named app scripts into feature folders. Its §4 (descriptive global
names with frozen aliases in `core/legacy-globals.js`) was never done: the file does not exist.

| Kind | Count | Rename? |
|---|---|---|
| App test files named by round, batch or product (`wave5-ui`, `r10-*`, `w13-*`, `parity2`, `fixes-ui`, `bugs`, …) | 87 of 363 | Yes |
| Server test files with batch prefixes (`g-`, `o-*`, `p-*`, `qa-`…, `w13-`, `wave*`, …) | 83 | Yes; the `*-helpers.js` requires follow |
| `server/src/w10-int.js` (Web Push reminders and action links) | 1 | Yes |
| Vendored output names (`wave5-big.js`, `wave12-sources.js`, `integrations-extra.js`, `tw-export.js`) | 4 | Yes |
| App scripts named after a product or batch (`plane/`, `things-extras`, `render-fixes`, …) | ~25 | Yes, with a CONTRACT.md entry each; last |
| Batch-named globals (`W5B`, `W9P`, `W11Query`, `W12Csl`, `W7Lunar`, `AFA`, `DXK`, …) | ~40 | Behind aliases; `W10I.swInstall` stays (installed service workers call it) |
| Test ids (`W7D-`, `R2A-`, `W13A-`, …) | ~620 ids | No: TESTMAP, CONTRACT.md, SECURITY-MODEL and commits cite them |
| `data-act` names, i18n keys, settings and storage keys, CSS classes | 434 actions, 1,672 keys, 10+ settings, ~390 classes | No: persisted |

About 283 files outside the tests name the history-named test files (CONTRACT.md 694 times, CODEMAP 670, TESTMAP 112).
CODEMAP and TESTMAP are generated, so every rename runs `npm run gen`. Shards are assigned by file index, so renames move
suites between CI shards.

**Steps**

1. A check in `contract.test.js` that every `test/<name>` path named in CONTRACT.md, UI-CONTRACT.md, `docs/*.md` and
   app headers exists (archive files exempt), so a rename cannot leave a stale path. **Done:** CONTRACT-5 (it also reads server and
   tooling scripts and the tests' own headers); the six stale names it found are fixed.
2. `docs/archive/TEST-RENAMES.md`: the old → new map, names taken from each file's TESTMAP sentence. **Done:** 136
   renames; the suites that mix unrelated fixes (82) are listed to be split by feature first. The eleven test files
   without a header got one.
3. Rename app tests in batches of about 15 per feature area with `git mv`; headers and docs follow; ids unchanged. **Done:** the
   68 app renames in five batches; the app suites on the split list remain.
4. The same for server tests, in batches of about 20. **Done:** the 68 server renames in three batches, with the eight
   helpers they load (`ha-helpers`, `cluster-helpers`, `accounts-helpers` and the rest); the server suites on the split
   list remain.
5. Vendored outputs take their source names; old names go on `vendor.js`'s removal list. **Done:** `tw-export.js`,
   `integrations-extra.js`, `wave5-big.js` and `wave12-sources.js` are now `taskwarrior.js`, `sources.js`,
   `issue-sources.js` and `issue-sources-more.js`; GEN-05 holds every output to its source's name, and `gen:check` now
   flags a file in `server/vendor` that `vendor.js` no longer writes.
6. Rename `server/src/w10-int.js`. **Done:** `server/src/push-hooks.js` (`createPushHooks`); its state files keep their
   persisted `w10i` names.
7. RESTRUCTURE-PLAN §4: descriptive globals with the old names as aliases, one area per commit, then a check that
   non-test code uses no alias. **Done:** 27 old names of globals with one owner now point at descriptive names (`RenderPerf`, `Sources`,
   `ImportUI`, `Search`, `LinkTitles`, `InlineRename`, `ServerFeatures` and the rest; CONTRACT.md lists them all), with
   the old names as read-only getters in `js/core/legacy-globals.js`. LG-02 in `legacy-globals.test.js` is the check:
   no non-test code names an old global, comments included (test ids keep their prefix). A savings commit
   (`js/io/import-settings.js` moved to a Lazy group) paid for the new names, so the start-up budget was not raised.
   The merged namespaces that several files fill (`W5B`, `W5BUI`, `W9A`, `W10A`, `W10IUI`, `W11X`, `W12U`, `W13CM`,
   `W13E`) keep their names, as RESTRUCTURE-PLAN's step 4 note says; per-file names for them need each file to own its
   namespace first. `W10I` stays (installed service workers call `W10I.swInstall`). The wave test hooks (`W5U`, `W6D`,
   `VX`, `FixesUI`, …) have no planned names.
8. Product-named app scripts, one by one. **In progress:** `core/render-fixes.js` is `core/render-while-focused.js`,
   `tasks/tracking-extras.js` is `tasks/break-pictures.js`, and `tasks/super-productivity-extras.js` is split into
   `tasks/task-key-actions.js`, `tasks/break-and-done-sounds.js` and `projects/project-complete.js` (same slot; the
   codemap fingerprint shows no change in order), and `tasks/things-extras.js` into `tasks/magic-plus.js`,
   `tasks/when-typed.js`, `settings/things-evening-keys.js`, `projects/project-from-task.js` and
   `settings/adding-and-planning.js`; `tasks/todoist-ticktick-extras.js` is fifteen files, one per feature (the
   smart lists in `views/smart-lists.js`, which still creates `TTX`), and its pages file is
   `views/smart-list-pages.js`; `tasks/sp-vikunja-extras.js` is twenty files, one per feature (`tasks/move-by-hand.js`
   still creates `spvChecklist`), and its pages file is `tasks/spv-pages.js`. These keep their names:
   `settings/things-keys.js` (it extends the persisted `things` key preset), `taskwarrior/` and the integration files
   (`google-*`, `dropbox-files`, `nextcloud`, `outlook-tasks`, `trello-handoff`, `jira-omni`, `obsidian-*`,
   `omniproject`), which name the tool they exchange data
   with. Left: files that hold several features and need splitting before they can take one name: `plane/` (13 files),
   `tasks/cross-tool-extras.js`, `notes/pages-extras.js`, `io/importers-more.js` and `integrations/issue-sources-more.js`.

## A15. Pure logic in browser-only files

Also covers CORE-12 (the strict type tier passes mostly on code that is already small) and FEB-15 (pure cores that the
server verifies).

**Checked:** the three app tsconfigs and `app/src/tsconfig.json`, `app/types/tsc-baseline.json`, `scripts/typecheck.js`,
`scripts/coverage.js` and its baseline, `scripts/esm-lib.js`, `server/scripts/vendor.js`. Coverage was not run, so
per-file coverage of the candidates is not measured.

| Measure | Value |
|---|---|
| `app/js` | 432 files, 98,195 lines |
| `app/src/lib` | 37 files, 9,827 lines (about 9% of `app/js`) |
| Strict type tier | 10 `app/js` files, 3,312 lines (about 3.4%), plus all of `app/src/lib` |
| Checked, not strict | the rest of `app/js`: 851 baseline errors in 205 files; 164 of 177 declarations in `globals.d.ts` are `any` |
| Line coverage (unit and server tests; smoke tests are not measured) | `app/js` 30.42%, `app/lib` 98.36%, `server/src` 94.68%; four `app/js` files have a per-file ratchet |

The server vendors pure cores straight from `app/js` (engine, recur, the parsers, Taskwarrior and source engines), so
they sit outside the strict tier. It also keeps its own copies of app logic: the sync envelope
(`server/src/cli/envelope.js`, from `app/js/sync/sync.js:107-290`), the snapshot merge (`server/src/merge.js:289`
`mergeSnapshotsFallback`, beside the vendored `sync-merge`; tests reach it with `engine: "fallback"`), three iCalendar
readers (`server/src/ical.js`, `platform-pure.js` `parseICS`, `lib/ics-expand.js`) and four private-host checks
(`platform-pure.js:30`, `sync/server-on-web.js:27`, `server/src/transport-sec.js:56`, `server/src/cluster/net.js:48`).

**Best candidates to move into `app/src/lib`**

| # | Code | Lines | Tests that reach it now |
|---|---|---|---|
| 1 | `app/js/core/recur.js` `Recur` (vendored) | 533 | recur, parse, plan-engine, importers and more |
| 2 | `app/js/sync/sync.js:107-290` envelope and keyring (re-implemented on the server) | ~180 | envelope4, server cli-encrypted |
| 3 | `app/js/platform/platform-pure.js:20-261` (22 type errors) | 263 | inbound-coverage, d-integrations |
| 4 | `app/js/io/importers.js` `Importers` | 1,133 | importers, io-extra |
| 5 | `app/js/taskwarrior/tw-format.js` (vendored) | 293 | the Taskwarrior suites |
| 6 | `app/js/plane/plane.js:1-258` | 258 | ui-plane, area-split |
| 7 | `app/js/io/zip.js` | 194 | zip, io-extra |
| 8 | `app/js/notes/search-query.js` | 252 | wave11-search, search-rank |
| 9 | `app/js/notes/csl.js` and `citations-core.js` | 653 | wave12-notes, wave11-search |
| 10 | `app/js/review/agenda-core.js` | 221 | agenda-core |

**Steps** (each move keeps the page global and `module.exports`, and runs `npm run gen`)

1. Per-file coverage baselines for the ten files, with no code change, so the moves cannot lose coverage silently.
2. Move `Recur` to `app/src/lib/recur.js`; `vendor.js` takes it from `lib/`; fix the strict errors with tests.
3. Extract `app/src/lib/sync-envelope.js` from `sync.js`; the server vendors it and drops `cli/envelope.js`; a
   cross-test that the app encrypts and the server CLI decrypts.
4. Decide whether the server keeps `mergeSnapshotsFallback`; if `sync-merge` is always vendored, remove it and the
   tests that select it.
5. Move `platform-pure.js` to `lib/`, point its ICS reader at `lib/ics-expand.js`, and keep one private-host check in
   `lib/` with a table test.
6. Then zip, search-query, csl with citations-core, tw-format, plane part 1 and agenda-core, one per commit.
7. After each move, update the type and coverage baselines (lowering only) and add a check that the moved path stays
   out of `app/js`.

## Server add-ons

**Checked:** `server/src` (mail, sync engines, bus, billing), `server/test`, the fuzz targets in `scripts/fuzz/targets`,
and the conflict lines of the vendored `sources-cal.js`. Not read in depth: most vendored engines, `int-gws.js`,
`webdav-proxy.js`, `amqp.js`, `kafka.js`, the admin page's billing tab.

### EXT-13. Mail protocol clients

| Part | File | Lines | Shape |
|---|---|---|---|
| SMTP | `smtp.js` | 144 | One module: `replyReader` (:41), `sendMail` (:74-129) |
| IMAP | `imap-watch.js` | 502 | A `Conn` reader (:85-196) and one 276-line closure `createImapWatch` (:226-501) holding connect, commands, routes, state, sealing and the scheduler |
| MIME | `email-in.js` | 215 | `parseRaw`, `mimeParts`, `decodeWords`, `emailToTask` |

Limits, time-outs and TLS settings are set separately in each client (SMTP 20 s, IMAP 30 s; see D4). There are two
mail-to-task mappers that disagree (see D3). Tests: SMTP EM-01…05 and net-sec; IMAP W13I (15 tests); MIME email-in and
w13-mail-charset; fuzz target `imap-reader`. Missing: a fuzz target for the SMTP reply reader, a test of SMTP over
implicit TLS, and a test that IMAP and webhook mail give the same task.

**Steps:** D3; one shared `mailFields()` used by both mappers, with a table test over both paths; D4; move IMAP's
`Conn`, connect and TLS code into `imap-client.js` (a pure move, W13I unchanged); fuzz target `smtp-reply`.

### EXT-15. Two-way sync

There is no shared engine. `ns-state.js` and `ns-jobs.js` share the state file and the scheduler; change tracking,
conflicts, deletion and cursors are written four times, and `integrations.js`, `imap-watch.js` and `billing.js` keep
their own state code.

| | Task sources (`integrations.js` `syncSources` :287) | CalDAV tasks (`int-dav-sync.js` :68) | CalDAV events (`int-dav-sync.js` :256) | Outlook calendar (`int-m365.js` `calendarSync` :69) |
|---|---|---|---|---|
| State | per task `ext`; full fetch each run | `ext.ncdav` plus a sync token | `ext.nccal` | a map and delta link in `workspace.json` |
| Tie rule | remote wins a tie | Trellis wins a tie | remote must be newer | remote always wins |
| Remote deletion | not handled | handled, skipped if changed locally | the engine's rule | unlinks |
| Retry | none | none | none | one delta restart on 410 |

**Steps:** characterisation tests that pin each engine's tie and deletion rules (`sync-rules.test.js`, no code change);
a shared `decide()` in `server/src/sync-rules.js` with each engine's current tie rule as a parameter and a property test;
a shared back-off record per account in `ns-state`; a decision with the owner on whether `int-m365` calendar sync can run
on the shared calendar engine; then move `integrations.js` and `imap-watch.js` state onto `createNsState`.

### EXT-17 step 2. Hand-written protocol clients

Step 1 made the bus core adapter-agnostic and step 3 added fuzz targets (kafka-codec, amqp-codec, dav-xml, imap-reader).
Still without fuzz or property tests: the Kafka response decoders (`bus/kafka-protocol.js:160`) and frame splitter
(`bus/kafka-conn.js:130`), SCRAM message parsing (`bus/kafka-sasl.js`), AMQP content assembly (`bus/amqp-conn.js`), the
SMTP reply reader, the CalDAV server's request scanner (`caldav.js:156-200`, a second XML scanner beside `int-dav`
`parseXml`) and the Stripe signature header. Four connect-with-time-out-and-TLS routines differ in TLS floor,
certificate check and time-out (`smtp.js:82`, `imap-watch.js:199`, `kafka-conn.js:45`, `amqp-conn.js:148`).

**Steps:** `server/src/net-connect.js` (always TLS 1.2 or later, always checks `authorized`) with unit tests and no
callers; move IMAP, Kafka, AMQP and SMTP onto it, one per commit; fuzz targets `kafka-protocol`, `kafka-sasl`,
`caldav-req` and `smtp-reply`; decide whether the CalDAV server uses `parseXml` instead of its own scanner.

### EXT-18. Billing

`billing.js` (559 lines) is one ~470-line closure `createBilling` (:90-559) with about 30 inner functions;
`billing-stripe.js` (127) is the Stripe client (see D5); `billing-plans.js` and `billing-config.js` validate plans and
settings. The webhook checks run in a good order (method, body size, signature, shape, duplicate, in-flight, mode,
handle, remember; :290-318). Two risks: `remember` runs after the handler, so a failed write gets a retry from Stripe
and the handler runs twice (state is guarded, but the grace and end mails can go out twice; plausible from the code, not
reproduced); and `remember` rewrites the whole event map (up to 20,000 ids) on every event. Tests: 19 in four files
against a fake Stripe; none of `verifySignature`/`formEncode` as properties, of `remember` failing, or of the retry and
time-out paths.

**Steps:** D5; PB-11 (remember fails, the event is applied once and one mail goes out) and its fix; a property test of
`verifySignature`; move the event handlers into `billing-events.js` (PB-03…07 unchanged); read `Retry-After` on 429
(capped, still one retry); optionally append to the events file instead of rewriting it.

## Tooling and documents

### TOOL-04. A formatter

Only Rust is formatted (`rustfmt.toml`, `max_width = 160`, `cargo fmt --check` in CI). JavaScript has `.editorconfig`
(LF, two spaces) and ESLint on `scripts/` and `server/scripts/` with no style rules. Over all 1,209 tracked JS files
(about 259k lines) indentation, double quotes and semicolons are already consistent; line length is not (about 31k lines
over 160 characters, from the packed one-line style). A formatter that wraps lines would rewrite most files and most of
`git blame`. It belongs in the root `package.json` as a dev dependency; the server stays at zero.

**Steps:** `.git-blame-ignore-revs` and a CONTRIBUTING note; a formatter with a config that matches today's style and a
very wide print width, plus `npm run format:check`; format `scripts/` and `server/scripts/` first with a check-only CI
step; then one folder per commit (server/src, app/src/lib, app/test, app/js), each hash added to the ignore file. Whether
to narrow the print width is the owner's decision.

### TOOL-05 step 2. SECURITY-MODEL.md by topic

The document has 2,270 lines and 50 headings. §6 "Plug-in sandbox" holds four December fix logs that are not about
plug-ins, and §7 "Known residual risks" holds 15 review and wave logs. Only two links from other files use anchors
(checked by DA-02), but about 165 files cite sections in prose by number ("§4", "section 5") or by title, which no test
checks.

**Steps:** DA-03 in `scripts/doc-anchors.test.js`: every prose reference to a SECURITY-MODEL section number or title
names a heading or label that exists; move the fix and review logs into an appendix in date order; then fold the
material into topic chapters (overview, server, app and device, sync and encryption, sharing, devices and direct sync,
plug-ins, integrations, native shells, residual risks), keeping every current heading title word for word or as a
"Moved to" stub, and keeping the old section numbers as labels; last, rebuild the "Finding a topic" table.

### TOOL-09 and TOOL-10. Desktop Rust

Line counts in `desktop/src-tauri/src`: p2p_lan 1,833, office 1,288, lib 1,073, native13 962, loopback 535, net_fetch
442, devcal 379, local_open 130, sync_folder 120, main 6. `lib.rs` still holds 23 of the 61 commands, the window, tray
and quit code (about 330 lines), `run()` and the tests. One more split (`window.rs`) would leave it near 740 lines; more
is of little value (TOOL-09).

Commands return `Result<_, String>` (78 signatures) with English sentences. The web side shows them as text and never
matches on them (`native-shell.js:335,339`, `platform.js:819,850`); `bookmarks.js:42` puts the untranslated text into a
translated sentence (TOOL-10).

**Steps:** a web helper `nativeError(e) → {code, message}` that accepts a string or an object, used by every invoke
call site; a Rust `CmdError {code, message}` with `From<String>` (code `internal`) and a test of its JSON shape; convert
`local_open.rs` first and map its codes to i18n keys in `bookmarks.js`; then net_fetch, sync_folder and p2p_lan; the
`window.rs` split last and optional. The helper must land first: Tauri sends an object for a typed error, and the call
sites that use `String(e)` would otherwise show `[object Object]`.

## Tests and CI

### TST-01. Fixed sleeps

The ratchet (`app/test/sleep-baseline.json`) stands at 1,630, down from 4,874 when the item was opened. Most sleeps left
are in `wave11-notes` (61), `wave10-ui` (54), `w13-cal` (47), `extension-order` (41), `applock` (40), `w13-wave-e`
(39), `wave9-ai` (38) and `redteam-client` (37). A sample of 30 gave 17 replaceable by `settle`, 5 by `until` a value,
4 that wait for another page's sync (they need a helper that waits on the other page) and 4 that stand for real time
(key derivation, a deliberately late server answer). Other real-time waits found while converting: audio recording
(FD-07, W5B-S04), debounced quick-add highlights (UX-04), the media-query tint (TW2S-04), long presses and the
checklist's re-focus timers (W7U-05). Realistically about 900–1,100 more can go.

`wave10-ui`, `wave10-int`, `wave9-ai`, `views-extra` and `l-atrest` were tried and left as they were: their failures
under load moved from check to check, and some fail the same way without the change.

**Steps:** `wave11-notes`; `w13-cal` and `w13-wave-e`; `extension-order`; `redteam-client`; `applock` (wait for the lock
record instead of a fixed time around key derivation); an `untilSynced(A, B, fn)` helper in `wait-lib.js` for `collab`
and `r11`. Each step: three parallel runs, then lower the baseline with `--update`.

### TST-11. CI time and balance (needs the maintainer's review)

`ci.yml` runs every job in parallel (no `needs:`). Smoke runs in 6 shards, the bundled build in 6, cross-browser in
4 + 4 (`continue-on-error`). Shards are assigned round-robin by file name (`scripts/run-tests.js:65`), not by duration.
Every smoke, bundled and cross-browser job installs Playwright browsers without a cache. A failed suite runs once more,
and more than three suites passing only on the retry fails the run. The `all-tiers` job pins older action versions than
the other jobs.

**Steps:** print each suite's seconds and a per-shard total to the job summary (no workflow change);
`app/test/suite-times.json` and duration-balanced sharding behind `--shard-by-time`, with a unit test, falling back to
round-robin; then, with the maintainer's approval: cache the Playwright browsers keyed on its version, switch the smoke
jobs to `--shard-by-time`, align the `all-tiers` action pins, and decide when cross-browser becomes required.

## Long functions

**Checked** (2027-01-01): every function in `app/js`, `app/src`, `server/src` and the scripts, with `node scripts/complexity.js`: the
number of ways through each one. Files are split by feature already; what is hard to follow is a small number of functions
that do many jobs. 687 of about 42,000 had more than 20 paths and 80 more than 50; after FN-02 to FN-05 it is 599 and none. `scripts/complexity.test.js` holds new functions
to 20 and lets the others only shrink.

**How to split one:** first check that tests reach its branches (add the missing ones in a commit before), then move the text
without rewording it, so the change can be reviewed as a move. Persisted names, messages, refusal codes and the order of checks stay.

| Id | What | Shape to give it | State |
|---|---|---|---|
| FN-01 | `/admin/api` (247 paths) and `/account/api` (99) | A table of routes (`server/src/route-table.js`) that says who may use each, one handler per row, handlers grouped by topic | **Done:** `server/src/admin/`, `server/src/account-routes.js`; ADR-01…04, ACR-01…04, RTB-01…03 |
| FN-02 | The other server routers: `devices.js` `route`, `account-orgs.js` `route`, `space-e2e.js`, `handlers/records.js` `records`, `connect.js` `manage`, `cluster/proxy.js`, `cluster/node.js`, `cluster/control.js` | As FN-01; the /v1 families keep `route-handlers.js` and get one handler per gate entry | **Done:** each router is a table or named steps; `server/test/router-rows.test.js` and `router-access.test.js` hold who may do what |
| FN-03 | `mcp.js` `callTool`, `caldav.js` `handle`, `native-shell.js` `route` | A map from the tool, method or link to its handler | **Done:** a map from the name to its handler |
| FN-04 | Merge and sync: `delta.js`, `sync-delta.js` `encSync`, `roster.js` `apply` and `linearise` | Named steps of one pass; needs the fuzz and convergence suites green at every step | **Done:** named steps of one pass; old and new compared on generated input |
| FN-05 | Parsers and validators: `edgeless-model.js` `validateElement`, `odf.js` `filterXml`, `docmodel.js` `inline` and `parseBlocks`, `editor-core.js` `parseLines`, `google-tasks.js` `runList`, `sources.js` `planSource`, `integrations.js` `applyPatch` | One function per element or block type, looked up by type | **Done:** one function per element, block or rule; old and new compared on generated input |

## Review after the split

**Checked** (2027-01-01), after FN-02 to FN-05, against Robert C. Martin's rules in *Clean Code* and *Clean Architecture*: the names and
parameters of all 688 functions the split made, the widest of them by reading, and by measurement over `app/js`, `app/src` and `server/src`:
parameters, switch arguments, length, nesting, circles of `require`, and handlers that drop an error without a word.

**What holds:** the new functions have names that say what they do (none of one letter), one level of detail each, and a comment
where the reason is not plain. Errors are thrown with a code, not returned.

| Id | What | Why it matters | State |
|---|---|---|---|
| UB-01 | Two circles on the server: `security.js` and `audit-log.js`, `cli.js` and `cli/tui.js` | Neither file of a pair could be read or tested without the other | **Done:** the callers take the audit log from its own file, the text screen is handed its client; CYC-01 refuses a new circle |
| UB-02 | `platform.js` `secrets.del` dropped every error | The app showed "signed out" while the key was still in the system's keychain | **Done:** `forgetSecret` tells the person and changes nothing; `platform.smoke.js` |
| UB-03 | `native-shell.js` `writeSnapshot` dropped a failed removal | Task titles could stay readable outside the app while App Lock was on | **Done:** overwritten with an empty list; W13N-10 |
| UB-04 | `sandbox.js` saved waiting edits in one `try`, and so did `flush-pending-writes.js` | One failure skipped the other edits, and the sandbox opened over them | **Done:** one `savePending` for both; W6U-04b |
| UB-05 | 139 other handlers in a `try` that drop an error with no reason given | Most are right (a missing browser feature, a redraw), but a reader can't tell | **Done:** there were 228. Each says why or reports the error; three hid a failure from the person and now show it (SE-07 to SE-09), and five database helpers never ended when the disk was full. `silent-catch.test.js` allows none |
| UB-06 | 294 functions with more than four parameters; the widest are `roster.js` `run` (10), `sync-merge.js` `familySide` (9) and `crdt-fields.js` (8) | Arguments of the same kind are easy to swap, here in the merge | **Partly done:** `run` takes the ops and the round, `familySide` and `familyOf` take the two copies as objects; merging 3,000 tasks takes as long as before. The functions of `crdt-fields.js` stay: they run for every field of every record. The rest: when one is changed |
| UB-07 | `cluster/control-api.js` `createClusterApi` is handed more than 20 parts of its parent | It is a file of its own but not a part of its own | **Done:** four groups: answering, where libraries are, counters, moves |
| UB-08 | Closures of 700 to 1,400 lines: `editor.js`, `spaces-e2e.js`, `jira-omni.js`, `importers.js`, `delta.js` `createDelta`, `spaces.js` `createSpaces` | Everything inside can see and change the same variables | **Partly done:** `delta-request.js` (the checks of a request) left `delta.js`; `import-read.js` and `import-plan.js` left `importers.js` (1,111 lines to 822); `editor-caret.js` left `editor.js`. Of what is left in `spaces-e2e.js` and `spaces.js` less than 100 lines each use no shared variable; `jira-omni.js` has 190 (the Jira field rules), open |
| UB-09 | 599 functions with more than 20 paths (none above 50) | | Open: the ratchet lets them only shrink; split one when it is changed |

The tests that changed with the split were read too: CLI-T-05 (`cli-tui.test.js`) now compares the key table with the
handlers in both directions, and HND-02 and HND-03 (`handlers.test.js`) send an undeclared request and one request per entry.
None checks less than before.

UB-05 to UB-09 do not change what the app does, so none of them should hold up a release.

## Start-up minimum

Goal: start-up loads only what the first screen and the background jobs need. Measured with `scripts/startup-metrics.js`
(token bytes of the start-up scripts and index.html), 2026-12-22.

1. Dead file-local names (seven `LXP` prefixes, aliases and helpers nothing reads). **Done.**
2. Styles that only lazily built markup uses go with that markup: 305 rules (22.6 KB) moved from 27 start-up files into
   the 25 lazy files that draw them. A rule moved only when every selector in it names a class that appears in one lazy
   file's code and in no start-up code or `index.html`, and no rule of equal specificity elsewhere could change the
   cascade. **Done.** Left: 88 rules used by more than one lazy group and 37 that could clash; they need a shared lazy
   stylesheet per area or a check of each clash by hand.
3. Settings sections: the HTML of 24 sections (and, where nothing at start-up needs them, their handlers through
   `Lazy.act` stubs) moved into 23 small Lazy groups (`*-settings.js`, `*-section.js`), registered with
   `Lazy.settings`. The new `Lazy.ctx(id)` hands the start-up file's closure names to the group's file. **Done:**
   Automation, Automatic backups, Import by signing in, Debug log and Recovery snapshots, Holidays and workdays,
   Notifications with Trellis closed, Zettelkasten and the 16 largest single sections; then 11 more (Templates and daily notes, Taskwarrior,
   Editor, Adding and planning, Overdue and due soon, Adding tasks, Logbook, Sandbox, Date format, Forecast tag, Things
   keys). Left: about 60 smaller sections. A trial of the next ten (380 to 560 B each) saved 1.4 KB in all, less than
   the ten new files cost to review, so it was dropped; Citations (`js/notes/search.js`, also loaded in Node) and Undo
   (one push of three sections in `js/tasks/interact.js`) need a hand edit. The sections in
   files that are not one IIFE (`js/integrations/google-connectors.js`, `js/tasks/outline.js`, `js/tasks/planning.js`).
4. `ACT` handlers that only a click on lazily drawn markup reaches can follow with `Lazy.act`, file by file. Of the
   416 handlers start-up files define (110 KB of source), 63 (12.9 KB of source) are named by no start-up markup and
   no `index.html` markup; the largest groups are in `js/plane/required-and-updates.js`, `js/notes/pages.js` and
   `js/views/view-options.js`. A test or plug-in that calls one directly then gets a Promise (the stub's), so tests that
   call a handler and read the result at once await it (XO-49, XO-54 do now). **Open.**

Start-up code weight: 2,914,109 B before step 1, 2,891,381 B after step 2, 2,845,799 B after step 3 (-68.3 KB), 2,837,816 B after the second batch of step 3.

5. Whole parts of features (2026-12-31): the citation formatter, the sync engine (`js/sync/sync-delta-state.js` keeps the
   bookkeeping), the PDF writer, the quick tour, the task sources' runner, Gmail capture, the font and theme file settings,
   the whiteboard model and the rich-text notes editor. **Done:** 2,845,324 B before, 2,732,142 B after (-110.6 KB), and one
   start-up request less. Kept at start-up on purpose: the sanitizer, the sandbox, app lock and encryption, the inbound
   checks (`lib/inbound.js`), the merge, the link-action checks (`js/core/url-scheme.js`), `js/spaces/spaces.js`, and
   `js/integrations/sources.js`, whose connectors get their sandbox guards at start-up. Left: templates and quick add, whose
   callers need the result at once.

## Waiting on the owner

- **EXT-10:** whether every server error carries a stable `code` field (it would change the error format clients see).
- **Q9:** the nightly workflows.
- **The release tag** and **the macOS CI job.**
- Decisions inside the steps above: D2's allowed deny states, A7 step 3's passkey back-off policy, A15 step 4, EXT-15
  step 4, the TOOL-04 print width, and the TST-11 workflow changes.
