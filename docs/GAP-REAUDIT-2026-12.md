# Feature gap re-audit, December 2026

Date: 2026-12-11. Commit audited: `3b45d50f` (feat/sync-and-native). No app code was changed for this audit.

This file replaces the gap lists in older documents as the list of what to build next. Those documents are now out of date:

- `docs/PARITY-REPORT.md` and `docs/PARITY-REAUDIT.md` (2026-11-15) still list 49 Partial / Missing Mindwtr rows. Round 11 of the benchmark (`docs/benchmarks/FULL-MINDWTR.md`, 2026-12-03) scores 48 of them Present. The 49th, row 320, is now Different by design.
- `docs/BENCH-CLOSED.md`, `BENCH-SUPERPROD.md` and `BENCH-VIKUNJA.md` (2026-11-15) list about 260 Partial / Missing rows for seven products. Eleven benchmark rounds have re-audited each product's checklist since then (`docs/benchmarks/FULL-*.md`). Round 11 left only a few rows per product short of Present.
- After round 11, wave G (round-11 fixes and gaps, 2026-12-03) and wave H (Google Tasks, offline speech engine) closed most of the rows and bugs that round 11 still listed.

So the real open list is short. It is mostly native-only work plus about a dozen small-to-medium web features.

## How this was checked

1. **Sources read:** PARITY-REPORT, PARITY-REAUDIT, the three BENCH files, ACTION-LIST "Known gaps", CHANGELOG (Unreleased plus "Known issues / not verified" of 2.0.0-beta.1), `docs/archive/` (no gap lists there), all 14 round-11 reports in `docs/benchmarks/` with their "New bugs" and "Prioritised gap list" sections, and the wave G / H commit messages.
2. **Code:** I grepped `app/js`, `app/src/lib`, `server/src` and `server/src/cli` for each open row. Evidence is in the tables.
3. **Browser, current commit (Playwright Chromium, `file://…/app/index.html`):** I re-ran the repo's own regression suites for these rows. All passed (395 checks):

   | Suite | Checks | Covers |
   |---|---|---|
   | `app/test/parity3.smoke.js` | 78 ok | re-audit rows 19, 24, 64, 96, 99, 114, 118, 120, 150, 204, 205, 303, 319 |
   | `app/test/parity2.smoke.js` | 65 ok | pass-2 rows (sync encryption UI, trash, swipe, toolbar…) |
   | `app/test/mindwtr-gaps.smoke.js` | 104 ok | rows 61, 81, 124, 211, 213–216 (ZIP), 218, 221, 276, recovery snapshots |
   | `app/test/g-tasks.smoke.js` | 30 ok | wave G: TW filter words, drawer repeat without ends, `+Ann`, CSV skip rows, intervals by clock time, side panel |
   | `app/test/g-platform.smoke.js` | 16 ok | wave G: e-mail / iCal addresses on the web page, draggable repeat previews, planned reminders, floating stickies, Quick entry autofill, background sync |
   | `app/test/g-notes.smoke.js` | 31 ok | wave G: file pickers, word goal, graph fit, peek Esc, vault tags, table Tab, kanban covers, database filter builder |
   | `app/test/g-collab.smoke.js` | 32 ok | wave G: sealed e2e chat files, phrase sign-in, relation / bucket-count settings, project labels |
   | `app/test/r11.smoke.js` | 39 ok | round-11 claims |

   I also ran my own spot probe (not committed). It confirmed:
   - "Zahnarzt anrufen morgen" in German gives due = tomorrow (row 14).
   - 30 UI languages, and Arabic sets `dir="rtl"` (rows 285, 308).
   - The calendar's next button changes the hash to `#calendar-month-2027-01-11` (row 195).
   - `status:deleted`, `created: today` and `project.isnt:` compile without error (TW bugs 1 and 2, Todoist N2).
   - Project list rows still have no `HOME-n` identifier, although cross-project lists show it (Vikunja VK-T26, still open).
4. **Not run here:** native shells (Tauri, Capacitor), Docker, real third-party accounts. The round-11 auditors tested integrations against local fakes only. That still holds.

Classes: **Done** (evidence) · **Still partial** (what exactly is missing) · **Still missing** · **Can't build here** (needs real devices, native toolchain, real accounts or hardware) · **Won't-fix candidate** (reason given).

## Counts

Counted per table entry. Some entries bundle several product rows; the product-row count follows in brackets.

| Source | Entries | Done | Still partial | Still missing | Can't build here | Won't-fix candidate |
|---|---|---|---|---|---|---|
| A. PARITY-REPORT Partial / Missing | 49 | 48 | 0 | 0 | 0 | 1 (row 320) |
| B. PARITY-REAUDIT "partially works" / "does not work" rows and minor notes | 16 | 16 | 0 | 0 | 0 | 0 |
| C. BENCH-* (2026-11-15) Partial / Missing (≈260 rows, 7 products) | carried into FULL-*, see D | — | — | — | — | — |
| D. Round-11 open rows, new bugs and prioritised gaps (all 14 products), after waves G / H | 80 | 62 (G1–G14 built on 2026-12-11) | 0 | 0 | 12 (59 product rows) | 6 (13 product rows) |
| E. ACTION-LIST known gaps and CHANGELOG known issues | 15 | 2 | 0 | 0 | 11 | 2 |
| **Total (A + B + D + E)** | **160** | **128** | **0** | **0** | **23 (70 product rows)** | **9 (16 product rows)** |

Buildable and still open: **14 gaps** at the audit, specified below (G1–G14). G1–G13 were built on 2026-12-11 (workstreams WS1–WS5; WS4 after an independent security review whose findings were fixed), and G14 (places on tags and the Nearby list while open, off by default) the same day. None remains open.

## A. Mindwtr parity rows (PARITY-REPORT Partial / Missing)

Round-11 test IDs are the auditor's (in `docs/benchmarks/FULL-MINDWTR.md`). "Suite" means a repo suite I re-ran at `3b45d50f`.

