# Full benchmark: Trellis vs Mindwtr (round 9)

- **Tool:** Mindwtr, a GTD app (AGPL). Its docs and source were read for behaviour only; nothing was copied.
- **Source basis:** docs + code. Mindwtr English docs (start/, use/, data-sync/, import/, power-users/), README, `docs/feature-map/{desktop,mobile,ios-native,android-native}.md` and ADRs from the 17 Nov 2026 clone.
- **Date:** 2026-11-18 · **Trellis commit:** `b99e899` (branch feat/sync-and-native).
  - Tested from a frozen `git archive b99e899` copy in `fullbench/mindwtr/trellis-r9/`, with `app/vendor` copied from /home/user/trellis. The PWA (`pwa/`) and the plain web build (`webbuild/`) were built from that copy with `scripts/build-web.js`. The round-8 tree (`trellis-r8/`) was kept for control runs.
  - `/home/user/trellis` was not modified and nothing was written there.
  - Earlier rounds: R8 `f8b0fa1`, R7 `54a489e`, R6 `307fb75`, R5 `c5b1d82`, R4 `d4d5aea`, R3 `124042b`/`d297ac0`, R2 `e27fa60`, R1 `103e6cb`.
- **Auditor stance:** independent. The builders' only new Mindwtr claim at b99e899 is the row-170 note "**After round 8:** (1) fixed: the PWA build offers Turn on for this device; (2) in progress: server/src/push-reminders.js …" (status "Partial (improved)"). It was treated as unverified. Every decision rests on the auditor's own tests.
  - **Real processes in every server-side test:** the real sync server, a local HTTPS fake push service with the auditor's own RFC 8291 decryption and VAPID check, a DNS preload that makes public-looking names resolve to 127.0.0.1 (SSRF check), and the real WebDAV round trip in the PWA.
  - **Browser:** Playwright Chromium, locale en-US. The push end-to-end test runs headful under Xvfb (headless Chromium refuses notifications).
- **Tests:** 356 tests. Runner: `run-r9.sh` with lanes a/b/c/x5/x6/x7/x8/x9/r8srv/r9srv (restartable; progress in `r9done/`).
  - Re-runs of rounds 1–8 on b99e899: `results-r9a.json` (t-*.js), `results-r9b.json` (t-r2), `results-r9r3.json`, `results-r9-r4.json`, `results-r9r5.json`, `results-r9r6.json`, `results-r9r7.json`, `results-r9r8.json`, `results-r9extra.json`, `results-server.json`, `results-r3srv.json`, `results-r4srv.json`, `results-pwa.json`, `results-r8srv.json`.
  - New round-9 tests: `t-r9.js` → `results-r9x.json` (browser); `r9-server.js` → `results-r9srv.json` (push end to end, 5,000-task sync, clock-skew clamp). Control runs against the round-8 tree: `dbg-r9-cmp.js`, `dbg-r8-295.js`.
  - Decisions: `mk_dec_r9.py` → `dec-r9.json` + `new-rows-r9.json`; `gen_r9.py` → `rows-r9.json` and the tables; `report_r9.py` assembles this file.
- **Result:** 346 of 356 tests pass.
  - 5 failures are superseded expectations: CAL-05, PLT-04, PRJ-10, R2-195 (as before) and R8-170ui (its PWA leg loads the app from an origin the test server does not allow by CORS; replaced by R9-170e2e).
  - 5 failures record real defects, all **regressions in b99e899**: R5-197, R3-200, R9-197reload (subscribed calendars vanish after a reload) and R3-295, R9-A37scroll (in-row editor misplaced when the list scrolls). Each was checked against the round-8 tree, where it passes.
  - **Harness adjustments (no behaviour change):** the new meta CSP forbids `new Function`, which the auditor's OPFS helper in R4-247/R5-247 used, so those two tests now run with Playwright's `bypassCSP`. The runner relaunches Chromium if it crashes (a parallel-lane crash happened once and the affected lanes were re-run). R6-285keys now allows up to 10 keys listed in `locales/pending.json` and reports them.
  - **Flaky under load only:** R3-285 and R2-276 failed once with 7 lanes in parallel and passed when re-run on their own.

## Score

| Status | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | **R9** |
|---|---|---|---|---|---|---|---|---|---|
| Present | 225 | 273 | 290 | 294 | 301 | 305 | 311 | 319 | 317 |
| Partial | 48 | 14 | 6 | 4 | 2 | 3 | 5 | 3 | 6 |
| Missing | 22 | 9 | 2 | 1 | 0 | 0 | 3 | 2 | 2 |
| Different by design | 17 | 17 | 17 | 17 | 17 | 13 | 11 | 10 | 10 |
| N/A (web) | 8 | 8 | 8 | 8 | 8 | 8 | 9 | 8 | 8 |
| Native — not testable here | 13 | 13 | 13 | 13 | 12 | 11 | 11 | 11 | 11 |
| **Total rows** | **333** | **334** | **336** | **337** | **340** | **340** | **350** | **353** | **354** |

| | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | **R9** |
|---|---|---|---|---|---|---|---|---|---|
| **Coverage** = Present ÷ (all − N/A − Native) | 225/312 = **72.1%** | 273/313 = **87.2%** | 290/315 = **92.1%** | 294/316 = **93.0%** | 301/320 = **94.1%** | 305/321 = **95.0%** | 311/330 = **94.2%** | 319/334 = **95.5%** | 317/335 = **94.6%** |
| **Coverage incl. partial** | **79.8%** | **89.5%** | **93.0%** | **93.7%** | **94.4%** | **95.5%** | **95.0%** | **96.0%** | **95.5%** |

Like-for-like on the 353 round-8 rows: Present 317/334 = **94.9%** (incl. partial **95.7%**), against 95.5% / 96.0% in round 8. One row was added this round (A37, Mindwtr-style look).

## Group breakdown (round 9)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial | R8 coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| Capture | 37 | 29 | 1 | 0 | 1 | 2 | 4 | 94% | 95% | 94% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Organize / lists | 44 | 43 | 0 | 0 | 1 | 0 | 0 | 98% | 98% | 98% |
| Focus | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Projects & sections | 27 | 25 | 0 | 0 | 2 | 0 | 0 | 93% | 93% | 93% |
| Areas, contexts, tags, people | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% | 93% | 93% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Reminders & notifications | 11 | 10 | 0 | 0 | 0 | 1 | 0 | 100% | 100% | 90% |
| Reviews | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Calendar | 16 | 13 | 2 | 0 | 1 | 0 | 0 | 81% | 88% | 94% |
| Board & Timeline | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Import, export, backup | 14 | 12 | 0 | 0 | 1 | 1 | 0 | 92% | 92% | 92% |
| Sync | 24 | 20 | 0 | 0 | 1 | 2 | 1 | 95% | 95% | 95% |
| Integrations | 13 | 10 | 0 | 0 | 1 | 0 | 2 | 91% | 91% | 91% |
| AI | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Keyboard shortcuts — Standard preset | 19 | 18 | 0 | 0 | 1 | 0 | 0 | 95% | 95% | 95% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Settings | 29 | 21 | 3 | 2 | 0 | 1 | 2 | 81% | 87% | 88% |
| Accessibility & i18n | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Platforms | 12 | 9 | 0 | 0 | 0 | 1 | 2 | 100% | 100% | 100% |

## Changed vs round 8

