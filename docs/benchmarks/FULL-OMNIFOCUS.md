OmniFocus 4: Coverage 94.9% (incl. partial 96.8%), rows 82, Present 74, Partial 3, Missing 0, Different 1, N/A 2, Native 2; new bugs 0

# Trellis vs OmniFocus 4: full benchmark, Round 11

| | |
|---|---|
| Tool | OmniFocus 4 |
| Source basis | knowledge-based (closed-source product; public documentation and product knowledge as of 2025–2026; outside network blocked, no live docs read) |
| Date | 2026-12-03 (browser clock pinned to Mon 2026-11-16 10:00 UTC unless a test needs the real clock; locale en-US) |
| Trellis commit | **e00e7ca3** (branch feat/sync-and-native), frozen copy `fullbench11/a11-c/tree`; PWA built from it with `node scripts/build-web.js pwa` |
| Auditor | A11-C, independent; round-10 report used only as the starting checklist |
| Tests | Single runner `run-all.sh` → `tests/h.js` (Playwright Chromium) over `tests/of-a.js`, `tests/of-b.js`, `tests/pwa.js` and the shared `tests/sp-*.js`, plus `tests/srv.js` (node, real `server/src/server.js`). Results: `results.json`. Some rows reuse a test written for the Super Productivity report where the behaviour is the same (sync, E2E, REST, themes, phone layout); the evidence column names the file. |

**Method.** Every row re-tested on the frozen copy at 1280×860; layout rows also at 400×860 dark. Any page error fails a test. Round-10 Partial / N/A / Native rows first, then all others, then the three round-10 bugs. N/A and Native rows were re-scored against the PWA build served over http://localhost with the service worker on (tests/pwa.js). OF and PWA tests run for this report: 74 (74 pass).

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 10 (19884b22), as reported | 82 | 75 | 1 | 0 | 1 | 3 | 2 | 77 | 97.4% | 98.1% |
| **Round 11 (e00e7ca3)** | 82 | 74 | 3 | 0 | 1 | 2 | 2 | 78 | **94.9%** | **96.8%** |

Coverage = Present ÷ (rows − N/A − Native) = 74 ÷ 78. Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator = (74 + 0.5 × 3) ÷ 78.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Perspectives | 15 | 14 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Projects | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Actions | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tags | 5 | 4 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Repeat | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Review | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Capture | 5 | 4 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Automation | 5 | 3 | 0 | 0 | 1 | 0 | 1 | 75.0% | 75.0% |
| Sync | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Notifications | 3 | 2 | 1 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| Platform | 5 | 3 | 2 | 0 | 0 | 0 | 0 | 60.0% | 80.0% |
| Customisation | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Navigation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against OmniFocus 4 personal-use features (perspectives, projects / folders, actions and action groups, tags, repeats, review, focus, capture, automation, sync, notifications, platform, look). No missing feature found; no rows added or removed (82 rows, same numbering as rounds 9–10).

## Full table

