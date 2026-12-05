# Fuzzing

Trellis reads a lot of input it does not control: imported files (CSV, ICS, ZIP, ODF/OOXML, Todoist, Taskwarrior, Plane,
Jira, OmniPlan …), quick-add text and filters, recurrence rules, settings files, synced snapshots and deltas from other
devices, roster operations signed by other members, device-auth boxes, and every request to the sync server. The fuzzer
in `scripts/fuzz/` throws mutated versions of real inputs at that code and checks properties, not just "did not crash".

It uses only Node built-ins (plus Playwright, already a dev dependency, for the two browser targets). Every run is
reproducible from its seed.

## Running it

```
node scripts/fuzz/run.js                         # every target, seed 1, 2 000 inputs each
node scripts/fuzz/run.js --target=ics,recur      # some targets
node scripts/fuzz/run.js --seed=42 --iterations=20000
node scripts/fuzz/run.js --list                  # target names
node scripts/fuzz/run.js --target=recur --seed=3 --only=1234   # rebuild input 1234 of seed 3, print it, run it once
node scripts/fuzz/run.js --target=csv --seed=7 --save          # write each new failure, minimised, to the corpus
node scripts/fuzz/run.js --fixtures-only         # only replay the regression fixtures
```

Options: `--timeout=ms` (a hang; default 5 000), `--slow=ms` (an input slower than this is reported as Slow; default
2 500, off in CI mode). The exit status is 1 when anything failed. Each failure prints its iteration and a
`reproduce:` line.

### CI mode (part of the unit tests)

`node scripts/fuzz/run.js --ci` (run by `app/test/fuzz.test.js`) replays every regression fixture, then runs each Node
target for its fixed `ci` iteration count with seed 1. It is deterministic and takes about 17 s on a dev container (budget:
60 s). Slow inputs are not reported in CI mode (timing on a shared machine is noisy); hangs still are.

The browser targets (`sanitizer`, `settings-file`) are skipped by `--ci` unless `--browser` is given;
`app/test/fuzz-sanitizer.smoke.js` runs them (`--ci --browser --target=sanitizer,settings-file`, about 10 s).

### Long mode

`node scripts/fuzz/run.js --long` runs 20 000 inputs per target with a seed taken from the clock (printed at the top, so
any failure can be reproduced) and is meant for an hour on a spare machine. Add `--save` to keep what it finds, and
`--target=` to focus. A long run of everything takes roughly 30–60 minutes; the server and browser targets dominate.

## How it works

- **Inputs.** For each (seed, target, iteration) a mulberry32 generator is seeded (`scripts/fuzz/lib/rng.js`), so iteration *i* is
  always the same input. The first iterations are the target's corpus as is; after that, `scripts/fuzz/lib/mutate.js` mutates a corpus
  entry: byte and text edits (flip, insert, delete, duplicate or splice ranges, swap in boundary values, huge repeats,
  unicode, control characters, other corpus entries), and structured edits on parsed values (wrong types, prototype keys,
  NaN / Infinity / huge numbers, deep nesting, dropped or duplicated fields). Targets with structured inputs have their own
  `generate()`.
- **Corpus.** Taken from the existing test fixtures (`scripts/fuzz/lib/harvest.js` pulls strings out of `app/test/fixtures` and the
  test files; `scripts/fuzz/lib/formats.js` builds ZIP, ODF and OOXML containers), plus hand-written hostile vectors.
- **Running.** Node targets run in worker threads (`scripts/fuzz/lib/worker.js`) that bump a shared counter before each input; the
  runner treats an input that does not finish within the timeout as a hang, stops the worker and goes on from the next
  input. Targets with `mode: "main"` (the server, the browser targets) run in the runner's own thread, with setup and
  teardown.
- **Outcomes** (`scripts/fuzz/lib/engine.js`, `scripts/fuzz/lib/check.js`). An exception is a failure unless the target documents it as expected
  (`allowed(err)`: for example "not a ZIP file" as a plain `Error`). A `PropertyError` is a broken property. Any change to
  `Object.prototype` during an input is a failure. Failures are de-duplicated by a signature (error type and message
  with numbers and quoted text blanked), then minimised (shorter input, same signature, bounded attempts).
- **Fixtures.** `--save` writes `scripts/fuzz/corpus/<target>/<hash>.json`:
  `{target, sig, found: {seed, iter}, note, input, maxMs?}` (bytes as `{"$b64": …}`). Every fixture is replayed first in
  every run and must pass; `note` says what the bug was, its severity and where it was fixed. `maxMs` turns a fixture into a
  timing check that also applies in CI mode (for quadratic-time finds that stay under the hang timeout).