| # | Feature | Round 8 | Round 9 | Reason / evidence |
|---|---|---|---|---|
| 170 | System notifications | Partial | **Present** | Builders' note ("(1) fixed, (2) in progress") confirmed, and (2) is finished in b99e899: the server scheduler now uses server/src/push-reminders.js. End to end in the PWA build (what the sync server and the Docker image serve), headful Chromium under Xvfb (R9-170e2e): Settings → Reminders shows "Turn on for this device"; with notification permission and a PushManager stubbed to hand out an endpoint at the auditor's local HTTPS fake push service, the button says "Done. Reminders now reach this device even when Trellis is closed." and the real server stores the subscription. The server then pushes, encrypted (own RFC 8291 decryption) with a valid VAPID JWT: a task with only a timed due date as "Due HH:MM", a date-only due date as "Due today" at the device's chosen time (A28), a timed start as "Starts"; not a task whose reminder mode is "skip". The real service worker shows the pushed reminder as a notification with Complete / Snooze 10 min. Switching "Remind at a timed due date" off in the app re-sends this device's preferences (still one subscription), after which a new timed-due task is no longer pushed while an explicit reminder still is. The round-8 server and SW tests also still pass (R8-170srv now pushes the plain timed due date; R8-170sw Complete works). Not verified against real push services (FCM, Mozilla autopush, Apple); the fake follows the protocol (TLS, aes128gcm, VAPID). — R8-170srv (r8-server.js), R8-170sw (r8-server.js), R8-170ui (superseded) (r8-server.js), R9-170e2e (r9-server.js) |
| 197 | External ICS subscriptions (read-only overlay, cached) | Present | **Partial** | Regression in b99e899. Subscribing works as in round 8: Settings → Calendar → iCal URL, fetched through the sync server when the host sends no CORS headers, timed and all-day events read-only in the week view, not tasks; the server refuses loopback / metadata / file: and non-calendar bodies (R5-197). But after a reload the subscribed calendar shows nothing: the feed is still listed and its events are still cached in localStorage (trellis-vx-ics-v1), yet listCalEvents() returns no events and the grid is empty, also 3 s later, and no refetch is made (R5-197, R9-197reload). The same test passes on the round-8 tree (control run, dbg-r9-cmp.js). Likely cause: js/calendar/subscriptions.js registers its calendar overlay in a setTimeout(0) at load and reads S.settings.vxIcs before the settings are loaded in this build, so the overlay is never registered until the subscription list is changed. — R5-197 ✗ (t-r5.js), R9-197reload ✗ (t-r9.js) |
| 200 | ICS CATEGORIES split into calendars, feed colours | Present | **Partial** | Category calendars, toggles and feed colours work right after subscribing (R3-200: one toggle each for Work / Family, hiding Family hides its events, colours #22AA88 used). After a reload the category chips and events are gone (same regression as row 197; R3-200 times out waiting for the "Work" chip, R9-197reload). — R3-200 ✗ (t-r3.js), R9-197reload ✗ (t-r9.js) |
| 295 | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/ | Present | **Present (fixed)** | Editor layout settings still work (visible fields, "Show more fields", Pop-up centred, Preview/Edit control, kept after reload; R3-295, SET-07). Regression: the In-row editor is placed too low when opening the task scrolls the list. For a task near the end of Next Actions the editor starts 66 px below its row, leaving an empty band and covering the rows below (R3-295; round-8 tree: 4 px, dbg-r8-295.js; screenshot dbg-r9-295.png). The position is computed before the list scrolls and is not updated afterwards. With the Mindwtr look the gap is 29 px (R9-A37scroll). — SET-07 (t-misc.js), R3-295 ✗ (t-r3.js), R9-A37scroll ✗ (t-r9.js) (Wave 12, builder: fixed — the In-row editor is re-measured after the later render hooks and whenever the list or the editor changes size, so it starts 4 px under its row for tasks at the top, middle and end of a scrolled list, in the plain In-row mode and the Mindwtr and Things looks; W12U-01 in wave12-ui.smoke.js.) |
| A37 | Mindwtr desktop look: white sidebar in four sections (Focus / Lists / Organize / | (new row) | **Present (fixed)** | New in wave 11 (js/settings/look-and-feel.js): Appearance → Look and feel → "Mindwtr-style" (listed first after Trellis). It applies body.lf-mindwtr, a 256 px sidebar regrouped into Focus (Focus, Inbox) / Lists (Projects, Someday, Waiting, Next) / Organize (Calendar, Review, Contexts) / More (Reference, Board, History, Trash), a 3 px priority strip on rows with a priority, and opens a clicked task's editor directly under its row (4 px gap, aligned). Edits are saved and Esc closes it, and the look survives a reload (R9-A37). At 400 px in dark mode 10 views have no sideways scroll and dark backgrounds, and the in-row editor fits (R9-A37m). Missing: for a task lower in the list (opening it scrolls the list) the editor is misplaced 29 px below the row (R9-A37scroll), the same regression as row 295. — R9-A37 (t-r9.js), R9-A37m (t-r9.js), R9-A37scroll ✗ (t-r9.js) (Wave 12, builder: the scrolled-list misplacement is fixed — 4 px under the row at several scroll positions in the Mindwtr look; W12U-01.) |

## Builder claims: confirmed vs rejected

| Claim (after round 8) | Source | Verdict | Evidence |
|---|---|---|---|
| 170 (1) fixed: the PWA build offers "Turn on for this device" | row 170 note, SWC-04 | **Confirmed** | R9-170e2e: the button is there in the PWA build, says "Done. Reminders now reach this device…", and the real server stores the subscription |
| 170 (2) "in progress": the server computes the app's reminder set per device; the app sends its preferences with the subscription and on change | row 170 note, PRM-01..05 | **Confirmed and finished** (the scheduler in `w10-int.js` already uses `push-reminders.js` at b99e899) | R9-170e2e: "Due HH:MM", "Due today" (date-only at the chosen time), "Starts"; skip mode not pushed; switching "Remind at a timed due date" off in the app stops "Due now" pushes but keeps explicit reminders; R8-170srv now pushes the plain timed due date |
| 170 status "Partial (improved)" | row 170 | **Row upgraded to Present** | The whole flow works in the PWA build. Still unverified against real push services (FCM, Mozilla, Apple) |
| Round-8 bug: SSRF in webhook / Slack / push targets (fixed via `safe-fetch.js`) | server change | **Confirmed** | R8-SEC-ssrf re-run: every public-looking name that resolves to 127.0.0.1, and the hosts-file name `vm`, is refused (400) for webhooks, Slack and push; 0 internal hits |
| Wave 11 server: future-timestamp clamping, data.json byte budget | ROUND9 notes | **Confirmed** (no regression) | R9-clamp: a 30-days-ahead updatedAt is clamped to now and a later honest edit wins; R9-bigsync: a 5,000-task library (1.8 MB) is accepted and comes back unchanged |

Confirmed: all explicit claims (5 of 5). Rejected: none.

## Builder claims not confirmed

- None of the explicit claims was rejected.
- **Not claimed, but broken in b99e899:** two regressions that the builders' full suite did not catch (rows 197/200 and 295/A37; see below).
- **Row 248:** still drops Mindwtr's exact Jira body field `props.description` (the link only survives as `props.notes`).
- **Row A31:** the quota-failure banner still shows the generic "Check your storage or connection" text.

## Round-8 bugs: re-checked

| Round-8 bug | Round 9 | Evidence |
|---|---|---|
| 1. SSRF in outgoing webhooks, the Slack digest and push endpoints (high) | **Fixed** | R8-SEC-ssrf passes: all refused with "the … address is on a private network" |
| 2. Web Push can't be enabled from any web build | **Fixed** (PWA build) | R9-170e2e. The plain web build still has no service worker, which is fine: the PWA build is the installable one |
| 3. Server push skipped "Due now" and date-only reminders | **Fixed** | R9-170e2e, R8-170srv ("plain due pushed") |
| 4. Jira recipe body loses its link (`props.description` dropped) | **Still present** | R8-248: notes "", links [] |
| 5. Quota banner shows generic wording | **Still present** | R8-A31m |

## Bugs and regressions found outside the checklist (round 9)

1. **Subscribed calendars disappear after a reload (regression, high).**
   - Steps: subscribe to an iCal URL (Settings → Calendar), see its events, reload the page.
   - Result: the feed is still listed and its events are still cached in `localStorage` (`trellis-vx-ics-v1`), but `listCalEvents()` returns nothing, the grid is empty and the category toggles are gone, also 3 s later. No refetch is attempted.
   - On the round-8 tree the same test passes (`dbg-r9-cmp.js`).
   - Likely cause: `js/calendar/subscriptions.js` registers its calendar overlay in `setTimeout(0)` at load and reads `S.settings.vxIcs` before this build has loaded the settings. Its `feeds()` helper even assigns an empty array to `S.settings.vxIcs` at that moment.
   - Rows 197 and 200 (R5-197, R3-200, R9-197reload).
2. **In-row editor misplaced when opening a task scrolls the list (regression, medium).**
   - For a task near the end of Next Actions, the in-row editor starts 66 px below its row (29 px with the Mindwtr look). It leaves an empty band and covers the rows below. Round 8 had a 4 px gap on the same steps (`dbg-r8-295.js`; screenshot `dbg-r9-295.png`).
   - `placeEditor()` computes the position before the list scrolls the row into view and never re-positions it. The function is unchanged, so something new in the open path scrolls later.
   - Rows 295 and A37 (R3-295, R9-A37scroll).
3. **Performance benchmark (`node scripts/perf.js --quick` in the frozen copy, idle machine):** 5 of 30 metrics are over the builders' own budgets (+20%) in this container.
   - Cold start: en 1,095 ms, de 1,140 ms, file 785 ms, against an 850/650 ms budget.
   - Project board 393 ms (budget 325). Quick-add typing p95 214 ms (budget 175).
   - All view, DOM, memory, search and sync metrics are within budget and far better than the pre-wave-11 baseline (Next 354 ms vs 1,957 ms; quick-add p50 28 ms vs 3,865 ms). This is a slow container, so the overruns may not reproduce on real hardware. Raw output: `perf-r9.log`, `perf-r9.json`.
   - The auditor's own R9-perf with 3,000 Next actions also passed: first render 1.3 s under load, all rows titled after scrolling, completing a task 0.8 s.
4. **Six new security strings are untranslated in all 29 locales** (`rtc.aiRemote`, `rtc.aiRemoteUnknown`, `w10i.shaOf*`, `w10i.shaPinOk`, listed in `locales/pending.json`). They fall back to English. Minor (R6-285keys).
5. **Checked and fine:**
   - No sideways scroll and dark backgrounds at 400 px on 10 views in Trellis and in the Mindwtr look (R8-BUG-400dark, R9-A37m). The earlier 400 px dark checks R4/R5/R6/R7-BUG-400dark also pass.
   - Markdown and notes sanitising checks pass (R5-BUG-md, R6-BUG-notes).
   - No page errors in any passing test.
   - Server suite 15/15, MCP stdio, PWA (incl. WebDAV) 4/4.

## Checklist changes

The checklist was re-scanned against Mindwtr's feature maps and README, and against the new look-and-feel modes. Look rows were judged against Trellis's "Mindwtr-style" mode.
- **Added (1 row, 354 in total):** A37, Mindwtr desktop look (four-section sidebar, priority strip, editing in the row). Status: Partial (in-row placement regression).
- **Removed:** none.
- **Re-judged against the Mindwtr look, unchanged:**
  - Row 69 (rename inline from the ⋯ menu) stays Different by design: the ⋯ menu has no Rename entry even in the Mindwtr look. Open / F2 put the editor under the row.
  - Row 264 (Shift+Enter edit) stays Different by design.

## Prioritised remaining gaps (round 9)

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Ordered by user impact (regressions first).

| # | Gap | Rows | Effort | Why it matters |
|---|---|---|---|---|
| 1 | Subscribed calendars vanish after a reload: register the overlay after settings load, and refresh on load | 197, 200 | S | Every reload hides the user's external calendars (regression) |
| 2 | In-row editor misplaced after the list scrolls: re-run placeEditor after scrollIntoView, or anchor the editor in the flow | 295, A37 | S | Editor covers the rows below its task (regression; worse in the Mindwtr look) |
| 3 | Calendar system setting (non-Gregorian date display) | A35 | M | Persian / Hijri users of Mindwtr's languages |
| 4 | Undo notifications on/off switch | A36 | S | Small comfort setting Mindwtr has |
| 5 | Pick a specific installed font (name field or Local Font Access list) | 283 | S | Mindwtr lists every installed font |
| 6 | Offline / on-device speech-to-text | 29 | L | Mindwtr's voice capture works offline |
| 7 | Accept Mindwtr's Jira body as is (map props.description to notes) | 248 | S | The documented recipe drops the issue link |
| 8 | Quota-failure banner wording ("Storage is full…") | A31 | S | Clearer advice when storage is full |
| 9 | Cold start and board view over the builders' perf budget in this container — **cold start fixed in wave 12 (W12C-05, W12C-N03): en 392 ms, de 397 ms, file 313 ms** | (perf) | M | About 1.1 s cold start against an 850 ms budget |
| 10 | ~~Translate the 6 pending security strings~~ **Fixed in wave 12 (W12C-N05): translated in all 29 locales, pending.json empty** | 285 | S | — |

Not verified here:
- Real push services (170).
- Real OpenAI / Anthropic / Gemini endpoints (29, 182, 256–259).
- ICS hosts without CORS still need the user's sync server (197).
- Obsidian live watch is Chromium-only (247).

## Full table

| # | Group | Feature (reference behaviour) | Source | R8 | Status | Evidence (test id, file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Capture | Quick-add input on every list view — Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | P | **Present** | CAP-01 (t-capture.js) |  |
| 2 | Capture | @context, nested @a/b, quoted @"two words" — Adds contexts, slash makes hierarchy | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 2b | Capture | #tag, #"quoted tag" — Adds tags | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 3 | Capture | +Project, multi-word, +"Quoted" — Assigns to existing project, longest match | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js), R2-03 (t-r2.js), R3-03 (t-r3.js) |  |
| 4 | Capture | !Area and /area:Name — Assigns to area | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 5 | Capture | %Person, %"Full Name" — Sets assignee, status unchanged | `use/areas-people.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 6 | Capture | /due: /start: /review: — Sets dates; ISO absolute dates | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 7 | Capture | /remind-due:<d> and /remind-start:<d> — Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 8 | Capture | /energy: /priority: /estimate: (/duration alias) — Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 9 | Capture | /note:text and /link:url — Adds description / link | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 10 | Capture | /status tokens (/next /waiting /someday /reference /done /archived /inbox) — Sets status; explicit status wins over start-date rule | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 11 | Capture | Backslash escaping (\@ \# …) — Keeps symbol literal | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 12 | Capture | Trailing natural-language date becomes due — Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | DbD | **Different by design** | CAP-04 (t-capture.js) | Trailing date detection works; Trellis strips the recognised words by default (Clean up on), Mindwtr keeps them by default. |
| 13 | Capture | Detect natural-language dates toggle — Setting to keep dates literal | `use/desktop.md` | P | **Present** | CAP-04 (t-capture.js) |  |
| 14 | Capture | Localized date phrases (de, es, fr, ja, zh…) — Non-English date words detected when UI runs in that language | `use/desktop.md` | P | **Present** | SET-02 (t-misc.js), R3-14 (t-r3.js), R4-14 (t-r4.js), R5-14 (t-r5.js) | Date words now also work in the eight new UI languages, including Swedish, the last of Mindwtr's ten: sv "imorgon", "i övermorgon", "om 3 dagar", "nästa fredag"; da "i morgen"; hu "holnap", "3 nap múlva"; cs "zítra"; uk "завтра"; vi "ngày mai"; zh-Hant "明天" (no space); hi "परसों". The words are removed from the title, and English still works in a Swedish UI (R5-14). Round-4 languages are unchanged (R4-14). |
| 15 | Capture | Day-first numeric dates (26.06., 26.06.2026) — Accepted date formats | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 16 | Capture | Live preview chips under capture field, warning chip — Shows what was recognised before saving | `start/getting-started.md` | P | **Present** | CAP-05 (t-capture.js) |  |
| 17 | Capture | Start date on new capture puts task in Next — Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | P | **Present** | CAP-06 (t-capture.js) |  |
| 18 | Capture | Focus star beside Quick Add — Capture straight into Today's Focus (as Next) | `use/desktop.md` | P | **Present** | CAP-07 (t-capture.js) |  |
| 19 | Capture | Token autocomplete popup (@ # + ! % /) in capture and title — Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | P | **Present** | CAP-08 (t-capture.js) |  |
| 20 | Capture | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) — Batch capture and open-in-editor shortcuts | `use/desktop.md` | P | **Present** | CAP-09 (t-capture.js) |  |
| 21 | Capture | Paste multi-line → one task per line; blank line keeps one task — Batch create with confirmation | `import/index.md` | P | **Present** | CAP-10 (t-capture.js) |  |
| 22 | Capture | Import .txt from capture UI — One quick-add line per task | `import/index.md` | P | **Present** | CAP-10 (t-capture.js) |  |
| 23 | Capture | Mind Sweep guided capture — Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | P | **Present** | CAP-11 (t-capture.js) |  |
| 24 | Capture | Quick Capture Destination picker — Shows/edits project, section or default Area before saving | `use/desktop.md` | P | **Present** | CAP-12 (t-capture.js) |  |
| 25 | Capture | Global quick-add hotkey — System-wide capture window | `use/desktop.md` | Nat | **Native — not testable here** | — | platform.js global shortcut (Tauri) |
| 26 | Capture | Tray icon capture / tray count — Background tray with Focus count | `use/desktop.md` | Nat | **Native — not testable here** | — | desktop/src-tauri tray |
| 27 | Capture | Share sheet / share target to Inbox — Share text/links from other apps | `use/mobile.md` | Nat | **Native — not testable here** | — | share target (Capacitor) |
| 28 | Capture | URL-scheme capture (app://capture?title=…) — Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | Nat | **Native — not testable here** | — | trellis:// deep links |
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | Pa | **Partial** | R7-29 (t-r7.js), R8-29gem (t-r8.js), R8-29oai (t-r8.js) | Builders' wave-10 claim confirmed; only offline transcription is left. Settings → AI → Voice capture has a speech-to-text model, the audio language and "Keep recordings as attachments". With Gemini, Ramble sends the recording as 16 kHz WAV inline data to <base>/models/<chosen STT model>:generateContent with x-goog-api-key, and the prompt names the language ("German"). The transcript is split into tasks, the spoken date is kept, and with "keep" on each task gets the recording as an audio attachment (R8-29gem). With an OpenAI-compatible provider, /audio/transcriptions gets the chosen model and language=de. The review step's keep switch follows the setting (off → no attachment). With Anthropic, Settings says there is no speech-to-text API and Ramble is not offered (R8-29oai). Still missing compared with Mindwtr: offline / on-device Whisper (the builders say it is not feasible). |
| 30 | Capture | Save audio attachments — Keep the voice note as attachment | `use/attachments.md` | P | **Present** | R3-30 (t-r3.js), R3-30b (t-r3.js), SRV-06c (server-tests.js) | Quick-add bar recording now creates the Inbox task with the audio attached (R3-30 passes); task-panel recording survives reload (R3-30b); the server webhook attaches audio (SRV-06c). |
| 31 | Capture | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | `use/mobile.md` | N/A | **N/A (web)** | — | OS widgets |
| 32 | Capture | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surfaces | `use/mobile.md` | N/A | **N/A (web)** | — | OS capture surfaces |
| 33 | Capture | Add Inbox item to a task's checklist — Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | P | **Present** | CAP-13 (t-capture.js), R2-33 (t-r2.js) |  |
| 34 | Capture | Inbox session recap ("Completed in this session") — Collapsed list of items completed from Inbox this session | `use/desktop.md` | P | **Present** | CAP-14 (t-capture.js), R2-34 (t-r2.js) |  |
| 35 | Clarify | Process Inbox guided wizard — Step-by-step GTD questions | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 36 | Clarify | Quick (one-screen) processing mode — Compact alternative to guided | `use/desktop.md` | P | **Present** | CL-02 (t-clarify.js) |  |
| 37 | Clarify | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays — Refine during processing | `use/gtd-workflow.md` | P | **Present** | CL-03 (t-clarify.js) |  |
| 38 | Clarify | Not actionable → Trash / Someday / Reference / Incubate — Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | P | **Present** | CL-04 (t-clarify.js) |  |
| 39 | Clarify | Yes, but not yet → Start later — Next action with start date | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 40 | Clarify | More than one step → make project + next action + extra actions back to Inbox — Project from capture | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 41 | Clarify | Two-minute rule → Done — Do it now | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 42 | Clarify | Delegate → Waiting For with note/person — Who should do it | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 43 | Clarify | Pick contexts/tags, project and section during processing — Organize step | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 44 | Clarify | Similar tasks hint (up to 3, incl. completed) — Duplicate warning, offline | `use/gtd-workflow.md` | P | **Present** | CL-06 (t-clarify.js) |  |
| 45 | Clarify | Saved links shown/added while processing — Open article before deciding | `use/gtd-workflow.md` | P | **Present** | CL-06b (t-clarify.js), R2-45 (t-r2.js) |  |
| 46 | Clarify | Processing step toggles (2-min, project early, contexts, schedule, reference) — Shared settings | `use/desktop.md` | P | **Present** | CL-07 (t-clarify.js) |  |
| 47 | Clarify | Back to clarify (incubated items return on review date) — Shown in processing, stays Someday | `use/gtd-workflow.md` | P | **Present** | CL-04 (t-clarify.js) |  |
| 48 | Clarify | What's the next action? prompt after last project action (quick-add, Save & edit) — Keeps projects alive | `use/gtd-workflow.md` | P | **Present** | CL-08 (t-clarify.js) |  |
| 49 | Organize / lists | Next Actions full available list — Status next, available now | `use/gtd-workflow.md` | P | **Present** | ORG-01 (t-organize.js) |  |
| 50 | Organize / lists | Waiting For list shows person name — Person visible even with details off | `use/desktop.md` | P | **Present** | ORG-02 (t-organize.js) |  |
| 51 | Organize / lists | Waiting "Not due yet" group by review/start date — Deferred follow-ups folded | `use/weekly-review.md` | P | **Present** | ORG-02 (t-organize.js) |  |
| 52 | Organize / lists | Someday/Maybe list — Incubated ideas | `use/desktop.md` | P | **Present** | ORG-03 (t-organize.js) |  |
| 53 | Organize / lists | Someday sections (create, delete, group) — Named themes in Someday | `use/gtd-workflow.md` | P | **Present** | ORG-03 (t-organize.js) |  |
| 54 | Organize / lists | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | `use/desktop.md` | P | **Present** | ORG-04 (t-organize.js), R2-54 (t-r2.js) |  |
| 55 | Organize / lists | Collapsible Projects heading in Someday/Waiting — Project rows within those lists | `use/gtd-workflow.md` | P | **Present** | ORG-05 (t-organize.js) |  |
| 56 | Organize / lists | Reference list — Notes-first rows and editor | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 57 | Organize / lists | Reference multi-term literal search — All terms anywhere, case-insensitive | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 58 | Organize / lists | Reference "Include archived projects" filter — Find material from closed projects | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 59 | Organize / lists | Reference checklists never complete the item — Tick entries as records | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 60 | Organize / lists | Group control on all lists (context/area/project/tag) — Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | P | **Present** | ORG-07 (t-organize.js) |  |
| 61 | Organize / lists | Per-list remembered grouping and folded groups — Each list remembers its grouping/folds per device | `use/desktop.md` | P | **Present** | ORG-08 (t-organize.js), R2-61 (t-r2.js), R3-61 (t-r3.js) |  |
| 62 | Organize / lists | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) — Log-style grouping | `use/desktop.md` | P | **Present** | ORG-09 (t-organize.js) |  |
| 63 | Organize / lists | Sort control on lists (due, start, review, priority, estimate, title, created, completion) — Sort dropdown per list; per project synced | `use/desktop.md` | P | **Present** | ORG-07 (t-organize.js) |  |
| 64 | Organize / lists | Details toggle (first description line in rows) — Show/hide description preview | `use/desktop.md` | P | **Present** | ORG-10 (t-organize.js) |  |
| 65 | Organize / lists | List density Comfortable/Compact/Condensed + Ctrl+Shift+C — Row density setting and shortcut | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 66 | Organize / lists | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) — Change status by drop, Undo | `use/desktop.md` | P | **Present** | ORG-12 (t-organize.js), R2-66 (t-r2.js) |  |
| 67 | Organize / lists | Postponement hourglass badge after 3 pushes — Nudge to re-clarify | `use/desktop.md` | P | **Present** | ORG-13 (t-organize.js) |  |
| 68 | Organize / lists | Copy Title / Copy task details / Ctrl+C on highlighted task — Clipboard actions with toast | `use/desktop.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 69 | Organize / lists | Rename task inline from ⋯ menu — Enter saves, Esc cancels | `use/desktop.md` | DbD | **Different by design** | — | F2/menu opens the always-editable drawer title instead of inline rename. |
| 70 | Organize / lists | Right-click context menus on tasks/projects — Task actions, Move to, Dates, Priority panels | `use/desktop.md` | P | **Present** | ORG-15 (t-organize.js), ORG-15b (t-organize.js), R2-70 (t-r2.js) |  |
| 71 | Organize / lists | Ctrl/Cmd-click and Shift-click multi-select — Select without Select mode; range select | `use/desktop.md` | P | **Present** | ORG-16 (t-organize.js) |  |
| 72 | Organize / lists | History with Done and Archived tabs — Short-term log and filed history | `use/desktop.md` | P | **Present** | ORG-09 (t-organize.js) |  |
| 73 | Organize / lists | Archived Tasks / Projects switch — Restore reactivates project; delete to Trash | `use/desktop.md` | P | **Present** | ORG-17 (t-organize.js), ORG-17c (t-organize.js), R2-73 (t-r2.js) |  |
| 74 | Organize / lists | Open archived task read-only — View notes without restoring | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 75 | Organize / lists | Correct completion timestamp after completing — Click Completed timestamp | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 76 | Organize / lists | Restore archived task to Inbox — Row restore action | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 77 | Organize / lists | Trash: restore, delete permanently (confirm), Clear Trash — Deleted tasks and projects | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 78 | Organize / lists | Trash multi-select restore/delete — Select / Select all | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 79 | Organize / lists | Trash auto-purge after 90 days — Fixed retention | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 80 | Organize / lists | Auto-archive Done after N days (default 7, Never) — Lowering the delay archives immediately | `use/desktop.md` | P | **Present** | ORG-20 (t-organize.js) |  |
| 81 | Organize / lists | Archive retention (delete archived after N days, default Never, confirm) — Permanent cleanup policy | `use/desktop.md` | P | **Present** | ORG-20b (t-organize.js), R2-81 (t-r2.js) |  |
| 82 | Organize / lists | Cancel task (kept in Archive, marked Cancelled) — Not counted as completed | `use/gtd-workflow.md` | P | **Present** | ORG-21 (t-organize.js) |  |
| 83 | Organize / lists | Cancel recurring series — Archive current occurrence, no next | `use/gtd-workflow.md` | P | **Present** | ORG-21 (t-organize.js) |  |
| 84 | Organize / lists | Cancel project (Closed: Completed or Cancelled; Reactivate restores) — Keeps record | `use/gtd-workflow.md` | P | **Present** | ORG-17b (t-organize.js) |  |
| 85 | Organize / lists | Bulk actions: status, destination, add/remove tag, add/remove context, delete — Selection action bar | `use/desktop.md` | P | **Present** | ORG-22 (t-organize.js) |  |
| 86 | Organize / lists | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline — Mobile bulk organize sheet | `use/mobile.md` | P | **Present** | ORG-23 (t-organize.js), R2-86 (t-r2.js) |  |
| 87 | Focus | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) — Engage dashboard, not full inventory | `use/desktop.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 88 | Focus | Today's Focus star with configurable limit — Limit counts arrived stars only | `use/desktop.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 89 | Focus | Queued future-start stars — Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 90 | Focus | Today section incl. overdue, due today, starting today; Later today group — Time-ordered | `use/gtd-workflow.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 91 | Focus | Include tasks starting today in Today (setting) — Synced GTD setting | `use/desktop.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 92 | Focus | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) — Focus sort logic | `use/gtd-workflow.md` | P | **Present** | FOC-03 (t-focus.js) |  |
| 93 | Focus | Review Due with Mark reviewed / Review in 1 week — Tickler queue | `use/gtd-workflow.md` | P | **Present** | FOC-04 (t-focus.js) |  |
| 94 | Focus | Upcoming 7-day preview with appear date — Includes recurring next dates | `use/gtd-workflow.md` | P | **Present** | FOC-05 (t-focus.js) |  |
| 95 | Focus | Focus filters for contexts and tags (include/exclude) — Grouped picker | `use/desktop.md` | P | **Present** | FOC-06 (t-focus.js) |  |
| 96 | Focus | Saved Focus filters (chips, All, delete) — Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | P | **Present** | FOC-06 (t-focus.js) |  |
| 97 | Focus | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) — Date-range filter | `use/desktop.md` | P | **Present** | FOC-07 (t-focus.js) |  |
| 98 | Focus | Group next actions by (Next Actions only) — Context grouping with No context last | `use/desktop.md` | P | **Present** | FOC-08 (t-focus.js) |  |
| 99 | Focus | Focus only / Expand sections (fold others, counts visible) — Section folding with remembered state | `use/gtd-workflow.md` | P | **Present** | FOC-09 (t-focus.js) |  |
| 100 | Focus | Zen / focus mode (hide sidebar, 800px) — Ctrl+\\ | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 101 | Focus | Manual reorder of Today's Focus — Drag grip; synced | `use/gtd-workflow.md` | P | **Present** | FOC-10 (t-focus.js) |  |
| 102 | Focus | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) — Exact date on hover | `use/desktop.md` | P | **Present** | FOC-01b (t-focus.js), R2-102 (t-r2.js) |  |
| 103 | Focus | Pomodoro panel (15/3, 25/5, 50/10, one custom) — Optional, off by default | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 104 | Focus | Link timer to task, Mark task done — Optional task link | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 105 | Focus | Time Spent from linked focus sessions — Single total per task | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 106 | Focus | Play button on task row starts session — Hover play button with session count | `use/pomodoro-focus.md` | P | **Present** | FOC-12 (t-focus.js), R2-106 (t-r2.js) |  |
| 107 | Focus | Session-end alert switch and collapsible timer — Sound/notification; slim row | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 108 | Projects & sections | Projects with tasks, counts in sidebar — Multi-step outcomes | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 109 | Projects & sections | Sequential and Parallel flow — Only first available task reaches Focus | `use/desktop.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 110 | Projects & sections | Sequential across sections / within sections / Per-section flow labels — Section-level sequencing | `use/desktop.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 111 | Projects & sections | Later in sequence tasks muted with label — Queued tasks visible in project | `use/gtd-workflow.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 112 | Projects & sections | Project status Active, Waiting, Someday, Archived — Status picker | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 113 | Projects & sections | Areas group projects; drag project onto area — Sidebar organisation | `use/desktop.md` | P | **Present** | PRJ-03 (t-project.js) |  |
| 114 | Projects & sections | Drag task onto a project in the sidebar — Move with Undo toast | `use/desktop.md` | P | **Present** | PRJ-04 (t-project.js) |  |
| 115 | Projects & sections | Project tags and tag filter — Filter project list by tag | `use/desktop.md` | P | **Present** | PRJ-05 (t-project.js) |  |
| 116 | Projects & sections | References section in project (incl. tag-matched references) — Reference material below tasks | `use/desktop.md` | P | **Present** | PRJ-06 (t-project.js) |  |
| 117 | Projects & sections | Project notes / support material — Planning notes | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 118 | Projects & sections | Sections: add, rename, delete, reorder, + add task in section — Headings inside a project | `use/desktop.md` | P | **Present** | PRJ-07 (t-project.js) |  |
| 119 | Projects & sections | Columns view of sections with drag between — Side-by-side sections | `use/desktop.md` | DbD | **Different by design** | — | Kanban view with its own buckets instead of a Columns-by-section toggle. |
| 120 | Projects & sections | Project start and due dates (Timeline span) — Project bars on Timeline | `use/desktop.md` | P | **Present** | PRJ-08 (t-project.js) |  |
| 121 | Projects & sections | Project review date — Tickler for project review | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 122 | Projects & sections | Complete project (tasks completed, Completed section, Reactivate) — Header ⋯ menu | `use/desktop.md` | P | **Present** | ORG-17 (t-organize.js) |  |
| 123 | Projects & sections | Duplicate project (sections and tasks, fresh copy) — Template projects | `use/reusable-lists.md` | P | **Present** | PRJ-09 (t-project.js) |  |
| 124 | Projects & sections | Convert project to section of another project — Move simple project into destination; Undo | `use/desktop.md` | P | **Present** | ADD-09 (t-misc.js), R2-124 (t-r2.js), R2-124b (t-r2.js), R3-124 (t-r3.js) |  |
| 125 | Projects & sections | Create project from task (+ turn checklist items into tasks) — Expansion option, original trashed | `use/desktop.md` | P | **Present** | PRJ-10 (superseded) (t-project.js), R2-125 (t-r2.js) |  |
| 126 | Projects & sections | Priority (starred) projects at top of area — Up to five | `use/mobile.md` | P | **Present** | PRJ-11 (t-project.js) |  |
| 127 | Projects & sections | Project colour with Use Area colour inheritance — Override or inherit | `use/areas-people.md` | P | **Present** | PRJ-12 (t-project.js) |  |
| 128 | Projects & sections | Link calendar event to project — Next scheduled commitment reference | `use/calendar-integration.md` | P | **Present** | R3-128 (t-r3.js) |  |
| 129 | Projects & sections | Deleting a project keeps its tasks (detached) — No cascading delete | `use/gtd-workflow.md` | DbD | **Different by design** | — | Trashing a project can take its tasks along (restorable together) instead of detaching them. |
| 130 | Areas, contexts, tags, people | Areas create, rename, colour, delete (tasks kept) — Responsibility buckets | `use/areas-people.md` | P | **Present** | PRJ-12 (t-project.js) |  |
| 131 | Areas, contexts, tags, people | Area filter Selected → Excluded → Off across views; Inbox unified — Global area switcher | `use/areas-people.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 132 | Areas, contexts, tags, people | Area switcher control location (sidebar bottom / mobile header) — Single dropdown summary with reset | `use/areas-people.md` | DbD | **Different by design** | — | Per-area toggle buttons in the sidebar (selected/excluded/off, 0 clears) instead of one dropdown. |
| 133 | Areas, contexts, tags, people | Area keyboard 1–9 and 0 — Switch/clear area filter | `use/keyboard-shortcuts.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 134 | Areas, contexts, tags, people | Contexts view: click to filter, Ctrl-click multi-select, All/Any — Context/tag browser with task list | `use/desktop.md` | P | **Present** | AR-02 (t-areas.js), R2-134 (t-r2.js) |  |
| 135 | Areas, contexts, tags, people | Drag task onto a context to add it — Undo toast | `use/desktop.md` | P | **Present** | AR-03 (t-areas.js) |  |
| 136 | Areas, contexts, tags, people | Parent context includes children — @work matches @work/meetings | `use/contexts-tags.md` | P | **Present** | AR-04 (t-areas.js) |  |
| 137 | Areas, contexts, tags, people | Context/tag manager (add before use, rename, merge, delete) — Settings → Manage | `use/contexts-tags.md` | P | **Present** | AR-05 (t-areas.js) |  |
| 138 | Areas, contexts, tags, people | People manager (notes, reference link, task count → search) — Reusable assignees | `use/areas-people.md` | P | **Present** | AR-06 (t-areas.js) |  |
| 139 | Areas, contexts, tags, people | Assigned to field with New Person — Create while assigning | `use/areas-people.md` | P | **Present** | AR-06 (t-areas.js) |  |
| 140 | Areas, contexts, tags, people | person:"Name" search (assignee or @name context) — Combined person list | `use/areas-people.md` | P | **Present** | AR-04c (t-areas.js) |  |
| 141 | Areas, contexts, tags, people | Saved Context filters (statuses, exclude projects) — Reusable context views and widget lists | `use/contexts-tags.md` | P | **Present** | AR-07 (t-areas.js), R2-134 (t-r2.js) |  |
| 142 | Areas, contexts, tags, people | Autocomplete includes contexts from completed tasks — Suggestions while typing | `use/contexts-tags.md` | P | **Present** | CAP-08 (t-capture.js) |  |
| 143 | Dates & status rules | Dates never change status (except Inbox + start → Next) — Status and dates separate | `use/gtd-workflow.md` | P | **Present** | CAP-06 (t-capture.js) |  |
| 144 | Dates & status rules | Start date defers availability (timed start hides until time) — Defer gate | `use/gtd-workflow.md` | P | **Present** | DT-01 (t-dates.js) |  |
| 145 | Dates & status rules | Someday/Waiting keep status when dated — Ticklers and follow-ups | `use/gtd-workflow.md` | P | **Present** | DT-01 (t-dates.js) |  |
| 146 | Dates & status rules | Review date tickler — Surfaces in Review Due | `use/gtd-workflow.md` | P | **Present** | FOC-04b (t-focus.js), FOC-04 (t-focus.js) |  |
| 147 | Dates & status rules | Relative start lead time follows due date (incl. recurrence) — Offset is source of truth | `use/gtd-workflow.md` | P | **Present** | DT-02 (t-dates.js) |  |
| 148 | Dates & status rules | Due date deadline emphasis and overdue styling — Display, sorting pressure | `use/gtd-workflow.md` | P | **Present** | DT-03 (t-dates.js) |  |
| 149 | Dates & status rules | Recurring task without start stays hidden until next date — Different from one-off due tasks | `use/recurring-tasks.md` | P | **Present** | DT-04 (t-dates.js) |  |
| 150 | Dates & status rules | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) — Beside month grid | `use/desktop.md` | P | **Present** | DT-05 (t-dates.js) |  |
| 151 | Recurrence | Daily / weekly / monthly / yearly with Repeat every N — Recurrence field | `use/recurring-tasks.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 152 | Recurrence | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) — Custom monthly patterns | `use/recurring-tasks.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 153 | Recurrence | Month-end anchor (31st → last day; 30th returns after Feb) — Anchor day | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 154 | Recurrence | Strict (fixed cadence, skip missed on late completion) — Default strategy | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 155 | Recurrence | Repeat after completion — Next from completion day | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 156 | Recurrence | Ends: Never / On date / After N (count includes current) — Stop series | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 157 | Recurrence | Skip this occurrence (fixed schedule only) — Archive without completing, create next | `use/recurring-tasks.md` | P | **Present** | RC-03 (t-dates.js) |  |
| 158 | Recurrence | Reset checklist for next occurrence (toggle, default on) — Checklist carry-over control | `use/recurring-tasks.md` | P | **Present** | RC-03 (t-dates.js) |  |
| 159 | Recurrence | Undated recurring task gets next start from completion day — No deadline added | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 160 | Recurrence | Show future occurrences in Calendar (preview only) — Planning preview | `use/recurring-tasks.md` | P | **Present** | RC-04 (t-dates.js) |  |
| 161 | Recurrence | Complete with actual earlier time affects next date — Right-click complete / long-press Done | `use/recurring-tasks.md` | P | **Present** | RC-03 (t-dates.js), RC-03b (t-dates.js), R2-161 (t-r2.js) |  |
| 162 | Recurrence | Recurrence icon visible with details hidden; full description in details — Row icon + description | `use/desktop.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 163 | Reminders & notifications | Due and start reminders at explicit times — Device notifications | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 164 | Reminders & notifications | Before-start alert 5/15/30/60 min — Optional lead | `use/desktop.md` | P | **Present** | RM-02 (t-dates.js) |  |
| 165 | Reminders & notifications | Advance due reminder 5m … 1 week — One alert before due time | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 166 | Reminders & notifications | Repeat reminder after due (5–60 min) — Nag until handled | `use/desktop.md` | P | **Present** | RM-02 (t-dates.js) |  |
| 167 | Reminders & notifications | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only — Reminder mode | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 168 | Reminders & notifications | Morning briefing and evening review digests — Separate switches and times | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 169 | Reminders & notifications | Weekly review reminder (day/time) — Notification to start review | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | Pa | **Present** | R8-170srv (r8-server.js), R8-170sw (r8-server.js), R8-170ui (superseded) (r8-server.js), R9-170e2e (r9-server.js) | Builders' note ("(1) fixed, (2) in progress") confirmed, and (2) is finished in b99e899: the server scheduler now uses server/src/push-reminders.js. End to end in the PWA build (what the sync server and the Docker image serve), headful Chromium under Xvfb (R9-170e2e): Settings → Reminders shows "Turn on for this device"; with notification permission and a PushManager stubbed to hand out an endpoint at the auditor's local HTTPS fake push service, the button says "Done. Reminders now reach this device even when Trellis is closed." and the real server stores the subscription. The server then pushes, encrypted (own RFC 8291 decryption) with a valid VAPID JWT: a task with only a timed due date as "Due HH:MM", a date-only due date as "Due today" at the device's chosen time (A28), a timed start as "Starts"; not a task whose reminder mode is "skip". The real service worker shows the pushed reminder as a notification with Complete / Snooze 10 min. Switching "Remind at a timed due date" off in the app re-sends this device's preferences (still one subscription), after which a new timed-due task is no longer pushed while an explicit reminder still is. The round-8 server and SW tests also still pass (R8-170srv now pushes the plain timed due date; R8-170sw Complete works). Not verified against real push services (FCM, Mozilla autopush, Apple); the fake follows the protocol (TLS, aes128gcm, VAPID). |
| 171 | Reminders & notifications | App icon badge (iPhone/iPad) — Count on icon | `use/mobile.md` | N/A | **N/A (web)** | — | App icon badge |
| 172 | Reviews | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) — Guided steps; empty steps skipped | `use/weekly-review.md` | P | **Present** | RV-01 (t-review.js) |  |
| 173 | Reviews | Stale items (14+ days, inactive projects; future review/start excluded) — Catch drift | `use/weekly-review.md` | P | **Present** | RV-02 (t-review.js) |  |
| 174 | Reviews | Projects step: add next action with quick-add, Save & edit, complete project in review — Without leaving the review | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 175 | Reviews | Waiting step follows review/start date — Not due yet folded | `use/weekly-review.md` | P | **Present** | ORG-02 (t-organize.js), RV-03 (t-review.js) |  |
| 176 | Reviews | Someday step with Not due yet group — Activate or delete | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 177 | Reviews | Complete screen: week look-back counts and system status lines — Completed actions, projects moved, estimates/time | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 178 | Reviews | Share my reflection card (PNG with note) — Optional share image | `use/weekly-review.md` | P | **Present** | RV-05 (t-review.js), R2-178 (t-r2.js), R3-178 (t-r3.js) |  |
| 179 | Reviews | Review resumes at saved step — Persisted step | `use/daily-review.md` | P | **Present** | RV-01 (t-review.js) |  |
| 180 | Reviews | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) — Lightweight reset; Focus step toggle | `use/daily-review.md` | P | **Present** | RV-04 (t-review.js) |  |
| 181 | Reviews | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | P | **Present** | RV-01 (t-review.js) |  |
| 182 | Reviews | AI review analysis (Someday, Archive, Break down, Keep) — Suggestions in stale step | `use/weekly-review.md` | P | **Present** | R6-182 (t-r6.js) | Was Different by design. With the web provider, the weekly review's stale step has Suggest with AI. It shows one suggestion per task (Move to Someday / Archive / Break down / Keep) with a reason; nothing changes until Apply, and Apply carries out the suggestion (R6-182). Local OpenAI-compatible server; not verified against the real services. |
| 183 | Search & filters | Global search with / and Ctrl/Cmd+K — Search tasks and projects | `use/desktop.md` | P | **Present** | SR-01 (t-review.js) |  |
| 184 | Search & filters | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation — Search grammar | `use/desktop.md` | P | **Present** | AR-04 (t-areas.js), AR-04b (t-areas.js) |  |
| 185 | Search & filters | Date values today, tomorrow, 7d, 2w, 1m, ISO — Relative dates | `use/desktop.md` | P | **Present** | AR-04 (t-areas.js) |  |
| 186 | Search & filters | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) — Optional text | `use/desktop.md` | P | **Present** | SR-02 (t-review.js), R2-186 (t-r2.js) |  |
| 187 | Search & filters | Saved searches in sidebar; delete; own sort — Shortcuts for queries | `use/desktop.md` | P | **Present** | SR-03 (t-review.js) |  |
| 188 | Calendar | Month, Week, Day, Schedule views — Planning surface | `use/calendar-integration.md` | P | **Present** | CAL-01 (t-calendar.js) |  |
| 189 | Calendar | Week view 2–7 days — Day-count control | `use/calendar-integration.md` | P | **Present** | CAL-01 (t-calendar.js) |  |
| 190 | Calendar | Timed due markers; date-only in all-day lane — Deadlines vs work blocks | `use/desktop.md` | P | **Present** | CAL-02 (t-calendar.js) |  |
| 191 | Calendar | Drag to reschedule / resize blocks (5-min snap) — Direct manipulation | `use/mobile.md` | P | **Present** | CAL-02b (t-calendar.js), R2-191 (t-r2.js) |  |
| 192 | Calendar | Plan next actions panel (Day/Week) — Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | P | **Present** | CAL-03 (t-calendar.js) |  |
| 193 | Calendar | Schedule existing or new task with conflict check; earliest free slot — Uses estimate as duration | `use/calendar-integration.md` | P | **Present** | CAL-03 (t-calendar.js) |  |
| 194 | Calendar | Completed toggle (done tasks on completion day, muted, not draggable) — Look back | `use/calendar-integration.md` | P | **Present** | CAL-04 (t-calendar.js) |  |
| 195 | Calendar | Calendar state in URL (view, date, month) — Bookmarkable windows | `use/calendar-integration.md` | P | **Present** | CAL-05 (superseded) (t-calendar.js), R2-195 (superseded) (t-r2.js), R3-195 (t-r3.js), R4-195race (t-r4.js) | Round-3 race fixed: a bookmark opened 200 ms after a view change in another tab shows its own view/date and keeps it (R4-195race); reload and bookmarks keep the window (R3-195). |
| 196 | Calendar | Remove from calendar (task menu) — Clear schedule | `use/desktop.md` | P | **Present** | CAL-06 (t-calendar.js) |  |
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | P | **Partial** | R5-197 ✗ (t-r5.js), R9-197reload ✗ (t-r9.js) | Regression in b99e899. Subscribing works as in round 8: Settings → Calendar → iCal URL, fetched through the sync server when the host sends no CORS headers, timed and all-day events read-only in the week view, not tasks; the server refuses loopback / metadata / file: and non-calendar bodies (R5-197). But after a reload the subscribed calendar shows nothing: the feed is still listed and its events are still cached in localStorage (trellis-vx-ics-v1), yet listCalEvents() returns no events and the grid is empty, also 3 s later, and no refetch is made (R5-197, R9-197reload). The same test passes on the round-8 tree (control run, dbg-r9-cmp.js). Likely cause: js/calendar/subscriptions.js registers its calendar overlay in a setTimeout(0) at load and reads S.settings.vxIcs before the settings are loaded in this build, so the overlay is never registered until the subscription list is changed. |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | P | **Present** | R2-198 (t-r2.js), R3-128 (t-r3.js) |  |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | P | **Present** | R3-199 (t-r3.js) |  |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | P | **Partial** | R3-200 ✗ (t-r3.js), R9-197reload ✗ (t-r9.js) | Category calendars, toggles and feed colours work right after subscribing (R3-200: one toggle each for Work / Family, hiding Family hides its events, colours #22AA88 used). After a reload the category chips and events are gone (same regression as row 197; R3-200 times out waiting for the "Work" chip, R9-197reload). |
| 201 | Calendar | Push tasks to device calendar (one-way) — Dedicated Mindwtr calendar | `use/calendar-integration.md` | DbD | **Different by design** | — | Mirrors reminders to Google Calendar through the connector instead of pushing tasks to a device calendar. |
| 202 | Calendar | Calendar subscription feed from the server (generate, regenerate, revoke) — Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | P | **Present** | SRV-09 (server-tests.js) |  |
| 203 | Board & Timeline | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status — Kanban by status | `use/desktop.md` | P | **Present** | BRD-01 (t-calendar.js) |  |
| 204 | Board & Timeline | Manual card order per column — Cleared when status changes | `use/desktop.md` | P | **Present** | BRD-01 (t-calendar.js) |  |
| 205 | Board & Timeline | Board search and quick filters (contexts/tags tri-state, due, projects) — Narrow cards | `use/desktop.md` | P | **Present** | BRD-02 (t-calendar.js) |  |
| 206 | Board & Timeline | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize — Global dated overview | `use/desktop.md` | P | **Present** | BRD-03 (t-calendar.js), R2-206 (t-r2.js), R3-206 (t-r3.js) |  |
| 207 | Board & Timeline | Timeline vertical reorder shares project order — Keyboard reordering | `use/desktop.md` | P | **Present** | BRD-03 (t-calendar.js), R2-207 (t-r2.js) |  |
| 208 | Import, export, backup | Export backup (JSON) — Full data file | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 209 | Import, export, backup | Restore backup (validate, summary, replace, Undo) — Local replacement | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 210 | Import, export, backup | Merge backup (newer wins, deletions kept) — Combine instances | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 211 | Import, export, backup | Recovery snapshots list — Roll back import/restore later | `data-sync/backup-restore.md` | P | **Present** | IMP-08 (t-import.js), R2-211 (t-r2.js) |  |
| 212 | Import, export, backup | Export Mindwtr CSV / Import Mindwtr CSV — Spreadsheet round trip | `import/mindwtr-csv.md` | P | **Present** | IMP-02 (t-import.js) |  |
| 213 | Import, export, backup | Todoist CSV and ZIP import — Projects, sections, labels, subtasks as checklist | `import/todoist.md` | P | **Present** | IMP-03 (t-import.js), IMP-03z (t-import.js), R2-213 (t-r2.js), R2-213s (t-r2.js) |  |
| 214 | Import, export, backup | TickTick CSV and ZIP import — Folders → areas, lists → projects | `import/ticktick.md` | P | **Present** | IMP-04 (t-import.js), R2-214 (t-r2.js) |  |
| 215 | Import, export, backup | DGT GTD JSON and ZIP import — Folders, contexts, checklists | `import/dgt-gtd.md` | P | **Present** | IMP-05 (t-import.js), R2-215 (t-r2.js) |  |
| 216 | Import, export, backup | OmniFocus CSV / JSON / ZIP import — Folders, defer → start, flags | `import/omnifocus.md` | P | **Present** | IMP-06 (t-import.js), R2-216 (t-r2.js) |  |
| 217 | Import, export, backup | Apple Reminders import — iOS list import | `data-sync/index.md` | N/A | **N/A (web)** | — | Apple Reminders needs iOS |
| 218 | Import, export, backup | Export as TaskNotes (ZIP of Markdown) — Obsidian TaskNotes plugin | `data-sync/index.md` | P | **Present** | IMP-09 (t-import.js), R2-218 (t-r2.js) |  |
| 219 | Import, export, backup | Import preview with counts and warnings; Undo import — Verify or roll back | `import/index.md` | P | **Present** | IMP-03 (t-import.js) |  |
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | DbD | **Different by design** | IMP-07 (t-import.js), R9-bigsync (r9-server.js), R9-clamp (r9-server.js) | In-app column mapper instead of a conversion script. |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | P | **Present** | IMP-08 (t-import.js), R2-221 (t-r2.js) |  |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | Nat | **Native — not testable here** | — | folder provider available only under Tauri |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | P | **Present** | PWA-02 (pwa-tests.js) | WebDAV two-device round trip as before (PWA-02). The round-7 flake is fixed (builders' W10D-05 confirmed): the auditor's second-device script ran 30 times, 6 in parallel, while the other lanes were running. 27 runs completed and all 27 delivered device A's task to device B on the first sync. The other 3 runs stopped before the test because of random-port clashes in the harness. In round 7 it failed 2 times in about 22 runs. |
| 224 | Sync | Self-hosted server sync (GET/PUT /v1/data, server-side merge) — Own sync endpoint | `data-sync/self-hosted-cloud.md` | P | **Present** | SRV-01 (server-tests.js), PWA-04 (pwa-tests.js) |  |
| 225 | Sync | Dropbox OAuth sync — App-folder sync | `data-sync/dropbox.md` | DbD | **Different by design** | — | Google Drive (connector) instead of Dropbox OAuth. |
| 226 | Sync | iCloud / CloudKit sync — Apple-only native sync | `data-sync/icloud.md` | N/A | **N/A (web)** | — | iCloud/CloudKit |
| 227 | Sync | Per-item merge with tombstones and delete-vs-live window — Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | P | **Present** | R2-227 (t-r2.js), SRV-01b (server-tests.js), SRV-01c (server-tests.js) |  |
| 228 | Sync | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) — Background sync schedule | `data-sync/index.md` | P | **Present** | R3-228 (t-r3.js), PWA-04 (pwa-tests.js) | Tested on the claude.ai page with a connector fake that forwards every tool call to the real sync server's MCP endpoint. |
| 229 | Sync | Sync status, last sync, history, conflict count — Settings → Sync | `data-sync/index.md` | P | **Present** | SY-01 (t-misc.js) |  |
| 230 | Sync | Settings sync options (choose groups) — Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | P | **Present** | SY-02 (t-misc.js), R3-230 (t-r3.js) | Groups differ from Mindwtr's (theme stays per device; AI settings have no group) but the user can pick groups and the choice is honoured on send and apply. |
| 231 | Sync | Sync encryption (passphrase, AES-256-GCM) — End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | P | **Present** | SY-01 (t-misc.js), SRV-10 (server-tests.js) |  |
| 232 | Sync | Server REST tasks: list/filter, create, get, patch, delete, complete, archive — Cloud API convenience routes | `developers/cloud-api.md` | P | **Present** | SRV-02 (server-tests.js), R4-SRV-qa (t-r4.js) | REST `input` now parses with the user's synced quick-add style (default Mindwtr: #tag, +Project; follows a switch to Trellis syntax) — R4-SRV-qa. |
| 233 | Sync | Server REST projects CRUD — Cloud API | `developers/cloud-api.md` | P | **Present** | SRV-03 (server-tests.js) |  |
| 234 | Sync | Server REST areas and sections — Cloud API | `developers/cloud-api.md` | P | **Present** | SRV-04 (server-tests.js), SRV-04b (server-tests.js) |  |
| 235 | Sync | Server search endpoint — GET /v1/search | `developers/cloud-api.md` | P | **Present** | SRV-05 (server-tests.js) |  |
| 236 | Sync | Server capture webhook + capture-only tokens + captureId replay — POST /v1/capture | `power-users/capture-webhook.md` | P | **Present** | SRV-06 (server-tests.js), SRV-06b (server-tests.js), SRV-06c (server-tests.js) |  |
| 237 | Sync | Server attachments and orphan cleanup — /v1/attachments/… | `developers/cloud-api.md` | P | **Present** | SRV-07 (server-tests.js) |  |
| 238 | Sync | Server ETag / If-Match on task and project reads — Optimistic concurrency | `developers/cloud-api.md` | P | **Present** | SRV-02 (server-tests.js) |  |
| 239 | Sync | Server MCP adapter — AI clients via your server | `power-users/mcp.md` | P | **Present** | SRV-08 (server-tests.js) |  |
| 240 | Sync | HTTPS required except private hosts — Transport rule | `data-sync/self-hosted-cloud.md` | P | **Present** | PWA-03 (pwa-tests.js) |  |
| 241 | Sync | Workspaces (separate libraries) — Personal/Work switcher | `use/desktop.md` | P | **Present** | SY-03 (t-misc.js), R3-241 (t-r3.js), R4-241 (t-r4.js), R4-241b (t-r4.js) | Round-4 leak fixed (7d67c22, w5dServer and issue sources now per workspace). Personal and an isolated Work each sync to their own real server. Personal's later sync no longer reaches Work's server, Work tasks keep their workspace, and a second device on Work's server gets only Work (R4-241). Separate libraries, per-workspace settings, reminders only for the open workspace and the title "— Work" still work (R3-241, R4-241b). Dropbox/OneDrive per-workspace credentials are unverified against the real services. |
| 242 | Sync | Desktop proxy URL — HTTP(S) proxy for sync | `data-sync/index.md` | N/A | **N/A (web)** | — | Desktop proxy setting |
| 243 | Sync | Diagnostics / debug logs export — Bug report logs | `data-sync/diagnostics-logs.md` | P | **Present** | SY-01d (t-misc.js), R2-243 (t-r2.js) |  |
| 244 | Integrations | Email capture (desktop IMAP folder watch) — Each message → Inbox task | `power-users/email-capture.md` | DbD | **Different by design** | — | Gmail label import through the connector instead of an IMAP folder watch. |
| 245 | Integrations | Email forwarding to self-hosted capture — n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | P | **Present** | SRV-06 (server-tests.js) |  |
| 246 | Integrations | Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents | `power-users/apple-shortcuts.md` | Nat | **Native — not testable here** | — | Apple Shortcuts via deep links |
| 247 | Integrations | Obsidian vault tasks (watch, deep links, limited write-back) — Desktop file integration | `power-users/obsidian.md` | P | **Present** | R3-247 (t-r3.js), R4-247 (t-r4.js), R5-247 (t-r5.js) | Vault watch, write-back and deep links (R4-247). The inline #tag now stays visible in the title and is still a tag, a rescan does not duplicate, and write-back keeps the tag in the note (R5-247). Needs Chromium (File System Access API); other browsers keep the one-time import. |
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | P | **Present** | R8-248 (r8-server.js), W12S-03 (server/test/w12-sources.test.js) | Was Different by design. Mindwtr's documented recipe is Jira Automation "Send web request" to the self-hosted server's POST /v1/tasks. Trellis's sync server accepts that same request (Bearer token, JSON {title, props}) and the task lands in the Inbox titled "ABC-123 - Fix the \"login\" redirect". The new incoming-webhook URL (POST /hooks/in/<secret>, no token) also creates the task with the Jira link in its notes (R8-248). Wart: Mindwtr's exact body puts the link in props.description, which Trellis drops silently; props.notes keeps it. (Wave 12, builder: the wart is fixed — the server reads Mindwtr's props.description as the notes when props.notes is absent; W12S-03 in server/test/w12-sources.test.js.) |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | Nat | **Native — not testable here** | — | local capture endpoint in apps |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | P | **Present** | R3-SRV-250 (r3-server.js), R4-SRV-qa (t-r4.js), R4-SRV-mcp-qa (r4-server.js) | Local stdio helper and cloud mode, read-only by default; quick-add now uses the user's style from the synced settings (R4-SRV-mcp-qa, R3-SRV-BUG-qa). |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | P | **Present** | INT-02 (t-misc.js), R2-254 (t-r2.js) |  |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | P | **Present** | INT-03 (t-misc.js), R2-254 (t-r2.js) |  |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | P | **Present** | R6-256 (t-r6.js) | Was Different by design (host model only). In wave 8 the plain web page can use the user's own Anthropic or OpenAI-compatible endpoint (Settings → AI). Clarify with AI in the clarify wizard sends one request with the item to that provider and shows a next action plus contexts and tags. Nothing changes until Apply, which puts the next action into the title (R6-256). Tested against a local OpenAI-compatible server (the setup Mindwtr documents for llama.cpp, Ollama and LM Studio); not verified against the real OpenAI or Anthropic services. |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | P | **Present** | R6-257 (t-r6.js) | Was Different by design. With the web provider, Suggest steps in the task panel offers three steps with checkboxes, and only the chosen steps become checklist items (R6-257). Local OpenAI-compatible server; not verified against the real services. |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | P | **Present** | R6-258 (t-r6.js), R7-258 (t-r7.js) | Builders' wave-9 claim confirmed. Quick Add part as in round 6 (R6-258). New: with "Suggest while typing" on, the task panel shows "Suggest contexts, tags and time" under the title. One request with the title goes to the user's provider; the chips are existing contexts and tags only, plus the estimate rounded to a preset (14 → 15). Nothing changes until a chip is clicked; clicked chips are applied and saved (after reload), unclicked ones are not. A pause after editing the title asks again with the new title. With the switch off the panel shows nothing (R7-258). Tested against a local OpenAI-compatible HTTP server; not verified against the real services. |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | P | **Present** | R6-259 (t-r6.js), R7-259 (t-r7.js) | Builders' wave-9 claim confirmed against a real local HTTP server (not an in-page mock). Settings → AI now offers Anthropic, OpenAI-compatible and Google Gemini. Request timeout 30/60/120/300 s is enforced: with 30 s chosen, an endpoint that answers after 45 s stops at 30 s with a clear message. Reasoning effort (default/low/medium/high) is sent as reasoning_effort (OpenAI-compatible), output_config.effort (Anthropic) and a thinking budget (Gemini). "Load models" does GET <base>/models with the key and fills a pick list (Gemini lists only generateContent models). Extra request parameters must be a JSON object (invalid input refused) and are merged into every chat request, also from Breakdown. Gemini uses generateContent with x-goog-api-key, and Breakdown works through it. These settings stay on the device. From round 6: AES-GCM key storage, not synced (R6-259, R7-259). Not verified against the real OpenAI/Anthropic/Gemini services or their CORS rules; there is no separate "Copilot model" setting. |
| 260 | Keyboard shortcuts — Standard preset | / open search — Focus search | `use/keyboard-shortcuts.md` | P | **Present** | SR-01 (t-review.js) |  |
| 261 | Keyboard shortcuts — Standard preset | ? shortcut help (with quick-add table) — Preset-specific sheet | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 262 | Keyboard shortcuts — Standard preset | gi / gn / gf — Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 263 | Keyboard shortcuts — Standard preset | j / k move selection; Enter open — Row navigation | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 264 | Keyboard shortcuts — Standard preset | Shift+Enter edit selected — Open in edit mode | `use/desktop.md` | DbD | **Different by design** | KB-02 (t-misc.js) | The drawer is always editable, so Enter opens it in edit state; no separate Shift+Enter edit mode. |
| 265 | Keyboard shortcuts — Standard preset | e mark done/undone — Toggle completion | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 266 | Keyboard shortcuts — Standard preset | x select for bulk — Selection | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 267 | Keyboard shortcuts — Standard preset | S toggle Today's Focus — Focus star | `use/keyboard-shortcuts.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 268 | Keyboard shortcuts — Standard preset | F2 rename — Inline rename | `use/keyboard-shortcuts.md` | P | **Present** | KB-02 (t-misc.js) |  |
| 268b | Keyboard shortcuts — Standard preset | Delete key (#) moves the task to Trash — Move to Trash | `use/desktop.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 269 | Keyboard shortcuts — Standard preset | z and Ctrl/Cmd+Z undo last complete/delete — Undo | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 270 | Keyboard shortcuts — Standard preset | s then i/n/w/s/d/a sets status with undo toast — Status chords | `use/keyboard-shortcuts.md` | P | **Present** | KB-03 (t-misc.js) |  |
| 271 | Keyboard shortcuts — Standard preset | a / o / Insert add task (contextual) — Focus add input | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 272 | Keyboard shortcuts — Standard preset | 1–9 area, 0 clear; Shift+A chord — Area filter keys | `use/keyboard-shortcuts.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 273 | Keyboard shortcuts — Standard preset | Ctrl+\\ focus mode; Ctrl+Shift+C density — Layout keys | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 274 | Keyboard shortcuts — Standard preset | Ctrl+Alt+S manual sync — Run sync | `use/keyboard-shortcuts.md` | P | **Present** | KB-04 (t-misc.js) |  |
| 275 | Keyboard shortcuts — Standard preset | Ctrl/Cmd+C copy highlighted task title(s) — Clipboard | `use/keyboard-shortcuts.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 276 | Keyboard shortcuts — Standard preset | Arrow navigation sidebar → project list → tasks — Pane traversal | `use/keyboard-shortcuts.md` | P | **Present** | KB-05 (t-misc.js), R2-276 (t-r2.js) |  |
| 277 | Keyboard shortcuts — Standard preset | Context menu keys (Shift+F10, arrows, Enter, Esc) — Keyboard context menu | `use/keyboard-shortcuts.md` | P | **Present** | ORG-15 (t-organize.js) |  |
| 278 | Keyboard shortcuts — Vim preset | Vim j/k, Enter, e edit, x done, dd delete — Vim bindings | `use/desktop.md` | P | **Present** | KB-06 (t-misc.js) |  |
| 279 | Keyboard shortcuts — Vim preset | Vim yy / yi copy title / title+description — Clipboard | `use/desktop.md` | P | **Present** | KB-06 (t-misc.js) |  |
| 280 | Keyboard shortcuts — Vim preset | Vim l / h pane navigation — Projects pane | `use/keyboard-shortcuts.md` | P | **Present** | KB-05 (t-misc.js), R2-276 (t-r2.js) |  |
| 281 | Keyboard shortcuts — Emacs preset | Emacs keybinding preset — Third preset | `use/desktop.md` | P | **Present** | KB-07 (t-misc.js) |  |
| 282 | Settings | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) — Theme picker | `use/desktop.md` | P | **Present** | SET-01p (t-misc.js), R2-282 (t-r2.js) |  |
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | Pa | **Partial** | R8-283 (t-r8.js) | Was N/A (web). Reclassified: a web page can offer a font choice (CSS font names, or the Local Font Access API in Chromium), and Trellis does. Appearance → Font family has Theme default / System / Serif / Rounded / Monospace / Extra readable, and choosing Serif changes the interface font (R8-283). Missing: picking one specific installed font as Mindwtr does (there is no font-name field or list of installed fonts). |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | P | **Present** | SET-02 (t-misc.js), R3-285 (t-r3.js), R4-285 (t-r4.js), R5-285 (t-r5.js), R5-285b (t-r5.js), R5-285pwa (t-r5.js), R6-285 (t-r6.js), R6-285keys (t-r6.js), R6-285pwa (t-r6.js), R7-285rec (t-r7.js) | The round-6 leftovers are fixed (builders' wave-9 claim confirmed). In all 28 non-English languages the repeat summary is translated: for example German "Alle 2 Wochen am Mi · 5-mal · Vorkommen 1 · dann 2. Dez., …", Japanese "2週間ごと（水） · 5回 · …". So are the repeat-unit select ("Stunden, Tage, Wochen…"), the quick-add "(new project)" chip and the Quick add settings examples (R7-285rec). The 23-screen DOM scan now leaves 0.2–0.6% English (503 reference sentences); what is left is the product name "Microsoft To Do" (R6-285 re-run). All locales have every one of the 5,277 English keys (R6-285keys). The PWA loads languages on demand and Hebrew is right-to-left (R6-285pwa). |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | P | **Present** | SET-03 (t-misc.js), R2-286 (t-r2.js) |  |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | P | **Present** | SET-04 (t-misc.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | P | **Present** | SET-05 (t-misc.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | P | **Present** | SET-06a (t-misc.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | P | **Present** | SET-06 (t-misc.js), R2-292 (t-r2.js) |  |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | P | **Present** | CL-02 (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | P | **Present (fixed)** | SET-07 (t-misc.js), R3-295 ✗ (t-r3.js), R9-A37scroll ✗ (t-r9.js), W12U-01 (wave12-ui.smoke.js) | Editor layout settings still work (visible fields, "Show more fields", Pop-up centred, Preview/Edit control, kept after reload; R3-295, SET-07). Regression: the In-row editor is placed too low when opening the task scrolls the list. For a task near the end of Next Actions the editor starts 66 px below its row, leaving an empty band and covering the rows below (R3-295; round-8 tree: 4 px, dbg-r8-295.js; screenshot dbg-r9-295.png). The position is computed before the list scrolls and is not updated afterwards. With the Mindwtr look the gap is 29 px (R9-A37scroll). (Wave 12, builder: fixed — the In-row editor is re-measured after the later render hooks and whenever the list or the editor changes size, so it starts 4 px under its row for tasks at the top, middle and end of a scrolled list, in the plain In-row mode and the Mindwtr and Things looks; W12U-01 in wave12-ui.smoke.js.) |
| 296 | Settings | Manage Areas / People / Contexts / Tags / Someday sections — One place for metadata | `use/desktop.md` | P | **Present** | SET-08 (t-misc.js) |  |
| 297 | Settings | Default schedule time — Prefills manual scheduling | `use/daily-review.md` | P | **Present** | CAL-03b (t-calendar.js), R2-297 (t-r2.js) |  |
| 299 | Settings | Keyboard preset selector — Standard / Vim / Emacs | `use/desktop.md` | P | **Present** | KB-07 (t-misc.js) |  |
| 300 | Settings | Global quick-add shortcut setting — Change or disable | `use/desktop.md` | Nat | **Native — not testable here** | — | global shortcut setting |
| 301 | Settings | Launch at startup, tray, close behaviour, window decorations — Desktop window options | `use/desktop.md` | Nat | **Native — not testable here** | — | autostart/tray/window options |
| 302 | Settings | App lock (biometrics) — Lock on open/background | `use/desktop.md` | N/A | **N/A (web)** | — | Biometric app lock |
| 303 | Settings | About: version, check for updates, send feedback — About page | `use/desktop.md` | P | **Present** | SET-09 (t-misc.js) |  |
| 304 | Settings | Settings layout as categorised page — General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | P | **Present** | SET-01 (t-misc.js) |  |
| 305 | Accessibility & i18n | Keyboard focus outlines, aria labels, aria-live toasts — Accessible controls | `use/desktop.md` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 306 | Accessibility & i18n | Reduced motion — Respect OS setting | `—` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 307 | Accessibility & i18n | Screen-reader row actions (swipe equivalents) — Actions menu per row | `use/mobile.md` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 308 | Accessibility & i18n | Translations and RTL languages (Arabic, Persian) — Localised UI | `use/desktop.md` | P | **Present** | SET-02 (t-misc.js), R3-308 (t-r3.js), R4-285 (t-r4.js) | RTL works in Arabic and Persian: dir=rtl, mirrored layout, no sideways scroll at 400 px (R3-308, R4-285). Translation completeness is counted under 285. |
| 310 | Platforms | Desktop app (Windows, macOS, Linux) — Native Tauri app | `start/desktop-installation.md` | Nat | **Native — not testable here** | — | Tauri desktop app |
| 311 | Platforms | Mobile apps (Android, iOS) — Native app | `start/mobile-installation.md` | Nat | **Native — not testable here** | — | Capacitor mobile app |
| 312 | Platforms | Web app / PWA (manifest, service worker, offline shell) — Browser install | `power-users/web-app-pwa.md` | P | **Present** | PWA-01 (pwa-tests.js) |  |
| 313 | Platforms | Browser local storage — Origin-scoped data | `power-users/web-app-pwa.md` | P | **Present** | PLT-01 (t-misc.js) |  |
| 314 | Platforms | Offline use of the page — Works without network | `power-users/web-app-pwa.md` | P | **Present** | PWA-01 (pwa-tests.js) |  |
| 315 | Platforms | Docker self-hosting — Web app and sync server | `power-users/docker-deployment.md` | P | **Present** | R3-SRV-315 (r3-server.js) | Unverified part: `docker build` was not run (no Docker daemon). Every COPY source exists, and the stage-2 filesystem layout (server + PWA build in ./web) was assembled and run: it serves the app at / and syncs on the same origin. |
| 316 | Platforms | Narrow-window compact navigation — Adaptive layout | `use/desktop.md` | P | **Present** | PLT-01 (t-misc.js) |  |
| 317 | Platforms | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots — Core flows one tap away | `use/mobile.md` | P | **Present** | PLT-02 (t-misc.js), PLT-02d (t-misc.js) |  |
| 318 | Platforms | Swipe actions (Done/Focus right; Organize/Dates/Delete left) — Touch gestures | `use/mobile.md` | P | **Present** | PLT-03 (t-misc.js) |  |
| 319 | Platforms | Long-press for start date / selection — Touch shortcuts | `use/mobile.md` | P | **Present** | PLT-03 (t-misc.js) |  |
| 320 | Platforms | First-launch onboarding (Getting Started project, hints) — Guided start | `start/getting-started.md` | P | **Present** | PLT-04 (superseded) (t-misc.js), R2-320 (t-r2.js) |  |
| A01 | Capture | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x] recognised) | `use/desktop.md` | P | **Present** | ADD-01 (t-misc.js), R2-A01 (t-r2.js) |  |
| A02 | Organize / lists | Project… picker on a task can create a new project inline | `use/desktop.md` | P | **Present** | ADD-02 (superseded) (t-misc.js), R2-A02 (t-r2.js) |  |
| A03 | Focus | Starring an Inbox task clarifies it to Next; moving it back to Inbox drops the star | `use/desktop.md` | P | **Present** | ADD-03 (t-misc.js) |  |
| A04 | Focus | Focused Next tasks show a small star in lists and on the Board | `use/desktop.md` | P | **Present** | BRD-04 (t-calendar.js), R2-A04 (t-r2.js) |  |
| A05 | Organize / lists | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the completion time | `use/desktop.md` | P | **Present** | ADD-08 (t-misc.js), R2-A05 (t-r2.js) |  |
| A06 | Integrations | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | `use/desktop.md` | P | **Present** | ADD-04 (t-misc.js), R2-A06 (t-r2.js) |  |
| A07 | Areas, contexts, tags, people | Deleting a person keeps their tasks and clears the assignee | `use/gtd-workflow.md` | P | **Present** | AR-06 (t-areas.js) |  |
| A08 | Clarify | Reference choice in clarify offers Area and Project pickers (project hides area) | `use/gtd-workflow.md` | P | **Present** | CL-09 (t-clarify.js) |  |
| A09 | Reviews | Weekly Review has a Process Inbox action that runs the normal clarify flow | `use/gtd-workflow.md` | P | **Present** | ADD-05 (t-misc.js) |  |
| A10 | Dates & status rules | Time estimate presets (5 min to 4 h+) plus a custom value | `use/desktop.md` | P | **Present** | ADD-06 (t-misc.js) |  |
| A11 | Focus | Fold the Today's Focus heading on its own, count still visible | `use/gtd-workflow.md` | P | **Present** | FOC-09b (t-focus.js), R2-A11 (t-r2.js) |  |
| A12 | Projects & sections | Section headers carry notes (section notes) | `use/desktop.md` | P | **Present** | PRJ-13 (t-project.js), R2-A12 (t-r2.js) |  |
| A13 | Projects & sections | Projects list grouped by area with next-action preview and a Someday/Waiting group | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| A14 | Settings | Choosing a theme applies it everywhere (manual dark), and dark layout holds at phone width | `use/desktop.md` | P | **Present** | SET-01b (t-misc.js), PLT-02d (t-misc.js) |  |
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | P | **Present** | ADD-07 (t-misc.js), R7-A15 (t-r7.js), R7-A15m (t-r7.js), R8-A15 (t-r8.js) | Was Different by design. Builders' wave-9 claim confirmed. Next, Inbox, project views and Focus show a Select button in the list header. In select mode every row has a checkbox, a click selects instead of opening, and the bar offers Select all and Done. Bulk Move → Someday applied to the selection. The header Done, Esc and changing lists all end select mode. Ctrl-click still selects. At 400 px (touch, dark) the button is visible, a tap selects, and the bar fits (R7-A15, R7-A15m). The round-7 wart is fixed (builders' W10U-06 confirmed): after a row is picked in select mode, a sidebar click to another list clears the selection and hides the bulk bar, and so does the Back button (R8-A15). |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | P | **Present** | R2-A16 (t-r2.js), R2-A16b (t-r2.js), EXT-01 (x-extra.js), EXT-02 (x-extra.js) |  |
| A17 | Organize / lists | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand for scheduling | `use/desktop.md` | P | **Present** | R2-A17 (t-r2.js), R3-A17 (t-r3.js) |  |
| A18 | Settings | Open sandbox: a separate sample workspace for screenshots/recordings, with Reset and Exit; edits never sync or touch the real library | `data-sync/diagnostics-logs.md` | P | **Present** | R3-A18 (superseded) (t-r3.js), R4-A18 (t-r4.js), R5-A18 (t-r5.js), R6-A18 (t-r6.js) | Sandbox flow as in round 4 (R4-A18). The samples have checklists. The round-5 gap is fixed: with the UI in de/fr/es/ru/zh-CN the sample projects and all 22 sample tasks are localised ("Die Küche auffrischen", "翻新厨房"), as Mindwtr does for the same five languages (R6-A18). |
| A19 | Sync | "Allow insecure connections (HTTP)" switch to accept plain HTTP for a non-private sync host | `data-sync/index.md` | P | **Present** | R3-A19 (superseded) (t-r3.js), R4-A19 (t-r4.js), R5-A19 (t-r5.js) | As in round 5 (R4-A19, R5-A19). The HTTP banner is now translated (w6d.httpBanner in every locale; for example German "Die Synchronisierung mit {host} nutzt unverschlüsseltes HTTP …"). |
| A20 | Organize / lists | Project pickers list active projects first, then Someday and Waiting projects under a "Someday / Waiting" heading | `use/desktop.md` | P | **Present** | R4-A20 (t-r4.js), R5-A20 (t-r5.js) | As in round 5 (R4-A20, R5-A20). The heading is now translated, for example German "Projekte „Irgendwann“ und „Wartend“" (R6-285, R5-285). |
| A21 | Projects & sections | Duplicate task: fresh copy keeps fields and checked checklist items; done source → copy in Inbox; out of Focus; own recurrence series | `use/reusable-lists.md` | P | **Present** | R5-A21 (t-r5.js), R6-A21 (t-r6.js) | As in round 5 (R5-A21). The wave-7 differences are fixed: a file attachment stays with the original, checklist items get new ids and keep their checked state, and links are still copied. Completed rows in History show a copy button on hover; clicking it makes an open Inbox copy (R6-A21). |
| A22 | Projects & sections | Reset checklist: unchecks every item in place and reopens a done task | `use/reusable-lists.md` | P | **Present** | R5-A22 (t-r5.js) | Task menu → Reset checklist unchecks every item, updates the same task and reopens a done task (R5-A22). |
| A23 | Projects & sections | Reorder checklist items with a drag handle (text and checkmark move with the item) | `use/reusable-lists.md` | P | **Present** | R5-A23 (t-r5.js), R6-A23 (t-r6.js), R7-A23 (t-r7.js) | Drag handle as in round 5 (R5-A23). Wave 7 adds what was missing: a ⋯ menu on every item with Move to top / Move to bottom / Add item below (the checkmark moves with the item). Alt+Shift+↑/↓ move an item to the top or bottom. Alt+Enter adds an item below, focus goes into it, and an added item left empty disappears when you leave it. The order is kept after reload (R6-A23). The round-6 wart is fixed: Alt+Enter followed by Esc closes the panel and the empty item is removed. An item with text typed before Esc is kept, also after a reload (R7-A23, W9U-12 claim confirmed). |
| A24 | Settings | Settings search box (type to find a setting; Enter opens its page and highlights the row) | `docs/feature-map/desktop.md (Settings search)` | P | **Present** | R7-A24 (t-r7.js), R8-A24 (t-r8.js), R8-A24m (t-r8.js) | Builders' wave-10 claim confirmed. A "Search settings" box sits above the Settings pages. Typing "Text size" lists "Text size — Appearance › Font and theme file" first; Enter opens Appearance, scrolls to the row, highlights it and focuses its select. A click on a result works the same ("Reminders for dates without a time" → Reminders). No match says "No settings match". Ctrl+K lists settings too ("density" → "List density · Setting · Appearance"), and Enter there opens the highlighted setting (R8-A24). The results list fits at 400 px in dark mode (R8-A24m). |
| A25 | Settings | Text size for the whole interface | `docs/feature-map/desktop.md (Settings › General)` | P | **Present** | R7-A25 (t-r7.js) | Settings → Appearance → Text size (85–135%) scales the whole interface: a row is 139 px at 135% and 93 px at 90%. The choice is kept after a reload; it is a per-device setting (R7-A25). |
| A26 | Settings | Show task age in rows (Look & Feel setting) | `docs/feature-map/desktop.md (Settings › General)` | P | **Present** | R7-A26-27 (t-r7.js), R8-A26 (t-r8.js) | Builders' wave-10 claim confirmed. Appearance → "Show task age" (off by default). Open rows then show "3 days old", "5 weeks old", "13 months old" (at 400 days; years start at 2 years). Nothing is shown for a task added today or for a done task. The setting is kept after a reload (R8-A26). |
| A27 | Settings | Time format setting (12-hour / 24-hour) independent of language | `docs/feature-map/desktop.md (Regional formats)` | P | **Present** | R7-A26-27 (t-r7.js), R8-A27 (t-r8.js) | Builders' wave-10 claim confirmed. Appearance → Time format: Follow the language / 12-hour / 24-hour. With an en-US UI and 24-hour, the row shows "Today 14:30" (it was "2:30 PM"). The task panel shows 14:30, the calendar shows no 12-hour times, and the choice is kept after a reload. 12-hour also works with a German UI ("Heute 2:30 PM") (R8-A27). Native time inputs follow the device, as the builders say. |
| A28 | Reminders & notifications | Date-only start/due reminders at a chosen local time (off by default) | `docs/feature-map/desktop.md (#1570)` | P | **Present** | R7-A28 (t-r7.js), R8-A28 (t-r8.js), R9-170e2e (r9-server.js) | Builders' wave-10 claim confirmed. Settings → Reminders → "Reminders for dates without a time" is off by default (nothing fires while it is off). With 09:00 set, these all remind at 09:00 on their day: a date-only due date and a date-only start date (both set before the setting was turned on), a task whose date was written directly (as import does), and a task that came in through a sync snapshot. The dates stay date-only. A past-day task does not fire when the setting is turned on, and the "Start dates" switch turns start reminders off (R8-A28). The alerts have the usual Done / Snooze buttons. |
| A29 | Calendar | Calendar "Completed" toggle shows done and archived tasks on their completion day | `docs/feature-map/desktop.md (Calendar)` | P | **Present** | R7-A29 (t-r7.js) | Calendar toolbar → Completed: done and archived tasks appear only while it is on, on their completion day (15 Nov), not on their due date (R7-A29). |
| A30 | Organize / lists | Bulk selection: Export selected tasks as CSV | `docs/feature-map/desktop.md (Bulk selection)` | P | **Present** | R7-A30 (t-r7.js), R8-A30 (t-r8.js) | Builders' wave-10 claim confirmed. In the plain web page, bulk "Export CSV" now saves trellis-2026-11-16.csv: a header plus exactly the 2 selected tasks, in Mindwtr CSV columns. The toast says "Saved 2 tasks to trellis-2026-11-16.csv" (R8-A30). |
| A31 | Sync | Save-failure banner ("Your latest changes could not be saved") with Try again | `docs/feature-map/desktop.md (Save failure banner)` | P | **Present** | R7-A31 (t-r7.js), R8-A31 (t-r8.js), R8-A31m (t-r8.js) | Builders' wave-10 claim confirmed. When storage throws, a banner (role=alert) says "Your latest changes could not be saved…" with Try again and Hide. It is still there 6 s later. Try again while storage still fails says "Still couldn't save your latest changes". Once storage works, Try again closes the banner and says "Your changes are saved". The task made while saves failed is still there after a reload, without another edit (R8-A31). The banner fits at 400 px in dark mode (R8-A31m). Small wart: a quota error shows the generic "check your storage or connection" text, not the "Storage is full" wording. |
| A32 | Platforms | Wearable companion (Apple Watch: capture, Focus, Pomodoro) | `docs/adr/0026-watch-companion-boundary.md; README comparison` | N/A | **N/A (web)** | — | Watch companion apps need native watchOS/Wear OS code; Trellis has no native watch target. |
| A33 | Reminders & notifications | Task reminder actions: Complete and Snooze from the reminder | `docs/feature-map/mobile.md (Notification actions)` | P | **Present** | R7-A33 (t-r7.js) | A due reminder shows Done, 10 min, 1 hour, Tomorrow, Open and more. Snooze 10 min hides the alert, which comes back after 10 minutes; Done completes the task (R7-A33). OS-level notification action buttons exist only in the native apps (platform.js registers Done / Snooze / Open); in the page they are in-app alerts. |
| A34 | Settings | Sidebar views: hide views you do not use from the sidebar (Look & Feel) | `docs/feature-map/desktop.md (Settings › General, Sidebar)` | P | **Present** | R8-A34 (t-r8.js) | Appearance → "Show in sidebar" has a switch per view (Inbox and Projects always stay). Switching Board off removes it from the sidebar, the board still opens by its address, and the choice is kept after a reload, per device (R8-A34). |
| A35 | Settings | Calendar system setting (Regional formats): show dates in a non-Gregorian calendar | `docs/feature-map/desktop.md (Settings › General › Regional formats)` | M | **Missing** | R8-A35-36 (t-r8.js) | No calendar-system setting. Settings search finds nothing for "calendar system", "Persian", "Hijri" or "Gregorian" (R8-A35-36). The calendar can only add Chinese lunar dates as a note beside the Gregorian date. |
| A36 | Settings | Undo notifications switch (turn the Undo toast after complete / delete / move on or off) | `docs/feature-map/desktop.md (Undo; Settings › General › Input)` | M | **Missing** | R8-A35-36 (t-r8.js) | No setting to turn the Undo toast off. The toast with Undo appears after completing a task (row 269), but settings search finds no undo option (R8-A35-36). |
| A37 | Settings | Mindwtr desktop look: white sidebar in four sections (Focus / Lists / Organize / More), bold rows with a priority strip, a task opens for editing right under its row | `README screenshots, docs/feature-map/desktop.md (sidebar, task list, inline editor)` | new | **Present (fixed)** | R9-A37 (t-r9.js), R9-A37m (t-r9.js), R9-A37scroll ✗ (t-r9.js), W12U-01 (wave12-ui.smoke.js) | New in wave 11 (js/settings/look-and-feel.js): Appearance → Look and feel → "Mindwtr-style" (listed first after Trellis). It applies body.lf-mindwtr, a 256 px sidebar regrouped into Focus (Focus, Inbox) / Lists (Projects, Someday, Waiting, Next) / Organize (Calendar, Review, Contexts) / More (Reference, Board, History, Trash), a 3 px priority strip on rows with a priority, and opens a clicked task's editor directly under its row (4 px gap, aligned). Edits are saved and Esc closes it, and the look survives a reload (R9-A37). At 400 px in dark mode 10 views have no sideways scroll and dark backgrounds, and the in-row editor fits (R9-A37m). Missing: for a task lower in the list (opening it scrolls the list) the editor is misplaced 29 px below the row (R9-A37scroll), the same regression as row 295. (Wave 12, builder: the scrolled-list misplacement is fixed — 4 px under the row at several scroll positions in the Mindwtr look; W12U-01.) |

