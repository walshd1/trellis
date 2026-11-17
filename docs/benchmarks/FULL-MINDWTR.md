# Full benchmark: Trellis vs Mindwtr (round 7)

- **Tool:** Mindwtr, a GTD app (AGPL). Its docs and source were read for behaviour only; nothing was copied.
- **Source basis:** docs + code.
  - Mindwtr English docs: start/, use/, data-sync/, import/, power-users/; README.
  - New this round: Mindwtr's `docs/feature-map/{desktop,mobile}.md` and its ADRs, from a shallow clone of the current repository (17 Nov 2026), used to re-check the checklist.
- **Date:** 2026-11-17 · **Trellis commit:** `54a489e` (branch feat/sync-and-native).
  - Tested from a frozen `git archive` copy in `fullbench/mindwtr/trellis-r7/`. The vendored libraries were copied from the round-6 tree because the CDN is blocked here.
  - The PWA `pwa/` was rebuilt from that copy; the round-6 build is kept in `r6keep/`.
  - `/home/user/trellis` was not modified.
  - Earlier rounds: R6 `307fb75`, R5 `c5b1d82`, R4 `d4d5aea`, R3 `124042b`/`d297ac0`, R2 `e27fa60`, R1 `103e6cb`.
- **Auditor stance:** independent. These were treated as unverified:
  - the builders' wave-9 claims in `docs/benchmarks/FULL-MINDWTR.md` (rows 258 and 259 "Present (fixed)", A15 "Present (fixed)", the 285 leftovers, A23 W9U-12, gap items 1, 2, 3, 7 and 10);
  - the wave-9 modules.
  - The builders' smoke tests were read for selectors only; they mock `fetch` inside the page. Every decision rests on the auditor's own tests: real Playwright runs, and a real local HTTP server for every AI call (OpenAI-compatible, Anthropic `/v1/messages`, Gemini `generateContent`, `/models`, Whisper `/audio/transcriptions`).
- **Tests:** 328 tests. Runner: `run-r7.sh` (lanes a/b/c/x5/x6/x7, restartable through `r7done/`).
  - Re-runs of rounds 1–6 on the 54a489e tree: `results-r7a.json` (t-*.js), `results-r7b.json` (t-r2), `results-r7r3.json`, `results-r7-r4.json`, `results-r7r5.json`, `results-r7r6.json`, `results-r7extra.json`.
  - Real servers and builds: `results-server.json`, `results-r3srv.json`, `results-r4srv.json` (MCP stdio), `results-pwa.json`.
  - New round-7 tests: `t-r7.js` → `results-r7x.json`.
  - Decisions: `mk_dec_r7.py` → `dec-r7.json` + `new-rows-r7.json`; `gen_r7.py` → `rows-r7.json` and the tables below.
- **Harness updates (noted in the code):**
  - R6-259 now accepts a third provider: Gemini was added on purpose.
  - ADD-07 (round 1: Select button) now passes as written.
- **Result:** 327 of 328 live tests pass.
  - The one live failure is R7-A24 (settings search), a new row scored Missing.
  - The 4 known superseded expectations (CAL-05, PLT-04, PRJ-10, R2-195) fail as before.
  - PWA-02 (WebDAV two-device round trip) failed once in the parallel run. It then passed in 15 of 15 isolated repeats and in a full PWA re-run, so it is recorded as a flake under load (see bugs).
  - No page errors in any passing test.

## Score

| Status | R1 | R2 | R3 | R4 | R5 | R6 | **R7** |
|---|---|---|---|---|---|---|---|
| Present | 225 | 273 | 290 | 294 | 301 | 305 | 311 |
| Partial | 48 | 14 | 6 | 4 | 2 | 3 | 5 |
| Missing | 22 | 9 | 2 | 1 | 0 | 0 | 3 |
| Different by design | 17 | 17 | 17 | 17 | 17 | 13 | 11 |
| N/A (web) | 8 | 8 | 8 | 8 | 8 | 8 | 9 |
| Native — not testable here | 13 | 13 | 13 | 13 | 12 | 11 | 11 |
| **Total rows** | **333** | **334** | **336** | **337** | **340** | **340** | **350** |

| | R1 | R2 | R3 | R4 | R5 | R6 | **R7** |
|---|---|---|---|---|---|---|---|
| **Coverage** = Present ÷ (all − N/A − Native) | 225/312 = **72.1%** | 273/313 = **87.2%** | 290/315 = **92.1%** | 294/316 = **93.0%** | 301/320 = **94.1%** | 305/321 = **95.0%** | 311/330 = **94.2%** |
| **Coverage incl. partial** | **79.8%** | **89.5%** | **93.0%** | **93.7%** | **94.4%** | **95.5%** | **95.0%** |

Like-for-like on the 340 round-6 rows: Present 308/321 = **96.0%** (incl. partial **96.3%**), up from 95.0% / 95.5%. The 10 rows added this round (A24–A33) pull the headline down because three of them are Missing.

