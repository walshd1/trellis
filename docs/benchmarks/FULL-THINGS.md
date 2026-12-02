Things 3: Coverage 89.4% (incl. partial 92.4%), rows 70, Present 59, Partial 4, Missing 1, Different 2, N/A 1, Native 3; bugs 2

# Trellis vs Things 3: full benchmark, round 10

- **Tool:** Things 3
- **Source basis:** knowledge-based (closed-source product; public documentation and product knowledge as of 2025–2026; outside fetches are blocked in this container, so no live docs were read). Rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-12-01
- **Trellis commit:** `19884b22` (frozen copy at `fullbench/r10/omnifocus-things-mstodo/trellis`, no .git; PWA built from it with `node scripts/build-web.js pwa`)
- **Auditor:** independent, round 10. Starting checklist: `docs/benchmarks/FULL-THINGS.md` (round 9, b99e899) and its builder notes, treated as unverified claims.
- **Tests:** `fullbench/r10/omnifocus-things-mstodo/` — single runner `run.js` over `tests/*.js` (Playwright Chromium, locale en-US, 1280×860, clock pinned to 2026-11-16 10:00 unless the test needs the real clock; 400×860 dark for layout), results in `results-all.json` and `results-things.json`. Server rows ran the frozen copy's real `server/src/server.js` (temp data dir); Microsoft Graph, AI, Web Push, speech recognition and inbound mail were local fakes. Any page error fails a check. All tests were written fresh this round (the round-9 scripts were not available).
- **Full run:** 231 of 241 result rows pass across the three reports.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 9 (b99e899), as reported | 70 | 60 | 5 | 1 | 2 | 1 | 1 | 68 | 88.2% | 91.9% |
| **Round 10 (19884b22)** | 70 | 59 | 4 | 1 | 2 | 1 | 3 | 66 | **89.4%** | **92.4%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 12 | 11 | 1 | 0 | 0 | 0 | 0 | 91.7% | 95.8% |
| Structure | 11 | 10 | 1 | 0 | 0 | 0 | 0 | 90.9% | 95.5% |
| To-dos | 18 | 17 | 0 | 0 | 1 | 0 | 0 | 94.4% | 94.4% |
| Capture | 7 | 5 | 0 | 1 | 0 | 0 | 1 | 83.3% | 83.3% |
| Navigation | 10 | 9 | 1 | 0 | 0 | 0 | 0 | 90.0% | 95.0% |
| Automation | 4 | 1 | 0 | 0 | 1 | 0 | 2 | 50.0% | 50.0% |
| Platform | 8 | 6 | 1 | 0 | 0 | 1 | 0 | 85.7% | 92.9% |

## Checklist completeness

- Re-checked against Things 3 personal-use features (lists, areas / projects / headings, to-dos, capture, navigation, automation, platform, look). No rows added or removed (70 rows, same numbering as round 9).
- Reclassified: #53 Shortcuts and #55 Siri moved from Partial to Native — not testable here (round-10 App Intents in mobile/native/ios/Intents).
- Stricter than round 9: #4 Upcoming (no month roll-up past 30 days), #12 Areas (area page lacks its loose to-dos) and #66 sidebar reorder (areas cannot be dragged) are Partial; round 9 had them Present with the same gaps noted or untested.

## Full table