## Round 10 clean-room builds — Wave D

Built from the clean-room spec only (server and native shells). Native code that can't run here is marked untested.

| Row | Round 10 (clean-room build) | Tests |
| --- | --- | --- |
| N7 | REST: `versions` and a per-query strong ETag on `GET /v1/tasks` (304 / 400), If-Match on complete and archive (412 `task_version_conflict`, no successor), `POST /v1/tasks/:id/reopen` and `/restore`, `GET /v1/people`, area and section find-or-create (409 `section_name_conflict` on rename), capability flags on `/v1/health`, MCP reopen / restore / list_people and `expectedVersion` (remote and stdio). | `server/test/w13-api.test.js` W13A-01…10 |
| N1 (server half) | Link previews limited to 60 a minute per token (429 + Retry-After). | W13A-11 |
| 244 | `server/src/imap-watch.js`: minimal read-only IMAP client over TLS (STARTTLS required on 143), SSRF-checked pinned host, sealed password never returned, verify on save (folder created), IDLE else 5-minute checks, UIDVALIDITY + UID + Message-ID dedupe, 5 MB / 50 per check limits; settings card in `js/platform/native-shell.js`. | `server/test/w13-imap.test.js` W13I-01…13 (local fake IMAP server, throw-away CA); W13S-03 |
| 249 | Desktop local API: `lib.rs` listener on 127.0.0.1 (Host, Origin, constant-time token, 1 MB, 20 req/s, read-only unless allowed, archive / delete switches) forwards to the web app's `createApi`, which mirrors `/v1` (N7) with the app's own functions; settings card. | `app/test/w13-native.test.js` W13N-05…07; Rust `native13::local_api_checks` |
| 301 | Close button (tray / quit / ask with remember), tray icon on/off (off: close quits, login opens the window), built-in frameless title bar; `desktop.json` `window`. | W13N-04; Rust `window_prefs_parse`, `close_and_start` |
| 26 | `tray_set_summary`: Focus count and titles (5 lines, 120 characters), debounced and at midnight; Linux shows it as the tray menu's first item. | W13N-03; Rust `tray_tooltip` |
| N8 | `bookmark_open_path` / `attachment_open_path` check the resolved file (open / reveal / refuse network and device paths); `W13D.safeHref`; Files previews whitelist (SVG, HTML, XHTML, XML download only). | W13N-01, W13N-02, W13S-01, W13S-02; Rust `classify_paths`, `classify_actual_file` |
| 201 | One-way calendar mirror (`createCalPush`) with the `trellis:task/<id>` marker; desktop macOS (Calendar via Apple Events) and Linux (Evolution Data Server over D-Bus) compiled here but not run against a calendar; iOS EventKit and Android calendar provider plugins untested (no SDKs here). | W13N-08 (fake `platform.cal`); Rust `pushed_event_text` |
| 27 | iOS Share Extension writing to the App Group queue, imported into the Inbox on launch / resume; untested native code. | W13N-09 (fake queue) |
| 246 | App Intents (Capture, Add to Inbox, Open list, Get tasks) with Siri phrases; snapshot of ids / titles / status / due, none while App Lock is on; untested native code. | W13N-09, W13N-10 |

