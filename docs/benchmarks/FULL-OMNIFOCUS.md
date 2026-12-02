OmniFocus 4: Coverage 97.4% (incl. partial 98.1%), rows 82, Present 75, Partial 1, Missing 0, Different 1, N/A 3, Native 2; bugs 3

# Trellis vs OmniFocus 4: full benchmark, round 10

- **Tool:** OmniFocus 4
- **Source basis:** knowledge-based (closed-source product; public documentation and product knowledge as of 2025–2026; outside fetches are blocked in this container, so no live docs were read). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-12-01
- **Trellis commit:** `19884b22` (frozen copy at `fullbench/r10/omnifocus-things-mstodo/trellis`, no .git; PWA built from it with `node scripts/build-web.js pwa`)
- **Auditor:** independent, round 10. Starting checklist: `docs/benchmarks/FULL-OMNIFOCUS.md` (round 9, b99e899) and its builder notes, treated as unverified claims.
- **Tests:** `fullbench/r10/omnifocus-things-mstodo/` — single runner `run.js` over `tests/*.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00 unless the test needs the real clock; 400×860 dark for layout), results in `results-all.json` and `results-omnifocus.json`. Server rows ran the frozen copy's real `server/src/server.js` (temp data dir); Microsoft Graph, AI, Web Push, speech recognition and inbound mail were local fakes. Any page error fails a check. All tests were written fresh this round (the round-9 scripts were not available).
- **Full run:** 231 of 241 result rows pass across the three reports.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 9 (b99e899), as reported | 82 | 74 | 3 | 0 | 1 | 3 | 1 | 78 | 94.9% | 96.8% |
| **Round 10 (19884b22)** | 82 | 75 | 1 | 0 | 1 | 3 | 2 | 77 | **97.4%** | **98.1%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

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
| Notifications | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platform | 5 | 3 | 1 | 0 | 0 | 1 | 0 | 75.0% | 87.5% |
| Customisation | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Navigation | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

- Re-checked against OmniFocus 4 personal-use features: perspectives, projects / folders, actions and action groups, tags, repeats, review, focus, capture, automation, sync, notifications, platform and look. No missing feature found; no rows added or removed (82 rows, same numbering as round 9).
- Reclassified: #62 Shortcuts actions moved from Partial to Native — not testable here, because round 10 added native App Intents (find / add / open; no edit) that cannot run in this container.

## Full table

For a Partial row, a FAIL in the evidence is the probe that shows the missing part. Every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result, file:group) | Gap note (PWA column for N/A and Native rows) |
|---|---|---|---|---|---|---|
| 1 | Perspectives | Inbox perspective collects unprocessed items | knowledge-based | Present | X-inbox pass (10-lists.js:A-lists) |  |
| 2 | Perspectives | Projects perspective: one outline of folders, projects, groups and actions | knowledge-based | Present | OF-2 pass (20-of.js:B-of-persp) | Listed under the collapsed Extras sidebar group by default. |
| 3 | Perspectives | Tags perspective: actions grouped by tag | knowledge-based | Present | OF-3 pass (20-of.js:B-of-persp); OF-12 pass (20-of.js:B-of-custom-persp) |  |
| 4 | Perspectives | Forecast: day strip with due, deferred, planned items and calendar events | knowledge-based | Present | OF-4 pass (20-of.js:B-of-persp); OF-4b pass (42-things3.js:L-th-calendar); TH-6 pass (42-things3.js:L-th-calendar) | Round-9 regression fixed: subscribed calendars survive a reload. |
| 5 | Perspectives | Forecast tag: actions with a chosen tag show in Forecast today | knowledge-based | Present | OF-5 pass (20-of.js:B-of-persp) |  |
| 6 | Perspectives | Flagged perspective | knowledge-based | Present | X-star pass (10-lists.js:A-lists) | Called Important. |
| 7 | Perspectives | Review perspective lists projects due for review | knowledge-based | Present | OF-53 pass (23-of-more.js:E-of-review-focus); OF-52 pass (23-of-more.js:E-of-review-focus) |  |
| 8 | Perspectives | Completed perspective | knowledge-based | Present | X-logbook pass (10-lists.js:A-lists); OF-37 pass (22-of-actions.js:D-of-actions) | Dropped items sit in History → Archived marked Cancelled. |
| 9 | Perspectives | Nearby perspective (location) | knowledge-based | N/A (web) | – | Needs location services and geofencing. PWA: partial (Geolocation API works only while the page is open; no background geofencing in any browser). |
| 10 | Perspectives | Custom perspectives built from rules | knowledge-based | Present | OF-10 pass (20-of.js:B-of-custom-persp) | A time<= rule also matches actions without an estimate. |
| 11 | Perspectives | Rule groups: availability, status, tags, dates, duration with all / any / none | knowledge-based | Present | OF-11 pass (20-of.js:B-of-custom-persp); OF-10 pass (20-of.js:B-of-custom-persp) | Typed query (& \| ! and brackets) instead of a rule editor. |
| 12 | Perspectives | Grouping and sorting in perspectives | knowledge-based | Present | OF-12 pass (20-of.js:B-of-custom-persp) |  |
| 13 | Perspectives | Perspective layouts (outline / columns) | knowledge-based | Present | OF-13 pass (20-of.js:B-of-custom-persp) | list / kanban / table / gantt; no OmniFocus columns layout. |
| 14 | Perspectives | Perspective icons and sidebar order | knowledge-based | Present | OF-14 pass (57-misc.js:U-misc) |  |
| 15 | Perspectives | Availability filter: available / remaining / first available | knowledge-based | Present | OF-15 pass (20-of.js:B-of-persp) |  |
| 16 | Projects | Folders nest projects (and folders) | knowledge-based | Present | OF-16 pass (21-of-proj.js:C-of-projects) |  |
| 17 | Projects | Parallel projects | knowledge-based | Present | OF-17 pass (21-of-proj.js:C-of-projects) |  |
| 18 | Projects | Sequential projects: only the first action is available | knowledge-based | Present | OF-18 pass (21-of-proj.js:C-of-projects) |  |
| 19 | Projects | Single-action lists | knowledge-based | Present | OF-19 pass (21-of-proj.js:C-of-projects) | A project switch, not a separate type. Bug: the Projects page still labels an empty single-action list "No next action". |
| 20 | Projects | Project status: active / on hold / completed / dropped | knowledge-based | Present | OF-20 pass (21-of-proj.js:C-of-projects) |  |
| 21 | Projects | Project defer and due dates | knowledge-based | Present | OF-21 pass (21-of-proj.js:C-of-projects) |  |
| 22 | Projects | Project notes | knowledge-based | Present | OF-22 pass (21-of-proj.js:C-of-projects) |  |
| 23 | Projects | Complete project when its last action is done | knowledge-based | Present | OF-23 pass (21-of-proj.js:C-of-projects) |  |
| 24 | Projects | Stalled project detection | knowledge-based | Present | OF-24 pass (21-of-proj.js:C-of-projects) | A project whose only action is Waiting counts as stalled on the Projects page. |
| 25 | Projects | Project templates (via plug-ins) (uncertain) | knowledge-based | Present | OF-25 pass (21-of-proj.js:C-of-templates) | Built-in templates (save project as template, apply). |
| 26 | Actions | Action groups: nested actions, each group sequential or parallel | knowledge-based | Present | OF-26 pass (22-of-actions.js:D-of-actions) |  |
| 27 | Actions | Outline editing: indent / outdent with Tab | knowledge-based | Present | OF-27 pass (22-of-actions.js:D-of-actions) |  |
| 28 | Actions | Group completes when its last child completes | knowledge-based | Present | OF-28 pass (22-of-actions.js:D-of-actions) | Setting "Complete the parent", off by default. |
| 29 | Actions | Defer date hides an action until then | knowledge-based | Present | OF-29 pass (22-of-actions.js:D-of-actions) |  |
| 30 | Actions | Due date | knowledge-based | Present | OF-30 pass (22-of-actions.js:D-of-actions) |  |
| 31 | Actions | Planned date: intend to work on it, no hiding or deadline | knowledge-based | Present | OF-31 pass (22-of-actions.js:D-of-actions) |  |
| 32 | Actions | Due-soon threshold setting and overdue / due-soon styling | knowledge-based | Present | OF-32 pass (22-of-actions.js:D-of-actions) |  |
| 33 | Actions | Flags | knowledge-based | Present | X-star pass (10-lists.js:A-lists); OF-38 pass (23-of-more.js:E-of-tags-batch) | Star = flag. |
| 34 | Actions | Estimated duration | knowledge-based | Present | OF-34 pass (22-of-actions.js:D-of-actions) |  |
| 35 | Actions | Rich notes | knowledge-based | Present | OF-35 pass (22-of-actions.js:D-of-actions) | Markdown, rendered. |
| 36 | Actions | Attachments in notes | knowledge-based | Present | OF-36 pass (22-of-actions.js:D-of-actions) |  |
| 37 | Actions | Complete or drop an action | knowledge-based | Present | X-logbook pass (10-lists.js:A-lists); OF-37 pass (22-of-actions.js:D-of-actions) |  |
| 38 | Actions | Batch editing several actions | knowledge-based | Present | OF-38 pass (23-of-more.js:E-of-tags-batch) |  |
| 39 | Actions | Copy a link to an item | knowledge-based | Present | OF-39 pass (22-of-actions.js:D-of-actions) |  |
| 40 | Tags | Multiple tags per action | knowledge-based | Present | OF-40 pass (23-of-more.js:E-of-tags-batch) | Tags (#) and contexts (@) are separate lists. |
| 41 | Tags | Nested tags | knowledge-based | Present | OF-41 pass (23-of-more.js:E-of-tags-batch) |  |
| 42 | Tags | Tag status active / on hold / dropped | knowledge-based | Present | OF-42 pass (23-of-more.js:E-of-tags-batch) |  |
| 43 | Tags | Location tags | knowledge-based | N/A (web) | – | Needs geofencing. PWA: no (no background geolocation or geofencing API). |
| 44 | Tags | Order tags by drag | knowledge-based | Present | OF-44 pass (23-of-more.js:E-of-tags-batch) |  |
| 45 | Repeat | Repeat on a fixed schedule | knowledge-based | Present | OF-45 pass (23-of-more.js:E-of-repeat) |  |
| 46 | Repeat | Defer another: next defer counted from completion | knowledge-based | Present | OF-46 pass (23-of-more.js:E-of-repeat) |  |
| 47 | Repeat | Due again: next due counted from completion | knowledge-based | Present | OF-47 pass (23-of-more.js:E-of-repeat) |  |
| 48 | Repeat | End a repeat on a date or after N times | knowledge-based | Present | OF-48 pass (23-of-more.js:E-of-repeat) |  |
| 49 | Repeat | Catch up automatically: skip missed occurrences (uncertain) | knowledge-based | Present | OF-49 pass (23-of-more.js:E-of-repeat) |  |
| 50 | Repeat | Rich repeat rules (weekdays, nth weekday, last day) | knowledge-based | Present | OF-50 pass (23-of-more.js:E-of-repeat) |  |
| 51 | Review | Per-project review interval | knowledge-based | Present | OF-51 pass (23-of-more.js:E-of-review-focus) |  |
| 52 | Review | Mark reviewed schedules the next review date | knowledge-based | Present | OF-52 pass (23-of-more.js:E-of-review-focus) |  |
| 53 | Review | Review perspective sorted by next review date | knowledge-based | Present | OF-53 pass (23-of-more.js:E-of-review-focus) |  |
| 54 | Focus | Focus on chosen folders or projects, hiding everything else | knowledge-based | Present | OF-54 pass (23-of-more.js:E-of-review-focus) |  |
| 55 | Capture | Quick Entry window (global hotkey on Mac) | knowledge-based | Native — not testable here | – | desktop/src-tauri/src/lib.rs global shortcut + capture window; in-app capture is X-inbox. PWA: no (no global hotkeys for web apps; manifest shortcuts only open the app at a list). |
| 56 | Capture | Clippings / share extension | knowledge-based | Present | X-share pass (26-of-misc.js:I-share-pwa) | Installed web app share target (text and links; no files); iOS share extension is native. |
| 57 | Capture | Mail Drop: email to a private address | knowledge-based | Present | X-email-in pass (30-server.js:F-email-in) | Needs the self-hosted server and an inbound-mail service. |
| 58 | Capture | Inbox processing / clean up | knowledge-based | Present | OF-58 pass (24-of-platform.js:G-capture) | Clarify loads lazily; first use worked without Lazy.loadAll. |
| 59 | Capture | Natural-language dates typed in date fields | knowledge-based | Present | OF-59 pass (24-of-platform.js:G-capture) | A "Type a date" field beside the pickers. |
| 60 | Automation | Omni Automation: JavaScript plug-ins inside the app | knowledge-based | Present | OF-60 pass (26-of-misc.js:I-plugins) | Sandboxed postMessage API, not Omni Automation classes; OmniFocus plug-ins do not run unchanged. |
| 61 | Automation | AppleScript | knowledge-based | Different by design | X-rest pass (26-of-misc.js:I-rest-api) | REST API / MCP connector instead (tested: create, query, complete over HTTP). |
| 62 | Automation | Shortcuts actions (find / add / edit) | knowledge-based | Native — not testable here | OF-63 pass (24-of-platform.js:G-url-taskpaper) | New since round 9: mobile/native/ios/Intents/TrellisIntents.swift (Capture, Add to Inbox, Open list, Get tasks; no edit action); not built or run here. The trellis:// URL scheme works on the web. PWA: no (Shortcuts cannot call web-app actions; only URLs). |
| 63 | Automation | URL scheme (add, paste) | knowledge-based | Present | OF-63 pass (24-of-platform.js:G-url-taskpaper) | trellis:// instead of omnifocus:///; update needs the URL token. |
| 64 | Automation | TaskPaper import / export | knowledge-based | Present | OF-64 pass (24-of-platform.js:G-url-taskpaper) | @home-style tags import as tags, not contexts. |
| 65 | Sync | Omni Sync Server / WebDAV sync | knowledge-based | Present | X-sync pass (30-server.js:F-sync) | Trellis Sync server (or WebDAV / folder / Drive); live upload ~1.6 s with the Trellis server. |
| 66 | Sync | End-to-end encrypted sync | knowledge-based | Present | X-e2e pass (30-server.js:F-e2e) | Turned on through SyncEnc.enable (Settings has passphrase fields). |
| 67 | Notifications | Notifications at due / defer / planned dates | knowledge-based | Present | OF-67 pass (25-of-ui.js:H-notify); MS-52 pass (57-misc.js:U-misc) |  |
| 68 | Notifications | Custom notifications per action | knowledge-based | Present | OF-68 pass (25-of-ui.js:H-notify) |  |
| 69 | Platform | Mac, iPhone, iPad, Watch, Vision, Web | knowledge-based | Partial | X-phone pass (25-of-ui.js:H-layout) | Web, PWA, Tauri desktop and Capacitor mobile shells; no Watch or Vision apps; native shells not runnable here. |
| 70 | Platform | Widgets / complications | knowledge-based | N/A (web) | – | Impossible in a web page; native shells have none. PWA: partial (Edge on Windows 11 can show PWA widgets with the manifest "widgets" member, experimental; nothing on macOS / iOS / Android). |
| 71 | Platform | Print / export (HTML, CSV) | knowledge-based | Present | OF-71 pass (25-of-ui.js:H-ui) |  |
| 72 | Platform | App badge count options | knowledge-based | Present | OF-72 pass (25-of-ui.js:H-ui) | Badging API: shows in the installed web app (Chromium / Edge; Safari macOS 14+, iOS home-screen apps). |
| 73 | Customisation | Light / dark themes | knowledge-based | Present | X-dark pass (25-of-ui.js:H-layout); MS-51 pass (57-misc.js:U-misc) |  |
| 74 | Customisation | Keyboard shortcuts, customisable | knowledge-based | Present | OF-74 pass (25-of-ui.js:H-ui) |  |
| 75 | Search | Search the whole database | knowledge-based | Present | X-search pass (25-of-ui.js:H-ui); X-search-notes pass (25-of-ui.js:H-ui) |  |
| 76 | Platform | Works on a phone-width screen | knowledge-based | Present | X-phone pass (25-of-ui.js:H-layout) |  |
| 77 | Actions | Undo (Cmd+Z) | knowledge-based | Present | X-undo pass (25-of-ui.js:H-ui) | Bug: undoing the completion of a repeating action needs Ctrl+Z twice. |
| 78 | Actions | Quick date shortcuts in the action menu | knowledge-based | Present | OF-78 pass (25-of-ui.js:H-ui) |  |
| 79 | Navigation | Quick Open: type to jump to a project, tag or perspective | knowledge-based | Present | OF-79 pass (25-of-ui.js:H-ui) |  |
| 80 | Actions | Default times for due, defer and planned dates | knowledge-based | Present | OF-80 pass (25-of-ui.js:H-ui) |  |
| 81 | Notifications | Complete or snooze an action from its notification | knowledge-based | Present | OF-81 pass (56-push.js:T-push) | Needs the sync server and the installed web app; tested with a local fake push service (VAPID + aes128gcm decrypted) and the service-worker code in a VM, not a real browser push service. |
| 82 | Customisation | OmniFocus look: perspective sidebar, outline rows with status circles, inspector beside the outline | knowledge-based | Present | OF-82 pass (26-of-misc.js:I-of-look) | Approximation; no columns layout. |

### Test observations (cited tests)

| Test | Result | Observed |
|---|---|---|
| X-inbox | pass | typed in #qa on Inbox → status=inbox, listed=true |
| OF-2 | pass | {"areas":["HOME","WORK"],"projs":2,"secs":["Plan","Buy"],"rows":3} |
| OF-3 | pass | Contexts & Tags page text: You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account. / Browse by context or tag / Click to show one; Ctrl-click (Cmd-click on Mac) to  |
| OF-12 | pass | {"sorts":["default","due","start","review","priority","estimate","title","created","completed","urgency"],"groups":["default","none","context","area","project","tag","energy","priority","completed"]} grouped by project heads=["Refresh the kitchen","Launch the club newsletter","No project"] |
| OF-4 | pass | cells=15 day 18 has due/defer/planned; Past lists overdue=true |
| OF-4b | pass | Forecast shows the event before reload=true after reload=true |
| TH-6 | pass | imported 2 .ics files (["Work Show in Today and Upcoming Imported file 1 event Remove","Family Show in Today and Upcoming Imported file 1 event Remove"]); Today before reload: Standup=true Piano=true; Upcoming=true; after reload Today: Standup=true |
| OF-5 | pass | forecast tag #fc → shown today=true; Settings select present=false |
| X-star | pass | drawer star → Important rows=["Draft the first issue"] |
| OF-53 | pass | Review list order Rev late@123 before Rev soon@174 |
| OF-52 | pass | Mark reviewed button=true → next review 2026-11-30 |
| X-logbook | pass | clicked circle → done; history lists it=true head=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| OF-37 | pass | cancelTask → ["archived",true] listed in history=true (completion via circle: X-logbook) |
| OF-10 | pass | modal fields=name:text,description:textarea,:select-one,:select-one,:select-one,:select-one,query:textarea,includeNulls:checkbox,favorite:checkbox; filter=rpr4fd3ta00y6gzt rows=["Book a dentist check-up","Short phone"] in sidebar=true |
| OF-11 | pass | query (@phone \| @home) & !time>30 → ["Book a dentist check-up","Water the plants","Short phone","Measure the cabinet doors","Choose a paint colour","Weekly team sync","Short home"] |
| OF-13 | pass | view kinds=["list","gantt","table","kanban"] kanban columns=4 |
| OF-14 | pass | perspective icon {"icon":"🎯","side":true}; sidebar order ["filter-pz0","filter-pz1","filter-pz2"] → drag Gamma onto Alpha (ok) → ["filter-pz2","filter-pz0","filter-pz1"] |
| OF-15 | pass | outline rows per switch {"available":3,"remaining":9,"first":2} |
| OF-16 | pass | sidebar ["Home","Refresh the kitchen","Clients","Acme site","Work","Launch the club newsletter","Worklog","Home"] (Clients inside Home) |
| OF-17 | pass | parallel: both in Next=true |
| OF-18 | pass | sequential: first only=true; after first done second available=true |
| OF-19 | pass | project dialog switch=true saved=true; empty single-action list counts as having a next action=true |
| OF-20 | pass | on hold task out of Next=true {"comp":"archived","ct":"done","drop":true,"dt":true} |
| OF-21 | pass | task hidden from Next=true; outline chips deferred=true due=true |
| OF-22 | pass | project notes shown on its page=true rendered bold=false |
| OF-23 | pass | after 1st of 2=active after last=archived |
| OF-24 | pass | Projects page: Empty stalled proj / No next action / 0/0 / ⋮⋮ / Loose errands / No ne \| Only waiting proj / No next action / 0/1 / ⋮⋮ / Par proj / Par A / 0/2 / ⋮ \| Launch the club newsletter / Pick a newsletter tool / 0/4 / No are |
| OF-25 | pass | save project as template (modal) → apply (modal) → {"secs":["Plan","Buy","Paint"],"n":5,"srcN":5,"flow":"seq-section"} |
| OF-26 | pass | sequential group: [Pack, Load] available=[true,false] after Pack done Load=true; set by the drawer switch "pn-seq" → sequential=true |
| OF-27 | pass | Tab → ["parenttask"]; Shift+Tab → [] |
| OF-28 | pass | parent after 1 of 2=next after both=done |
| OF-29 | pass | in Next before start=false on start day=true |
| OF-30 | pass | drawer date buttons ["d-qdate=today:Today","d-qdate=tomorrow:Tomorrow","d-qdate=d2:+2 days","d-qdate=d3:+3 days","d-qdate=week:Next week","d-qdate=month:Next month","d-qdate=today:Today","d-qdate=tomorrow:Tomorrow","d-qd → due=2026-11-16 in Today=true |
| OF-31 | pass | planned task still in Next=true and on Forecast day=true |
| OF-32 | pass | Due soon 2 days: 2d=true 5d=false; 7 days: 5d=true; overdue-styled chips=1 |
| OF-38 | pass | Ctrl-click 2 rows → selected=2; bulk tag select → tags [["example","finance"],["example","finance"]] |
| OF-34 | pass | drawer estimate → 15; search time<=15 finds it=true |
| OF-35 | pass | rendered notes {"strong":true,"a":true,"h":true,"cb":true} |
| OF-36 | pass | file input=true stored=[{"id":"y9yk6odhmsa8s3l4","name":"attach.txt","size":16,"type":"text/plain","data":"data:text/plain;base64,aGVsbG8gYXR0YWNobWVudA==","addedAt":1794823214821}] listed in drawer=true |
| OF-39 | pass | Copy link → clipboard "file:///tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/omnifocus-things-mstodo/trellis/app/index.html#task-gh3eo5aju1un2z2h"; opening it in a new tab opens the task=true |
| OF-40 | pass | quick add with 2 tags + 2 contexts → {"tags":["home/kitchen","errand"],"contexts":["phone","office"]} |
| OF-41 | pass | tag "home/kitchen": parent tag page #home lists it=true; tags page shows ["kitchen","kitchen","kitchen"] |
| OF-42 | pass | Hold button for @phone → @phone task "Book a dentist check-up" in Next before=true after=false; Drop buttons=["@anywhere","@computer","@errands","@home","@office"] |
| OF-44 | pass | draggable tags=["errand","example","finance","health","home/kitchen","learning"] move buttons=14 after drag tagOrder=["example","errand","finance","health","home/kitchen","learning","urgent"] |
| OF-45 | pass | drawer Weekly preset → {"freq":"week","interval":1,"strategy":"strict","ends":{"type":"never"},"resetChecklist":true,"occurrence":1}; completed late (11-16) → next due {"due":"2026-11-17","start":"2026-11-16"} |
| OF-46 | pass | defer another: done 11-16 → next start {"start":"2026-11-23T08:00","due":"2026-11-25"}; strategy options in editor: ["rec-strategy:strict=Fixed schedule (skip missed)\|fluid=Repeat after completion\|exact=Add interval to current dates\|defer=Defer another (start counted from completion)"] |
| OF-47 | pass | due again (fluid): done 11-16 → next due {"start":"2026-11-21T08:00","due":"2026-11-23"} |
| OF-48 | pass | after 2: 2nd instance created=true, open after 2nd done=0; ends on 11-16 → open=0 |
| OF-49 | pass | strict (fixed) skips the missed 11-10 occurrence → next 2026-11-17 (catches up to the next date after today) |
| OF-50 | pass | Mon/Wed/Fri ["2026-11-18","2026-11-20","2026-11-23"]; 2nd Tue ["2026-12-08","2027-01-12","2027-02-09"]; last day ["2026-12-31","2027-01-31","2027-02-28"]; drawer monthly modes ["same","days","nth","lastwd"] |
| OF-51 | pass | edit dialog review fields=["reviewAt:date","reviewN:number","reviewUnit:\|day\|week\|month"] → reviewEvery={"n":2,"unit":"week"} |
| OF-54 | pass | Focus on Refresh the kitchen → Next rows ["Order paint, primer and brushes","Measure the cabinet doors"] banner=true |
| X-share | pass | PWA build served over http: /?share-target=1 → {"title":"Shared article Read later https://example.com/a","status":"inbox","notes":"","links":[]}; manifest share_target {"action":"./?share-target=1","method":"GET","params":{"title":"title","text":"text","url":"url"}}; service worker registered=true |
| X-email-in | pass | POST /v1/email-in → {"email":{"url":"http://127.0.0.1:41539/v1/email-in/tmail_LB60Y9XgVV7y1Gpo_FSIFVRAwpD3WtXQ","path":"/v1/email-in/tmail_L; webhook POST → 201; after Sync now the Inbox shows {"title":"Renew passport","status":"inbox","notes":"From: me@example.com\n\nAppointment details inside"} |
| OF-58 | pass | Process Inbox (lazy clarify, first use) → yes → path ["single","who","me","home","Add to Next Actions=true"] → Item 2 of 3 / Refine the task / Quick-add syntax works here. Con; statuses ["Call the ban:next:home","Idea: a week:inbox:","Book flights:inbox:"] |
| OF-59 | pass | "Type a date" field=true "next fri 3pm" → {"due":"2026-11-20T15:00","start":null}; When field typed input=true |
| OF-60 | pass | enable=true form=true state: Audit plugin running / Add a review task / Show panel / Remove / Plugin name / Code (JavaScript) / Add pluginInsert example / Plugin API / Issues and Microsoft 365 tasks /  / Bring issues assigned to you on GitHub or Git; run buttons ["addone:Add a review task","addone:Run"] → task {"tags":["plug"],"due":"2026-11-20"} toast "Audit plugin: plugin sees 20"; event hook made follow-up=true; iframe sandbox=allow-scripts |
| X-rest | pass | POST /v1/tasks → 201 {"v":2,"id":"mx5a8m9e0bf9cc28","title":"Call plumber","notes":"","status":"next","cancelled":false,"projectId":null,"sectionId":null,"areaId":null,"contexts":[]; GET query → {"tasks":[{"v":2,"id":"mx5a8m9e0bf9cc28","title":"Call plumber","notes":"","status":"next","cancelled":false,"projectId"; PATCH done → 200 |
| OF-63 | pass | ?link=trellis://add → {"planned":"2026-11-17","tags":["urgent"],"steps":2,"id":"wf06omvsg2sxscu7"}; show?id=upcoming → route upcoming; update without token → title "From URL scheme"; token button=true update with token → {"title":"Renamed by URL","due":"2026-11-30"}; paste (TaskPaper) 2 lines → 2 tasks |
| OF-64 | pass | Export TaskPaper file (1894 bytes) head "Inbox:\n\t- Renamed by URL @due(2026-11-30) @planned(2026-11-17) @urgent\n\t\t- a\n\t\t- b\n\t- Line"; import file input=true → Garden tasks [{"title":"Dig beds","due":"2026-11-20","start":null,"starred":true,"contexts":[]},{"title":"Plant bulbs","due":null,"start":"2026-11-18","starred":false,"contexts":[]}] |
| X-sync | pass | Settings → Sync UI configure A=ok B=ok; Sync now A: "Synced: 0 added, 0 updated, 0 removed. [ok]"; B got A's task=true; B completes → A sees status=done; live upload without Sync now=true after 1531 ms |
| X-e2e | pass | SyncEnc API=["ring","loaded","persist","setRemember","withPassphrase","state","enable","unlock","disable","lock","rotate","_w11x"] settings enc controls=["w5d-srv","password","password"]; A sync=ok; server copy contains plaintext=false ({"format":"trellis-sync-enc","v":2,"kdf":{"name":"PBKDF2","hash":"SHA-256","iterations":310000},"salt":"GetW5ztMT53BLUOV); B sync=ok B has task=true; wrong passphrase=err bad_passphrase |
| OF-67 | pass | system notifications fired: Due now: Due at 10:30 \| Starts now: Starts 10:40 \| Reminder: Custom reminder task \| 1 hour before due: Custom reminder task |
| MS-52 | pass | Settings → Reminders "Remind at a timed due date" switched off=true → notifications for a task due 10:30 at 10:31: 0 (with it on they fire: OF-67) |
| OF-68 | pass | drawer presets ["In 1 hour","Tomorrow 9:00","Next week","5 min before due","15 min before due","30 min before due"] → reminders [{"id":"g11ui4n6z8g3xnp8","type":"rel","anchor":"due","offsetMin":-60},{"id":"l3y4o2lc5cfsf8gk","type":"abs","at":"2026-11-16T10:50"}]; notifications for it: 2; in-app alerts: 3 reminders Hide MISSED · TODAY 10:30 AM Due at 10:30 Due Today 10:30 AM Done 10 min 1 hour Tomorrow Open Start My Day Move to tomorrow STARTS NOW Starts 10:40 Done 10 min 1 hour Tomorrow Open Start M |
| X-phone | pass | 400px dark horizontal overflow {"inbox":0,"next":0,"today":0,"upcoming":0,"calendar":0,"forecast":0,"outline":0,"myday":0,"planned":0,"projects":0,"drawer":0} bottom tab bar=true |
| OF-71 | pass | Print list button=true window.print called 1×; HTML export 6122 bytes has project=true; export actions ["export-tasknotes","sf-export","io-export-taskpaper","io-export-html","io-export-todoist","io-export-template","twa-export"] |
| OF-72 | pass | badge options ["today","today-inbox","inbox","overdue","duesoon","flagged","off"] → navigator.setAppBadge values {"today":2,"inbox":3,"flagged":0,"duesoon":2,"off":0} (open inbox=3) |
| X-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| MS-51 | pass | theme choices ["system","light","dark"] → Dark → body rgb(17, 22, 19) (OS scheme light) |
| OF-74 | pass | Change button=true keyMap {"goInbox":"F2"}; F2 on Next → inbox; ? help "Keyboard shortcuts Quick tour A short wa" |
| X-search | pass | search "cabinet" → ["Measure the cabinet doors","Pick up new cabinet handles","Paint the cabinet doors"] |
| X-search-notes | pass | search a word only in notes → ["Plain title"] |
| X-undo | pass | complete → done; Ctrl+Z → next/open=1; trash then Ctrl+Z → deletedAt=null; repeating task: complete → done, 1st Ctrl+Z → done/open=1, 2nd Ctrl+Z → next/open=1 |
| OF-78 | pass | row menu=true Dates panel items ["Back","Start today","Start tomorrow","Defer by a week","Due today","Due tomorrow","Due next week","Review next week","Clear start date","Clear due date","More dates…"]; Defer by a week → start 2026-11-23 |
| OF-79 | pass | Ctrl+O box=true "kitchen" → ["Refresh the kitchen Project"]; "refresh" Enter → project-v0eyvix3rtebkyy7 |
| OF-80 | pass | time fields ["defaultDueTime","defaultStartTime","defaultPlannedTime"]; drawer Tomorrow chips → {"due":"2026-11-17T17:00","start":"2026-11-17T08:00","set":["17:00","08:00","09:30"]}; quick add "tomorrow" → 2026-11-17T17:00 |
| OF-81 | pass | subscribe → 201; fake push service got 1 POST (Content-Encoding aes128gcm, vapid=true); decrypted {"title":"Take medicine","body":"Due 22:45","tag":"trellis-mx5adyo40b9efd57","taskId":"mx5adyo40b9efd57","at":"2026-12-01T22:45","actionUrl":"http://127.0.0.1:3; SW notification "Take medicine" actions [{"action":"complete","title":"Complete"},{"action":"snooze","title":"Snooze 10 min"}]; Complete → POST http://127.0.0.1:36567/push/action/<token>?a=complete → task status "done" |
| OF-82 | pass | look options ["trellis","mindwtr","todoist","mstodo","appflowy","ticktick","things","omnifocus","superprod","vikunja","plane"] → {"mode":"omnifocus","body":["lf-omnifocus","lf-on","lf-dock"],"radius":"50%","drawer":[940,1280],"listRight":916,"side":["Trellis","Add task","Inbox","3","Projects","2","Contexts & Tags","Forecast","Important","Review","due","History"]} |

## Changed vs previous report (round 9)

| # | Feature | Round 9 | Round 10 | Reason |
|---|---|---|---|---|
| 4 | Forecast: day strip with due, deferred, planned items and calendar events | Partial | Present | Round-9 regression fixed: subscribed calendars survive a reload. (OF-4, OF-4b, TH-6) |
| 62 | Shortcuts actions (find / add / edit) | Partial | Native — not testable here | New since round 9: mobile/native/ios/Intents/TrellisIntents.swift (Capture, Add to Inbox, Open list, Get tasks; no edit action); not built or run here. The trellis:// URL scheme works on the web. PWA: no (Shortcuts cannot call web-app actions; only URLs). (OF-63) |

2 rows changed status.

**Builder claims since round 9 checked:** the round-9 calendar regression (subscriptions vanish after reopening) is fixed: two imported .ics calendars still show in Today, Upcoming and Forecast after a reload, and a hidden calendar stays hidden (TH-6, OF-4b, TH-68). Wave-12 lazy loading: Clarify, importers and plug-in UI load on first use without `Lazy.loadAll()` (OF-58, OF-64, TH-60). Not checked here: the wave-12 performance claim (W12U-10) and the QuotaExceeded → IndexedDB move (W12C-01/02); no row depends on them.

**Harness note:** contexts were created with `serviceWorkers: "block"` except the PWA, push and plug-in tests. Playwright then touches `navigator.serviceWorker` in every frame, which throws inside the sandboxed plug-in iframe; that page error came from the harness, so the plug-in test runs with service workers allowed (OF-60).


## PWA column (rows scored N/A or Native)

- #9 Nearby perspective (location) — N/A (web). PWA: partial (Geolocation API works only while the page is open; no background geofencing in any browser).
- #43 Location tags — N/A (web). PWA: no (no background geolocation or geofencing API).
- #55 Quick Entry window (global hotkey on Mac) — Native — not testable here. PWA: no (no global hotkeys for web apps; manifest shortcuts only open the app at a list).
- #62 Shortcuts actions (find / add / edit) — Native — not testable here. PWA: no (Shortcuts cannot call web-app actions; only URLs).
- #70 Widgets / complications — N/A (web). PWA: partial (Edge on Windows 11 can show PWA widgets with the manifest "widgets" member, experimental; nothing on macOS / iOS / Android).

Tested PWA build (dist/web-pwa served by the sync server over http://127.0.0.1): service worker registers and controls the page, the app reloads offline with its data and accepts new tasks offline (X-offline), the share target turns a shared title/text/link into an Inbox task (X-share), the Badging API receives the chosen count (OF-72, init-script spy), Web Push reminders with Complete / Snooze actions work end to end against a fake push service (OF-81). Manifest has share_target (GET, text only), protocol_handlers (web+trellis), shortcuts and window-controls-overlay; it has no file_handlers, launch_handler, share_target files, periodic background sync or widgets.

## Bugs

| # | Severity | Bug | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Medium | Undo of completing a repeating task needs Ctrl+Z twice | Today → tick "Water the plants" (repeats weekly) → press Ctrl+Z once (focus on the page) | The completion is undone and the next copy disappears | Nothing visible changes after the first press (the original stays done, the next copy stays open); the second press restores it. Non-repeating tasks undo with one press (X-undo). |
| 2 | Low | A saved filter with a duration rule matches tasks without an estimate although "Include tasks that don't have a value set" is off | New saved filter, query "@phone & time<=15", leave the include-empty box unchecked | Only @phone tasks with an estimate of 15 min or less | Also lists "Book a dentist check-up" (@phone, no estimate) (OF-10) |
| 3 | Low | Projects page calls an empty single-action list "No next action" | Make a project, tick Single-action list in its dialog, open Projects | No stalled marker (single-action lists are never stalled; the project page and the engine agree) | The Projects page row shows "No next action" (OF-19 / probe) |

## Prioritised gap list

Most user-visible first. S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Row status | Effort | Build hint |
|---|---|---|---|---|
| 1 | Shortcuts: add an "Edit task" / "Complete task" App Intent and build and test the iOS intents on a device | Native | M | Extend mobile/native/ios/Intents/TrellisIntents.swift with update/complete intents writing to the App Group queue; run in CI on a simulator. |
| 2 | Undo of a repeating task completion needs two Ctrl+Z presses | Present (bug) | S | Make the COMPLETE_HOOKS work that spawns the next copy part of the same undo step (one S.lastUndo for complete + spawn). |
| 3 | Watch and Vision apps (#69) | Partial | L | A watchOS companion reading the App Group snapshot the intents already use. |
| 4 | Widgets (#70) | N/A (web) | L | A WidgetKit / Android widget fed by the same snapshot; Edge PWA widgets (manifest "widgets" + Adaptive Cards) as a web stop-gap. |
| 5 | Location tags and Nearby perspective (#9, #43) | N/A (web) | L | Native geofencing in the Capacitor shell (region monitoring) with a tag field for a place. |
| 6 | Plug-in API is not Omni Automation compatible (#60) | Present (caveat) | L | A shim that maps Task / Project / Tag classes and flattenedTasks onto the postMessage API so simple Omni Automation scripts run. |
| 7 | Saved filter duration rule matches tasks with no estimate (#10) | Present (bug) | S | Honour includeNulls for time<= / estimate rules in Filter.compile. |
| 8 | Projects page marks empty single-action lists "No next action" (#19) | Present (bug) | S | Use Engine.projectHasNextAction (with the singleActions layer) in the Projects page row. |
| 9 | Global Quick Entry (#55) only in the desktop shell | Native | S | Test the Tauri capture window in CI (tauri-driver). |
| 10 | TaskPaper @tags become tags, not contexts (#64) | Present (caveat) | S | Map @tags that match an existing context to contexts on import. |