| # | Feature | Old status | Now | Evidence |
|---|---|---|---|---|
| 14 | Localised date phrases | Missing | **Done** | `js/core/parse-langs.js` (de, nl, …); my probe: "morgen" → tomorrow; CAP-14 |
| 30 | Save audio attachments | Missing | **Done** | AI-29-30; voice capture keeps the recording (`js/ai/voice-capture.js`) |
| 45 | Add link while processing | Partial | **Done** | CL-45 |
| 54 | Bulk Move to section, Someday projects in sections | Partial | **Done** | ORG-54, R11-54 |
| 61 | Remembered folded groups | Partial | **Done** | ORG-60-61; suite mindwtr-gaps |
| 66 | Drop task on sidebar status lists | Partial | **Done** | ORG-66; `js/tasks/drag-to-lists.js` |
| 81 | Archive retention with confirmation | Partial | **Done** | ORG-80-81; `js/io/recovery-snapshots.js` (retention); suite mindwtr-gaps |
| 124 | Convert project to section | Missing | **Done** | PRJ-124; `js/projects/project-menu.js` §5 |
| 128 | Link calendar event to project | Missing | **Done** | PRJ-128 |
| 134 | Contexts view filter, multi-select, All/Any | Partial | **Done** | AR-134-136 |
| 135 | Drag task onto a context | Missing | **Done** | AR-134-136; suite parity3 (drop on contexts) |
| 141 | Saved Context filters | Partial | **Done** | AR-141 |
| 170 | System notifications | Partial | **Done** | RM-163-170 (Web Push in the PWA, native scheduling) |
| 178 | Reflection share card | Missing | **Done** | RV-177-178; `js/review/reflection-card.js` |
| 186 | Search Filters panel | Partial | **Done** | SR-186; `js/views/filter-builder.js` |
| 195 | Calendar state in URL | Missing | **Done** | `js/calendar/bookmark-hash.js`; my probe: hash `#calendar-month-…` |
| 198 | Create task from external event | Missing | **Done** | CA-197-200 |
| 199 | Show in Areas for external calendars | Missing | **Done** | CA-197-200, MS-199 |
| 200 | ICS CATEGORIES, feed colours | Missing | **Done** | CA-200, CA-200hide, CA-200bug |
| 206 | Global Timeline (drag, resize, filter) | Partial | **Done** | BD-206-207, PRJ-120-121 |
| 207 | Timeline vertical reorder | Missing | **Done** | BD-206-207 |
| 211 | Recovery snapshots list | Partial | **Done** | IO-211; suite mindwtr-gaps |
| 213–216 | Todoist / TickTick / DGT / OmniFocus ZIP import | Partial | **Done** | `js/io/zip.js`; IO-213-216; suite mindwtr-gaps (ZIP fixtures) |
| 218 | TaskNotes export | Missing | **Done** | IO-218; suite mindwtr-gaps |
| 221 | Attachment orphan cleanup in app | Partial | **Done** | IO-221 |
| 227 | Per-item merge, delete-vs-live window | Partial | **Done** | SRV-224-227; property and model tests of merge (CHANGELOG Unreleased) |
| 228 | Auto-sync triggers, backoff | Partial | **Done** | SY-228; `js/sync/auto-sync.js`; background sync in the installed app fixed in wave G (`1df11ce0`, suite g-platform) |
| 230 | Choose settings sync groups | Partial | **Done** | SY-230; `js/sync/settings-sync-groups.js` |
| 234 | Server REST areas / sections | Missing | **Done** | SRV-233-234; `server/src/areas-sections.js` |
| 241 | Workspaces | Missing | **Done** | SY-241; `js/projects/workspaces.js`, `workspace-isolation.js` |
| 247 | Obsidian vault tasks | Missing | **Done** | IN-247; `js/integrations/obsidian-vault.js`, `obsidian-watch.js` |
| 250 | MCP server | Partial | **Done** | SRV-250; `server/src/mcp.js`, `mcp-stdio.js` |
| 254 | Attachments on tasks and projects | Partial | **Done** | IN-254-255; `js/tasks/attachments*.js` (server and large files) |
| 255 | Paste image into description | Missing | **Done** | IN-254-255; `js/tasks/inline-paste.js` |
| 276 | Arrow pane traversal | Missing | **Done** | KB-271-277; suite mindwtr-gaps |
| 280 | Vim h / l | Missing | **Done** | KB-278-280, R11-280 |
| 282 | Extra themes | Partial | **Done** | ST-282-A14; `js/settings/look-and-feel.js` THEMES / NTHEMES |
| 285 | UI languages | Partial | **Done** | 30 languages (my probe); ST-285-308 |
| 286 | Date format | Missing | **Done** | ST-286-287-A27; `js/settings/date-display.js` |
| 295 | Task editor layout | Missing | **Done** | ST-295; `js/tasks/editor-layout.js` |
| 297 | Default schedule time | Partial | **Done** | CA-192-193; `js/tasks/default-times.js` |
| 308 | RTL languages | Missing | **Done** | ar, fa, he are RTL (`js/i18n/languages.js`); my probe: `dir="rtl"` |
| 309 | Localised date parsing | Missing | **Done** | same as 14 (round 11 folded it into 14) |
| 314 | Offline page | Partial | **Done** | PWA-312-314 (service worker, vendored libraries) |
| 315 | Docker serves web app and sync server | Partial | **Done** (not runnable here) | SRV-315web: the image builds the PWA and the server serves it (`server/src/webapp.js`). No Docker daemon here |
| 320 | Getting Started project | Partial | **Won't-fix candidate** | Round 11 scores it Different by design: example tasks plus a Quick tour (`js/settings/quick-tour.js`) do the same job. A Getting Started project would duplicate them |

## B. Re-audit rows that claimed more than the code did

All 16 are **Done**. Suite parity3 (78 checks) re-verified 13 of them at `3b45d50f`. The rest are covered by round 11.