## Round 10 clean-room builds — Wave B

Built from the clean-room behaviour specs only (no Mindwtr source); code in `app/js/projects/project-tools.js` (loaded on first use) plus small hooks; tests `app/test/w13-org.smoke.js` (W13B-xx, every SPEC acceptance check).

| Row | Round 10 (clean-room build) | Tests |
|---|---|---|
| 119 | Round 10 (clean-room build): a project with sections gets a **Columns** toggle on its List view (remembered per project on this device). "No section" (only when it has tasks or while dragging) and one column per section, each with name, open count, "+" and a ⋯ menu (rename, flow, move left/right, delete); drag cards between columns (changes the section only, keeps status), drag headers to reorder sections, Alt+←/→, Shift+wheel / middle-button pan, one column with a switcher under 600 px. | W13B-02 |
| 129 | Round 10 (clean-room build): every delete entry (project page, Projects list ⋯ and right-click, sidebar menu, Delete key, History) asks **Keep tasks** (detached, re-attached on restore) / **Move tasks to Trash too** / Cancel; setting "When a project is deleted": Ask (default) / Keep / Trash; an empty project never asks; the notice counts the tasks and has Undo. | W13B-00, W13B-01 |
| 132 | Round 10 (clean-room build): optional **Switcher** style (per device; default in the Mindwtr look): one control at the bottom of the sidebar, in the header under 768 px, summary "All areas" / "Home +1", tooltip with the full selection, × reset, list that stays open (cycle included → excluded → off, arrows / Space / Esc), same filter as the buttons and 1–9 / 0. | W13B-03 |
| N3 | Round 10 (clean-room build): weekly review's last step has a collapsed **Details** look-back: this week's completed tasks by project or area (remembered per device), counts, estimate and tracked sums, titles open read-only. | W13B-05 |
| N4 | Round 10 (clean-room build): **No estimate** filter value (Next / Focus / Board, saved Focus filters, `time:none` in the filter language) and a bulk **Time estimate** control (presets 5 min–4 h, Custom…, Clear; one undo step); hidden when estimates are off. | W13B-04 |