For a Partial row, a FAIL in the evidence is the probe that shows the missing part. Every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id → result, file:group) | Gap note (PWA column for N/A and Native rows) |
|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | Present | X-inbox pass (10-lists.js:A-lists) |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | Present | X-today pass (10-lists.js:A-lists) |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | Present | TH-3 pass (40-things.js:J-th-lists) |  |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | Partial | TH-4 FAIL (40-things.js:J-th-lists); X-upcoming pass (10-lists.js:A-lists); TH-18 pass (40-things.js:J-th-lists) | Day groups only, for 7, 14 or 30 days; nothing after 30 days and no month groups (a to-do planned 3 months out is not in Upcoming). |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | Present | TH-5 pass (40-things.js:J-th-lists) |  |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | Present | TH-6 pass (42-things3.js:L-th-calendar) | Round-9 regression fixed: imported calendars still show after a reload. |
| 7 | Lists | Anytime: everything available now | knowledge-based | Present | X-anytime pass (10-lists.js:A-lists); TH-7b pass (40-things.js:J-th-lists) |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | Present | X-someday pass (57-misc.js:U-misc) | A someday item with a later review date sits in a collapsed "Not due yet" group. |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | Present | X-logbook pass (10-lists.js:A-lists); OF-37 pass (22-of-actions.js:D-of-actions) | Cancelled items are under History → Archived. |
| 10 | Lists | Trash | knowledge-based | Present | X-trash pass (10-lists.js:A-lists) |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | Present | OF-72 pass (25-of-ui.js:H-ui) | Badging API in the installed web app. |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | Partial | TH-12 FAIL (40-things.js:J-th-structure); X-move-area pass (57-misc.js:U-misc) | To-dos can belong to an area (drawer Area field), but the area page lists only its projects and pages, not its loose to-dos; they appear only in the normal lists (filtered by area). |
| 13 | Structure | Projects with a progress pie | knowledge-based | Present | TH-13 pass (40-things.js:J-th-lists) |  |
| 14 | Structure | Headings inside projects | knowledge-based | Present | TH-14 pass (40-things.js:J-th-structure) |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | Present | TH-15 pass (40-things.js:J-th-structure) |  |
| 16 | Structure | Project notes | knowledge-based | Present | OF-22 pass (21-of-proj.js:C-of-projects) |  |
| 17 | Structure | Project deadline | knowledge-based | Present | TH-17 pass (40-things.js:J-th-lists) |  |
| 18 | Structure | Project When date; later projects stay out of Today / Anytime | knowledge-based | Present | TH-18 pass (40-things.js:J-th-lists) |  |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | Present | TH-19 pass (40-things.js:J-th-lists) |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | Present | OF-20 pass (21-of-proj.js:C-of-projects) |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | Present | TH-21 pass (40-things.js:J-th-structure) |  |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | Present | OF-35 pass (22-of-actions.js:D-of-actions) |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | Present | TH-23 pass (41-things2.js:K-th-todos) |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | Present | TH-24 pass (41-things2.js:K-th-todos) |  |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | Present | TH-25 pass (40-things.js:J-th-lists) |  |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | Present | TH-26 pass (40-things.js:J-th-lists) | Shows the weekday ("Friday"), not "4 days left". |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | Present | OF-68 pass (25-of-ui.js:H-notify) |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | Present | TH-28 pass (40-things.js:J-th-structure) |  |
| 29 | To-dos | Nested tags | knowledge-based | Present | OF-41 pass (23-of-more.js:E-of-tags-batch) |  |
| 30 | To-dos | Tag keyboard shortcuts | knowledge-based | Present | TH-30 pass (41-things2.js:K-th-todos) |  |
| 31 | To-dos | Filter any list by tag | knowledge-based | Present | TH-31 pass (41-things2.js:K-th-todos) |  |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | Present | OF-45 pass (23-of-more.js:E-of-repeat); OF-47 pass (23-of-more.js:E-of-repeat) |  |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | Different by design | – | The next copy is made on completion; edits go to the live instance (no separate template object). |
| 34 | To-dos | Repeating projects | knowledge-based | Present | TH-34 pass (40-things.js:J-th-structure) |  |
| 35 | To-dos | Duplicate | knowledge-based | Present | X-duplicate pass (41-things2.js:K-th-todos) |  |
| 36 | To-dos | Move to another project or area | knowledge-based | Present | X-move pass (41-things2.js:K-th-todos); X-move-area pass (57-misc.js:U-misc); TH-64 pass (41-things2.js:K-th-nav) |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | Present | OF-37 pass (22-of-actions.js:D-of-actions) |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | Present | X-drag-order-today pass (42-things3.js:L-th-drag); X-drag-order-project pass (42-things3.js:L-th-drag) |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | Native — not testable here | – | desktop/src-tauri/src/lib.rs global shortcut + capture window. PWA: no (no global hotkeys). |
| 40 | Capture | Quick Entry with Autofill (link / title from the frontmost app) | knowledge-based | Missing | – | No autofill in the desktop capture window (scan of desktop/src-tauri). PWA: no (a web app cannot read other apps' windows). |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | Present | TH-41 pass (42-things3.js:L-th-drag) |  |
| 42 | Capture | Type natural language in the When field | knowledge-based | Present | TH-42 pass (40-things.js:J-th-lists) |  |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | Present | X-email-in pass (30-server.js:F-email-in) | Needs the self-hosted server. |
| 44 | Capture | Share extension | knowledge-based | Present | X-share pass (26-of-misc.js:I-share-pwa) | Installed web app share target (text / links, no files); iOS share extension native. |
| 45 | Navigation | Type Travel: start typing to jump to a list or to-do | knowledge-based | Present | TH-45 pass (41-things2.js:K-th-nav) | Needs the Things keyboard preset. |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | Present | TH-46 pass (41-things2.js:K-th-nav); X-search pass (25-of-ui.js:H-ui) |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | Present | TH-47 pass (41-things2.js:K-th-nav) |  |
| 48 | Navigation | Keyboard jump to Inbox / Today / Upcoming / Anytime / Someday / Logbook | knowledge-based | Present | TH-48 pass (41-things2.js:K-th-nav) | Alt+1…6 in a browser (Cmd+1…6 are browser keys). |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | Present | TH-49 pass (41-things2.js:K-th-nav) |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | Present | TH-50 pass (41-things2.js:K-th-nav) |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) | knowledge-based | Present | TH-51 pass (41-things2.js:K-th-nav); TH-49 pass (41-things2.js:K-th-nav) |  |
| 52 | Automation | URL scheme (add, update, show, json) | knowledge-based | Present | OF-63 pass (24-of-platform.js:G-url-taskpaper) | trellis:// instead of things:///; update needs the URL token. |
| 53 | Automation | Shortcuts actions | knowledge-based | Native — not testable here | OF-63 pass (24-of-platform.js:G-url-taskpaper) | New since round 9: App Intents (Capture, Add to Inbox, Open list, Get tasks) in mobile/native/ios/Intents; no edit / complete action; not built or run here. PWA: no. |
| 54 | Automation | AppleScript | knowledge-based | Different by design | X-rest pass (26-of-misc.js:I-rest-api) | REST API / MCP connector instead. |
| 55 | Automation | Siri | knowledge-based | Native — not testable here | – | The same App Intents are Siri phrases on iOS 16+ (native, not testable). PWA: no (no Siri / assistant integration for web apps). |
| 56 | Platform | Cloud sync between devices | knowledge-based | Present | X-sync pass (30-server.js:F-sync) |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | Partial | X-phone pass (25-of-ui.js:H-layout) | Web, PWA, Tauri desktop, Capacitor mobile; no Watch / visionOS; native shells not runnable here. |
| 58 | Platform | Widgets | knowledge-based | N/A (web) | – | PWA: partial (Edge on Windows 11 PWA widgets, experimental; none on Apple platforms). |
| 59 | Platform | Dark mode | knowledge-based | Present | X-dark pass (25-of-ui.js:H-layout); MS-51 pass (57-misc.js:U-misc) |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | Present | TH-60 pass (42-things3.js:L-th-misc) | From a Reminders .ics / CSV export. |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | Present | TH-61 pass (42-things3.js:L-th-misc) |  |
| 62 | Platform | Works on a phone-width screen | knowledge-based | Present | X-phone pass (25-of-ui.js:H-layout) |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | Present | X-undo pass (25-of-ui.js:H-ui) | Bug: undoing a repeating to-do's completion needs Ctrl+Z twice. |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do | knowledge-based | Present | TH-64 pass (41-things2.js:K-th-nav) | Projects, headings and lists; not areas. |
| 65 | Structure | Show logged (completed) items inside a project | knowledge-based | Present | TH-65 pass (40-things.js:J-th-lists) |  |
| 66 | Navigation | Reorder projects and areas in the sidebar by drag | knowledge-based | Partial | TH-66 FAIL (42-things3.js:L-th-side-look) | Projects reorder by drag; areas cannot be dragged (area headers are drop targets only), so area order cannot be changed by drag. |
| 67 | To-dos | Reorder checklist items by drag | knowledge-based | Present | TH-67 pass (41-things2.js:K-th-todos) |  |
| 68 | Lists | Choose which calendars show in Today and Upcoming | knowledge-based | Present | TH-68 pass (42-things3.js:L-th-calendar) | Round-9 regression fixed. |
| 69 | Capture | Paste several lines into a list to create several to-dos | knowledge-based | Present | TH-69 pass (42-things3.js:L-th-drag) |  |
| 70 | Platform | Things look: quiet lists, small square checkboxes, the to-do opens in place as a card | knowledge-based | Present | TH-70 pass (42-things3.js:L-th-side-look) | Wave-12 builder claim confirmed: compact card (~290 px) 4 px under its row. |