For a Partial row the evidence shows what works; the gap note says what is missing. Every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective collects unprocessed items | knowledge-based | Present | OF-01 → `tests/of-a.js:OF-01` pass |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects, groups and actions | knowledge-based | Present | OF-02 → `tests/of-a.js:OF-02` pass | Listed under the collapsed Extras sidebar group by default. |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | OF-03 → `tests/of-a.js:OF-03` pass |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present | OF-04 → `tests/of-a.js:OF-04` pass |  |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present | OF-05 → `tests/of-a.js:OF-05` pass |  |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | OF-06 → `tests/of-a.js:OF-06` pass | Called Important. |
| 7 | Perspectives | Review perspective lists projects due for review | knowledge-based | Present | OF-07 → `tests/of-a.js:OF-07` pass |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | OF-08 → `tests/of-a.js:OF-08` pass | Dropped items sit in History → Archived marked Cancelled. |
| 9 | Perspectives | Nearby perspective (location) | knowledge-based | **N/A (web)** | – (nothing to run: no implementation) | No geolocation code in Trellis at all (no place field, no Geolocation API use). PWA: still no: a web app can read the position only while open and has no background geofencing; no native implementation exists. Update 2026-12-11 (G14): the web part exists: places on tags and a Nearby list while the app is open (`js/projects/places.js`, Features → Nearby, off by default; places.smoke.js). Background geofencing and location notifications stay native-only. |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | OF-10 → `tests/of-a.js:OF-10` pass |  |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all / any / none | knowledge-based | Present | OF-11 → `tests/of-a.js:OF-11` pass | Typed query (& \| ! and brackets) instead of a rule editor. |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | OF-12 → `tests/of-a.js:OF-12` pass |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | OF-13 → `tests/of-a.js:OF-13` pass | list / kanban / table / gantt; no OmniFocus columns layout. |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present | OF-14 → `tests/of-a.js:OF-14` pass |  |
| 15 | Perspectives | Availability filter: available / remaining / first available | knowledge-based | Present | OF-15 → `tests/of-a.js:OF-15` pass |  |
| 16 | Projects | Folders nest projects (and folders) | knowledge-based | Present | OF-16 → `tests/of-a.js:OF-16` pass |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | OF-17 → `tests/of-a.js:OF-17` pass |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | OF-18 → `tests/of-a.js:OF-18` pass |  |
| 19 | Projects | Single-action lists | knowledge-based | Present | OF-19 → `tests/of-a.js:OF-19` pass |  |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | OF-20 → `tests/of-a.js:OF-20` pass |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-21 → `tests/of-a.js:OF-21` pass |  |
| 22 | Projects | Project notes | knowledge-based | Present | OF-22 → `tests/of-a.js:OF-22` pass |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Present | OF-23 → `tests/of-a.js:OF-23` pass |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | OF-24 → `tests/of-a.js:OF-24` pass | A project whose only action is Waiting counts as stalled on the Projects page. |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | OF-25 → `tests/of-a.js:OF-25` pass | Built-in templates (save project as template, apply). |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-26 → `tests/of-a.js:OF-26` pass |  |
| 27 | Actions | Outline editing: indent / outdent with Tab | knowledge-based | Present | OF-27 → `tests/of-a.js:OF-27` pass |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | OF-28 → `tests/of-a.js:OF-28` pass | Setting "Complete the parent", off by default. |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | OF-29 → `tests/of-a.js:OF-29` pass |  |
| 30 | Actions | Due date | knowledge-based | Present | OF-30 → `tests/of-a.js:OF-30` pass |  |
| 31 | Actions | Planned date: intend to work on it, no hiding or deadline | knowledge-based | Present | OF-31 → `tests/of-a.js:OF-31` pass |  |
| 32 | Actions | Due-soon threshold setting and overdue / due-soon styling | knowledge-based | Present | OF-32 → `tests/of-a.js:OF-32` pass |  |
| 33 | Actions | Flags | knowledge-based | Present | OF-06 → `tests/of-a.js:OF-06` pass | Star = flag. |
| 34 | Actions | Estimated duration | knowledge-based | Present | OF-34 → `tests/of-a.js:OF-34` pass |  |
| 35 | Actions | Rich notes | knowledge-based | Present | OF-35 → `tests/of-a.js:OF-35` pass | Markdown, rendered. |
| 36 | Actions | Attachments in notes | knowledge-based | Present | OF-36 → `tests/of-a.js:OF-36` pass |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | OF-37 → `tests/of-a.js:OF-37` pass |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | OF-38 → `tests/of-a.js:OF-38` pass |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | OF-39 → `tests/of-a.js:OF-39` pass |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | OF-40 → `tests/of-a.js:OF-40` pass | Tags (#) and contexts (@) are separate lists. |
| 41 | Tags | Nested tags | knowledge-based | Present | OF-41 → `tests/of-a.js:OF-41` pass |  |
| 42 | Tags | Tag status active / on hold / dropped | knowledge-based | Present | OF-42 → `tests/of-a.js:OF-42` pass |  |
| 43 | Tags | Location tags | knowledge-based | **N/A (web)** | – (nothing to run: no implementation) | No place on a tag and no geofencing; PWA: no background geolocation / geofence API in any browser; no native implementation. Update 2026-12-11 (G14): a tag can carry a place (`tagMeta[tag].place`, synced) used by the Nearby list while the app is open; geofencing stays native-only. |
| 44 | Tags | Order tags by drag | knowledge-based | Present | OF-44 → `tests/of-a.js:OF-44` pass |  |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | OF-45 → `tests/of-b.js:OF-45` pass |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-46 → `tests/of-b.js:OF-46` pass |  |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | OF-47 → `tests/of-b.js:OF-47` pass |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | OF-48 → `tests/of-b.js:OF-48` pass |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | OF-49 → `tests/of-b.js:OF-49` pass |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | OF-50 → `tests/of-b.js:OF-50` pass |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | OF-51 → `tests/of-b.js:OF-51` pass |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | OF-52 → `tests/of-b.js:OF-52` pass |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | OF-53 → `tests/of-b.js:OF-53` pass |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-54 → `tests/of-b.js:OF-54` pass |  |
| 55 | Capture | Quick Entry window (global hotkey on Mac) | knowledge-based | **Native — not testable here** | PWA-SC → `tests/pwa.js:PWA-SC` pass; PWA-MAN → `tests/pwa.js:PWA-MAN` pass | desktop/src-tauri global shortcut + capture window (native, not run). PWA (tested): manifest shortcut "Quick add" opens the app straight into capture and the app badge works, but a web app cannot register a system-wide hotkey or a floating capture window. |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | PWA-SHARE → `tests/pwa.js:PWA-SHARE` pass | PWA share target (POST, multipart) now accepts files: a shared PDF becomes an Inbox task with the file attached (new since round 10; round 10 was text and links only). iOS share extension is native. |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | OF-57 → `tests/srv.js:OF-57` pass | Needs the self-hosted sync server and an inbound-mail service (tested: secret address → webhook → Inbox task). |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | OF-58 → `tests/of-b.js:OF-58` pass | Clarify loads lazily; first use worked without Lazy.loadAll. |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | OF-59 → `tests/of-b.js:OF-59` pass | A "Type a date" field beside the pickers. |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Present | SP-D15 → `tests/sp-d.js:SP-D15` pass | Code plug-ins (off by default) run in a sandboxed frame with a postMessage API; not Omni Automation classes, so OmniFocus plug-ins do not run unchanged. |
| 61 | Automation | AppleScript | knowledge-based | **Different by design** | SP-D16 → `tests/srv.js:SP-D16` pass | REST API and MCP connector instead (tested: create, query, complete over HTTP; MCP stdio tools). |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | **Native — not testable here** | OF-63 → `tests/of-b.js:OF-63` pass | mobile/native/ios/Intents/TrellisIntents.swift (Capture, Add to Inbox, Open list, Get tasks; no edit) not built here. The trellis:// URL scheme (tested, OF-63) works on the web. PWA: no change (Shortcuts cannot call web-app actions, only open URLs). |
| 63 | Automation | URL scheme (add, paste) | knowledge-based | Present | OF-63 → `tests/of-b.js:OF-63` pass | trellis:// instead of omnifocus:///; update needs the URL token; add and paste need a paired link provider's token (or the URL token). |
| 64 | Automation | TaskPaper import / export | knowledge-based | Present | OF-64 → `tests/of-b.js:OF-64` pass | @home-style tags import as tags, not contexts. |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | SP-D04 → `tests/sp-d.js:SP-D04` pass | Trellis Sync server between two devices, plus WebDAV through the server relay against a local fake. |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | SP-D05 → `tests/sp-d.js:SP-D05` pass | End-to-end encryption on; the server copy holds no plaintext and the second device decrypts with the passphrase. |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | **Partial** | OF-67 → `tests/of-b.js:OF-67` pass | Missing: notifications at planned dates. Due and defer (start) times notify by default and custom reminders work (OF-68), but there is no default planned-date notification and no "before planned" preset (js/tasks/drawer.js:113-115, js/tasks/reminders.js:28-31); a custom reminder anchored to the planned time is the only way. |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | OF-68 → `tests/of-b.js:OF-68` pass |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | **Partial** | SP-D17 → `tests/sp-d.js:SP-D17` pass; SP-X07b → `tests/sp-k.js:SP-X07b` pass | Missing: Watch and Vision apps. Web, installable PWA (tested), Tauri desktop and Capacitor mobile shells (native, not run). |
| 70 | Platform | Widgets / complications | knowledge-based | **Partial** | PWA-WIDGET → `tests/pwa.js:PWA-WIDGET` pass | New since round 10: the PWA manifest declares Windows widgets (Today list and Quick add, Adaptive Cards); tested the worker's widget data and the Quick add widget capture. Missing: the widget host itself (only Windows 11 / Edge, not available in this Chromium: self.widgets undefined) and any widget or complication on macOS, iOS, watchOS or Android. |
| 71 | Platform | Print / export (HTML, CSV) | knowledge-based | Present | OF-71 → `tests/of-b.js:OF-71` pass |  |
| 72 | Platform | App badge count options | knowledge-based | Present | OF-72 → `tests/of-b.js:OF-72` pass | Badging API: shows in the installed web app (Chromium / Edge; Safari macOS 14+, iOS home-screen apps). |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | SP-D09 → `tests/sp-d.js:SP-D09` pass | Light, dark and system themes; accent colour. |
| 74 | Customisation | Keyboard shortcuts, customisable | knowledge-based | Present | SP-K07 → `tests/sp-k.js:SP-K07` pass | Keyboard shortcuts can be remapped in Settings. |
| 75 | Search | Search the whole database | knowledge-based | Present | OF-75 → `tests/of-b.js:OF-75` pass |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | SP-D17 → `tests/sp-d.js:SP-D17` pass | 400×860 dark: bottom tab bar, no horizontal scroll. |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | OF-77 → `tests/of-b.js:OF-77` pass |  |
| 78 | Actions | Quick date shortcuts in the action menu | knowledge-based | Present | OF-78 → `tests/of-b.js:OF-78` pass |  |
| 79 | Navigation | Quick Open: type to jump to a project, tag or perspective | knowledge-based | Present | OF-79 → `tests/of-b.js:OF-79` pass |  |
| 80 | Actions | Default times for due, defer and planned dates | knowledge-based | Present | OF-80 → `tests/of-b.js:OF-80` pass |  |
| 81 | Notifications | Complete or snooze an action from its notification | knowledge-based | Present | PWA-NOTIF → `tests/pwa.js:PWA-NOTIF` pass | PWA build: notification Done and Snooze actions handled by the service worker update the task (local, no real push service). |
| 82 | Customisation | OmniFocus look: perspective sidebar, outline rows with status circles, inspector beside the outline | knowledge-based | Present | OF-82 → `tests/of-b.js:OF-82` pass | Approximation; no columns layout. |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason (test) |
|---|---|---|---|---|
| 67 | Notifications at due / defer / planned dates | Present | **Partial** | Re-tested strictly: OmniFocus 4 notifies at planned dates; Trellis only at due and defer times (planned needs a hand-made custom reminder). Round 10 counted the row Present from due / defer / custom reminders. (tests/of-b.js:OF-67) |
| 70 | Widgets / complications | N/A (web) | **Partial** | PWA wave added Windows widgets (manifest "widgets", worker data, Quick add capture: tested), so the row is no longer impossible on the web; Partial because only Windows Edge hosts them and nothing exists for macOS / iOS / Android / watch. (tests/pwa.js:PWA-WIDGET) |

2 rows changed status. Unchanged but re-checked: #56 share now takes files (PWA-SHARE); #69 still Partial (no Watch / Vision).

## N/A and Native rows: re-scored against the installed app (PWA)

| # | Round 10 | Round 11 | Why |
|---|---|---|---|
| 9 Nearby perspective | N/A (web) | N/A (web) | The PWA wave adds no geolocation; background geofencing is impossible in a browser and no native code exists. |
| 43 Location tags | N/A (web) | N/A (web) | Same as #9. |
| 55 Quick Entry (global hotkey) | Native | Native | PWA gives a "Quick add" manifest shortcut that opens capture (PWA-SC) but not a system-wide hotkey or floating window; the real thing is the Tauri capture window. |
| 62 Shortcuts actions | Native | Native | iOS App Intents only; the PWA cannot expose Shortcuts actions. URL scheme tested (OF-63). |
| 70 Widgets | N/A (web) | **Partial** | Windows PWA widgets now exist (PWA-WIDGET). |

## Round-10 bugs

| Round-10 bug | Severity | Round 11 | Test |
|---|---|---|---|
| Undo of completing a repeating task needs Ctrl+Z twice | Medium | **Fixed**: one Ctrl+Z reopens the action and removes the next copy | `tests/of-b.js:OF-77` |
| Saved filter `time<=` matches tasks without an estimate although "Include tasks that don't have a value set" is off | Low | **Fixed**: only tasks with an estimate match | `tests/of-a.js:OF-10` |
| Projects page calls an empty single-action list "No next action" | Low | **Fixed**: no stalled marker on single-action lists | `tests/of-a.js:OF-19` |

## New bugs

None found. All OmniFocus tests passed without page errors.

Observations (not counted as bugs): a perspective rule with a field comparison (`due <= …`) must join terms with `&&`; a single `&` is refused with a message (js/core/parse.js:1997) because comparisons switch the query dialect. A suggestion popup in quick add takes Enter while it is open, so a tag typed last needs Esc or a space before Enter.

## Prioritised gap list

| # | Gap | Rows | Size | Suggestion |
|---|---|---|---|---|
| 1 | Notifications at planned dates | 67 | S | Add a "Notify at planned time" setting (default on in the OmniFocus look) and a "before planned" preset next to the due presets in js/tasks/drawer.js. |
| 2 | Widgets beyond Windows PWA | 70 | L | WidgetKit (iOS / macOS) and Android App Widget fed by the snapshot the intents already write; complications with the Watch app. |
| 3 | Watch and Vision apps | 69 | L | watchOS companion reading the App Group snapshot. |
| 4 | Shortcuts "edit / complete task" actions, and a run of the iOS intents | 62 | M | Extend TrellisIntents.swift; test on a simulator in CI. |
| 5 | Location tags and Nearby perspective | 9, 43 | L | Native geofencing in the Capacitor shell plus a place field on tags; Nearby list from the current position while open (web). |
| 6 | Plug-ins are not Omni Automation compatible | 60 | L | Shim mapping Task / Project / Tag and flattenedTasks onto the postMessage API. |
| 7 | Global Quick Entry only in the desktop shell | 55 | S | Test the Tauri capture window in CI (tauri-driver). |