## Round 10 clean-room builds — Wave C

Built from the clean-room spec (scratchpad SPEC, sections N1, N2, N6, 225, 29 and the 197 / 200 guards) without reading
Mindwtr. Tests: app/test/w13-ics.test.js (W13I-xx), app/test/w13-import.test.js (W13M-xx), app/test/w13-cal.smoke.js
(W13C-xx); contract in app/CONTRACT.md "Wave 13 C".

| # | Round 10 (clean-room build) |
|---|---|
| N1 | Page titles for captured web addresses: a bare http(s) address from quick add, the capture window or a list's add field gets a link, then the page's og:title / twitter:title / `<title>` (apps' native fetch, else the sync server's `/v1/link-preview`, else a CORS fetch; private hosts refused; per-device switch, off = no request; retried once at the next start). `W13C.lookupLabel` for the editor. W13C-01; server refusal of private targets: server/test/wave9-pages.test.js W9P-S03, ssrf.test.js. |
| N2 | Calendar feed recurrence: lib/ics-expand.js (lazy) with BYDAY ordinals, BYMONTHDAY<0, BYSETPOS, WKST, RDATE, RECURRENCE-ID overrides (moved / retitled / cancelled), EXDATE on date and time, loop bounds, unreadable-rule warning on the feed, cache version 2. The three reported bugs are fixed (3MO → 2027-01-18, 2TU, no duplicate of a moved instance). W13I-01…09, W13C-02. |
| N6 | Microsoft To Do (Outlook Tasks CSV): English and Simplified Chinese headers in one table, UTF-8 / BOM / UTF-16, status / priority / categories / dates mapping, one project per file, importId per row, re-import skips unchanged rows, io-extra preview and Undo import. W13M-01…06, W13C-05. |
| 225 | Dropbox completed: attachments in `Trellis Sync/attachments/<id>` (TRB1 when encrypted, upload sessions, first-open download, purge of unreferenced files), Test connection per host, first sign-in syncs and selects Dropbox with auto-sync, 401 refresh / reconnect message, 409 folder retry, 429 Retry-After. W13C-06…08. |
| 29 | Offline transcription: "On this device (offline)" with tiny / base models downloaded only on request, SHA-256-checked, kept in the Cache API, run in a worker from verified bytes; Ramble works offline with quick-add splitting; Remove model. Real engines plug in through the documented worker protocol (no model is shipped). W13C-09. |
| 197 | Guard: a URL feed is shown after a reload and fetched again only after 30 minutes. W13C-03 (plus test/calendar-reload.smoke.js for a file feed). |
| 200 | Guard: CATEGORIES calendars Work / Family after a reload; a hidden one stays hidden after a reload. W13C-04. |