### Test observations (cited tests)

| Test | Result | Observed |
|---|---|---|
| X-inbox | pass | typed in #qa on Inbox → status=inbox, listed=true |
| X-today | pass | Today rows=["Book a dentist check-up","Water the plants","Planned today X"] |
| TH-3 | pass | When buttons ["today","evening","tomorrow","anytime","someday"]; Today groups ["Overdue:1","Today:1","This Evening:1"] |
| TH-4 | FAIL | range buttons ["7","14","30"] (30 days chosen); a to-do planned for Feb 10 2027 shown=false month headings []; day groups=20 |
| X-upcoming | pass | upcoming has later planned=true day headings=Wednesday / Thursday / Thursday / Thursday 5:00 PM / Thursday 3:00 PM +1 |
| TH-18 | pass | later project task in Anytime=false Today=false Upcoming lists it=true |
| TH-5 | pass | Upcoming ghost rows ["Water the plants","Water the plants","","Weekly team sync","Weekly team sync",""] |
| TH-6 | pass | imported 2 .ics files (["Work Show in Today and Upcoming Imported file 1 event Remove","Family Show in Today and Upcoming Imported file 1 event Remove"]); Today before reload: Standup=true Piano=true; Upcoming=true; after reload Today: Standup=true |
| X-anytime | pass | next rows n=7 deferred hidden=true |
| TH-7b | pass | Anytime route rows=7 |
| X-someday | pass | Someday rows ["Visit Lisbon in the spring","Someday A","Someday B"]; an item with a future review date sits in a collapsed "Not due yet" group=true |
| X-logbook | pass | clicked circle → done; history lists it=true head=You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your accoun |
| OF-37 | pass | cancelTask → ["archived",true] listed in history=true (completion via circle: X-logbook) |
| X-trash | pass | trash button → deletedAt=true; in Trash=true; restore button=true → deletedAt=null |
| OF-72 | pass | badge options ["today","today-inbox","inbox","overdue","duesoon","flagged","off"] → navigator.setAppBadge values {"today":2,"inbox":3,"flagged":0,"duesoon":2,"off":0} (open inbox=3) |
| TH-12 | FAIL | area page {"name":"Home","todo":false,"proj":true} |
| X-move-area | pass | drawer Area select (shown for to-dos without a project)=true → areaId ok=true |
| TH-13 | pass | projects page: Launch the club newsletter Draft the first issue 1/4 No area 2 ⋮⋮ Deadline proj ; project page pie element=true "25% done" |
| TH-14 | pass | project headings ["Plan","Buy","Paint","No section"] section actions ["pj-sec-add","pj-sec-move","sec-note","pj-sec-rename","pj-sec-archive","pj-sec-to-proj","pj-sec-del-ask"] |
| TH-15 | pass | heading tools ["pj-sec-archive:rte9ay2rrfhobkpr","pj-sec-to-proj:rte9ay2rrfhobkpr","pj-sec-archive:uzwefidtu5qo0a6y","pj-sec-to-proj:uzwefidtu5qo0a6y"]; convert "Buy" → project with ["Order paint, primer and brushes","Pick up new cabinet handles"]; archive "Plan" → {"secs":["Paint"],"measure":"archived"} |
| OF-22 | pass | project notes shown on its page=true rendered bold=false |
| TH-17 | pass | project page shows ["Due Nov 28","Due"] |
| TH-19 | pass | someday project task in Anytime=false Next=false |
| OF-20 | pass | on hold task out of Next=true {"comp":"archived","ct":"done","drop":true,"dt":true} |
| TH-21 | pass | Create project from task (checklist expanded=true) → project tasks ["Book venue","Send invites"] |
| OF-35 | pass | rendered notes {"strong":true,"a":true,"h":true,"cb":true} |
| TH-23 | pass | typed steps ["Passport","Charger"]; ticked=1 |
| TH-24 | pass | paste 3 lines into "Add a step" → ["Passport","Charger","Socks","Shoes","Hat"] |
| TH-25 | pass | Tomorrow → {"planned":"2026-11-17","status":"next"}; Someday → {"planned":null,"status":"someday"}; Today → {"planned":"2026-11-16","status":"next"} |
| TH-26 | pass | row in Today: Deadline thing Friday Planned Today Actions |
| OF-68 | pass | drawer presets ["In 1 hour","Tomorrow 9:00","Next week","5 min before due","15 min before due","30 min before due"] → reminders [{"id":"g11ui4n6z8g3xnp8","type":"rel","anchor":"due","offsetMin":-60},{"id":"l3y4o2lc5cfsf8gk","type":"abs","at":"2026-11-16T10:50"}]; notifications for it: 2; in-app alerts: 3 reminders Hide MISSED · TODAY 10:30 AM Due at 10:30 Due Today 10:30 AM Done 10 min 1 hour Tomorrow Open Start My Day Move to tomorrow STARTS NOW Starts 10:40 Done 10 min 1 hour Tomorrow Open Start M |
| TH-28 | pass | area tag #work / project tag #club reach the project's to-dos on tag pages {"work":true,"club":true} |
| OF-41 | pass | tag "home/kitchen": parent tag page #home lists it=true; tags page shows ["kitchen","kitchen","kitchen"] |
| TH-30 | pass | Settings key for #finance={"finance":"f"}; " f → tags ["example","finance"]; ' f → list ["Pick a newsletter tool"] |
| TH-31 | pass | Today tag bar ["","example"] → click #health (true) → visible ["Health today"]; bar on Next=true |
| OF-45 | pass | drawer Weekly preset → {"freq":"week","interval":1,"strategy":"strict","ends":{"type":"never"},"resetChecklist":true,"occurrence":1}; completed late (11-16) → next due {"due":"2026-11-17","start":"2026-11-16"} |
| OF-47 | pass | due again (fluid): done 11-16 → next due {"start":"2026-11-21T08:00","due":"2026-11-23"} |
| TH-34 | pass | complete repeating project → [{"st":"archived","due":"2026-11-30","n":0},{"st":"active","due":"2026-12-30","n":1}]; repeat field in dialog ["pnRepFreq","pnRepN","pnRepMode"] |
| X-duplicate | pass | drawer Duplicate → ["Pack for trip:5","Pack for trip:5"] |
| X-move | pass | drawer Project select → projectId ok=true (area options in that select: 0) |
| TH-64 | pass | Alt+Shift+M → Quick Move box=true; "kitchen" Enter → Refresh the kitchen |
| X-drag-order-today | pass | Today before ["Book a dentist check-up","Water the plants","Today A","Today B","Today C"] after drag C onto A ["Book a dentist check-up","Water the plants","Today C","Today A","Today B"] |
| X-drag-order-project | pass | project list before ["Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro","Pick a font"] → drag last onto first → ["Pick a font","Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro"]; after reload ["Pick a font","Pick a newsletter tool","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro"] |
| TH-41 | pass | Magic Plus visible=true drag between rows → focus INPUT.ctl#; inserted at index 2 of ["Pick a font","Pick a newsletter tool","Inserted by magic plus","Draft the first issue","Logo files for the masthead","Outline the newsletter","Write intro"] |
| TH-42 | pass | typed "fri" in the When field → planned 2026-11-20 |
| X-email-in | pass | POST /v1/email-in → {"email":{"url":"http://127.0.0.1:41539/v1/email-in/tmail_LB60Y9XgVV7y1Gpo_FSIFVRAwpD3WtXQ","path":"/v1/email-in/tmail_L; webhook POST → 201; after Sync now the Inbox shows {"title":"Renew passport","status":"inbox","notes":"From: me@example.com\n\nAppointment details inside"} |
| X-share | pass | PWA build served over http: /?share-target=1 → {"title":"Shared article Read later https://example.com/a","status":"inbox","notes":"","links":[]}; manifest share_target {"action":"./?share-target=1","method":"GET","params":{"title":"title","text":"text","url":"url"}}; service worker registered=true |
| TH-45 | pass | typing "kitch" opens the palette {"q":"kitch","items":["Refresh the kitchen","Book a dentist check-up","Book flights for the March conference"]} → Enter → project-lsgechzcsbj10dv5 |
| TH-46 | pass | Ctrl+K palette "cabinet" → ["Paint the cabinet doors","Measure the cabinet doors","Pick up new cabinet handles"] (search box: X-search) |
| X-search | pass | search "cabinet" → ["Measure the cabinet doors","Pick up new cabinet handles","Paint the cabinet doors"] |
| TH-47 | pass | Things preset: ↓ highlight=0; Alt+T → planned 2026-11-16; Ctrl+K → done; Space focuses qa |
| TH-48 | pass | Alt+1…6 → ["inbox","today","upcoming","next","someday","history"] |
| TH-49 | pass | Ctrl-click 2 → selected 2; drag (ok) onto Someday → ["someday","someday"] |
| TH-50 | pass | sidebar width 256 → toggle (body.zen) → {"cls":true,"w":0,"vis":"none"} |
| TH-51 | pass | drag onto Today → planned 2026-11-16; drag onto a project → moved=true |
| OF-63 | pass | ?link=trellis://add → {"planned":"2026-11-17","tags":["urgent"],"steps":2,"id":"wf06omvsg2sxscu7"}; show?id=upcoming → route upcoming; update without token → title "From URL scheme"; token button=true update with token → {"title":"Renamed by URL","due":"2026-11-30"}; paste (TaskPaper) 2 lines → 2 tasks |
| X-rest | pass | POST /v1/tasks → 201 {"v":2,"id":"mx5a8m9e0bf9cc28","title":"Call plumber","notes":"","status":"next","cancelled":false,"projectId":null,"sectionId":null,"areaId":null,"contexts":[]; GET query → {"tasks":[{"v":2,"id":"mx5a8m9e0bf9cc28","title":"Call plumber","notes":"","status":"next","cancelled":false,"projectId"; PATCH done → 200 |
| X-sync | pass | Settings → Sync UI configure A=ok B=ok; Sync now A: "Synced: 0 added, 0 updated, 0 removed. [ok]"; B got A's task=true; B completes → A sees status=done; live upload without Sync now=true after 1531 ms |
| X-phone | pass | 400px dark horizontal overflow {"inbox":0,"next":0,"today":0,"upcoming":0,"calendar":0,"forecast":0,"outline":0,"myday":0,"planned":0,"projects":0,"drawer":0} bottom tab bar=true |
| X-dark | pass | dark scheme body bg=rgb(17, 22, 19) fg=rgb(228, 233, 229) |
| MS-51 | pass | theme choices ["system","light","dark"] → Dark → body rgb(17, 22, 19) (OS scheme light) |
| TH-60 | pass | Settings → Data → Apple Reminders file input=true → [{"t":"Buy oat milk","due":"2026-11-18","pr":3,"rep":false},{"t":"Buy bread","due":"2026-11-17","pr":0,"rep":true}] |
| TH-61 | pass | options ["immediately","daily","manual"]; Daily: completed to-do stays in Next (Completed today group)=true; next morning gone=true |
| X-undo | pass | complete → done; Ctrl+Z → next/open=1; trash then Ctrl+Z → deletedAt=null; repeating task: complete → done, 1st Ctrl+Z → done/open=1, 2nd Ctrl+Z → next/open=1 |
| TH-65 | pass | project "Show completed" toggle → rows [3,4,"Hide completed (1)"] |
| TH-66 | FAIL | projects ["Alpha side","Omega side","Zeta side"] → drag (ok) Zeta onto Alpha top → ["Zeta side","Alpha side","Omega side"]; areas ["Home","Work"] → drag Work onto Home (ok, area headers draggable=false) → ["Home","Work","No area","No pages yet","Drop on a context to add it"] |
| TH-67 | pass | grips=5 drag last step to the top → ["Hat","Passport","Charger","Socks","Shoes"] |
| TH-68 | pass | per-calendar switches ["Work:true","Family:true"]; Family off → Today Standup=true Piano=false; after reload Standup=true Piano=false |
| TH-69 | pass | paste dialog "Add 3 tasks?  You pasted 3 lines. Each line can become its o" → ["Buy milk","Call Ana@2026-11-17","Book dentist"]; in a project → in that project [true,true] |
| TH-70 | pass | Things-style (offer ["both:Apply all","keys:Shortcuts only","detail:Task details only","no:Keep my settings"] → accepted both): card under its row {"mode":"things","gap":4,"h":292,"inList":true,"fields":["focus","star","d-menu","close-drawer","toggle","Notes","Add a checklist item","×","Add tag","All fields","Add to My Day","Basic"],"radius":"4px","dividers":"0px"} |

## Changed vs previous report (round 9)

| # | Feature | Round 9 | Round 10 | Reason |
|---|---|---|---|---|
| 4 | Upcoming: future to-dos by day, then by month | Present | Partial | Day groups only, for 7, 14 or 30 days; nothing after 30 days and no month groups (a to-do planned 3 months out is not in Upcoming). (TH-4, X-upcoming, TH-18) |
| 6 | Calendar events shown read-only in Today and Upcoming | Partial | Present | Round-9 regression fixed: imported calendars still show after a reload. (TH-6) |
| 12 | Areas holding projects and to-dos | Present | Partial | To-dos can belong to an area (drawer Area field), but the area page lists only its projects and pages, not its loose to-dos; they appear only in the normal lists (filtered by area). (TH-12, X-move-area) |
| 53 | Shortcuts actions | Partial | Native — not testable here | New since round 9: App Intents (Capture, Add to Inbox, Open list, Get tasks) in mobile/native/ios/Intents; no edit / complete action; not built or run here. PWA: no. (OF-63) |
| 55 | Siri | Partial | Native — not testable here | The same App Intents are Siri phrases on iOS 16+ (native, not testable). PWA: no (no Siri / assistant integration for web apps). (no test) |
| 66 | Reorder projects and areas in the sidebar by drag | Present | Partial | Projects reorder by drag; areas cannot be dragged (area headers are drop targets only), so area order cannot be changed by drag. (TH-66) |
| 68 | Choose which calendars show in Today and Upcoming | Partial | Present | Round-9 regression fixed. (TH-68) |

7 rows changed status.

**Builder claims since round 9 checked:** the round-9 calendar regression (subscriptions vanish after reopening) is fixed: two imported .ics calendars still show in Today, Upcoming and Forecast after a reload, and a hidden calendar stays hidden (TH-6, OF-4b, TH-68). Wave-12 lazy loading: Clarify, importers and plug-in UI load on first use without `Lazy.loadAll()` (OF-58, OF-64, TH-60). Not checked here: the wave-12 performance claim (W12U-10) and the QuotaExceeded → IndexedDB move (W12C-01/02); no row depends on them.

**Harness note:** contexts were created with `serviceWorkers: "block"` except the PWA, push and plug-in tests. Playwright then touches `navigator.serviceWorker` in every frame, which throws inside the sandboxed plug-in iframe; that page error came from the harness, so the plug-in test runs with service workers allowed (OF-60).


## PWA column (rows scored N/A or Native)

- #39 Quick Entry: a system-wide capture window — Native — not testable here. PWA: no (no global hotkeys).
- #53 Shortcuts actions — Native — not testable here. PWA: no.
- #55 Siri — Native — not testable here. PWA: no (no Siri / assistant integration for web apps).
- #58 Widgets — N/A (web). PWA: partial (Edge on Windows 11 PWA widgets, experimental; none on Apple platforms).

Tested PWA build (dist/web-pwa served by the sync server over http://127.0.0.1): service worker registers and controls the page, the app reloads offline with its data and accepts new tasks offline (X-offline), the share target turns a shared title/text/link into an Inbox task (X-share), the Badging API receives the chosen count (OF-72, init-script spy), Web Push reminders with Complete / Snooze actions work end to end against a fake push service (OF-81). Manifest has share_target (GET, text only), protocol_handlers (web+trellis), shortcuts and window-controls-overlay; it has no file_handlers, launch_handler, share_target files, periodic background sync or widgets.

## Bugs

| # | Severity | Bug | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Medium | Undo of completing a repeating task needs Ctrl+Z twice | Today → tick "Water the plants" (repeats weekly) → press Ctrl+Z once (focus on the page) | The completion is undone and the next copy disappears | Nothing visible changes after the first press (the original stays done, the next copy stays open); the second press restores it. Non-repeating tasks undo with one press (X-undo). |
| 2 | Low | E-mailing a list puts UI glyphs into the message | Open "Refresh the kitchen" → Email list | Plain text: heading names and tasks | The body has "⋮⋮Plan↑↓" (drag grip and move arrows) around each heading (MS-23) |

## Prioritised gap list

Most user-visible first. S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Row status | Effort | Build hint |
|---|---|---|---|---|
| 1 | Upcoming stops at 30 days and has no month groups (#4) | Partial | S | After the day groups, add "Rest of <month>" and one group per later month (planned / due / start / repeats), like Things. |
| 2 | Area page does not list the area's own to-dos (#12) | Partial | S | Render tasks with areaId and no project on the area page above its projects, with an add box that sets areaId. |
| 3 | Areas cannot be reordered by drag in the sidebar (#66) | Partial | S | Make area headers draggable and store an area order (settings.areas order) like sideReorder does for projects. |
| 4 | Quick Entry with Autofill (#40) | Missing | M | In the Tauri shell, read the frontmost window's title / URL (macOS Accessibility / AppleScript) when the capture window opens. |
| 5 | Undo of a repeating to-do completion needs two Ctrl+Z presses | Present (bug) | S | One undo step for complete + next copy. |
| 6 | Siri / Shortcuts verified on a device; no edit / complete intent (#53, #55) | Native | M | Add intents and run them in an iOS simulator in CI. |
| 7 | Watch / Vision apps (#57) and widgets (#58) | Partial / N/A | L | WidgetKit + watchOS companion over the App Group snapshot. |
| 8 | Deadline shows a weekday, not "N days left" (#26) | Present (caveat) | S | Add "in 4 days" / "2 days left" to the deadline chip. |
| 9 | Quick Move cannot target an area (#64) | Present (caveat) | S | List areas in qmTargets and set areaId on apply. |
| 10 | Repeating template object (#33) | Different by design | M | Optional template record whose edits flow to future copies. |