| # | What the re-audit found missing | Now | Evidence |
|---|---|---|---|
| 19 | Token suggestions in the title field | Done | suite parity3 |
| 24 | Capture destination Section and None | Done | suite parity3 |
| 64 | First description line in rows | Done | suite parity3 |
| 96 | Saved Focus filter chips with project / priority | Done | suite parity3 |
| 99 | Focus only remembered | Done | suite parity3 |
| 114 | Drag task onto sidebar project | Done | suite parity3 |
| 118 | Section reorder | Done | suite parity3 |
| 120 | Project bars, global Timeline | Done | suite parity3 |
| 150 | +2 / +3 day picks | Done | suite parity3 |
| 204 | Board manual order without SortableJS | Done | suite parity3 |
| 205 | Board due-date filter | Done | suite parity3 |
| 303 | About: version, updates, feedback | Done | suite parity3 |
| 319 | Long-press selects / sets start | Done | suite parity3 |
| 277 | Esc returns focus to the task | Done | KB-271-277 |
| 33 | Add to checklist only for title-only items | Done | CAP-33 |
| 7 | Untimed `/remind-due` leaves its token | Done | CAP-07 |

## C. BENCH-* rows (2026-11-15)

Each product in BENCH-CLOSED (Todoist, Microsoft To Do, TickTick, Things, OmniFocus), BENCH-SUPERPROD and BENCH-VIKUNJA has a FULL-* report that took its checklist over and grew it (for example, Todoist 127 → 151 rows). In round 11 each scores 92.5–99.5 % Present. The Partial / Missing rows these products have left after round 11 are all in section D.

As a check on that hand-over, I grepped for 23 of the BENCH Missing rows. Each had implementing code: project comments (`js/projects/project-comments.js`), archive section, print, promote step to task, add on top, default notes template (SP-A03), project bookmarks (`js/projects/bookmarks.js`), Domina mode, celebration, board and Gantt keyboard navigation, filter-based buckets, greeting and recently viewed projects, list backgrounds, add existing task, `/section`, comma-separated filter lists, completion sound, e-mail reminders, Trello import, karma.

## D. Round-11 open items after waves G and H

### D1. Done since round 11

These 51 entries are **Done**. Evidence is the wave G / H commit (or the WS2 branch) and the suite I re-ran.