## Round 10 clean-room builds — Wave A

Built from the clean-room spec only (no Mindwtr source read). Tests: `app/test/w13-tasks.smoke.js` (W13A-01…07, Playwright, clock
2026-11-17 unless noted) and `app/test/w13-dates.test.js` (W13D-01…06, Node).

| Row | Round 10 (clean-room build) | Tests |
|---|---|---|
| A36 | **Present.** Settings → Keyboard → "Offer Undo after each change" (on by default, this device only). Off: actions that offered Undo show no notice, but Ctrl/Cmd+Z, `z` and the Undo history still undo them (the undo is registered as before); notices without Undo are unchanged, and a caller can still show its text without the button (`toast(msg, undo, true)`). Settings search finds it. | W13A-01 |
| A35 | **Present.** Settings → General → Calendar system (beside Date format): Gregorian, Persian, Islamic (Umm al-Qura, civil), Hebrew, Buddhist, Japanese, Indian national, Chinese — only those the browser's Intl supports, named by the browser in the interface language. Display only: row chips, the editor's date read-outs, calendar headers and month title (the calendar's months the Gregorian month spans), the main Upcoming / Forecast day headings and review dates; Today / Tomorrow / weekday names still win; dmy / mdy / dmon formats use that calendar's numbers, ISO stays Gregorian. Storage, typing, pickers and CSV / JSON / iCalendar / Markdown exports stay ISO Gregorian. Synced (appearance group). Not followed yet: the exact-date hover title and the small secondary date beside Upcoming / Forecast headings (files owned by other waves). | W13A-02, W13D-01…05 |
| 283 | **Present.** Font family → "Installed font…": with the Local Font Access API the installed families are listed (deduplicated, sorted, narrowed as you type) after the user picks the choice; otherwise a Font name field. Applied at once with the theme font behind it; a missing font falls back silently; Theme default clears it; kept per device; the name is sanitised before it reaches CSS; theme files carry `font.name`, applied only where that font is installed. | W13A-03 |
| 69 | **Present.** Task menu (right-click and row ⋯) → Rename edits the title in the row (all selected; Enter / blur save the trimmed text, empty keeps the old title, Esc cancels, list keys suspended, no token parsing, undoable). F2 does the same when Settings → Keyboard → "F2 renames a task" is "In its row" (default in the Mindwtr look; the Trellis look keeps the editor). Board cards and table cells keep their own editors. | W13A-04 |
| 264 | **Present.** Shift+Enter on the selected row opens the task for editing (notes as an editor whatever "Notes open in" says, caret in the title); Enter keeps the layout's choice; Vim `e` and Emacs Ctrl+E do the same; the ? sheet lists it; quick add keeps its own Shift+Enter. | W13A-05 |
| N5 | **Present.** Task menu → Copy notes (only when the task has notes; copied exactly as stored) and Copy details (the drawer's `taskDetailsText`, identical text). | W13A-06 |
| 295 / A37 | Guard: with example data only and a 600 px tall window the last Next Action's in-row editor starts 4 px under its row (plain In-row and the Mindwtr look). | W13A-07 |
| 12 | Guard: Mindwtr quick-add style with "Clean up date text" off keeps "tomorrow" in the title and still sets the date. | W13D-06 |

## Round 10 clean-room builds — follow-up hooks

The hooks the four waves left between them, built from the clean-room spec and the coordinator's notes only (no Mindwtr source
read). Tests: `app/test/w13-hooks.smoke.js` (W13H-01…05, Playwright, clock 2026-11-17) and `server/test/w13-mail-charset.test.js`
(W13G-00…06, Node).

| Row | Round 10 (clean-room build) | Tests |
|---|---|---|
| N1 | **Present (editor part).** In the task editor's Links & files, a bare http(s) address is added labelled with itself (and a link id) and, with "Fetch titles of linked pages" on, `W13C.lookupLabel` replaces the label with the page title only while it still reads the address. `Title \| address` and `[Title](address)` keep the typed title and ask nothing; the switch off asks nothing. | W13H-01 |
| N8 | **Present (web links).** Drawer links, notes links and every `safeUrl` path (project links and bookmarks, Inbox clarify links, calendar event links) go through `W13D.safeHref`: `javascript:`, `vbscript:`, `file:` and `data:` are not clickable. Attachments (task drawer, project dialog, PDF fallbacks, data: links in notes) open through one action: viewable types (raster images, PDF, audio, video, plain text) from a `blob:` copy, HTML / SVG / XML and the rest as a download. | W13H-02 |
| A35 | **Present (leftovers).** The exact-date hover title, the Today / Upcoming / Forecast day subtitles, My Day's subtitle, the editor's "Created" date, the weekly review's "Since" date and the completion month groups (grouped by that calendar's months) follow the Calendar system; Gregorian output is unchanged byte for byte. | W13H-03, W13H-05 |
| 225 | **Present (drawer note).** Another device's large file synced through Dropbox shows only the Dropbox line ("in Dropbox; it downloads here when this device syncs with Dropbox", or downloading / synced), never "stored on that device only"; the sync-server note no longer claims Dropbox files either. | W13H-04 |
| 244 / G1 | **Present (charsets).** E-mail capture (webhook and IMAP folder) decodes MIME parts after quoted-printable / base64 and RFC 2047 words in Subject / From by their declared charset (TextDecoder: ISO-2022-JP, Shift_JIS, EUC, GB18030, Big5, windows-125x, ISO-8859-x, KOI8-R …); adjacent words are joined across folded lines; unknown charsets read as UTF-8 when valid, else windows-1252. | W13G-01…06 |

