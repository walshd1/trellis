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
node scripts/fuzz/run.js --seconds=60 --no-browser --out=fuzz-out   # every Node target for 60 s each, failures to fuzz-out/
FUZZ_SEED=7 FUZZ_SECONDS=30 FUZZ_TARGETS=cbor,inert node scripts/fuzz/run.js   # the same through the environment
```

Options: `--timeout=ms` (a hang; default 5 000), `--slow=ms` (an input slower than this is reported as Slow; default
2 500, off in CI mode), `--seconds=s` (a time budget per target: chunks of the target's CI count are run, numbered on
from 0, until the time is up; any of them replays with `--seed` and `--only`), `--browser-only` (only the browser targets; with `--no-browser` they cover every target once), `--no-browser` (leave out the browser
targets when no `--target` is given), `--out=dir` (also write every failure to `dir/<target>-<iteration>.json` with its
input, signature, stack and reproduce line). The environment can give the same settings, the command line winning:
`FUZZ_SEED`, `FUZZ_ITERATIONS`, `FUZZ_SECONDS`, `FUZZ_TARGETS` (comma-separated), `FUZZ_TIMEOUT`, `FUZZ_OUT`. The CI-mode
tests strip `FUZZ_*` from their environment, so they always run the same inputs. The exit status is 1 when anything failed. Each failure prints its iteration and a
`reproduce:` line.

### CI mode (part of the unit tests)

`node scripts/fuzz/run.js --ci` (run by `app/test/fuzz.test.js`) replays every regression fixture, then runs each Node
target for its fixed `ci` iteration count with seed 1. It is deterministic and takes about 17 s on a dev container (budget:
60 s). Slow inputs are not reported in CI mode (timing on a shared machine is noisy); hangs still are.

The browser targets (`sanitizer`, `settings-file`) are skipped by `--ci` unless `--browser` is given;
`app/test/fuzz-sanitizer.smoke.js` runs them (`--ci --browser --target=sanitizer,settings-file`, about 10 s).

### Nightly run

`.github/workflows/fuzz.yml` runs on a schedule (03:17 UTC) and by hand (**Actions → Fuzz → Run workflow**, with the
seconds per target, a seed and a target list as inputs). It runs every Node target for 35 s (`--seconds`, about 15
minutes in all) and the two browser targets for 90 s each, with a seed from the clock that the log prints, and uploads
`fuzz-out/` as the `fuzz-failures` artifact when anything failed. Each file there holds the input and a `reproduce:` line;
turn a find into a fixture as below. The job installs Chromium and Info-ZIP (`unzip`, `zipinfo`), which the
`account-zip` target uses as outside readers.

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
| `formula` | js/projects/formula.js (formula properties) | no throw; an error has words; a value is a text, yes / no or a finite number; a generated sum gives the value worked out separately |
| `citations` | js/notes/citations-core.js (BibTeX, CSL JSON, `[@key]`), js/notes/csl.js (styles, locales) | no throw or hang; entries are plain data; citations lie inside the text; rendered HTML holds formatting tags only |
| `search-query` | js/notes/search-query.js | no throw or hang; marking keeps the text; highlights lie in order inside it; a generated AND / OR / NOT query agrees with its tree |
| `cli` | server/src/cli (filters, modifications, `calc`, `track`, id words, aliases) | only worded usage errors; dates are real; durations finite; intervals end after they start |
| `slip-box` | js/notes/zettel.js (front matter, links, IDs), js/review/agenda-core.js (outlines, transcripts) | no throw; the body is the end of the file; an unchanged link leaves the note; new IDs are valid; an outline reads back the same |
| `canvas` | js/io/json-canvas.js, lib/edgeless-model.js | what is read in is a valid board; every box written out reads back |
| `small-readers` | link previews, HTML e-mail, map links, signature headers, Outlook CSV, durations | no throw; images are web addresses; no tag left in a mail; positions on the globe; headers read back |
| `recur` | js/core/recur.js | RRULE round trip; `next` / `skip` / `occurrences` finish, give valid dates in range |
| `safejson` | SafeJSON, settings-file shapes | known refusal codes only; no false refusal; no prototype keys; round trip; `check()` keeps only known keys |
| `sync-merge` | lib/sync-merge.js on three devices | commutative, idempotent, absorbing; pairwise syncs converge and stay put; hostile snapshots never throw |
| `crdt-fields` | lib/crdt-fields.js | `pickRecord` symmetric, idempotent, absorbing; key parsing never throws |
| `sync-delta` | lib/sync-delta.js | diff / patch exact; mutated ops and patches only raise `DeltaError` |
| `roster` | lib/roster.js signatures | a forged or tampered op never changes the roster, alone or next to the genuine op |
| `device-auth` | lib/device-auth.js | a tampered box, context, key or id is refused with a plain `Error`, never opened |
| `webauthn` | server/src/webauthn.js (admin passkeys) | tampered CBOR, attestation objects, authenticator data, client data or signatures only raise `WebAuthnError` with a known code; an accepted assertion has the genuine signed data; an accepted registration names the key its data carries |
| `cbor` | server/src/webauthn.js, structured | generated CBOR (every head width, lengths and integers at each boundary to 2^64 - 1, declared lengths far past the input, indefinite / reserved heads, tags, floats, bad and BOM-led UTF-8, duplicate keys, thousands of nesting levels): cborDecode accepts exactly what an independent reference decoder accepts, with the same value, else WebAuthnError("cbor"); bounded time and no value larger than the input. Forged assertions built field by field (client data, flags, RP id hash, counters, extensions, signatures from other keys or over other data): verifyAssertion refuses with exactly the code an oracle of the WebAuthn rules names, or accepts exactly when nothing is wrong |
| `replica` | server/src/replica-pull.js (the standby's parsers, package n-ha) | a change list, manifest header or manifest line from a primary is accepted only with strict relative paths (no traversal, never `_server.lock`, temp or replica state files), 64-hex hashes and rising seqs, and is otherwise refused with a `bad_answer` Error; the NDJSON splitter gives exactly the non-blank lines or refuses a line that is too long |
| `inert` | server/src/email-in.js inertImages, mergeInert, parseRaw, readInbound, emailToTask (also used by integrations.js, imap-watch.js, push-hooks.js) | rendered with marked, the text has no <img> / media tag; no line is a block-editor embed or image line (the app's own EMBED_RE / IMGLINE_RE); linear time; mergeInert(raw, inertImages(raw)) is raw; mail bodies (MIME, JSON, form) only refused with an HttpError |
| `account-zip` | server/src/account-zip.js (the account export's ZIP64 writer, readZip) | round trip through an independent strict reader: exact layout, local and central headers agree, ZIP64 fields exactly where needed (entries of and past 4 GiB streamed as counted zero chunks, 65 534-65 536 entries, forced mode), UTF-8 names, valid DOS dates, CRC-32 and data; readZip, `unzip -t`, `zipinfo` and python3's zipfile agree when installed; no stream listeners left behind |
| `kafka-codec` | server/src/bus/kafka-codec.js (decodeRecordBatches, encodeRecordBatch) | one to three generated record batches (null, empty and random keys and values, headers with nasty names), plain or gzip, mutated (with the CRC-32C recomputed half the time so mutations reach the record parser) or cut short: only KafkaProtocolError, bounded time, no more bytes out than in (or the decompression limit), unmutated batches read back exactly and a cut batch is dropped |
| `amqp-codec` | server/src/bus/amqp-codec.js (FrameReader, decodeMethod, decodeHeader and the writers) | a stream of generated frames (every method with generated arguments, nested field tables of every type, content headers, body frames, heartbeats), mutated or not, fed in random chunk sizes: only AmqpError, no frame past frame-max and at most one frame plus one chunk buffered, unmutated frames come back exactly and decode then encode gives the same bytes |
| `dav-xml` | server/src/int-dav.js (parseXml, parseMultistatus, decodeEntities) | generated multistatus answers (nasty hrefs and property texts, escaped, as numeric references or CDATA; namespaces on the root, on each element or as the default; comments and processing instructions between elements), deep or wide documents and DOCTYPE / entity declarations, mutated or not: only DavError("bad_xml"), linear time, no tree deeper than the limit, declarations always refused, unmutated answers read back exactly, decodeEntities undoes escaping |
| `imap-reader` | server/src/imap-watch.js (Conn feed / parse) | a stream of generated IMAP responses (greetings, FETCH answers with one to three literals holding CR, LF and braces, tagged replies, continuations, over-long lines and literals past the limit), mutated or not, fed in random chunk sizes on a fake socket: the connection fails only with ImapError("protocol"), buffering stays bounded, unmutated streams within the limits give back every response and literal exactly |
| `ical` | server/src/ical.js, caldav.js icsToFields / taskToIcs (CalDAV PUT / GET) | only the documented refusals; start, due and reminders are real dates or null; an unedited task reads back; folded lines are at most 75 octets and unfold to the original |
| `server` | server/src (in-process, temp data dir) | no 5xx; no stack traces or paths in bodies; no file outside its directory; another namespace's data never leaks; no write without auth (library digest unchanged) — over REST, sync, CalDAV, MCP, capture, publish, models, devices and recovery routes |
| `sanitizer` | Sanitizer.html and notesMarkdownHTML, in Chromium; inputs: the vectors mutated, plus random trees of mode- and namespace-switching elements (svg / math / annotation-xml, raw-text and RCDATA elements, tables, templates), those inside Markdown constructs (link labels and addresses, reference definitions, autolinks, code, tables, inline math, `[[task:id\|label]]`, `:::` blocks) and re-spelled schemes and event attributes | nothing that runs (scripts, frames, on* handlers, javascript: / data: URLs, dangerous CSS) survives, also after a second parse; finishes in time |
| `settings-file` | Settings → Import settings, in Chromium | plan refuses with a message or lists changes that fit their shapes; apply never touches secrets or unlisted keys; the export reads back; undo restores |

The sanitizer check parses the output in an inert `DOMParser` document: the page's own DOM safety net would otherwise
hide a sanitizer failure.

The merge targets compare canonical JSON (sorted keys). Merges stamp the result a millisecond past both inputs, so the
merge is not strictly associative; the target checks convergence of repeated pairwise syncs instead.

## Adding a target

Write `scripts/fuzz/targets/<name>.js` exporting `{corpus(), run(input), allowed?, generate?, ci?, mode?, setup?,
teardown?, timeoutMs?}`, add the name to `TARGETS` in `scripts/fuzz/lib/engine.js`, and run it with a few seeds before setting `ci`
so that CI mode stays under a minute.

## What it has found

The fixture `note` fields record each find. The targets added in December 2026 found:

- `inert` (medium, NET-02 bypasses): an embed line whose address held a quote, a `]` or more than 2 048 characters kept
  its `"pdf"` / `"card"` title; removing one link's title could join a line into one embed shape; and marked unescapes
  `\[` inside a link label, so the inert spelling `!\[` of an image nested in a label rendered as a remote `<img>`.
- `account-zip` (low): dates after 2107 (or invalid) threw a RangeError mid-export; each back-pressured write left an
  `"error"` listener on the stream; readZip took a name ending in locator-like bytes for a ZIP64 locator; Info-ZIP UnZip
  6.0 misread an offset-only ZIP64 field after an entry of exactly 4 GiB - 1 and could not extract it.
- `cbor` (low): a leading U+FEFF in a CBOR text string was dropped (`"\uFEFFfmt"` read as `"fmt"`).
- `imap-reader` (low): an empty literal (`{0}`) took no index in the response's list of literals, so later literals were
  read under the wrong index (W13I-14).
- `imap-reader` (low): a too-long line sent a byte at a time cost quadratic time, because every chunk copied the whole
  buffer (W13I-15).
- `ical` (low): dates and times that do not exist came through (`2026-02-31`), an overflowing DURATION gave
  `NaN-NaN-NaN`, X-TRELLIS-START was checked for shape only.

## When it finds something

1. Reproduce: the failure line gives `--target`, `--seed` and `--only`.
2. Fix the code, add a unit test where one fits.
3. Save the minimised input: re-run the same seed on the unfixed code with `--save` (or write the fixture by hand), fill
   in `note`, and check that the fixture fails on the unfixed code and `--fixtures-only` passes on the fixed code. For a
   Slow find, add `maxMs` (the hang timeout alone would not catch it in CI).