| Product · row / bug | Item | Evidence |
|---|---|---|
| AFFiNE 77 | Database filter builder with the database's own property types | `be35c2e2` GN-10; suite g-notes |
| AFFiNE N1 | Esc on peek after Ctrl+click | GN-05; suite g-notes |
| AFFiNE N2 | Obsidian front-matter tags as doc tags | GN-06; suite g-notes |
| Anytype bug 1 | File pickers stay current | GN-02, `1df11ce0` (ARCH-6 rule); suite g-notes |
| Anytype bug 2 | Object property offers library files | GN-02 |
| Anytype 100 | Files in e2e chats | `3c86dcb6` COLL-06c; suite g-collab |
| Anytype 102 (default) | E2E on by default for spaces on a remote server | `js/spaces/spaces-ui.js` l.43 (option checked when the server is remote); "e2e by default" merge 2026-12-09. Converting an existing plain space is still missing: G9 |
| Anytype 105 (reconnect) | Paired devices reconnect automatically | `js/spaces/p2p-signal.js` ("Connect automatically", relay through the user's server or a peer). LAN discovery without any relay can't be done in a browser: see D3 |
| AppFlowy N1 | Tab between page table cells | GN-07 |
| AppFlowy N2 | Mention notice with title | COLL-08 |
| AppFlowy N3 / Todoist N1 | Installed app: Background Sync, periodic sync and back-online flush start a round | `1df11ce0` PWA-06; suite g-platform |
| AppFlowy 131 | Restricted record leaves the screen at once | `284330bb` |
| Mindwtr 29 (engine) | Built-in offline speech engine | wave H `b019f989` (whisper.cpp WASM, SHA-384 pinned). The model is still not shipped: see D2 |
| Mindwtr 217 / 247 obs. | Settings import picks survive lazy redraws | GN-01 |
| MS To Do bug 1 | Include-nulls for time / estimate | `8a8c53f9`; suite g-tasks |
| OmniFocus 67 | Notifications at planned dates | `284330bb` `remindAtPlanned` (C75d; on in OmniFocus and Todoist presets) |
| Plane 76 | E-mail-in set-up on the web page | `284330bb`; suite g-platform |
| Plane 104 | Per-project labels | `3c86dcb6` GCO-03 |
| Taskwarrior 38 / bug 2 | `.isnt` is the exact negation of `.is` | GTS-03; suite g-tasks |
| Taskwarrior bug 1 (rows 18, 52, 58) | `status:deleted`, `+DELETED` | GTS-02 |
| Taskwarrior bug 3 | `deadline.before:` on date properties | GTS-03 |
| Taskwarrior bug 4 | `urgency.over:` | GTS-03 |
| Taskwarrior bug 5 | `project:Home.Garden` | GTS-03 |
| Taskwarrior bug 6 | Drawer crash on a rule without `ends` | GTS-01 |
| Taskwarrior 192 | Details beside the list | `febc04a6` GTS-07 |
| Taskwarrior 200 | Edit intervals by clock time (app and CLI) | `32dc5464` GTS-06 |
| Taskwarrior 228 | Shell completion | `862f2475`; `server/src/cli.js` l.167 |
| Taskwarrior 229 (G4) | `trellis calc <expr>`: a date (`eom+2d`, `now+1wk`) in local time or a duration (`2h30min` → `PT2H30M`), `--json`, exit 2 with usage on a parse error | WS2 `server/src/cli/calc.js`; server/test/ws2-cli.test.js WS2-C01–C05 |
| Taskwarrior 49 (G5) | A prefix (8+ hex digits) of the Taskwarrior uuid (export uuid or an imported task's own) as an id word and in `uuid:`, in the CLI and the app's filter; ambiguity names the count | WS2 `js/taskwarrior/tw-format.js` uuidAtom, `app/js/core/parse.js` (uuid branch), `server/src/cli/model.js`; WS2-C06–C09, app/test/ws2-gaps.test.js WS2-U01–U03, ws2-gaps.smoke.js WS2-S01 |
| Taskwarrior 230 (G6) | Per-source title / project templates and a label map (label → tag / priority / property) for issue sources, in the app and the sync server's runner | WS2 `js/integrations/tracker-sources.js` (applyTemplates, Settings fields), hooks in `js/integrations/task-sources.js`, `server/src/integrations.js`; WS2-U04–U09, server/test/source-templates.test.js, ws2-gaps.smoke.js WS2-S02 |
| Taskwarrior 122–127, 211–227 | CLI aliases, rc overrides, filter-modify, count, context, reports, import | round 11 (CLI rows were already Present) |
| Things 4 | Upcoming weeks / months / Later | Later chip in every look (`js/core/ui-base.js` l.814). On by default only in the Things look; the deadline countdown has a switch in every look since G2 (WS1) |
| TickTick K1 | Google sign-in from the web app completes | `606ce46f` |
| TickTick K2 / row 6 / row 69 | Create e-mail and iCal addresses from web Settings | `284330bb` GPL; suite g-platform |
| TickTick 68 | Google two-way sync (blocked by K1) | `606ce46f` plus round-11 fake tests |
| TickTick 96 | Float a sticky note | `284330bb` |
| TickTick r10 bug 3 | Drag a repeat preview in Upcoming | `284330bb` (only this / this and later) |
| Todoist 10 | `+Ann` finds "Ann Lee" | GTS-04 |
| Todoist 33 | Default reminder for timed planned dates | `remindAtPlanned` (on in the Todoist preset) |
| Todoist N2 | `created: today` with a space | `8a8c53f9`; my probe |
| Todoist N3 | Template indent → sub-tasks | `8a8c53f9` |
| Vikunja V28 | Kanban cover image | GN-09 |
| Vikunja S03 | CSV Skip rows re-detects delimiter | GTS-05 |
| Vikunja T18 | Default relation setting | GCO-01 |
| Vikunja V26 | Always show bucket count setting | GCO-02 |
| Vikunja X03 / S08 | Vikunja preset badge from High | GTS-05 |
| Zettelkasten bug 1 | Word goal any number | GN-03 |
| Zettelkasten bug 2 | Graph fits the window | GN-04 |
| Zettelkasten 136 | Mermaid offline | round 11 (vendored) |
| SuperProd SP-R04 / SP-FD08 | Repeat modes, unfinished-day warning | round 11. The first-time offer was built later (G3, WS1) |
| AFFiNE 9, 30, 31, 118, 172–174; AppFlowy 32, 128–130, 175; Plane 82, 113 (built), 121 | Round-10 gaps built before round 11 | round 11 |

### D2. Still open and buildable here

| Gap | Product · row | Class | What exactly is missing |
|---|---|---|---|
| G1 | Vikunja VK-T26 | **Done 2026-12-11 (WS1)** | Built: project list rows show `HOME-n` (`js/core/ui-base.js` rowMeta, the `noProject` branch; `app/test/task-list-polish.smoke.js` WS1-G1). Was: the `HOME-n` identifier shows on cross-project rows (`js/core/ui-base.js` l.517) but not on the project's own list rows, which render with `noProject`. Verified: 0 rows with `HOME-n` on the project page |
| G2 | Things 26 (and 4) | **Done 2026-12-11 (WS1)** for 26 | Built: Choose how Trellis works → "Show deadlines as days left" (C78, `dueCountdown`, synced with the choices group; unset follows the Things look). The optional Upcoming months switch (4) is not built. Was: "N days left" deadline countdown only in the Things look (`js/tasks/todoist-ticktick-extras.js` cdLabel). There is no option to turn it on in other looks |
| G3 | SuperProd SP-FD08 | **Done 2026-12-11 (WS1)** | Built: Finish day offers the warning once per device (Turn on / No thanks; `js/tasks/time-tracking-ui.js` spFdOffer, device pref `fdOfferShown`). Was: the unfinished-day close warning is off outside the SP preset, and nothing offers it to people who track time |
| G4 | Taskwarrior 229 | Done (WS2, see D1) | No `trellis calc <expr>` (not in `OTHER_CMDS`, `server/src/cli.js` l.37) |
| G5 | Taskwarrior 49 | Done (WS2, see D1) | A prefix of the Taskwarrior export uuid (`TWA.uuidFor`) is not accepted in `uuid:` or as an id word. Only the full uuid or the Trellis id prefix works |
| G6 | Taskwarrior 230 (Bugwarrior) | Done (WS2, see D1) | Issue titles are hard-coded `"{title} ({repo}#{n})"` (`js/integrations/issue-sources.js` l.12, l.22; `tracker-sources.js` l.66). There are no per-source title / project templates and no label → tag / property mapping |
| G7 | AFFiNE 124, 126 | Done (WS3, 2026-12-11) | Was: image generation only in the doc writer. Now: "Restyle with AI…" (image-to-image through `/images/edits`, `AFA.editImage` / `AFA.imageDialog` in `js/ai/ai-writer.js`) in a page picture's toolbar and block menu (`js/notes/editor.js`) and on a board picture, and "Generate image…" in the board menu (`js/whiteboard/edgeless-elements.js`). Tests: ai-images.smoke.js AIM-01…03 |
| G8 | Mindwtr 222 | Done (WS3, 2026-12-11) | Was: the folder provider was apps-only. Now: in Chrome / Edge (web page, PWA) the provider entry in `js/sync/sync.js` has `webOk` instead of `appsOnly`, and `js/sync/folder-fsa.js` (lazy) syncs through the File System Access API over the unchanged `FolderTransport` / `runFileSync`, end-to-end encrypted by default. Tests: folder-fsa.test.js FSX-01…05, folder-fsa.smoke.js FSX-10…13 |
| G9 | Anytype 102 | Built (WS4) | The owner turns on end-to-end encryption on the members screen: `server/src/space-convert.js` deletes every plain file of the space but space.json, the owner's device seals and uploads, members are let in by fingerprint (`js/spaces/spaces-e2e.js`). Guests, people waiting and published items must go first |
| G10 | Anytype 103 | Built (WS4) | A sealed `spaceAccounts` record in the personal library (`js/spaces/space-accounts.js`, only while E2E sync is on); after phrase sign-in the device re-joins: plain spaces at once (new token, keeping the old token's library, device and phrase ties), encrypted ones wait for an admin |
| G11 | Plane 123 | Built (WS4) | A guest on one project at view / comment / intake (`js/spaces/share-ui.js`, `server/src/space-share.js`): fixed-field guest routes, every other route denied by the gate |
| G12 | Anytype 1 | Built (WS4) | Each member is a Human object of the space (`js/spaces/people-objects.js`) with "Assigned" and "Mentioned in"; chat mentions open it. Person property chips still show the name only |
| G13 | Translations | Done (WS5) | The 321 keys under `agd.*`, `lp.*`, `sfr.*`, `e2e.*`, `trust.*` and the 18 `fx.url*` keys are translated in all 29 locales and `app/locales/pending.json` is empty. Machine-made, not reviewed by native speakers (see the row below) |
| G14 (optional) | OmniFocus 9 (web part) | Done (2026-12-11) | Was: no place on tags and no Nearby list. Now: a tag's place `{lat, lng, r}` in `tagMeta` (synced), edited from the tag details (typed or pasted coordinates, a geo: URI or a maps link, or the current position; no map service), and a Nearby list in Extras while the app is open (`js/projects/places.js`, the "places" Lazy group, Features → Nearby, off by default). Geofencing stays native-only (D3). Privacy: docs/SECURITY-MODEL.md "Places on tags". Tests: places.test.js PLC-01…04, places.smoke.js PLC-10…15 |

### D3. Can't build here

| Product · row | Item | Why |
|---|---|---|
| Mindwtr 25, 26, 32, 246, 249, 300, 301; OmniFocus 55; Things 39; TickTick 7; Todoist 109; Vikunja X01; SuperProd SP-X03 | Global hotkey, tray, Android tile, App Intents, local REST API, launch at login | Native shells (Tauri / Capacitor). The code exists, but it has never been built or run on a device here (CHANGELOG known issues) |
| Mindwtr 31; MS To Do 58; OmniFocus 70; Things 58; TickTick 105; Todoist 111; AppFlowy 166 | Home-screen widgets beyond Windows | WidgetKit / Glance in the native shells; the PWA's Windows widgets are done |
| Mindwtr 310, 311; AFFiNE 157, 158; Anytype 128, 129; AppFlowy 164, 165; Zettelkasten 122; OmniFocus 69; Things 57; TickTick 104; Todoist 110; MS To Do 61; Mindwtr A32 | Native desktop / mobile / watch / Vision apps | Native toolchains, stores, devices |
| Things 40 | Quick Entry autofill from the frontmost app | A copied link autofills (wave G). Reading the frontmost window needs macOS Accessibility / Windows UI Automation in the Tauri shell |
| Things 53, 55, 71; OmniFocus 62; MS To Do 50; TickTick 107; Todoist 103 | Siri / Shortcuts edit and complete intents, Reminders Inbox, voice assistants | Native iOS / Android code, simulators |
| OmniFocus 43; TickTick 51; Todoist 34; TickTick 86, 87 | Location reminders, geofencing, app blocking, watch timer | No background geolocation, geofence or OS blocking API on the web |
| AFFiNE 128 | Meeting detection, system-audio recording | Desktop shell feature |
| AppFlowy 144 | AI image generation inside claude.ai | The host has no image output; the own-endpoint path works |
| Anytype 105 (LAN) | Discovery on the local network with no relay | Browsers can't discover peers; native apps do (mDNS untested, CHANGELOG) |
| Todoist 101; Plane 113; SuperProd SP-D04, SP-D07; Vikunja P06, S05 | Listed Slack / Zapier apps; checks against real Dropbox, OneDrive, Slack, Unsplash, Trello, Microsoft | Real accounts and store listings. All tested against fakes only |
| Mindwtr 201 | Write tasks to the device calendar | Native calendar plug-in (W13N-08) |
| SuperProd SP-I08 | Enforced fullscreen / lock breaks | A page can't force fullscreen or lock the screen |

### D4. Won't-fix candidates

| Product · row | Item | Reason |
|---|---|---|
| AFFiNE 110, 160; Anytype 89; AppFlowy 61; Zettelkasten 102, 127 | In-app tabs / split panes; notes as files outside Chromium | Every object has a URL, so browser tabs and windows cover tabs. Firefox and Safari have no folder API (OPFS isn't a folder the user owns). Revisit if Chromium ships `display_override: "tabbed"` widely |
| Mindwtr 29 (model) | Ship a default Whisper model | A model is tens of MB and its source is a privacy and hosting decision. The engine ships, and a model can come from the user's own sync server (`GET /v1/models`). The owner decides whether to pin a public default URL |
| MS To Do 49; Todoist 100 | Drag into Outlook, Gmail / Outlook add-ins | Separate Office / Workspace packages that need publisher accounts. E-mail-in and the Outlook calendar sync cover the use |
| OmniFocus 60 | Omni Automation compatible plug-ins | Large API surface for little demand. The postMessage plug-in API covers scripting |
| SuperProd SP-W08 | Two-tier archive | By design; worth it only if large archives get slow |
| Things 33; Taskwarrior 14 | Repeating template object | By design: one live instance carries the rule |

## E. ACTION-LIST known gaps and CHANGELOG known issues

| Item | Class | Note |
|---|---|---|
| 60 smoke suites not in the Firefox / WebKit job; Safari manual checks | Can't build here (test infra) | Not a feature gap. Needs the CI job to run green; Safari needs macOS / iOS |
| Cluster capacity measured on one machine | Can't build here | Real infrastructure (`scripts/loadtest`) |
| Container image not published | Can't build here | Owner step: first `v*` tag |
| E2E space re-key window after removal | Won't-fix candidate | By design: the server can't re-key. The next admin device rotates (SECURITY-MODEL) |
| Invite-link member tied to the account only when signed in or after a device link | Done (narrowed) | 2026-12-06 hosted-service gaps; the remaining case is cluster cross-node only |
| Native shells sign in to hosted accounts with the passphrase (no passkey) | Won't-fix candidate | Passkeys can't bind to a native URL scheme |
| Native code never compiled or run here | Can't build here | Device checklist in docs/native.md |
| Integrations tested only against fakes | Can't build here | Real accounts |
| Translations machine-made, not reviewed | Can't build here (review) | Native speakers. The 321 keys of G13 are now translated, also machine-made |
| Offline speech with a synthetic model; phone recognisers never ran | Can't build here | Real model and devices |
| Real mDNS, Google sign-in in native shells, mobile LAN sync (P7b) | Can't build here | Native |
| Apps' own `selfhosted` provider keeps the library token (no per-device credential); phrase sign-in form in the apps | Can't build here (verification) | The JS lives in `js/platform/platform.js` and could be written, but docs/native.md marks it for real devices (keychain, WebView WebAuthn) |
| DOMPurify 3.5.x | Done (2026-12-11) | Vendored copy, CDN pin, SRI hashes, package.json and the lockfile moved to 3.5.1 (sanitiser hardening: `<selectedcontent>` mirror copies, in-place root handling). Tarball checked against the registry's published integrity |
| Capacitor 8 / `tar` advisories | Can't build here | Build-machine toolchain upgrade |
| `cargo audit` unmaintained crates | Can't build here | No fixed versions upstream |

## Specs for the open, buildable gaps

Rules for all of them:
- **Start-up budget.** Another agent is shrinking it, so new code goes in a Lazy group (`Lazy.group(...)`, CONTRACT.md §5) or an existing lazy file. A start-up file gets at most a few bytes of hook. Each spec names its start-up touch, if any.
- **Strings.** New strings get a fresh key prefix in `app/locales/en.json`. Strings only lazy code shows are also listed in `app/locales/lazy.json`. Until translated, they are listed in `app/locales/pending.json`.
- **Synced data.** New synced fields go through the existing record merge (`app/src/lib/sync-merge.js` field rules), and a property or model test covers them where the field is new.

**G1 — Identifier on project list rows (Vikunja VK-T26). S. Done (WS1, 2026-12-11): built in `js/core/ui-base.js` rowMeta instead of a ROW_META hook, since ROW_META functions do not get the row options.**
Entry point: any project page whose project has an identifier. Behaviour: each row shows `IDENT-n` in its metadata, as cross-project rows already do. Today the `noProject` branch skips it. Data: none (`p.identifier`, `t.num` exist). Sync: none. Strings: none. Module: register a `ROW_META` function from `js/projects/project-pages.js` that returns the identifier chip only when the row is rendered with `noProject` and the project has an identifier (about 150 bytes in a start-up file). Alternatively, pass `extra` where that file renders project rows. Test: extend `bench-engine.smoke.js` or a new check that counts `HOME-n` on the project page.

**G2 — Deadline countdown in every look (Things 26). S. Done (WS1, 2026-12-11): the condition lives in `js/core/ui-base.js` dueCountdown (not in todoist-ticktick-extras.js); the switch is row C78 in the "Lists and sorting" area.**
Entry point: Settings → Choose how Trellis works → Rows: "Show deadlines as days left" (Off / On; on in the Things preset). Behaviour: due-date meta on rows reads "4 days left" / "Today" / "2 days ago" through the existing `cdLabel`, in any look. Data: device setting `dueCountdown` (in the settings subset that syncs with the look group). Sync: settings group "look". Strings: one label, one hint. Modules: the switch in `js/settings/choices.js` (lazy); in `js/tasks/todoist-ticktick-extras.js` (start-up), the condition reads `S.settings.dueCountdown ?? lookFeel === "things"` (a few bytes). Optionally, an "Upcoming: weeks and months by default" switch beside it, bound to `u.later`'s default.

**G3 — Offer the unfinished-day warning (SuperProd SP-FD08). S. Done (WS1, 2026-12-11).**
Entry point: the Finish day dialog, the first time a tracked day is left unfinished and `warnUnfinishedDay` is unset. Behaviour: a one-time notice in the dialog, "Warn me before closing with the day unfinished?" with Turn on / No thanks; the answer is stored so the offer doesn't repeat. Data: device meta `fdOfferShown`. Sync: no. Strings: three. Module: `js/tasks/time-tracking-ui.js` (lazy group "timetracking").

**G4 — `trellis calc` (Taskwarrior 229). S.**
Entry point: the CLI, `trellis calc <expr>` (for example `eom+2d`, `now+1wk`, `2h30min`). Behaviour: prints the resulting date or time in local time (ISO with `--json`), or the duration for duration expressions. Exit 2 with usage on a parse error. Data, sync, i18n: none (CLI text is English like the rest of the CLI). Module: new `server/src/cli/calc.js` using the vendored parse.js date and duration parsers the CLI already loads. Add `"calc"` to `OTHER_CMDS` and the help, and to the completion word list in `server/src/cli/completion.js`. Test: `server/test/cli-completion.test.js` style cases.
_Built (WS2): `server/src/cli/calc.js`; durations print as ISO 8601 with a short reading (`PT2H30M (2h 30min)`); `calc` reaches the completion list through `OTHER_CMDS` (`server/src/cli/completion.js` lists every command)._

**G5 — Taskwarrior-uuid prefixes (Taskwarrior 49). S.**
Behaviour: `uuid:<prefix>` (at least 8 hex characters) and a bare 8+ hex word match the task whose export uuid (`TWA.uuidFor(id)`, or the stored raw uuid of an imported task) starts with it, in the app filter and the CLI. Ambiguity → error naming the count. Modules: `app/js/core/parse.js` (start-up; the `uuid` branch of `twAttrAtom` calls a resolver that `js/taskwarrior/tw-format.js` provides when loaded, so no new start-up code beyond a few bytes) and `server/src/cli/model.js` (id words). Sync, i18n: none (one error string in the filter's error list, key `tw.uuidAmbig`).
_Built (WS2): the prefix follows the uuid's dash layout (`3f2a91bc`, `3f2a91bc-1d2e`), so a date such as `2026-12-24` is never read as one. In the app, the first `uuid:` term loads `js/taskwarrior/tw-format.js` and the list redraws. `trellis info` shows an imported task's own uuid._

**G6 — Per-source title / project templates and label mapping (Bugwarrior 230). M.**
Entry point: Settings → Integrations → each issue source (GitHub, GitLab, Gitea, Redmine, OpenProject, Jira…), "Title template" (default `{title} ({repo}#{number})`), "Project template" (`{repo}` → project name, created if missing) and a label map table (label → tag / priority / property). Behaviour: applied when a source item becomes or updates a task. Placeholders: `{title}`, `{repo}`, `{number}`, `{id}`, `{state}`, `{labels}`, `{url}`. An unknown placeholder is shown literally and flagged in the settings preview. Data: per-source config in the existing source settings (synced like the other source settings, secrets excluded). Sync: the settings group the sources already use. Strings: about 12 (prefix `bwt.`). Modules: the item → task step and the UI in `js/integrations/tracker-sources.js` (lazy group "trackers"). The start-up `issue-sources.js` keeps building raw items and passes them through a template hook when the group is loaded. Test: unit tests with fake GitHub / Redmine payloads.
_Built (WS2): the label map is a text area, one `label = target` per line (`tag:<name>`, `priority:H`, `prop:<Property>=<value>`; a property of the target project, a choice matched by its option name). The item hook went into `js/integrations/task-sources.js` (start-up, a few bytes) rather than `issue-sources.js`, because every source's items pass through its sync there. Templates apply to one-way issue sources, not to the two-way Microsoft lists. The sync server's runner applies them too (`server/src/integrations.js`; saved with `PATCH /v1/integrations`). Strings: 10 `bwt.*` keys and `tw.uuidAmbig`._

**G7 — AI on images and on the canvas (AFFiNE 124, 126). M.** Built in WS3 (2026-12-11); see the G7 row above.
Entry points:
- (a) the image menu on a page and on the whiteboard: "Restyle with AI…" with a style picker (sketch, clay, watercolour, anime, plus a free prompt), sending the image to the configured OpenAI-compatible `/images/edits` endpoint;
- (b) the whiteboard toolbar or context menu: "Generate image…" from a prompt, or from the selected sticky / text, placed as an image element.

Behaviour: preview, then Insert / Replace / Discard. Results become attachments like uploaded images. Hidden when AI is off or the endpoint has no image model; inside claude.ai the item says image output isn't available there. Data: new attachment / image element. Sync: as attachments. Strings: about 15 (prefix `aimg.`). Modules: `js/ai/ai-writer.js` (lazy "ai": add `editImage`), `js/whiteboard/edgeless-elements.js` or `edgeless-inspector.js` (lazy "whiteboard") for the canvas action, and the page image menu's AI item in the lazy notes editor file that owns it. Test: local fake endpoint as in L-R6-A05.

**G8 — Folder sync in the web / PWA build (Mindwtr 222). M.** Built in WS3 (2026-12-11); see the G8 row above.
Entry point: Settings → Sync → provider "Folder on this computer (Chrome / Edge)". Shown only where `showDirectoryPicker` exists; Firefox and Safari keep it hidden. Behaviour: pick a folder (for example inside Dropbox, Syncthing or OneDrive). Each device writes its own file in a "Trellis Sync" subfolder, through the same `kind: "files"` transport (list / read / write / remove) that the apps' folder provider uses, so `runFileSync`, the e2e codec and the merge are unchanged. The directory handle is kept in IndexedDB. Permission is re-requested on the first sync after a reload (a button if a gesture is needed). Auto-sync pauses while permission is missing. Data: device meta (handle in IDB, never synced). Sync: this is a provider. E2E stays on by default for it, as for other remote file providers (it leaves the device). Strings: about 10 (prefix `fsx.`). Modules: new lazy file `js/sync/folder-fsa.js`, loaded when the provider is chosen. The provider entry in `js/sync/sync.js` (start-up) gets a `webOk: () => "showDirectoryPicker" in window` flag instead of `appsOnly` (a few bytes). Test: smoke with a stand-in directory handle, as ZK's live-folder test does, and two pages sharing it.

**G9 — Convert a plain space to end-to-end encrypted (Anytype 102). M.**
Entry point: the space's members screen, for the owner only: "Turn on end-to-end encryption…". The confirmation explains that all members' devices must update, that the server will hold only sealed data, and that server-side features (REST, .ics feed, public views) stop for this space. Behaviour: the owner's device creates the space key (as at create), seals every record and uploads a sealed snapshot with If-Match. The server switches the space to e2e (refuses plain writes afterwards, the same 409 rules as personal encrypted sync). Member devices then get the key through the existing add-member key flow and show "waiting for the owner's device" until they do. Published pages and guest shares of the space are listed and unpublished first. Data: space flag on the server, sealed snapshot. Sync: the space sync switches codec. Strings: about 12 (prefix `spx.`). Modules: `js/spaces/spaces-e2e.js`, `js/spaces/spaces-ui.js` (both lazy), and `server/src/spaces.js` / `space-e2e.js` (convert endpoint, owner only, audited). Docs: SECURITY-MODEL. Test: three-context smoke against a real server (as g-collab), confirming no plaintext remains on disk.

**G10 — Restore shared-space memberships from the recovery phrase (Anytype 103). M–L.**
Entry point: none new. A device restored by "Sign in with a recovery phrase" also re-joins its spaces. Behaviour, as planned in P2P-MULTIUSER-PLAN 2.12, item 2:
- The personal library keeps a sealed "account record" (settings key, synced only while E2E sync is on) with `{spaceId, server, member token}` per space.
- A phrase-restored device reads it and re-adds each space.
- Plain spaces work at once. E2E spaces are listed as "waiting for an admin to add this device" until an admin's device adds the device key, using the existing flow.
- Removing someone from a space also drops it from their record on the next sync.

Data: new synced settings key, sealed. Sync: personal library only. Strings: about 8 (prefix `rsp.`). Modules: `js/sync/e2e-setup.js` / the phrase sign-in code (lazy) and `js/spaces/spaces.js` (start-up: only a call into the lazy group on restore). Docs: a SECURITY-MODEL entry (member token now in vault and sealed library). Test: two devices plus a server, restore on a fresh context.

**G11 — Guest access to one project (Plane 123). M.**
Entry point: project Share → "Invite a guest…" (Can view / Can comment / Can add intake). Behaviour: a guest invite link scoped to one project. The guest sees only that project and its tasks, and with "intake" can create tasks that land in the project's Inbox / Triage section. Reuses page guests (`role: "guest"`, `share`) with a project scope. Server-side filtering uses the same code path that hides restricted projects (space-authz). Data: share record on the server. Sync: the space sync filters by share. Strings: about 8 (prefix `pgx.`). Modules: `js/spaces/share-ui.js` (lazy); `server/src/space-share.js`, `space-authz.js`. Test: three contexts against a real server, as AFC-03.

**G12 — Space members as person objects (Anytype 1). M.**
Behaviour: each shared-space member is mapped to a Human-type object in that space (created on first sight, keyed by member id, renamed when the member renames). Mention chips, Person / assignee properties and backlinks resolve to that object, and its page lists "Mentioned in" and "Assigned". Data: object records in the space (synced like other objects). Sync: space sync. Strings: about 4. Modules: `js/objects/objects-views.js` / `objects-ui.js` (lazy) and the mention resolver in `js/spaces/collab.js` (lazy). `js/objects/objects.js` (start-up) only exposes a lookup hook. Test: g-collab style, two members.

**G13 — Translate the 321 pending keys. M.**
Scope: the keys under `agd.*`, `lp.*`, `sfr.*`, `e2e.*`, `trust.*` and the 18 `fx.url*` keys, in all 29 locales. Run `node scripts/i18n-embed.js`, then empty `pending.json` (the IX-U1 test fails on stale entries). Mark the batch as machine-made, like the earlier passes (owner review step 7 in ACTION-LIST). Modules: `app/locales/*.json`, `*.js` (generated), `pending.json`. Sync, start-up: none.

**G14 (optional) — Nearby list while open (OmniFocus 9). M, low priority. Built 2026-12-11 (see the G14 row above).**
Entry point: tag editor "Place" (pick on a small map, or "Use my current location" with a radius). Adds a "Nearby" list in the sidebar's Extras, off by default. Behaviour: while the app is open and permission is granted, the list shows available tasks whose tags have a place within its radius. No background tracking, no notifications. Data: `place {lat, lng, r}` on the tag (synced). Strings: about 8. Modules: a new Lazy group (for example a new `places.js` in the projects folder) holding the place editor and the Nearby view. `js/projects/tags.js` is start-up, so it gets only a hook that opens the lazy place editor. Skip it if the owner prefers to keep location out of the web build.

## Workstreams for parallel building

Four feature workstreams and one translation stream. Their file sets don't overlap.

| WS | Theme | Gaps | Files (disjoint) | Size | Start-up touch |
|---|---|---|---|---|---|
| WS1 | Task-list polish | G1, G2, G3 | `js/projects/project-pages.js`, `js/tasks/todoist-ticktick-extras.js`, `js/settings/choices.js`, `js/tasks/time-tracking-ui.js` | S + S + S | small hooks in project-pages.js and todoist-ticktick-extras.js (both start-up) |
| WS2 | CLI, Taskwarrior and issue trackers | G4, G5, G6 | `server/src/cli.js`, `server/src/cli/calc.js` (new), `server/src/cli/model.js`, `server/src/cli/completion.js`, `app/js/core/parse.js`, `js/taskwarrior/tw-format.js`, `js/integrations/tracker-sources.js`, `js/integrations/issue-sources.js` | S + S + M | a few bytes in parse.js and issue-sources.js (start-up) |
| WS3 | AI images and folder sync | G7, G8 | `js/ai/ai-writer.js`, `js/whiteboard/edgeless-*.js` (one file), the page image-menu file, `js/sync/folder-fsa.js` (new), the provider entry in `js/sync/sync.js` | M + M | one flag in sync.js (start-up). G7 and G8 are independent and can be split across two agents |
| WS4 | Spaces and people | G9, G10, G11, G12 (G14 optional: adds `places.js` (new, in the projects folder) and a hook in `js/projects/tags.js`) | `js/spaces/spaces-e2e.js`, `spaces-ui.js`, `share-ui.js`, `collab.js`, `spaces.js`, `js/sync/e2e-setup.js`, `js/objects/objects*.js`, `server/src/spaces.js`, `space-e2e.js`, `space-share.js`, `space-authz.js`, docs/SECURITY-MODEL.md, docs/P2P-MULTIUSER-PLAN.md | M + M–L + M + M | a hook in spaces.js and objects.js (start-up); everything else lazy |
| WS5 | Translations | G13 | `app/locales/*.json`, `app/locales/*.js`, `app/locales/pending.json` | M | none |

Merge notes:
- Every feature stream adds keys to `app/locales/en.json`, `lazy.json` and `pending.json`. A test keeps en.json in catalogue order. Give each stream its own key prefix (listed in the specs) so that conflicts there are only adjacent-line conflicts.
- Merge WS5 first, or rebase it last, so it translates only the keys that exist at that point.
- WS4 is the largest and touches the security model, so it should get its own review. G9 and G10 both change what the server holds for a space.
- `docs/CODEMAP.md` and the start-up baseline (`app/test/startup-baseline.json`) are regenerated per merge. Expect conflicts there, and regenerate instead of hand-merging.
- Work that needs a device or an account (section D3, E) stays on the owner's list in ACTION-LIST.

## Surprises

- **The parity and bench documents are badly out of date.** PARITY-REPORT still lists 49 Partial / Missing rows and BENCH-* about 260. Round 11 and waves G / H closed nearly all of them; the real buildable list is 14 items. Anyone planning from PARITY-REPORT §C or the BENCH "Top gaps" lists would rebuild finished features. Those files should carry a "superseded by docs/benchmarks/ and this file" banner. (Done 2026-12-11: each now opens with one.)
- **No claimed-present feature failed.** Every repo suite for these rows passed at `3b45d50f` (395 checks), including the parity3 checks for the rows the 2026-11-15 re-audit caught overstating. The start-up splitting and bundling since round 11 (Dec 4–10) broke none of them. One small surprise: VK-T26 is scored Present overall in round 11, but the identifier is still missing from the project's own list rows, which is the view Vikunja users look at most.
- **Round 11's one High bug (Google sign-in from the web app) and its most-shared Medium bug (installed-app background sync never syncing) are both fixed** (`606ce46f`, `1df11ce0`). The fix for the second added an ARCH-6 rule that catches the same `window.X`-of-a-script-const mistake in six other files.
- **What remains is mostly native.** 70 product rows (23 entries) can't be built or verified in this environment (native shells, widgets, watch, intents, real accounts). Only 14 web gaps remain, and most of those are S or M.