## Round 10 clean-room builds — Wave E

Built from the clean-room spec only (no Mindwtr source read). Tests: `app/test/w13-wave-e.smoke.js` (W13E-00…06, Playwright,
clock 2026-11-17 unless noted; Dropbox is a local fake).

| Row | Round 10 (clean-room build) | Tests |
|---|---|---|
| G2 | **Present.** Calendar → "Starts" chip beside "Completed" (on by default, this device only, kept across reloads). Off: tasks are not drawn on their start dates in month, week, day and agenda views (and the year counts); due dates, planned days, timed blocks and calendar feeds stay, and a task starting and due on the same day shows once. | W13E-01 |
| G3 | **Present.** Settings → Focus and the review overview: "Review contexts in the weekly review" (off by default; synced with the GTD settings group). On: a Contexts step between Waiting For and Projects lists each context with open next actions (Contexts page order) and its tasks, with complete / open / Move to… (context or project) / Someday / Trash and "Looks good" per context; contexts the user created that have none show collapsed with 0. Off: the steps are exactly the old ones. | W13E-02, W13E-03 |
| G5 | **Present.** Dropbox Sign out also revokes the token at Dropbox (refreshing an expired or refused token once first); local tokens are cleared whatever happens, and when Dropbox can't be reached a notice says how to revoke Trellis in the Dropbox account settings. Dropbox files are never touched. | W13E-04 |
| G6 | **Present.** Probe before the change: switching Settings → Sync from one provider to another with a large file kept only on another device switched at once, without a word; the record stayed and the drawer kept saying the file was on that device. Now, before the sync destination changes (provider, server address, the apps' folder), the attachments whose files are neither on this device nor at the new destination are listed (task · file); Cancel keeps the old destination, "Continue without these files" keeps the records, marks them missing and the drawer says "File missing — it was not available when sync moved". Nothing missing: no dialog. Nothing is deleted. | W13E-05 |
| N8 | **Present (remaining links).** People links and Plane module links go through `W13D.safeHref` (no `href` for `javascript:`, `vbscript:`, `file:`, `data:`); the Files page Download saves a `blob:` copy under the file's name, with no `data:` href in the page. | W13E-06 |