## Group breakdown (round 7)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial | R6 coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| Capture | 37 | 29 | 1 | 0 | 1 | 2 | 4 | 94% | 95% | 94% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Organize / lists | 44 | 42 | 1 | 0 | 1 | 0 | 0 | 95% | 97% | 95% |
| Focus | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Projects & sections | 27 | 25 | 0 | 0 | 2 | 0 | 0 | 93% | 93% | 93% |
| Areas, contexts, tags, people | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% | 93% | 93% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Reminders & notifications | 11 | 8 | 2 | 0 | 0 | 1 | 0 | 80% | 90% | 88% |
| Reviews | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Calendar | 16 | 15 | 0 | 0 | 1 | 0 | 0 | 94% | 94% | 93% |
| Board & Timeline | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Import, export, backup | 14 | 12 | 0 | 0 | 1 | 1 | 0 | 92% | 92% | 92% |
| Sync | 24 | 19 | 1 | 0 | 1 | 2 | 1 | 90% | 93% | 95% |
| Integrations | 13 | 9 | 0 | 0 | 2 | 0 | 2 | 82% | 82% | 82% |
| AI | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 50% |
| Keyboard shortcuts — Standard preset | 19 | 18 | 0 | 0 | 1 | 0 | 0 | 95% | 95% | 95% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Settings | 25 | 18 | 0 | 3 | 0 | 2 | 2 | 86% | 86% | 100% |
| Accessibility & i18n | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Platforms | 12 | 9 | 0 | 0 | 0 | 1 | 2 | 100% | 100% | 100% |

## Changed vs round 6