- **Generators that call app code** (the ODF target builds real packages with the app's writers) can throw too: that is
  reported as a `Generate:` failure of that iteration, not a crash of the run.

## Targets and properties

| Target | Code | Properties checked |
|---|---|---|
| `csv` | js/io/importers.js CSV parsing, detection and mapping | no throw; parse(write(rows)) gives the rows back; a valid import plan |
| `importers`, `importers-more` | js/io importers (Todoist, TickTick, backups, Vikunja, Trello, Wekan, Planka, To Do, VTODO, Reminders, TaskPaper, Obsidian …) | no throw (an `{error}` answer is fine); a valid plan (string titles, real dates, no prototype keys); the TaskPaper round trip keeps titles |
| `jira-omni` | js/integrations/jira-omni.js (Jira payloads and ADF, OpenProject, OmniFocus, OmniPlan) | a valid plan; normalised issues have string fields; no hang |
| `plane` | js/plane/importers.js (Jira, Linear, Asana exports) | a valid plan with string titles and tags, numeric priority, a known state; nothing from `Object.prototype` |
| `taskwarrior` | Taskwarrior import and export | a valid plan; import → export → import keeps the count and titles |
| `ics` | lib/ics-expand.js (VEVENT, RRULE, EXDATE, RDATE, overrides) | no throw or hang; at most `MAX_INSTANCES` instances with real dates |
| `zip` | js/io/zip.js reader and writer | only the reader's own errors; entries have string names and bytes within the bomb limits; write → read round trip |
| `odf` | lib/docmodel.js, lib/odf.js, lib/ooxml.js, `TrellisOdf.clean` | no throw; every XML part well-formed; no spreadsheet formulas; clean() output parses and cleaning again removes nothing |
| `parse` | js/core/parse.js quick add (every style) and the filter language | no throw or hang; string titles, real dates, a repeat rule `Recur.next` accepts; compiled filters never throw |
| `recur` | js/core/recur.js | RRULE round trip; `next` / `skip` / `occurrences` finish, give valid dates in range |
| `safejson` | SafeJSON, settings-file shapes | known refusal codes only; no false refusal; no prototype keys; round trip; `check()` keeps only known keys |
| `sync-merge` | lib/sync-merge.js on three devices | commutative, idempotent, absorbing; pairwise syncs converge and stay put; hostile snapshots never throw |
| `crdt-fields` | lib/crdt-fields.js | `pickRecord` symmetric, idempotent, absorbing; key parsing never throws |
| `sync-delta` | lib/sync-delta.js | diff / patch exact; mutated ops and patches only raise `DeltaError` |
| `roster` | lib/roster.js signatures | a forged or tampered op never changes the roster, alone or next to the genuine op |
| `device-auth` | lib/device-auth.js | a tampered box, context, key or id is refused with a plain `Error`, never opened |
| `webauthn` | server/src/webauthn.js (admin passkeys) | tampered CBOR, attestation objects, authenticator data, client data or signatures only raise `WebAuthnError` with a known code; an accepted assertion has the genuine signed data; an accepted registration names the key its data carries |
| `replica` | server/src/replica-pull.js (the standby's parsers, package n-ha) | a change list, manifest header or manifest line from a primary is accepted only with strict relative paths (no traversal, never `_server.lock`, temp or replica state files), 64-hex hashes and rising seqs, and is otherwise refused with a `bad_answer` Error; the NDJSON splitter gives exactly the non-blank lines or refuses a line that is too long |
| `server` | server/src (in-process, temp data dir) | no 5xx; no stack traces or paths in bodies; no file outside its directory; another namespace's data never leaks; no write without auth (library digest unchanged) — over REST, sync, CalDAV, MCP, capture, publish, models, devices and recovery routes |
| `sanitizer` | Sanitizer.html and notesMarkdownHTML, in Chromium | nothing that runs (scripts, frames, on* handlers, javascript: / data: URLs, dangerous CSS) survives, also after a second parse; finishes in time |
| `settings-file` | Settings → Import settings, in Chromium | plan refuses with a message or lists changes that fit their shapes; apply never touches secrets or unlisted keys; the export reads back; undo restores |

The sanitizer check parses the output in an inert `DOMParser` document: the page's own DOM safety net would otherwise
hide a sanitizer failure.

The merge targets compare canonical JSON (sorted keys). Merges stamp the result a millisecond past both inputs, so the
merge is not strictly associative; the target checks convergence of repeated pairwise syncs instead.

## Adding a target

Write `scripts/fuzz/targets/<name>.js` exporting `{corpus(), run(input), allowed?, generate?, ci?, mode?, setup?,
teardown?, timeoutMs?}`, add the name to `TARGETS` in `scripts/fuzz/lib/engine.js`, and run it with a few seeds before setting `ci`
so that CI mode stays under a minute.

## When it finds something

1. Reproduce: the failure line gives `--target`, `--seed` and `--only`.
2. Fix the code, add a unit test where one fits.
3. Save the minimised input: re-run the same seed on the unfixed code with `--save` (or write the fixture by hand), fill
   in `note`, and check that the fixture fails on the unfixed code and `--fixtures-only` passes on the fixed code. For a
   Slow find, add `maxMs` (the hang timeout alone would not catch it in CI).