| # | Feature | Round 6 | Round 7 | Reason / evidence |
|---|---|---|---|---|
| 29 | Audio capture with transcription (cloud or offline Whisper, Smart Parse) | Different by design | **Partial (improved)** | Was Different by design (browser or host dictation only). Wave 9 adds Ramble. With an OpenAI-compatible provider, Quick Add shows a microphone button: it records the microphone, POSTs the audio to <base>/audio/transcriptions (Whisper API, model whisper-1, Bearer key), shows the editable transcript, and has the model split it into tasks with dates (a "smart parse"). The chosen tasks go to the Inbox with their due dates (R7-29, fake microphone plus a local server). Missing compared with Mindwtr: offline/local Whisper; speech-to-text through Gemini or Anthropic (no Ramble button with those providers); a speech-to-text model or audio-language setting in the UI; keeping the recording as an audio attachment from Quick Add. The notes mic is browser/host dictation, not the provider's speech-to-text. — R7-29 (t-r7.js) **Wave 10 (W10A-02/03):** Settings → AI → Voice capture sets the speech-to-text model and the audio language (sent as `language` to /audio/transcriptions, or named in the Gemini prompt); Ramble now works with Gemini (audio as inline data to generateContent; WebM/Opus converted to 16 kHz WAV on the device); "Keep the recording as an attachment" (default in settings, per recording in the review step) attaches the audio to every task Ramble creates. Left: offline/local Whisper is not feasible here (smallest useful model ~75 MB plus a WebAssembly runtime; not loadable in the claude.ai build); Anthropic has no speech-to-text API, which Settings explains. |
| 258 | AI Copilot suggestions (contexts, tags, estimates) | Partial | **Present** | Builders' wave-9 claim confirmed. Quick Add part as in round 6 (R6-258). New: with "Suggest while typing" on, the task panel shows "Suggest contexts, tags and time" under the title. One request with the title goes to the user's provider; the chips are existing contexts and tags only, plus the estimate rounded to a preset (14 → 15). Nothing changes until a chip is clicked; clicked chips are applied and saved (after reload), unclicked ones are not. A pause after editing the title asks again with the new title. With the switch off the panel shows nothing (R7-258). Tested against a local OpenAI-compatible HTTP server; not verified against the real services. — R6-258 (t-r6.js), R7-258 (t-r7.js) |
| 259 | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) | Partial | **Present** | Builders' wave-9 claim confirmed against a real local HTTP server (not an in-page mock). Settings → AI now offers Anthropic, OpenAI-compatible and Google Gemini. Request timeout 30/60/120/300 s is enforced: with 30 s chosen, an endpoint that answers after 45 s stops at 30 s with a clear message. Reasoning effort (default/low/medium/high) is sent as reasoning_effort (OpenAI-compatible), output_config.effort (Anthropic) and a thinking budget (Gemini). "Load models" does GET <base>/models with the key and fills a pick list (Gemini lists only generateContent models). Extra request parameters must be a JSON object (invalid input refused) and are merged into every chat request, also from Breakdown. Gemini uses generateContent with x-goog-api-key, and Breakdown works through it. These settings stay on the device. From round 6: AES-GCM key storage, not synced (R6-259, R7-259). Not verified against the real OpenAI/Anthropic/Gemini services or their CORS rules; there is no separate "Copilot model" setting. — R6-259 (t-r6.js), R7-259 (t-r7.js) |
| A15 | Select mode button in list headers for bulk actions | Different by design | **Present** | Was Different by design. Builders' wave-9 claim confirmed. Next, Inbox, project views and Focus show a Select button in the list header. In select mode every row has a checkbox, a click selects instead of opening, and the bar offers Select all and Done. Bulk Move → Someday applied to the selection. The header Done, Esc and changing lists all end select mode. Ctrl-click still selects. At 400 px (touch, dark) the button is visible, a tap selects, and the bar fits (R7-A15, R7-A15m). Small wart: a row picked in select mode stays selected after you leave the list, so the bulk bar is still shown on the next list. The round-1 probe ADD-07 now passes too. — ADD-07 (t-misc.js), R7-A15 (t-r7.js), R7-A15m (t-r7.js) Wave 10 (W10U-06): changing lists, or the back button, now also clears the selection, so the bulk bar no longer carries over. |
| A24 | Settings search box (type to find a setting; Enter opens its page and highlights | (new row) | **Present (fixed)** | No search box on the Settings pages. Ctrl+K and Quick Open do not find settings: "Text size" and "density" give "No matches" (R7-A24). Users browse 13 categories instead. — R7-A24 ✗ (t-r7.js) Wave 10 (W10U-01, W10U-02, W10U-12): a "Search settings" box above the Settings pages lists matching settings, buttons and sections with their category; ↑/↓ and Enter or a click open the category, scroll to the setting, highlight it and focus its control. Ctrl/Cmd+K lists matching settings too ("Setting · Appearance › …"); "Text size" and "density" are found. |
| A25 | Text size for the whole interface | (new row) | **Present** | Settings → Appearance → Text size (85–135%) scales the whole interface: a row is 139 px at 135% and 93 px at 90%. The choice is kept after a reload; it is a per-device setting (R7-A25). — R7-A25 (t-r7.js) |
| A26 | Show task age in rows (Look & Feel setting) | (new row) | **Present (fixed)** | No "show task age" setting, and a 40-day-old task shows no age in its row (R7-A26-27). — R7-A26-27 (t-r7.js) Wave 10 (W10U-04): Settings → Appearance → Show task age; open task rows show "3 days old", "5 weeks old" and so on (not done tasks, not tasks added today). |
| A27 | Time format setting (12-hour / 24-hour) independent of language | (new row) | **Present (fixed)** | No 12/24-hour setting. Times follow the browser locale ("Friday 2:30 PM" in en-US); a user cannot pick a 24-hour clock with an English UI (R7-A26-27). — R7-A26-27 (t-r7.js) Wave 10 (W10U-03): Settings → Appearance → Time format: Follow the language, 12-hour or 24-hour, independent of the language (12-hour also with German). Applies to every time the app formats (rows, task panel, calendar, reminders, history); kept after reload. Native time inputs still follow the device. |
| A28 | Date-only start/due reminders at a chosen local time (off by default) | (new row) | **Present (fixed)** | Wave-9 "Default times" (Settings → General: Due / Start / Planned) give a date set without a time that time. A due date typed in the task panel became 2026-11-17T09:00, and its reminder fired at 09:00 (R7-A28). Mindwtr keeps the task date-only and reminds at the chosen time. In Trellis a task that was already date-only (or one that comes in from import or sync) gets no reminder, and the data changes from date-only to timed. — R7-A28 (t-r7.js) (Wave 10, fixed: Settings → Reminders → "Reminders for dates without a time" — a start or due date without a time reminds at the chosen time on its day; existing, imported and synced date-only tasks included, the date stays date-only, off by default, today and later only — W10D-01 in app/test/wave10-data.smoke.js.) |
| A29 | Calendar "Completed" toggle shows done and archived tasks on their completion da | (new row) | **Present** | Calendar toolbar → Completed: done and archived tasks appear only while it is on, on their completion day (15 Nov), not on their due date (R7-A29). — R7-A29 (t-r7.js) |
| A30 | Bulk selection: Export selected tasks as CSV | (new row) | **Present (fixed)** | The bulk bar has Export CSV. The output holds a header and exactly the selected tasks, in Mindwtr CSV columns (R7-A30). In the plain web page it is copied to the clipboard ("CSV copied") rather than saved as a file; it saves a file only where CAP.downloads exists. Mindwtr saves a file, and Trellis's own Export backup does save a file in the same page. — R7-A30 (t-r7.js) Wave 10 (W10U-07): in a plain browser, the PWA and the apps, bulk Export CSV saves trellis-<date>.csv (header + the selected tasks). In claude.ai it uses the downloads capability, or the clipboard where there is none. |
| A31 | Save-failure banner ("Your latest changes could not be saved") with Try again | (new row) | **Present (fixed)** | When saves fail (storage made to throw), a toast says "Couldn't save a change … it retries on your next edit", and the task survives once saving works again (R7-A31). Mindwtr shows a banner that stays, with Try again; Trellis's toast disappears after about 4 s and has no retry button. — R7-A31 (t-r7.js) Wave 10 (W10U-05): a banner "Your latest changes could not be saved" (role=alert) stays, with Try again and Hide. Try again writes every task, project, page and the settings again; while storage still fails it says "Still couldn't save…", and it closes with "Your changes are saved" once a full write works. The next edit retries in the background. |
| A32 | Wearable companion (Apple Watch: capture, Focus, Pomodoro) | (new row) | **N/A (web)** | Watch companion apps need native watchOS/Wear OS code; Trellis has no native watch target. — — |
| A33 | Task reminder actions: Complete and Snooze from the reminder | (new row) | **Present** | A due reminder shows Done, 10 min, 1 hour, Tomorrow, Open and more. Snooze 10 min hides the alert, which comes back after 10 minutes; Done completes the task (R7-A33). OS-level notification action buttons exist only in the native apps (platform.js registers Done / Snooze / Open); in the page they are in-app alerts. — R7-A33 (t-r7.js) |

Rows whose status stayed the same but whose note changed:
- **285 (Present):** the round-6 leftovers are fixed in all 28 non-English languages (R7-285rec).
- **A23 (Present):** the Alt+Enter + Esc wart is gone (R7-A23).

## Builder claims: confirmed vs rejected

| Claim (wave 9) | Source | Verdict | Evidence |
|---|---|---|---|
| 258 Present (fixed): Copilot also in the task editor (W9A-02) | builder row 258, gap 1 | **Confirmed** | R7-258: chips in the task panel, existing contexts/tags only, 14 → 15 min. Nothing changes until a click; a title pause asks again; off when the switch is off. Real local server |
| 259 Present (fixed): timeout, reasoning effort, model list, extra params, Gemini (W9A-03) | builder row 259, gap 2 | **Confirmed** | R7-259: the 30 s timeout is enforced against a 45 s endpoint. reasoning_effort, output_config.effort and the Gemini thinking budget all reach the server. GET /models fills a pick list. Extra JSON is validated and merged. Gemini generateContent works with x-goog-api-key, and Breakdown works through Gemini |
| 285 leftovers fixed: repeat summary, unit select, "· then", "(new project)" chips, example titles (W9A-01) | builder row 285, gap 3 | **Confirmed** | R7-285rec: all 28 non-English languages are clean. The R6-285 re-run shows 0.2–0.6% English left, only "Microsoft To Do" |
| A15 Present (fixed): visible Select button (W9U-13) | builder row A15, gap 10 | **Confirmed** | R7-A15, R7-A15m: Next, Inbox, project and Focus; Select all, bulk move, Done / Esc / navigation end the mode; works at 400 px. ADD-07 passes |
| A23: Alt+Enter then Esc leaves no empty item (W9U-12) | builder gap 7 | **Confirmed** | R7-A23: the empty item is removed, an item with text is kept, also after a reload |
| (unclaimed for Mindwtr) Ramble live voice capture (wave9-ai #3) | CONTRACT / wave9-ai.js | **Confirmed in part**: row 29 goes from DbD to Partial | R7-29: fake microphone → Whisper endpoint → AI split → Inbox tasks with dates. No offline Whisper; no speech-to-text for Gemini or Anthropic |

Confirmed: 5 of 5 explicit builder claims. Rejected: none.

## Builder claims not confirmed

None of the explicit claims was rejected. Caveats the builders' wording does not mention:
- **259:** "Present" holds against a faithful local server only. Real OpenAI / Anthropic / Gemini and their browser-CORS rules were not reachable here (marked "not verified against the real services"). Mindwtr's separate "Copilot model" setting has no Trellis equivalent (the quick tier uses the same model).
- **A15:** a row picked in select mode stays selected after you leave the list, so the bulk bar is still shown on the next list (minor). Fixed in wave 10 (W10U-06).

## Round-6 bugs: re-checked

| Round-6 bug | Round 7 | Evidence |
|---|---|---|
| 1. Repeat summary and repeat-unit select English in all 29 languages | **Fixed** | R7-285rec, R6-285 (recurrence summary "ok" in every language) |
| 2. Alt+Enter then Esc leaves an empty checklist item | **Fixed** | R7-A23 |
| 3. Done list did not show a just-completed task (History did) | **Unchanged, by design**: there is no separate Done route (`#done` falls back to Focus); History lists the task | R7-BUG-done |
| Export backup/CSV now a real file (round-6 improvement) | Still a file | IMP-01/02 pass |

## Bugs and regressions found outside the checklist (round 7)

1. **Flaky WebDAV first sync (PWA):** in the parallel run, a second PWA device synced with the WebDAV folder and did not receive device A's task, even 4 s later. It reproduced 2 times in about 22 runs (parallel load) and 0 of 15 isolated runs; the full PWA suite then passed 4 of 4. Possibly a race on a new device's first sync. Not scored; worth a look (`dbg-pwa02.js`).
2. **Select mode leaves a stale selection:** pick a row in select mode, then switch lists. Select mode ends but the row stays selected, and the bulk bar (with Move / Done / Export) is still shown on the new list. Minor; a bulk action there would include a task from another list (R7-A15 note). Fixed in wave 10 (W10U-06).
3. **Export selected CSV goes to the clipboard in the plain web page** ("CSV copied to the clipboard"). Export backup in the same page saves a file, so the two behave differently (R7-A30). Fixed in wave 10: a file is saved (W10U-07).
4. **Save failures are announced by a toast that goes away after about 4 s**, with no retry button (R7-A31). Mindwtr's banner stays until the save works. Fixed in wave 10: a banner with Try again (W10U-05).
5. **Checked and fine:**
   - No sideways scroll at 400 px in dark mode on 12 views, including Assigned, Pages, Settings → AI / General / Sync / Data, and the task panel of a recurring task (R7-BUG-400dark).
   - Select mode fits at 400 px with touch (R7-A15m).
   - Dark backgrounds are correct.
   - All 15 server tests, the MCP stdio tests and the round-3/4 server tests pass.
   - No page errors.


## Checklist changes

The checklist was re-scanned against Mindwtr's current `docs/feature-map/desktop.md` and `mobile.md` (17 Nov 2026) and ADRs 0021, 0026, 0027 and 0030. Ten rows were added (A24–A33); none were removed. 350 rows in total.

| Row | Feature | R7 status |
|---|---|---|
| A24 | Settings search box | Present (fixed) — W10U-01, W10U-02 |
| A25 | Text size | Present |
| A26 | Show task age | Present (fixed) — W10U-04 |
| A27 | Time format 12/24 h | Present (fixed) — W10U-03 |
| A28 | Date-only reminders at a chosen time (#1570) | Present (fixed) — W10D-01 |
| A29 | Calendar Completed toggle | Present |
| A30 | Export selected tasks as CSV | Present (fixed) — W10U-07 |
| A31 | Save-failure banner with Try again | Present (fixed) — W10U-05 |
| A32 | Wearable (Apple Watch) companion | N/A (web) |
| A33 | Complete / Snooze from a reminder | Present |

Other items from the feature map were already covered:
- Cancel task/project: rows 82–84.
- Link calendar event: 128.
- Copy link / ID: 253.
- Daily digest: 168.
- E-Ink: 282.
- Pomodoro: 103.
- Context automation intents: 32.
- Swipe actions: 318.
- TaskNotes export: 218.

## Prioritised remaining gaps (round 7)

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Ordered by how much a Mindwtr user would notice.

| # | Gap | Rows | Effort | Why it matters |
|---|---|---|---|---|
| 1 | No settings search (Settings box, or settings found by Ctrl+K) | A24 | fixed in wave 10 (W10U-01, W10U-02) | 13 categories with hundreds of options; Mindwtr users type to find a setting |
| 2 | Date-only reminders: only "Default times", which turns new dates into timed ones; existing, imported and synced date-only tasks get no reminder | A28 | S–M | GTD users keep most dates date-only — fixed in wave 10 (W10D-01) |
| 3 | No 12/24-hour time format setting (follows the browser locale) | A27 | fixed in wave 10 (W10U-03) | English UI with a 24-hour clock is common in Europe |
| 4 | Save failure: a toast that goes away instead of a banner that stays with Try again | A31 | fixed in wave 10 (W10U-05) | A failed save can go unnoticed |
| 5 | Voice: no offline Whisper (not feasible: model size, claude.ai build). Wave 10 added Gemini speech to text, the model and audio-language settings and keeping the recording as an attachment (W10A-02/03); Anthropic has no speech-to-text API | 29 | L (offline only) | Mindwtr's voice capture works offline |
| 6 | Export selected CSV copies to the clipboard in the plain page instead of saving a file | A30 | fixed in wave 10 (W10U-07) | Inconsistent with Export backup |
| 7 | No "show task age" option | A26 | fixed in wave 10 (W10U-04) | Small GTD hygiene aid |
| 8 | Select mode keeps a stale selection after switching lists | A15 (note) | fixed in wave 10 (W10U-06) | A bulk action can hit a task from another list |
| 9 | WebDAV first sync of a second PWA device flaked twice in about 22 runs | 223 (note) | S to investigate | Possible data not arriving on a new device — fixed in wave 10: race found and fixed (W10D-05) |
| 10 | ~~System notifications only while the page or PWA is open (native apps only)~~ | 170 | fixed in wave 10 (W10I-02, W10I-S01) | Web Push to the installed web app through the sync server |

Not verified here: real OpenAI / Anthropic / Gemini endpoints and their CORS rules (rows 182, 256–259); ICS hosts that block CORS still need the user's sync server (197); Obsidian live watch is Chromium-only (247).

## Full table

| # | Group | Feature (reference behaviour) | Source | R6 | Status | Evidence (test id, file) | Gap note |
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
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | DbD | **Partial (improved)** | R7-29 (t-r7.js), W10A-02, W10A-03 (wave10-ai.smoke.js) | Was Different by design (browser or host dictation only). Wave 9 adds Ramble. With an OpenAI-compatible provider, Quick Add shows a microphone button: it records the microphone, POSTs the audio to <base>/audio/transcriptions (Whisper API, model whisper-1, Bearer key), shows the editable transcript, and has the model split it into tasks with dates (a "smart parse"). The chosen tasks go to the Inbox with their due dates (R7-29, fake microphone plus a local server). Missing compared with Mindwtr: offline/local Whisper; speech-to-text through Gemini or Anthropic (no Ramble button with those providers); a speech-to-text model or audio-language setting in the UI; keeping the recording as an audio attachment from Quick Add. The notes mic is browser/host dictation, not the provider's speech-to-text. **Wave 10 (W10A-02/03):** Settings → AI → Voice capture sets the speech-to-text model and the audio language (sent as `language` to /audio/transcriptions, or named in the Gemini prompt); Ramble now works with Gemini (audio as inline data to generateContent; WebM/Opus converted to 16 kHz WAV on the device); "Keep the recording as an attachment" (default in settings, per recording in the review step) attaches the audio to every task Ramble creates. Left: offline/local Whisper is not feasible here (smallest useful model ~75 MB plus a WebAssembly runtime; not loadable in the claude.ai build); Anthropic has no speech-to-text API, which Settings explains. |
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
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | Pa | **Present (fixed)** | W10I-02 (server/test/wave10-int.test.js), W10I-U01/U02, W10I-S01 | (Wave 10) The installed web app gets OS notifications with Trellis closed: the sync server sends due reminders as Web Push (VAPID + RFC 8291), the service worker shows them with Complete / Snooze actions. Needs a Trellis Sync server; not on the claude.ai page; unverified against real push services. |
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
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | P | **Present** | R5-197 (t-r5.js) | Mindwtr Web supports ICS subscription URLs; the Trellis web page now does too. Settings → Calendar → subscribe by iCal URL. A feed host that sends no CORS headers is fetched by the user's sync server (W6D.lastIcsVia = "server"). Timed and all-day events show read-only in the week view, are not tasks, and stay cached after a reload with the feed offline. Server side: token required; loopback, 169.254.169.254 and file: are refused on a default server; a non-calendar body is refused (R5-197). Was "Native — not testable here". |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | P | **Present** | R2-198 (t-r2.js), R3-128 (t-r3.js) |  |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | P | **Present** | R3-199 (t-r3.js) |  |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | P | **Present** | R3-200 (t-r3.js) |  |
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
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | DbD | **Different by design** | IMP-07 (t-import.js) | In-app column mapper instead of a conversion script. |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | P | **Present** | IMP-08 (t-import.js), R2-221 (t-r2.js) |  |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | Nat | **Native — not testable here** | — | folder provider available only under Tauri |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | P | **Present** | PWA-02 (pwa-tests.js) | Wave 10: the flaky first sync of a second device (2 of ~22 runs) was a real race, now fixed: a sync already running (the apps' start-up sync, 1.5 s after load) had taken its snapshot before device A's task was created; "Sync now" shared that run, and applying its result deleted the new task on A, so A's file never had it. Applying a result now keeps records created or edited meanwhile, and a caller with newer changes gets a follow-up sync. Auditor PWA script under 8–12 parallel runs: 4 failures in 40 before, 0 in 68 after; W10D-05 (app/test/wave10-data.smoke.js, 30-run stress) and W10D-05u (app/test/wave10-data.test.js). |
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
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | DbD | **Different by design** | — | Pulls Jira issues through the Atlassian connector instead of Jira automation pushing to the server. |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | Nat | **Native — not testable here** | — | local capture endpoint in apps |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | P | **Present** | R3-SRV-250 (r3-server.js), R4-SRV-qa (t-r4.js), R4-SRV-mcp-qa (r4-server.js) | Local stdio helper and cloud mode, read-only by default; quick-add now uses the user's style from the synced settings (R4-SRV-mcp-qa, R3-SRV-BUG-qa). |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | P | **Present** | INT-02 (t-misc.js), R2-254 (t-r2.js) |  |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | P | **Present** | INT-03 (t-misc.js), R2-254 (t-r2.js) |  |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | P | **Present** | R6-256 (t-r6.js) | Was Different by design (host model only). In wave 8 the plain web page can use the user's own Anthropic or OpenAI-compatible endpoint (Settings → AI). Clarify with AI in the clarify wizard sends one request with the item to that provider and shows a next action plus contexts and tags. Nothing changes until Apply, which puts the next action into the title (R6-256). Tested against a local OpenAI-compatible server (the setup Mindwtr documents for llama.cpp, Ollama and LM Studio); not verified against the real OpenAI or Anthropic services. |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | P | **Present** | R6-257 (t-r6.js) | Was Different by design. With the web provider, Suggest steps in the task panel offers three steps with checkboxes, and only the chosen steps become checklist items (R6-257). Local OpenAI-compatible server; not verified against the real services. |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | Pa | **Present** | R6-258 (t-r6.js), R7-258 (t-r7.js) | Builders' wave-9 claim confirmed. Quick Add part as in round 6 (R6-258). New: with "Suggest while typing" on, the task panel shows "Suggest contexts, tags and time" under the title. One request with the title goes to the user's provider; the chips are existing contexts and tags only, plus the estimate rounded to a preset (14 → 15). Nothing changes until a chip is clicked; clicked chips are applied and saved (after reload), unclicked ones are not. A pause after editing the title asks again with the new title. With the switch off the panel shows nothing (R7-258). Tested against a local OpenAI-compatible HTTP server; not verified against the real services. |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | Pa | **Present** | R6-259 (t-r6.js), R7-259 (t-r7.js) | Builders' wave-9 claim confirmed against a real local HTTP server (not an in-page mock). Settings → AI now offers Anthropic, OpenAI-compatible and Google Gemini. Request timeout 30/60/120/300 s is enforced: with 30 s chosen, an endpoint that answers after 45 s stops at 30 s with a clear message. Reasoning effort (default/low/medium/high) is sent as reasoning_effort (OpenAI-compatible), output_config.effort (Anthropic) and a thinking budget (Gemini). "Load models" does GET <base>/models with the key and fills a pick list (Gemini lists only generateContent models). Extra request parameters must be a JSON object (invalid input refused) and are merged into every chat request, also from Breakdown. Gemini uses generateContent with x-goog-api-key, and Breakdown works through it. These settings stay on the device. From round 6: AES-GCM key storage, not synced (R6-259, R7-259). Not verified against the real OpenAI/Anthropic/Gemini services or their CORS rules; there is no separate "Copilot model" setting. |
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
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | N/A | **N/A (web)** | — | System font picker |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | P | **Present** | SET-02 (t-misc.js), R3-285 (t-r3.js), R4-285 (t-r4.js), R5-285 (t-r5.js), R5-285b (t-r5.js), R5-285pwa (t-r5.js), R6-285 (t-r6.js), R6-285keys (t-r6.js), R6-285pwa (t-r6.js), R7-285rec (t-r7.js) | The round-6 leftovers are fixed (builders' wave-9 claim confirmed). In all 28 non-English languages the repeat summary is translated: for example German "Alle 2 Wochen am Mi · 5-mal · Vorkommen 1 · dann 2. Dez., …", Japanese "2週間ごと（水） · 5回 · …". So are the repeat-unit select ("Stunden, Tage, Wochen…"), the quick-add "(new project)" chip and the Quick add settings examples (R7-285rec). The 23-screen DOM scan now leaves 0.2–0.6% English (503 reference sentences); what is left is the product name "Microsoft To Do" (R6-285 re-run). All locales have every one of the 5,277 English keys (R6-285keys). The PWA loads languages on demand and Hebrew is right-to-left (R6-285pwa). |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | P | **Present** | SET-03 (t-misc.js), R2-286 (t-r2.js) |  |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | P | **Present** | SET-04 (t-misc.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | P | **Present** | SET-05 (t-misc.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | P | **Present** | SET-06a (t-misc.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | P | **Present** | SET-06 (t-misc.js), R2-292 (t-r2.js) |  |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | P | **Present** | CL-02 (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | P | **Present** | SET-07 (t-misc.js), R3-295 (t-r3.js) |  |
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
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | DbD | **Present** | ADD-07 (t-misc.js), R7-A15 (t-r7.js), R7-A15m (t-r7.js) | Was Different by design. Builders' wave-9 claim confirmed. Next, Inbox, project views and Focus show a Select button in the list header. In select mode every row has a checkbox, a click selects instead of opening, and the bar offers Select all and Done. Bulk Move → Someday applied to the selection. The header Done, Esc and changing lists all end select mode. Ctrl-click still selects. At 400 px (touch, dark) the button is visible, a tap selects, and the bar fits (R7-A15, R7-A15m). Small wart: a row picked in select mode stays selected after you leave the list, so the bulk bar is still shown on the next list. The round-1 probe ADD-07 now passes too. Wave 10 (W10U-06): changing lists, or the back button, now also clears the selection, so the bulk bar no longer carries over. |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | P | **Present** | R2-A16 (t-r2.js), R2-A16b (t-r2.js), EXT-01 (x-extra.js), EXT-02 (x-extra.js) |  |
| A17 | Organize / lists | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand for scheduling | `use/desktop.md` | P | **Present** | R2-A17 (t-r2.js), R3-A17 (t-r3.js) |  |
| A18 | Settings | Open sandbox: a separate sample workspace for screenshots/recordings, with Reset and Exit; edits never sync or touch the real library | `data-sync/diagnostics-logs.md` | P | **Present** | R3-A18 (superseded) (t-r3.js), R4-A18 (t-r4.js), R5-A18 (t-r5.js), R6-A18 (t-r6.js) | Sandbox flow as in round 4 (R4-A18). The samples have checklists. The round-5 gap is fixed: with the UI in de/fr/es/ru/zh-CN the sample projects and all 22 sample tasks are localised ("Die Küche auffrischen", "翻新厨房"), as Mindwtr does for the same five languages (R6-A18). |
| A19 | Sync | "Allow insecure connections (HTTP)" switch to accept plain HTTP for a non-private sync host | `data-sync/index.md` | P | **Present** | R3-A19 (superseded) (t-r3.js), R4-A19 (t-r4.js), R5-A19 (t-r5.js) | As in round 5 (R4-A19, R5-A19). The HTTP banner is now translated (w6d.httpBanner in every locale; for example German "Die Synchronisierung mit {host} nutzt unverschlüsseltes HTTP …"). |
| A20 | Organize / lists | Project pickers list active projects first, then Someday and Waiting projects under a "Someday / Waiting" heading | `use/desktop.md` | P | **Present** | R4-A20 (t-r4.js), R5-A20 (t-r5.js) | As in round 5 (R4-A20, R5-A20). The heading is now translated, for example German "Projekte „Irgendwann“ und „Wartend“" (R6-285, R5-285). |
| A21 | Projects & sections | Duplicate task: fresh copy keeps fields and checked checklist items; done source → copy in Inbox; out of Focus; own recurrence series | `use/reusable-lists.md` | P | **Present** | R5-A21 (t-r5.js), R6-A21 (t-r6.js) | As in round 5 (R5-A21). The wave-7 differences are fixed: a file attachment stays with the original, checklist items get new ids and keep their checked state, and links are still copied. Completed rows in History show a copy button on hover; clicking it makes an open Inbox copy (R6-A21). |
| A22 | Projects & sections | Reset checklist: unchecks every item in place and reopens a done task | `use/reusable-lists.md` | P | **Present** | R5-A22 (t-r5.js) | Task menu → Reset checklist unchecks every item, updates the same task and reopens a done task (R5-A22). |
| A23 | Projects & sections | Reorder checklist items with a drag handle (text and checkmark move with the item) | `use/reusable-lists.md` | P | **Present** | R5-A23 (t-r5.js), R6-A23 (t-r6.js), R7-A23 (t-r7.js) | Drag handle as in round 5 (R5-A23). Wave 7 adds what was missing: a ⋯ menu on every item with Move to top / Move to bottom / Add item below (the checkmark moves with the item). Alt+Shift+↑/↓ move an item to the top or bottom. Alt+Enter adds an item below, focus goes into it, and an added item left empty disappears when you leave it. The order is kept after reload (R6-A23). The round-6 wart is fixed: Alt+Enter followed by Esc closes the panel and the empty item is removed. An item with text typed before Esc is kept, also after a reload (R7-A23, W9U-12 claim confirmed). |
| A24 | Settings | Settings search box (type to find a setting; Enter opens its page and highlights the row) | `docs/feature-map/desktop.md (Settings search)` | new | **Present (fixed)** | R7-A24 ✗ (t-r7.js) | No search box on the Settings pages. Ctrl+K and Quick Open do not find settings: "Text size" and "density" give "No matches" (R7-A24). Users browse 13 categories instead. Wave 10 (W10U-01, W10U-02, W10U-12): a "Search settings" box above the Settings pages lists matching settings, buttons and sections with their category; ↑/↓ and Enter or a click open the category, scroll to the setting, highlight it and focus its control. Ctrl/Cmd+K lists matching settings too ("Setting · Appearance › …"); "Text size" and "density" are found. |
| A25 | Settings | Text size for the whole interface | `docs/feature-map/desktop.md (Settings › General)` | new | **Present** | R7-A25 (t-r7.js) | Settings → Appearance → Text size (85–135%) scales the whole interface: a row is 139 px at 135% and 93 px at 90%. The choice is kept after a reload; it is a per-device setting (R7-A25). |
| A26 | Settings | Show task age in rows (Look & Feel setting) | `docs/feature-map/desktop.md (Settings › General)` | new | **Present (fixed)** | R7-A26-27 (t-r7.js) | No "show task age" setting, and a 40-day-old task shows no age in its row (R7-A26-27). Wave 10 (W10U-04): Settings → Appearance → Show task age; open task rows show "3 days old", "5 weeks old" and so on (not done tasks, not tasks added today). |
| A27 | Settings | Time format setting (12-hour / 24-hour) independent of language | `docs/feature-map/desktop.md (Regional formats)` | new | **Present (fixed)** | R7-A26-27 (t-r7.js) | No 12/24-hour setting. Times follow the browser locale ("Friday 2:30 PM" in en-US); a user cannot pick a 24-hour clock with an English UI (R7-A26-27). Wave 10 (W10U-03): Settings → Appearance → Time format: Follow the language, 12-hour or 24-hour, independent of the language (12-hour also with German). Applies to every time the app formats (rows, task panel, calendar, reminders, history); kept after reload. Native time inputs still follow the device. |
| A28 | Reminders & notifications | Date-only start/due reminders at a chosen local time (off by default) | `docs/feature-map/desktop.md (#1570)` | new | **Present (fixed)** | R7-A28 (t-r7.js), W10D-01 (app/test/wave10-data.smoke.js) | Wave-9 "Default times" (Settings → General: Due / Start / Planned) give a date set without a time that time. A due date typed in the task panel became 2026-11-17T09:00, and its reminder fired at 09:00 (R7-A28). Mindwtr keeps the task date-only and reminds at the chosen time. In Trellis a task that was already date-only (or one that comes in from import or sync) gets no reminder, and the data changes from date-only to timed. (Wave 10, fixed: Settings → Reminders → "Reminders for dates without a time" — a start or due date without a time reminds at the chosen time on its day; existing, imported and synced date-only tasks included, the date stays date-only, off by default, today and later only — W10D-01 in app/test/wave10-data.smoke.js.) |
| A29 | Calendar | Calendar "Completed" toggle shows done and archived tasks on their completion day | `docs/feature-map/desktop.md (Calendar)` | new | **Present** | R7-A29 (t-r7.js) | Calendar toolbar → Completed: done and archived tasks appear only while it is on, on their completion day (15 Nov), not on their due date (R7-A29). |
| A30 | Organize / lists | Bulk selection: Export selected tasks as CSV | `docs/feature-map/desktop.md (Bulk selection)` | new | **Present (fixed)** | R7-A30 (t-r7.js) | The bulk bar has Export CSV. The output holds a header and exactly the selected tasks, in Mindwtr CSV columns (R7-A30). In the plain web page it is copied to the clipboard ("CSV copied") rather than saved as a file; it saves a file only where CAP.downloads exists. Mindwtr saves a file, and Trellis's own Export backup does save a file in the same page. Wave 10 (W10U-07): in a plain browser, the PWA and the apps, bulk Export CSV saves trellis-<date>.csv (header + the selected tasks). In claude.ai it uses the downloads capability, or the clipboard where there is none. |
| A31 | Sync | Save-failure banner ("Your latest changes could not be saved") with Try again | `docs/feature-map/desktop.md (Save failure banner)` | new | **Present (fixed)** | R7-A31 (t-r7.js) | When saves fail (storage made to throw), a toast says "Couldn't save a change … it retries on your next edit", and the task survives once saving works again (R7-A31). Mindwtr shows a banner that stays, with Try again; Trellis's toast disappears after about 4 s and has no retry button. Wave 10 (W10U-05): a banner "Your latest changes could not be saved" (role=alert) stays, with Try again and Hide. Try again writes every task, project, page and the settings again; while storage still fails it says "Still couldn't save…", and it closes with "Your changes are saved" once a full write works. The next edit retries in the background. |
| A32 | Platforms | Wearable companion (Apple Watch: capture, Focus, Pomodoro) | `docs/adr/0026-watch-companion-boundary.md; README comparison` | new | **N/A (web)** | — | Watch companion apps need native watchOS/Wear OS code; Trellis has no native watch target. |
| A33 | Reminders & notifications | Task reminder actions: Complete and Snooze from the reminder | `docs/feature-map/mobile.md (Notification actions)` | new | **Present** | R7-A33 (t-r7.js) | A due reminder shows Done, 10 min, 1 hour, Tomorrow, Open and more. Snooze 10 min hides the alert, which comes back after 10 minutes; Done completes the task (R7-A33). OS-level notification action buttons exist only in the native apps (platform.js registers Done / Snooze / Open); in the page they are in-app alerts. |
