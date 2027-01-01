# Trellis module contract

The shared contract of the app's classic scripts: the data model, the Store, the extension points, and what each
feature owns: its files, globals, settings and storage keys, strings, routes, ACT names, the extension points it uses
and the tests that cover it. It is organised by feature, in the folder order of `app/js` (docs/RESTRUCTURE-PLAN.md
section 1.1). Read [UI-CONTRACT.md](UI-CONTRACT.md) too before writing UI code.

- [docs/CODEMAP.md](../docs/CODEMAP.md) is generated from the sources: every file, its load slot, the globals it
  defines, the functions it patches and the tests that name it. This file says what those names mean and promise.
- [docs/archive/CONTRACT-ROUNDS.md](../docs/archive/CONTRACT-ROUNDS.md) is this file as it was before restructure
  step 4: the same facts, ordered by build round ("Wave 5", "Wave 13 E", …). Each subsection below says which old
  section its text came from ("From the old contract, …"), so a round name in a commit, a benchmark note or a code
  comment can be followed here. The archive's table maps every old heading to its new place.
- `node scripts/contract-check.js` (run by app/test/contract.test.js) checks that every name of the old contract is
  still here, that every js/ and lib/ path in this file, UI-CONTRACT.md and docs/ exists, and that every script is named
  in its feature's "At a glance" list.

Contents: [1. Overview](#1-overview) · [2. Code layout and load order](#2-code-layout-and-load-order) ·
[3. Data model](#3-data-model) · [4. Store contract](#4-store-contract) · [5. Extension points](#5-extension-points) ·
[6. Features](#6-features) ([core](#feature-core), [sync](#feature-sync), [tasks](#feature-tasks),
[projects](#feature-projects), [views](#feature-views), [calendar](#feature-calendar), [review](#feature-review),
[notes](#feature-notes), [whiteboard](#feature-whiteboard), [objects](#feature-objects),
[integrations](#feature-integrations), [io](#feature-io), [ai](#feature-ai), [security](#feature-security),
[platform](#feature-platform), [i18n](#feature-i18n), [settings](#feature-settings),
[taskwarrior](#feature-taskwarrior), [plane](#feature-plane), [spaces](#feature-spaces)) ·
[7. Security model and test ids](#7-security-model-and-test-ids)

## 1. Overview

Trellis is a single-page task, notes and whiteboard app. `app/index.html` is the page; it loads classic scripts that
share globals, in a fixed order (section 2). Data lives in records (tasks, projects, pages) and one settings object,
written through the Store (section 4) and synced between devices and servers (feature [sync](#feature-sync)).
Features extend the shell through registries, Hooks / Pipes and Store hooks (section 5); since restructure step 5 none
wraps a global function (each feature's "At a glance" list names what it registers).

Rules for every change (docs/RESTRUCTURE-PLAN.md section 0): persisted names never change (localStorage, IndexedDB and
meta keys, settings keys, sync and record fields, plug-in API names), nor do the names tests, locales or user content
reach (i18n keys such as `w13e.*`, `data-act` / ACT names, CSS class prefixes, route names and URL actions). Start-up
weight (`app/test/perf-app.js` `startupWeight()`, token bytes of the start-up scripts) never rises above its budget.

Ratchets (numbers that may only improve; each test prints how to lower its baseline when a number falls):
- start-up: `app/test/startup.test.js` with `app/test/startup-baseline.json` (scripts/startup-metrics.js). The start-up
  request count of the bundled page, the start-up **code weight** (index.html without its generated preload block and
  start-up script tags, plus the token bytes of every start-up `js/` and `lib/` script, so comments and white space cost
  nothing and lib/ is not a loophole) against its limit, and the bundled PWA precache file count
  (scripts/bundle.test.js BND-06 and scripts/build-web.test.js check the real build gives the same counts). The counts
  follow the bundles, so a start-up file can be split without moving them;
- duplicate functions: `app/test/dups.test.js` with `app/test/dup-baseline.json` (scripts/dup-metrics.js): module-level
  functions whose body (locals renamed) copies another's. A copy that must stay (a Node or vendored module, a security
  validator) carries `// dup-ok: <reason>` and is listed in the baseline;
- comment coverage: `app/test/comments.test.js` with `app/test/comment-baseline.json` (scripts/comment-metrics.js): per
  folder, the documented share of module-level functions of 160 bytes or more, and the files without a full header;
- architecture: `app/test/arch.test.js` (overrides, patches, typeof guards, window assignments, raw JSON.parse).

### Clean-room rule

*From the old contract, "":*

Trellis is a single-page task manager published as a claude.ai Artifact. It reimplements, clean-room, the user-facing behaviour of Mindwtr (GTD app) and Vikunja (task manager), plus Microsoft To Do and Todoist features. **Mindwtr and Vikunja are AGPL-3.0: never copy their source code. Work from their documentation only (behaviour), in your own words and code.** Their public English documentation is the only reference:
- Mindwtr: the `docs/` folder of its repository (skip localized dirs like `zh-Hans/`)
- Vikunja: the help pages and filter documentation on its website (`help/*.mdx`, `docs/integrations/filters.mdx` in the website repository)

During the build these were read from local read-only copies at `scratchpad/ref/src/mindwtr-web/docs/` and `scratchpad/ref/src/website/src/content/`; neither copy is part of this repository.

## 2. Code layout and load order

The 20 feature folders of `app/js` (from `scripts/codemap-areas.json`; section 6 has one chapter each):

| Area | Folder | What lives here |
|---|---|---|
| [core](#feature-core) | `js/core` | Domain rules, state, Store, storage seam, render loop and registries, shell and boot |
| [sync](#feature-sync) | `js/sync` | Sync runtime and providers, delta sync, CRDT clocks, live push and upload, encryption, sync server API |
| [tasks](#feature-tasks) | `js/tasks` | Task rows, drawer, quick add and capture, subtasks, reminders, dates, attachments, time tracking, templates |
| [projects](#feature-projects) | `js/projects` | Projects, areas, sections, tags, perspectives, workspaces, project database views |
| [views](#feature-views) | `js/views` | Lists and boards over many tasks: Focus, Today / Upcoming boards, planner, filters, reports, history, quick open |
| [calendar](#feature-calendar) | `js/calendar` | Calendar surface, holidays, lunar dates, external calendars, subscriptions, two-way sync |
| [review](#feature-review) | `js/review` | GTD flows: Clarify, Weekly / Daily Review, Mind Sweep, next-action prompts (and the Settings modal frame in flows.js) |
| [notes](#feature-notes) | `js/notes` | Block editor, document pages, slip box (Zettelkasten), search, citations, docs features, office export |
| [whiteboard](#feature-whiteboard) | `js/whiteboard` | Edgeless whiteboards |
| [objects](#feature-objects) | `js/objects` | Object model: types, properties, objects, files as objects, object views and graph |
| [integrations](#feature-integrations) | `js/integrations` | Issue sources, connectors, plug-ins, automation, Obsidian vault, Microsoft and Google services |
| [io](#feature-io) | `js/io` | Import, export, PDF, backups and recovery snapshots |
| [ai](#feature-ai) | `js/ai` | AI writer, copilot, chat, dictation, voice capture and transcription |
| [security](#feature-security) | `js/security` | Sanitiser, secret vault and redaction, red-team hardening, app lock |
| [platform](#feature-platform) | `js/platform` | Native and PWA glue: platform layer, native shells, Web Push service-worker side |
| [i18n](#feature-i18n) | `js/i18n` | Message catalogue and interface languages |
| [settings](#feature-settings) | `js/settings` | Settings search, appearance and look-and-feel presets, list themes, density, keyboard presets and rebinding, quick tour |
| [taskwarrior](#feature-taskwarrior) | `js/taskwarrior` | Taskwarrior parity: urgency, undo journal, properties, contexts, hooks, colours, reports, timers |
| [plane](#feature-plane) | `js/plane` | Plane parity: workflow states, cycles, modules, work items, types, analytics, Plane importers |
| [spaces](#feature-spaces) | `js/spaces` | Shared spaces, live channel and co-editing, device identity, direct peer-to-peer sync |

- Classic scripts, no bundler and no modules: each file is an IIFE or plain top-level code, and they share globals. A
  file may use only what loads before it (or check with `typeof` and wait for the boot).
- `app/index.html` is the ordered manifest of start-up scripts. Lazy files load through a Lazy group (`Lazy.group`,
  section 5 "Lazy groups"), `lzJS(name)` / `lzSrc(path)` (js/core/ui-lazy.js; one memo per file, shared by all three)
  or a per-module loader (`W13B` / `w13b()`, `W13E` / `w13e()`, `W13C.call`, `TrellisSpaces.loadLive()`, …); CODEMAP.md
  "Lazy loaders" lists each lazy file and what loads it.
- `app/lib/` is the pure layer: modules with no DOM, requireable from Node. Its source is the ES modules in
  `app/src/lib/` (named exports plus a default export; siblings imported with `import`; strict TypeScript,
  `app/src/tsconfig.json`): `node scripts/esm-lib.js` generates each `app/lib/` file (a classic script with one global and
  `module.exports`; do not edit it), and CI fails when one is stale. `server/scripts/vendor.js` vendors part of it (and a
  few js/ pure modules) to the server.

### Code layout

*From the old contract, "Code layout":*

App root: `app/` in the repository (`app/index.html` is the page: the claude.ai artifact and file:// run it as is).
- `js/<feature>/*.js` — classic browser scripts (no bundler, no ES modules, no imports; see docs/REFACTOR-PLAN.md section 4 for why).
  `index.html` is the manifest: it loads three CDN libraries (SortableJS, marked, DOMPurify, pinned with SRI) and then
  every `js/<feature>/*.js` in a fixed order, and that order is the dependency order. scripts/build-web.js takes the script list
  (and the service worker's precache: those scripts, icons, manifest and offline page, within a 7 MB budget; every other
  file of the build is cached on first use, and since SW_REV 4 the lazily loaded js/ and lib/ modules are also warmed into
  the runtime cache in the background once the worker is active or the page is idle, outside the precache count and
  budget, so Lazy groups work offline after the first online visit) from it and vendors the CDN libraries into `app/vendor/`
  (gitignored) for the PWA, desktop and mobile builds (Mermaid too, optional: loaded on first use from `vendor/` by
  js/notes/mermaid-render.js before its CDN copy, so diagrams draw offline; cached on first use, not precached). Every build target ships js/ and lib/ without comments
  (scripts/strip-comments.js: token-safe, strings, templates and regular expressions untouched, nothing renamed, so code
  made from `fn.toString()` such as js/core/render-perf.js's layout worker still runs; scripts/build-web.test.js checks
  every shipped file parses to the source's tokens). The sources, the claude.ai artifact and file:// keep their comments. Each pure module is ONE IIFE exposing ONE global const, and also exports for Node tests:
  ```js
  const Recur = (() => { /* ... */ return { next, ... }; })();
  if (typeof module !== "undefined") module.exports = Recur;
  ```
  Feature modules are IIFEs too and expose one hook object for tests (`W9P`, `W11P`, `AFP`, …). core.js, ui-base.js
  and a few other early UI files still declare top-level functions (`saveTask`, `render`, `go`, …).
- `test/*.test.js` — run with plain `node test/x.test.js` (use `node:assert`, no npm packages). Tests must pin "now" via
  parameters; never depend on the real clock. `test/*.smoke.js` — Playwright against `file://…/app/index.html` (some
  start the sync server from `server/`). `node scripts/run-tests.js [--unit|--smoke] [--match=<regex>] [--shard=K/N]`.
- Plain modern JS (ES2022). Runtime libraries: only the three CDN ones above; the server (`server/`) has no
  dependencies and vendors, by file name, `js/core/engine.js`, `js/core/recur.js` and `js/core/parse.js`, the pure merge (`sync.js` before it
  moved to `lib/sync-merge.js`), `js/integrations/sources.js` (task sources), `js/integrations/issue-sources.js`
  (Gitea / Redmine normalizers), `js/integrations/tracker-sources.js` (the issue-tracker runners) and
  `js/integrations/issue-sources-more.js` (ClickUp, Trello, Nextcloud Deck sources), each under its own file name, plus `lib/docmodel.js` and `lib/odf.js` (the package sanitiser and ZIP writer behind `POST /v1/convert`), `lib/edgeless-model.js` (whiteboard
  validation) and the other lib/ modules it lists (`server/scripts/vendor.js`; CI fails when `server/vendor/` is stale, so re-run
  `node scripts/vendor.js ../app` in `server/` after changing one of them).
- Guardrails (refactor step 0): `node scripts/arch-metrics.js` counts global-function overrides, `wrapGlobal` calls,
  direct `S` writes, `typeof` guards and `window.X =`; `test/arch.test.js` fails when a count rises above
  `test/arch-baseline.json` (lower it with `--write-baseline` when counts fall). `test/globals.smoke.js` pins the public
  test globals. `npm run typecheck` type-checks the files opted in with `// @ts-check` (`tsconfig.check.json`; shared
  types in `types/globals.d.ts`).

### Module map and layering

*From the old contract, "Module map and layering":*

Load order in `index.html`, by layer (a file may use only what loads before it; later files extend earlier ones):
- **Pure libraries** (Node-requireable): `engine.js` (Engine), `recur.js` (Recur), `parse.js` (QuickAdd, Filter),
  `importers.js`, `zip.js`, `i18n.js` (I18n, the first screens' English; the rest is `i18n-en.js`, lazy), `version.js`.
- **Core**: `storage.js` (TrellisStorage backends: localStorage, IndexedDB, claude.ai db), `ids.js` (TrellisIds: record
  ids, see "Store contract"), `store.js` (Store: the write funnel with origins and change events, see "Store contract"), `core.js` (state `S`,
  the storage adapter (a Store listener) and its `persist*` compat shims, mutations `saveTask` / `saveProject` /
  `saveSettings`, lifecycle), `lib/sync-merge.js` (TrellisSyncMerge: the pure snapshot merge — build, merge, plan,
  page block merge, and `safeJSON` / the global `SafeJSON`, see "Safe JSON"; loaded early, right after `parse.js`, so every start-up script can parse JSON safely; also vendored to the server as `server/vendor/sync-merge.js`), `lib/crdt-fields.js` (TrellisCrdtFields:
  nested arrays and text merged per item / block, loaded right before it and vendored next to it), `sync.js` (`TrellisSync`: re-exports
  the merge, plus files / encryption / providers and the runtime `applySnapshot` / `syncNow`; its envelope v4 channels and its
  Google Drive / WebDAV transports are the lazy `sync-channels.js` and `sync-transports.js`), `lib/hlc.js` (TrellisHLC: hybrid logical clock) and `crdt.js` (TrellisCrdt:
  per-field clocks, see "Per-field clocks"), `lib/sync-delta.js` (TrellisSyncDelta: delta operations, patches, digests; vendored to the
  server) and `sync-delta.js` (TrellisDeltaSync: the device side of delta sync, see "Delta sync"), `trellis-sync-http.js`, `sync-selfhosted.js`;
  not loaded by the page yet: `identity.js` (TrellisIdentity: device keys) and `lib/roster.js` (TrellisRoster: the signed
  roster, vendored to the server), see "Identity, envelope v4 and the signed roster"; `lib/peer-proto.js`
  (TrellisPeerProto: the peer session protocol) and `peer-sync.js` (TrellisPeerSync: direct sync between devices), see
  "Peer sync"; `p2p.js` (TrellisP2P, loaded with the page: only the Labs switch) loads on demand `peer-rtc.js`
  (TrellisPeerRtc), `lib/qr.js` (TrellisQR), `lib/p2p-rdv.js` (TrellisRdv), `p2p-signal.js` (TrellisP2PSignal), `p2p-lan.js` (TrellisP2PLan), `p2p-app.js`
  (TrellisP2PApp) and `p2p-ui.js` (TrellisP2PUI), see "Peer sync".
- **UI shell**: nine files in js/core/, in this order (one file, `ui-base.js`, until clean code audit CORE-03):
  `ui-base.js` (registries `ROUTES` `BODY` `ACT` `AFTER` `NAV_EXTRA` `DRAWER_SECTIONS` `ROW_META` `SETTINGS_SECTIONS`,
  `Hooks`, `Pipes`, `Layers`; it keeps its own script tag for the SECURITY claim), `ui-lazy.js` (lazy loader, `Lazy`),
  `ui-helpers.js` (strings, icons, layout prefs), `ui-render.js` (render loop, app-lock bootstrap), `ui-sidebar.js`,
  `ui-rows.js`, `ui-quickadd.js` (header, quick add), `ui-filters.js` (filters, toolbar), `ui-views.js` (body, list
  views); then `js/settings/key-presets.js`, `reminders.js`, `js/tasks/drawer.js`, `js/views/views.js`,
  `js/projects/project-pages.js`, `js/calendar/calendar.js`, `js/review/flows.js` (settings, import/export), then the later UI files up to `main.js`
  (boot).
- **Feature files** (after `main.js`): the later files of every feature folder. Until restructure step 3 they were the round-named grab-bags
  `mindwtr-gaps.js` … `wave11-sec.js`, `wave12-*.js`, with `redteam-client.js` (now js/security/client-hardening.js) and `lookfeel.js` (now js/settings/look-and-feel.js). Each header says what the file
  does; they extend the shell through the registries and, today, by wrapping global functions (being replaced by Store events and hooks, docs/REFACTOR-PLAN.md phases 1-2, docs/RESTRUCTURE-PLAN.md step 5).
- **Builds only**: `platform.js` (desktop / mobile / PWA bridge, injected by scripts/build-web.js).

### Global modules (owner → file)

*From the old contract, "Global modules (owner → file)":*

- `Recur` → `js/core/recur.js`
- `ParseCore` → `js/core/parse-dates.js` (the date grammar and the helpers both parsers share), `QuickAdd` → `js/core/parse-quickadd.js`, `Filter` → `js/core/parse.js` (the one-file form the old contract named, `const QuickAdd = ...; const Filter = ...; module.exports = {QuickAdd, Filter}`, is now three files; js/core/parse.js's Node export is still `{QuickAdd, Filter}`)
- `Importers` → `js/io/importers.js` (may call `Recur.fromRRule` / `Recur.toRRule`; the Node tests `require("../js/core/recur.js")`)

## 3. Data model

Records and settings that more than one feature reads. Fields a single feature owns are in that feature's chapter;
the settings keys each file writes are in its "At a glance" entry (keys outside `SYNC_KEYS`, lib/sync-merge.js, are
marked: they stay on the device). The sync snapshot format is in [sync](#feature-sync) and the Store's "Sync
snapshot" (section 4).

### Date and time representation

*From the old contract, "Date/time representation (everywhere)":*

- Local wall-clock strings, no timezone: date-only `"YYYY-MM-DD"` or timed `"YYYY-MM-DDTHH:MM"`.
- A date-only value must stay date-only after any transformation; a timed value stays timed.
- Functions that need "now" take it as a `Date` argument (local time).
- **Time zone** (Settings → Appearance → Language and region, `settings.timeZone`, js/i18n/languages.js; `""` = this device's
  zone, the default). Stored date/time strings stay floating wall-clock values: they are read as wall-clock time in the
  chosen zone, and changing the zone never rewrites them (a task due at 09:00 stays due at 09:00 in the new zone).
  "Now" in UI code is `wallNow()` (core.js): a `Date` whose *local* fields carry the current date and time in that zone
  (`tzWallNow()` → `I18nX.wallNowTz()`), so `today()`, `nowStr()`, `ctx()`, quick-add (`qaOpts().now`), filter compilation,
  sidebar counts and reminders (`checkReminders`, snooze, nag, missed) all follow it. Code that needs "now" must use
  `wallNow()` / `today()` / `nowStr()`, never `new Date()`, for anything compared with stored dates. Epoch timestamps
  (`createdAt`, `completedAt`, comments, sync stamps) stay real UTC instants and are displayed in the device's zone.
  Not synced (per device/account settings).

### Task

*From the old contract, "Task (v2 data model) — fields relevant to modules":*

```
id, title, notes (markdown), status: "inbox"|"next"|"waiting"|"someday"|"reference"|"done"|"archived",
cancelled: bool, projectId, sectionId, areaId,
contexts: string[]   // without "@", lowercase, may be hierarchical "work/meetings"
tags: string[]       // without "#", lowercase
priority: 0..5       // Vikunja scale: 0 unset, 1 low, 2 medium, 3 high, 4 urgent, 5 do now
energy: "low"|"medium"|"high"|null
assignee: string     // person name (Mindwtr assignedTo / waiting-for person)
estimate: number|null      // minutes
start, due, end, reviewAt: date strings or null
planned: date string or null  // "I plan to do it on" (Things When / OmniFocus planned / Todoist date / SP planned). Never hides the task
                              // (unlike start); Today, Focus "Today" and Upcoming place it on that day (past days roll to today).
                              // `due` stays the deadline (overdue colour, reminders). Engine.plannedBy / Engine.plannedDay.
evening: date string or null   // Things "This Evening": the day it was put there (setEvening also sets planned = that day). While
                              // open and evening <= today it shows in Today's "This Evening" section (Engine.eveningOn), not the other groups.
sequential: bool              // OmniFocus sequential action group: only the parent's first open subtask (relation order) is available;
                              // the rest are later-in-sequence (Engine.laterInGroup, part of Engine.laterMap). Independent of project flow.
relations: {kind, taskId}[]   // Engine.RELATIONS kinds; "subtask"/"parenttask" nest tasks in every list (Engine.nestTasks)
relStart: {amount:number(<=0), unit:"minute"|"hour"|"day"|"week"} | null   // Mindwtr relative start lead time
recurrence: Rule | null
reminders: Reminder[]
steps: {id, text, done}[]   // checklist
taskMode: "task"|"list"
links: {title, url}[]
focused: bool        // Mindwtr "Today's Focus" star
starred: bool        // Important / favourite (MS To Do, Vikunja)
myDay: "YYYY-MM-DD"|null   // MS To Do My Day
location, color, percent (0-100), pushCount, timeSpent (minutes)
createdAt, updatedAt, completedAt, archivedAt, deletedAt  (epoch ms or null)
```

### Recurrence rule

*From the old contract, "Recurrence Rule":*

```
{
  freq: "hour"|"day"|"week"|"month"|"year",
  interval: integer >= 1,
  byDay?: number[]            // weekly: weekdays 0=Sun..6=Sat
  byMonthDay?: number[]       // monthly: 1..31, or -1 = last day of month
  nthWeekday?: {n: 1|2|3|4|-1, wd: 0..6}   // monthly: e.g. 2nd Tuesday, last Friday (n=-1)
  lastWeekdayOfMonth?: bool   // monthly: last Mon–Fri day of the month
  strategy: "strict"|"fluid"|"exact"
      // strict = Mindwtr default: fixed schedule; when completed late, skip missed occurrences keeping cadence
      // fluid  = Mindwtr "repeat after completion" / Vikunja "from completion date"
      // exact  = Vikunja default mode: add the interval once to the task's current dates (no skipping)
      // defer  = OmniFocus "defer another": next start = completion + interval (start keeps its time of day), every other
      //          date moves by the same delta; without a start it acts like fluid on the due date. RRULE: X-MINDWTR-STRATEGY=DEFER
  anchorDay?: number          // remembered original day-of-month (month-end anchoring)
  ends: {type:"never"} | {type:"on", date:"YYYY-MM-DD"} | {type:"after", count:number}
  occurrence?: number         // 1-based index of the current instance (for "after N", count includes current)
  resetChecklist?: bool       // default true; list-mode tasks always reset
  paused?: bool               // series paused: completing the instance creates no successor; resuming a completed
                              // paused instance creates the next occurrence on/after today (no backfill) — Engine.resumeNext
  skipDays?: string[]         // "YYYY-MM-DD" occurrences left out of the series (wave G: a repeat preview dragged in Upcoming,
                              // "Only this occurrence"; at most 50, older than the current instance dropped). Like EXDATE:
                              // Recur.occurrences, next (strict / exact) and skip step past them; each still counts for "after N"
}
```

### Reminder

*From the old contract, "Reminder":*

```
{ id, type: "abs", at: "YYYY-MM-DDTHH:MM" }
{ id, type: "rel", anchor: "due"|"start"|"end", offsetMin: number }   // negative = before anchor; inactive if anchor empty or date-only
```

### Project fields

*From the old contract, "Project fields (beyond the basics)":*

```
status: "active"|"waiting"|"someday"|"archived"   // waiting = on hold. someday/waiting/archived (also via an ancestor
                                                   // project) pause the project's tasks: Engine.isHeld → not available in
                                                   // Next/Focus/Today/Upcoming; they stay in the project page.
reviewAt: date|null                // next review date
reviewEvery: {n: integer>=1, unit: "day"|"week"|"month"} | null   // per-project review interval (OmniFocus);
                                   // null = settings.reviewEvery. "Mark reviewed" sets reviewAt = today + interval.
lastReviewedAt: epoch ms|null
start: date|null                   // project defer / Things When date: while it (or an ancestor's) is after today, the project's
                                   // tasks are not available (Engine.laterMap(...).deferred, Engine.projectDeferredUntil) and Upcoming /
                                   // Focus list them on that day.
recurrence: Rule|null              // repeating project (Things): completeProject() then creates the next copy of the project and its
                                   // tasks (open, checklists reset, dates moved by the same delta, subtask links kept) dated by
                                   // Engine.projectNextDates (Recur.next on the project's start/due). strategy strict|fluid.
repeatedTo / repeatedFrom: id      // links between a completed repeating project and its next copy (stops a second copy).
inbox: true                        // the workspace's system Inbox project ("Inbox mode", feature projects); absent elsewhere
```

### Settings added by the bench-gap work

*From the old contract, "Settings added by the bench-gap work":*

```
tagHold: {[tag]: true, ["@" + context]: true}  // on-hold tags/contexts; a held context also holds its sub-contexts. Synced (SYNC_KEYS).
autoCompleteParent: bool                        // default false: completing the last open subtask completes the parent
reviewEvery: {n, unit}                          // default project review interval (default {n:1, unit:"week"})
tagKeys: {[tag]: "a".."z"|"0".."9"}             // Things tag shortcuts: ' + key filters the current list by the tag, " + key toggles it
                                                // on the highlighted/open task (js/tasks/planning.js)
upcomingRepeats: bool                           // default true: future repeats of repeating tasks show (read-only) in Upcoming and Forecast
                                                // Wave G: a preview row (.up-ghost, draggable, data-ghost-day) dropped on another Upcoming day
                                                // asks (ACT pn-ghost-move): "Only this occurrence" = a one-off copy there (Engine.duplicateTask,
                                                // recurrence null, relation copiedfrom) + recurrence.skipDays; "This and all later ones" (rules
                                                // without byDay / month-day / nth-weekday, strict or exact) = every date moved by the same days
remindAtPlanned: bool                           // wave G (C75d): default false; true = a timed planned date reminds ("Planned now", key
                                                // "planned"; not when another reminder is at that minute). On in the OmniFocus and Todoist presets
```
Round-2 audit fixes (once fixes-data.js; now js/tasks/delete-confirm-setting.js, js/tasks/play-button.js, js/tasks/planned-overdue.js, js/tasks/due-soon.js, js/projects/dropped-tags.js and js/projects/project-completion.js):
```
confirmDelete: bool        // default false (unset = off: deletes go to Trash with Undo); true (MS To Do): delete buttons need a second click, delete keys a second press
rowPlay: "track"|"pomodoro" // default "track": the row play button starts plain time tracking (idle detection on);
                           // "pomodoro" starts a Mindwtr focus session when the focus timer is in Pomodoro mode
plannedOverdue: bool|unset // past planned dates count as overdue (Today Overdue group, Upcoming, "overdue" filter word,
                           // Reschedule). Unset = on only in the Todoist quick-add style (Todoist "date" is stored as planned)
dueSoonDays: number        // default 2 (OmniFocus due-soon window, 0 = today only): Due soon view, Forecast, row colour
tagDropped: {[tag]: true, ["@" + context]: true}   // OmniFocus dropped tags (synced). Hidden from pickers (allTags/allContexts
                           // unless {withDropped:true}); a task whose tags/contexts are ALL dropped is unavailable (Engine.tagDropped)
projectAutoComplete: bool  // default false: new projects get autoComplete
```
Project `autoComplete: bool` — OmniFocus "Complete when completing last action": completing the project's last open task
completes the project (COMPLETE_HOOKS); otherwise the Mindwtr next-action prompt runs as before.
Storage: every backend has `flush()`; js/projects/project-completion.js calls it (and saves debounced task edits) on pagehide /
visibilitychange(hidden) / beforeunload. The claude.ai db backend journals unacknowledged task/project writes in
localStorage (`trellis-db-journal-v1:<uid>`) and re-sends them on the next load when the stored copy is older.
Per-device (localStorage layout prefs, not synced): `subCollapsed` {taskId: true}, `hideDoneSub` bool,
`pfocus` {projects: id[], areas: id[]} (OmniFocus Focus: every list except Inbox is scoped to these via areaFiltered → focusScoped).
Session UI state (S.ui): `tagBar` {route: tag} (tag filter bar per list), `avail` {view: "available"|"remaining"|"first"}, `fcDay`.

### Other fields

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Other fields** (all synced through their record or SYNC_KEYS):
```
settings.tagMeta: {[tag]: {desc?, fav?, parent?, updatedAt}}  // label description (Vikunja), favourite (Todoist), nesting (TickTick)
settings.tagMeta[tag].place: {lat, lng, r}                     // G14 place on a tag (js/projects/places.js): degrees (rounded to 6
                                                               // decimals, -90..90 / -180..180) and a radius in whole metres
                                                               // (25..50000); synced with tagMeta (group "tags"); read only
                                                               // through Places.valid, so an invalid value is ignored; never in a
                                                               // published copy, guest view, settings file or space sync
settings.tagOrder: string[]                                    // manual tag order (OmniFocus); unlisted tags follow A–Z
settings.forecastTag: string                                   // OmniFocus Forecast tag: its open tasks show in Forecast today
settings.inboxSections: [{id, name, archived?, updatedAt}]     // Todoist sections in the Inbox; tasks: status inbox, no
                                                               // projectId, sectionId = the section's id
settings.holidayCountry: ""|"auto"|"none"|"US"|"GB"|"CA"|"AU"|"DE"|"FR"|"ES"|"NL"   // ""/auto = from the browser locale
settings.holidayDates: ("YYYY-MM-DD" | "MM-DD")[]              // own days off ("MM-DD" = every year)
area.tags: string[]                                            // Things: tags on areas; project/area tags count as the
                                                               // task's tags in tag lists and the tag bar (effectiveTags)
project.comments: [{id, text, at, by}]                         // Todoist project comments
project.bookmarks: [{id, title, url}]                          // Super Productivity project bookmarks (http(s)/mailto only)
section.archived: epoch ms                                     // archived section: hidden; archiving completed its open tasks
                                                               // (task.completedBySection = section id, reopened on unarchive)
filter.order: number, filter.availability: ""|"available"|"remaining"|"first"   // perspective order and availability
recurrence.skipHolidays: bool                                  // workday repeat: the next occurrence moves past holidays;
                                                               // default on for "every weekday" (weekly Mon–Fri) rules
```

## 4. Store contract

`js/core/store.js` (`Store`), with record ids from `js/core/ids.js` (`TrellisIds`). The Store's hooks are the
preferred extension point for anything that reacts to writes (section 5).

### Writes, origins, hooks and views

*From the old contract, "Store contract":*

`js/core/store.js` is the write funnel and the canonical record state for synced data (refactor steps 1.1-1.7). Every write to a task, project, page or the
settings goes through `Store.put` / `Store.delete`: the interceptors see the op, a save places the record, then the
change listeners run by priority, and one of them (core.js, priority PERSIST) writes the storage backend.
- **Writing.** `Store.put(coll, rec, {touch}?)`, `coll` = `"tasks" | "projects" | "pages" | "settings"` (settings: `rec` is
  `S.settings`). `touch` (default `true`) is a save: after the interceptors it stamps `updatedAt` (records), places the
  record in `S[coll]` (`Store.bind(() => S)` in core.js) and asks for a redraw. `touch: false` writes the record as it is
  (`updatedAt` unchanged: restores, compat callers); `{touch: false, place: true}` also places it (sync apply, migration:
  core.js `placeRecord(coll, rec)`). `Store.delete(coll, rec)` takes the record or an
  `{id, deletedAt}` stub; it drops the record from the state and the views (callers that still `delete S.tasks[id]` first do no harm), and the backend records a tombstone.
  `saveTask` / `saveProject` / `saveSettings` call `Store.put(coll, rec)`; `setSetting(key, value)` sets one top-level
  setting and calls `saveSettings()` (use it for that pair; arch.test.js ARCH-9); `persistTask(t, del?)` / `persistProject` /
  `persistPage` / `persistSettings()` are compat shims for `Store.put(…, {touch: false})` / `Store.delete`. Do not wrap
  them: use `Store.intercept` / `Store.on`. `Store.place(coll, rec)` places a record without writing it: `saveTaskSoon`
  places the task at once and saves it 450 ms later (storage backends skip live snapshots of a task while its timer runs:
  `keepLocal`), and undo handlers place their saved copy before `saveTask` (so it is not taken for a new record).
- **Replacing collections.** `Store.replaceAll({tasks?, projects?, pages?, settings?}, {origin}?)` replaces whole
  collections: the start-up load and storage live snapshots (`load`), the three restores (`restore`), the sandbox
  (`sandbox`), the settings object a migration builds (`migrate`). Nothing is written (the data is stored already, or
  the caller writes what it keeps); interceptors and listeners see one `{coll, kind: "replace", rec: <the new object>,
  stored: true}` op per collection, settings first. Interceptors and listeners that only mean record writes check
  `op.kind === "put"` / skip `"replace"`. Never assign `S.tasks` / `S.projects` / `S.pages` / `S.settings` or
  `S.tasks[id]` directly (app/test/arch.test.js counts both).
- **State and views (step 1.5).** The Store holds the canonical maps of every workspace's records: `Store.get(coll, id)`,
  `Store.has`, `Store.all(coll)` (the map: read it, never add or delete keys in it; pages are written with `W9P.save` / `W9P.remove`),
  `Store.records(coll)` (array), `Store.state()` (`{tasks, projects, pages, settings}`, live; the storage backends'
  `getState` / `current`) and `Store.snapshot()` (plain copies: sync). `S.tasks` / `S.projects` / `S.pages` are accessors
  (`Store.expose(S)` in core.js) for `Store.view(coll)`: with no filter the view is the canonical map; with
  `Store.setView((coll, rec) => visible)` (js/projects/workspaces.js: the open workspace) it is an object whose own enumerable
  properties are exactly the visible records and whose prototype is the canonical map, so a lookup by id finds any record
  while `Object.keys` / `values` / JSON list the visible ones. No non-enumerable properties, no `toJSON`. Placing,
  deleting, a put of a record already in the state (its fields may have changed) and `replaceAll` keep the views current;
  `Store.refreshView()` rebuilds them. Assigning `S.tasks = obj` is `Store.replaceAll({tasks: obj})` (assigning a view
  back changes nothing). `Store.withView(filter, fn)` runs `fn` with temporary views: `null` = every record of every
  workspace (the canonical maps; `inAllWorkspaces`), or `{tasks?, projects?, pages?: rec => kept}` = the current view
  narrowed to a plain object holding only the kept records (js/projects/workspaces.js inbox sections and saved-filter availability,
  js/plane/plane.js snoozed inbox items); saves inside land in the state and show in every view they pass.
  `Store.collOf(obj)` names the collection of a canonical map or view (core.js `ownRecords`). A replace op's interceptor
  may add records to `op.rec` (js/projects/workspaces.js carries other workspaces over).
- `Store.withOrigin(origin, fn)` runs `fn` with an origin; nested calls stack (the innermost names the change, all are
  listed). Origins: `local` (default: the user's edits), `remote` (`applySnapshot`), `sync` (the synchronous part of a
  `syncNow` run), `load` (start-up load and storage subscriptions in `initBackend`), `migrate` (`migrateIfNeeded`),
  `restore` (backup and recovery-snapshot restores), `import`, `sandbox` (filling the sandbox), `timer` (`spTick`, the
  time-tracking tick), `system`.
- `Store.intercept(fn, prio?)` → `off()`: `fn(op, origins)` runs before the record is placed and before any listener,
  lowest priority first (default `Store.PRIO.INTERCEPT` = 10); it may change `op.rec` in place. A throwing interceptor is
  logged and the write goes on. Interceptors today: js/security/client-hardening.js cleans every put (`TrellisSafe.cleanData`,
  priority INTERCEPT − 5, first), js/projects/workspace-isolation.js re-enters a workspace's own settings before a settings write
  (INTERCEPT − 1), js/projects/workspaces.js normalises workspaces and areas before a settings write (INTERCEPT), js/projects/workspaces.js
  gives a new task or project its workspace on a save (`touch`; INTERCEPT, step 1.4) and js/projects/workspace-isolation.js stamps every
  record put while an isolated workspace's snapshot is applied with that workspace (INTERCEPT, step 1.4). On a settings replace:
  js/projects/workspace-isolation.js marks its own-settings values as no longer applied (INTERCEPT − 1) and js/projects/workspaces.js carries other
  workspaces' areas into a one-workspace area list (INTERCEPT). `Store.visible(coll, rec)` answers whether a record (or
  an area: `coll` "areas") shows in the current view.
- `Store.on("change", fn, prio?)` → `off()`. `fn(changeSet)` runs synchronously after each write (or once at the end of
  `Store.batch(fn)`), in priority order (`Store.PRIO`: INTERCEPT 10, CRDT 20, PERSIST 30, OBSERVE 40 default, RENDER 50),
  then registration order (= load order). A listener at PERSIST or lower that throws stops the change set and the error
  reaches the writer (a failed backend write throws from `saveTask` as before); a later listener that throws is logged
  and the others still run. `changeSet = {seq, origin, origins, at, ops}`; `op = {coll, id, kind: "put"|"delete", rec, ts,
  touch, stored}` (`rec` is the live record, the `{id, deletedAt}` stub for deletes, `S.settings` for settings; `stored`:
  reported with `Store.note`). Use `Store.from(changeSet, ...origins)` to test the origin chain.
- **Committed JSON and changed fields.** The Store keeps the JSON of each record as last committed (a put, a delete,
  `Store.note`): recorded on the record's first commit in the session, or at load for a collection registered with
  `Store.commitAtLoad(coll)` (pages: js/notes/pages-store.js; tasks and projects: core.js, CRDT step 1, so the first local
  edit of a loaded record has a `prev` and `fields` lists only what it changed). A replace keeps the entries of records
  that are still the same object (and records every record of a collection registered with `commitAtLoad`). Every record
  op carries `prev` (that JSON before this commit; absent on a first commit) and `fields`, a lazy, non-enumerable
  getter: the top-level keys whose JSON differs between `prev` and the record as committed (every key when there is no
  `prev`; `null` for a delete; never `_clk`, the per-field clocks). Nothing is diffed unless a listener reads `fields`.
  `Store.recommit(coll, rec)` records a committed record as it is now without a write (js/sync/crdt.js, after stamping its
  clocks). Lookups:
  `Store.committed(coll, id)` (JSON string or `undefined`), `Store.committedIds(coll)`, `Store.dirty(coll, rec)` (the
  record differs from its committed JSON; never committed counts as dirty). Pages: `W9P.save(page)` stamps the changed
  blocks against the committed body and calls `Store.put`; `W9P.remove(id)` is `Store.delete`; `W9P.flush()` writes
  every dirty page (edits other modules made in place) and deletes committed pages that left the collection.
- **Settings keys (step 1.6).** A settings op carries `keys`, a lazy, non-enumerable getter: the top-level keys whose
  JSON differs from the settings as last committed (every key on the first write when nothing was loaded; `[]` when
  nothing changed). The Store keeps one JSON string per top-level key, taken from what is stored (the settings object's
  own `toJSON` applies, so js/projects/workspace-isolation.js's own-settings values are not reported as shared changes); a replaced settings
  object (load, live snapshot, restore, sandbox) is a new baseline and its replace op has no `keys`.
  `Store.committedSetting(key)` returns the committed JSON of one key. Writes that set `S.settings.k = v` without a save
  produce no op: they show up in the next save's `keys`.
- `Store.note(op)` reports a write that is already stored (`stored: true`; no PERSIST, nothing placed). Nothing in the app
  calls it any more; it stays for outside code and tests.
- `Store.batch(fn)`: the writes inside are delivered as **one change set** when the outer batch ends (nested batches join
  it; also when `fn` throws); records are placed at once, stored at the end. The change set's `origin` is the batch's own
  (the stack when the outer batch began, else the first op's); `origins` adds every other origin an op inside carried, and
  each op keeps its own stack in `op.origins`. Callers: `replaceAll`, `applyRemote`.
- `Store.applyRemote(ops)`: writes from another device. `withOrigin("remote")` (not stacked again inside `applySnapshot`)
  + one `Store.batch` of `{coll, rec}` → `put(coll, rec, {touch: false, place: true})`, `{coll, kind: "delete", id, ts}` /
  `{coll, kind: "delete", rec: {id, deletedAt}}` → `Store.delete`, `{coll: "settings", patch}` → keys merged into
  `S.settings` + `put("settings", …, {touch: false})`. `applySnapshot` (js/sync/sync.js) writes its whole plan through it: storage writes the records at the end of the batch, and every listener sees one
  `remote` change set. Upload listeners skip it by origin (W11P: `Store.from(cs, "remote", "sync")`), and so does platform.js's
  sync-after-edit (its own `SY.applying` flag is gone).
- Listeners today, in order: CRDT js/sync/crdt.js per-field clock stamper (see "Per-field clocks"); PERSIST core.js storage adapter (`persistOp`); OBSERVE js/projects/workspaces.js view filter (after a
  settings write or replace: the workspace list may have changed), js/projects/workspace-isolation.js own-settings capture (settings writes),
  `W9P` settings.pages migration and page memory (js/notes/pages-store.js; the migration runs after the capture), `W10U`
  save-failure retry (js/core/save-safety.js: task, project and settings writes), `W11P` live upload (js/sync/live-upload.js: once the
  app is ready and outside the sandbox, every origin except `remote` / `sync` counts as an edit; `timer` waits up to 60 s),
  platform.js (builds: re-schedule notifications / sync after task, project and settings writes); RENDER core.js
  `scheduleRender()` after saves (`touch`); then the test hook `window.TSTORE` (the last 50 change sets, ids only).
  `Store.stats` counts puts, notes and writes per origin. Still a wrapper: wave11-perf's render-pass memo drop on
  `persistTask` / `saveTask`. `syncNow` (js/sync/sync.js) itself runs its synchronous part as origin `sync` and first calls
  `SYNC_HOOKS.start` (W11P: the sync carries the edits waiting for a live upload).
- **Sync snapshot.** `Store.snapshot({allWorkspaces = true, sync = false}?)`: plain copies of the canonical maps (or of
  the views with `allWorkspaces: false`) and the settings. `sync: true` is the snapshot a sync uploads (js/sync/sync.js
  `syncLiveState()`): `Store.snapshotHook("before", fn, prio?)` hooks run first (js/notes/pages-store.js writes pages edited in
  place, priority −10, so before anything else; js/projects/workspaces.js normalises workspaces and areas), then
  `Store.snapshotHook("shape", fn(snap) → snap?, prio?)` hooks (js/projects/workspaces.js copies the settings; js/projects/workspace-isolation.js,
  priority 10, keeps an isolated workspace apart: its records alone as a plain library, or the shared ones without the
  isolated workspaces, plus own-settings values). Plain snapshots (recovery, backups, platform fallback) run no hooks.

- **Ids.** `newId()` (core.js) = `TrellisIds.newId()` (js/core/ids.js): 16 random characters from `crypto.getRandomValues`,
  a letter then 15 of `[0-9a-z]` (about 82 bits; unbiased), so devices that create records offline do not collide. Every
  older id stays valid everywhere and is never rewritten: the old `newId` (base-36 time + 5 random characters), the
  server's (base-36 time + 8 hex), imported ids, `pg…` page ids. Nothing may parse or validate an id's shape;
  `TrellisIds.isId(id)` only checks that a value is usable (non-empty string, no control characters, ≤ 200 characters)
  and `TrellisIds.isNew(id)` is informational.

### Store module notes

*From the old contract, "Module notes kept out of start-up files":*

Round 10 (clean-room build, wave D) moved these header comments here unchanged, to keep the page's start-up weight within its
budget (the scripts are loaded at start; this file is not).

##### `app/js/core/store.js`

Moved here by Round 10 wave E (same reason).

```
Trellis store: the write funnel for synced data and the canonical record state (docs/REFACTOR-PLAN.md steps 1.1-1.7;
CONTRACT.md "Store contract"). Loaded after storage.js and before core.js.

The Store holds the canonical maps of every workspace's tasks, projects and pages. S.tasks / S.projects / S.pages
(Store.expose(S) in core.js) are views of them: with no view filter a view is the canonical map itself; with one
(js/projects/workspaces.js: the open workspace) it is an object whose own, enumerable properties are exactly the visible records
and whose prototype is the canonical map, so Object.values / keys / JSON see the open workspace while a lookup by id
(S.tasks[id], id in S.tasks) still finds a record of any workspace. Views follow every write: placing a record,
deleting it, a put of a record whose workspace changed, a replaced collection, a new filter.

Every write to a task, project, page or the settings goes through Store.put / Store.delete: interceptors see the op
first (they may change the record in place), then the record is placed (saves), then the change listeners run by
priority: PERSIST (core.js writes the storage backend), OBSERVE (live upload, save retry, page memory …) and RENDER
(core.js schedules a redraw after a save). Code that writes on behalf of something other than the user says so with
Store.withOrigin(origin, fn), so listeners can tell a local edit from a sync, a restore or the timer.

  Store.put(coll, rec, {touch, place}?)  write a record (settings: rec = S.settings). touch (default true) = a save:
                                  stamps updatedAt, places rec and asks for a render; touch false = written as it is
                                  (place: true also places it: sync apply, migration)
  Store.delete(coll, rec)         delete ({id, deletedAt} stub or the record): drops it from the state and the views
  Store.place(coll, rec)          place a record without writing it (saveTaskSoon before its delayed save)
  Store.replaceAll(state, {origin}?)  replace whole collections ({tasks?, projects?, pages?, settings?}: load, live
                                  snapshots, restores, the sandbox); one {kind: "replace", stored: true} op each
  Store.get(coll, id) / has(coll, id) / all(coll) / records(coll)   canonical lookups (every workspace)
  Store.view(coll)                the current view (what S[coll] returns)
  Store.setView(filter|null)      filter(coll, rec) → visible; rebuilds the views. refreshView(): rebuild them
  Store.addViewFilter(key, fn|null)  an extra named view filter kept together with setView's (js/taskwarrior/contexts.js)
  Store.visible(coll, rec)        whether rec shows in the current view (also coll "areas": lists kept in the settings)
  Store.withView(filter, fn)      run fn with temporary views: filter null = every record (the canonical maps), or
                                  {tasks?, projects?, pages?: rec → kept} narrowing the current view (plain objects)
  Store.state()                   {tasks, projects, pages, settings}: the live canonical maps (storage backends)
  Store.snapshot({allWorkspaces, sync}?)  the same as plain copies; sync: the sync snapshot (js/sync/sync.js syncLiveState),
                                  shaped by Store.snapshotHook("before"|"shape", fn, prio?) hooks
  Store.collOf(obj)               "tasks" | "projects" | "pages" when obj is a canonical map or a view of it
  Store.expose(obj)               core.js: obj.tasks / projects / pages become accessors for the views
  Store.withOrigin(origin, fn)    run fn with an origin (nested calls stack; the innermost names the change set)
  Store.batch(fn)                 one change set for all writes inside (nested batches join the outer one)
  Store.batch(fn, {coalesce:true}) the same, and repeated puts of one record inside it are one op (bulk imports)
  Store.committed(coll, id)       the record's JSON as last committed; dirty(coll, rec): differs from it; committedIds(coll);
                                  commitAtLoad(coll): record a collection's records at load too (record ops: prev, lazy
                                  fields); recommit(coll, rec): record it as it is now (js/sync/crdt.js, after stamping clocks);
                                  settings ops: lazy keys (top-level keys changed since the last commit), committedSetting(k)
  Store.applyRemote(ops)          sync writes: origin "remote" + one batch of put {touch: false, place: true} / delete /
                                  settings patch (applySnapshot)
  Store.on("change", fn, prio?)   fn(changeSet) after each write / batch, by priority then registration → off()
  Store.intercept(fn, prio?)      fn(op, origins) before the write is placed and the listeners run, lowest prio first;
                                  setting op.reject refuses the write (put returns false, nothing is placed or stored)
  Store.note(op)                  report a write that is already stored (no PERSIST): {coll, id, kind, rec}
  Store.bind(getState)            core.js: where the settings live (getState().settings)
  Store.origin() / origins()      the current origin / the whole stack (outermost first)
  Store.from(changeSet, ...o)     true when any of the origins o is on the change set's origin stack
changeSet = {seq, origin, origins, at, ops: [{coll, id, kind, rec, ts, touch, stored, origins?}]} (kind "replace": rec is
the new collection object, no id; origins: the op's own stack, on ops delivered by a batch). A listener at priority PERSIST or lower that throws stops the change set and the error
reaches the writer (a failed save throws as before); later listeners are isolated (logged, the others still run).
Test hook: window.TSTORE.
```

## 5. Extension points

How a feature plugs into the shell without editing it. UI-CONTRACT.md "How to plug in" and "Extension hooks" give
the call shapes. Each feature's "At a glance" list names the registries it adds to ("Registers") and the global
functions it wraps ("Patches", none since restructure step 5); CODEMAP.md "Patched functions" lists every override site in
load order (empty since batch 7: every wrapper became a named extension point).

| Registry | Defined in | Entry | What it extends |
|---|---|---|---|
| `ROUTES` | js/core/ui-base.js | `fn(route) → meta \| null` | Routes: a route name to its view meta (`kind`, `title`, `defaults`, …) |
| `BODY` | js/core/ui-base.js | `BODY[kind] = meta → html` | The body of a view kind, re-rendered on every state change |
| `ACT` | js/core/ui-base.js | `ACT[name] = (el, event, ctx) → void` | Delegated `data-act`, `data-act-change` and `data-form` (`ACT["form:" + name]`) handlers |
| `AFTER` | js/core/ui-base.js | `fn(meta)` | Runs after each body render (bind widgets) |
| `AFTER_LAST` | js/core/ui-base.js | `fn(meta)` | Runs after every `AFTER` fn, those of files loaded later included: for code that puts back what the redraw replaced (Settings' kept file inputs and typed text, js/settings/settings-page.js), so it also sees inputs a lazy file's `AFTER` fn adds (plane-b PLB-93) |
| `NAV_EXTRA` | js/core/ui-base.js | `{group, route, label, icon, count?, lazy?}` | Sidebar items (`lazy`: a Lazy group id; hidden while that group is off) |
| `Lazy` | js/core/ui-lazy.js | `Lazy.group(id, {files, key?, def?, when?, eager?, eagerWhen?, label?, …})`, stubs `Lazy.act` / `.body` / `.settings` / `.nav` | Feature code loaded on first use, at start-up or when idle as the settings say ("Lazy groups" below) |
| `SIDE_AFTER` | js/core/ui-base.js | `fn(side)` | Runs in push order (= load order) at the end of `renderSide`, once `#side` is filled: add, regroup or decorate sidebar entries (pages, slip box, saved searches, tags, nested areas, look-and-feel groups). Replaced 12 `renderSide` wrappers |
| `ALERT_AFTER` | js/core/ui-base.js | `fn(alertsEl)` | Runs in push order at the end of `renderAlerts` (js/tasks/reminders.js), once `#alerts` is filled: Start / My Day / Tomorrow buttons and countdown cards (js/tasks/time-tracking.js), docking (js/core/ui-layout.js), the break card's message, picture and `${duration}`. js/tasks/notification-history.js notes each alert before it renders (Layers `"renderAlerts"`) |
| `RENDER_PARTS` | js/core/ui-base.js | `fn()` | Drawn in every unlocked `render` after the drawer and before the bulk bar, in push order (js/tasks/reminders.js: `renderAlerts`); a part that throws leaves the others drawn |
| `Pipes "sp:settings"` | js/tasks/time-tracking-ui.js (`spSettingsHTML`) | `html → html` | Rows spliced into the Super Productivity settings (the break reminder section) |
| `Pipes "notify:text"` | js/tasks/reminders.js (`sysNotify`) | `{title, body}, taskId → {title, body}` | A system notification's text before the app-lock check (js/tasks/task-names-in-views.js: plain-text Markdown titles) |
| `Pipes "break:msg"` | js/tasks/break-and-done-sounds.js (`spBreakAlertFx`) | `message, hm → message` | The break notification's message (js/tasks/break-message.js fills `${duration}`) |
| `Pipes "menu:project"` | js/projects/project-pages-ui.js (the project page's ⋯ menu) | `html, project → html` | Menu items drawn with the menu, after its first separator (named slot, FEA-07): js/settings/list-themes.js (Theme and background image…), then js/projects/project-cover.js (Add cover… / Change cover). Not in the "Complete project?" step |
| `Pipes "menu:task"` | js/tasks/interact.js (`drawMenu`, the task menu's main list) | `html, {id, via, tasks} → html` | Items at the top of the task menu (named slot, FEA-07); `via` is what opened it (`Interact.openMenu(id, x, y, panel, via)`): js/views/view-options.js adds "Complete as of an earlier time…" when `via` is `"complete"` (a right-click on the complete button) |
| `SOUNDS` / `Sound.play(kind, opts)` | js/tasks/reminders.js | `SOUNDS[kind] = opts → void` | Sounds by kind; `chime(opts)` plays `SOUNDS.chime` (js/tasks/break-and-done-sounds.js sets the rising-pitch chime) |
| `RenderPass` | js/core/core-state.js | `RenderPass.pass(fn)`, `.write(fn)`, `.outer(name, inner, a, b)`; slots `enter` / `leave` / `drop`, layers `body` / `side` / `row` / `counts` / `kb` | Render passes, the outermost part of each function that uses them (around every hook in it), filled in by js/core/render-perf.js (one owner). `pass`: `render`, `renderBody`, `renderSide`, `renderDrawer` run as one pass (`enter()`, then `leave()` in a `finally`; nested passes count depth), so `all()` and `counts()` scan once per pass. `write`: the task writers and workspace scopes (`saveTask`, `saveTaskSoon`, `persistTask`, `createTask`, `trashTask`, `restoreTask`, `purgeTask`, `applySnapshot`, `migrateIfNeeded`, `inAllWorkspaces`, `wsAllScope`) call `drop()` first and last (in a `finally`), so a write drops the pass memos even inside a pass. `outer(name, …)`: the layer `RenderPass[name](inner, a, b)` or `inner()`: `body` / `side` outside `renderBody`'s / `renderSide`'s pass (windowing, `withoutRender`'s first check), `row` around `rowHTML(t, opts as passed)` (light rows), `counts` (memo within a pass), `kb` after `kbMove` (a light row landed on becomes full). Throws pass through (no `try` but the `finally`s). Replaced 20 counted `window` overrides (batch 7) |
| `Hooks "render:guard"` / `"body:guard"` | js/core/ui-render.js (`render`) / ui-views.js (`renderBody`) | `fn(g) → false?` | Asked first: `false` skips the render (`render`'s `"render:end"` still runs); a guard that fails sets `g.error` and returns `false`, and the call throws it (before `"render:end"`) / the body render (before `withoutRender`'s check). js/projects/workspaces.js: inside `wsAllScope` the render waits for the scope's end, else the areas and the view filter are normalised first. Inside the render pass (`RenderPass`) |
| `Hooks "body:draw"` | js/core/ui-views.js (`renderBody`) | `fn({vb, html, meta}) → false?` | Asked when the body HTML is ready, instead of `vb.innerHTML = html`: a listener that returns `false` has drawn it itself (and `AFTER` / `AFTER_LAST` still run). js/settings/settings-page.js draws the Settings page this way, replacing only the sections whose HTML changed (`window.refreshSettings`) |
| `Hooks "render:end"` | js/core/ui-render.js (`render`) | `fn()` | Last thing every `render()` does, also when a guard skipped it (not when it threw): js/io/sign-in-import.js's w5b hook (workspace watch, plug-ins, background photos, the sandbox banner, the window title). A throw there is logged (before, it left `render`) |
| `Hooks "render:before"` / `"render:after"` | js/core/ui-base.js (`render`) | `fn()` | First and last thing a `render()` that no guard skipped does, also while the app is locked; inside the render pass (`RenderPass.pass`). js/i18n/languages.js: the language, locale, direction and week start follow the settings (a change calls `invalidateHeader()`), then a full switch translates the shell |
| `invalidateHeader()` | js/core/ui-render.js | call | Drops the header cache (`headKey`) so the next `renderBody` redraws the header; for state the header shows that its key does not cover (Reverse order, Mark all as read, AI on / off, the calendar bookmark's hash). Many older sites still write `headKey = null` directly (same effect) |
| `withoutRender(fn)` | js/core/ui-render.js | `fn() → value` | Runs `fn` with `renderBody` and `window.refreshSettings` doing nothing (calls dropped, not deferred; nested calls count depth; `render()` itself still runs its other parts). The outermost `renderBody` layer (`RenderPass.body`, js/core/render-perf.js's) and the base both check it, so neither runs. js/settings/settings-search.js builds its index this way (Settings rendered off-screen) |
| `window.refreshSettings()` | js/review/flows.js (relay), js/settings/settings-page.js (`Flows.refreshSettings`) | `() → void` | Re-renders Settings in place (only on a settings route) for `SETTINGS_SECTIONS` after async work; nothing inside `withoutRender`. Every redraw of the Settings page on screen (this one, `render()`, `renderBody()`) is targeted (a `"body:draw"` listener): each section (`data-sec`) whose HTML is the same as when it was last drawn keeps its DOM nodes, so their focus, caret, typed text, open pickers and file inputs stay as they are, and only the sections whose HTML changed are replaced (and a section with a control the user changed outside the form being typed into, which a whole-page redraw used to put back: a choice its handler refused, w13-wave-e W13E-05); the whole page is drawn again when the route, the frame (category list, heading, anything before the page) or the list of section ids changes, or the page on screen is not the one drawn last. `Flows.redraws` counts `{full, sections, kept}` (test/settings-redraw.smoke.js). Opening Settings → Sync with a sync server set went from 10 full redraws (130 section draws) to 1 full redraw and about 10 section replacements. Keyboard focus stays on the same control across the redraw (found again by id, else `data-k` / `name` / `data-act` / `data-act-change` / `data-v`; wave7-ui W7U-11). Called while handling the user's own event (a click, key, input, submit …) it draws at once, so the handler sees the result. Any other call (a promise, a timer, a script's load, a stream message) is batched: one redraw in the next animation frame, or after 100 ms where frames are paused (a hidden tab), however many calls arrived (opening Settings → Sync used to redraw about 80 times in a second). When that redraw runs while the user is still typing into a Settings field (input since its last `change` / `submit`, caret still in it or its form), the other sections are still updated, but the section holding that field keeps its old nodes and defers like `render()` does (`bodyDeferred`: the next render draws it) instead of redrawing under a half-filled form, and a redraw that would draw the whole page defers entirely; once the field is committed (Enter, Tab, leaving it) it draws. Only the user's own event counts, and only while it is being handled (`eventPhase` not `NONE`): WebKit still reports a finished event (a script's load, a keystroke) as `window.event` to the code a promise resumes after it, which wiped a half-typed passphrase (l-crypto LCS-02). Every Settings redraw, whatever started it, also keeps what is being typed: the text fields of the form the user is typing into (input since its last `change` / `submit`) get their typed values, caret and focus back in their new twins (same `data-form`, `data-act-change` / `data-do` / `data-v` / id / name), a new-passphrase field's strength meter is redrawn, and the typing mark moves to the twin; after a submit nothing is kept, so a form its handler redraws still clears. A choice in a Settings form that counts only once submitted (a `select`, box, radio or file input without `data-act-change`, inside a `form[data-form]`), or a file picker opened on the page, holds every redraw of that page not made while handling a user event (a `body:guard` listener; a script's load and the promise callbacks after it, timers and animation frames included) until the form is submitted or reset, the picker gives a file or is cancelled, or the route changes (wave5-data W5D-15). Every redraw of a Settings page keeps its empty file inputs: the old node takes the place of its new twin (same `data-act-change` / `data-do` / `data-v` / id / name, the new attributes copied), so a file given to an input after a redraw replaced it (a dropped file, a picker opened before lazy sections arrived) still reaches its change handler (g-notes GN-01) |
| `DRAWER_SECTIONS` | js/core/ui-base.js | `fn(task) → html` | Task drawer sections (after Relations) |
| `DRAWER_AFTER` | js/tasks/drawer.js | `fn(task, drawerEl)` | Runs in push order (= load order) at the end of `renderDrawer`, once `#drawer` is drawn, and also when there is no task (`renderDrawer` then closed the drawer; `task` is undefined): decorate the drawer (record button, New project…, previews, editor layout and `UX.drawerHooks`, comments, lunar repeat, checklist grips and item menus, the rich editor, Ask AI, the copilot). Inside the render pass. Replaced 12 `renderDrawer` wrappers |
| `DRAWER_BEFORE` | js/tasks/drawer.js | `fn(task)` | Runs before `renderDrawer` draws, **last pushed first** (as the wrappers it replaced: the later file was the outer one): js/notes/editor-core.js (a pending `?afeblock=` block opens the notes in the rich editor), then js/tasks/checklist.js (notes the open item menu and its focus; its `DRAWER_AFTER` entry reopens it) |
| `Hooks "drawer:open"` | js/tasks/drawer.js (`openDrawer`) | `fn(id)` | Before `openDrawer` sets `S.openId`; priorities keep the old wrapper order: js/tasks/checklist.js 10 (drop an empty new item of the task being left), js/projects/workspaces.js 20 (switch to the task's workspace), js/tasks/rich-text-editor.js 30 (notes mode preference) |
| `Hooks "drawer:close"` / `"drawer:closed"` | js/tasks/drawer.js (`closeDrawer`) | `fn(openId)` / `fn()` | First thing / last thing `closeDrawer` does: js/tasks/checklist.js drops an empty new item (the task is still open); js/tasks/editor-layout.js removes the in-row gap |
| `MD_LAYERS` | js/tasks/markdown-notes.js | `fn(src, inner) → html` | Layers of `notesMarkdownHTML` around its core renderer, **first pushed innermost** (as the wrappers they replaced); `inner(src)` renders with the layers below, and a layer may call it several times or call `notesMarkdownHTML` again for a nested block (that goes through every layer and the sanitiser). Inner to outer: js/tasks/notes-preview.js (pipe tables, attachment images), js/notes/editor-core.js (editor blocks: callouts, toggles, columns, math, mermaid, previews; inline decoration), js/notes/pages.js (`[[page:…]]` links). No try: a throw leaves `notesMarkdownHTML`. Pipes `"md:out"` then runs on what the layers made (below) |
| `Pipes "md:out"` | js/tasks/markdown-notes.js (`notesMarkdownHTML`) | `html → html` | The last thing `notesMarkdownHTML` does, outside every `MD_LAYERS` layer (so a nested `notesMarkdownHTML` call inside a layer goes through it too). `Pipes.SECURITY` stages only, in load order, each re-throwing (a throw leaves the call: nothing unsanitised comes out): js/security/sanitizer.js `scrubHTML` (scripts, frames, handlers, script URLs, styles and zero-click media), then js/security/client-hardening.js (no-referrer images, held images in a space, link targets checked by `TrellisSafe.url`). No other stage can run after or between them, none can be removed, and `notesMarkdownHTML` itself is read-only (js/security/sanitizer.js: a fixed, non-writable global), so it can't be swapped for a renderer that skips them (Pipes below; RTC-08). Replaced the two `notesMarkdownHTML` wrappers (batch 7; output byte for byte the same, XO-52 / XO-53) |
| `Pipes "md:src"` / `"md:html"` | js/tasks/markdown-notes.js (`notesMarkdownHTML`'s core) | `src → src` / `html → html` | Run on every core render (inside every layer, so once per chunk a layer renders): the source before marked / the fallback (js/tasks/rich-notes.js: `attachment:` links to their data), the HTML after the links and inputs pass (js/views/view-options.js: loose `[ ]` / `[x]` boxes) |
| `MD_FALLBACK` | js/tasks/markdown-notes.js | `MD_FALLBACK.set(fn(src) → html)` | Replaces the built-in fallback renderer (`mdFallback`, used when marked / DOMPurify did not load, and by comments): js/notes/editor-core.js sets the full block parser |
| `Pipes "tags:all"` / `"contexts:all"` | js/core/core-projects.js (`allTags(opts)` / `allContexts(opts)`) | `list, opts → list` | The sorted tag / context lists (js/projects/dropped-tags.js leaves dropped ones out unless `opts.withDropped`) |
| `Pipes "areas:filter"` | js/core/ui-sidebar.js (`areaFiltered`) | `{areaId: "in" \| "out"} → same` | The area filter `areaFiltered` applies (a copy; `S.ui.areaFilter` itself is not changed): js/projects/nested-areas.js gives the folders inside a filtered folder the same setting. js/views/planner.js's `withFilter` adds an outermost Layers `"areaFiltered"` layer for the length of a render (view filters on top) and removes it after |
| `Pipes "project:new"` | js/core/core-projects.js (`createProject`) | `fields → fields` | First thing `createProject` does (js/projects/project-completion.js: `autoComplete` for new projects). Not a `Store.intercept`: that would also see projects that arrive by sync, import or restore |
| `Pipes "task:patch"` | js/core/core-tasks.js (`updateTask`) | `patch, task, opts → patch` | Once the task is found, before the patch is applied (js/tasks/default-times.js: default times on dates set without one, unless `opts.by` names someone else). Not a `Store.intercept`: it needs the patch and the task before the change |
| `QA_LAYERS` / `parseQuickBelow(fn, text)` | js/core/ui-base.js (`parseQuick`) | `fn(text, inner) → parsed` | Layers of `parseQuick` around its core (`qaParse`: js/core/parse.js `QuickAdd.parse` and the Estimates switch), **first pushed innermost** (as the wrappers they replaced); `inner(text)` parses with the layers below, and a layer may call it several times. Inner to outer: js/views/view-options.js (estimate tokens stay in the title while Estimates is off), js/tasks/quick-add-tokens.js (switched-off token kinds and kept-literal ranges stay text; it parses with `parseQuickBelow(itsLayer, text)`, the layers pushed before it, which its highlight overlay and `UX.parseFull` use outside a parse too), js/tasks/quick-add.js (Todoist `#Inbox` / `/Section`). No try: a throw leaves `parseQuick`. Not `QuickAdd.on(…)`: `QuickAdd` is js/core/parse.js's pure parser, which the server vendors |
| `Pipes "quickadd:fields"` | js/core/ui-quickadd.js (`fieldsFromParsed`) | `fields, parsed, defaults → fields` | Last thing `fieldsFromParsed` does (quick add, batch add, templates, flows, Taskwarrior `modify`): js/tasks/time-tracking.js (`1h/2h`: time spent today), js/tasks/quick-add.js (Todoist `* ` titles: can't be completed), js/tasks/default-times.js (default times on typed start / planned dates) |
| `Pipes "quickadd:chips"` | js/core/ui-quickadd.js (`previewChips`) | `parsed → parsed` | The parse a preview shows as chips (js/i18n/leftovers.js: chip labels in the UI language) |
| `Hooks "quickadd:submit"` / `"quickadd:submitted"`, `qaSubmitting` | js/core/main.js (`submitQuickAdd`) | `fn() → false?` / `fn(madeIds)` | Asked before the quick-add box's text is added: `false` keeps it from being added (js/tasks/add-bar.js: search mode adds the picked existing task instead). `qaSubmitting` is > 0 while the text is added (js/tasks/add-bar.js's Layers `"quickAdd"` layer applies the add bar's picked fields then; kept per call level by a try / finally). `"quickadd:submitted"` runs after the add, and after a veto, with the ids of the tasks made, in push order: js/tasks/quick-add-tokens.js (an emptied box drops its kept-literal ranges), js/tasks/quick-add-bar.js (the due date, reminder and repeat picked in the bar) |
| `Hooks "capture:open"` / `"capture:opened"` | js/core/ui-layout.js (`openCapture`) | `fn(text)` | First thing / last thing `openCapture` does: js/tasks/quick-add-tokens.js drops the capture box's kept-literal ranges; js/tasks/templates.js adds From template… |
| `DICTATION_TARGETS` | js/ai/speech-and-suggestions.js (`pxDictAppend`) | `{target, append(text)}` | Where dictated text goes when `DICT.target` names that target, before the built-in `qa` / `notes` targets (js/ai/ai-writer.js: `afa`, the meeting transcript). No try |
| `SEARCH_DIALECTS` / `searchQueryCore(q)` | js/tasks/cross-tool-extras.js (`compileSearchQuery`) | `fn(q, core) → compiled \| null` | Search dialects in push order: the first non-null result is the compiled search, else `core(q)` (`searchQueryCore`: js/core/parse.js's task filter dialects). js/notes/search.js claims every query it can plan: the query language for what needs it (parentheses, /regex/, `title:`, `in:` …), `core(rest)` (the query with its `in:` terms removed) for the rest; a query it cannot plan goes to `core`. No try: a throw leaves `compileSearchQuery` (callers catch) |
| `ROW_META` | js/core/ui-base.js | `fn(task) → html \| ""` | Chips in a task row's meta line |
| `Pipes "row:html"` | js/core/ui-rows.js (`rowHTML`) | `html, task, opts → html` | A task row's HTML, inside js/core/render-perf.js's windowing layer (`RenderPass.row`; a light row gets it when it is hydrated): js/tasks/task-names.js shows Markdown titles formatted |
| `Pipes "rows:nested"` | js/tasks/outline.js (`nestedRowsHTML`) | `tasks, opts → tasks` | The list before subtasks are nested under their parents (js/tasks/starred-top.js: starred tasks first) |
| `Pipes "tasks:sort"` | js/core/ui-filters.js (`sortTasks`) | `sorted, list, how → sorted` | A sorted list, for every key (`SORT_EXTRA` ones too) and for "default" (js/views/list-toolbar-tools.js: Reverse order) |
| `Pipes "toolbar:html"` | js/core/ui-filters.js (`listToolbarHTML`) | `html, view → html` | The list toolbar (js/views/list-toolbar-tools.js: the Reverse order button) |
| `Pipes "forecast"` | js/tasks/planning.js (`forecastData`) | `{T, end, day(d), past} → same` | The Forecast data (js/projects/tags.js: the forecast tag adds tasks to today's planned items) |
| `Pipes "cal:title"` | js/calendar/calendar.js (`calTitle`) | `null → title \| null` | Run first: a stage that returns a title replaces the calendar's own (js/calendar/year-view.js: the year mode) |
| `TRELLIS_CALENDAR_OVERLAYS` | js/integrations/google-connectors.js | `fn(lo, hi) → [event]` | Read-only calendar event sources (`window.TRELLIS_CALENDAR_OVERLAYS`, defined once there): `registerCalendarOverlay(fn)` adds one, js/calendar/subscriptions.js adds and removes its own in place, js/platform/platform-ics.js adds the desktop feeds. Read on every call, so a test may assign a new array |
| `Pipes "cal:events"` | js/tasks/cross-tool-extras.js (`listCalEvents(lo, hi, opts)`) | `list, lo, hi, opts → list` | The read-only events once the overlays are read and de-duplicated, in push order: js/calendar/external-calendars.js (hidden calendars, calendar keys and colours, Show in Areas, which is skipped while `calCapDepth` > 0), js/calendar/subscription-visibility.js (`opts.lists`, set by `calEventsTodayHTML` / `calEventsDayHTML`: feeds hidden from Today and Upcoming) |
| `Pipes "px:events"` | js/integrations/google-connectors.js (`pxAllEvents`) | `list → list` | The events of the Google Calendar overlay view (js/calendar/external-calendars.js, as for `"cal:events"`) |
| `Pipes "gcal:raw"` | js/integrations/google-connectors.js (`pxNormEvents`) | `apiEvents → apiEvents` | Google Calendar API events before they are normalised (js/calendar/two-way-sync.js leaves out the events it wrote) |
| `Pipes "cal:cap"`, `calCapDepth` | js/calendar/calendar.js (`calCapHTML`) | `null, d, by, flow → html \| null` | Run first: a chip a stage returns replaces the base capacity chip (js/calendar/subscriptions.js: calendar events take time from the day). `calCapDepth` is > 0 for the whole call, the stage included (try / finally), so js/calendar/external-calendars.js keeps the events the Area filter hides |
| `Pipes "cal:items"` | js/calendar/calendar.js (`calItems`) | `items, lo, hi → items` | The calendar's task items (js/tasks/time-zones.js: in each task's time zone) |
| `Hooks "event:toTask"` | js/views/view-options.js (`window.eventToTask`) | `fn({event, task})` | After `window.eventToTask(e)` made a task (js/calendar/external-calendars.js: the calendar's name in the notes). The calendar view's Make task button calls the inner function without the hook, as before (its ACT wrapper adds the name) |
| `Pipes "reminders:claim"` / `"reminders:times"` | js/tasks/reminders.js (`activeReminderTimes`) | `null, t → list \| null` / `list, t → list` | Claims run first, by priority (the outermost guard first; a stage passes an earlier claim on): a list one returns replaces the task's own reminder times. js/projects/workspace-isolation.js (-20: the sandbox, an isolated workspace that is not open), js/tasks/reminder-switches.js (-10: reminders switched off). Then `"reminders:times"`, claimed or not, in push order: js/tasks/time-zones.js (in the task's zone), js/tasks/date-only-reminders.js (start / due dates without a time; added after a claim too, as before). In the sandbox `checkRemindersNow` (and so `checkReminders` and the start-up timers) does nothing (`Sandbox.active`) |
| `Pipes "lunar:label"` | js/calendar/lunar-festivals.js (`window.w7dLunarOf`) | `label, d → label` | A day's lunar label (js/settings/date-display.js: outside a Chinese UI, the day as a number and the tooltip spelled out) |
| `Hooks "tracking:start"` / `"tracking:after"` | js/tasks/time-tracking.js (`window.spStart` / `window.spStop`) | `fn({kind, id, opts, before}) → false?` / same | Asked before a start that another file asks for (the functions inside time-tracking.js call each other directly and skip both, as they skipped the old window wrappers): `false` stops it. js/tasks/tracking-presence.js notes the other devices' timers first; js/views/focus-page.js (prio 10) stops it while Time tracking is off (a failed toast still stops it). `"tracking:after"` runs after every start or stop, a stopped start too, in push order (`before`: the start time before the call, 0 when idle): taking over the other device's time (js/tasks/tracking-presence.js), a presence check (js/tasks/tracking-presence-sooner.js), the live presence push (js/sync/live-push.js). Replaced 6 counted and 1 uncounted wrappers |
| `Hooks "pomo:finish"` / `"pomo:finished"` | js/views/views.js (`pomoFinish`) | `fn({skipped})` | First / last thing ending a focus or break phase does (`pomoFinishNow` is the phase change; a throw there skips `"pomo:finished"`): js/tasks/pomodoro-options.js notes the phase, then turns off the automatic break or starts the next session, and redraws Focus |
| `ATTACHMENT_STORES` | js/tasks/drawer.js | `{id, src?(a) → url \| undefined, attach?(owner, files, kind, inner) → Promise}` | Where an attachment's bytes live, **last pushed first**: `window.attSrc(a)` (js/views/view-options.js) takes the first `src` that returns a value, else the file inside the record, its link or the asset store (`/_blob/<id>`); `window.localAttach(owner, files, kind)` runs each `attach` around the stores pushed before it (`inner(owner, files, kind)`), the inline store (files up to 5 MB inside the record) innermost. js/tasks/attachments-server.js (sync-server files; `attach` uploads new large files after the others) before js/tasks/attachments-large.js (files over 5 MB on this device; `attach` hands the small files on first). `uploadFiles(t, files)` (js/tasks/drawer.js) uses the claude.ai asset store (`uploadAssets`) when there is one, else `window.localAttach`. Neither reader catches a throw, as before |
| `TASK_MENU` | js/tasks/outline.js | `{html(task, mb) → html, run(cm, v, ids) → true}` | The task context menu (js/tasks/interact.js): `html` adds items after the subtask / repeat ones in push order (it runs for a deleted task too); an entry pushed by a Lazy group's file also carries `at` (a number above 0, its own: agendas 10, merge 20, approvals 30) and re-sorts the list by `at` after its push, so lazy items keep one order whichever group loads first (start-up entries have no `at` and stay first, in push order); an action goes to `run` **last pushed first**, then to the subtask / repeat actions; a `run` that returns true handled it (a throw is logged and also ends the search). Add above / below, pin and note, plug-in commands |
| `BUCKET_MENU` | js/core/ui-base.js | `fn(R, view, bucket) → html` | A kanban column's menu (js/projects/project-pages.js), in push order: filter buckets (js/projects/kanban-filter-buckets.js), column colours (js/projects/database.js) |
| `TYPING_TARGETS` | js/core/ui-render.js | `fn(el, activeElement) → true` | `typingIn(el)` is true for a focused text field or contenteditable inside `el`, else when any entry says so (push order): the block editor and its pop-ups, and the drawer's rich-text toolbar (js/notes/editor-core.js) |
| `Hooks "linkpicker:open"` | js/tasks/drawer.js (`linkTaskPicker`) | `fn(textarea)` | Last thing the Link a task dialog does (js/notes/pages.js lists pages too) |
| `SETTINGS_SECTIONS` | js/core/ui-base.js | `{id, title(), html()}` | Settings sections (rendered by js/settings/settings-page.js) |
| `HELP_SECTIONS` | js/core/ui-base.js | `fn()` | Runs in push order after `helpModal` (js/core/main.js) opens the keyboard sheet, whatever the preset: add sections to it (custom keys, the wave-6 keys, the quick-tour button) |
| `SETTINGS_CATEGORY_OF` | js/review/flows.js (`SEC_CAT`) | `SETTINGS_CATEGORY_OF[id] = category` | The Settings category a section shows under |
| `CHOICES`, `Choices.add(def)` | js/core/ui-base.js (registry); js/settings/choices.js (`Choices`, lazy) | `{id, area, key \| lp \| link, label(), help()?, options: [{value, label(), tools}], def, type?, min?, max?, shared?, own? (personal on shared tasks too, C68), get?(), apply?(v), lazy? (a Lazy group id: a Features row)}` | Rows of Settings → Choose how Trellis works ("Choose how Trellis works" in section 6.17). Push at start-up or call `Choices.add` once the file is loaded (`lzJS("settings/choices")`) |
| `SettingsFile.allow` | js/core/ui-base.js (`SettingsFile`; used by js/io/settings-file.js) | `SettingsFile.allow(key, shape, {device?, label?}) → bool` | Adds a key to Export / Import settings ("Settings file", feature io): an `S.settings` key, or with `device: true` a per-device `lpGet` key; `shape` is a `SafeJSON.check` shape (plus optional `test(v) → bool`, and `def`: a device key's value when unset) and is the import schema; `label()` names it in the import preview (else its Settings label, else the key). Returns false, and adds nothing, for a malformed name or one that looks like a secret (`SF_DENY`: token, secret, password, API key, OAuth, credential, PIN, vault, phrase, recovery, e2e, webhook, subscription, cookie, session); library keys (tasks, areas, people, filters, workspaces, logs, …) are never written whoever registers them. Call it at load, from the module that owns the key; the lazy file reads the list each time |
| `PALETTE_PROVIDERS` | js/core/ui-base.js | `fn() → [{group, label (string or fn; a throw hides it), hint?, run}]`, may carry `{order}` | Command palette entries, read each time the palette lists them (js/plane/plane.js `palAll`). Order 0: the fixed entries, in load order; 1 settings search (only while the palette is open), 2 plug-in commands, 3 saved searches |
| `PAL_EXTRA` | js/core/ui-base.js | read-only | A frozen array: the providers' entries concatenated in order (`window.PAL_EXTRA`, an accessor on `globalThis`; assigning to it throws in strict code) |
| `COMPLETE_HOOKS` | js/core/core-projects.js | `fn(task, next)` | Inside the completion (`completeTaskCore`), once the task is done: in push order, each in its own `try` |
| `Hooks "task:beforeComplete"` | js/core/core-tasks.js (`completeTask`) | `fn({id, opts, result}) → false?` | Asked first, by priority (the old wrapper chain, outermost first); `false` stops the completion and `completeTask` returns `c.result`. js/tasks/repeat-modes.js (-30: an in-place repeat moves its dates, sets `c.result` to the task and stops the others), js/tasks/quick-add.js (-20: a task that can't be completed), js/tasks/completion-and-my-day.js (-10: with Complete subtasks on, completes the open subtasks first through `completeTaskNow`, the chain below the guards, so a subtask skips both guards above, as before). Each of the three catches its own throw, logs it and stops the completion (before, the throw left `completeTask`) |
| `Hooks "task:complete"` / `"task:completed"`, `completeTaskNow` | js/core/core-tasks.js | `fn({id, opts, after, result})` | `completeTaskNow(id, opts)` (what the guards' own completions call) runs `"task:complete"`, `completeTaskCore` (the completion), `"task:completed"` (skipped on a throw), then the fns in `c.after` (last pushed first, in a `finally`, not caught). js/tasks/repeat-options.js (-10: a copy whose successor exists completes with its repeat set aside, put back in `c.after`), js/integrations/connectors.js (notes the task was open; after: offers to close the Jira issue) |
| `Hooks "task:reopened"` | js/core/core-tasks.js (`reopenTask`) | `fn({id})` | Last thing a reopen does (js/integrations/obsidian-vault.js writes the checkbox back) |
| `Hooks "task:beforeTrash"` | js/core/core-tasks.js (`trashTask`) | `fn({id, opts}) → false?` | First thing `trashTask` does, inside `RenderPass.write`: `false` keeps the task (js/tasks/delete-confirm-setting.js: a delete key asks twice; a failed toast still keeps it) |
| `Hooks "project:complete"` / `"project:completed"` | js/core/core-projects.js (`completeProject`) | `fn({pid})` | First / last thing `completeProject` does, also for a missing project (js/tasks/planning.js: a repeating project's tasks are copied first, the next project made after) |
| `DROP_TARGETS` | js/core/ui-base.js | `{routes, drop(ts, route) → bool}` | Tasks dropped on a sidebar list (`window.dropOnStatus`, js/projects/project-menu.js), **last pushed first**, before the status lists (`STATUS_DROP`): My Day / Important (js/tasks/sidebar-drops.js), Today / Tomorrow / Upcoming / Calendar (js/tasks/drag-to-lists.js). Add the route to `STATUS_DROP` too, so the sidebar accepts the drop |
| `NEXT_ACTION_SKIP` | js/core/ui-base.js | `fn(project) → true` | No "What's the next action?" prompt (`nextActionPrompt`, js/review/flows.js) when one says so, **last pushed first**, no `try`: fed by an integration (js/review/next-action-fed.js, counts `W6D.skippedPrompt`), a single-action list (js/projects/single-action-lists.js) |
| `URL_ACTIONS` | js/core/ui-base.js | `{action, run(params) → bool}` | `trellis://` actions run by `window.trellisUrlAction` (js/core/url-scheme.js) before the built-in ones, **last pushed first**: `paste` (js/projects/single-action-lists.js). An action runs only once the gate in js/core/url-scheme.js knows it and its parameters (`ACTIONS` there); `paste` creates tasks, so it needs the URL token or a link provider's token like `add` |
| `MODAL_AFTER` / `Pipes "modal:html"` | js/core/ui-base.js; js/core/main.js (`openModal`) | `fn(html)` / `html → html` | `"modal:html"` runs first on the dialog's HTML (js/projects/project-views.js adds Calendar to the views list); `MODAL_AFTER` runs in push order once the dialog is shown and focused, with that HTML: js/projects/project-completion.js (Complete when completing the last action), js/projects/project-views.js (the filter builder), js/projects/tags.js (area tags, the workspace move), js/projects/single-action-lists.js (its box goes before project-completion's, so it must stay later). Replaced 3 counted and 1 uncounted `openModal` wrappers |
| `Hooks "route:change"` / `"route:changed"` | js/core/main.js (`go`) | `fn({from, to})` | First / last thing `go(route)` does (the hash-change listener does not call `go`). `"route:change"` by priority, as the old wrapper chain (outermost first): js/tasks/multi-select.js (-20: drops the selection on another route), js/tasks/select-mode.js (-10: ends select mode), js/core/render-while-focused.js (0: blurs a field in the list). `"route:changed"`, skipped on a throw: js/tasks/multi-select.js notes the route. js/tasks/cross-tool-extras.js (-1000, registered once every script has run, as the outermost `go` wrapper it replaced was: the default project view, before the others) |
| `Hooks "toast:show"` | js/core/core-projects.js (`toast`) | `fn({msg, undo, keep}) → false?` | Asked first: `false` shows nothing (a guard that fails sets `c.error` and returns `false`, and `toast` throws it). js/projects/duplicate-with-subprojects.js (-1e9, ahead of the others): no toast while it duplicates a project with its sub-projects (the copies' own toasts; it swapped `toast` for a no-op before). Pipes `"toast:msg"` runs before it |
| `Hooks "save:failed"` | js/core/core-persist.js (`reportSaveError(e, where, quiet)`: a failed write; `saveErr` for the storage backend, and the write paths that used to swallow it) | `fn({where, quota, quiet, code})` | js/core/save-safety.js: the save-failure banner (not for `quiet` reports, whose caller shows its own state: automatic backups, space key upkeep, sync files and keys, the op log). The report carries a place and an error name or code, never content |
| `Pipes "toast:msg"` | js/core/core-projects.js (`toast`) | `msg → msg` | The first thing `toast` does, before every `"toast:show"` listener: js/security/redaction.js (a `Pipes.SECURITY` stage: secrets in a string message redacted; a throw leaves `toast`, nothing shown). Replaced its `toast` wrapper (batch 7) |
| `Pipes "dlog:msg"` | js/io/recovery-snapshots.js (`dlog`, `window.dlog`) | `msg → msg` | Every debug-log entry: `window.dlog`, the file's own entries (window errors, unhandled rejections, console errors and warnings, views opened, snapshots) and `recoverySnapshots.log` (js/views/view-options.js): js/security/redaction.js (`Pipes.SECURITY`: `String(msg)` redacted; a throw leaves the call and nothing is written; the file's window error / rejection listeners catch it). The file's own calls skip the pipe while the log is off; `window.dlog` runs it always. `window.dlog` is read-only and fixed (it can't be swapped for one that skips the pipe). Replaced its `dlog` wrapper (batch 7); widened to every entry since (XO-54) |
| `Hooks "settings:saved"` | js/core/core-tasks.js (`saveSettings`) | `fn()` | After `saveSettings()` has written (not for other settings writes): js/platform/web-push-settings.js re-sends the push preferences 1.5 s later |
| `PLUGIN_BOOT` | js/core/ui-base.js | code string | Code each plug-in frame runs before the plug-in's own, joined by `\n` in push order (js/integrations/plugins.js): the wider API (js/integrations/plugins-api.js), folders and perspective rules, commands, the object model, Taskwarrior hooks |
| `SOURCE_LABELS` | js/core/ui-base.js | `fn() → {type: label}` | Issue-source labels in Settings → Integrations → Add source, merged over the built-in ones in push order (js/integrations/task-sources-run.js): Gitea / Redmine, then Jira, OpenProject, Azure DevOps, Linear and the wave-12 trackers. No `try` |
| `Sandbox` | js/core/core-persist.js | `Sandbox.active`, `Sandbox.useStore(store) → previous` | The sample-data sandbox's flag (`W5BUI.sandbox` reads and sets it): while it is on, `syncNow` is refused (js/core/sandbox.js's `"sync:before"` listener), no recovery snapshot is taken (js/io/recovery-snapshots.js checks it in the snapshot taker, so `window.recoverySnapshot`, `recoverySnapshots.take` / js/views/view-options.js's copy and the file's own actions all return null; the Manual snapshot button shows `mg.recSandbox`) and no reminder or digest fires (js/tasks/reminders.js checks it in `checkRemindersNow`, which js/core/main.js's start-up timers and `checkReminders` both reach; reminder times are claimed empty by js/projects/workspace-isolation.js). `useStore` swaps the storage backend (the sandbox's no-op) |
| `SWEEP_HOOKS` | js/core/core-projects.js | `fn()` | The hourly sweep and the one after load (run inside `inAllWorkspaces`) |
| `Hooks "task:save"` / `"task:saved"`, `saveTaskBase` | js/core/core-tasks.js (`saveTask`) | `fn({t})` | Before / after `saveTask` writes (`"task:saved"` is skipped when the write threw). `"task:save"` by priority: js/tasks/comments.js (-10: mentions and voice notes stamped on the new comment), js/plane/plane.js (the state follows the status). `"task:saved"` in push order: js/sync/sync-settings.js (auto sync 30 s after edits), js/calendar/two-way-sync.js (calendar sync after an edit). `saveTaskBase(t)` is the write alone (js/plane/plane.js's own writes use it, as they used the function they held). Other task writes (`persistTask`, `Store.put`) do not run them. Inside `RenderPass.write` |
| `UNDO_WRAP` | js/core/core-projects.js | `fn(undo) → undo` | Wraps a toast's Undo action (js/taskwarrior/undo.js ties it to its journal) |
| `BULK_EXTRA` | js/core/main.js | `fn() → html` | Bulk bar extras, before Done in the normal bar |
| `BULK_AFTER` | js/core/main.js | `fn(bulkbarEl)` | Runs in push order once `renderBulkBar` has filled `#bulkbar`, whatever it drew (the bar, the Trash bar, nothing): js/views/view-options.js (Done on History, New project / area destinations), js/tasks/select-mode.js (select-mode bar and buttons) |
| `SYNC_PROVIDERS` | js/sync/sync.js (`TrellisSync.providers`) | provider object | Sync destinations |
| `SYNC_HOOKS.start` | js/sync/sync.js | `fn()` | First thing a `syncNow` that `"sync:before"` allowed does (js/sync/live-upload.js) |
| `Hooks "sync:before"` / `"sync:after"` | js/sync/sync.js (`syncNow`) | `fn({providerId, result}) → false?` / same | Asked first: `false` refuses the sync and `syncNow` returns `c.result` (js/core/sandbox.js: a rejected promise `{code: "sandbox"}` while `Sandbox.active`; a throw there still refuses). `"sync:after"` runs with the result (a promise), also after a refusal, not when `syncNow` threw: js/sync/live-push.js notes when its own syncs end and their stats |
| `Hooks "syncEnc:switched"` | js/sync/sync.js (`SyncEnc`, Keyring `onSwitch`) | `fn({salt, gen, via})` | The write key changed without a passphrase change on this device: `via` `"follow"` (it opened data under a newer key generation, package l-crypto) or `"upgrade"` (its PBKDF2 key moved to Argon2id). Meta `deltaSnap` is set first (the next sync seals the whole snapshot again). js/sync/devices.js marks `w5dServer.rekey` with `rekeyKeep: true`: the next sync re-registers this device's credential without removing the others. A rotation here (`SyncEnc.rotate`) does not emit it |
| `Hooks "snapshot:apply"` / `"snapshot:applied"` | js/sync/sync.js (`applySnapshot`) | `fn(c = {snapshot, base, after, ok, result}) → false?` / `fn(c)` | Asked first: `false` applies nothing and returns `c.result` (or throws `c.error`, set by a guard that failed: js/projects/workspace-isolation.js sets it on any throw, as when it was the outermost wrapper); a listener may replace `c.snapshot` / `c.base` and push fns onto `c.after`. Then the apply ("remote" writes), `"snapshot:applied"` (skipped on a throw: js/projects/workspaces.js normalises), then `c.after`, last pushed first, in a `finally` (`c.ok` once the apply went through). js/projects/workspace-isolation.js: the sandbox applies nothing; an isolated workspace takes only its own part, written into it, then its areas and own settings (in `c.after`); the shared workspaces leave the isolated ones alone. Both drop the merge base, as before. Inside `RenderPass.write` |
| `GX.SOURCES` | js/integrations/sources.js | `GX.SOURCES[id] = source` | Issue and task sources (feature [integrations](#feature-integrations)) |
| `ProjectUI.VIEW_FILTERS`, `ProjectUI.VIEW_KINDS_EXT`, `ProjectUI.HEAD_EXTRAS`, `window.PROJECT_VIEW_EXT` | js/projects/project-pages.js | see [projects](#feature-projects) | Project / saved-filter views: filters, extra layouts, header extras |
| `PROP_TYPES`, `AFDB.pmExtras` | js/projects/database.js | see [projects](#feature-projects) | Property types, property-manager extras |
| `AFE.registerBlock` / `registerPreview` / `registerKey` / `registerBlockLink` / `registerBlockMenu` / `registerLive` | js/notes/editor-core.js | see [notes](#feature-notes) | The block editor |
| `AFP.moreItems`, `AFP.pageExtras`, `AFP.headExtras`, `AFP.importers` | js/notes/pages.js | see [notes](#feature-notes) | Document pages |
| `UX.drawerHooks` | js/settings/list-themes.js | `fn()` | After every task-editor render, run by js/tasks/editor-layout.js's `DRAWER_AFTER` entry (after its layout decoration, before the in-row placement), so a late file (js/settings/look-presets.js) still runs at that place |
| `Engine.RELATIONS` | js/core/engine.js | `{inverse, label}` | Task relation kinds |
| `Hooks` | js/core/ui-base.js | `Hooks.on(name, fn(payload) → false?, prio)` | Lifecycle events; `Hooks.ask` lets a listener veto (below) |
| `Pipes` | js/core/ui-base.js | `Pipes.add(name, fn(value, ...ctx) → value, prio)` | Value transforms; `Pipes.SECURITY` stages run last and are locked (below) |
| `Layers` | js/core/ui-base.js | `Layers.add(name, fn(args, inner, self) → value)` | Wrap a function at a point its owner declared (below) |

Registries are plain arrays. An entry may carry `{order}` (a number, default 0); a reader that honours it walks
`regOrdered(list)` (js/core/ui-base.js): by `order`, then push order, so a file that loads late can still place its entry
earlier. Readers run every entry in its own `try` and log a throw (`console.error`), as `AFTER` does, unless the table says
otherwise.

Two primitives (js/core/ui-base.js, restructure step 5) carry what a registry cannot:

- `Hooks.on(name, fn, prio = 0)` → `off()`; `Hooks.emit(name, payload)` runs the listeners; `Hooks.ask(name, payload)` runs
  them until one returns `false` (a veto: `ask` returns `false`, later listeners do not run), else returns `true`. For
  lifecycle events ("drawer:open", "task:beforeComplete", …).
- `Pipes.add(name, fn, prio = 0)` → `off()`; `Pipes.run(name, value, ...ctx)` passes `value` through every stage
  (`fn(value, ...ctx)` returns the new value). For value transforms (text, HTML, lists). `Pipes.SECURITY` (1000) stages
  always run last: any other priority is capped at 999.
- `Pipes.SECURITY` stages are locked. `Pipes.add` never adds one (with `Pipes.SECURITY` it throws). Each of
  js/security/redaction.js, sanitizer.js and client-hardening.js calls `Pipes.claimSecurity()` as the first statement of
  its function, before it reads any other global, and keeps the capability `{add(key, fn), seal()}` in a local. A claim
  succeeds once per file, only while that file is the running `<script src>` (read through the
  `Document.prototype.currentScript` and `HTMLScriptElement.prototype.src` getters as they were when ui-base.js loaded)
  and only from ui-base.js's own origin and folder (its src minus `js/core/ui-base.js`, so file://, tauri://, https and
  sub-folder hosting work; another origin or folder, or a renamed file, gets no claim). Code a security file calls while
  it runs (a getter, an ACT entry) or a microtask right after it can't claim again, since the file already did. `Pipes` is
  a fixed data property of `globalThis` (not writable, not configurable), so that first lookup can't hit a getter.
  Stages can't be removed. client-hardening.js seals at its end (`seal()`, in a `finally`), DOMContentLoaded otherwise:
  after that no claim or add works (`Pipes.sealed`). The seal checks that every expected stage came in, in order:
  `"toast:msg"` and `"dlog:msg"` from redaction.js, `"md:out"` from sanitizer.js then client-hardening.js
  (`Pipes.securityOk`). Until then, and for good if one is missing at the seal, the guarded pipes fail closed:
  `"md:out"` returns the HTML's text, escaped, in a `<p>`; `"toast:msg"` (strings) and `"dlog:msg"` get a built-in
  redaction of key-shaped tokens; the other stages of that pipe do not run. A missing stage also shows a banner
  (`#sec-broken`, role alert, in the page's language: `sec.brokenNotes` when `"md:out"` fell back, `sec.brokenMsgs` when
  `"toast:msg"` / `"dlog:msg"` did, then `sec.brokenFix`; `data-missing` lists the pipes). Limit: a script that runs
  before ui-base.js can replace the DOM getters it captures and so claim a file's stages; code loaded that early already
  controls the page, so this is out of scope. The sanitiser's DOM safety net starts without js/security/redaction.js too. The stages
  and listeners live in a closure (no global map), and `Hooks` / `Pipes` are frozen. Plug-ins run in
  `sandbox="allow-scripts"` frames without same origin (js/integrations/plugins.js) and can't reach `Pipes` at all;
  their `trellis.toast` goes through `toast` (redacted). `window.toast` stays writable (tests spy on it; the on-screen
  text is redacted again by js/security/redaction.js's observer). app/test/hooks-pipes.test.js HP-08 / HP-09 and
  redteam-client.smoke.js RTC-08 / RTC-09 pin this.

Both order their listeners like `Store.on`: by priority (lowest first), then registration order (= load order). A
listener or stage that throws is logged and the others still run (a throwing `Hooks.ask` listener is not a veto; a
throwing stage leaves the value unchanged), except a `Pipes.SECURITY` stage, whose throw leaves `run()` (a failed
sanitiser never lets the raw value through). app/test/hooks-pipes.test.js pins this.

- `Layers.run(name, base, args, self)` / `Layers.add(name, fn(args, inner, self) → value)` → `off()`: a point where a
  function's owner lets other files wrap it, for wrappers whose before / after parts, return value and throws must stay
  exactly as they were (a registry, Hook or Pipe would change the order, catch a throw or lose per-call state). The owner's
  function calls `Layers.run`; layers are first added innermost, so a file that loads later is the outer one, as with the
  wrappers they replaced; `inner(args)` runs the layers below and the base (once, several times or not at all), per call,
  so re-entrant. No try: a throw leaves the call. The map is in a closure and `Layers` is frozen (also a read-only
  `globalThis.Layers`, which js/core/engine.js, recur.js and time-tracking.js's `SP` use when it is there: in Node they
  run their plain functions). Only these names exist; calls inside the owner's file use the plain function, as they
  skipped the old window / property wrappers:

  | Name | Owner (function) | Layers, inner to outer |
  |---|---|---|
  | `"quickAdd"` | js/core/ui-base.js (`quickAdd`; `quickAddBase` without layers) | js/tasks/cross-tool-extras.js (the default project for a task without one), js/tasks/add-bar.js (while `qaSubmitting` > 0 the add bar's picked fields, note, repeat date and top position; default estimates and notes template for every new task) |
  | `"routeMeta"` | js/core/ui-base.js (`routeMeta`; `routeMetaBase`) | js/projects/project-views.js (note lists: quick add makes notes) |
  | `"filterState"` / `"activeFilterCount"` | js/core/ui-base.js (`filterStateBase`, `activeFilterCountBase`) | js/views/planner.js (the `vx-` scopes keep their own filters, with an assignee) |
  | `"areaFiltered"` | js/core/ui-base.js (`areaFilteredBase`) | js/views/planner.js `withFilter`: a layer for the length of one view render (the view's filters on top), removed after |
  | `"duplicateProject"` | js/core/core-projects.js (`duplicateProjectBase`) | js/projects/duplicate-with-subprojects.js (sub-projects copied too; the copies' own toasts quiet through a `"toast:show"` veto) |
  | `"sync:prepare"` | js/sync/sync.js (`_syncNowImpl`: args `[provider, providerId]`, base does nothing; awaited before a provider runs) | js/sync/devices.js (a device registers its own credential, or re-registers it after a key rotation, before a sync with the page's Trellis server) |
  | `"syncEnc.rotate"` | js/sync/sync.js (`SyncEnc.rotate`; `SyncEnc.rotateBase`) | js/sync/devices.js (re-registers this device's credential under the new key, removing the other devices, before it returns) |
  | `"renderAlerts"` | js/tasks/reminders.js (`renderAlertsBase`) | js/tasks/notification-history.js (each new alert noted first; its own `try`) |
  | `"engine:laterMap"` / `"engine:projectHasNextAction"` | js/core/engine.js (`Engine.laterMap` / `Engine.projectHasNextAction`) | js/core/render-perf.js (once per render pass) / js/projects/single-action-lists.js (a single-action list is never stalled) |
  | `"recur:occurrences"` | js/core/recur.js (`Recur.occurrences`) | js/tasks/repeat-options.js (skipped dates left out) |
  | `"sp:behindRoll"` | js/tasks/time-tracking.js (`SP.behindRoll`) | js/tasks/repeat-modes.js (by-date and in-place series stay where they are) |
  | `"zk:index"` / `"zk:write"` | js/notes/zettel.js (`ZK.index`; `ZK.createNote`, `setZk`, `setType`, `linkMention`, `addToBox`, `newRelated`) | js/core/render-perf.js (the index reused within one task; writes drop it, before and after) |
  | `"afp:write"` | js/notes/pages.js (`AFP.create`, `update`, `trash`, `restore`, `purge`, `move`, `duplicate`; not the returned `AppflowyPages` object) | js/core/render-perf.js (drops the slip-box index reuse, before and after) |
  | `"act:form:pj-project"` | js/projects/project-pages.js (`ACT["form:pj-project"]`) | js/tasks/planning.js (repeat), js/projects/project-completion.js (complete with the last action), js/projects/single-action-lists.js (single-action list) |
  | `"act:form:fx-ins"` | js/tasks/task-menu.js (`ACT["form:fx-ins"]`) | js/tasks/quick-add.js (lists without a project order keep the new task next to its reference) |
  | `"body:focus"` | js/views/views.js (`BODY.focus`) | js/views/focus-page.js (the companion card while a task is focused, a timer shows or a sound plays) |
  | `"filter:compile"` / `"filter:search"` | js/core/parse.js (`Filter.compile` / `Filter.search`) | js/views/filter-lists.js (section names in the context), js/tasks/planned-overdue.js (past planned dates as overdue); js/projects/database.js and js/taskwarrior/urgency.js still replace both later (outside these layers) |
  | `"afa:status"` / `"afa:askJSON"` | js/ai/ai-writer.js (`AFA.status` / `AFA.askJSON`, by `entryLayers`; its own calls use the plain functions) | js/ai/voice-capture.js (transcription available / offline Ramble) |
  | `"edg:setTool"`, `"edg:embed.html"` / `"edg:embed.render"` | js/whiteboard/edgeless.js (`R.setTool`; its keys call the plain function), js/whiteboard/edgeless-notes.js (`R.types.embed`) | js/whiteboard/edgeless-elements.js (the image tool) / js/whiteboard/edgeless-embeds.js (web embeds) |
  | `"plugin:command"`, `"plugin:projects.update"` | js/integrations/plugins.js, js/integrations/plugins-api.js (entries of the plug-in call table `OrgPlugins.API`) | js/integrations/plugin-commands.js (shortcuts registered after), js/integrations/plugin-objects.js (review fields) |
  | `"orgx:pluginTask"` | js/integrations/plugins.js (`OrgX.pluginTask`; none in Node) | js/integrations/plugin-objects.js (flags, repeat, rule) |
  | `"afdb:defaultGroup"`, `"afdb:pl:cycle.avail"` / `"afdb:pl:module.avail"` | js/plane/views.js (`AFDB.defaultGroup`; the cycle and module groupers) | js/plane/cycle-module-pages.js (cycle and module pages group by state) / js/plane/home-analytics.js (only where the project has the feature on) |
  | `"twu:propsOf"` | js/taskwarrior/urgency.js (`TWU.propsOf`) | js/taskwarrior/properties.js (global properties) |
  | `"settings:<id>.html"` | the file that adds the Settings section: js/calendar/subscriptions.js (`vx-ics`), js/integrations/planner-plan-bucket.js (`w6d-planner`), js/tasks/pomodoro-options.js (`tt-pomo`), js/views/logbook-and-badge.js (`vx-badge`) | js/calendar/subscription-visibility.js (show in Today and Upcoming), js/integrations/microsoft-planner.js (unassigned tasks), js/tasks/habits-and-focus.js (more sounds), js/tasks/badge-due-soon.js (Due soon days) |
  | `"sp:matchPanel"` | js/tasks/time-tracking.js (`SP.matchPanel`; none in Node) | js/views/boards.js (estimate, time spent, due range, backlog and parent-only rules) |
  | `"interact:openMenu"` | js/tasks/interact.js (`Interact.openMenu`; its own right-click and long-press call the plain function) | js/views/view-options.js (remembers the menu's task, New project in the project list) |
  | `"zk:search"` / `"zk:importFiles"` | js/notes/zettel.js (`ZK.search` / `ZK.importFiles`; the slip-box import calls the plain function) | js/notes/search.js (a non-empty query in the query language) / js/notes/citations.js (BibTeX files) |

  ACT and BODY entries are layered the same way, under the names `"act:<name>"` and `"body:<kind>"`: the file that sets
  `ACT[name]` / `BODY[kind]` (the last one to set it, when several do) calls `actLayers(name, …)` / `bodyLayers(kind, …)`
  (js/core/ui-base.js) right after, which turns the entry into `function () { return Layers.run("act:" + name, base,
  arguments, this); }` around the function it held. Every call then goes through the layers, the delegated `data-act` /
  `data-act-change` / `data-form` dispatch and direct `ACT.x(…)` / `BODY.x(m)` calls alike, as every call went through the
  wrappers they replaced. A file that wrapped the entry adds a layer at the same load position, so a later file is the
  outer layer (its before-part first, its after-part last); a layer that was added only when the entry existed keeps that
  test, and one that was added after start-up (`afterAllScripts`, a lazily loaded file) is still added then, outside
  every earlier one. A layer receives the call's arguments and `this` (`self`) and returns what the entry returns: where
  a wrapper passed fewer or other arguments to the function it replaced, the layer passes the same to `inner`. No file
  sets a layered entry again after its owner declared it (the layers would then wrap the new function: the old wrappers
  were dropped by such a replacement), and an entry that is never set is never layered. `entryLayers(obj, prefix)(key, …)`
  does the same for any object's methods (`actLayers` / `bodyLayers` are it for ACT and BODY). js/projects/tags.js's
  `"forecast"` stage returns a new forecast instead of patching `day` on the one it is handed. Owners and layers, inner to
  outer:

  | Entry | Owner | Layers, inner to outer |
  |---|---|---|
  | `ACT["tc-mode"]`, `["tc-day"]` | js/calendar/calendar.js | js/views/view-options.js (the hash follows: `calSyncHash`), js/calendar/bookmark-hash.js (a fresh calendar bookmark stops being restored; only when the page opened on one) |
  | `ACT["tc-nav"]` | js/calendar/calendar.js | js/views/view-options.js, js/calendar/year-view.js (year mode moves by a year), js/calendar/bookmark-hash.js |
  | `ACT["tt-yday"]` | js/calendar/year-view.js | js/calendar/bookmark-hash.js |
  | `ACT["form:afa-chat"]` | js/ai/chat.js (replaces js/ai/ai-writer.js's) | js/ai/chat.js's AI builder entry points (with "Make changes" on, the question goes to `AIB.send` instead) |
  | `ACT.nav` | js/core/main.js | js/calendar/bookmark-hash.js |
  | `ACT["up-days"]` | js/core/main.js | js/tasks/cross-tool-extras.js (drops the custom range; added after every script, as before) |
  | `BODY.calendar` | js/calendar/calendar.js | js/calendar/year-view.js (the year mode) |
  | `BODY.today` / `BODY.upcoming` | js/core/ui-base.js | js/tasks/cross-tool-extras.js (calendar events / the events toggle; Upcoming counts `S.ui.upcomingRev`), js/views/planner.js (the bar, the view's filters, the board layout) |
  | `BODY.search` | js/core/ui-base.js | js/views/view-options.js (matching projects, the Projects scope), js/views/filter-lists.js (comma-separated lists), js/projects/workspaces.js (the All workspaces toggle), js/notes/pages.js (matching pages), js/ai/ai-writer.js (the AI overview card), js/notes/search.js (the query language's plan, notes and the Save search tools) |
  | `ACT["new-project"]` | js/projects/project-pages.js | js/tasks/templates.js (From template…), js/tasks/planning.js (repeat fields), js/tasks/template-gallery.js (Template gallery) |
  | `ACT["edit-project"]` | js/projects/project-pages.js | js/tasks/planning.js (repeat fields), js/views/view-options.js (links and attachments) |
  | `ACT["new-area"]`, `["edit-area"]` | js/projects/project-pages.js | js/projects/nested-areas.js (the parent folder field) |
  | `ACT["pj-area-del"]` | js/projects/project-pages.js | js/projects/nested-areas.js (the parent folder field, then the sub-areas moved up a level) |
  | `ACT["form:pj-area"]` | js/projects/project-pages.js | js/projects/tags.js (the area's tags), js/projects/nested-areas.js (the parent folder) |
  | `ACT["tpl-pick"]` | js/tasks/templates.js | js/tasks/template-gallery.js |
  | `ACT["d-to-project"]` | js/views/view-options.js (replaces js/tasks/drawer.js's) | js/projects/project-from-task.js (Expand checked by default), js/projects/sidebar-nest-hover.js (where the default comes from) |
  | `BODY.project` | js/projects/project-pages.js | js/projects/project-views.js (the views bar, note lists, the calendar layout), js/projects/database.js (calendar settings), js/projects/project-cover.js (the cover) |
  | `BODY.savedfilter` | js/projects/project-pages.js | js/views/filter-lists.js (comma-separated lists), js/projects/perspectives.js (availability) |
  | `BODY["afp-page"]` | js/notes/pages.js | js/notes/zettel.js (slip-box head and panel), js/notes/templates-and-daily-ui.js (day bar, template panels, aliases), js/notes/citations.js (references) |
  | `ACT["afp-more"]` | js/notes/pages.js | js/io/pdf-export.js (Export as PDF) |
  | `ACT["w7d-uns-use"]` | js/settings/list-backgrounds.js | js/notes/pages.js (page covers; added once, also tried at DOMContentLoaded) |
  | `ACT["lp-pick"]` | js/tasks/drawer.js | js/notes/pages.js (page links) |
  | `BODY.trash` | js/views/views.js | js/notes/pages.js (the Pages tab) |
  | `BODY.zk`, `ACT["zk-import"]`, `["zk-import-files"]` | js/notes/zettel.js | js/notes/search.js (BODY.zk: Save search and saved-search chips), js/notes/citations.js (the import: BibTeX / CSL JSON files) |
  | `ACT["ox-ws-del"]` | js/projects/workspaces.js | js/notes/pages-store.js (pages moved with the workspace's records) |
  | `ACT["f-clear"]` | js/core/main.js | js/views/view-options.js (the search page's own filters too) |
  | `ACT["bulk-status"]`, `["bulk-project"]` | js/core/main.js | js/views/view-options.js (Done ↔ Archived keeping the completion time; New project / New area destinations) |
  | `ACT["bulk-trash"]`, `["trash-bulk-purge"]` | js/core/main.js | js/io/recovery-snapshots.js (a snapshot first) |
  | `ACT["trash-empty"]` | js/views/views.js | js/io/recovery-snapshots.js |
  | `ACT["bulk-export"]` | js/core/main.js | js/tasks/multi-select.js (a CSV file on the web page; the built-in path otherwise) |
  | `ACT.open`, `ACT["bulk-clear"]` | js/core/main.js | js/tasks/select-mode.js (select mode picks instead of opening; Clear leaves select mode) |
  | `ACT.twist` | js/core/main.js | js/views/view-options.js (folds remembered per device) |
  | `ACT["cmt-del"]` | js/tasks/drawer.js | js/tasks/comments.js (a voice comment's recording removed) |
  | `ACT["sp-play"]` | js/tasks/time-tracking.js | js/views/view-options.js (row play starts a Pomodoro) |
  | `ACT["sp-fd-save"]` | js/tasks/time-tracking-ui.js | js/views/reports.js (confetti) |
  | `ACT["sp-c-new"]`, `["sp-c-edit"]`, `["form:sp-c-save"]` | js/tasks/time-tracking.js | js/tasks/habit-calendar.js (habit sections) |
  | `ACT["tt-srep"]` | js/tasks/special-repeats.js | js/tasks/habits-and-focus.js (lunar months start today) |
  | `ACT["form:kp-subtask"]` | js/settings/key-presets.js | js/tasks/add-bar.js (default subtask estimate) |
  | `ACT["pj-complete"]` | js/projects/project-pages.js | js/projects/project-complete.js (open tasks moved first, then the summary) |
  | `BODY.inbox` | js/core/ui-base.js | js/plane/plane.js (snoozed items hidden), js/projects/inbox-sections.js (Inbox sections) |
  | `BODY.someday` | js/core/ui-base.js | js/views/view-options.js (Someday projects by section) |
  | `BODY.contexts` | js/review/flows.js | js/views/view-options.js (the contexts browser) |
  | `BODY.templates` | js/tasks/templates.js | js/tasks/template-gallery.js, js/tasks/template-gallery-categories.js (the gallery, then its categorised version) |
  | `BODY.forecast` | js/tasks/planning.js | js/tasks/due-soon.js (Due soon) |
  | `BODY.progress` / `BODY.worklog` | js/views/views.js / js/tasks/time-tracking-ui.js | js/views/reports.js (metrics / week and month ranges) |
  | `BODY.habits` | js/tasks/time-tracking.js | js/tasks/habit-calendar.js (sections, Calendar buttons), js/tasks/habits-and-focus.js (archived habits) |
  | `BODY["tt-focus"]` | js/tasks/focus-stats.js | js/tasks/habits-and-focus.js (Add focus record) |
  | `BODY.boards`, `BODY["sp-board"]` | js/tasks/time-tracking.js | js/views/boards.js (list layout, panel rules) |
  | `ACT["ux-theme"]`, `["ux-bg-set"]`, `["ux-bg-upload"]` | js/settings/list-themes.js | js/tasks/rich-notes.js (photo sync notes; an upload shared when sync is on), js/settings/list-backgrounds.js (the Unsplash panel, again once a returned promise settles) |
  | `ACT["ux-img-del"]` | js/settings/list-themes.js | js/tasks/rich-notes.js (the synced copy removed too) |
  | `ACT["ev-task"]` | js/views/view-options.js | js/calendar/external-calendars.js (the calendar's name and the place in the new task) |
  | `ACT["form:gx-src-add"]` | js/integrations/task-sources-run.js | js/integrations/tracker-sources.js (Jira-style sources need a server address and an account) |
  | `BODY["afa-chat"]` | js/ai/ai-writer.js | js/ai/chat.js (saved chats beside the conversation) |
  | `ACT["w9a-rb-add"]` | js/ai/ramble.js | js/ai/voice-capture.js (Keep the recording attaches it) |
  | `ACT["edg-tool"]`, `["edg-setsel"]`, `["edg-sub"]` | js/whiteboard/edgeless.js | js/whiteboard/edgeless-elements.js (the image tool; connector line shape and arrowheads; pen and highlighter widths), js/whiteboard/edgeless-mindmap.js (edg-setsel: mind map layout and style) |

  Replaced 8 uncounted global wrappers and 23 object-method / registry-entry wrappers (31 `patches`) (XO-55 … XO-61 pin the old
  order), then 129 more: the ACT / BODY entries and object methods above (XO-62 … XO-70 pin the old order).
  `scripts/arch-metrics.js` counts the wrappers left (`patches`; `--patches` lists them) and app/test/arch.test.js keeps
  the count from rising. The 18 left: js/security/redaction.js's `SyncEnc` interceptors and js/io/recovery-snapshots.js's
  console wrappers (meant to stay), js/security/secrets-and-allowlists.js's `TrellisStorage.choose` / `store.init` (it
  loads before js/core/ui-base.js defines `Layers`), js/projects/workspace-isolation.js's folder provider (one per build,
  the native one from js/platform/platform.js), js/integrations/plugin-commands.js's `t.command` (code that runs inside
  plug-in frames), js/integrations/issue-providers.js's `timeEntry` (on sources installed on first use), the sample-data
  sandbox guard on the `fetch` / `close` / `reopen` of the `GX.SOURCES` entries that js/integrations/tracker-sources.js
  and issue-providers.js install (shared registry entries, wrapped right after the install call; 6) and
  js/platform/platform.js's `fireReminder` (native builds only; no web pin can record it).

Converting an override site (step 5, docs/RESTRUCTURE-PLAN.md section 6): the base function gains one line at its
extension point and each wrapper becomes a registration in the same file at the same load position. A wrapper that ran
after the original ran later the later its file loaded, so push order keeps the old order. A wrapper that ran before the
original (or guarded it) ran earlier the later its file loaded: those take descending priorities or a reversed reader.

Store hooks (section 4): `Store.intercept(fn, prio)` (change a record before it is placed), `Store.on("change", fn,
prio)` (react to a change set, by `Store.PRIO`), `Store.snapshotHook("before" | "shape", fn, prio)` (the snapshot a
sync uploads), `Store.setView` / `Store.withView` (what `S.tasks` & co. show). No global function is wrapped any more (restructure step 5 ended with 0 override sites and
`wrapGlobal` deleted, and the uncounted ones became Layers); `scripts/arch-metrics.js` counts any new one and app/test/arch.test.js keeps the count at 0.

### Shared helpers

One declaration each, for every file to use instead of its own copy (app/test/dups.test.js counts the copies left;
app/test/helpers.test.js HLP-xx tests each). In js/core/core.js, block "shared helpers" (globals, at start-up):
`sleep(ms)`, `hasOwn(o, k)`, `isPlainObj(o)`, `lc(s)` / `lcTrim(s)`, `hmToMin("HH:MM")`, `cloneOpt(o)` (clone that lets
undefined through), `lsGetJSON(k, d)` / `lsSetJSON(k, v, keepNull?)` (localStorage JSON through SafeJSON; null removes the
key unless keepNull), `b64FromBytes(b)` / `bytesFromB64(s)` (base64 and base64url) / `b64FromText(s)` / `textFromB64(s)`,
`isClaudeHost()`, `isTypingEl(el)` (el itself takes text; `typingIn(el)` in ui-base.js asks about focus inside el),
`curProject()`, `curTask()` (the keyboard's task, else the open one), `settingsCategory(id, cat)`, `refreshSettingsSoon()`, `refreshSettingsPage()` (the same redraw: at once from a user's event, else batched into the next frame; no `typeof` guard needed)
(one redraw for several calls), `settingsKit(W, prefix)` → `{META, refresh, say, msgHTML, cat, deviceId}` (the boilerplate
of a Settings module whose state object is W) and `saveDownload(filename, data, type)` → Promise<boolean> (CAP.downloads,
else a download link; the caller says whether it saved). core.js's `pad` and `parseYmd` are js/core/engine.js's
(`Engine.pad`, `Engine.parseYmd`). In js/io/zip.js: `Zip.normPath(p)`, `Zip.decodePath(s)`, `Zip.safeName(s, fallback?,
max?)` and `Zip.crc32(bytes)`. Folders adopt them call site by call site (packages B, C and D); a copy that must stay (a
Node-required or vendored module) carries `// dup-ok: <reason>`.

### Lazy groups

`Lazy` (js/core/ui-base.js; tests app/test/lazy.smoke.js LZ-xx, features app/test/features.smoke.js FT-xx) loads feature
code only when it is needed, and only what the user's settings ask for.

- `Lazy.group(id, {files, key?, def?(s), when?(s), eager?, eagerWhen?(s), needs?, label?(), help?(), area?, kb?, tools?})`:
  `files` ("js/…" / "lib/…") load in order, once, through `lzSrc` (so a file is never run twice, whichever loader asks
  first), after the groups named in `needs` (the connectors group needs the importers) and after js/core/html-tag.js (the
  `html` tag, so any group's files can build markup with it; 3 KB, run once). They download in parallel:
  `Lazy.load` first asks for every file of the group and of the groups it needs, not yet loading or loaded, with
  `<link rel="preload" as="script" data-lz>` (`lzHint`), then runs them one after another as before, so the order, the
  once-only rule and the failure handling are unchanged (a file that fails rejects the load, files after it do not run,
  the group is not marked loaded, and the hints it did not reach are removed; app/test/lazy-groups.smoke.js ELZ-xx). Each hint
  is removed once its script ran. The browser hands the preloaded answer to the script (one download per file); without
  preload support the files download one by one. Relative URLs resolve like the scripts' own, so file://, http(s), the
  claude.ai artifact, the service worker (same URL, same runtime cache) and the desktop / mobile builds behave the same;
  the page's CSP allows them through `script-src 'self'` (the sync server's nonce applies only to inline scripts). The group is
  **on** when `when(S.settings)` says so; without `when`, when the boolean settings `key` says so; when that key is unset,
  `def(S.settings)` (an existing switch, such as `zk.on`); else on. An on group with `eager: "boot"` loads as soon as the
  settings are known (`whenReady`), with `eager: "idle"` when the browser is next idle; a group without `eager` loads only on
  first use. `eagerWhen(S.settings)` is a conditional boot load: true (at boot, or on a later `settings:saved`) loads an on
  group at once, false leaves it to first use (for example the obsidian group once a vault is connected on this device). A
  `settings:saved` that turns a group on loads it at once, without a reload; turning it off takes effect at the next start
  (nothing is unloaded).
- Stubs that load the group on first use, then hand over to what it registers: `Lazy.act(id, …names)` (an `ACT` stub
  that re-runs the real handler with the same arguments), `Lazy.body(id, kind)` (a `BODY` stub that shows "Loading…" and
  re-renders), `Lazy.settings(id, {id, title, html?})` (a `SETTINGS_SECTIONS` entry whose `html` runs once the group is
  loaded; without `html`, the group's `Lazy.ctx(id)[section id]`, which the group's file sets) and `Lazy.nav(id, item)` (a
  `NAV_EXTRA` item). Settings sections and nav items tied to a group (`lazy: id`) are
  hidden while it is off (`lazyShown(x)`). A load that fails toasts `om.loadFail` and can be retried.
- `Lazy.load(id)` / `Lazy.loadAll()` → Promise (tests: a smoke suite that reaches into a lazy global first runs
  `Lazy.load("<group>")`; app/test/globals.smoke.js checks its LAZY names after `Lazy.loadAll()`), `Lazy.on(id)`,
  `Lazy.loaded(id)`, `Lazy.list()`.
- `Lazy.ctx(id)`: the group's `ctx` object (`Lazy.group`'s `ctx` option, else `{}`). The start-up file that defines the group
  puts in it what the group's files need from its closure; the files read it and add what they define (a Settings section's
  HTML function under the section id). The Settings sections and handlers moved out of start-up files in 2026-12
  (`*-settings.js`, `*-section.js`) use it.
- A group with a `key` and a `label` is an optional feature: Settings → Choose how Trellis works → Features shows a switch
  for it (js/settings/choices.js). Only UI and behaviour code goes in a group: models, migrations, sync and export of the
  feature's data stay eager, so a switched-off feature's data still syncs, exports and backs up.
- Order: a lazily loaded file's `AFTER`, `SIDE_AFTER`, `ROW_META` and `Layers.add` entries land after every eager one.
  Where order matters, keep the registration in the eager stub at its old position. `lazyLayer(group, point, fn, after?)`
  (js/core/ui-base.js) is that stub for a `Layers` entry: it passes through while the group is off, runs `fn(args, inner,
  self)` once the group is loaded, and before that loads the group and then runs `fn` (a Promise), or, given `after`, passes
  through now and calls `after()` once loaded (synchronous points such as `body:*`; LZ-09).
  `lazyBody(group, kind)` (js/core/ui-base.js) is the same for a `BODY` entry that other files wrap (`bodyLayers`,
  `Layers.add("body:kind")`): `BODY[kind] = lazyBody(group, kind)` stays the entry they wrap, the group's file sets the
  renderer in `LZ_BODY[kind]`; before the load it shows "Loading…", loads the group and draws the body again
  (test/startup-split.test.js SPL-03).
- CODEMAP.md "Lazy loaders" names each group's files as loaded by `<file> Lazy.group("<id>")`.
- "calendar" (js/calendar/calendar.js; no switch, `eager: "idle"`): the calendar page (js/calendar/calendar-page.js) and its decorations (lunar-festivals.js, holidays.js, week-numbers.js) and the subscriptions Settings UI (subscriptions-ui.js); `BODY.calendar` is a `Lazy.body` stub, the grid's `AFTER` entry and the tc-mode / tc-day / tc-nav handlers stay eager at their old places, the two Settings sections are `Lazy.settings` stubs. See section 6.6 "Loading".
- "gtasks" (js/sync/auto-sync.js; no switch of its own: on while Features → Two-way calendar sync, `featCalSync`, is on; `needs: ["calsync"]` for the shared Google account; `eagerWhen`: settings `gxTasks.on`): js/integrations/google-tasks.js, js/integrations/google-tasks-ui.js; its Settings section `gx-gtasks` (Integrations) is a `Lazy.settings` stub. See section 6.11 "Google Tasks sync".
- "plugins" (js/integrations/plugins.js; Features → Plug-ins, `featPlugins`, on by default; `eager: "idle"`, `eagerWhen`:
  plug-ins allowed on this device, localStorage `trellis-plugins-v1` `enabled`): js/integrations/plugin-runner.js (`OrgPlugins`),
  plugins-api.js, plugin-api-folders.js, plugin-commands.js, plugin-objects.js and plugin-packages.js, in that order. The last
  file calls `OrgPlugins.ready()`: Hooks `"plugins:loaded"` (payload `OrgPlugins`; js/taskwarrior/hooks.js pushes its
  `PLUGIN_BOOT` part, last as before, and adds `hooks.register` / `hooks.answer`), then the enabled plug-ins start, so an installed
  plug-in starts at boot with every `PLUGIN_BOOT` part (before the split it started while plugins.js loaded, with none of the
  later parts: test/plugins-switch.smoke.js DPL-02). Start-up keeps `OrgX.pluginTask` / `pluginFields` and the stubs: the five plug-in
  Settings sections (`Lazy.settings`, drawn by `OrgPlugins.sections[id]`; filed under Integrations up front, together at
  plugins.js's place in the section order), `COMPLETE_HOOKS` (`OrgPlugins.completed`), and the `PALETTE_PROVIDERS` / `TASK_MENU`
  entries (`W7D.palette` / `W7D.taskMenu`). Hub parts other start-up files need moved out of the group: `W9D` and `W9D._h` to
  js/tasks/default-times.js, `W5BUI._h.ui` and the `.w5b-code` style to js/projects/workspace-isolation.js, the shared w10i
  styles to js/platform/web-push-settings.js; js/io/sign-in-import.js calls `W5BUI._h.plgWatch` only once it exists. Off: no
  plug-in file loads, installed plug-ins don't run, the sections, palette and task-menu commands hide; the plug-ins and their
  approvals stay on the device (test/plugins-switch.smoke.js DPL-03 / DPL-04).
- "editor" (js/notes/editor-core.js; no switch, `eager: "idle"`): the block editor's editing part, js/notes/editor.js and
  js/notes/editor-tables.js (with the emoji list of the ":" menu and the editing UI's styles, moved out of editor-core.js),
  then js/notes/pages-view.js (notes start-up split: the page and task-page bodies, mounting editors in a document's text
  slots and the live merge of synced edits, the board drag in linked views, the page actions and the Markdown / Notion
  import; js/notes/pages.js keeps the store, routes, the BODY entries, which show "Loading…" until `AFP._v` is there, its
  AFTER entries at their places, the sidebar tree, task pages, search, Trash and export, and hands the file its helpers as
  `AFP._h`; its ACT entries are `Lazy.act` stubs and `AFP.importMarkdown` / `importNotion` work once the group is in),
  then what only a page or a page editor uses (d-notes split): js/notes/wikilinks.js (W11N.linkify,
  resolve, the [[ picker; its key listener and ACT stubs stay in js/notes/templates-and-daily-ui.js), js/notes/zettel-note-tools.js
  (W12N's note tools; W12N and the #tag key listener stay in js/notes/zettel-tools.js), js/notes/docs-blocksel.js (block
  selection; its `AFE.registerKey` stub stays in js/notes/docs-editor.js), js/notes/docs-views.js and js/notes/docs-code-blocks.js
  (`DocsViews`, the journal placeholder, Ctrl+click peek and Settings → Editor stay in js/notes/docs-png-export.js, whose AFTER
  loads the group when rendered notes outside a page hold a code block or an embed). `AFE` stays a start-up global with the renderer (`parse`, `renderHTML`, `mdToHtml`, `htmlToMd`,
  `stats`, …) and every `register*` call, so start-up files register slash items, blocks, previews and hooks as before and
  in the same order; the group adds `AFE.mount`, `insertHTML`, `commit`, `replaceBlock`, `patch` and `liveApplied` when it
  loads. Callers that mount an editor check `AFE.mount` or wait: pages.js `BODY["afp-page"]` / `BODY["afp-task"]` show
  "Loading…" and render again once it is there (their `body:afp-page` layers keep their places), the drawer's rich notes
  are taken over once it loads, docs-views.js waits before mounting a peek, and the whiteboard group `needs` it. Slash
  items may carry `when()`: false hides the item (the page AI items follow the docsai group).
- "zkview" (js/notes/zettel.js; no switch; `eagerWhen`: Zettelkasten mode on in any workspace, `settings.zk.on` or a
  `zk.ws` entry true, so it loads at boot then and at once when a settings change turns the mode on): js/notes/zettel-views.js
  (notes start-up split), the slip box's views (BODY.zk, a `Lazy.body` stub: notes, inbox, graph, sequences, review, tags and
  the `ZK.tabs` other files add), the graph, the note page's head and panel and its [[link]] chips, the live word count, hover
  previews, the kept editor selection and every slip-box ACT (`Lazy.act` stubs). zettel.js keeps the notes model and link
  index, import / export (`ZK.importFiles` stays synchronous), the routes, the sidebar group, task rows and the drawer
  section, Settings, the palette and keys, the hook lists (`ZK.tabs`, `headExtra`, `panelTop`, `panelEnd`, `setExtra`), and
  its body:afp-page layer at its old place, which calls `ZK._page` once loaded (before that, with the mode on, it loads the
  group and draws the page again); it hands the file its helpers as `ZK._h`. The "zettelkasten" group `needs` it.
  Two files of the same split load with lzJS on first use, outside any group: js/notes/docs-diagrams.js (the ```dot /
  ```graphviz and ```chart renderers of js/notes/docs-embeds.js, whose previews draw right after it loaded; `DXE.diagrams()`
  loads it, `DXE.dot` / `DXE.chart` work after that) and js/notes/search-dialogs.js (Save search, Saved searches and the
  syntax help of js/notes/search.js, behind ACT stubs).
- "pjpages" (js/projects/project-pages.js; no switch, `eager: "idle"`): js/projects/project-pages-ui.js (start-up weight
  split), the projects list page (BODY.projects, a `lazyBody` stub), the project and saved-filter header, the list, kanban
  and table views, the project, area and filter modals and every ACT handler they use. project-pages.js keeps the routes,
  BODY.project / BODY.savedfilter, the owners, filters and views model, the gantt and timeline entry points, the sidebar
  drag & drop listeners, the CSS and `window.ProjectUI`; it hands the file its helpers as `ProjectUI._h`, and the file
  answers as `ProjectUI._ui`. Every moved ACT name stays registered at start-up as a forwarder (so `actLayers` and other
  files' `if (ACT[...]) Layers.add(...)` keep their places), `ProjectUI.cardHTML` / `kanbanHTML` / `listViewHTML` /
  `window.projectViewHTML` show "Loading…" and draw again once the group is in, and the reorder / delete helpers wait for it.
- "drawer" (js/tasks/drawer.js; no switch, `eager: "idle"`): js/tasks/drawer-ui.js (start-up weight split), the drawer's
  body (`drawTask`), its editors and input / change / keydown listeners, the link picker and the activity feed, and every
  drawer ACT handler. drawer.js keeps openDrawer / openTaskEdit / closeDrawer, renderDrawer with DRAWER_BEFORE /
  DRAWER_AFTER, the attachment and copy helpers, ACT_LABEL and the CSS; `renderDrawer` shows "Loading…" in #drawer while
  the group loads and draws again once it is in (DRAWER_BEFORE / DRAWER_AFTER then run as before). The moved ACT names stay
  registered as forwarders, so `act:lp-pick` / `act:cmt-del` layers and view-options.js's `d-to-project` replacement are
  unchanged.
- "cite" (js/notes/search.js; no switch, `eager: "idle"`, `eagerWhen`: the bibliography `settings.w11sBib` has references):
  js/notes/citations-core.js (`W11Bib`), js/notes/citations.js, js/notes/csl.js and js/notes/citation-styles.js. The
  bibliography model stays at start-up in js/notes/search.js (`W11S.lib`, `style`, `addItems`, and `importText`, which loads
  the group and gives a Promise, as does `W11S.lastBibImport` after a slip-box import), with the slip-box import layers, the w11s-bib route (`Lazy.body`), Settings →
  Citations, and stubs at the old places of the group's body:afp-page layer, AFTER entry and @ autocomplete key listener
  (`W11S.refsLayer`, `citeAfter`, `acKey`). With references the group loads at boot and an open page is drawn again once it
  is in; without, nothing is cited, so first use (the bibliography page, Settings → Citation styles, an ACT) loads it. The
  office and zettelkasten groups `need` it (`W12N.citedDoc`, `docxBytes`, `exportPdf`).
- "ai" (js/settings/ai-switch.js; Features → AI, `featAI`, on by default; `eager: "idle"`, and `eagerWhen` at boot inside
  claude.ai or once an own AI provider is set up, so `CAP.sample` and dictation are there from the start): the whole js/ai/
  folder that used to load at start-up (speech-and-suggestions, dictation, ai-writer, copilot, ramble, chat, voice-capture, in
  that order; ai-build, ai-canvas, ai-context, stt-offline and stt-local stay loaded on first use by them). Off, none of it
  loads and every AI entry point hides: the AI chat page and sidebar entry, Settings → AI (the category, the AI provider,
  Voice capture and the quick-add suggestions sections), Ask AI in the slash menu, the page and drawer AI buttons, the copilot
  chips, the meeting notes section, the AI overview in search, the Starter space palette row, Ramble and the dictation and
  offline Ramble microphones, the whiteboard's AI menu items, the drawer's AI breakdown, Clarify's AI suggestion, the review's
  Suggest with AI and Mind sweep's Sort it out with AI; the "docsai" group (Page AI tools) is off too and `needs` it.
  The stubs keep the group's registrations at their start-up places: js/settings/ai-switch.js (js/ai/ai-writer.js's old slot)
  defines `AFA` (with `AFA.it`, and the start-up parts js/settings/theme-files.js and js/notes/mentions-page.js add), `W10A`
  (its test hook, also used by js/io/pdf-unicode.js and js/notes/app-link-previews.js) and `AiSwitch`, and pushes the AFTER,
  DRAWER_AFTER (writer and copilot), DRAWER_SECTIONS and Settings slots, the `ai-chat` route, `Lazy.body` / `Lazy.nav` for the
  chat page, the `body:search` `lazyLayer` and the `ask-ai` slash item; js/settings/ai-switch-tail.js (js/ai/chat.js's old
  slot) adds the palette row and the Voice capture section. `AiSwitch.slot(name)` runs what a group file put there with
  `AiSwitch.set(name, fn)` while the switch is on (before the load: nothing); `AiSwitch.onLoad(fn)` runs once the group is
  in (js/ai/voice-capture.js, the last file, calls `AiSwitch.ready()`, which also adds the page and drawer AI buttons, the copilot and the quick-add microphones to the screen as it is, without a redraw, so a load in the middle of a form or a file pick changes nothing under the user); `AiSwitch.on()`. Entry points in
  start-up files that render before the group is registered ask `aiOn()` (js/core/ui-base.js: `featAI` is not false). Start-up callers
  that reach into the group check `Lazy.loaded("ai")` (js/integrations/google-connectors.js) or wait for it
  (`DocsAI.ask`, the offline Ramble op of js/ai/stt-offline.js). The AFTER entries of dictation, ramble and chat land after
  the eager ones once loaded (their DOM effects do not depend on order); ramble's `W9A.menCheck()` moved to
  js/notes/mentions.js's own AFTER entry, at the next slot. Tests: test/ai-switch.smoke.js (DAI-xx), features FT-xx.
- "places" (js/projects/tags.js; Features → Nearby, `featPlaces`, **off by default** (`def: () => false`); no `eager`, so it
  loads only on first use): js/projects/places.js, the place editor and the Nearby page (G14). Stubs in tags.js: the `nearby`
  route, `Lazy.nav` (Extras), `Lazy.body("places", "plc-near")`, `Lazy.act("places", "plc-edit")` and the Place… button of
  the tag details dialog, shown only while the group is on.
- "planepages" (js/plane/plane.js; no switch, `eager: "idle"`): js/plane/plane-pages.js (project settings: States,
  Estimates, Labels, Automations, as a dialog and as the project-settings-<id> page; the Cycles / cycle, Modules / module,
  Analytics and Stickies pages; the cycle and module dialogs) and js/plane/types-pages.js (the Work item types section of
  project settings, the Epics, Initiatives and initiative pages, the initiative dialog) and js/plane/milestones.js (the
  Milestones section of project settings and the Milestone field of the task panel) and js/plane/key-links.js (item keys
  in notes and comments as links, the Mentioned in section) and js/plane/dep-dates.js (dependency-driven dates) and
  js/plane/merge-tasks.js (merge one task into another) and js/plane/time-in-state.js (time in each state) and
  js/plane/cfd.js (the cumulative flow diagram on Analytics) and js/plane/approvals.js (approvals on a task) and
  js/plane/workload.js (the workload card on Analytics), js/plane/similar-add.js (similar tasks under the
  quick-add field) , js/plane/step-details.js (an assignee and a due date on a checklist step) and js/plane/comment-replies.js
  (replies on a task's comments) and js/plane/releases.js (the Release block of a module's page) and js/plane/workflow-rules.js (which state may follow which) and js/plane/baselines.js (planned dates on the Gantt) and js/plane/critical-path.js (critical path and slack on the Gantt) and js/plane/gantt-tools.js (link by dragging, save as image, print) and js/plane/goal-targets.js (a measurable target on an initiative) and js/plane/rules.js (the rule builder) and js/plane/sprint-plan.js (backlog and cycle planning on one screen) and js/plane/auto-assign.js (a project's default assignee, assign me on start) and js/plane/votes.js (votes on tasks, sortable) and js/plane/multi-home.js (one task in several projects) and js/plane/tag-groups.js (one tag per tag group) and js/plane/on-time.js (whether a completed task met its due date) and js/plane/commit-links.js (the commits that name a task) and js/plane/column-actions.js (sort, move or archive one board column's cards, and its points total) and js/plane/project-links.js (project lead, health and priority as a table; projects that wait for other projects, drawn on the Timeline) and js/plane/type-states.js (which states each work item type uses) and js/plane/response-targets.js (hours a task of each priority may stay open, with a countdown) and js/plane/history-query.js (was: and changed: in filter queries, answered from a task's change log) and js/plane/image-pins.js (comments pinned to a point on an image attachment). plane.js
  and types.js keep the routes,
  sidebar entries, row chips, the drawer sections, the sweeps (snoozes, cycle snapshots and roll-over, stale automations), the
  command palette and the n c / n m / g c / g m / g a keys, and stub every BODY (`Lazy.body`) and ACT (`Lazy.act`) of the group;
  helpers come from `Plane._h` / `PLT._h`. `planeProjectSettings(pid)` opens its dialog at once ("Loading…" until the group is
  in, then `Plane.psRefresh` fills it), so a caller that closes it right away still can. `Plane.psSections` keeps its order:
  types.js and js/plane/pr-links.js push their slots at start-up, and the group draws them.
- "planeimport" (js/plane/pr-links.js, at js/plane/importers.js's old place in index.html; no switch, first use only):
  js/plane/importers.js (`PLI`: the Jira / Linear / Asana parsers and mapping wizard, the pull-request fetch and linking). The
  start-up part keeps the Settings → Import card (its file input is an ACT stub), the project-settings Pull requests section
  and its field actions, the drawer's pull-request chips, the token and last-run helpers (`Plane._pr`) and the one-minute
  timer, which loads the group only once an active project has a repository and a token. In Node importers.js is the pure
  part, as before.
- "gantt" (js/projects/project-pages.js; no switch, `eager: "idle"`): js/projects/project-gantt.js (the Gantt view's drawing,
  rows and bar dragging, the Timeline page). project-pages.js keeps the routes, the sidebar entry, the gantt and timeline
  ACTs and `span` / `projectSpan` / `ganttRange` / `ganttApply` (`ProjectUI`), and stubs ganttHTML, timelineHTML,
  centerTimeline and bindGantt at their places: before the group is in, a Gantt view (also one embedded in a page) or the
  Timeline shows "Loading…" and the body is drawn again once it has loaded, only while that placeholder is on screen and no
  field in the body has focus.
- js/taskwarrior/tw-format.js (the Taskwarrior import and export formats: `TWA.readExport`, `toPlan`, `toExport`,
  `recurRule`, …) is the first file of the "importers" group, and Settings → Data → Taskwarrior → Export (`ACT["twa-export"]`,
  now → Promise of the records) loads it first. js/taskwarrior/taskwarrior.js keeps `TWA.parseIds` (short ids) and
  `TWA.hooks` at start-up; in Node it requires tw-format.js, so `require("…/taskwarrior.js")` is the whole module as before.
- Test: app/test/area-split.test.js (ASP-xx): these files stay out of index.html, every ACT and BODY of a lazy file has a
  start-up stub, and the Node modules are whole.
- Pages and dialogs split from start-up files (tasks / views / integrations / parse split; no switches, `eager: "idle"`,
  test/startup-split.test.js): "sppages" (js/tasks/time-tracking.js: js/tasks/time-tracking-pages.js, the Habits and Boards
  pages, the counters' actions and the board editor; `BODY.habits` / `boards` / `sp-board` are `lazyBody` entries,
  `window.spApplyPanel` loads the group first), "ttpages" (js/views/smart-lists.js:
  js/views/smart-list-pages.js, the Planned / Tomorrow / All / Countdowns pages, the habit month calendar, focus-record
  notes, Reschedule all overdue, the date field, step promotion, print and e-mail; `eagerWhen` one of its pages is the start
  page), "spvpages" (js/tasks/add-bar.js: js/tasks/spv-pages.js, the add-bar pickers' forms, the repeat
  actions, the Recurring tasks page, the bookmarklet form, the Kanban bucket filter, notification history), "pnpages"
  (js/tasks/planning.js: js/tasks/planning-pages.js, Forecast (`lazyBody`) and Projects outline; `window.forecastData`
  arrives with it), "vwpages" (js/views/views.js: js/views/views-pages.js, History, Trash and Progress; Trash and Progress
  are `lazyBody` entries) and "trackers" (js/integrations/task-sources.js: js/integrations/tracker-sources.js, the Jira /
  OpenProject / Azure DevOps / Linear sources; `eagerWhen` the device has a task source or a task linked to one of them;
  a source sync (`GXUI.trackersReady()`), a worklog upload and the Task sources section load it first; their Add source labels stay at start-up in js/integrations/issue-sources.js, and once loaded it calls `W12U.routeWorklogs()` so a web page still sends Jira / OpenProject worklogs through the sync server). The eager files
  keep `Lazy.act` / `Lazy.body` stubs at the old places and share their closure helpers through a hub (`SP._h`,
  `TTX._h`, `spvChecklist._h`). Two pure parts also left start-up: the quick-add date words of the interface languages
  (js/core/parse-langs.js, `QuickAdd.addLangs`; js/i18n/languages.js loads it with a non-English catalogue and applies a
  fetched catalogue only once the words are in, the start-up preload waits for both; Node and the server's vendored
  copy require it from parse.js) and the two-way calendar sync engine (js/integrations/sources-cal.js, the first file of
  "calsync"; `GX.cal.MARKER` / `markerLine` stay in sources.js for the gcal:raw filter; it applies the sandbox guard).
- "agendas" (js/review/flows.js; no switch, `eager: "idle"`): js/review/agenda-core.js and js/review/agendas.js, the agenda
  builder (section 6.7 "Agendas"). Start-up keeps the routes `agendas`, `agenda-templates` and `agenda-<id>` (kind `agenda`,
  a `Lazy.body` stub), the Agendas sidebar entry and the `agd-` data-do prefix of `ACT.fl` / `fl-change` / `form:fl` (LZ_DO);
  the agendas' data is plain settings, so it syncs and backs up while the group is not loaded. The group registers the task
  menu item, the drawer's More-menu item and section, the People page's Agenda buttons and `DocsPublish.kinds.agenda`
  (js/notes/docs-publish.js: `kinds[name] = id → {kind: "page", title, doc}` publishes `name:<id>` as a page).
- "checkins" and "rewards" (js/review/flows.js; `eagerWhen` `checkinMode` / `rewardMode`): section 6.7 "Check-ins and
  rewards". Start-up keeps the Settings section's stub (`Lazy.settings`), the route `rewards` and its sidebar entry, shown
  only while `rewardMode` is on. Both need the group "cues" (js/review/cue-card.js).
- "coach" (js/review/flows.js; `eagerWhen: s => s.coachMode`): js/review/coach-core.js and js/review/coach.js, the Coach
  page (section 6.7 "Coach"). Start-up keeps the route `coach` (kind `coach`, a `Lazy.body` stub) and the Coach sidebar
  entry. With Coaching mode off nothing else of it loads until the page is opened; with it on, the group loads when the
  browser is idle so its `body:focus` layer can put "Do this now" on the Focus page.
- "a11y" (js/core/ui-layout.js, its last line; no switch, `eager: "idle"`; package k-a11y, docs/ACCESSIBILITY.md):
  js/core/a11y.js (`A11y`), the keyboard and screen-reader glue. A MODAL_AFTER step names the open dialog after its first
  heading (`aria-labelledby`, else `aria-label`) and moves focus into it; a `modal:html` Pipes step and the capture:open /
  drawer:open Hooks remember the control that opened the dialog, the capture sheet or the task drawer, and focus goes back
  to it (or to its re-rendered twin, by id or data-act / data-v / data-id) when they close; Tab and Shift+Tab stay inside the
  open modal or capture sheet; the drawer takes focus when the keyboard opened it; j / k and the arrow keys make the keyboard
  task row (`.row.kb`, tabindex -1) the real focus and render:end keeps it there, Esc on a row leaves the list (`S.kb = -1`,
  focus on #view); arrow keys, Home and End move between the tabs of a `[role=tablist]`; `#a11yLive` (role status, polite)
  says sync status changes, and `A11y.announce(msg)` says others. Until the browser is idle after start-up none of this is
  there (dialogs still work, with the browser's own focus handling). Tests: test/a11y-audit.smoke.js (KA11Y-xx).

## 6. Features

One chapter per folder. Each starts with what the feature does and an "At a glance" list, one entry per file in load
order: how it loads and its main global, its header line, then the ACT handlers it defines, the registries and Store
hooks it adds to ("Registers"), the global functions it wraps ("Patches"), the settings keys it writes, the storage
keys it uses ("Stored": localStorage, layout prefs (`lpGet` / `lpSet`), device meta, IndexedDB), its string prefixes,
the routes it answers and the test files that name it. The subsections after the list are the contract text, moved
here from the old round sections.

<a id="feature-core"></a>

### 6.1 core: Domain rules, state, Store, storage seam, render loop and registries, shell and boot

Folder `app/js/core` ([code map](../docs/CODEMAP.md#area-core)). Everything else builds on these and they load first. The pure domain modules (engine, recur, parse) stay in js/ rather than lib/, so the start-up weight keeps measuring them.

Everything else builds on these files: the pure GTD engine, recurrence and quick-add / filter parsing, the storage seam, record ids, the Store, state `S` and the mutations (js/core/core.js and core-state, core-persist, core-tasks, core-projects .js), the UI shell with its registries and render loop (js/core/ui-base.js), the layout shell and boot (js/core/main.js). Data model and Store: sections 3 and 4.

**At a glance** (`node scripts/contract-check.js --glance core` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/core/engine.js` (start-up; `Engine`): Trellis engine: pure GTD rules (availability, Focus sections, sequential projects, lifecycle, relations, review queues, v1 → v2 migration). Clean-room implementation … Tests: bench-engine.smoke.js*, bench-engine.test.js, benchmark-regressions.smoke.js*, engine.test.js, fixes-data.test.js, globals.smoke.js*, i18n-extra.smoke.js*, parity2.smoke.js*, plan-engine.test.js, plane-a.smoke.js*, plane-b.smoke.js*, sp-vik.smoke.js*, taskwarrior-b.smoke.js*, taskwarrior.smoke.js*, taskwarrior.test.js, planning.smoke.js*, ui-calendar.smoke.js, ui-flows.smoke.js, ui-sp.smoke.js*, wave5-data.smoke.js*, wave9-data.smoke.js.
- `js/core/recur.js` (start-up; `Recur`): Trellis — recurrence engine (pure). Clean-room implementation from public docs. Tests: bench-engine.test.js, globals.smoke.js*, importers.test.js, integrations.test.js, io-extra.test.js, parse.test.js, plan-engine.test.js, recur.test.js, sp-vik.smoke.js*, taskwarrior-r2.test.js, taskwarrior-r3.test.js, taskwarrior.test.js, planning.smoke.js*, ui-calendar.smoke.js, ui-flows.smoke.js, ui-sp.test.js, calendar-display-dates.test.js, wave9-ai.smoke.js*.
- `js/core/parse-dates.js` (start-up; `ParseCore`): Quick-add parser and filter compiler, part 1 of 3, the date grammar and the helpers both parts use. Tests: startup-split.test.js.
- `js/core/parse-quickadd.js` (start-up; `QuickAdd`): Quick-add parser and filter compiler, part 2 of 3, the quick-add parser (QuickAdd) Tests: choices.smoke.js*, fixes-data.test.js*, fixes-ui.smoke.js*, g-tasks.test.js*, i18n-extra.smoke.js*, i18n-extra.test.js*, parse-golden.test.js*, parse.test.js*, presets.smoke.js*, startup-split.test.js, taskwarrior-r2.smoke.js*, taskwarrior-r2.test.js*, taskwarrior-r3.test.js*, taskwarrior.test.js*, todo-tt.smoke.js*, calendar-display-dates.test.js*, native-shell.test.js*, wave6-data.smoke.js*, wave9-ai.smoke.js*.
- `js/core/parse.js` (start-up; `Filter`): Quick-add parser and filter compiler, part 3 of 3, the filter query compiler (Filter) and the Node entry point of both. Registers: `Layer points: filter:compile, filter:search`. Tests: extension-order.smoke.js*, fixes-data.test.js, fixes-ui.smoke.js*, g-tasks.test.js, i18n-extra.test.js, admin-page.smoke.js*, parse-golden.test.js, parse.test.js, r10-notes.smoke.js*, r12.smoke.js, regex-safety.test.js, space-view-state.smoke.js*, startup-split.test.js, taskwarrior-r2.smoke.js*, taskwarrior-r2.test.js, taskwarrior-r3.test.js, taskwarrior.test.js, todo-tt.smoke.js, ui-flows.smoke.js, calendar-display-dates.test.js, native-shell.test.js, w13-org.smoke.js*, search-citations.smoke.js, ws2-gaps.smoke.js*, ws2-gaps.test.js.
- `js/core/parse-langs.js` (lazy, loaded by `js/i18n/languages.js`): Trellis — the quick-add parser's date and time words in the interface languages (js/core/parse.js LOC_WORDS and TIME_WORDS, moved out of start-up: about 37 KB that only … Tests: startup-split.test.js.
- `js/core/version.js` (start-up): App version for the artifact and the browser build.
- `js/core/storage.js` (start-up; `TrellisStorage`): Trellis storage seam. Loaded before core.js. A storage backend implements: { kind, init() → Promise<{tasks, projects, pages, settings}>, putTask(t), deleteTask(id, ts?), … Stored: `meta deviceId`, `trellis-backend-v1`, `trellis-db-journal-v1`, `trellis-device-v1`, `trellis-oplog-v1`, `trellis-tasks-v1`. Tests: page-tree.smoke.js*, crdt-converge.test.js, crdt-sync.smoke.js*, delta-sync.smoke.js*, edgeless-live.smoke.js*, edgeless-sync.smoke.js*, extension-order.smoke.js*, fixes-data.test.js, globals.smoke.js*, integrations-extra.smoke.js*, live-edit.smoke.js*, live.smoke.js*, oplog.test.js, org-extra.smoke.js*, p2p-signal.smoke.js*, p2p.smoke.js*, parity.smoke.js*, parity2.smoke.js*, perf-app.js*, perf-w11p.smoke.js*, platform.smoke.js, r10.smoke.js*, r11.smoke.js*, r12.smoke.js*, e2e-spaces-hostile.smoke.js*, p2p-admin-key.smoke.js*, roster-unknown-op.smoke.js*, redteam-client.smoke.js*, redteam-crypto2.smoke.js*, deep-nesting.smoke.js*, settings-meta.smoke.js*, spaces-e2e.smoke.js*, spaces-r3.smoke.js*, spaces.smoke.js*, storage-full.smoke.js, sw-cache.smoke.js*, sync-channels.test.js*, taskwarrior-r4.smoke.js*, track-sync.smoke.js*, w13-cal.smoke.js*, w13-wave-e.smoke.js*, wave10-data.smoke.js*, wave10-ui.smoke.js, render-safety.smoke.js*, live-upload-switch.smoke.js, csl-citations.smoke.js*, wave12-ui.smoke.js*, wave5-big.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, wave7-data.smoke.js*, wave9-data.smoke.js*, wave9-pages.smoke.js*, wave9-pages.test.js, workspaces-scope.smoke.js*.
- `js/core/ids.js` (start-up; `TrellisIds`): Trellis record ids (docs/REFACTOR-PLAN.md section 5, "collision-safe ids". Tests: crdt-fields.test.js, ids.test.js, ui-calendar.smoke.js, ui-flows.smoke.js.
- `js/core/store.js` (start-up; `Store`): Trellis store: the write funnel for synced data and the canonical record state. Design notes and the API list: CONTRACT.md "Module notes kept out of start-up files". … Registers: `Store.on`. Tests: arch.test.js*, contract.test.js*, crdt-converge.test.js, crdt-fields.test.js, crdt.test.js, delta-sync.smoke.js*, edgeless-merge.test.js, edit-merge.test.js, extension-order.smoke.js*, files.smoke.js*, globals.smoke.js*, live-edit.smoke.js*, live.smoke.js*, objects.smoke.js*, oplog.test.js, org-extra.smoke.js*, p2p-converge.test.js, p2p-gc.test.js, p2p-signal.smoke.js*, p2p.smoke.js*, plane-a.smoke.js*, plane-b.smoke.js*, r11.smoke.js*, r12.smoke.js*, e2e-spaces-hostile.smoke.js*, e2e-spaces-hostile.test.js*, r14.test.js*, r15.test.js*, r16.test.js*, r17.test.js*, r2-plane.smoke.js*, deep-nesting.smoke.js*, settings-meta.smoke.js*, spaces-e2e.smoke.js*, spaces-e2e.test.js*, spaces-r3.smoke.js*, spaces.smoke.js*, store.test.js, sync-channels.test.js*, sync-delta-client.test.js, sync-delta-enc.test.js, sync-delta.test.js, taskwarrior-b.smoke.js*, taskwarrior-big.smoke.js*, taskwarrior-r2.smoke.js*, taskwarrior-r3.smoke.js*, taskwarrior-r4.smoke.js*, uda.test.js, ui-calendar.smoke.js, ui-flows.smoke.js, native-shell.test.js*, live-upload-switch.smoke.js*, wave9-pages.smoke.js, workspaces-scope.smoke.js*.
- `js/core/core.js` (start-up): Trellis core, part 1 of 5, DOM and date helpers ($, $$, esc, fmtDate, fmtDateCal …), newId, the icons, the shared helpers (CONTRACT.md section 5 "Shared helpers") and … Strings: `ix.*`. Tests: browser-lib.test.js, contract.test.js, helpers.test.js, html-tag.test.js, ids.test.js, input-safety.test.js, save-errors.smoke.js, save-errors.test.js, server-trust.test.js, space-view-state.smoke.js, sw-cache.smoke.js, test-recorders.test.js, ui-flows.smoke.js, calendar-display-dates.test.js, live-upload-switch.test.js.
- `js/core/core-state.js` (start-up): Trellis core, part 2 of 5, the default settings, the state S and its Store binding, the AI gate (aiGate, CAP) and the colour helpers of tags and priorities (tagColor, … Strings: `aib.*`. Tests: ai-gate.smoke.js, ai-gate.test.js, ui-flows.smoke.js.
- `js/core/core-persist.js` (start-up): Trellis core, part 3 of 5, persistence through the storage seam (js/core/storage.js) Registers: `Store.on ×2`. Settings written: `defaultsRev (not in SYNC_KEYS)`, `quickAddMode`, `quickAddModeMigrated (not in SYNC_KEYS)`, `trashDays`. Stored: `trellis-tasks-v1`. Tests: ui-flows.smoke.js.
- `js/core/core-tasks.js` (start-up): Trellis core, part 4 of 5, task commands (saveTask, createTask, updateTask, completeTask, relations, trash. Settings written: `log`. Strings: `toast.*`. Tests: ui-flows.smoke.js.
- `js/core/core-projects.js` (start-up): Trellis core, part 5 of 5, project commands (default views, create, complete, duplicate. Registers: `Layer points: duplicateProject`. Settings written: `contexts`, `people`, `tagColors`. Stored: `layout undoToasts`. Strings: `toast.*`. Tests: ui-flows.smoke.js.
- `js/core/ui-base.js` (start-up; `Hooks`): Trellis UI shell, part 1 of 9, the extension points. Strings: `sec.*`. Tests: arch.test.js, codemap.test.js, ai-switch.smoke.js*, lazy-groups.smoke.js, lazy-features-security.smoke.js*, edgeless-split.test.js*, extension-order.smoke.js*, features.smoke.js, fixes-ui.smoke.js, globals.smoke.js, hooks-pipes.test.js, i18n-extra.build.test.js, input-safety.test.js, device-pairing.test.js*, key-derivation.smoke.js*, lazy.smoke.js, list-markup.smoke.js, load-order.test.js*, mindwtr-gaps.smoke.js*, redteam-client.smoke.js, save-errors.smoke.js*, save-errors.test.js*, settings-file.smoke.js*, settings-redraw.smoke.js, storage-full.smoke.js*, sync-writer-tab.test.js*, taskwarrior-b.smoke.js*, ui-flows.smoke.js, wave5-data.smoke.js, task-list-polish.smoke.js.
- `js/core/ui-lazy.js` (start-up; `Lazy`): Trellis UI shell, part 2 of 9, the lazy loader (lzSrc, lzJS, download hints, the TRELLIS_BUNDLES map), Lazy groups (CONTRACT.md section 5 "Lazy groups"), lazyLayer / … Registers: `NAV_EXTRA`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS ×2`, `BODY`, `Hooks: settings:saved`, `Layers: body:kind`. Strings: `dx.*`, `om.*`, `w13b.*`, `w13e.*`. Tests: a11y-gaps.smoke.js*, agendas.smoke.js*, ai-build.smoke.js*, ai-images.smoke.js*, database-views.smoke.js*, block-editor.smoke.js*, area-split.test.js*, audit8-app.smoke.js*, choices.smoke.js*, codemap.test.js, ai-switch.smoke.js*, calendar-lazy.smoke.js*, d-integrations.smoke.js*, notes-lazy.smoke.js*, plugins-switch.smoke.js*, lazy-groups.smoke.js*, lazy-features-security.smoke.js*, edgeless-live.smoke.js*, edgeless-split.test.js*, edgeless-sync.smoke.js*, edgeless.smoke.js*, extension-order.smoke.js*, features.smoke.js*, features.test.js*, g-collab.smoke.js*, g-platform.smoke.js*, g-tasks.smoke.js*, globals.smoke.js*, google-tasks.smoke.js*, i18n-sweep.test.js*, inbox-mode.smoke.js*, inbox-sync.smoke.js*, io-extra.smoke.js*, io-more.smoke.js*, device-pairing.test.js*, a11y-audit.smoke.js*, diagnostics.smoke.js*, lazy.smoke.js*, link-providers.test.js*, list-markup.smoke.js*, live.smoke.js*, mindwtr-gaps.smoke.js*, net-sec.smoke.js*, notes-split.test.js*, office-export.smoke.js*, org-extra.smoke.js*, accounts.smoke.js*, billing-plan.smoke.js*, pages-parity.smoke.js*, places.smoke.js*, plane-b.smoke.js*, pwa-plus.smoke.js*, nextcloud.smoke.js*, workspace-connections.smoke.js*, r10-notes.smoke.js*, r10-presets.smoke.js*, r10-tasks.smoke.js*, r11.smoke.js*, r2-affine.smoke.js*, r2-bugs.smoke.js*, r2-plane.smoke.js*, redteam-client.smoke.js*, redteam-client2.smoke.js*, redteam-client3.smoke.js*, settings-file.smoke.js*, settings-redraw.smoke.js*, startup-lazy.smoke.js*, startup-split.test.js, startup.test.js*, sync-merge.test.js*, taskwarrior-b.smoke.js*, taskwarrior-r2.smoke.js*, taskwarrior-r4.smoke.js*, taskwarrior.smoke.js*, track-sync.smoke.js*, ui-flows.smoke.js, views-extra.smoke.js*, w13-cal.smoke.js*, w13-tasks.smoke.js*, wave10-ai.smoke.js*, wave10-data.smoke.js*, wave10-int.smoke.js*, wave10-ui.smoke.js*, wave11-notes.smoke.js*, render-safety.smoke.js*, csl-citations.smoke.js*, wave5-big.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, wave6-ui.smoke.js*, wave7-data.smoke.js*, wave7-ui.smoke.js*, wave9-data.smoke.js*, workspaces-scope.smoke.js*, zettel.smoke.js*.
- `js/core/ui-helpers.js` (start-up; `LP`): Trellis UI shell, part 3 of 9, the shell's string helpers (L, LX, LXP), srSay, addStyle, the shell icons and the per-device layout preferences (lpGet / lpSet, … Stored: `layout areaSwitcher`, `trellis-layout-v1`. Tests: ui-flows.smoke.js.
- `js/core/ui-render.js` (start-up): Trellis UI shell, part 4 of 9, the render loop (render, scheduleRender, holdRender, withoutRender, invalidateHeader, renderSideSoon) and the app-lock bootstrap. Registers: `SETTINGS_SECTIONS`, `PALETTE_PROVIDERS`. Stored: `localStorage trellis-lock-v1`, `trellis-lock-v1`. Strings: `lock.*`, `shell.*`. Tests: arch.test.js, inbound-coverage.test.js, ui-flows.smoke.js.
- `js/core/ui-sidebar.js` (start-up): Trellis UI shell, part 5 of 9, the area filter (areaFiltered. Registers: `Layer points: areaFiltered`. Stored: `layout navFolded`, `layout navHidden`, `layout smartNav`. Strings: `ix.*`, `nav.*`, `w12u.*`. Tests: ui-flows.smoke.js.
- `js/core/ui-rows.js` (start-up): Trellis UI shell, part 6 of 9, task rows (rowHTML, rowMeta, the compact meta and the Details line. Stored: `layout details:`. Strings: `drawer.*`, `ix.*`, `row.*`, `tt.*`. Tests: ui-flows.smoke.js, task-list-polish.test.js.
- `js/core/ui-quickadd.js` (start-up): Trellis UI shell, part 7 of 9, route meta (routeMeta. Registers: `Layer points: routeMeta, quickAdd`. Strings: `ix.*`, `route.*`. Tests: ui-flows.smoke.js.
- `js/core/ui-filters.js` (start-up): Trellis UI shell, part 8 of 9, the shared task filters of Focus, Next and Board (filter state, popover and button. Registers: `Layer points: filterState, activeFilterCount`. Stored: `layout group:`, `layout hideDoneSub`, `layout sort:`. Strings: `common.*`, `density.*`, `filters.*`, `group.*`, `ltb.*`, `sort.*`, `w13b.*`. Tests: ui-flows.smoke.js.
- `js/core/ui-views.js` (start-up): Trellis UI shell, part 9 of 9, the view body (renderBody. Registers: `Layer points: body:inbox, body:today, body:upcoming, body:someday, body:search`. Strings: `ix.*`, `lists.*`, `r10v.*`, `ref.*`, `shell.*`, `today.*`, `up.*`. Tests: ui-flows.smoke.js.
- `js/core/ui-layout.js` (start-up): Trellis layout shell: phone tab bar + capture sheet, navigation sheet, theme (System / Light / Dark), docked reminder alerts, popover dismissal, and small Focus-strip … ACT: `set-theme`, `cap-close`, `form:cap`, `search-open`, `al-fold`, `habits-toggle`, `capture`. Registers: `AFTER ×2`, `ALERT_AFTER`. Stored: `layout habits`, `layout tabSlot`, `layout theme`. Strings: `alerts.*`, `capture.*`, `common.*`, `focus.*`, `nav.*`, `tab.*`. Tests: ui-layout.smoke.js.
- `js/core/main.js` (start-up): Trellis shell: modal, routing, event delegation, keyboard shortcuts, bulk actions, boot. ACT: `f-project`, `f-area`, `f-prio`, `f-due`, `ref-archived`, `ltb-sort`, `ltb-group`, `ltb-density`, `trash-bulk-restore`, `trash-bulk-purge`, `bulk-status`, `bulk-project`, `bulk-dates`, `form:bulk-date`, `bulk-tag`, `bulk-ctx`, `settings`, `examples`. Registers: `Layer points: act:nav, act:up-days, act:f-clear, act:open, act:twist, act:bulk-clear, act:bulk-trash, act:bulk-export, act:trash-bulk-purge, act:bulk-status, act:bulk-project`. Settings written: `density`, `filters`, `somedaySections`. Stored: `layout details:`, `layout group:`, `layout navFolded`, `layout sort:`. Strings: `bulk.*`, `common.*`, `date.*`, `keys.*`, `trash.*`. Tests: extension-order.smoke.js, r12.smoke.js, r10-views.smoke.js. Round 10: Reference search narrows while typing; bulk Move to… has Undo and Someday: New section…; the Vim help lists h / l.
- `js/core/flush-pending-writes.js` (start-up; `FDX`): Flush pending writes before the page goes away (window.flushPendingWrites. ACT: `fd-set`, `fd-set-sel`. Tests: fixes-data.smoke.js, globals.smoke.js*.
- `js/core/url-scheme.js` (start-up): URL scheme: one input gate, then add / update / show / json / pair, Things parameters (window.trellisUrlAction / trellisOpenLink; prefix fx). Every link passes `FixesUI.gate(action, params, raw)` first (known actions and parameter names only, typed and length-capped values, NFC, no control characters or prototype keys, app-scheme callbacks only); creating (add, add-project, json create, paste) needs the URL token or a paired link provider's token (`token=`, js/core/link-providers.js), update and json updates the URL token as before. Limits in one place: `FixesUI.LINK_LIMITS`. Tasks made by a link: activity[0] `by: "link"`, `via: <client>`. ACT: `fx-url-new`, `fx-url-off`, `fx-url-copy`. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: fx-url`. Settings written: `urlToken (not in SYNC_KEYS)`. Fills: `FixesUI` (`gate`, `parseLink`, `whenPatch`, `cbScheme`, `ctEq`, `rateOk`, `runCreate`, `LINK_LIMITS`, `LINK_VALUES`, `lastLink`). Strings: `fx.url*`, `fx.lpLoading`. Tests: fixes-ui.smoke.js, link-providers.test.js (LPV-01…16), link-providers.smoke.js (LPS-01…02).
- `js/core/url-scheme-section.js` (lazy, loaded by `js/core/url-scheme.js Lazy.group("fx-url")`): Settings → URL scheme: the section's HTML (section fx-url), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/core/url-scheme.js, which hands the names it needs over in Lazy.ctx("fx-url").
- `js/views/view-subs.js` (lazy, Lazy group "filterbuilder" of `js/projects/project-views.js`; `ViewSubs`): subscribe to a saved filter. An entry of `settings.filters` keeps `sub` = `{enter, daily, ran}` (a new field). A `Store` `change` listener (not for `load`, `migrate`, `restore`, `sandbox`, `import`; changes that arrive by sync count) looks 800 ms later for tasks new to each subscribed view and sends one `trellis:notify` event of kind `view` (`route`, `title`, `text`) per view, which `js/plane/work-items.js` puts in the Notifications inbox; the first look only remembers. A timer sends the daily summary once per day and keeps the day in `sub.ran`. An `AFTER` entry puts the choice `.vsub-bar` (`data-act-change="vsub-set"`) first on a saved filter's page. `ViewSubs.diff`, `ViewSubs.scan`, `ViewSubs.daily`, `ViewSubs.changed`. Tests: `test/industry-gaps.smoke.js` IG-29, `test/industry-gaps.test.js` IGU-24.
- `js/core/html-tag.js` (lazy, loaded by js/core/ui-lazy.js before the files of any Lazy group, so every group's files can use it; `HtmlTag`): the `html` tagged template. Every interpolated value is escaped with core.js `esc` unless it is already safe markup: an `html` result (templates nest), an array (each item by the same rule, joined) or `raw(s)`. `raw` is only for markup safe by construction (this tag's or the sanitizer's output, `ic()` icons, helpers that build from constants and escaped values), never for user, file, server or network text. `rawOf(f)` wraps such a helper so its results come back through `raw`. Not a URL check, not for unquoted attributes, `<script>` or `<style>`. Returns a frozen SafeHTML: `String(x)` gives the markup. A file takes it inside its own function (`const { html, raw } = HtmlTag;`); a file whose code runs at the top level, such as js/tasks/drawer-ui.js, takes it with `var` (so does js/calendar/calendar-page.js), since its names are then globals that another such file declares too and a second `const` would stop that file loading (html-tag.test.js HT-86). Used by the Plane pages group: js/plane/plane-pages.js (project settings, the cycle, module, analytics and stickies pages, the cycle and module dialogs) and js/plane/types-pages.js (work item types, epics, initiatives); the Home page group: js/plane/home-ui.js (custom analytics, the Home page and its built-in widgets) and js/plane/home-widgets.js (quick links, dashboards, the edit-link dialog, status updates, the Add a widget bar), js/objects/files.js (the Files library, a file's page, the delete dialog, previews; js/objects/objects.js loads the tag first through lzSrc) and the AI builder: js/ai/ai-build.js (the review list and Starter space dialog), ai-context.js (the context pickers) and ai-canvas.js (the whiteboard AI dialogs); js/ai/chat.js and ai-writer.js load the tag first; and the devices group: js/sync/devices-ui.js (the Devices section, the removal and activity notices, the Remove dialog and both pairing dialogs); and the review group: js/review/review-wizard.js (the weekly and daily review wizards and the review overview); and the clarify group: js/review/clarify.js (every Clarify step, Quick mode and the inbox zero screen); the publish group: js/notes/docs-publish-ui.js (the Share dialog, the share chooser and Settings → Published to the web); the agendas group: js/review/agendas.js (the Agendas pages, the Minutes panel, its dialogs, the drawer additions and the People page button); the docsorg group: js/notes/docs-org-ui.js (All docs, tag, collection and folder pages, the Add docs picker and the organising dialogs); the zkview group: js/notes/zettel-views.js (the slip-box tabs, a note's head and panel, the hover preview and the slip-box dialogs); the zettelkasten group: js/notes/zettel-more-ui.js (the table and card views, the register, statistics, settings, CSS snippets, properties, note tools and their dialogs); the gallery group: js/tasks/template-gallery-categories.js (the template gallery on the Templates page and in its dialog, the preview and the Use dialog); the editor group: js/notes/zettel-note-tools.js (the note head's ID, link, word goal and source tools, the sidebar outline and local graph, the ID and goal dialogs, query results, source mode and the #tag list; the footnote splice keeps its own escaping) , js/notes/docs-views.js (the peek dialog, the linked-doc view switch, page info and a journal page's activity) and js/notes/wikilinks.js (the [[ picker and the Aliases row), js/notes/docs-code-blocks.js (the code block bar's buttons), js/notes/pages-view.js (the page and task page bodies, their blocks and linked views, and the page dialogs); the pjpages group: js/projects/project-pages-ui.js (the Projects page, the project and saved filter headers, the list, board and table views and the views, project, area and saved filter dialogs), the "ai" group's js/ai/ai-writer.js (the AI writer, the picture dialog, the AI Settings section, the AI fields, AI chat, the search overview and meeting notes), js/plane/dashboards.js (the dashboards and the Your work page; loaded on first use by js/plane/home-widgets.js, which fetches js/core/html-tag.js first), js/objects/objects-ui.js (the property editors and panel, the featured lines, the objects dialogs, the Library and the type pages; loaded by OM.ui() in js/objects/objects.js, which fetches js/core/html-tag.js first), js/objects/objects-views.js (the object views, their settings, queries and the Library objects tab; loaded with it), js/objects/objects-dates.js and objects-graph.js (the page of a day and the global graph's settings bar; loaded with it); the connectors group: js/integrations/jira-omni.js (the task drawer's Jira and OpenProject sections, the Jira page, Settings → Integrations and the import dialogs; drawerSection, jiraPage and settingsHTML still return strings); the timetracking group: js/tasks/time-tracking-ui.js (Finish day and week, the Worklog and its export, Settings → Time tracking; the settings still go through Pipes "sp:settings" as a string); the planeimport group: js/plane/importers.js (the Jira, Linear and Asana import wizard); the drawer group: js/tasks/drawer-ui.js (the task drawer and the Link a task dialog; the Jira section, notes markdown, attachments and repeat controls come in as markup); the calendar group: js/calendar/calendar-page.js (the month, week, day and schedule grids, the toolbar, capacity and the Plan panel; calToolbar and calCapBase still return strings, and a Pipes "cal:cap" stage's chip comes in as markup); the places group: js/projects/places.js (the Nearby page and the place editor; text handed to emptyHTML and groupHTML, which take markup, is still escaped with esc); the whiteboard group: js/whiteboard/edgeless-templates.js (the Templates dialog, Save as template and the whiteboards list) and js/whiteboard/edgeless-inspector.js (the top bar, tool bar, zoom bar, the colour and select controls of the inspector and the board's menus; R.btn, R.swatches and R.selectBox still return strings, which the other whiteboard files add to their own markup, and a hook's markup and a button's extra attributes come in as markup); the database group: js/projects/database-ui.js, all of it (the property editors, the drawer's Properties section, the relation search, the cell dialog and the property manager; the grid with its inline editors, column picker, groups and calculations; then the board, gallery, feed, form, chart and calendar views, each of which still returns a string, as do the cards the gallery edits; AFDB.editorHTML, the drawer section and a grid row (for W11P.win) still return strings, a property type's render and pmRow, a pmExtras row, a column's cell, propsBtn and groupSelect come in as markup, and a list value in a text field reads a,b as before); the settingspage group: js/settings/settings-page.js (the Settings page: each category's frame, the built-in sections and their controls, the theme, sidebar and About sections; a section still returns a string, as the targeted redraw compares them, Flows' swc and b and other files' sections come in as markup, and the two labels handed to swc, which writes them as they are, are still escaped with esc); the cite group: js/notes/citations.js (citation chips, the References section, the hover card, the @ list and the bibliography page; the text splice around chips keeps its own escaping); the importers group: js/io/import-preview.js (the import preview, the Obsidian options, the progress chip and the progress, result, cancelled and error dialogs); the ttpages group: js/views/smart-list-pages.js (the Countdowns page, the habit calendar, the focus note and Reschedule overdue dialogs; the page titles handed to the start-up groupHTML / emptyHTML helpers stay escaped by hand, as those helpers take escaped text); and the taskwarrior group: js/taskwarrior/reports-ui.js (the Report view and its options, History and burndown with their charts) and js/taskwarrior/timers-and-stats-ui.js (Active timers, the statistics, the properties report and the interval dialog); the docsai group: js/notes/docs-ai-ui.js (the page AI tools' dialogs, the slides deck and the chat panel); the plugins group: js/integrations/plugins-api.js (the plug-in dialogs and the shared plug-ins section); the flowsdata group: js/review/flows-data.js (the Settings → Data export, restore and import dialogs); the omniproject group: js/integrations/omniproject.js (the OmniProject section); the sppages group: js/tasks/time-tracking-pages.js (the Habits and Boards pages, the board editor and the counter note dialog); the nextcloud group: js/integrations/nextcloud.js (the Nextcloud and CalDAV section and the file picker); the acct group: js/sync/account.js (the hosted Account section and its dialogs); in the plugins group js/integrations/plugin-packages.js (the plug-in packages section: the review and the catalogue); the workspace group: js/integrations/workspace.js (the Microsoft 365 and Google Workspace section and Link a cloud file); in the ai group js/ai/chat.js (the saved chats, the answer actions, Add to page and the AI builder's switch, button and context options); the ai group js/ai/voice-capture.js (the Voice capture section and Ramble's keep-the-recording switch); the ai group js/ai/ramble.js (the Ramble dialog and its quick-add button); the ai group js/ai/copilot.js (the task panel's Suggestions box); the comments group: js/notes/docs-comments-ui.js (the comment panel and the Comment button); in the calendar group js/calendar/external-calendars-ui.js (Settings → External calendars and the Link calendar event picker), js/calendar/subscriptions-ui.js (the calendar subscriptions section), js/calendar/holidays.js and js/calendar/week-numbers.js (the holiday, lunar date and week number marks and their Settings sections); in the plugins group js/integrations/plugin-commands.js (the plug-in commands section, the task menu entries and the plug-in catalogue); the plugins group js/integrations/plugin-runner.js (the plug-ins section); the history group: js/notes/docs-history-ui.js (the page history dialog); the filterbuilder group: js/views/filter-builder.js (the filter builder and Manage views' Build filter button); and the spvpages group: js/tasks/spv-pages.js (the Recurring tasks page and the notification history); the calsync group: js/calendar/two-way-sync.js (the two-way calendar sync section); the sweep group: js/review/mind-sweep.js (Mind Sweep and Paste a list); the gtasks group: js/integrations/google-tasks-ui.js (the Google Tasks sync section); the w5d-mail group: js/tasks/email-reminders-ui.js (the e-mail reminders section); the slack group: js/integrations/slack.js (the Slack section); the trackers group: js/integrations/tracker-sources.js (the Add a source form's account field and each issue source's title, project and label fields); the obsidian group: js/integrations/obsidian-watch.js (the Obsidian vault section); the activity group: js/projects/activity-log-ui.js (the Activity page; the empty state's text stays escaped for emptyHTML, which takes markup); the vwpages group: js/views/views-pages.js (the History, Trash and Progress pages; a group's label stays escaped for groupHTML, which takes markup); the taskwarrior group: js/taskwarrior/shortcuts.js (the user shortcuts section; its html() is sectionHTML inside the file, so the tag keeps its name); the reports group: js/views/reports.js (the Impact and energy charts, the Summary page, the worklog and Finish day buttons); the pnpages group: js/tasks/planning-pages.js (the Forecast and the Projects outline; the group titles stay escaped for groupHTML, which takes markup); the gantt group: js/projects/project-gantt.js (the Gantt view and the Timeline; the undated list's label stays escaped for listHTML, which takes markup); and the cite group: js/notes/citation-styles.js (Settings → Citation styles). Tests: html-tag.test.js (HT-01…14: the tag and identical output of the converted functions), html-tag.smoke.js (HT-15 to HT-33 and HT-35 to HT-94: the Home and Plane pages files, js/sync/devices-ui.js, js/review/review-wizard.js, js/review/clarify.js, js/notes/docs-publish-ui.js, js/review/agendas.js, js/notes/docs-org-ui.js, js/notes/zettel-views.js, js/notes/zettel-more-ui.js, js/tasks/template-gallery-categories.js, js/notes/zettel-note-tools.js, js/notes/citations.js, js/io/import-preview.js, js/views/smart-list-pages.js, js/taskwarrior/reports-ui.js, js/taskwarrior/timers-and-stats-ui.js, js/notes/docs-ai-ui.js, js/integrations/plugins-api.js, js/review/flows-data.js, js/integrations/omniproject.js, js/tasks/time-tracking-pages.js, js/integrations/nextcloud.js, js/sync/account.js, js/integrations/plugin-packages.js, js/integrations/workspace.js, js/ai/chat.js, js/notes/docs-comments-ui.js, js/calendar/external-calendars-ui.js, js/integrations/plugin-commands.js, js/notes/docs-history-ui.js, js/views/filter-builder.js, js/tasks/spv-pages.js, js/calendar/subscriptions-ui.js, js/calendar/two-way-sync.js, js/review/mind-sweep.js, js/integrations/google-tasks-ui.js, js/notes/docs-views.js, js/integrations/plugin-runner.js, js/ai/voice-capture.js, js/tasks/email-reminders-ui.js, js/integrations/slack.js, js/integrations/tracker-sources.js, js/integrations/obsidian-watch.js, js/notes/wikilinks.js, js/projects/activity-log-ui.js and js/ai/ramble.js, js/views/views-pages.js, js/taskwarrior/shortcuts.js, js/views/reports.js, js/tasks/planning-pages.js, js/projects/project-gantt.js, js/notes/citation-styles.js, js/ai/copilot.js, js/calendar/holidays.js, js/calendar/week-numbers.js, js/notes/docs-code-blocks.js, js/notes/pages-view.js, js/projects/project-pages-ui.js, js/ai/ai-writer.js, js/plane/dashboards.js, js/objects/objects-ui.js, js/objects/objects-views.js, js/objects/objects-dates.js, js/objects/objects-graph.js, js/integrations/jira-omni.js, js/tasks/time-tracking-ui.js, js/plane/importers.js, js/tasks/drawer-ui.js, js/calendar/calendar-page.js, js/projects/places.js, js/whiteboard/edgeless-templates.js, js/whiteboard/edgeless-inspector.js, js/projects/database-ui.js, js/settings/settings-page.js, compared in the page).
- `js/core/link-providers.js` (lazy, loaded by `js/core/url-scheme.js` with lzJS; `LinkProviders`): Link providers: the apps allowed to add tasks through trellis:// links, their pairing (`trellis://pair?client=…[&x-success=…][&x-error=…]`, one dialog at a time), 32-byte tokens stored as SHA-256 only in device meta `linkProviders` (never synced, exported or backed up), expiry (7 / 30 / 90 / 365 days), revocation, "Ask each time" / "Add silently", the per-provider rate limit, the Settings list and the exact schema of the json command (`checkJson`). Provider tokens are create-only. ACT: `form:lp-pair`, `lp-pair-deny`, `form:lp-ask`, `lp-ask-no`, `lp-token-copy`, `lp-revoke`, `lp-revoke-all`, `lp-mode`, `form:lp-manual`. Stored: `meta linkProviders`. Strings: `lp.*` (locales/lazy.json). Tests: link-providers.test.js (LPV-xx), link-providers.smoke.js (LPS-xx).
- `js/core/sandbox.js` (start-up): Sandbox: sample data in memory, never saved or synced, with Reset and Exit (W5BUI.enterSandbox; window.W5B_SANDBOX; prefix w5b). ACT: `w5b-sb-open`, `w5b-sb-go`, `w5b-sb-reset`, `w5b-sb-exit`. Registers: `SETTINGS_SECTIONS`, `Hooks: sync:before`. Tests: wave5-big.smoke.js.
- `js/core/sandbox-section.js` (lazy, loaded by `js/core/sandbox.js Lazy.group("w5b-sandbox")`): Settings → Sandbox (sample data): the section's HTML (section w5b-sandbox), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/core/sandbox.js, which hands the names it needs over in Lazy.ctx("w5b-sandbox"). Loads lazily: the Lazy group "w5b-sandbox" (js/core/sandbox.js), when Settings first draws the section. Tests: test/wave5-big.smoke.js.
- `js/core/sandbox-samples.js` (start-up): Sandbox samples, localised, with checklists (W6U_SB_FILL. Tests: wave6-ui.smoke.js.
- `js/core/render-while-focused.js` (start-up): Rendering while a field has focus: the body re-renders at once after a Feed post or a view setting change while a field keeps focus; go() blurs a page editor (prefix w9u; W9U is the merged … Registers: `Hooks: route:change`. Tests: wave9-ui.smoke.js.
- `js/core/save-safety.js` (start-up): Save-failure banner with Try again, instead of a passing toast. ACT: `w10u-save-retry`, `w10u-save-hide`. Registers: `Store.on`, `Hooks: save:failed`. Tests: extension-order.smoke.js, wave10-ui.smoke.js, save-errors.smoke.js.
- `js/core/render-perf.js` (start-up; `W11P`): Render passes (one scan of S.tasks per pass), windowed long lists, boards and tables, slip-box index reuse, graph layout in a worker (W11P. Fills: `RenderPass` (`enter`, `leave`, `drop`; layers `body`, `side`, `row`, `counts`, `kb`). Registers: `Layers: engine:laterMap, zk:index, afp:write, zk:write`. Strings: `sub.*`. Tests: extension-order.smoke.js, globals.smoke.js*, perf-app.js, perf-w11p.smoke.js, live-upload-switch.smoke.js*.
- `js/core/legacy-globals.js` (start-up, last): the old global names as read-only aliases of their descriptive names (docs/RESTRUCTURE-PLAN.md §4, clean code audit A11 step 7): core: `W11P` → `RenderPerf`, `W5B_SANDBOX` → `Sandbox.active`; calendar: `W7Lunar` → `Lunar`; i18n: `I18nX` → `Languages`; sync: `W12C` → `LiveUploadSwitch`; taskwarrior: `TW2` → `TwTimers`, `TW2UI` → `TwTimersUI`; integrations: `GX` → `Sources`, `GXUI` → `SourcesUI`, `W12S` → `IssueSourcesMore`; io: `IOX` → `ImportFormats`, `IOXUI` → `ImportUI`; notes: `DocsR2` and `DXR` → `DocsViews`, `W9P` → `PagesStore`, `W11N` → `NoteTemplates`, `W11NCore` → `WikiLinks`, `W11S` → `Search`, `W11Query` → `SearchQuery`, `W11Bib` → `Citations`, `W12N` → `ZettelTools`, `W12Csl` → `Csl`; tasks: `W13C` → `LinkTitles`; projects: `W13B` → `ProjectTools`; tasks: `W13A` → `InlineRename`, `W13AX` → `InlineRenameParts`, `W10D` → `ServerFeatures`. Each alias is a getter that reads the new global (undefined until it exists) and can't be reassigned. App code uses only the new names; tests may keep the old ones. Tests: legacy-globals.test.js (LG-01 to LG-03).
- `js/core/a11y.js` (lazy, loaded by `js/core/ui-layout.js Lazy.group("a11y")`; `A11y`): Keyboard and screen-reader glue for WCAG 2.2 AA, with dialog names, focus trap and return, keyboard row focus, tab arrows and a sync live region. Registers: `MODAL_AFTER`, `Hooks: capture:open, capture:opened, drawer:open, drawer:closed, render:end`, `AFTER`, `Pipes: modal:html`. Tests: a11y-audit.smoke.js.
- `js/core/tab-writer.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("tabs")`): One writer tab and change notices between tabs. Registers: `Store.on`. Tests: features.smoke.js, tab-writer.smoke.js.

**See also:** [Store contract](#4-store-contract) (section 4), [Data model](#3-data-model) (section 3), [Extension points](#5-extension-points) (section 5).

#### Sandbox

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Sandbox** (Mindwtr A18): `W5BUI.enterSandbox()` sets `Sandbox.active` (js/core/core-persist.js) and swaps `store` for a no-op backend (`Sandbox.useStore`), replaces `S.tasks/S.projects/S.settings` with
sample data (ACT.examples plus a few more; preference keys kept), detaches the live-storage subscription and sets
`window.W5B_SANDBOX`. Sync (`syncNow`), reminders, recovery snapshots, automatic backups (io-extra checkDue), calendar two-way
sync and task sources refuse to run. Reminders and digests: `checkRemindersNow` (js/tasks/reminders.js) returns at once while
`Sandbox.active`, so every caller stops there (js/core/main.js's 15 s timer and its first check, visibilitychange, `checkReminders`,
js/tasks/date-only-reminders.js), and reminder times are claimed empty (js/projects/workspace-isolation.js). Recovery snapshots:
the snapshot taker itself (js/io/recovery-snapshots.js `recoverySnapshot`) returns null, so no path saves the sample data
(`window.recoverySnapshot`, `recoverySnapshots.take` and js/views/view-options.js's held copy with the TaskNotes export, the
file's own bulk-delete, retention and rollback snapshots); Settings → Recovery snapshots → Take a snapshot now shows the toast
`mg.recSandbox` (“Snapshots are off in the sandbox.”) and saves nothing. Pinned by XO-49 (app/test/extension-order.smoke.js). Reset rebuilds the samples; Exit (or any reload) returns to the library, which was never touched.

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- Sandbox: js/core/sandbox.js `fillSandbox` calls `window.W6U_SB_FILL()`, which adds checklists and passes sample names through
  `w6u.sb.*` keys.

#### Render performance

*From the old contract, "Wave 11 performance at scale (wave11-perf.js, prefix w11p)":*

- **Benchmark**: `npm run perf` (scripts/perf.js → app/test/perf-app.js; not in `npm test`), data from app/test/perf-data.js (10,000
  tasks / 50 projects, one with 2,000 tasks; 5,000 slip-box notes with ~15,000 links; 500 pages; a year of tracked time), stored in
  IndexedDB (`TRELLIS_PLATFORM = "pwa"` set before load), served by the real sync server. Budgets and the pre-wave baseline:
  app/test/perf-budget.json; a metric fails above budget + 20 % (`PERF_TOLERANCE`). Behaviour tests: test/perf-w11p.smoke.js (W11P-01…07).

- **Render passes**: `render` / `renderBody` / `renderSide` / `renderDrawer` run as one pass; `all()` (core.js `ALL_MEMO`) scans
  `S.tasks` once per pass and returns a copy per call; `saveTask`, `createTask`, `trashTask`-style writes, `applySnapshot`,
  `inAllWorkspaces` drop the scan. `counts()` is computed once per pass. Code that mutates `S.tasks` in place *during* a render and
  reads `all()` again in the same pass must go through those functions.
- **Windowed lists**: inside `renderBody`, `rowHTML` returns full rows for the first 150 rows (and the open task) and light rows after
  that: `<div class="row w11p-ph" data-act="open" data-id>` with the title. Boards (js/projects/project-pages.js cards), tables (js/projects/project-pages.js,
  js/projects/database.js grids) and the Pages sidebar tree use `W11P.win(items, render, {kind: "card"|"tr"|"nav", keep})` (lists of more
  than 1.5× the limit only). Light items become full when near the screen (IntersectionObserver, one target in 8), when the keyboard
  lands on them (`kbMove`) or get focus; `W11P.hydrateAll()` fills every one (tests, printing). Code that walks `.row[data-id]` sees
  every task; code that needs a row's inner controls on a far row should call `W11P.hydrate(el)` first. Rows and cards use
  `content-visibility: auto`.
- **Other fixes**: js/notes/pages.js page tree in one pass (was O(n²): 25 s with 5,000 notes); js/notes/zettel.js `index()` reused within
  a task (`ZK.ixCool()` ends it; AFP writes call it); slip-box graphs over 600 notes are laid out in a Web Worker
  (`W11P.layoutAsync`, main-thread fallback), with a provisional 8-iteration layout first; Date#toLocale*String formatters cached
  (js/i18n/languages.js); js/projects/sidebar-drag.js placeholder fitting no longer forces a layout on wide windows.

#### Script preloads and CSP

*From the old contract, "Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c)":*

- **Script preloads**: the page's meta Content-Security-Policy turns off Chromium's preload scanner, so `index.html` carries a
  generated `<link rel="preload" as="script">` block right after the CSP (every local script, and the pinned CDN scripts with
  their SRI). **After adding, removing or reordering a `<script src>` tag run `node scripts/preload-sync.js`**
  (test/live-upload-switch.test.js W12C-N03 fails otherwise). scripts/build-web.js drops the CDN preloads (builds use app/vendor).

#### Storage seam

*From the old contract, "Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c)":*

- **Plain-page storage overflow** (js/core/storage.js `LocalStorageStorage`, kind still `"local"`): a quota error on the blob moves
  everything to IndexedDB database `trellis-web` (stores tasks / projects / pages / kv, written completely first), then sets
  localStorage `trellis-backend-v1 = "idb"` and removes the blob; loads with that marker read IndexedDB and move small data
  (< 1 M characters of JSON) back to the blob. `where()` → `"localStorage" | "indexeddb"`. "Storage is full" only when
  IndexedDB fails too. Device meta stays in localStorage. Persist calls and Store events are unchanged.

<a id="feature-sync"></a>

### 6.2 sync: Sync runtime and providers, delta sync, CRDT clocks, live push and upload, encryption, sync server API

Folder `app/js/sync` ([code map](../docs/CODEMAP.md#area-sync)). One place for every path that moves records between devices and servers.

Moves records between this device, other devices and servers: the snapshot merge (lib/sync-merge.js, shared with the server), sync providers and encryption (js/sync/sync.js), per-field clocks and the op log (js/sync/crdt.js), nested-array and text merge (lib/crdt-fields.js), delta sync (lib/sync-delta.js, js/sync/sync-delta.js), live push and live upload, Dropbox files, and the sync server's REST API as the app uses it. Persisted: device meta (sync, tombstones, settingsTrack, settingsEdits, syncGroups, the op log), the snapshot fields `settingsMeta` / `settingsTombstones`, record `_clk`.

**At a glance** (`node scripts/contract-check.js --glance sync` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `lib/crdt-fields.js` (start-up; `TrellisCrdtFields`): Trellis CRDT step 2: nested arrays merged per item and text merged per block (docs/REFACTOR-PLAN.md section 5; CONTRACT.md "Nested arrays and block text"). Pure: no I/O, … Tests: crdt-converge.test.js, crdt-fields.test.js, edgeless-merge.test.js, edit-merge.test.js, globals.smoke.js*, resurrect-sync.smoke.js, sync-merge.test.js, uda.test.js.
- `lib/sync-merge.js` (start-up; `TrellisSyncMerge`): Trellis sync merge: the pure snapshot merge shared by the app and the sync server (docs/REFACTOR-PLAN.md section 5, "the pure merge kept in lib/"; CONTRACT.md "Store … Tests: crdt-converge.test.js, crdt-fields.test.js, crdt.test.js, edgeless-merge.test.js, edit-merge.test.js, features.test.js, g-collab.smoke.js*, globals.smoke.js*, hlc.test.js, io-more.smoke.js*, p2p-converge.test.js, p2p-gc.test.js, r16.test.js, deep-nesting.smoke.js*, safe-json.test.js, settings-meta.smoke.js, settings-meta.test.js, sync-delta-client.test.js, sync-delta-enc.test.js, sync-delta.test.js, sync-merge.test.js, uda.test.js.
- `js/sync/sync.js` (start-up; `TrellisSync`): Trellis sync layer — shared by the artifact and the native/PWA builds. Snapshot: {format:"trellis-sync", version:1, deviceId, deviceName, savedAt, tasks:{id:task}, … Registers: `Store.on ×2`, `Layer points: syncEnc.rotate, sync:prepare`. Stored: `meta deltaSync`, `meta p2p`, `meta settingsEdits`, `meta sync`, `meta syncGroups`, `meta webdav`, `trellis-blob-enc-v1`, `trellis-blob-iv-v1`. Tests: database-views.smoke.js*, page-tree.smoke.js*, choices.smoke.js*, crdt-converge.test.js, docs-publish.smoke.js*, envelope4.test.js, extension-order.smoke.js*, features.smoke.js*, globals.smoke.js*, phrase-sign-in.smoke.js, integrations-extra.test.js, sync-interrupted.smoke.js, atrest.smoke.js*, key-derivation.smoke.js*, key-derivation.test.js, sync-failover.test.js, org-extra.smoke.js*, org-extra.test.js, pages-parity.smoke.js*, parity.smoke.js*, parity2.smoke.js*, peer-proto.test.js, presets.smoke.js*, redteam-client.smoke.js*, redteam-crypto2.smoke.js*, redteam-crypto2.test.js, deep-nesting.smoke.js*, restored-notice.smoke.js, resurrect-sync.smoke.js*, safe-json.test.js, settings-meta.smoke.js, settings-meta.test.js, spaces-e2e.test.js, sync-channels.test.js, sync-crypto.test.js, sync-delta-enc.test.js, sync-merge.test.js, sync.test.js, taskwarrior-r4.smoke.js*, ui-extra.smoke.js*, w13-org.smoke.js*, w13-tasks.smoke.js*, w13-wave-e.smoke.js*, wave10-data.smoke.js, sync-block-merge.test.js, search-citations.smoke.js*, render-safety.smoke.js*, render-safety.test.js, wave5-big.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, wave9-pages.smoke.js*, wave9-pages.test.js, zettel.smoke.js*.
- `lib/sync-delta.js` (start-up; `TrellisSyncDelta`): Trellis delta sync: fine-grained record operations and how they apply (docs/REFACTOR-PLAN.md section 5, "What the delta protocol step still needs"; CONTRACT.md "Delta … Tests: oplog.test.js, p2p-converge.test.js, sync-delta-client.test.js, sync-delta.test.js.
- `lib/hlc.js` (start-up; `TrellisHLC`): Trellis hybrid logical clock (docs/REFACTOR-PLAN.md section 5, "Where the CRDT step starts". Stored: `meta hlcNode`. Tests: contract.test.js, crdt-converge.test.js, crdt-fields.test.js, crdt.test.js, envelope4.test.js, globals.smoke.js*, hlc.test.js, oplog.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, peer-proto.test.js, r14.test.js, r15.test.js, r16.test.js, roster.test.js, sync-channels.test.js, sync-delta-client.test.js, sync-delta-enc.test.js, sync-delta.test.js.
- `js/sync/crdt.js` (start-up; `TrellisCrdt`): Trellis per-field clocks and op log (CRDT step 1) Stored: `meta crdt`, `meta deltaSnapGen`, `meta hlcFloor`, `meta hlcLast`. Tests: crdt-converge.test.js, crdt-fields.test.js, crdt-sync.smoke.js*, crdt.test.js, delta-sync.smoke.js*, edgeless-merge.test.js, edit-merge.test.js, globals.smoke.js*, oplog.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, p2p.smoke.js*, space-view-state.smoke.js*, spaces.smoke.js*, sync-channels.test.js, sync-delta-client.test.js, sync-delta-enc.test.js, sync-delta.test.js, uda.test.js.
- `js/sync/edit-merge.js` (start-up; `EditMerge`): Open editors and synced changes (round-3 audit fix, docs/benchmarks/FULL-PLANE.md bug 2. Registers: `Store.on`, `Store.intercept`. Strings: `em.*`. Tests: edit-merge.test.js.
- `js/sync/sync-delta-state.js` (start-up; `TrellisDeltaSync`): the bookkeeping of delta sync (`nodeKey`, `wsMeta`, `markFull`, `ackOf`) and `load()` for the engine. Tests: sync-delta-client.test.js, sync-channels.test.js, delta-sync.smoke.js.
- `js/sync/sync-delta.js` (lazy, loaded by `js/sync/sync-delta-state.js` `TrellisDeltaSync.load()` before the first sync with a server, a shared space or a device; adds `TrellisDeltaSync.create`): Trellis delta sync, the device side (CONTRACT.md "Delta sync". Stored: `meta deltaNodeKey`, `meta deltaSnap`, `meta deltaSync`, `meta oplogSeq`, `meta oplogTrunc`, `meta settingsTombstones`, `meta settingsTrack`, `meta syncGroups`, `meta tombstones`. Tests: crdt-converge.test.js, delta-sync.smoke.js, perf-app.js, perf-w11p.smoke.js, spaces-e2e.test.js, sw-cache.smoke.js, sync-channels.test.js, sync-delta-client.test.js, sync-delta-enc.test.js, wave10-data.smoke.js.
- `js/sync/trellis-sync-http.js` (start-up; `TrellisSyncHttp`): Trellis Sync client providers (browser + Node 18+, no dependencies) Tests: sync-failover.test.js, sync-failover.smoke.js, render-safety.test.js.
- `js/sync/sync-selfhosted.js` (start-up): Trellis Sync Server provider for the claude.ai page.
- `js/sync/sync-settings.js` (start-up): Sync settings and runner, sync encryption, connector helper (PX) ACT: `form:px-enc-on`, `px-enc-forget`, `form:px-enc-join`, `form:px-enc-unlock`, `px-enc-remember`, `px-rp-off`, `rp-open`, `px-enc-lock`, `px-enc-off`, `px-sync-provider`, `px-sync-devname`, `px-sync-auto`, `px-sync-now`, `px-enc-older`, `px-enc-older-go`, `md-restore`, `px-diag`, `px-diag-save`. Registers: `Hooks: task:saved`. Strings: `common.*`, `dev.*`, `diag.*`, `enc.*`, `pwq.*`, `px.*`, `r10c.*`, `rp.*`, `sync.*`. Tests: features.smoke.js, phrase-sign-in.smoke.js, key-derivation.smoke.js, w13-wave-e.smoke.js.
- `js/sync/settings-sync-groups.js` (start-up): Settings → Sync: choose which settings groups this device sends and receives (meta syncGroups; prefix ox). Loads at start-up (index.html). Registers: SETTINGS_SECTIONS … ACT: `ox-sync-group`. Registers: `SETTINGS_SECTIONS`. Stored: `meta syncGroups`. Strings: `cho.*`. Tests: org-extra.smoke.js.
- `js/sync/settings-sync-groups-section.js` (lazy, loaded by `js/sync/settings-sync-groups.js Lazy.group("ox-sync")`): Settings → Sync → Settings that sync: the section's HTML (section ox-sync), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/sync/settings-sync-groups.js, which hands the names it needs over in Lazy.ctx("ox-sync").
- `js/sync/auto-sync.js` (start-up): Auto-sync on the claude.ai page. ACT: `gx-auto-open`. Registers: `SETTINGS_SECTIONS`, `Pipes: gcal:raw`. Strings: `gt.*`, `lzf.*`. Tests: features.smoke.js, integrations-extra.smoke.js, diagnostics.smoke.js, wave9-data.smoke.js.
- `js/sync/server-on-web.js` (start-up): The Trellis Sync server on the plain web page, with "Allow insecure connections" (W5D. ACT: `w5d-ha-main`, `w5d-srv`, `w5d-srv-insecure`. Registers: `Hooks: render:after`. Tests: sync-failover.smoke.js, w13-wave-e.smoke.js, render-safety.smoke.js, wave5-data.smoke.js.
- `js/sync/devices.js` (start-up; `TrellisDevices`): Devices: per-device sync credentials, remote removal and pairing, the start-up part (prefix dv, strings dev.*; package j-devices; docs/SECURITY-MODEL.md "5d. Devices"; … Registers: `SETTINGS_SECTIONS`, `Hooks: sync:after, devices:event, syncEnc:switched`, `Layers: sync:prepare, syncEnc.rotate`, `SETTINGS_CATEGORY_OF: dv-devices`. Strings: `dev.*`. Tests: features.smoke.js, device-pairing.test.js, key-derivation.smoke.js.
- `js/sync/http-banner.js` (start-up): A banner while syncing over plain HTTP, dismissible per destination (W6D. ACT: `w6d-http-hide`. Registers: `AFTER`. Tests: wave6-data.smoke.js.
- `js/sync/server-api.js` (start-up): The user's sync server for the app (W9P. ACT: `form:w9p-tok-new`, `w9p-tok-del`, `w9p-tok-copy`, `w9p-tok-done`. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: w9p-tokens`. Tests: live-upload-switch.smoke.js, wave9-pages.smoke.js.
- `js/sync/live-push.js` (start-up): Live push from the sync server. Registers: `SETTINGS_SECTIONS`, `Hooks: sync:after, tracking:after`. Tests: sw-cache.smoke.js, wave10-data.smoke.js.
- `js/sync/live-push-section.js` (lazy, loaded by `js/sync/live-push.js Lazy.group("w10d-push")`): Settings → Sync → Live push: the section's HTML (section w10d-push), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/sync/live-push.js, which hands the names it needs over in Lazy.ctx("w10d-push").
- `js/sync/live-upload.js` (start-up): Upload at once while the live channel to a Trellis Sync server is connected (W11P.upload / setLiveUpload. Registers: `SYNC_HOOKS.start`, `Store.on`. Tests: perf-w11p.smoke.js.
- `js/sync/sync-safety.js` (start-up): Sync warnings (files left out. ACT: `form:w11x-rot`. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: w11x-rot`. Strings: `dev.*`, `w11x.*`. Tests: render-safety.smoke.js.
- `js/sync/sync-safety-section.js` (lazy, loaded by `js/sync/sync-safety.js Lazy.group("w11x-rot")`): Settings → Sync → Key rotation: the section's HTML (section w11x-rot), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/sync/sync-safety.js, which hands the names it needs over in Lazy.ctx("w11x-rot").
- `js/sync/live-upload-switch.js` (start-up; `W12C`): Trellis wave 12, builder A. ACT: `w12c-live`. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: w12c-live`. Stored: `meta w11pLiveUpload`. Strings: `w12c.*`. Tests: storage-full.smoke.js*, live-upload-switch.smoke.js, live-upload-switch.test.js.
- `js/sync/account.js` (lazy, loaded by `js/sync/devices.js Lazy.group("acct")`; `TrellisAccount`): Hosted accounts: sign-up, sign-in, the account settings and organisations (prefix acct, strings acct.*; package p-accounts; docs/saas.md; server routes in … ACT: `form:acct-verify`, `form:acct-reset`, `acct-accept`, `acct-view`, `form:acct-signin`, `form:acct-signup`, `form:acct-forgot`, `acct-pk-signin`, `form:acct-pk-add`, `acct-pk-add`, `acct-pk-rm`, `acct-use`, `acct-dev-rm`, `acct-signout`, `acct-step`, `form:acct-step`, `acct-del-cancel`, `form:acct-org-new`, `acct-org`, `form:acct-invite`, `acct-irm`, `acct-role`, `acct-mrm`, `acct-transfer`, `acct-org-del`, `acct-buy`, `acct-portal`. Registers: `SETTINGS_SECTIONS`, `Hooks: w5dServer:url`, `SETTINGS_CATEGORY_OF: acct`. Strings: `common.*`. Tests: features.smoke.js, accounts.smoke.js, billing-plan.smoke.js.
- `js/sync/access-ui.js` (lazy, the \"devices\" group; `AccessUI`): What opens the library from outside, what each secret read, pause / resume / revoke, and \"Cut everything off\". ACT: `acs-act`, `acs-cut`, `form:acs-cut`, `acs-out`, `acs-show`. Tests: access-ui.smoke.js.
- `js/sync/devices-ui.js` (lazy, loaded by `js/sync/devices.js Lazy.group("devices")`; `DevicesUI`): Devices: the "devices" Lazy group's main file (prefix dv, strings dev.*; package j-devices; loaded by js/sync/devices.js after lib/device-auth.js). … ACT: `dv-again`, `dv-notice-x`, `dv-refresh`, `dv-wipe`, `dv-rename`, `form:dv-rename`, `dv-remove`, `dv-remove-go`, `dv-pair-start`, `form:dv-pair-start`, `dv-add`, `form:dv-claim`, `dv-deny`, `dv-approve`, `form:dv-approve`, `dv-pk`, `dv-lockset`, `form:dv-words`. Strings: `common.*`, `w5d.*`. Tests: features.smoke.js, device-pairing.smoke.js*.
- `js/sync/server-trust.js` (lazy, loaded by `js/sync/devices.js Lazy.group("trust")`; `TrellisTrust`): Server identity pinning and device proofs for requests to a Trellis Sync server. ACT: `tt-show`. Stored: `IndexedDB trellis-transport`, `meta sync`, `meta w5dServer`. Tests: server-trust.test.js.
- `js/sync/server-trust-ui.js` (lazy, loaded by `js/sync/devices.js Lazy.group("trust")`; `TrellisTrustUI`): Server identity: the screen part of the trust group (the hard-stop warning, the fingerprint line, Settings → Sync → Server identity). ACT: `tt-show`. Stored: `meta sync`, `meta w5dServer`. Tests: server-trust.test.js, server-trust.smoke.js.
- `js/sync/dropbox-files.js` (lazy, loaded by `js/tasks/link-titles.js`): Dropbox: the provider's sync, large attachments in "Trellis Sync/attachments", Test connection, first run, revoke (lazy: W13C.call; merged into W13CM; Node: the helpers; … Stored: `meta sync`. Strings: `w13c.*`, `w13e.*`. Tests: w13-wave-e.smoke.js.
- `js/sync/kdf-worker.js` (lazy, loaded by `lib/kdf.js`): Argon2id in a dedicated worker for lib/kdf.js (package l-crypto) Tests: key-derivation.smoke.js.
- `js/sync/move-guard.js` (lazy, loaded by `js/core/ui-base.js`; `MoveGuard`): Before sync moves to another destination. ACT: `w13e`. Stored: `meta sync`, `meta w5dServer`. Strings: `common.*`, `w13e.*`. Tests: codemap.test.js, w13-wave-e.smoke.js.
- `js/sync/freshness.js` (lazy, loaded by `js/sync/sync-settings.js`; `SyncFresh`): Freshness signals: last confirmed writes per device, the server's claims, heartbeats and withholding warnings ([Freshness signals](#freshness-signals)). ACT: `sfr-x`, `sfr-days`. Registers: `SETTINGS_SECTIONS sfr-fresh` (from js/sync/sync-settings.js). Stored: `meta syncFresh`, `meta syncFreshCfg`. Strings: `sfr.*`. Tests: sync-freshness.test.js, sync-freshness.smoke.js.
- `js/sync/sync-rot.js` (lazy, loaded by `js/sync/sync-settings.js` after `js/sync/freshness.js`; `SyncRot`): signed key changes of the library's sync key (docs/SECURITY-MODEL.md "Signed key changes"). Keyring cfg `mayFollow(salt, gen, meta) → true | throws` (`js/sync/sync.js` `learn`, set by `SyncEnc`; absent in Node) is asked before a device follows a higher key generation; `SyncRot.may` answers true once a record for exactly that salt and generation verified with a trusted signer, else throws `{code: "key_change"}` (checking, or a question is open) or `{code: "bad_file", old: true}` (the salt was ignored). Record format, sealed as `fr.rot` (an array of at most 3) in the freshness mark: `{v: 1, from, to, gen, spki, n, signers: [fingerprint ≤ 16], sig}`, `sig` = ECDSA P-256 / SHA-256 (base64, r‖s) over `"trellis-rot-v1\n" + JSON([from, to, gen, spki, signers, n])`; a fingerprint is `TrellisIdentity.fingerprint(spki)`. Device meta `syncRot` `{pins, chain, next, ok, pending, refused}` (never synced). The pairing box (`js/sync/devices-ui.js`) carries `rot: {pins: [{id, n}], chain}` (`SyncRot.pinsOut()` / `pinsIn(o)`). API: `SyncRot.{may, record, statusHTML, pinsOut, pinsIn, sign(fromSalt), state, fp, core: {good, bytes, walk}}`. ACT: `rot-use`, `rot-ignore`. Layers: `syncEnc.rotate`; Hooks: `syncEnc:switched`, `sync:after` (starts `js/tasks/attachments-reseal.js` while a large file's server copy is under another salt). Strings `rot.*`. Tests: `test/sync-rot.test.js`, `test/sync-rot.smoke.js`.
- `js/sync/e2e-setup.js` (lazy, loaded by `js/sync/sync-settings.js`; `E2ESetup`): End-to-end encryption by default for remote sync providers. ACT: `e2e-view`, `form:e2e-on`, `form:e2e-join`, `e2e-skip-go`. Strings: `common.*`, `e2e.*`, `enc.*`, `pwq.*`, `rp.*`. Tests: e2e-default.smoke.js, w13-cal.smoke.js.
- `js/sync/restored-notice.js` (lazy, loaded by `js/sync/sync.js`; `RestoredNotice`): Restored-server notice. ACT: `rsn-hide`. Registers: `AFTER`. Strings: `rsn.*`. Tests: restored-notice.smoke.js.
- `js/sync/sync-channels.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisSyncChannels`): Trellis sync channels.
- `js/sync/sync-transports.js` (lazy, loaded by `js/sync/sync.js`; `TrellisSyncTransports`): Trellis sync transports.
- `lib/device-auth.js` (lazy, loaded by `js/sync/devices.js Lazy.group("devices")`; `TrellisDeviceAuth`): Device credentials and pairing crypto (package j-devices. Stored: `trellis-device-auth-v1`. Tests: features.smoke.js, device-pairing.smoke.js*, device-pairing.test.js.
- `lib/transport-sig.js` (lazy, loaded by `js/sync/devices.js Lazy.group("trust")`; `TrellisTransportSig`): Transport signatures between Trellis clients and the Trellis Sync server (docs/SECURITY-MODEL.md "5h. Stored: `trellis-proof-v1`, `trellis-rotate-v1`, `trellis-sig-v1`, `trellis-sse-v1`. Tests: server-trust.test.js, transport-sig.test.js.
- `lib/kdf.js` (lazy, loaded by `js/sync/sync.js`; `TrellisKdf`): Argon2id passphrase stretching for end-to-end sync encryption (package l-crypto. Tests: key-derivation.smoke.js, key-derivation.test.js, live-upload-switch.test.js.

**See also:** the Store's "Sync snapshot" and `Store.applyRemote` ([section 4](#4-store-contract)); [Identity, envelope v4 and the signed roster](#identity-envelope-v4-and-the-signed-roster) and [Peer sync](#peer-sync-direct-between-one-users-devices) (spaces); [Workspace isolation](#workspace-isolation) (projects: a workspace with its own sync target); [Large attachments](#large-attachments) (tasks: the blob store).

#### End-to-end encryption by default

js/sync/sync.js `SyncE2E` (start-up; docs/SECURITY-MODEL.md section 5 "End-to-end encryption by default"); UI in
js/sync/sync-settings.js (gate, marker) and js/sync/e2e-setup.js (`E2ESetup`, lazy). Tests: e2e-default.test.js E2D-01…05,
e2e-default.smoke.js E2S-01…07; test/e2e-lib.js `skipE2E(page, id)` answers the step for suites that test something else
over a remote provider, `aliasRemote(ctx, base)` serves a local sync server as `https://trellis-remote.test`.

- `SyncE2E.classify(id, url) → {remote, key, where}`: remote providers are `selfhosted-web`, `selfhosted` and `webdav` unless
  the address's host is loopback (`SyncE2E.loopback(host)`: localhost, `*.localhost`, 127.0.0.0/8, ::1, ::ffff:127.x), and
  `dropbox`, `onedrive`, `gdrive`, `trellis-connector` always, and `folder` while its entry's `webOk()` holds (the web
  folder of js/sync/folder-fsa.js, key `"folder"`: it leaves the device). The apps' `folder` and any other id are not
  covered (key null), as is a provider without a usable http(s) address. `key` = `"id|origin+path"` (trailing slashes dropped) or the id; `where` = the
  host or the service's name, for the interface.
- `SyncE2E.address(id)`: the address a provider uses on this device (meta `w5dServer.url`, meta `webdav.url`, the apps'
  `TrellisPlatform.config().sync`). js/sync/http-banner.js reads it too.
- `SyncE2E.decide({remote, on, unlocked, sealed, rec, existing}) → {gate, marker}` (pure) and `SyncE2E.status(id?)` (the
  chosen provider by default; adds `id`, `key`, `where`, `rec`). gate `"setup"`: a remote destination with encryption off and
  nothing recorded; `"prompt"`: the same after a plain sync (`rec.seen`, or `existing`: meta `sync.lastSyncAt` with
  `lastProvider` this id while no choice is recorded at all, an install from before); `"none"` after a skip, with encryption
  on, a sealed location (`SyncEnc.state().remoteSealed`) or a local provider. marker `"plain"` while a remote destination is
  not encrypted (a skip does not hide it), `"locked"` while encryption is on but locked or the location is sealed, else null.
- `SyncE2E.record(key, kind)`: device meta `e2eChoice` `{key: {skip?: time, seen?: time}}`, device-local (not a synced key, no
  secret). `skip` only from the dialog's confirmed "Continue without end-to-end encryption"; `seen` after a successful plain
  sync to a remote destination (Hooks `"sync:after"`).
- The gate, Hooks `"sync:before"` (sync-settings.js): gate `"setup"` refuses the sync with `c.result` rejected
  `{code: "e2e_choice", message}` (`pxErr` shows the message) before anything is sent, `sync:prepare` included; gate
  `"prompt"` lets it run. Either opens the dialog by itself once per session and destination (`pxE2EAuto`; not over another
  dialog or the app lock; the offer after 1.5 s); `pxRunSync(true)` opens it again on `e2e_choice`; `pxE2EOpen(mode)` loads
  js/sync/e2e-setup.js and calls `E2ESetup.open(mode)` (`"setup"`, `"prompt"`, `"enable"`; false when the destination needs no
  choice). `render:after` keeps `#sync .e2e-mark[data-e2e-mark=plain|locked]` (a button, ACT `e2e-open`: the dialog for
  plain, Settings → Sync's passphrase form for locked) and starts the offer; `pxEncHTML` shows `[data-e2e-mark=plain]`.
- The dialog: a new passphrase (`form:e2e-on`: confirm, `pxPwBlock` strength rules, `pxPwExtras`, `pxRememberHTML`), the
  library's passphrase (`form:e2e-join`, no rules, the recovery phrase button), and the skip confirmation
  (`[data-e2e-consequence]`, ACT `e2e-skip-go`: record skip, then `pxRunSync(true)` in setup mode). Both forms run
  `pxEncRun(pass, derive => SyncEnc.enable(…))`, which now resolves `{ok, error}`; a new passphrase refused by a sealed
  location (`bad_passphrase` / `needs_passphrase`) turns encryption off again (`SyncEnc.disable()`) and shows the join view.
  Escape records nothing.
- syncNow marks `remoteSealed` on any `needs_passphrase` while encryption is off (file providers name no `encryptedOff`).
- js/spaces/spaces-ui.js: a plain space on a remote host shows `[data-e2e-mark=space]` on its screen; "End-to-end encrypted"
  is ticked by default when creating a space on a remote server.

#### Folder sync in the web page (File System Access)

*Gap G8 (FULL-MINDWTR 222), prefix fsx, strings `fsx.*`.* Tests: folder-fsa.test.js FSX-01…05, folder-fsa.smoke.js FSX-10…13.

- The provider entry `folder` in js/sync/sync.js (start-up) keeps the apps' bridge (`window.TrellisNative.folder`) and has
  `webOk()`: `showDirectoryPicker` exists, the page is the web page or the PWA (`TRELLIS_PLATFORM` unset or `"pwa"`) and not
  claude.ai. `available()` = bridge or `webOk()`; the label is `fsx.label` ("Folder on this computer (Chrome / Edge)") while
  `webOk()`, else "Folder on this device (apps only)". Without `webOk` (Firefox, Safari) the option stays disabled as before;
  `appsOnly` is gone from it (Settings reads `appsOnly || webOk` for the "(not available here)" suffix).
- Without the bridge, `settingsHTML()` and `sync()` load js/sync/folder-fsa.js (`FolderFSA`, lazy), which fills in the entry's
  `settingsHTML` and `paused`. The transport is a `{list, read, write, remove}` bridge over the "Trellis Sync" subfolder of the
  picked folder (file id = file name; `createWritable` replaces a file atomically), through `TrellisSync.FolderTransport` and
  `runFileSync` unchanged (codec, merge, one file per device).
- The handle: IndexedDB `trellis-fsa` (store `h`, key `dir`), this device only. Permission: `queryPermission({mode:
  "readwrite"})` on each sync, `requestPermission` only inside a user gesture (`navigator.userActivation.isActive`); otherwise
  the sync fails with `{code: "selection_required", fsx: "permission"}` (`fsx.permLost`), `paused()` is true and Settings
  shows `[data-act=fsx-grant]` ("Allow access", which asks and then runs `pxRunSync(true)`). A `NotAllowedError` /
  `SecurityError` mid-sync gives the same; `NotFoundError` gives `fsx.gone`.
- `paused()` (optional on any provider): js/sync/auto-sync.js `autoRun` and js/platform/platform.js `runSync` skip the
  automatic sync while it is true.
- End-to-end encryption by default (SyncE2E above): the first sync waits at the setup gate like other remote providers.

#### Settings sync groups

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Settings sync groups** (js/sync/sync.js `SYNC_GROUPS`, `skippedKeys(groups)`). Device meta `syncGroups: {group: bool}` picks
which groups this device sends (buildSnapshotFrom) and applies (planApply `{skip}`, trackAfterApply). Groups: tags
(contexts, tagColors, tagHold, tagDropped, tagMeta, tagOrder, forecastTag; on), filters (on), stats (log, metrics, counters;
on), gtd (focusLimit, review interval, archiving, clarify steps, start page …; off), appearance (language, priority style,
date format, density, estimate style; off), calendar (week start, repeats, holidayCountry, holidayDates; off), choices (the
personal behaviour choices of Settings → Choose how Trellis works that no other group carries, lib/sync-merge.js `CHOICE_KEYS`;
**on**: they follow the user to their own devices and never into a shared space, see "Choose how Trellis works"). Keys in no
group (areas, people, workspaces, inboxSections, boards, memberView (C68: this member's own view state of shared spaces'
tasks, see "Personal view state on shared tasks"), …) always sync. Plain-value settings merge by settingsMeta: the
newer change wins, a tie keeps the local value.

#### settingsMeta format

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**settingsMeta format (refactor step 1.6).** `snapshot.settingsMeta = {key: ms}` and `settingsTombstones = {key: {itemId:
ms}}`, unchanged in shape. Since step 1.6 a client stamps a key with the time it was **edited**: js/sync/sync.js records the
time of every settings write that changed a synced key (the Store's settings op `keys`; not sync applies or loads) in device
meta `settingsEdits`, and `buildSnapshotFrom` (lib/sync-merge.js) uses it for a key whose hash differs from
`settingsTrack`, when it is newer than the key's previous stamp and not in the future; otherwise (a write without a save,
an old client) the stamp is the time of the snapshot build, as before. Removed list items are tombstoned with the same
stamp. Compatibility: the merge is unchanged and both stamps are plain times, so old and new snapshots merge in either
direction and converge; between new clients the later edit wins a conflict on one key, while an old client's stamp is
still its sync time. Different keys never conflict. Tests: test/settings-meta.test.js, test/settings-meta.smoke.js.

#### Parent cycles

Two devices can move records concurrently: one puts A under B, the other puts B under A. Each change wins its own field (a
project's or page's `parentId`, a task's `"parenttask"` relation, merged per item), so the merged library would hold a
cycle with no root and none of its members would show at the top of any list. The last step of every snapshot merge
(lib/sync-merge.js `mergeSnapshotsImpl`, the same code on the server) repairs this:

- Each collection is walked over its live records in sorted id order, following the live parent (a task's first
  `"parenttask"` relation to a live task, as `Engine.parentOf` reads it). The walk does not depend on argument order.
- Each cycle is broken at the member whose parent change is newest. That is the highest clock of the parent field (the
  relation item's clock for a task; time, counter and node id), or the record's operation time when it has no current
  clocks, with the highest record id breaking ties.
- That member loses its parent; a task also leaves the parent's subtask list. The change is a normal write: the clock is
  1 ms past the edge's clock with the edge's node, and `updatedAt` is 1 ms past the record's operation time. Every input
  is merged data, so every device and the server cut the same edge with the same stamps. Merging a repaired copy with an
  unrepaired one keeps the repair, and a genuine later move (a higher clock) still wins.
- The repaired ids are in the merge stats (`cycleIds`; the server's `stats.cycleIds`, at most 50).
- Delta sync merges one record at a time and does not repair. A cycle it brings in is repaired at the next snapshot
  merge that holds all its members. `Engine.subtreeIds` and `Engine.ancestorsOf` stop at a record they have already
  seen, so a cycle never hangs a view in the meantime.

Tests: test/sync-props.test.js SPR-17 (property: after any merge no live record is unreachable and no parent cycle
remains) and SPR-R6 (the fixed case and the Engine walks).

#### Devices away longer than the tombstone TTL

Tombstones (`snapshot.tombstones`) are kept for 90 days (lib/sync-merge.js `TTL`). A device that has not synced for longer
still holds records that were purged elsewhere meanwhile, and their tombstones are gone, so a plain merge would bring them
back as live records. The snapshot merge applies this rule:

- A side's horizon is the last successful sync of the device it comes from: `opts.since` for the local side, otherwise
  the snapshot's `syncedAt`, which `buildSnapshotFrom` writes from device meta `sync.lastSyncAt` (0 for a device that never
  synced). A snapshot without `syncedAt` (a sync file, the server's copy, an older app, an API upload) has no horizon and
  is never stale: a copy nobody wrote to for a long time missed nothing.
- A side is stale when its horizon is more than the TTL older than the other side's `savedAt`, the other side's own
  horizon is not older (no horizon counts as newest), and the other side holds records.
- A record that only the stale side has, that is live, has no tombstone left, and has not changed since the stale side's
  horizon, is quarantined. It comes out in the Trash (`deletedAt` = `updatedAt` = now), whole and restorable there, rather
  than live again. Its id is in the merge stats (`staleIds`; the server's `stats.staleIds`, at most 50).
- A record the stale device changed while away stays live. Records the other side also holds merge as before.

Delta sync is not affected: its batches carry no horizon. The server's partial merge of a small upload
(server/src/merge.js `mergeInto`) hands an upload from a stale device, and one that closes a parent cycle, to the whole
merge, so its result stays the same. Tests: test/sync-merge.test.js SM-19, server/test/sec-server-fixes.test.js SRV-DATA-02.

#### Per-field clocks

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Per-field clocks (CRDT step 1).** Concurrent edits to different fields of the same task, project or page merge instead
of one whole record winning.
- **HLC** (`lib/hlc.js`, `TrellisHLC`): a string `TTTTTTTTT` + `CCCC` + `N…` = 9 base-36 characters of wall-clock ms, 4 of
  counter, 1-16 of node id (`[0-9a-z]`), all fixed width, so plain string order is (time, counter, node) order and two
  HLCs are equal only for the same event of the same device. Node id: device meta `hlcNode` (10 random characters,
  `TrellisHLC.deviceNode`); the last HLC made is kept in device meta `hlcLast` (written at most once a second). `recv()`
  never adopts a time more than `MAX_SKEW` = `SKEW_MS` (5 min, the clampFuture limit) ahead of the wall clock.
- **`_clk` format**: `rec._clk = {field: hlc, …, "@": updatedAt}`. `field` is a top-level key of the record; its HLC is
  the change set of the last local write that changed it (a removed field is stamped too). `"@"` is the record's
  `updatedAt` when the clocks were last written. A copy whose `"@"` differs from its `updatedAt` was edited afterwards by
  something that writes no clocks (an older client, the sync server's REST API, a device with clocks off): its clocks are
  **stale** and it counts as a copy without clocks (`TrellisSyncMerge.clkOf` → null).
- **Stamping** (`js/sync/crdt.js`, a Store listener at `Store.PRIO.CRDT`): every record put whose origin stack holds none of
  `remote`, `load`, `migrate`, `restore` (so local edits, and `sync` / `timer` / `import` writes) stamps the fields in
  `op.fields` (tasks and projects are recorded at load, so the first edit of a loaded record names only what it changed)
  with one HLC per change set, sets `"@"`, and re-commits the record (`Store.recommit`) before storage writes it. The new
  HLC is greater than every clock the record carries (the clock receives them first), so a later local edit of a field
  always beats the earlier one it followed. Likewise a stamped write's `updatedAt` is past the version it changes: when
  the device's clock is at or behind the record's `createdAt` or its previous `"@"`, `updatedAt` (and `"@"`) becomes 1 ms
  past the larger of them, so the whole-record rule (older clients, copies without clocks) never prefers the version an
  edit was made from (crdt-converge CC-10). A restore's floor includes the trash it undoes (the deleted copy's `updatedAt`
  and `deletedAt`; its `"@"` is stale), so a restore made on a device whose clock is behind that trash still beats it, by
  snapshot and by delta (sync-props SPR-R4). Never stamped: `id`, `updatedAt`, `deletedAt`, `_clk`, tracked time (`tsd`,
  `timeSpent`, `tsdAt`; `TrellisSyncMerge.CLOCK_SKIP`), deletes, settings. A write that changes no stamped field (a
  time-tracking tick, a save of an unchanged record) takes no new HLC; it refreshes `"@"` when `updatedAt` moved on a
  record that has clocks, and leaves a record without clocks without them. A write to a soft-deleted record that changes
  nothing but the trash's own fields (`TrellisSyncMerge.TRASH_FIELDS`: `deletedAt`, `updatedAt`, `focused`, `activity`,
  `trashedWith`, `firedKeys`, `calEvents`, `rev`), the trash itself above all, stamps nothing and leaves `"@"` alone, so the
  deleted copy's clocks go stale and name the version it trashed, exactly as an older client's trash does (see Deletes).
  Such a trash still takes the floor rule: when the device's clock is at or behind the record's `createdAt` or `"@"`, its
  `updatedAt` becomes 1 ms past the larger of them (`"@"` stays). Without it a trash made in the same millisecond as the
  version it trashed left the clocks current (`trashedFrom` could not name that version), and a trash made on a device
  whose clock is behind that version lost to it by time: either way the very version it trashed undid the delete at the
  next sync (sync-props SPR-R1, SPR-R2).
  Switch: device meta `crdt = {clocks: false}`
  (`TrellisCrdt.setEnabled(false)`) stops stamping on this device; default on.
- **Merge** (`TrellisSyncMerge.pickRecord(x, y, coll)`, used by `mergeSnapshots` and `planApply`, so the server merges the
  same way): when both copies are live (no `deletedAt`) and both carry current clocks, each field (except `CLOCK_SKIP`)
  comes from the copy with the higher clock for it; equal clocks with different values (neither copy stamped that field
  since they diverged) fall back to the copy with the newer operation time, then the larger JSON of the value, so every
  device picks the same. Tracked time comes from the copy counted further (`withTime`). Page bodies keep the block-id
  merge (`mergePageBodies`) where it applies and otherwise follow `_clk.body`; `blk` is the union of both copies' block
  stamps. Since CRDT step 2, nested arrays and text fields merge per item / per block inside this rule (see "Nested
  arrays and block text"); a field whose entries do not describe its value is a single value (a register), as here. The result has `_clk` = the per-field maximum and `"@"` = its `updatedAt`. Its
  `updatedAt`: a result equal to the copy with the strictly newer operation time (same fields apart from `updatedAt` and
  tracked time, same clocks) **is** that copy, unchanged; a result equal to both copies is the whole-record winner;
  any other result gets `updatedAt` = 1 ms past both copies' operation times. So merging the result again with either
  copy changes nothing, and an older client, which picks whole records by operation time, always picks the merged copy
  (without the bump it broke an `updatedAt` tie by content, or preferred a copy whose wall clock ran ahead, and kept an
  input for ever: the group never settled). In every other case (one copy only, a soft-deleted copy, a copy without or with stale clocks) the merge is
  exactly the whole-record rule of before: `pick` (newest operation time, the 30 s delete window, ties by content) or
  `pickPage`.
- **Deletes**: `deletedAt` is a whole-record operation: as soon as either copy is soft-deleted the record merges by the
  delete-vs-live rule as before, and purged records travel as tombstones that drop any copy whose operation time is not
  newer (the per-field merge's `updatedAt` is at most 1 ms past the newer copy's, so a tombstone compares as before). Concurrent field
  edits only merge between live copies; restoring a trashed record makes it live again (and a later edit merges per field).
  Inside the 30 s window, a soft-deleted copy trashed from a clocked copy keeps those clocks, stale: their `"@"` is the
  `updatedAt` of the version it trashed (`trashedFrom`). An older client's trash does this because it writes no clocks; a
  device with clocks does it on purpose (the trash stamps nothing, see Stamping). A live copy not newer than that version
  loses to the delete; one newer than both it and the delete (a restore) wins; anything else follows the body comparison
  as before, made without the clocks' `"@"` (`contentOf`): a per-field merge moves `updatedAt` and `"@"` 1 ms on, so a
  device that merged the same writes in another order can hold the trashed version relabelled, newer than `trashedFrom`
  but equal to it in every field and field clock, and that copy is no concurrent edit (sync-model SMC-01 at the large
  bound, sync-props SPR-R5). `overruled` (below) still compares with `"@"`, as older clients do. So **a delete is never undone by the version it was made from**: before, a device with clocks stamped its
  own trash (`"@"` moved; `activity`, `focused`, `trashedWith` got clocks), its deleted copy's `_clk` never matched the
  live copy's, the body comparison took the server's copy of the very version that was trashed for a concurrent edit,
  and any record edited (or synced in an edit) less than 30 s before it was trashed came back live at the next sync, on
  the self-hosted server (snapshot and delta), file providers and encrypted sync alike (the "resurrect" bug:
  app/test/resurrect-sync.smoke.js RES-01…06, crdt-converge RES-C1). A genuine concurrent edit (made on another device
  after the version the delete trashed, within 30 s of the delete) is newer than that version and differs from it, so it
  still survives the delete, as the window rule intends. When a delete wins this way against a live copy whose body
  differs (an older version an older client still holds), the deleted copy comes out with `updatedAt` 1 ms past the
  window after that copy's operation time, so older clients, which know no `trashedFrom` and would keep that copy as a
  concurrent edit, pick the delete too and the group settles; a concurrent edit the delete did not see is newer than the
  trashed version and so stays inside the window of the moved delete.
  Purges: a tombstone carries no clocks, so every local purge (`purgeTask`, `purgeProject`, `AFP.purge`, the Trash's empty
  and bulk delete) stamps its tombstone with js/core/core-tasks.js `purgeStamp` = the later of now and 31 s past the record's
  newest operation time (`updatedAt`, `createdAt`, `deletedAt`): every copy this device has seen loses, the live copy a
  server still holds when a record was trashed and purged within 30 s of its last sync included (RES-05); before, only a
  purge of a record that was never trashed did.
  Without it the window rule was cyclic among three copies (an edit survives a trash as a concurrent edit, a restore beats
  the edit, the trash beats the unchanged restore) and a mixed group never settled (crdt-converge CC-07, CC-09). Copies
  without clocks keep the rule of before, which older clients also apply. A window decision that goes against time (a
  concurrent edit beats a later delete, a delete beats a later copy) returns the winner as the newest operation of the
  two: `updatedAt` 1 ms past the loser's operation time (current clocks move `"@"` along, stale ones stay stale), like a
  per-field merge result. Kept with its older time it lost by time to a third version the loser beats, and three copies
  went round in a circle even among older clients under the server's merge (CC-11); older clients prefer the result to
  every input.
  Accepted limit of the whole-record rule (decided, not a bug to fix; sync-model SMC-K1): a delete is compared with each
  incoming copy as a whole, never field by field. So when a device's own edit was replaced whole by a newer concurrent
  edit (one that beat its first trash by time) and another device later merges both edits per field, that merged copy is
  a version the deleting device never held; inside the 30 s window it passes for a concurrent edit and survives a second
  delete made after every write. The record comes back live on every device alike (convergence holds) and deleting it
  again settles it. Deletes stay whole-record because a per-field delete would let a stale edit of one field cancel a
  delete the user made after seeing it, and older clients could not apply it.
- **Compatibility**: the snapshot format and `VERSION` are unchanged; `_clk` is an ordinary field to older clients and to
  the server's fallback merge. Older clients keep `_clk` on the copies they receive and write back; their own edits make
  the copy stale, so it merges by the whole-record rule everywhere (never a per-field merge on clocks that do not
  describe it). New clients and the server merge per field only between two current copies. Mixed groups converge:
  app/test/crdt-converge.test.js runs seeded random edits, creates, trash / restore / purge and syncs across 3 simulated
  devices (real Store, stamper, op log, buildSnapshotFrom / mergeSnapshots / planApply) and the server merge
  (server/src/merge.js), with old-format devices running the pre-CRDT merge (app/test/fixtures/sync-merge-pre-crdt.js),
  ±2 min clock skew, server, client-side (encrypted-style) and file sync and edits made during a sync; every device and
  the server end identical, and on records only clocked devices wrote every field ends at its newest write. An older client that merges two copies itself (file sync, encrypted server
  sync) still picks one whole record, as before this step; the edit it drops survives on the copy it came from and
  returns at the next merge by a new client or the server, unless that copy is gone.
- **Untrusted input**: `clampFuture` (both sides of every merge, client and server) runs `cleanClk`: `_clk` that is not a
  plain object or has more than 1,024 entries (256 before CRDT step 2) is dropped (the whole-record rule applies); entries with prototype
  keys, keys over 64 characters or values that are not HLCs are dropped; an HLC more than `SKEW_MS` ahead is clamped to
  now (counter 0, same node); `"@"` must be a finite number ≥ 0 and is clamped like `updatedAt`. The sync server's
  `validateSnapshot` refuses an upload whose `_clk` is not an object, has more than 1,025 entries, or holds values that are
  not strings of ≤ 40 characters (`"@"`: epoch ms; item and block entries: see "Nested arrays and block text"). js/security/secrets-and-allowlists.js `cleanData` leaves `_clk` alone (a `color` entry is a
  clock). Tests: test/hlc.test.js, test/crdt.test.js, test/sync-merge.test.js (SM-05…09), server/test/merge.test.js.

*From the old contract, "Module notes kept out of start-up files":*

##### `app/js/sync/crdt.js`

Moved here by the round 10 follow-up hooks (start-up weight), unchanged.

```
/* Trellis per-field clocks (CRDT step 1; docs/REFACTOR-PLAN.md section 5; CONTRACT.md "Per-field clocks"). Loaded after
 * js/sync/sync.js and lib/hlc.js.
 *
 * A Store listener at Store.PRIO.CRDT (between the interceptors and storage) stamps each local record write: every top-
 * level field the write changed (op.fields, js/core/store.js: tasks and projects are recorded at load, so a loaded record's
 * first edit names only what it changed) gets the change set's HLC (lib/hlc.js) in rec._clk = {field: hlc, "@":
 * updatedAt}; "@" is set on every stamped write, so a copy whose updatedAt moved on without its clocks is known to be
 * stale (lib/sync-merge.js clkOf). The stamp is strictly greater than every clock the
 * record already carries (the clock receives them first), so a later local edit of a field always beats an earlier one,
 * wherever that came from; likewise a stamped write's updatedAt is moved 1 ms past the record's createdAt and previous "@"
 * when this device's clock is behind them (crdt-converge CC-10). Then the record is re-committed (Store.recommit), so the clocks are not taken for an edit and
 * storage (PERSIST, after this listener) writes the record with them.
 *
 * Never stamped: writes whose origin stack holds "remote" (sync apply), "load", "migrate" or "restore"; deletes (a purge
 * is a tombstone); settings (they keep settingsMeta); a write to a soft-deleted record that changes only TRASH_FIELDS (the
 * trash itself: its clocks stay stale and name the version it trashed, lib/sync-merge.js trashedFrom); id, updatedAt,
 * deletedAt, _clk and tracked time (tsd, timeSpent, tsdAt: they merge on tsdAt) are never stamped fields
 * (TrellisSyncMerge.CLOCK_SKIP).
 *
 * Switch: device meta "crdt" {clocks: false} turns stamping off on this device (default on): its edited copies stay
 * stale and merge by the whole-record rule.
 *
 * Op log (CONTRACT.md "Op log"): every local record write (stamped or not: a time-tracking tick changes the record too),
 * local purge and settings write is also appended to this device's op log, an ordered list of entries keyed by an HLC of
 * this device, each with this device's node id and its own sequence number (device meta "oplogSeq": 1, 2, 3 …):
 *   {id: hlc, at: ms, node, seq, ops: [op]}
 *   op = lib/sync-delta.js opFor: {coll, id, kind: "patch", b, h, p} (the fields, items, blocks and clock entries the write
 *        changed, from the version b to the version h) | {coll, id, kind: "rec", b, h, rec} (a new record, or a patch that
 *        would not be smaller) | {coll, id, kind: "purge", at} | {coll, id, kind: "full"} (an entry over MAX_ENTRY_CHARS
 *        keeps no content: the sender sends the record) | {coll: "settings", kind: "keys", keys} (settings keys written;
 *        their values and stamps travel with the push, CONTRACT.md "Delta sync")
 * stored by the storage backend (TrellisStorage putOps / delOps / readOps: IndexedDB store "oplog", localStorage key
 * "trellis-oplog-v1", claude.ai db collection ws/oplog). The delta sync (js/sync/sync-delta.js) sends the entries the server has
 * not acknowledged and compacts the log once it has; a snapshot sync compacts it too (mark() after building its snapshot,
 * compact(mark) once the sync succeeded). Bounded: at most MAX_ENTRIES entries
 * and MAX_CHARS characters of JSON; past that the oldest entries go and stats().truncatedBefore (device meta "oplogTrunc")
 * names the newest dropped HLC, so the delta sender knows it must fall back to a snapshot. Record writes the log cannot
 * describe (a migration's or a restore's, any record write while clocks are off) set device meta "deltaSnap", so the next
 * delta sync is a snapshot exchange. Best effort: a failed log write never fails a save; no backend (the sandbox's) means
 * no logging. Entries reach storage in one putOps FLUSH_MS (250 ms) after they were appended (and on pagehide).
 *
 * Shared spaces (CONTRACT.md "Shared spaces", js/spaces/spaces.js): a record of a space workspace is stamped and logged with that
 * space's own HLC node and clock (device meta "ws:<id>:hlcNode", registered with the space at join, so node ids are
 * unlinkable across spaces and the space server can bind them to the member) and its own sequence (device meta
 * "ws:<id>:oplogSeq"); its entries carry `ws: <id>` ({id, at, node, seq, ws, ops}). One change set touching several spaces
 * logs one entry per space. Truncation and deltaSnap are per space too ("ws:<id>:oplogTrunc", "ws:<id>:deltaSnap"), and
 * mark(ws) / compact(mark, ws) only see entries of that space (no ws: the personal entries, those without `ws`), so a
 * personal sync never acknowledges (drops) a space's entries or the other way round. spaceOf(coll, rec, prevJSON) → the
 * space workspace id of a record (prevJSON: a purge's record as it was) or null (set by js/spaces/spaces.js; none: every entry is personal).
 *
 *   TrellisCrdt.create({store, meta, now?, merge?, backend?, spaceOf?}) → {listener(cs), install(), enabled(), setEnabled(on),
 *   node, clock, clockOf(ws), oplog, setSpaceOf(fn), wsNode(ws), forgetWs(ws)}; in the page one is installed: TrellisCrdt.node,
 *   .enabled(), .setEnabled(on), .clock, .clockOf(ws), .setSpaceOf(fn), .wsNode(ws), .forgetWs(ws), .oplog = {read() →
 *   Promise<entry[]>, mark(ws?) → hlc | "", compact(mark, ws?) → Promise<number removed>, stats(ws?) → {entries, chars,
 *   truncatedBefore}}. */
```

#### Op log

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Op log (CRDT step 1; fine-grained since the delta step).** This device's ordered log of local writes: what the delta
sync sends (see "Delta sync").
- **Entries** (`js/sync/crdt.js`, appended by the stamper for every change set with a local record write, a local purge or a
  settings write): `{id: hlc, at: ms, node, seq, ops: [op]}`, keyed by an HLC of this device (the change set's, or a fresh
  tick for a write that stamps nothing, such as a time-tracking tick), with this device's node id and its own sequence
  number `seq` (device meta `oplogSeq`: 1, 2, 3 …, one per entry). `op` (`lib/sync-delta.js` `opFor`) is
  `{coll, id, kind: "patch", b, h, p}` (the write as a record patch from the version `b` to the version `h`: the fields,
  checklist items, tags and text splice it changed, the clock entries it wrote; "Delta sync" gives the format),
  `{coll, id, kind: "rec", b, h, rec}` (a new record, or a write whose patch would not be smaller),
  `{coll, id, kind: "purge", at}` (a purge), `{coll, id, kind: "full"}` (an entry over 64,000 characters of JSON keeps no
  content: the sender sends the record) or `{coll: "settings", kind: "keys", keys}` (settings keys a local write changed;
  their values and stamps travel with the push). `b` / `h` are `"h"` + the first 128 bits of SHA-256 of the record's JSON
  (`Store.committed`). Not logged: remote / load writes, saves that changed nothing, anything without a storage backend that
  keeps a log (the sandbox's `NOOP_STORE`). Record writes the log cannot describe (origin `migrate` or `restore`, any record
  write while clocks are off) set device meta `deltaSnap`: the next delta sync is a snapshot exchange. Entries written by
  builds before the delta step (`kind: "put"` / `"delete"`, no `seq`) are not sent: a log holding one makes the next delta
  sync a snapshot exchange, which compacts it.
- **API**: `TrellisCrdt.oplog.read()` → Promise of every entry, oldest first (copies); `mark()` → the newest entry's HLC
  (`""` when empty); `compact(mark)` → Promise of the number of entries up to and including `mark` it removed;
  `stats()` → `{entries, chars, truncatedBefore}`. `syncNow` (js/sync/sync.js) takes `mark()` right after building its
  snapshot and calls `compact(mark)` once the sync succeeded: what that snapshot carried is acknowledged, edits made while
  it was in flight stay. Other uploads (live upload, platform auto-sync) do not compact.
- **Bounds**: at most 1,000 entries and 500,000 characters of JSON; past either the oldest entries are dropped and device
  meta `oplogTrunc` (`stats().truncatedBefore`) keeps the newest dropped HLC, so a delta sender knows entries up to it are
  missing and it must send a snapshot. Best effort: a failed log write never fails or reports a save. Entries reach the
  backend in one `putOps` 250 ms after they were appended (and on `pagehide`; `oplog.flush()` forces it), so a burst the
  bounds drop at once (an import) costs no storage writes.
- **Storage** (js/core/storage.js, every backend: `putOps(entries)`, `delOps(ids)`, `readOps()` → Promise): IndexedDB object
  store `oplog` (keyPath `id`) in schema **version 3**; the upgrade from v1 or v2 only creates the stores that are missing,
  so every existing record and the settings stay. localStorage backend: key `trellis-oplog-v1` (a JSON array kept in
  memory, written 250 ms after a change and on `flush()`), moved into IndexedDB `trellis-web` with the data when the blob
  outgrew localStorage. claude.ai db: collection `data/users/<uid>/ws/oplog`, one doc per entry (doc id = HLC), read with
  one snapshot. Tests: test/oplog.test.js, test/crdt-sync.smoke.js (CS-01 upgrade, CS-02 compaction).

#### Open editors

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Open editors (js/sync/edit-merge.js `EditMerge`, round-3 audit fix).** An editor that saves a whole text field (page bodies:
the page editor, the peek and synced-embed editors of js/notes/docs-views.js, edgeless notes shown from a page; task notes: the
drawer's rich editor and its plain textarea, a task opened as a page; project notes: the project dialog) registers what it
shows with `EditMerge.track(coll, id, field, {value, get, set, write, alive})`. Its base is the stored (committed) text its
content derives from. (1) A committed change of the field that is not the editor's own save (a sync's apply, personal or a
space's; another module's write) is taken in while the editor is open: `set` shows it block by block (unchanged top-level
blocks keep their nodes, so the caret and selection stay; js/notes/editor.js `AFE.patch` / mount option `track`), and
unsaved changes the editor holds are rebased onto it and saved (`write`). (2) A local put of the record whose field equals
the editor's text, while the stored text changed since its base, is rewritten before it is stamped to
`CF.rebaseText(base, mine, stored)`: only the blocks the user changed since the base are written over the stored text. An
editor that could not show a synced text keeps its old base, so its next save is still rebased. Merge rules (the block
merge of "Nested arrays and block text" on synthetic clocks): blocks only one side changed take that side's version; a
block both changed takes the editor's (its write is the later one, the higher clock once stamped: per-block last writer,
documented); a block removed on one side and edited on the other stays; a block both added with the same Markdown is kept
once. Never is a whole remote edit of another block dropped. Also: `saveTaskSoon` does not write a task object a sync has
replaced in the meantime, and `syncFlushSaves` clears the timers it flushes (they used to write the stale copy after the
sync).

#### Nested arrays and block text

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Nested arrays and block text (CRDT step 2).** Inside a record, concurrent edits of different items of an array (checklist
steps, reminders, tags …) or different blocks of a text (task / project notes, page bodies) merge instead of one whole
value winning. Snapshot sync stays the transport (no delta protocol yet). Code: `lib/crdt-fields.js`
(`TrellisCrdtFields`, pure, loaded right before `lib/sync-merge.js`, vendored to the server as `vendor/crdt-fields.js`;
`TrellisSyncMerge.CF` is the same module).
- **Fields** (`CF.FIELDS`): tasks `steps`, `reminders`, `attachments`, `comments`, `links` (id arrays), `relations`, `tags`,
  `contexts` (sets), `activity` (log), `notes` (text); projects `sections`, `views`, `bookmarks`, `comments`, `links`,
  `attachments`, `fields`, `states` (id arrays), `tags`, `contexts` (sets), `notes` (text); pages `attachments` (id
  array), `body` (text), `edgeless` (id array: whiteboard elements, item cap 2,000; see "Edgeless whiteboards"); since the
  object-model wave tasks and pages `cf` (map: property values, see "Object model"), `lprops` (set), and pages `props`
  (set), `options`, `views` (id arrays), `hist`, `comments` (id arrays), `members` (set). Not covered (still one value each): other object maps such as `firedKeys`, `calEvents`, `buckets`,
  `pos`, `tsd`; settings (they keep settingsMeta).
- **Identity.** Id arrays: `item.id` (an id that is not `[A-Za-z0-9_-]{1,40}` or is a prototype key is keyed by its hash
  `x…`). Sets: a hash of the value (`v…`; objects by their sorted-key JSON), so the same tag added on two devices is one
  item. These hashes and the digest are the first 128 bits of SHA-256 over the UTF-8 text, 32 hex characters
  (`CF.hash128`, pure JS, synchronous; about 1 µs per tag and 15 µs per KB), so no two values can be made to share a key
  (red team R5-04; before: a 64-bit FNV pair). Block content hashes and the deterministic ids below keep the FNV pair
  (`CF.hash`): ids already issued never change.
  Id-less items of id arrays get an id when a local write stamps the field: an item equal (JSON) to an id-less item
  of the previous value takes that item's deterministic id `h<hash of its JSON>-<occurrence>`, so two devices give the
  same legacy item the same id; any other id-less item gets a `TrellisIds.newId()`. Existing ids are never changed.
  Text blocks: `TrellisSync.pageUnits` blocks; a block ending in ` ^id` is `b<id>`; every other block is found by its
  Markdown hash among its copy's block entries, so its id lives only in `_clk` and never in the text: editors, undo,
  search and Markdown / PDF export see the text exactly as typed (nothing to strip). The stamper keeps a block's id while
  it is edited (old and new blocks aligned: common prefix / suffix, longest common subsequence, then position inside each
  changed stretch); a new block gets a `TrellisIds.newId()`.
- **Entries** in `_clk` (next to the step-1 field clocks, which keep their meaning: the last write of the whole field):
  `"<field>.<itemId>"` = the item's HLC (the write that added or last changed it), for items of id arrays optionally
  followed by `+<evidence>` (below), or a tombstone `"~<del>"` /
  `"~<del>~<seen>"` (del = the removal's HLC, seen = the clock of the version removed); `"<field>#<blockId>"` =
  `"<hlc|0>:<hash>"` (0 = not edited since clocks; hash = the block's Markdown) or a tombstone; `"<field>^"` = the order
  clock (the last write that changed the relative order of kept items or blocks); `"<field>$"` = the digest of the value
  the entries describe. An empty value without entries needs none.
- **Merge** (`CF.mergeField`, called by `pickRecord` for two live copies with current clocks): per item / block, live
  clock = the higher of the two (none = lowest), tombstone = (max del, max seen); kept iff some copy has it and its clock
  is above the tombstone's seen, i.e. a removal only removes the version it saw: an add or edit it never saw wins
  (add-wins / update-wins; a re-added tag wins over a concurrent removal). **Items of id arrays** (steps, reminders,
  attachments, comments, links, sections, views, bookmarks, fields, states) need evidence instead of a bare clock (red
  team R5-03): an item entry is `"<hlc>+<evidence>"`, the evidence being the clock of the version it was made from (an
  edit: the previous version's clock; a re-add of an item whose removal the device knew: that removal's HLC; a fresh
  add: none). Such an item survives a removal iff the strongest evidence among the copies holding it (none = lowest, no
  evidence = "") is at least the tombstone's seen. A concurrent edit of the version the removal saw (or of a later one)
  and an undo / re-add after the removal still win; a copy that only shows a removed item with a new clock (a clock
  clamped to "now" proves nothing) does not bring it back. The rule compares two joins (maximum evidence, maximum seen),
  so the merge stays symmetric, idempotent and order independent; the merged entry keeps the strongest evidence.
  Evidence must be below the item's clock (else `cleanClk` drops it). Bound: without per-item version vectors nothing
  separates an honest edit from a forged one that names the right clock, so a peer or server that has read the removal
  (its seen clock is in the tombstone) can still restore the item; a blind forgery (the red team's PoC) cannot. Set
  items (tags, contexts, relations) and text blocks keep the plain clock rule: a set is add-wins by design (two devices
  adding the same tag cannot share evidence), so a forged re-add of a removed tag still wins. Content from the higher clock (equal clocks:
  the step-1 tie rule). Order: the copy with the higher order clock (tie: the step-1 tie rule), each item or block only
  the other copy has inserted after its nearest kept predecessor there. A text whose merged blocks equal one copy's is that
  copy's text verbatim; otherwise blocks are joined with their own separators (a blank line where a block now follows a
  different block), and a join that would not split back into the same blocks falls back to the field rule. Same block
  edited on both devices: the higher HLC wins; the app keeps no conflict copy or version history of notes and pages, so
  the other text is not kept. Task `activity` is the union of both logs by time, the newest 200. Page `blk` stamps are
  still written and merged (older clients' block merge).
- **When it applies.** Only between two live copies with current clocks (the stale-clock rule of step 1 is unchanged:
  otherwise exactly `pick` / `pickPage`), and per field only when both copies' entries describe their value (`"<field>$"`
  equals `CF.digest(value)`, or the value is empty with no entries) and the value is well formed (an array of at most 500
  items with distinct ids / values, a text of at most 500 blocks). Otherwise the field merges by its step-1 clock as one
  value and its entries follow the value they came with. So an older client, the REST API or a migration that changes a
  field without stamping can never make stale entries count.
- **Stamping** (`CF.stamp`, from `js/sync/crdt.js` for each changed array or text field of a local write, using `op.prev`):
  item / block clocks (with their evidence for id-array items) for what was added or changed, tombstones for what was removed, the order clock when the order of
  kept items changed, the digest. When the previous value was not described by its entries (an unstamped change), every
  item / block takes this write's clock (as a step-1 write of the whole field would); when the field never had entries,
  unchanged items stay without a clock and unchanged blocks get clock `0`. Nothing happens at load or on remote writes
  (no load-time work). Tombstones older than 90 days go at the next stamp of the field; at most 100 per field (newest);
  a field needing more than 602 entries keeps none; `CF.fit` keeps a record's `_clk` within 1,024 entries by dropping the
  largest families (those fields merge as one value). Whiteboards (edgeless): `CF.ITEM_CAPS` gives `pages.edgeless` 2,000
  items (`CF.itemCap(coll, f)`; every other field keeps `MAX_ITEMS` = 500), so its family may hold 2,102 entries
  (`CF.fieldEntryCap`), and `CF.CLK_CAPS` gives page records 4,096 clock entries (`CF.clkCap(coll)`; tasks and projects keep
  1,024). `capTombs(clk, coll)`, `fit(clk, coll)` and sync-delta's array patches take the collection.
- **Untrusted input** (`cleanClk`, both sides of every merge): keys containing `.`, `#`, `^` or `$` must match
  `<field>.<id>` / `<field>#<id>` / `<field>^` / `<field>$` with field `[A-Za-z][A-Za-z0-9_]{0,39}` and id
  `[A-Za-z0-9_-]{1,40}`, neither a prototype key, and a value of their grammar (≤ 64 characters), else they are dropped;
  an item's evidence that is not below its clock is dropped;
  HLCs inside tombstones and blocks are clamped like any clock; a `_clk` with more than 1,024 entries (plus `"@"`; a page:
  4,096) is dropped; a field with more than 602 entries (`pages.edgeless`: 2,102) loses them all; at most 100 tombstones per field are kept. A tombstone for an
  item (or ` ^id` block) the record's own value holds contradicts it (no stamp or merge writes one; kept, it would delete
  the item a merge later, so the merge would not be idempotent: red team R5-01): `cleanClk` drops it from current clocks
  (`CF.reconcile`, given the record by `clampFuture`). Stale clocks keep it: an older client that edits the value (say,
  adds a removed tag back) leaves its clocks as they were, the merge does not use them (`clkOf`), and rewriting them made
  that client's copy differ from the rewritten one only in `_clk` at the same `updatedAt`, so the older client kept its
  own by the content order and the group never settled (crdt-converge CC-08); a new device's stamp re-describes the
  field it edits, and other fields stay undescribed until then. The merge reads a copy's value as outranking such a tombstone, and the whole-value fallback
  drops it from the entries it copies (`CF.reconcileFamily`). The server's
  `validateSnapshot` refuses the same violations (more than 1,025 entries, a malformed family key or value, more than 602
  entries or 100 tombstones for one field) and a contradicting tombstone in entries that describe their value (only a
  forged copy has one; entries left stale by a REST / MCP edit are accepted: the merge does not use stale clocks). Merge structures
  are `Map`s; ids never index plain objects. The merge is linear per field (map and position lookups; red team R5-02), and
  the server refuses (`413`) an upload whose per-item work (items and text lines of fields with a digest entry, in records
  both copies hold, at most 501 per field and copy) passes `TRELLIS_SYNC_MAX_MERGE_ITEMS` (300,000).
- **Compatibility.** Snapshot format and `VERSION` unchanged. Entries written before the switch to 128-bit keys and
  digests (R5-04; only builds of this feature branch wrote any) carry an FNV digest, which no longer matches: such a field
  merges as one value (the stale-entries rule) until the next local write stamps it again (every item takes that write's
  clock, as after any unstamped change); no key is read in both forms. Pre-CRDT clients carry the entries as data; their edits
  make the copy stale (whole-record rule). A step-1 client (or a server with the step-1 lib) would drop tombstones and
  digests in its `cleanClk` and keep live item clocks as field clocks: such copies are not described and merge the field
  as one value, so nothing is merged on entries that do not describe the value. The server merges with the vendored
  `crdt-fields.js` (re-vendor after changing either lib file). Tests: test/crdt-fields.test.js (CF-01…13, CT-01…06),
  test/crdt-converge.test.js (random item and block edits incl. concurrent add / delete, reorders, old-format devices;
  oracle: an item or block is kept iff no removal saw its newest version, with that version's content),
  test/crdt-sync.smoke.js CS-04 (checklist ticks on two devices) and CS-05 (two paragraphs of one page),
  server/test/merge.test.js.

#### Delta sync

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Delta sync.** Devices exchange only what changed since they last synced, not the whole snapshot. Code: `lib/sync-delta.js`
(`TrellisSyncDelta`, pure, loaded right after js/sync/sync.js, vendored to the server as `vendor/sync-delta.js`).
- **Operations** (the op log's `ops`, see "Op log"): a record write is a patch from the version it was made from (`b`) to the
  version it made (`h`); both are `"h"` + 128 bits of SHA-256 of the record's exact JSON, so a version is named by its bytes.
  Record patch `p` (every part optional, lists of pairs keep their order): `s: [[field, value]]` fields set whole,
  `u: [field]` fields removed, `a: [[field, {put?: [[key, item]], del?: [key], ord?: [key]}]]` an id array or set of
  "Nested arrays and block text" per item (key = `CF.keyOf`: the item's id, or the hash of a set value; `ord` only when the
  order is not "kept items in their old order, then the new ones"), `t: [[field, at, del, ins]]` a text field (task /
  project notes, page body) as one splice, `c: [[key, value]]` / `cu: [key]` `_clk` entries set / removed, `ko` / `co` the
  record's / `_clk`'s key order when the steps above would not give it. `diff()` checks that the patch rebuilds the record
  byte for byte, else the op carries the whole record (`kind: "rec"`). A one-block edit of a 200-block page is a ~370-byte
  op, one tick of a 100-step checklist ~410 bytes (test DL-02). Since this step `CF.stamp` keeps the place of `_clk` keys
  it rewrites (only `_clk` key order changed), so a re-stamp names only the entries it changed.
- **Applying** (`reconstruct`, `incoming`): a receiver holding exactly version `b` rebuilds the sender's version `h` (each
  result is checked against `h`) and merges it with the snapshot merge (`mergeSnapshots` on just the records the ops wrote:
  `pickRecord`, tracked time, tombstones), so a delta gives the record a snapshot exchange of the sender's version gives.
  A receiver holding another version cannot rebuild it and takes the whole record instead (the server asks the sender:
  `need`; a client asks the server: `want`), which is the snapshot exchange of that record. A sender's ops for one record
  are chained (each `b` = the previous `h`) and merged once. A client applying the server's log uses planApply's rule: a
  record that has not moved on since the server's previous version takes the server's version, one that has is merged
  (`pickRecord`), purges follow `liveSurvives`. Settings travel per key as `{v, m, t}` (value, settingsMeta stamp, settings
  tombstones) and merge with the snapshot merge's per-key rule.
- **Protocol** (`POST /v1/delta`, server/src/delta.js, server/README.md "Delta sync"): the device sends
  `{v: 1, node, epoch, vector, entries, full, settings, want, digest: true}` = the op-log entries the server has not
  acknowledged (at most 400 per request; settings ops stripped), the records it sends whole, the settings keys changed since
  they were acknowledged, the records it needs whole, and its version vector `{node: last seq}`; the answer is
  `{ok, epoch, vector, entries, merged, mergedSettings, wanted, more, applied, digest}`, or `{need: [{coll, id, why}]}`
  (nothing was applied: send those records whole), or `{fallback: code}`. The server's log entries are its own patches from
  its previous version of each record to the new one (a push under the device's node and sequence numbers, every other write
  under node `_srv`), so a device that holds the server's version applies them exactly. Every request is idempotent
  (entries up to the server's `seq` for the node are skipped).
- **Node ownership** (red team R6-01). A node's `seq` on the server advances only through entries appended under that node.
  The snapshot exchange's `?delta=<node>:<seq>` is a claim, kept as the node's `base`: the node's own next push starts after
  `max(seq[node], min(base, vector[node]))`, i.e. never past what the pushing device's own vector says, so a claim by anyone
  else (any number) can neither skip a device's real entries nor demote it; the answer to the claim names the claimed
  position for the claimer only. Each device also sends a node key: a random 192-bit secret of its own (device meta
  `deltaNodeKey` `{node, key}`, `TrellisDeltaSync.nodeKey`) as `key` in every delta request and `?dk=` on the snapshot
  exchange. The server binds its SHA-256 to the node id on first use by a write-capable token (`keys` in the log, kept
  across epochs, at most `TRELLIS_SYNC_DELTA_MAX_KEYS`, expiring unused after four stale windows); then a push or sealed
  batch under that node without the key gets `fallback: "node_key"` (nothing changed), a pull without it is served but
  records nothing (no ack, no `seen`), and a claim without it neither makes the node known again nor resets its ack. This
  works for several devices sharing one token (each has its own node and key). Residual: a node that is not bound (an
  older client that sends no key, or the binding table full) can still be pushed as by any write-capable token of the
  sync space, and a peer that binds an older client's node id first gets that client `fallback: "node_key"` on each push
  (it then syncs by snapshot exchanges; nothing is lost). Tests: server/test/delta.test.js DS-23,
  app/test/sync-delta-client.test.js DC-07.
- **Device** (`js/sync/sync-delta.js`, `TrellisDeltaSync.create(env).sync()`): pushes, applies the answer in log order through
  `Store.applyRemote` (origin `remote`: nothing is logged or uploaded again; planApply's rule for records and settings keys
  changed here meanwhile), acknowledges (the server's vector is kept, the op log is compacted up to the acknowledged `seq`),
  pushes merge results the server lacks in the next round (at most 8 rounds; `more` answers continue), asks for records it
  could not rebuild (`want`), and when nothing is left compares a digest of every record (64-bit FNV of `coll/id` + JSON,
  XOR over the records) with the server's. State: device meta `deltaSync` `{[provider|address]: {epoch, vector, set: {key:
  signature}, full: [coll/id]}}`.
- **Fallbacks** to the snapshot exchange: the server's `fallback` `"epoch"` (a new device, or a new log: data.json written
  without a log entry, a restored backup), `"truncated"` (the server's log dropped entries the vector needs), `"gap"` (the
  device's entries do not follow on from what the server applied), `"stale"` (not a known node: dropped, evicted or never
  known, see "Log compaction"), `"node_key"` (the node is bound to another key, see "Node ownership"); and on the device: no epoch yet, clocks off, device meta `deltaSnap`, op-log entries the server never
  acknowledged that the bounded log dropped (`oplogTrunc`, or sequence numbers that do not follow on), entries from before
  the delta step, a digest mismatch (divergence), `404` (an older server: remembered for an hour), `400` / `413` (a request
  the server refuses), `409` (an encrypted space: the snapshot path asks for the passphrase). The snapshot exchange is the
  provider's usual one with `PUT /v1/data?delta=<node>:<seq>` (the snapshot carries this device's entries up to `seq`):
  its answer `delta: {epoch, vector}` is the vector to continue from, the op log is acknowledged up to `seq`, and the
  settings keys the snapshot carried are acknowledged; an answer without it (an older server) leaves the device on
  snapshots. Tests: app/test/sync-delta-client.test.js (DC-01…06, devices of real code against the real server in the same
  process), server/test/delta.test.js (DS-01…14).
- **Encrypted relay** (sync encryption on; `js/sync/sync-delta.js` `encSync`, `js/sync/sync.js` Keyring `sealBatch` / `openBatch` /
  `batchAccepted` / `commitBatch`, `runEncSnapshot`; server/src/delta.js `handleEnc`). The server cannot read entries, so it
  neither merges nor rebases: each device seals its changes since its last batch (the whole records its unacknowledged
  op-log entries wrote, as the snapshot holds them, plus purges and changed settings keys, at most 500 records per batch) as
  one envelope v3 `{format: "trellis-sync-enc", v: 3, kdf, salt, iv, data, node, seq}`: `node` / `seq` (the device's HLC
  node id and its own batch count, kept in the Keyring state across relays) in clear and bound with the header as AES-GCM
  associated data; inside `"TRELLIS-ENC3\n" + {node, seq, prev, vector} + "\n" + {recs, settings}` (`prev` = the IV of the
  sender's previous batch, `vector` = what it had applied). The request is `{v: 1, enc: true, node, epoch, vector, batch?}`;
  the server stores the batch by node and seq (`409 seq_conflict` for another envelope under a used seq or a seq that does
  not follow on; the very same envelope again changes nothing, so a lost answer resends the pending envelope unchanged)
  and answers `{ok, enc: true, epoch, vector, batches, more, snap: {etag, vector}, compact, applied}` or `{fallback}`. A
  receiver opens each batch (Keyring `openBatch`: replay protection per node, see docs/SECURITY-MODEL.md section 5:
  `plaintext_rejected`, `replay`, `gap`, `tampered`, `fork`; then `withheld` for a batch another device says it saw), merges
  each record with the snapshot merge against its own (`mergeSnapshots` on that record and its tombstone) and each settings
  key by the per-key rule, and publishes in its next batch whatever its merge has that the sender lacks. With whole records,
  delivery order across devices does not matter (the merge is symmetric, idempotent and absorbing). Compaction: past half the
  relay's bounds (`TRELLIS_SYNC_RELAY_MAX_BATCHES` / `_BYTES`) the answer says `compact`, and the device runs
  `runEncSnapshot` with `force`: it reads the sealed snapshot, merges, and uploads a fresh one whose sealed meta carries the
  vector it covers, with `PUT /v1/data?vector=<base64url JSON>`; the server drops the batches that vector covers (never more
  than it holds), and a device whose vector needs a dropped batch gets `fallback: "truncated"` and reads the snapshot (taking
  the covered vector from the authenticated snapshot). The server's `snap.vector` is never taken as authenticated (red team
  R6-03): a sealed snapshot with no vector (an older client's) or with sealed `partial: true` (written on such a base while
  the server named more coverage than its sealed vector) leaves the server's coverage as a claim (`claim` in the device's
  relay state): used only as the position to fetch from (else a compacted relay answers "truncated" for ever), as that
  node's `withheld` threshold, and to let the node's first batch past what the device authenticated re-anchor (Keyring
  `openBatch(env, expect, upTo)`: any seq in (authenticated, claim + 1] opens; the claim goes once a batch of the node
  opened). An inflated claim therefore never makes a genuine batch a `replay` or `gap`; replay, fork and tamper checks keep
  using only what the device authenticated, and with complete sealed vectors (only new clients) nothing changes. Test:
  app/test/sync-delta-enc.test.js DE-11. A new sealed snapshot (another device's compaction, or an older
  client's upload) changes `snap.etag`: every delta device reads it once and writes back only when its merge adds something
  (so devices reading it do not answer each other's uploads), which keeps older encrypted clients converging. Past the
  relay's bounds new batches are refused (`507 relay_full`) and the device compacts. A device's snapshot exchange
  acknowledges every op-log entry up to it (the snapshot carries them). Tombstones are not collected by vectors here: the
  server cannot read records (the 90-day / 100-per-field bounds stay).
- **Log compaction and garbage collection** (server/src/delta.js). The server's log keeps at most
  `TRELLIS_SYNC_DELTA_MAX_ENTRIES` (5,000) entries and `TRELLIS_SYNC_DELTA_MAX_BYTES` (8 MB); past either the oldest go and
  `floor[node]` remembers up to which seq (a vector below a floor gets `fallback: "truncated"`). The encrypted relay is
  bounded by `TRELLIS_SYNC_RELAY_MAX_BATCHES` / `_BYTES` and compacts through sealed snapshots ("Encrypted relay"). Every log
  entry has a position; the item and block tombstones an entry brings into the server's copy (`"<field>.<id>"` /
  `"<field>#<id>"` = `"~…"` in its patch or record) are queued with it (at most 20,000; the oldest fall back to the old
  bounds). Each known node's acknowledged vector (`nodes[node].ack`, the vector of its last answer) covers the log up to some
  position; once every known node has passed a tombstone's position, a push collects it from the stored record (at most 200
  records per push), provided the record still holds that very tombstone, and the change is logged under node `_srv`, so
  every device (the pushing one too) drops it with its next answer. A node that has not synced for
  `TRELLIS_SYNC_DELTA_STALE_DAYS` (default 90, the age at which `CF.stamp` drops tombstones anyway) is dropped from the known
  nodes (`dropped[node]`), so it cannot hold collection back for ever; when it comes back it gets `fallback: "stale"` and
  takes the snapshot exchange, whose `?delta=<node>:<seq>` makes it known again. A device becomes a known node only that way: a write-capable delta request from a node the log does not know (never known, stale, or evicted) gets `fallback: "stale"`, and a token without the write scope pulls without ever being a known node (it cannot push, so it neither holds collection back nor can bring a collected item back). Bounds (red team R6-02): at most `TRELLIS_SYNC_DELTA_MAX_NODES` (200) known nodes and `TRELLIS_SYNC_DELTA_MAX_NODE_BYTES` (256 KB) of them (past either the least recently seen go and take the snapshot exchange like a stale node); a stored acknowledged vector keeps only nodes with entries or floors in the log, each at most the log's position for it; past `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` (1,000) distinct nodes with entries or floors the log starts a new epoch (every device takes the snapshot exchange once). Tests: server/test/delta.test.js DS-21, DS-22. Collection waits while an older client
  (snapshot exchange without `?delta`) uploaded within the stale window (`legacyAt`: devices without vectors may still hold
  the removed item). The old limits stay as the safety cap: tombstones older than 90 days go at the next stamp, at most 100
  per field. The encrypted relay collects nothing (the server cannot read records). Tests: server/test/delta.test.js DS-19
  (collected, propagated, held back by an older client), DS-20 (a stale node is dropped, collection proceeds, it comes back
  through the snapshot exchange), DS-13 (truncation).
- **In the app** (js/sync/sync.js `_syncNowImpl` → `_deltaSyncRun`): `syncNow` uses delta sync when the provider names a client
  with `delta()` (`deltaClient`: the "Trellis Sync Server (direct)" provider of js/sync/server-on-web.js and the apps' self-hosted
  provider in js/platform/platform.js; js/sync/trellis-sync-http.js `delta(body)` posts `/v1/delta`), the op log has a backend (not the
  sandbox), and no isolated workspace shapes the snapshot (js/projects/workspace-isolation.js: the delta exchange describes the whole library;
  with isolation the engine falls back to the provider's snapshot path every time). Incoming entries go through
  `Store.applyRemote` with origin `remote` (nothing is logged or uploaded again; W11P's live upload and platform.js skip it).
  The op log is compacted up to what the server acknowledged. The snapshot exchange it falls back to is the provider's own
  sync with `ctx.deltaQuery` (`PUT /v1/data?delta=<node>:<seq>`; providers pass the answer's `delta` back through
  `runProvider`), or `TrellisSync.runEncSnapshot` with encryption on; both apply through `applySnapshot`. Pushes carry the
  device id the push channel knows (`W10D.wireDevice()`, so the server's "changed" nudge skips the device that wrote; a pull
  that changed nothing nudges nobody). `syncNow` resolves `{merged: null, stats, devices, delta}`; `stats.delta = {mode,
  fallback, sent, received, snapshot}` (bytes), and Settings → Sync shows "Changes only: {sent} sent, {saved} saved" after a
  delta sync (`sync.delta`, all 29 locales). The claude.ai "Trellis Sync" connector provider and the file providers keep the
  snapshot exchange (see Compatibility).
- **Measured** (`npm run perf:quick`, the 10,000-task library, a one-field edit; app/test/perf-app.js): see
  docs/REFACTOR-PLAN.md section 5 "Delta protocol (done)" for the numbers (a one-field edit: 0.64 s and 0.8 KB by delta against
  4.36 s and a 14.6 MB upload by the snapshot exchange); `sync.deltaOneEditRoundTripMs` and
  `sync.deltaOneEditKB` have budgets in app/test/perf-budget.json next to `sync.snapshotOneEdit*`. Smoke:
  app/test/delta-sync.smoke.js (two browser contexts against the real server: an edit travels as a few hundred bytes of
  POST /v1/delta with no snapshot request, a forced truncation falls back and converges, encrypted delta).
- **Compatibility**: older clients keep the snapshot exchange against a new server: their uploads are merged as before and
  logged under `_srv`, so delta devices receive them; new clients against an older server get no log from its snapshot
  answer and stay on snapshots (DC-04). Other transports stay on snapshots: file sync (WebDAV, a folder, Google Drive
  through the connector or natively) has no server that could merge or relay entries: each device writes its own file
  and reads the others', and a delta there would need per-device op files and vectors kept in the folder; the claude.ai
  "Trellis Sync" connector provider speaks the MCP tools `trellis_get_data` / `trellis_put_data` (snapshots); the claude.ai
  db is a storage backend, not a sync transport (its live documents are the state).
- **Equivalence** (app/test/sync-delta.test.js DL-03, seeded property test): a device's op stream (real Store, stamper and
  op log; field edits, checklist steps, tags, notes / page blocks, creates, trash, restore, purge; skewed clocks), delivered
  in random order with duplicates and later entries mixed in (the receiver buffers by `seq` and drops what it has), rebuilt
  per record and merged, equals after every delivery round the snapshot merge of the sender's records those entries wrote
  (as its snapshot at that point holds them), for receivers with and without concurrent edits of their own. Records the
  sender did not write are not part of the same edits: a receiver's own changes to them meet the sender's copy when the
  receiver sends them (crdt-converge CC-12 runs the whole exchange through the server). DL-01: `diff` / `patch` exact on
  random record pairs (key orders included); DL-05: hostile patches and entries refused, no prototype is touched.

##### `app/js/sync/sync-delta.js`

Moved here by restructure step 4 (start-up weight: the room the step's comment fixes in start-up files needed), unchanged.

```
/* Trellis delta sync, the device side (CONTRACT.md "Delta sync"; the server: server/src/delta.js, POST /v1/delta). Loaded
 * after crdt.js; a classic script and a CommonJS module (app/test/sync-delta-client.test.js drives it against the server).
 *
 * One run (TrellisDeltaSync.create(env).sync()):
 *   1. Checks that a delta exchange can describe what changed here: clocks on (crdt.js), no device meta "deltaSnap" (a
 *      write the op log could not describe), every op-log entry the server has not acknowledged still in the log (its
 *      sequence numbers follow on from the acknowledged one; device meta "oplogTrunc" names dropped entries), every entry in
 *      the delta format, a log epoch from the server. Otherwise: the snapshot exchange (env.snapshot(seq)), whose answer
 *      names the epoch and vector to continue from.
 *   2. Pushes the unacknowledged entries (at most CHUNK per request), the records whose chain of patches is broken here or
 *      that the server asked for (need) whole, and the settings keys changed since they were acknowledged, with this
 *      device's vector; applies what comes back in log order through Store.applyRemote (origin "remote": nothing is logged
 *      or uploaded again): lib/sync-delta.js incoming() per op (planApply's rule), the records the server merged otherwise
 *      (merged), settings keys (planApply's rule: a key changed here since is left for the next push), the records asked for
 *      (want: a patch for a version this device does not hold). A merge result the server does not have yet, or a record an
 *      interceptor changed on apply, is pushed whole in the next round.
 *   3. Acknowledges: the server's vector is kept, the op log is compacted up to the acknowledged sequence number.
 *   4. When nothing is left to push or fetch, compares a digest of every record with the server's (lib/sync-delta.js
 *      digest): a mismatch means divergence, and the snapshot exchange follows.
 * Fallbacks to the snapshot exchange: the server's answer {fallback: "epoch" | "truncated" | "gap" | "stale"}, a digest
 * mismatch, an older server without the endpoint (404: remembered for an hour), a request the server refuses as malformed or
 * too large (400 / 413), an encrypted sync space (409: the snapshot path asks for the passphrase), the checks of step 1.
 * After a snapshot exchange the vector is the one its answer names (PUT /v1/data?delta=<node>:<seq>), the op log is
 * acknowledged up to seq, and the settings keys it carried are acknowledged.
 *
 * Encrypted (env.codec on, CONTRACT.md "Encrypted relay"): sealed batches (envelope v3) through the server's relay instead:
 * whole records, checked per node for replay, gaps, tampering, forks and withheld batches; a new sealed snapshot is read
 * once; compaction and fallbacks run the encrypted snapshot exchange (env.encSnapshot: sync.js runEncSnapshot).
 *
 * State: device meta "deltaSync" {[key]: {epoch, vector, set: {key: signature}, full: ["coll/id"], unsupported?: ms}} per
 * server (key = provider and address); device meta "deltaNodeKey" {node, key}: this device's node key (red team R6-01), a
 * random secret sent with every delta request (`key`) and snapshot exchange (`?dk=`: TrellisDeltaSync.nodeKey), which the
 * server binds to the node id on first use, so no one else can push or acknowledge as this device.
 *
 * Per workspace (shared spaces, CONTRACT.md "Shared spaces"; js/spaces/spaces.js): create({ws: <space workspace id>, …}) runs one
 * engine for that space only. Its op-log entries are those carrying `ws` (crdt.js), its records those whose workspaceId
 * is ws (or env.keep), and its device meta (deltaSync, deltaNodeKey, deltaSnap, oplogSeq, oplogTrunc and the settings
 * bookkeeping) lives under "ws:<id>:<key>", so a space's vector, node key, sequence and acknowledgements never mix with the
 * personal library's or another space's. Without ws the engine is the personal one: it sees only entries without `ws` and
 * compacts only those, and env.keep(coll, id) (sync.js: not a space record) narrows the records it digests and pushes.
 *
 *   TrellisDeltaSync.create({store, oplog, meta, node, key, request(body) → {json, bytes}, snapshot(seq) → {delta} | null,
 *     settings() → the synced settings, skip() → [keys not synced here], enabled() → bool, now?, ws?, keep?, holdAck?() → bool})
 *     → {sync() → Promise<result>, localDigest(), state()}
 *   result: {mode: "delta" | "snapshot", fallback?, rounds, pushed, applied, sent, received, digest?} */
```

#### HTTP sync banner

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- HTTP sync banner on the main views, dismissed per destination origin in device meta `w6dHttpHidden`.

#### Sync server API tokens, previews and blobs

*From the old contract, "Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (wave9-pages.js, prefix w9p)":*

- **API tokens** (Settings → Sync → API tokens): `/v1/api-tokens` on the user's Trellis Sync server (`W6D.syncServer()`), scopes read / write /
  capture, optional project ids, expiry (7/30/90/365 days or never). Server rules: server/README.md.

#### Command-line client (`trellis`)

The sync server package ships `trellis` (server/src/cli.js; server/README.md "Command line (`trellis`)", docs/cli.md), a
Taskwarrior-style client and terminal UI over the REST API. It reuses the app's pure modules through server/vendor: the filter
language and Taskwarrior date words (js/core/parse.js), urgency (lib/urgency.js), the priority table (lib/tw-prio.js) and the
Taskwarrior export mapping (js/taskwarrior/taskwarrior.js `TWA.toExport`, vendored as vendor/taskwarrior.js). On an encrypted library it
speaks this chapter's envelope v2 itself (PBKDF2-SHA256 → AES-256-GCM, header as associated data, plaintext
`TRELLIS-ENC2\n` + meta `{deviceId, savedAt, ctr, vector}` + snapshot) and merges with lib/sync-merge.js, so those formats
are a contract with it too: server/test/cli-encrypted.test.js seals with this file's Keyring and reads the client's output
back with it. Annotations go through `POST/DELETE /v1/tasks/:id/comments` (comments `{id, text, at}`, as the drawer writes).

#### Live push (server events) and the merge base

*From the old contract, "Wave 10 data (wave10-data.js, prefix w10d; server/src/event-stream.js)":*

- Sync (js/sync/sync.js): `planApply(state, merged, {base})` — `base` = the snapshot the sync uploaded; records created or edited and
  settings changed while the sync was in flight are kept / merged again instead of deleted or put back (`applySnapshot(merged, base)`).
  `syncNow()` called during a run whose snapshot misses newer local changes returns one shared follow-up run (`_syncInFlight` covers it).
- Sync server push: `GET /v1/events` (SSE: `hello`, `changed {by, at, enc}`, `presence`), `POST/GET /v1/presence`. The app's
  self-hosted client sends `X-Trellis-Device` on every request; an upload that changes no data sends no `changed`.
- API `window.W10D`: `remCfg`, `dateOnlyTimes(t)`, `server()`, `blobHandles(a)`, `uploadPending()`, `download(a, force)`,
  `loadDownloaded()`, `push` (state "off" | "connecting" | "live" | "polling", nudges, syncs, presence), `connect`, `disconnect`,
  `pushTick`, `onEvent`, `parseStream`, `publishPresence`. Tests: test/wave10-data.smoke.js (W10D-01, 04–07), test/sync-block-merge.test.js,
  server/test/event-stream-blobs.test.js.

#### Live upload

*From the old contract, "Wave 11 performance at scale (wave11-perf.js, prefix w11p)":*

- **Sync**: server `mergeSnapshots` compares records without building sorted JSON (`sameStable`) and answers `upToDate: true` when its
  merged copy equals the upload; the clients (js/sync/server-on-web.js, sync-selfhosted.js, platform.js) then skip downloading the snapshot.
  js/sync/sync.js memoises each record's JSON during one merge.
- **Upload at once while live** (TickTick #123): with the wave-10 live channel connected (`W10D.push.state === "live"`), local writes
  (Store change events, not those with origin `remote` (`applySnapshot`) or `sync`) start a sync 1.5 s after the last one; at least
  1.5 s (or 2× the last sync's duration) between uploads; tracked-time saves from the timer wait up to 60 s; a sync started by anything
  else carries pending edits. Per device off switch: Settings → Sync → Live upload (js/sync/live-upload-switch.js) or `W11P.setLiveUpload(false)` (device meta `w11pLiveUpload: false`). State:
  `W11P.upload` {pending, runs, edits, lastMs, lastWhy}.

*From the old contract, "Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c)":*

- **Live upload switch**: Settings → Sync → "Live upload" (`W12C.liveUpload()`, `W12C.setLiveUpload(on)`).

#### Devices

Package j-devices (js/sync/devices.js start-up stub, Lazy group `"devices"`: lib/device-auth.js, js/sync/devices-ui.js;
server/src/devices.js; docs/SECURITY-MODEL.md "5d. Devices"; server/README.md "Devices"). Each device of a library that syncs
with the page's Trellis server (provider `selfhosted-web`) signs in with a credential of its own.

- Device meta `w5dServer` gains `deviceId` (the public id the server lists), `devGuid` (the secret device id), `devCred` (a
  credential saved before its registration, cleared after), `devTryAt` (the last failed migration try), `rekey` (a key
  rotation waiting to re-register), `removed` (`{at, reason, prev, wiped?}` after a removal), `actSince` (the newest activity
  entry seen). `token`, `devGuid` and `devCred` are sealed in the vault (`SECRET_META.w5dServer`). Meta `devNotice`: the
  one-time migration notice was shown.
- Credential: `"tdv_" + b64u(HMAC-SHA256(HKDF-SHA256(raw sync key of the current salt, 32 zero bytes,
  "trellis-device-auth-v1"), devGuid))`, random (`TrellisDeviceAuth.randomCredential`) without encryption. Public id:
  `b64u(SHA-256("trellis-device-id-v1|" ‖ devGuid)[0..16])`.
- `TrellisDevices` (start-up): `active()`, `due()`, `ensure()`, `removal(e)` (only `{status: 401, body: {code:
  "device_removed", device: <this deviceId>}}` → `{wipe: body.wipe === true, reason}`, else `null`), `cfg()`, `load()` →
  `DevicesUI`, `meta()`, `T(key, fallback, vars)`. Hooks `"sync:after"` (activity on success, removal on failure),
  `"devices:event"` (js/sync/live-push.js: the server's `devices` event), `"syncEnc:switched"` (package l-crypto: re-register
  keeping the other devices, `w5dServer.rekeyKeep`; `DevicesUI.ensure` then sends `PUT …/credential` without
  `others: "remove"`), Layers `"sync:prepare"` and `"syncEnc.rotate"` (a passphrase change: the other devices are removed).
  A page loaded with `#trellis-removed=…` (after the erase) shows the removal notice.
- `DevicesUI` (lazy): `ensure()` (migration / re-registration), `removed({wipe, reason})` (`AppLock.wipe({hash})` and a reload,
  or forget the credential), `afterWipe(hash)`, `notices(list, live)`, `settingsHTML()`, `startPair({prev})`, `test`.
  ACT: `dv-pair-start`, `form:dv-pair-start`, `dv-add`, `form:dv-claim`, `dv-approve`, `form:dv-approve` (PIN),
  `dv-pk` (passkey), `form:dv-words`, `dv-lockset`, `dv-deny`, `dv-rename`, `form:dv-rename`, `dv-remove`, `dv-remove-go`,
  `dv-wipe` (`data-act-change`), `dv-refresh`, `dv-again`, `dv-notice-x`.
- `AppLock.confirm(secret)` → `"ok" | "wrong" | "wait" | "none"` (the lock's counter and back-off; opens nothing),
  `AppLock.confirmPasskey()` → boolean (a fresh assertion with user verification), `AppLock.factors()` → `{pin, passkey}`,
  `AppLock.wipe({hash})`. `SyncEnc.exportFor()` / `SyncEnc.adopt(o)`: the keys a paired device is sent / takes
  (`{salt, iterations, kdf, gen, retired, keys: {key id: raw base64}, phrase}`; kdf / gen / retired: package l-crypto).
- Settings section `dv-devices` (category sync). Strings `dev.*`. Tests: test/device-pairing.test.js (JDV-xx),
  test/device-pairing.smoke.js (JDS-xx), server/test/devices.test.js (DV-xx).
- Server identity and device proofs (docs/SECURITY-MODEL.md "5h"; Lazy group `"trust"`: lib/transport-sig.js,
  js/sync/server-trust.js, then its screen js/sync/server-trust-ui.js). js/sync/trellis-sync-http.js routes every request to a known server's API (`w5dServer.url` /
  `backupUrl`, or a pinned address) through `TrellisTrust.fetch`: its providers through `TrellisSyncHttp.trustFor(base,
  fetch)` (`createSelfHostedProvider({trusted: true})` skips it), every other caller through the page's one fetch wrapper
  (js/security/redaction.js), which calls `TrellisSyncHttp.viaTrust(fetch, input, init)`. The fetch underneath gets plain
  header objects.
  Device-local, never synced or backed up: localStorage `trellis-server-pins` (`{<base>: {kid, publicKey, fp, pinnedAt,
  how: "first-use" | "rotation" | "trusted", rotatedFrom?, trustedOver?}}`), localStorage
  `trellis-server-bound` (`{<base>: {<SHA-256 of the credential>: <key id> | "conflict"}}`), IndexedDB
  `trellis-transport` store `keys` (per base `{priv (non-extractable ECDSA P-256), spki, keyId, at}`). A hard stop throws
  `{status: 0, code: "server_untrusted", reason: "bad_sig" | "unsigned" | "bad_doc" | "key_changed"}` (never a removal) and
  shows `#ttAlert` (`role="alertdialog"`; "Trust the new key" needs `[data-tt="confirm"]` ticked). The pairing box gains
  `serverKey: {kid, publicKey}` (the approver's pin; the new device stops when its own differs) and the complete step
  sends `proofKey`. Settings section `tt-identity` (category sync); `TrellisDevices.fpLine(url)` (the fingerprint line,
  also under "Allow insecure connections"). Strings `trust.*`. Tests: test/server-trust.test.js (STR-xx),
  test/transport-sig.test.js (TSG-xx), test/server-trust.smoke.js (STS-xx), server/test/mitm-binding.test.js (MB-xx).

#### Freshness signals

Withholding and freezing made visible (js/sync/freshness.js, lazy, `SyncFresh`; docs/SECURITY-MODEL.md section 5 "Withholding
and freezing"). Device-local; the only data that leaves the device is the mark below, inside channels that are already sealed.

- Keyring hook: `TrellisSync.Keyring({…, onFresh(kind, info)})` (only the library's keyring, `SyncEnc.ring`, sets it; shared
  spaces' and direct-sync keyrings do not). `kind` `"seal"` → the mark to seal (`encode` puts it in the v2 envelope's sealed meta
  as `fr`, `sealBatch` in the v3 batch's); `"open"` with `{deviceId, ctr, fr}` after a v2 envelope passed the rollback checks,
  `{fr}` after a v3 batch passed seq / chain / fork; `"ack"` from `committed()` and from `batchAccepted()` of the pending batch;
  `"due"` → `true` when an idle device should send its heartbeat. `kr.beatDue()`: js/sync/sync-delta.js seals an empty batch
  (`{recs: [], settings: {}}`, merges nothing) in a sync's first round when it is due. A hook that throws never fails a sync.
- Mark `fr` (sealed): `{v: 1, d: sync device id, s?: server device id (w5dServer.deviceId), n?: name, c: counter
  (max(last + 1, now)), p: when this device last pulled, k: {device id: counter} (at most 32, the newest held)}`. Read side:
  `v === 1`, ids `[\w.:-]{1,64}`, an envelope's `fr.d` must equal its sealed `deviceId` (else the mark is ignored), a counter
  more than a day ahead of this device's clock is refused.
- Device meta `syncFresh`: `{c, pend, acks: [{c, at}] (the last 40 acknowledged writes), ev: {device id: {c, got, via: "d" |
  "r", s, n, beats, gap}}, views: {device id: {me, p, c, got}}, srv: {at, list: [{id, name, current, seen, created}]} | null,
  syncs: [times], since, last, dismissed: {incident id: at}}`. Meta `syncFreshCfg`: `{days}` (1, 3, 7 or 14; default 3) and
  `ms` (tests only: the threshold in ms).
- `SyncFresh.core` (pure; CommonJS): `thresholdOf(cfg)`, `beatEvery(T)` (T / 3, at most 12 h), `margin(T)` (T / 6, at most
  1 h), `norm(state)`, `seal(st, me, now)` → `{st, fr}`, `ack(st, now)`, `take(st, me, info, now)`, `bump(st, id, c, via, now,
  extra)`, `server(st, list, now)` (GET /v1/devices; each lastSeenAt aged against the list's own `current` entry), `synced(st,
  now)`, `beatDue(st, T, now)`, `assess(st, {me, T, now, e2e, plainDevs})` → `{rows, incidents}`; incidents `silent` (server
  claim within T, its claim more than T after the newest authenticated write), `frozen` (no fresh server list: a device that
  beat at least every 2 × beatEvery stays still for T while this device synced 3+ times over T / 2), `own` (a device's mark
  pulled more than margin(T) after an acknowledged write of this device yet holds an older counter for it); none without
  end-to-end encryption.
- `SyncFresh` (page): `hook(kind, info)`, `synced(ok)` (after each sync; reads GET /v1/devices at most every min(6 h, T / 3)
  with this device's own credential, provider `selfhosted-web` only), `statusHTML()` (Settings → Sync's status area,
  js/sync/sync-settings.js `pxFreshHTML`), `sectionHTML()` / `title()` (Settings section `sfr-fresh`, category sync),
  `state()`, `assess()`. With direct sync open (`TrellisP2PApp.current.devices()`, read at most every 30 s) the section also
  lists each active peer's last contact verified with its own signature (display only). ACT: `sfr-x` (dismiss one incident), `sfr-days` (`data-act-change`). js/sync/sync-settings.js loads
  the file in Layers `"sync:prepare"` and calls `synced` from Hooks `"sync:after"`. Strings `sfr.*` (locales/lazy.json).
  Tests: test/sync-freshness.test.js (SFR-xx), test/sync-freshness.smoke.js (SFS-xx).

#### Dropbox

*From the old contract, "Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)":*

- **Dropbox (225).** Layout: `/<app folder>/Trellis Sync/trellis-sync-<device>.json` (unchanged) and
  `/<app folder>/Trellis Sync/attachments/<attachment id>` (ids must match `[A-Za-z0-9_-]{1,128}`). The provider's sync is
  `W13CM.dbxSync` (GX.DropboxTransport through a fetch that waits out 429 Retry-After, at most 60 s, twice; a 409 on a write
  creates the folder and retries once; a 401 refreshes the token once, then "Dropbox sign-in expired or was revoked;
  reconnect"). After the device files: this device's large files (`local: "idb"`) without `dbx` are uploaded (sealed `TRB1`
  with sync encryption on, through `W10D.blobBody`; over 150 MB in an upload session of 8 MB parts) and the record gets
  `blob: <sha256 of the uploaded body>`, `blobEnc` when sealed, `dbx: 1`; files in attachments/ that no task, project or
  page names and that are over a day old are deleted. Another device downloads a file the first time its task opens
  (checked and opened with `W10D.blobFile`, kept in IndexedDB; attSrc then serves it). A missing file is an error on that
  attachment, never on the sync. Test connection: `POST /2/users/get_current_account` on the API host and a download of
  `Trellis Sync/.trellis-ping` on the content host (409 not_found = reachable), shown separately. First run: after the PKCE
  redirect, `syncNow("dropbox")`; on success the sync meta gets `provider: "dropbox", auto: true`; on failure the previous
  provider stays. Disconnect (Sign out) clears the device's tokens and leaves the Dropbox files. Tokens are device meta
  `gxDropbox` fields kept in the vault (and the refresh token in the apps' keychain: "Refresh tokens in the keychain").
  `GXUI.dbxDeps()` hands the lazy module the fetch / auth / account.
- **Sync encryption suggested (owner decision).** While the sync provider is Dropbox and `SyncEnc.state().on` is false,
  `dbxHTML` shows `[data-w13c-enc]` (`w13c.dbxEncHint` and the button `w13c.dbxEncGo`, `data-op="dbxEncOpen"`). `dbxEncOpen`
  closes any modal, goes to `settings/sync`, scrolls to `#pxEnc` and focuses its first field. Nothing is turned on by itself.
  The one-time modal after a sync (device meta `dbxEncTip`) is gone: Dropbox is a remote provider, so its first sync waits for
  the passphrase step ("End-to-end encryption by default", section 6.2); a first run held by it (`e2e_choice`) makes Dropbox
  the provider with automatic sync on and opens that step, whose choice runs the first sync.

*From the old contract, "Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)":*

- **Dropbox files of another device (225).** js/tasks/attachments-large.js leaves `dbx` files out of its "Large files" note and its link text
  says the file is in Dropbox (`w13c.dbxAway`); js/sync/dropbox-files.js dbxDrawer shows that line when the file is neither here nor
  downloading; js/tasks/attachments-server.js `blobHandles` excludes `dbx` files and never fetches them from the sync server.

*From the old contract, "Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (wave13-e.js W13E; prefix w13e, strings w13e.*)":*

- **Dropbox sign-out revokes (E3, G5).** `ACT["gx-signout"]` (js/integrations/accounts.js) clears the device's tokens first (as
  before), then for `gxDropbox` calls `W13C.call("dbxRevoke", oldAccount, fetch)` (js/sync/dropbox-files.js): `POST
  <apiBase>/2/auth/token/revoke` with `Authorization: Bearer <access token>` and no body. An access token that is missing or
  expires within 60 s, or a 401 answer, is refreshed once with the refresh token (`GX.refreshToken`; the new token is not
  stored) and the revoke repeated. Any failure (offline, error, refused refresh) shows a notice ("Signed out here. Dropbox could
  not be reached to revoke access; …"). Files in Dropbox are never touched.

#### Sync move check

*From the old contract, "Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (wave13-e.js W13E; prefix w13e, strings w13e.*)":*

- **Files that can't follow a sync move (E4, G6).** `syncMove(to, go, no)` (js/core/ui-base.js) wraps every destination change:
  Settings → Sync "Sync with" (`px-sync-provider`, `to = {provider}`), the sync server address (`w5d-srv` url, `to = {server}`,
  only when an address was set and it changes) and the apps' provider picker and folder picker (js/platform/platform.js `pf-provider`,
  `folder-pick` with `to = {provider: "folder:<old path>"}`). Without any `local: "idb"` attachment it runs `go()` at once; otherwise
  `W13E.moveGuard(to)` lists the task / project attachments with `local: "idb"`, not yet `missing`, whose bytes are not in this
  device's IndexedDB (`W7D.files`) and that the new destination does not hold (Dropbox holds `dbx` files; a server provider holds
  `blob` files that are not `dbx`; a new server address, a folder, WebDAV, OneDrive and Drive hold none). None → `go()` with no
  dialog. Else a dialog (task or project name · file name) with Cancel and "Continue without these files": Continue writes
  `missing: "sync-move", missingAt: <ms>` on those attachment records (kept otherwise as they were) and runs `go()`; Cancel
  (or Esc / closing the dialog) runs `no()` and leaves the old destination. Nothing is deleted, here or anywhere. The drawer
  (`DRAWER_SECTIONS`, ui-base.js) shows "<name>: File missing — it was not available when sync moved" for each such record.
  Older clients keep and sync the two fields and ignore them. Page attachments are not checked.

<a id="feature-tasks"></a>

### 6.3 tasks: Task rows, drawer, quick add and capture, subtasks, reminders, dates, attachments, time tracking, templates

Folder `app/js/tasks` ([code map](../docs/CODEMAP.md#area-tasks)). The task as a unit of work, from capture to completion.

The task as a unit of work: rows and the drawer, quick add and capture, checklists, subtasks, reminders, dates and time zones, attachments, comments, time tracking (Super Productivity parity), templates and the template gallery. The Task record and the Reminder shape are in section 3.

**At a glance** (`node scripts/contract-check.js --glance tasks` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/tasks/reminders.js` (start-up): Trellis reminders: multiple absolute/relative reminders (Vikunja), automatic start/due reminders with per-task mode and repeat-after-due (Mindwtr), digests, in-page … ACT: `al-done`, `al-snooze`, `al-open`, `al-dismiss`, `al-go`. Settings written: `digestFired (not in SYNC_KEYS)`. Strings: `lock.*`. Tests: extension-order.smoke.js.
- `js/tasks/drawer.js` (start-up): Trellis task detail drawer. ACT: `att-open`, `lp-pick`, `d-link-task`, `d-notes-mode`, `d-clear`, `d-prio`, `d-energy`, `d-ctx`, `d-tag`, `d-color`, `d-cover`, `del-step`, `link-del`, `rec-clear`, `rec-day`, `rem-add`, `rem-custom`, `rem-del`, `rel-add`, `rel-del`, `cmt-del`, `cmt-edit`, `cmt-cancel`, `cmt-save`, `cmt-order`, `d-menu`, `d-dup`, `d-archive`, `d-cancel`, `d-trash`, `d-restore`, `d-skip`, `d-cancel-series`, `d-checklist-reset`, `d-backdate`, `d-backdate-x`, `d-backdate-ok`, `d-to-project`, `copy-ident`, `myday-toggle`, `ai-steps`, `ai-steps-apply`, `del-file`, `act-filter`, `act-all`, `act-open`, `d-sec`, `d-qdate`, `d-copy-title`, `d-copy-details`, `d-copy-link`, `d-done-edit`, `d-done-x`, `d-done-save`. Registers: `Layer points: act:lp-pick, act:cmt-del`. Stored: `layout lookupTitles`. Strings: `drawer.*`, `plx.*`, `w9a.*`. Tests: ui-interact.smoke.js, wave9-ai.smoke.js.
- `js/tasks/time-tracking.js` (start-up; `SP`): Trellis × Super Productivity. ACT: `sp-idle-choice`, `sp-idle-task`, `sp-idle-ok`, `sp-al-start`, `sp-al-myday`, `sp-al-tomorrow`, `sp-cd-start`, `sp-cd-x`, `sp-brk`, `sp-play`, `sp-dur`, `sp-focus`, `sp-behind`, `sp-dur-save`, `sp-dur-day`, `sp-dur-del`, `sp-dur-add`, `sp-md-addall`, `sp-md-tomorrow`, `sp-c-new`, `sp-c-edit`, `form:sp-c-save`. Registers: `ROUTES`, `AFTER ×3`, `NAV_EXTRA ×4`, `DRAWER_SECTIONS`, `ROW_META`, `COMPLETE_HOOKS`, `SWEEP_HOOKS`, `ALERT_AFTER`, `BODY ×4`, `Pipes: quickadd:fields`, `Layer points: sp:behindRoll, sp:matchPanel, act:sp-play, body:habits, act:sp-c-new, act:sp-c-edit, act:form:sp-c-save, body:boards, body:sp-board`. Settings written: `boards`, `counters`, `metrics`, `tracking (not in SYNC_KEYS)`, `workDays (not in SYNC_KEYS)`. Strings: `lzf.*`, `spv.*`, `tw2iv.*`. Routes: `finish-day`, `worklog`, `habits`, `boards`, `sp-settings`, `board-<id>`. Tests: codemap.test.js, extension-order.smoke.js, features.smoke.js, startup-split.test.js, ui-sp.smoke.js, ui-sp.test.js, wave9-data.smoke.js, xo-dump.smoke.js.
- `js/tasks/billable.js` (lazy, Lazy group "timetracking" of `js/tasks/time-tracking.js`): billable time and the weekly timesheet. New fields: task `billable` (true, false or absent for the project default), project `rate` (per hour), settings `billRate` and `billCur`. `SP.billRate`, `SP.isBillable`, `SP.weekOf`, `SP.timesheet`, `SP.timesheetCSV` (cells through `SP.csvCell`, which guards against spreadsheet formulas). An `AFTER` entry puts the Timesheet first on the Worklog page (`.bill-box`, rows `tr[data-bill]`, cells `input.bill-cell[data-act-change="bill-cell"]`, `data-act="bill-week"`, `bill-csv`, `data-act-change="bill-task"`, `bill-rate`, `bill-cur`); a `DRAWER_SECTIONS` entry adds the Billable choice `.bill-dr` to the drawer; a `Plane.psSections` entry adds the project's rate (`.bill-ps`, `data-act-change="bill-prate"`). UI state `S.ui.billWeek`. Tests: `test/industry-gaps.smoke.js` IG-28, `test/industry-gaps.test.js` IGU-23.
- `js/tasks/time-tracking-ui.js` (lazy, Lazy group "timetracking" of `js/tasks/time-tracking.js`, loaded when idle while Features → Worklog and Finish day (`featTimeTracking`, on by default) is on, and on first use either way): Time tracking pages: Finish day, the Worklog and its export, Settings → Time tracking, breaks and timers (`SP._h.settingsHTML`, behind `window.spSettingsHTML`). ACT: `sp-fd-tab`, `sp-fd-week`, `sp-fd-time`, `sp-fd-brk`, `sp-fd-met`, `sp-fd-reflect`, `sp-fd-remind`, `form:sp-fd-add`, `sp-fd-move`, `sp-fd-day`, `sp-fd-save`, `sp-wl-tog`, `sp-wl-edit`, `sp-wl-set`, `sp-wl-restore`, `sp-export`, `sp-ex`, `sp-ex-col`, `sp-ex-copy`, `sp-ex-dl`, `sp-set`. Registers: `BODY ×2`, `Layer points: act:sp-fd-save, body:worklog`. Settings written: `metrics`, `workDays`, the Settings section's keys. Tests: ui-sp.smoke.js, views-extra.smoke.js, extension-order.smoke.js, features.smoke.js.
- `js/tasks/time-tracking-pages.js` (lazy, loaded by `js/tasks/time-tracking.js Lazy.group("sppages")`): The Habits and Boards pages of js/tasks/time-tracking.js (Super Productivity simple counters and rule-based boards) ACT: `sp-c-inc`, `sp-c-dec`, `sp-c-toggle`, `sp-c-del`, `sp-c-note`, `form:sp-c-note`, `sp-b-move`, `sp-b-preset`, `sp-b-new`, `sp-b-edit`, `sp-bp-add`, `sp-bp-del`, `sp-b-save`, `sp-b-del`. Settings written: `boards`, `counters`. Tests: features.smoke.js, startup-split.test.js.
- `js/tasks/markdown-notes.js` (start-up): Markdown notes; list density (Ctrl/Cmd+Shift+C). ACT: `px-density`. Settings written: `density`. Strings: `density.*`, `links.*`. Tests: redteam-client2.smoke.js, redteam-client3.smoke.js.
- `js/tasks/interact.js` (start-up; `W13A`): Trellis interactions: quick-add token suggestions, capture Focus star and destination, task context menu (right-click / long-press), Ctrl/Cmd and Shift multi-select, … ACT: `qa-star`, `qa-dest`, `qa-sec`, `form:cm-newproj`, `cl-pick`, `row-menu`, `w13a.undo`, `w13a.f2`, `w13a.cal`. Registers: `AFTER ×2`, `SETTINGS_SECTIONS`, `Layer points: interact:openMenu`. Settings written: `calendarSystem`. Stored: `layout f2Mode`, `layout undoToasts`. Strings: `common.*`, `drawer.*`, `interact.*`, `qa.*`, `toast.*`, `tpl.*`, `w13a.*`, `w5d.*`. Tests: ui-interact.smoke.js, w13-tasks.smoke.js*.
- `js/tasks/outline.js` (start-up): Trellis outline & availability extras (cross-tool gaps from docs/BENCH-*.md) ACT: `sub-twist`, `sub-hide-done`, `ol-hold`, `ol-reviewed`, `ol-pause`, `ol-detach`, `ol-set`, `ol-hide-done`, `ol-set-every`. Registers: `ROUTES`, `AFTER ×3`, `NAV_EXTRA`, `ROW_META ×2`, `SETTINGS_SECTIONS`, `COMPLETE_HOOKS`, `BODY`. Settings written: `reviewEvery`, `tagHold`. Stored: `layout hideDoneSub`, `layout subCollapsed`. Strings: `hold.*`, `planned.*`, `repeat.*`, `review.*`, `settings.*`, `sub.*`, `toast.*`. Routes: `review-projects`. Tests: bench-engine.smoke.js.
- `js/tasks/templates.js` (start-up; `Template`): Trellis templates (Todoist / TickTick / Things / OmniFocus) ACT: `tpl-save-task`, `tpl-save-project`, `form:tpl-save`, `form:tpl-apply`, `tpl-apply`, `tpl-rename`, `form:tpl-rename`, `tpl-del`, `tpl-pick`. Registers: `ROUTES`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `Hooks: capture:opened`, `Layers: act:new-project, body:templates, act:tpl-pick`, `Layer points: body:templates, act:tpl-pick`. Settings written: `templates (not in SYNC_KEYS)`. Strings: `common.*`, `lzf.*`, `tpl.*`, `w7u.*`. Routes: `templates`, `project-<id>`. Tests: bench-features.smoke.js, globals.smoke.js*, parse.test.js*, sp-vik.smoke.js*, todo-tt.smoke.js*, wave11-notes.smoke.js*.
- `js/tasks/cross-tool-extras.js` (start-up): Trellis cross-tool features from the benchmarks (docs/BENCH-CLOSED.md, BENCH-SUPERPROD.md, BENCH-VIKUNJA.md) ACT: `ev-toggle`, `up-range`, `up-range-clear`, `ei-create`, `ei-revoke`, `ical-create`, `ical-revoke`, `acc-set`, `acc-tint`, `icon-open`, `icon-set`, `form:icon-set`, `pg-weekly`, `pg-off`, `pg-vacmode`, `pg-vac`, `bl-toggle`, `bl-view`, `def-set`. Registers: `AFTER ×2`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS ×3`, `SIDE_AFTER`, `Hooks: route:change`, `Layers: body:today, body:upcoming, act:up-days, quickAdd`. Settings written: `daysOff (not in SYNC_KEYS)`, `listEvents (not in SYNC_KEYS)`, `vacationMode (not in SYNC_KEYS)`, `vacations (not in SYNC_KEYS)`, `weeklyGoal (not in SYNC_KEYS)`. Stored: `layout accent`, `layout listTint`. Strings: `bench.*`, `common.*`. Tests: bench-features.smoke.js.
- `js/tasks/planning.js` (start-up): Trellis planning extras modelled on Things 3 and OmniFocus 4 (clean-room, from product behaviour. ACT: `pn-when`, `pn-when-date`, `pn-seq`, `up-ghost`, `pn-ghost-move`, `tb-tag`, `tj-open`, `tj-pick`, `tk-set`, `pn-set`, `pn-avail`, `form:pf-pick`, `pf-open`, `pf-clear`, `pf-project`, `fc-day`. Registers: `ROUTES ×3`, `AFTER ×2`, `NAV_EXTRA ×3`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`, `BODY`, `Hooks: project:complete, project:completed`, `Layers: act:new-project, act:edit-project, act:form:pj-project`, `Layer points: body:forecast`. Settings written: `tagKeys (not in SYNC_KEYS)`. Stored: `layout pfocus`. Strings: `plan.*`. Routes: `anytime`, `inbox`, `forecast`, `outline`. Tests: features.smoke.js, plan-engine.test.js, r10-views.smoke.js, startup-split.test.js, planning.smoke.js.
- `js/tasks/planning-pages.js` (lazy, loaded by `js/tasks/planning.js Lazy.group("pnpages")`): The Forecast (OmniFocus day strip. Strings: `plan.*`. Tests: extension-order.smoke.js, features.smoke.js, startup-split.test.js, xo-dump.smoke.js.
- `js/tasks/move-by-hand.js` (start-up; `spvChecklist`): Move tasks by hand (spv): Ctrl+Shift+↑/↓ (up / down), Ctrl+Alt+↑/↓ (top / bottom) in every list; subtasks reorder within their parent (the parent's subtask order, which sequential groups also follow); the order is kept per list. Creates spvChecklist, the namespace of the spv features (strings spv.*), and spvChecklist._h, the helpers they share with each other and with the lazy js/tasks/spv-pages.js.
- `js/tasks/add-bar.js` (start-up): The add bar under quick add (spv): Alt+1 add an existing task here, Alt+2 note field, Alt+3 add at top / in list order, Alt+4…9 project, plan date, tags, estimate, repeat and deadline pickers; default estimates and notes for new tasks and subtasks. Defines the "spvpages" Lazy group (js/tasks/spv-pages.js). ACT: `form:spv-pk-project`, `spv-pick-cancel`, `spv-qa`, `spv-qa-pick`, `spv-qa-x`.
- `js/tasks/short-syntax-on-edit.js` (start-up): Editing a title in the details panel re-reads its quick-add tokens (spv: short syntax on edit).
- `js/tasks/repeat-options.js` (start-up): Repeat options (spv): keep every missed copy as its own task, skip or separate a single coming date, a template for new copies (tags, priority, estimate, notes), recreate subtasks on each copy, and the Recurring tasks page.
- `js/tasks/markdown-checklists.js` (start-up): Markdown checklists in notes (spv): x/y progress on rows, tick items, check all / uncheck all / clear completed; with the Super Productivity key preset, Ctrl+C copies the highlighted tasks and their subtasks as a checklist. ACT: `spv-ck`, `spv-ck-all`, `spv-ck-clear`.
- `js/tasks/estimate-rollup.js` (start-up): Parent rows show the sum of their open subtasks' estimates (spv).
- `js/tasks/reminder-switches.js` (start-up): Reminder switches (spv): one setting turns off every reminder, and an optional reminder to track time after N minutes without a timer.
- `js/tasks/bookmarklet.js` (start-up): The bookmarklet (spv): ?title=&url=&description= opens a prefilled add dialog; the link to drag is in Settings. ACT: `spv-bm-noop`.
- `js/tasks/trash-notice.js` (start-up): A task in the Trash shows when it will be deleted, with a Restore button, in the details panel (spv). ACT: `spv-restore`.
- `js/tasks/notification-history.js` (start-up): Notification history (spv): every reminder is noted, and the bell in the header lists them. ACT: `spv-note-open`, `spv-notes-clear`.
- `js/tasks/spv-pages.js` (lazy, loaded by `js/tasks/add-bar.js Lazy.group("spvpages")`): The pages and dialogs of the spv features that only run on first use. ACT: `form:spv-pk-date`, `form:spv-pk-tags`, `form:spv-pk-est`, `form:spv-pk-rep`, `spv-rep-skip`, `spv-rep-unskip`, `spv-rep-sep`, `spv-rep-tpl`, `spv-rep-inherit`, `form:spv-bm`, `spv-kb-mode`, `form:spv-kb-filter`, `spv-notes`, `spv-sidehide`. Registers: `BODY`. Tests: features.smoke.js, startup-split.test.js.
- `js/tasks/sidebar-drops.js` (start-up): Drag tasks onto My Day or Important in the sidebar, and promote a checklist step to a task (tt).
- `js/tasks/quick-add-hints.js` (start-up): Quick add suggests ~list and #tag names as you type them (tt).
- `js/tasks/countdowns.js` (start-up): Countdowns (tt): days until or since a date, optionally every year; their page is in js/views/smart-list-pages.js.
- `js/tasks/habit-calendar.js` (start-up): Habits (tt): sections (morning, afternoon, evening), a month calendar with stats, and back-filling past days.
- `js/tasks/focus-stats.js` (start-up): Focus statistics (tt): charts, the split per task, and notes on focus records.
- `js/tasks/pomodoro-options.js` (start-up): Pomodoro options (tt): long break, interval and auto-start, ambient noise during focus, and estimated pomodoros per task. ACT: `tt-pomo-set`, `tt-pomos`.
- `js/tasks/pomodoro-options-section.js` (lazy, loaded by `js/tasks/pomodoro-options.js Lazy.group("tt-pomo")`): Settings → Focus → Pomodoro: the section's HTML (section tt-pomo), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/tasks/pomodoro-options.js, which hands the names it needs over in Lazy.ctx("tt-pomo").
- `js/tasks/reschedule.js` (start-up): Rescheduling (tt): Reschedule on Today's Overdue group moves every overdue task, and tasks drag between days in Upcoming.
- `js/tasks/completion-and-my-day.js` (start-up): Completion and My Day (tt): the completion sound, adding tasks due today to My Day, carrying My Day over to today, and completing a task's open sub-tasks with it (opt-in).
- `js/tasks/date-in-words.js` (start-up): Type a date in words in the task details (tt): next fri 3pm, in 3 days.
- `js/tasks/special-repeats.js` (start-up): Special repeats (tt): the forgetting curve (review after 1, 2, 4, 7, 15 and 30 days) and yearly on a lunar date. ACT: `tt-srep`.
- `js/tasks/play-button.js` (start-up): Row play button: plain tracking or a Pomodoro focus session (prefix fd). Registers: `SETTINGS_SECTIONS`. Tests: fixes-data.smoke.js.
- `js/tasks/play-button-section.js` (lazy, loaded by `js/tasks/play-button.js Lazy.group("fd-play")`): Settings → Focus → Play button: the section's HTML (section fd-play), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/tasks/play-button.js, which hands the names it needs over in Lazy.ctx("fd-play").
- `js/tasks/planned-overdue.js` (start-up): Past planned dates count as overdue (window.isPlannedOverdue. Registers: `ROW_META`, `Layers: filter:compile, filter:search`. Tests: fixes-data.smoke.js.
- `js/tasks/attachments.js` (start-up; `fdRecorder`): Audio recordings and dropped files as task attachments (window.fdRecorder. ACT: `fd-record`. Registers: `AFTER`, `DRAWER_AFTER`. Tests: fixes-data.smoke.js, wave5-big.smoke.js*.
- `js/tasks/delete-confirm-setting.js` (start-up): Confirm before deleting, a Microsoft To Do switch (Hooks "task:beforeTrash". Registers: `SETTINGS_SECTIONS`, `Hooks: task:beforeTrash`. Tests: fixes-data.smoke.js.
- `js/tasks/due-soon.js` (start-up): Due soon threshold: row colour, Forecast, the Due soon view (window.isDueSoon; prefix fd). Registers: `ROUTES`, `AFTER ×2`, `NAV_EXTRA`, `SETTINGS_SECTIONS`, `BODY`, `Layers: body:forecast`. Routes: `duesoon`. Tests: fixes-data.smoke.js.
- `js/tasks/due-soon-section.js` (lazy, loaded by `js/tasks/due-soon.js Lazy.group("fd-dates")`): Settings → Overdue and due soon: the section's HTML (section fd-dates), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/tasks/due-soon.js, which hands the names it needs over in Lazy.ctx("fd-dates"). Loads lazily: the Lazy group "fd-dates" (js/tasks/due-soon.js), when Settings first draws the section. Tests: fixes-data.smoke.js.
- `js/tasks/drag-to-lists.js` (start-up): Drop tasks on Today / Tomorrow / Upcoming / Calendar in the sidebar, or on an Upcoming day. ACT: `fx-up-quick`, `form:fx-up-pick`, `fx-hand-slot`, `fx-hand-drop`. Registers: `AFTER`, `DROP_TARGETS`. Tests: fixes-ui.smoke.js.
- `js/tasks/task-menu.js` (start-up): Task menu: Add task above / below, the Quick Move picker (lists, projects, sections and areas) and Someday sections (Move to section…, New section…, Undo on Moved; `FixesUI.somedayMove(ids, secId)`, `FixesUI.somedayNewSection(ids)`, also used by the bulk Move to… picker) (prefix fx). ACT: `form:fx-ins`, `fx-qm-pick`, `form:fx-sd-new`, `fx-sd-pick`. Registers: `TASK_MENU` ×2, `Layer points: act:form:fx-ins`. Tests: fixes-ui.smoke.js.
- `js/tasks/row-order.js` (start-up): Drag to reorder rows and Kanban buckets, pin to top, attachment previews. ACT: `pin-task`, `vx-zoom`, `vx-zoom-step`, `vx-pdf`. Registers: `AFTER ×2`, `DRAWER_SECTIONS`, `TASK_MENU`. Tests: views-extra.smoke.js.
- `js/tasks/rich-text-editor.js` (start-up): Rich-text task notes, the start-up part: the editor layout settings, the notes mode and the toolbar's button list. Registers: `Hooks: drawer:open`. Tests: ui-extra.smoke.js.
- `js/tasks/rich-text-edit.js` (lazy, Lazy group "richnotes", which "drawer" and "editor" need): Rich-text task notes that round-trip to Markdown. ACT: `ux-notes-mode`, `ux-rt`, `form:ux-rt-link`. Tests: ui-extra.smoke.js.
- `js/tasks/editor-layout.js` (start-up): Task editor layout: side panel, pop-up or in-row; visible fields and order (prefix ux). ACT: `ux-more`, `ux-el-mode`, `ux-el-notes`, `ux-el-show`, `ux-el-move`, `ux-el-reset`. Registers: `SETTINGS_SECTIONS`, `DRAWER_AFTER`, `Hooks: drawer:closed`. Settings written: `editorLayout`. Tests: ui-extra.smoke.js.
- `js/tasks/quick-add-tokens.js` (start-up): Quick add: highlighted tokens, click to keep literal, per-token switches (prefix ux). ACT: `ux-qa-hl`, `ux-qa-tok`. Registers: `SETTINGS_SECTIONS`, `QA_LAYERS`, `Hooks: quickadd:submitted, capture:open`. Settings written: `qaHighlight (not in SYNC_KEYS)`, `qaTokens`. Tests: ui-extra.smoke.js.
- `js/tasks/time-zones.js` (start-up): Per-task time zone (task.tz) ACT: `w5b-tz`. Registers: `DRAWER_SECTIONS`, `ROW_META`, `Pipes: reminders:times, cal:items`. Strings: `w6d.*`. Tests: wave5-big.smoke.js.
- `js/tasks/comments.js` (start-up): Task comments: emoji reactions, @mentions of known people, voice notes (W5B.mentionsIn: pure, Node; prefix w5b). ACT: `w5b-react-pick`, `w5b-react`, `w5b-cmt-voice`, `w5b-mention`. Registers: `Hooks: task:save`, `Layers: act:cmt-del`. Tests: wave5-big.smoke.js.
- `js/tasks/rich-notes.js` (start-up; `W5BRich`): Rich notes: Markdown tables and images in the rich editor (window.W5BRich), and list background photos that sync (settings.bgPhotos; pure: W5B, Node; prefix w5b). ACT: `w5b-rt-img`, `w5b-rt-up`, `w5b-bg-sync`, `w5b-bg-share`. Registers: `SETTINGS_SECTIONS`, `Pipes: md:src`, `Layers: act:ux-theme, act:ux-bg-set, act:ux-bg-upload, act:ux-img-del`. Settings written: `bgPhotos`. Stored: `layout w5bBgSync`. Tests: csl-citations.smoke.js, wave5-big.smoke.js.
- `js/tasks/rich-notes-section.js` (lazy, loaded by `js/tasks/rich-notes.js Lazy.group("w5b-bg")`): Settings → Background sync of rich notes: the section's HTML (section w5b-bg), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/tasks/rich-notes.js, which hands the names it needs over in Lazy.ctx("w5b-bg").
- `js/tasks/pinned-group.js` (start-up; `W5U`): Pinned tasks gather in a Pinned group at the top (w5u. Registers: `AFTER`. Tests: extension-order.smoke.js*, globals.smoke.js*, wave5-ui.smoke.js.
- `js/tasks/quick-add.js` (start-up): Todoist quick add: #Inbox /Section, "* " uncompletable; Add above / below (w5u). ACT: `w5u-unc`. Registers: `AFTER`, `DRAWER_SECTIONS`, `QA_LAYERS`, `Hooks: task:beforeComplete`, `Pipes: quickadd:fields`, `Layers: act:form:fx-ins`.
- `js/tasks/suggested-days.js` (start-up): Suggested days by load in the task details (w5u) ACT: `w5u-sugg`. Registers: `DRAWER_SECTIONS`.
- `js/tasks/quick-add-bar.js` (start-up): Add-task bar: due date, reminder, repeat for the next task (w5u). ACT: `w5u-qa-pop`, `w5u-qa-set-due`, `w5u-qa-due-in`, `w5u-qa-set-rem`, `w5u-qa-rem-in`, `w5u-qa-set-rep`, `w5u-qa-clear`. Registers: `AFTER`, `Hooks: quickadd:submitted`.
- `js/tasks/confirm-delete.js` (start-up): the To Do and Things key presets offer the behaviours they imply (Confirm before deleting; a plain date = planned, checklist → tasks) in the "apply these choices" step of js/settings/choices.js instead of switching them on (C65; it used to turn `confirmDelete` on once and note `w5uMsDelOffered`, which is no longer written).
- `js/tasks/task-key-actions.js` (start-up): Task key actions in the Super Productivity style (w5u): track time, estimate, schedule, tags, move to project, subtask, notes, backlog and move up / down / top / bottom, rebindable in Settings → Keyboard → Customise shortcuts. Registers: `UX.addKeyActions`, the superprod preset's G key and help rows.
- `js/tasks/break-and-done-sounds.js` (start-up): Break and completion sounds (w5u): the break reminder's own message and sound, and a completion chime that rises a semitone for each completion within two minutes of the last. ACT: `w5u-brk-sound`. Registers: `ALERT_AFTER`, `Pipes: sp:settings`, `SOUNDS: chime`. Settings written: `sp (not in SYNC_KEYS)`.
- `js/tasks/habits-and-focus.js` (start-up): Habit archive, focus records by hand, monthly lunar repeat, ambient sounds (w5u) ACT: `w5u-habit-archive`, `w5u-habit-unarchive`, `w5u-habit-showarch`, `w5u-frec-add`, `w5u-frec-edit`, `w5u-frec-del`, `form:w5u-frec`. Registers: `AFTER ×2`, `COMPLETE_HOOKS`, `DRAWER_AFTER`, `Layers: body:habits, body:tt-focus, act:tt-srep, settings:tt-pomo.html`. Settings written: `counters`, `metrics`.
- `js/tasks/magic-plus.js` (start-up): Magic Plus (w5u): a floating + button on task lists; a click adds a to-do, a drag drops one between rows or a heading at the left edge of a project list. ACT: `magic-plus`, `form:w5u-hd-ins`. Registers: `AFTER`.
- `js/tasks/when-typed.js` (start-up): Typing a day into the drawer's When section (w5u): today, this evening, tomorrow, someday, anytime or a date quick add reads; `W5U.whenTyped`, `W5U.whenInject`. ACT: `w5u-when-nl`.
- `js/tasks/tracking-switch.js` (start-up; `W5D`): Time tracking switch and focus sessions with tracking (W5D. ACT: `w5d-set`. Registers: `SETTINGS_SECTIONS`. Stored: `localStorage w5d-`. Tests: extension-order.smoke.js*, globals.smoke.js*, integrations-extra.smoke.js*, ui-flows.smoke.js*, wave5-data.smoke.js, wave6-data.smoke.js*.
- `js/tasks/email-reminders.js` (start-up): E-mail reminders and digest through the sync server (W5D): the Lazy group `w5d-mail`, its Settings section (`Lazy.settings`) and ACT stubs `w5d-mail-load`, `w5d-mail-test`, `w5d-mail-digest`, `w5d-mail-verify`, `w5d-mail-confirm`, `form:w5d-mail`. Tests: wave5-data.smoke.js.
- `js/tasks/email-reminders-ui.js` (lazy, loaded by `js/tasks/email-reminders.js Lazy.group("w5d-mail")`): the e-mail settings section and its actions: address, reminders, digest, test and digest now, and the address confirmation (the server mails only a confirmed address: "send a confirmation link", the code field, `#trellis-vmail=` links through `js/sync/account.js`). API: `W5D.mailCall`, `W5D.mailRun`, `W5D.mailHTML`, `W5D.mailConfirm(code)`. Tests: wave5-data.smoke.js, wave6-data.smoke.js.
- `js/tasks/checklist-drag.js` (start-up; `W6U`): Checklist steps reorder by drag and keys (w6u. ACT: `w6u-step-move`. Registers: `DRAWER_AFTER`. Tests: globals.smoke.js*, wave6-ui.smoke.js.
- `js/tasks/task-names.js` (start-up): Markdown in task names, with its Settings section (w6u) ACT: `w6u-link`. Registers: `SETTINGS_SECTIONS`, `Pipes: row:html`. Tests: wave6-ui.smoke.js.
- `js/tasks/badge-due-soon.js` (start-up): Due-soon window for the app badge (badgeIsDueSoon. ACT: `w6u-bsoon`. Registers: `Layers: settings:vx-badge.html`. Settings written: `badgeSoonDays (not in SYNC_KEYS)`. Tests: wave6-ui.smoke.js.
- `js/tasks/break-pictures.js` (start-up): Break reminder pictures (w6u) ACT: `w6u-brk-img`, `w6u-brk-del`, `w6u-brk-add`. Registers: `ALERT_AFTER`, `Pipes: sp:settings`. Settings written: `sp (not in SYNC_KEYS)`. Tests: wave6-ui.smoke.js.
- `js/tasks/notes-preview.js` (start-up): Notes preview: pipe tables, attachment images (w6u). Registers: `MD_LAYERS`. Tests: wave6-ui.smoke.js.
- `js/tasks/task-names-in-views.js` (start-up): Markdown task names in calendar, Gantt, Plan. Registers: `AFTER`, `Pipes: notify:text`. Tests: wave7-ui.smoke.js.
- `js/tasks/break-message.js` (start-up): Break message: ${duration} = time worked since the last break (w7u). Registers: `ALERT_AFTER`, `Pipes: break:msg, sp:settings`. Tests: wave7-ui.smoke.js.
- `js/tasks/checklist.js` (start-up; `W9U`): Checklist item menu and keys. ACT: `w7u-step-menu`, `w7u-step-do`. Registers: `DRAWER_BEFORE`, `DRAWER_AFTER`, `Hooks: drawer:close, drawer:open`. Tests: extension-order.smoke.js*, globals.smoke.js*, wave7-ui.smoke.js, wave9-ui.smoke.js.
- `js/tasks/template-gallery.js` (lazy, loaded by `js/tasks/templates.js Lazy.group("gallery")`): Template gallery: bundled project templates (W7U.galleryTemplates; w7u). ACT: `w7u-gallery`, `w7u-gal-use`, `form:w7u-gal`, `w7u-gal-copy`. Settings written: `templates (not in SYNC_KEYS)`. Tests: features.smoke.js, wave7-ui.smoke.js.
- `js/tasks/starred-top.js` (start-up): Starred tasks to the top of lists, a setting (w7u) ACT: `w7u-set`. Registers: `SETTINGS_SECTIONS`, `Pipes: rows:nested`. Tests: wave7-ui.smoke.js.
- `js/tasks/tracking-presence.js` (start-up): Time tracking presence across devices. ACT: `w7d-pres-here`, `w7d-pres-stop`. Registers: `AFTER`, `Hooks: tracking:start, tracking:after`. Settings written: `trackPresence`. Tests: wave7-data.smoke.js.
- `js/tasks/attachments-large.js` (start-up): Large attachments kept in this device's file store (an ATTACHMENT_STORES entry. ACT: `w7d-att-cap`. Registers: `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `SWEEP_HOOKS`, `ATTACHMENT_STORES`. Strings: `w13c.*`. Tests: csl-citations.smoke.js, wave7-data.smoke.js.
- `js/tasks/duplicate-done.js` (start-up): A Duplicate button on completed rows (W7D. ACT: `w7d-dup`. Registers: `AFTER`. Tests: wave7-data.smoke.js.
- `js/tasks/select-mode.js` (start-up): A visible Select button for multi-select. ACT: `w9u-select`, `w9u-sel-all`. Registers: `AFTER`, `BULK_AFTER`, `Hooks: route:change`, `Layers: act:open, act:bulk-clear`. Tests: wave9-ui.smoke.js.
- `js/tasks/quick-add-paste.js` (start-up): Quick add: pasting several lines offers "Add N tasks", one per line (W9U.pasteLines; prefix w9u). ACT: `w9u-paste`. Tests: wave9-ui.smoke.js.
- `js/tasks/default-times.js` (start-up; `W9D`): Default times for due, defer and planned dates. ACT: `w9d-time`. Registers: `SETTINGS_SECTIONS`, `Pipes: task:patch, quickadd:fields`. Tests: plugins-switch.smoke.js*, globals.smoke.js*, org-extra.smoke.js*, plane-b.smoke.js*, files-safety.smoke.js*, track-sync.smoke.js*, wave10-data.smoke.js*, wave7-data.smoke.js*, wave9-data.smoke.js.
- `js/tasks/repeat-modes.js` (start-up): Repeat modes: keep a done copy, add on each date, or after completion (W9D; prefix w9d). ACT: `w9d-rmode`. Registers: `DRAWER_SECTIONS`, `COMPLETE_HOOKS`, `SWEEP_HOOKS`, `Hooks: task:beforeComplete`, `Layers: sp:behindRoll`. Tests: wave9-data.smoke.js.
- `js/tasks/tracking-presence-sooner.js` (start-up): Tracking presence published sooner. Registers: `Hooks: tracking:after`. Tests: wave9-data.smoke.js.
- `js/tasks/multi-select.js` (start-up): Multi-select: changing lists clears the selection; Export selected as CSV saves a file (prefix w10u). Registers: `AFTER`, `Hooks: route:change, route:changed`, `Layers: act:bulk-export`. Tests: wave10-ui.smoke.js.
- `js/tasks/inline-paste.js` (start-up): Pasting several lines into an inline new-task field offers "Add N tasks", like the quick-add box. ACT: `w10u-paste`. Tests: wave10-ui.smoke.js.
- `js/tasks/date-only-reminders.js` (start-up; `W10D`): Date-only reminders at a chosen time (W10D. ACT: `w10d-rem`. Registers: `SETTINGS_SECTIONS`, `Pipes: reminders:times`. Settings written: `w10dDateRem (not in SYNC_KEYS)`. Tests: extension-order.smoke.js*, globals.smoke.js*, perf-w11p.smoke.js*, redteam-crypto2.smoke.js*, wave10-data.smoke.js, sync-block-merge.test.js*, render-safety.smoke.js*, live-upload-switch.smoke.js*.
- `js/tasks/date-only-reminders-section.js` (lazy, loaded by `js/tasks/date-only-reminders.js Lazy.group("w10d-daterem")`): Settings → Reminders → Date-only reminders: the section's HTML (section w10d-daterem), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/tasks/date-only-reminders.js, which hands the names it needs over in Lazy.ctx("w10d-daterem").
- `js/tasks/attachments-server.js` (start-up): Large attachments through the sync server's blob store (W10D.blob*. ACT: `w10d-blob-get`. Registers: `DRAWER_SECTIONS`, `ATTACHMENT_STORES`. Tests: redteam-crypto2.test.js, wave10-data.smoke.js.
- `js/tasks/attachments-reseal.js` (lazy, loaded by `js/sync/sync-rot.js` after a sync): after a key change, seals each large file's server copy again under the current key (`blob`, `blobEnc` of the attachment change; the attaching device at once, another device after a day) and deletes the old copy three days later once no record names it. `ServerFeatures.reseal = {pass(now?) → Promise<number>, state(), GRACE, WAIT}`; device meta `blobReseal` `{since, old: [{h, at}]}`. Tests: `test/sync-rot.smoke.js` RTS-04.
- `js/tasks/template-gallery-categories.js` (lazy, loaded by `js/tasks/templates.js Lazy.group("gallery")`): Template gallery: 45 templates in 11 categories with search, filters and a preview (W10A; prefix w10a, w7u). ACT: `w10a-gal-cat`, `w7u-gallery`, `w10a-gal-prev`, `w7u-gal-use`, `form:w7u-gal`, `w7u-gal-copy`. Settings written: `templates (not in SYNC_KEYS)`. Strings: `w7u.*`. Tests: features.smoke.js, wave10-ai.smoke.js.
- `js/tasks/link-titles.js` (start-up; `W13C`): A captured web address gets a link and its page's title. ACT: `w13c`. Registers: `AFTER`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `Store.on`, `SETTINGS_CATEGORY_OF: w13c-look`. Stored: `layout lookupTitles`, `layout sttLocalReady`, `layout sttProvider`, `layout w13cRetry`. Tests: w13-cal.smoke.js, outlook-tasks-import.test.js*, w13-wave-e.smoke.js*.
- `js/tasks/inline-rename.js` (lazy, loaded by `js/tasks/interact.js`): Round 10 wave A (prefix w13a, strings w13a.*), loaded on first use by W13A (js/tasks/interact.js): - rename(id): in-place rename of a list row (task menu "Rename", F2 … ACT: `w13a-font-pick`. Registers: `AFTER`. Stored: `layout afaFontName`. Strings: `tpl.*`. Tests: w13-tasks.smoke.js.
- `js/tasks/link-titles-fetch.js` (lazy, loaded by `js/tasks/link-titles.js`): Page titles for captured web addresses. Stored: `layout lookupTitles`, `layout w13cRetry`.
- `js/tasks/template-gallery-data.js` (lazy, loaded by `js/tasks/template-gallery-categories.js`): Template gallery data of js/tasks/template-gallery-categories.js §3 (FULL-TODOIST 147)

**See also:** [Task](#task), [Recurrence rule](#recurrence-rule) and [Reminder](#reminder) (section 3); [Appearance, editor layout and keyboard](#appearance-editor-layout-and-keyboard) (settings: editor layout, quick-add tokens); [Safe links](#safe-links) (security: drawer links and attachments).

#### Planning views

*From the old contract, "Planning views (js/tasks/planning.js)":*

Routes `anytime` (Things Anytime: Engine.isAnytime), `forecast` (14-day strip + Past due, counts of due/planned/defer/repeats/events),
`outline` (areas → projects → sections → action groups → actions, Engine.availabilityFilter). Hooks used by ui-base.js:
`eveningList()` (Today), `upcomingRepeats(ts, from, to, upDay)` (Upcoming ghost rows, Recur.occurrences), `focusScoped(list)`.

#### Time zones

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Data fields**
```
task.tz: IANA zone | absent        // Todoist fixed time zone; absent = floating (times follow settings.timeZone / the device).
                                   // Stored strings stay wall-clock values in task.tz; activeReminderTimes, calItems and the row chip
                                   // convert to the app zone (W5B.convertWall). Filters / list grouping still read the stored wall time.
```

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- `task.tz` also applies to a timed `planned` date (Todoist date): Time zone section, row chip, calendar and reminders.

#### Comments

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
comment.reactions: {emoji: ["you"]}, comment.mentions: string[] (people / assignee names), comment.voice: attachment id
attachment.commentVoice: true       // the recording of a comment voice note (removed with the comment)
```

#### Time tracking

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
task.wlSent: {"YYYY-MM-DD": seconds}  // worklog already uploaded to the linked issue (from task.tsd)
task.tsdAt: epoch ms                // the moment up to which task.tsd / timeSpent count time (set on every change of tracked time;
                                   // tracking does not bump updatedAt). Sync merges tsd + timeSpent + tsdAt from the copy with the
                                   // newer tsdAt, whichever copy wins the rest of the record (js/sync/sync.js withTime, SP-X06).
```

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

New settings (synced with the rest of `S.settings`):
```
settings.sp.breakImgs: false        // no picture on the break card (default: a bundled SVG illustration, or one of sp.breakPics)
settings.sp.breakPics: [{id, name, data}]   // ≤ 4 own break pictures, JPEG data URLs ≤ 480 px
```

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
settings.keepTrackingOnDone: bool  // completing the tracked task keeps the timer running (js/tasks/time-tracking.js)
```

#### Rich notes and list background photos

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
settings.bgPhotos: [{id, name, type, size, data (JPEG data URL ≤ 400 KB), addedAt, updatedAt}]  // SYNC_KEYS: ≤ 6 photos, 1.6 MB
```
Notes Markdown: pipe tables (`| a | b |` + `| --- | --- |`) and images `![alt](attachment:<attachment id>)` (or `https://`) round-trip
through the rich editor (js/tasks/rich-text-editor.js mdToHtml / htmlToMd use `W5B.splitTables` / `W5B.tableToMd`); the Markdown preview
resolves `attachment:` images to the task's file.

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- An `MD_LAYERS` layer of `notesMarkdownHTML` (section 5; the innermost one): pipe tables (`W5B.splitTables`) and `![alt](attachment:id | https://…)` images become
  placeholders before the existing marked/DOMPurify (or fallback) path and are replaced afterwards by HTML built with `esc()` /
  `mdInline` here; image sources must be `data:image/…;base64`, `blob:` or `https:`, otherwise the alt text shows.
- Rich editor: pasted Markdown pipe tables convert (js/tasks/rich-text-editor.js paste test); the image picker's upload keeps the cursor as a
  child-index path (`snapRange` / `restoreRange` in js/tasks/rich-notes.js) across the drawer re-render.

#### Markdown task names

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

New settings (synced with the rest of `S.settings`):
```
settings.mdTitles: false            // task names show raw Markdown in rows (default: rendered — **bold**, *italic*, `code`, ~~strike~~, [link](https://…))
```

- A `Pipes "row:html"` stage (section 5): the title text is replaced by inline Markdown (`mdInline`, escapes first) only when it contains markup;
  links carry `data-act="w6u-link"` (open in a new tab, the row doesn't open). Inputs (drawer title) keep the raw text.

#### Due soon

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

New settings (synced with the rest of `S.settings`):
```
settings.badgeSoonDays: 0..14|null  // due-soon window for the "Overdue and due soon" app badge; null = settings.dueSoonDays (window.badgeIsDueSoon)
```

#### Checklist

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- Checklist steps get a `.w6u-grip` (drag; ↑/↓ when focused) and `data-w6u-sid`; any vertical pointer drag from a step onto another
  reorders (`W6U.moveStep(taskId, stepId, index)`); Alt+↑/↓ in a step's text field also moves it.

#### Quick add

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- `SMART_NAV_ALL` / `SMART_NAV_DEFAULT` gain `"summary"`. Below 520 px the quick-add destination picker moves to the second line
  and a placeholder wider than the input becomes `w6u.qaShort` (full text as the tooltip).

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- Todoist quick-add style: bare mon/wed/sat/sun are dates at the end of the text or before a time; before another word they
  stay words (js/core/parse.js, `C.after`).

#### Karma

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- Karma penalty (`karmaPenalty`) counts passed `planned` dates (no `due`) when past planned dates count as overdue.

#### Repeat modes

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
recurrence.mode: absent | "copy" | "byDate" | "inPlace"   // Engine.complete: byDate → no successor on completion (the sweep adds each
                                   // instance on its date, done or not; strict only); inPlace → Engine.advanceInPlace: the same task stays
                                   // open with its dates / reminders / checklist moved to the next occurrence (lastDoneAt, doneCount)
```

#### Default times

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
settings.defaultStartTime / defaultPlannedTime: "HH:MM" | null   // with defaultDueTime: a date-only value set by the user (updateTask
                                   // without opts.by, typed quick-add start / planned) gets the field's default time
```

#### Date-only reminders

*From the old contract, "Wave 10 data (wave10-data.js, prefix w10d; server/src/event-stream.js)":*

```
settings.w10dDateRem: {time: "HH:MM", start: bool, due: bool} | null   // date-only start / due dates remind at `time` on their
                                   // day (activeReminderTimes keys "start-day" / "due-day"); the dates stay date-only; today and later
```

#### Large attachments

*From the old contract, "Wave 10 data (wave10-data.js, prefix w10d; server/src/event-stream.js)":*

```
attachment.blob: sha256 hex        // a large (local:"idb") file is also in the sync server's blob store
                                   // (PUT/GET /v1/attachments/blobs/<sha256>); other devices download it on demand into IndexedDB
attachment.blobEnc: {v: 1, salt}   // set when the blob was sealed under sync encryption (red team CRY-R2-04): `blob` is then the
                                   // SHA-256 of the sealed body (TrellisSync.sealBlob / openBlob, key from the sync key of `salt`)
```

#### Link titles

*From the old contract, "Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)":*

- **Page titles (N1).** A task created here (origin local; not imported: no `importBatch` / `importId` / `ext`) whose title is
  exactly one http(s) address gets `links: [{id, title: url, url}]`; with the per-device switch on (`lpGet("lookupTitles")
  === true`, Settings → Quick add → Web addresses) the page title replaces the task title and that link's label, only if
  both still read the address. **Asked once** (owner decision): `lookupTitles` unset means not asked yet; the first lookup
  (a captured address, a bare link added in the drawer, a link-preview card) goes through `W13C.whenLook(fn, key)`, which loads
  js/tasks/link-titles-fetch.js `askLook` and shows the inline prompt `#w13cAsk` (`w13c.ask`, Yes / No) at the foot of the
  window; nothing is fetched until it is answered, Yes stores `true` and runs what waited (one per key), No stores `false` and
  drops it. An explicit `false` from before stays (no question); the Settings switch writes `true` / `false`. No prompt in the
  claude.ai artifact or the sandbox (no lookups there). The zero-click preview cards (js/notes/link-previews.js and
  js/notes/app-link-previews.js `enhanceCards`, and js/notes/docs-embeds.js `fillCards` for GitHub and generic embed cards) fetch
  nothing unless `lookupTitles === true` and ask the same question (keys `w9p-cards`, `w10a-cards`, `dxe-cards`) when a card
  is on screen. Title: `og:title`, then `twitter:title`, then `<title>` (W10A.ogFrom), whitespace collapsed,
  200 characters. Fetch path: TrellisPlatform.httpPublic (apps, W10A.appPreview), else the sync server's
  `GET /v1/link-preview?url=` (404: previews off, fall back), else a direct `fetch` (credentials omitted, no referrer,
  5 s, 512 KB, HTML only, the final URL re-checked); none in the claude.ai artifact or the sandbox. `W10A.hostOk` refuses
  loopback, private, link-local, reserved and .local hosts before any request (NET-05: also with a trailing dot, and IPv6
  forms that carry an IPv4 address: `::a.b.c.d`, `::ffff:`, NAT64 `64:ff9b::`, 6to4 `2002:`; and the rest of the IANA
  special-purpose registries: TEST-NET-1/2/3, 192.88.99/24, local-use NAT64 `64:ff9b:1::/48`, `::ffff:0:0:0/96`,
  `100::/64` and `100:0:0:1::/64`, `2001::/23` (Teredo included), `2001:db8::/32`, `3fff::/20`, `5f00::/16`; the same list
  as desktop/src-tauri/src/lib.rs `ip_never` / `ip_local` and server/src/safe-fetch.js); in the apps the address after
  redirects (`url` of the result) is checked again and a local one shows nothing. `TrellisPlatform.httpPublic(url, o, ok)`
  → the `http()` result with `url` = the last hop, or `null` when a hop is refused: on the desktop it is `http()` (the shell
  resolves, checks, pins and asks itself); on mobile, before every hop, `ok(url)` (W10A.hostOk), then the host name resolved
  by the app's Capacitor plugin `TrellisNet` (`resolve({host})` → `{addresses: [string]}`, mobile/native Android
  `InetAddress.getAllByName`, iOS `getaddrinfo`; literal addresses are not resolved) and every address must pass `ok` too
  (`%scope` dropped; no address or a rejected lookup refuses); redirects are followed in JS (`http(url, {noRedirect: true})`
  → CapacitorHttp `disableRedirects`), at most 5, each hop checked again. An app build without the plugin asks once per host
  (`w10a.netAsk`, `TrellisPlatform.confirm`), and only when the person started the lookup (`o.ask`: `W10A.appPreview(url,
  {ask: true})` from a captured address or a link added in the drawer (`W13C` lookup, not the start-up retry) or the card's
  "Show preview" button (`w10a.netShow`)); otherwise the result is `{ask: true}` (not cached), nothing is fetched and a card
  shows its plain link with that button. An allowed host is kept for 30 days in `localStorage["trellis-net-hosts-v2"]`
  (`{host: time}`, device only, at most 200; the first version's `trellis-net-hosts-v1` list, kept for ever, is removed at
  start); `TrellisPlatform.netForget()` (Settings → Quick capture, `w10a.netForget`, shown while any approval is kept)
  clears them; a refused host is not asked again until the app restarts; concurrent requests share one prompt. Residual:
  resolve-then-fetch (DNS rebinding with a very short lifetime between the check and CapacitorHttp's own lookup; https can't be
  pinned to an address, docs/SECURITY-MODEL.md "Wave 13 C"). Tests: app/test/link-preview-net.test.js LPN-01…09. A failed lookup is retried once at the next start
  (`lpGet("w13cRetry")`, at most 50 ids). `W13C.lookupLabel(url)` → Promise of the title or null (for the editor's links).

#### Inline rename, Shift+Enter and the task menu (W13A)

*From the old contract, "Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*)":*

- **Rename in the row**: task menu "Rename" (one task) and, per device `lpGet("f2Mode")` = `"row"` (default in the Mindwtr look) or
  `"ed"` (default otherwise: the editor's title, as before), the Rename key (F2). `input.w13a-rename` replaces `.row-title`;
  Enter / blur save the trimmed title through `updateTask` (empty keeps the old one; no quick-add parsing), Esc cancels. Rows
  without `.row-title` (board cards, table cells) open the editor's title instead.
- **Shift+Enter** (every preset; Vim `e`, Emacs Ctrl+E): `openTaskEdit(id)` (js/tasks/drawer.js) opens the drawer with the notes as
  an editor (whatever "Notes open in" says; Rich text stays Rich text) and the caret at the end of the title. The ? sheet lists it.
- **Task menu** gains Copy notes (only when the notes are not blank; the notes exactly as stored) and Copy details
  (`taskDetailsText`, the drawer's text).
API: `W13A = {load(), f2Row(), rename(id), font()}` (startup stub); `W13AX = {rename, font, fill, families()}` (js/tasks/inline-rename.js,
loaded on first use). Tests: test/w13-tasks.smoke.js (W13A-xx), test/calendar-display-dates.test.js (W13D-xx).

#### Drawer links

*From the old contract, "Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)":*

- **Editor links (N1).** `#d-linkurl` Enter → `linkAdd(t, text)`: `[Title](url)` and `Title | url` store `{id, title, url}` as typed;
  a bare http(s) address stores `title: url` and, through `W13C.whenLook` (`lookupTitles` true: at once; unset: after a Yes to
  the one-time question; `lpGet("lookupTitles") === false`: no request and no module load), asks `W13C.lookupLabel(url)`; the answer replaces that link's title only while it still equals the address. Other text keeps the
  old shape (title = the address without its scheme, 80 characters). New links carry an `id` (lib/crdt-fields.js "id" array).

- Tests: `app/test/w13-hooks.smoke.js` (W13H-01…05), `server/test/mail-charset.test.js` (W13G-00…06). Strings: `w13c.dbxAway`.

<a id="feature-projects"></a>

### 6.4 projects: Projects, areas, sections, tags, perspectives, workspaces, project database views

Folder `app/js/projects` ([code map](../docs/CODEMAP.md#area-projects)). How tasks are organised into containers.

How tasks are organised: projects, areas (nested), sections and headings, tags (meta, order, hold, dropped), saved filters as perspectives, Inbox sections, workspaces and workspace isolation, project views and the AppFlowy-style database views with user-defined properties.

**At a glance** (`node scripts/contract-check.js --glance projects` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/projects/project-pages.js` (start-up; `ProjectUI`): Trellis project & saved-filter pages. ACT: `pjl-status`, `pjl-tag`, `pjl-focus`, `tl-zoom`, `tl-today`, `pj-pop`, `pj-back`, `pj-twist`, `pj-view`, `pj-complete-ask`, `pj-complete`, `pj-cancel`, `pj-reactivate`, `pj-archive`, `pj-unarchive`, `pj-dup`, `pj-focus`, `pj-fav`, `pj-del-ask`, `pj-cols`, `pjl-menu`, `pj-flow`, `pj-sort`, `pj-sec-rename`, `form:pj-sec-name`, `pj-sec-flow`, `pj-sec-move`, `pj-sec-del-ask`, `pj-sec-del`, `pj-sec-add`, `form:pj-sec-add`, `pj-tag-filter`, `form:pj-add-sec`, `pj-b-rename`, `form:pj-b-name`, `form:pj-b-limit`, `pj-b-done`, `pj-b-default`, `pj-b-collapse`, `pj-b-move`, `pj-b-del-ask`, `pj-b-del`, `form:pj-add-card`, `pj-kb-src`, `form:pj-add-col`, `pj-tsort`, `pj-tsort-clear`, `pj-tcol`, `form:pj-add-row`, `pj-grange`, `pj-gundated`, `form:pj-add-gantt`, `pj-f-fav`, `pj-f-home`, `pj-f-del`, `pj-views`, `pj-v-title`, `pj-v-filter`, `pj-v-move`, `pj-v-del`, `pj-v-dup`, `form:pj-add-view`, `new-project`, `edit-project`, `pj-area-sel`, `form:pj-project`, `new-area`, `edit-area`, `form:pj-area`, `pj-area-del`, `new-filter`, `edit-filter`, `pj-f-del-m`, `form:pj-filter`. Registers: `ROUTES ×3`, `AFTER ×3`, `NAV_EXTRA`, `Layer points: body:project, body:savedfilter, act:pj-complete, act:form:pj-project, act:new-project, act:edit-project, act:new-area, act:edit-area, act:form:pj-area, act:pj-area-del`. Settings written: `areas`, `filters`, `homeRoute`. Stored: `layout pjColumns`. Strings: `dx.*`, `nav.*`, `plx.*`, `projects.*`, `r10v.*`, `timeline.*`, `w12u.*`, `w13b.*`, `xo.*`. Routes: `string`, `projects`, `timeline`, `filter-`, `project-<id>`, `filter-<id>`. Tests: database-views.smoke.js*, area-split.test.js, benchmark-regressions.smoke.js*, docs-publish.smoke.js*, features.smoke.js, g-notes.smoke.js*, globals.smoke.js*, office-export.smoke.js*, perf-app.js*, plane-a.smoke.js*, r10-views.smoke.js, r2-bugs.smoke.js*, r2-plane.smoke.js*, sp-vik.smoke.js*, taskwarrior-b.smoke.js*, ui-interact.smoke.js, ui-project.smoke.js, wave10-ui.smoke.js*, wave12-ui.smoke.js*, wave9-ui.smoke.js*.
- `js/projects/project-gantt.js` (lazy, loaded by `js/projects/project-pages.js Lazy.group("gantt")`): Project Gantt view and the cross-project Timeline, the part loaded on first use (split out of js/projects/project-pages.js for the start-up weight. Strings: `timeline.*`. Tests: area-split.test.js, features.smoke.js.
- `js/projects/project-menu.js` (start-up; `STATUS_DROP`): Drops on sidebar status lists. ACT: `mg-tosec-review`, `form:mg-tosec`, `pj-to-section`, `sec-note`, `form:mg-secnote`. Registers: `Store.on`. Tests: mindwtr-gaps.smoke.js.
- `js/projects/dropped-tags.js` (start-up): OmniFocus dropped tags (window.tagIsDropped / toggleTagDrop. ACT: `tag-drop`. Registers: `AFTER`, `Pipes: tags:all, contexts:all`. Settings written: `tagDropped`. Tests: fixes-data.smoke.js.
- `js/projects/project-completion.js` (start-up): Complete a project when its last action is completed (OmniFocus. Registers: `SETTINGS_SECTIONS`, `COMPLETE_HOOKS`, `MODAL_AFTER`, `Pipes: project:new`, `Layers: act:form:pj-project`. Tests: fixes-data.smoke.js.
- `js/projects/project-complete.js` (start-up): Completing a project (w5u): the confirm step asks what happens to its open tasks (complete them, move them to the Inbox or to another project), then a summary of the finished project with Reactivate project. ACT: `w5u-pc-open`, `w5u-sum-undo`. Registers: `AFTER`, `Layers: act:pj-complete`.
- `js/projects/project-from-task.js` (start-up): Create project from task: whether "turn checklist items into tasks" starts ticked (`toProjExpand`: on, off, or on with the Things keys). Registers: `Layers: act:d-to-project`.
- `js/projects/project-pickers.js` (start-up): The drawer's Project picker offers New project… (FixesUI. Registers: `DRAWER_AFTER`. Tests: fixes-ui.smoke.js.
- `js/projects/heading-actions.js` (start-up): Heading actions: Archive heading, Convert to project (prefix fx). ACT: `pj-sec-archive`, `fx-sec-archive-go`, `pj-sec-to-proj`. Registers: `AFTER`. Tests: fixes-ui.smoke.js, org-extra.smoke.js.
- `js/projects/project-views.js` (start-up): Project pages: filter bar, calendar layout, note lists (prefix vx). ACT: `vx-pc-nav`, `vx-add-view`, `new-note-list`, `note-list-toggle`, `task-to-note`, `note-to-task`. Registers: `AFTER ×2`, `ROW_META`, `MODAL_AFTER`, `Pipes: modal:html`, `Layers: body:project, routeMeta`, `Lazy.group "filterbuilder"`. Tests: views-extra.smoke.js.
- `js/projects/workspaces.js` (start-up; `OrgX`): Workspaces: separate projects, areas and tasks; the Store view filter on the open one (window.OrgWs; pure: OrgX; prefix ox). ACT: `ox-ws-switch`, `form:ox-ws-add`, `ox-ws-go`, `ox-ws-rename`, `form:ox-ws-name`, `ox-ws-del`, `ox-move-ws`, `ox-ws-searchall`. Registers: `ROW_META`, `SETTINGS_SECTIONS`, `Store.on`, `Store.intercept ×4`, `Store.snapshotHook ×2`, `Hooks: render:guard, body:guard, snapshot:applied, drawer:open`, `Layers: body:search`, `Layer points: act:ox-ws-del`. Settings written: `workspaces`. Stored: `layout oxSearchAllWs`, `meta workspace`. Strings: `sp.*`. Tests: globals.smoke.js*, org-extra.smoke.js, org-extra.test.js*, r12.smoke.js, workspaces-scope.smoke.js.
- `js/projects/tags.js` (start-up): Tags: descriptions, favourites, order, nesting, sidebar, area and inherited tags; the Forecast tag (pure: OrgX; prefix ox). ACT: `ox-tag-fav`, `ox-tag-move`, `ox-tag-details`, `form:ox-tag-details`, `ox-forecast-tag`. Registers: `ROUTES ×2`, `AFTER ×2`, `ROW_META`, `SETTINGS_SECTIONS`, `SIDE_AFTER`, `MODAL_AFTER`, `BODY`, `Pipes: forecast`, `Layers: act:form:pj-area`, `Lazy.group("places")` with `Lazy.nav` / `Lazy.body` / `Lazy.act` (plc-edit), `ICONS.plc`, `OrgWs._h.setTagMeta` / `tagMeta`. Routes: `nearby`. Strings: `lzf.places*`, `plc.nav`, `plc.edit`. Settings written: `forecastTag`, `tagMeta`, `tagOrder`. Stored: `layout oxSideTags`. Tests: org-extra.smoke.js, places.smoke.js.
- `js/projects/tags-section.js` (lazy, loaded by `js/projects/tags.js Lazy.group("ox-forecast")`): Settings → Forecast tag: the section's HTML (section ox-forecast), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/projects/tags.js, which hands the names it needs over in Lazy.ctx("ox-forecast"). Loads lazily: the Lazy group "ox-forecast" (js/projects/tags.js), when Settings first draws the section. Tests: org-extra.smoke.js, places.smoke.js.
- `js/projects/places.js` (lazy, Lazy group "places" of `js/projects/tags.js`, loaded on first use: the Nearby page or the tag details' Place… button; Features → Nearby (`featPlaces`, off by default) hides both while off; `Places`): Places on tags and the Nearby list while Trellis is open (G14, OmniFocus 9 web part; prefix plc). The place editor (coordinates typed or pasted as "lat, lng", a geo: URI or a maps link with coordinates; "Use my current location"; a radius; a self-drawn SVG preview; no map tiles or geocoding) and BODY `plc-near`: available tasks (`Engine.isAvailable`) of tags whose place is within its radius, nearest first, each task under its nearest tag. The position is read with `watchPosition` only while Nearby is on screen and visible (asked without a button only when the permission is already granted), or once by "Use my current location"; it stays in memory and is never stored, synced or sent. ACT: `plc-edit`, `plc-here`, `plc-clear`, `form:plc-edit`, `plc-locate`, `plc-stop`. Registers: `BODY`, `AFTER`. Settings written: `tagMeta` (`place`). Strings: `plc.*`. Tests: places.test.js, places.smoke.js, features.smoke.js.
- `js/projects/perspectives.js` (start-up): Saved perspectives: sidebar order and an availability switch; drag to reorder tags and perspectives (prefix ox). ACT: `ox-persp-move`, `ox-persp-avail`. Registers: `AFTER`, `Layers: body:savedfilter`. Settings written: `filters`. Tests: org-extra.smoke.js.
- `js/projects/inbox-sections.js` (start-up): Archived project sections (list and restore), Inbox sections. ACT: `ox-sec-restore`, `ox-sec-showarch`, `ox-isec-new`, `form:ox-isec-new`, `ox-isec-rename`, `form:ox-isec-name`, `ox-isec-move`, `ox-isec-del`, `ox-isec-archive`, `ox-isec-unarchive`, `ox-isec-add-task`, `form:ox-isec-add-task`, `ox-isec-pick`, `ibx-mode`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `Store.on`, `Layers: body:inbox`. Settings written: `inboxSections`. Strings: `ibx.*`. Tests: inbox-mode.smoke.js, org-extra.smoke.js.
- `js/projects/inbox-project.js` (lazy, loaded by `js/projects/inbox-sections.js`; `TrellisInbox`): Inbox as a project: TrellisInbox, prefix ibx. The write rules and convergence while a workspace's Inbox is a project, the Inbox route, sidebar entry and header, and the … ACT: `ibx-go`, `ibx-no`. Registers: `HEAD_EXTRAS`, `SIDE_AFTER`, `NEXT_ACTION_SKIP`, `Store.on`, `Store.intercept`, `Hooks: render:before, render:after`, `Layers: routeMeta, engine:projectHasNextAction`. Settings written: `inboxSections`. Strings: `common.*`, `ibx.*`, `ix.*`, `nav.*`. Tests: inbox-mode.smoke.js, inbox-sync.smoke.js*.
- `js/projects/project-comments.js` (start-up): Project comments and link bookmarks. ACT: `ox-pcomments`, `form:ox-pcomment`, `ox-pcomment-del`, `ox-bookmarks`, `form:ox-bm-add`, `ox-bm-del`, `ox-bm-move`, `ox-bm-open`. Registers: `AFTER`. Tests: org-extra.smoke.js.
- `js/projects/activity-log.js` (start-up): Activity log across projects, the feed and the Activity page's start-up stubs (Todoist 87, prefix ox, strings ox.act*). Registers: `ROUTES`, `Lazy.group("activity")` with `Lazy.nav` / `Lazy.body`. Strings: `lzf.*`. Routes: `activity`. Tests: org-extra.smoke.js, org-extra.test.js, features.smoke.js.
- `js/projects/activity-log-ui.js` (lazy, Lazy group "activity" of `js/projects/activity-log.js`, loaded on first visit; Features → Activity (`featActivity`, on by default) hides the sidebar entry while off): The Activity page. ACT: `ox-act-kind`, `ox-act-project`, `ox-act-more`. Registers: `BODY`. Tests: org-extra.smoke.js OX-S11, features.smoke.js.
- `js/projects/workspace-isolation.js` (start-up; `W5B`): Workspace isolation: a workspace's own sync target, credentials and settings (meta wsConf); window title (W5BUI: merged test hook; W5B: the pure helpers, which each w5b … ACT: `w5b-ws-sync`, `w5b-ws-settings`. Registers: `SETTINGS_SECTIONS ×2`, `Store.on`, `Store.intercept ×3`, `Store.snapshotHook`, `Hooks: snapshot:apply`, `Pipes: reminders:claim`. Settings written: `areas`. Stored: `meta wsConf`. Tests: extension-order.smoke.js*, globals.smoke.js*, redteam-client.smoke.js*, wave5-big.smoke.js, wave5-big.test.js*, wave6-data.smoke.js*.
- `js/projects/workspace-isolation-section.js` (lazy, loaded by `js/projects/workspace-isolation.js Lazy.group("w5b-wssync")`): Settings → Data → Workspace sync: the section's HTML (section w5b-wssync), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/projects/workspace-isolation.js, which hands the names it needs over in Lazy.ctx("w5b-wssync").
- `js/projects/bookmarks.js` (start-up): Project bookmarks for files and commands, run by the desktop app after a per-device confirmation (W5B.splitCommand. Registers: `AFTER`. Tests: wave5-big.smoke.js.
- `js/projects/bookmark-run.js` (lazy, loaded by `js/projects/bookmarks.js Lazy.group("w5b-bm")` on the first click): Opening a file or command bookmark, and adding one (signed by the desktop shell). ACT: `w5b-bm-run`, `form:w5b-bm-add`. Tests: wave5-big.smoke.js, bookmark-link.smoke.js.
- `js/projects/bookmark-link.js` (lazy, the same group): Linked computers: which computers' bookmarks open here, and linking another by comparing six digits. ACT: `bml-open`, `bml-start`, `bml-answer`, `bml-remove`. Data: settings.bookmarkLink. Tests: bookmark-link.smoke.js.
- `js/projects/single-action-lists.js` (start-up): Single-action lists and the paste URL command (URL_ACTIONS. Registers: `NEXT_ACTION_SKIP`, `URL_ACTIONS`, `MODAL_AFTER`, `Layers: engine:projectHasNextAction, act:form:pj-project`. Tests: wave5-data.smoke.js.
- `js/projects/picker-groups.js` (start-up): Project pickers: active first, Someday / Waiting grouped (w6u). Tests: wave6-ui.smoke.js.
- `js/projects/sections.js` (start-up): Insert a heading from the keyboard (W6U.insertHeading. ACT: `form:w6u-hd`. Registers: `HELP_SECTIONS`. Tests: wave6-ui.smoke.js.
- `js/projects/sidebar-drag.js` (start-up): Sidebar drag reorders and nests projects. Registers: `AFTER ×2`, `SIDE_AFTER`. Tests: wave6-ui.smoke.js.
- `js/projects/sidebar-nest-hover.js` (start-up): Sidebar nesting needs a short hover (or Alt) ACT: `w7u-tp-set`. Registers: `AFTER`, `Layers: act:d-to-project`. Tests: wave7-ui.smoke.js.
- `js/projects/database.js` (start-up; `AFDB`): AppFlowy-style database features for projects, start-up part (package C of docs/benchmarks/FULL-APPFLOWY.md: property values and types, columns, grouping, property writes, list views, the office export's sheets, the Filter.compile / Filter.search replacement; stubs at the old places for everything js/projects/database-ui.js registers). ACT: `afd-pop`, `afd-groupby`, `afd-card-default`, `afd-card-prop`, `afd-card-cover`, `afd-gtwist`, `afd-bcolor`, `form:afd-feed-add`, `afd-cal-prop`, `afd-cal-weekends` (and `Lazy.act` stubs for the rest). Registers: `AFTER ×5`, `DRAWER_SECTIONS`, `BUCKET_MENU`, `Layers: body:project`, `Lazy.group "database"`. Strings: `afd.*`, `plx.*`, `w12u.*`, `xo.*`. Tests: ai-writer.smoke.js*, database-views.smoke.js, globals.smoke.js*, objects.smoke.js*, plane-b.smoke.js*, r2-bugs.smoke.js*, r2-plane.smoke.js*, taskwarrior-b.smoke.js*, wave9-ai.smoke.js, wave9-ui.smoke.js, features.smoke.js.
- `js/projects/database-ui.js` (lazy, Lazy group "database" of `js/projects/database.js`, loaded on first use (a database view, a project task's drawer, an action) or when idle; no switch): the grid, a board grouped by a property, gallery, feed, form, chart and calendar views, the property editors (drawer, cell dialog) and the property manager. ACT: `afd-set`, `afd-multi`, `form:afd-addopt`, `afd-range`, `afd-cl-tog`, `afd-cl-del`, `form:afd-cl-add`, `afd-rel-del`, `afd-rel-add`, `afd-file-del`, `form:afd-file-add`, `afd-file-att`, `afd-modal-done`, `afd-pm-open`, `afd-pm-close`, `form:afd-pm-add`, `afd-pm-name`, `afd-pm-icon`, `afd-pm-type`, `afd-pm-more`, `afd-pm-dup`, `afd-pm-del`, `afd-pm-move`, `form:afd-opt-add`, `afd-opt-name`, `afd-opt-color`, `afd-opt-move`, `afd-opt-del`, `afd-fmt`, `afd-rel-target`, `afd-roll`, `afd-selall`, `afd-noop`, `afd-calc`, `afd-colmove`, `pj-tcol`, `pj-tsort`, `afd-csv`, `afd-xlsx`, `afd-cell`, `form:afd-kb-add`, `afd-form-edit`, `afd-form-again`, `afd-form-meta`, `afd-form-field`, `form:afd-form-submit`, `afd-chart`, `afd-chart-sel`, `afd-cal-nav`. Tests: database-views.smoke.js, wave9-ui.smoke.js, features.smoke.js.
- `js/projects/prop-types-more.js` (lazy, in the Lazy group "database"): the property types `rating` (a whole number 1 to 5, shown as stars), `progress` (0 to 100, shown as a bar) and `autonumber` (read-only: the task's number in its project), registered through `AFDB.registerType`. Before the group loads such a property reads as text. Tests: `test/industry-gaps.smoke.js` IG-39, `test/industry-gaps.test.js` IGU-34.
- `js/projects/formula.js` (lazy, in the Lazy group "database"): the property type `formula` (computed; registered when the group loads, so before that a formula column reads as empty). The formula is text on the property (new field `formula`): `{Property name}` or one of the task's own fields (Title, Status, Priority, Estimate, Time spent, Points, Assignee, Start, End, Due, Created, Completed), numbers, "text", `+ - * / %`, `&`, comparisons, `and` / `or` / `not`, brackets and the functions if, round, floor, ceil, abs, min, max, sum, len, lower, upper, empty, days, today. It is read by the file's own parser; nothing is run as code. `AFDB.formula.calc(text, get)` returns `{value, error: null | {key, vars}}`, `AFDB.formula.value(task, property)` the value or null (a missing value and a division by zero give null; a formula that leads back to itself is an error), `AFDB.formula.errorText(error)` the message. An `AFDB.pmExtras` entry draws the Formulas block of the property manager (`.afx-box`: one input per formula property, `data-act-change="afx-set"`, and its error). Tests: `test/industry-gaps.smoke.js` IG-20, `test/industry-gaps.test.js` IGU-14.
- `js/projects/form-logic.js` (lazy, in the Lazy group "database", after database-ui.js): form logic. A Form view's `form.rules` (`{[question key]: {when: question key, is: text}}`, a new field) shows a question only when an earlier, shown question's answer matches (`is` empty: any answer; answers compare as text without case: a choice by its name, a ticked checkbox as "yes"). `AFDB.formLogic.met(rule, answers)` and `AFDB.formLogic.visible(keys, rules, answers)` are the rule itself. An `AFTER` entry adds the Logic block (`.afl-box`, one `.afl-row` per chosen question after the first) to the form editor and hides and disables the questions of a drawn form whose rule is not met; a document `input` / `change` listener repeats that as the form is filled in. Actions `afl-when`, `afl-is`. Tests: `test/industry-gaps.smoke.js` IG-19, `test/industry-gaps.test.js` IGU-13.
- `js/projects/database-calendar.js` (lazy, in the Lazy group "database"): Database calendar view: chip drag (its AFTER entry and listeners stay at start-up in database.js). Tests: wave9-ui.smoke.js.
- `js/projects/project-cover.js` (start-up): Project cover banner (colour, gradient or image, like pages), set from the project's ⋯ menu. ACT: `w9u-cover`, `w9u-cover-set`, `w9u-cover-file`, `w9u-cover-pos`, `w9u-cover-pos-ok`. Registers: `AFTER`, `Layers: body:project`. Tests: wave9-ui.smoke.js.
- `js/projects/nested-areas.js` (start-up): Nested project folders. ACT: `w9d-fold`. Registers: `AFTER`, `SIDE_AFTER`, `Pipes: areas:filter`, `Layers: act:new-area, act:edit-area, act:pj-area-del, act:form:pj-area`. Stored: `layout w9dFold`. Tests: wave9-data.smoke.js.
- `js/projects/area-page.js` (start-up): Area page ("space": its own to-dos — open tasks with the area and no project, the quick add sets the area —, its projects and pages) with Duplicate area, and grid Wrap text per column (prefix w12u). ACT: `w12u-area-page`, `w12u-area-dup`, `w12u-wrap`. Registers: `ROUTES`, `BODY`. Settings written: `areas`. Tests: wave12-ui.smoke.js.
- `js/projects/project-tools.js` (lazy, loaded by `js/core/ui-base.js`; `W13B`): Wave 13 B (clean-room build) ACT: `w13b-del`, `w13b-set-del`, `w13b-set-asw`, `w13b-colsel`, `w13b-colmi`, `w13b-asw`, `w13b-asw-cyc`, `w13b-asw-x`, `w13b-est`, `form:w13b-est`, `w13b-rgrp`, `w13b-rview`. Registers: `AFTER`. Settings written: `projectDeleteTasks`. Stored: `layout areaSwitcher`, `layout pjColumns`, `layout rvRecapGroup`. Strings: `bulk.*`, `common.*`, `filters.*`, `ix.*`, `nav.*`, `projects.*`, `w13b.*`. Tests: mindwtr-gaps.smoke.js, ui-project.smoke.js, w13-org.smoke.js.
- `js/projects/kanban-filter-buckets.js` (start-up): Filter-based Kanban buckets (spv); the call sites are in js/projects/project-pages.js (kbFilterGroups, BUCKET_MENU, kanbanMove).
- `js/projects/gantt-keys.js` (start-up): Gantt bars by keyboard (spv): Tab to a bar; ←/→ move it a day; Shift+→ / Shift+← extend the end / start; Ctrl/Cmd+← / Ctrl/Cmd+→ shrink from the end / start.
- `js/projects/duplicate-with-subprojects.js` (start-up): Duplicate project copies its sub-projects too, with one summary toast (spv).
- `js/projects/hide-from-sidebar.js` (start-up): Hide a project from the sidebar without archiving it (spv); it stays on the Projects page and in search.

**See also:** [Project fields](#project-fields) and [Other fields](#other-fields) (section 3); [Project tools (W13B)](#project-tools-w13b) below also holds the weekly review look-back.

#### Workspaces

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Workspaces** (Mindwtr "separate libraries"). A workspace is a separate set of projects, areas and tasks.
```
task.workspaceId, project.workspaceId, area.workspaceId: string | absent   // absent (or "default") = the default workspace
settings.workspaces: [{id, name, color, updatedAt}]   // synced (SYNC_KEYS "workspaces"); id "default" = the default
                                                       // workspace's entry (created with the first extra workspace)
device meta "workspace" (TrellisStorage.meta): the workspace open on this device (not synced); default "default"
```
- One workspace (the default, and every existing library): no record carries `workspaceId` and nothing changes.
- All workspaces stay in one dataset, so storage backends, sync snapshots, the merge and the server are unchanged (records just
  carry one more field; the server's REST lists take `?workspace=`). There is no migration: absent = default.
- In memory every workspace's records live in js/core/store.js's canonical maps (`Store.all(coll)`, `Store.get(coll, id)`);
  `S.tasks` / `S.projects` / `S.pages` are the Store's **views** of the open workspace (step 1.5; "Store contract"):
  `Object.values/keys`, `JSON.stringify`, `all()` and every view, count and filter see only the open workspace, while a
  lookup by id (`S.tasks[id]`, `id in S.tasks`) still finds a record of any workspace (the view's prototype is the
  canonical map). Storage backends read `Store.state()` and sync reads `Store.snapshot({sync: true})` (js/sync/sync.js
  `syncLiveState`; the same as `wsFullState()` plus the snapshot hooks, "Store contract"). org-extra sets the view filter (`Store.setView`) to the open workspace
  while there is more than one, again on a switch and after any settings write or replaced settings object (the workspace
  list may have changed); the Store keeps the views current on every write (a save, a put of a record whose workspace
  changed, a delete, a replaced collection). A Store interceptor gives a new task or project saved here the open
  workspace (or its project's, or its original's for repeats and duplicates), another carries other workspaces' records
  over when a replaced collection holds only the open workspace's, and one normalises areas before every settings write.
  `settings.areas` holds **every** workspace's areas (a plain array, no `toJSON`: storage, sync and backups serialise it
  as it is); `visibleAreas()` (js/core/core-state.js) is its view, the open workspace's areas (`Store.visible("areas", a)`, the same
  view filter as records; inside `inAllWorkspaces` every area). Lists, pickers, lookups (`areaById`) and name reuse in
  imports use `visibleAreas()`; writes assign or push to `S.settings.areas`. A new area without `workspaceId` gets the
  open workspace before the settings are written; a restored area list holding only the open workspace's areas keeps
  the other workspaces' areas (a settings replace interceptor).
- Code that copies a collection with `Object.assign({}, S.tasks)` / spread / `Object.values` / JSON gets the open
  workspace only; use `Store.records(coll)` / `Store.snapshot()` or `wsFullState()` when every workspace is needed.
  Helpers (js/core/core-projects.js, falling back to plain `S` without org-extra): `allWorkspacesData()` → `{tasks[], projects[],
  areas[], settings}` of every workspace; `inAllWorkspaces(fn)` runs `fn` synchronously with every record listed
  (`Store.withView(null, fn)`, so `all()`, `Object.values` and `visibleAreas()` see everything; renders asked for
  meanwhile are deferred); `ownRecords(coll)` lists every record of a collection (`S.tasks` & co. map to the canonical
  map); `keepOtherWorkspaces(name, incoming)` before a restore replaces `S.tasks` / `S.projects` / `S.settings` (call
  "settings" last).
- **Whole-dataset operations** (regression tests: test/workspaces-scope.smoke.js WS-S01…S04):
  - Backups and exports cover **every workspace**: JSON backup, automatic/manual backups (IndexedDB + folder), recovery
    snapshots, Mindwtr CSV, TaskNotes ZIP, TaskPaper, HTML, Todoist CSV ZIP. Settings → Data → Export formats has a per-device
    option "Only the open workspace" (localStorage layout key `ioExpWsOnly`) for TaskPaper/HTML/Todoist. Project templates are
    one project (open workspace). Restoring a full backup (Replace, automatic backup, recovery snapshot) replaces every
    workspace, deleting records the backup lacks; a backup holding only the open workspace's records (older, or made
    before workspaces) replaces the open workspace and keeps the others and their workspace entries. Merge uses the full
    dataset as its base.
  - Reminders (`checkReminders`, digests, Google Calendar "sync all") and the native schedule handed to Tauri/Capacitor
    (js/platform/platform.js `upcoming`) cover every workspace. An alert or system notification for another workspace names it;
    a Hooks "drawer:open" listener (run first thing by `openDrawer(id)`) makes opening a task of another workspace (alert Open, notification click/"open" action, deep
    link, search hit) switches to that workspace first (`OrgWs.reveal(id)`). The server ICS feed is unchanged (every workspace).
  - The lifecycle sweep (auto-archive, trash/retention purge, purged projects) and every `SWEEP_HOOKS` entry (snoozes,
    cycles, stale automations, missed repeat copies, My Day auto-add, SP roll-over, backup schedule) run inside
    `inAllWorkspaces`. The archive-retention preview counts every workspace too.
  - New records: a task with `copiedFrom` (a repeat's next copy, a duplicate) takes its original's workspace, else its
    project's, else the open one — so completing a repeat from a reminder while another workspace is open keeps the copy
    where it belongs.
  - Search page and Ctrl+K palette search the **open workspace** by default; a per-device toggle "Search all workspaces"
    (layout key `oxSearchAllWs`, on the search page and in the palette footer) widens them; hits from another workspace show
    its name (row chip / palette hint) and opening one switches.
  - Import dedupe (io-extra ext ids, Mindwtr CSV import ids, DGT ids, Jira issue links) checks every workspace; imported
    items, projects and areas land in the open workspace (project/area name reuse stays within the open workspace).
    Known gap: js/integrations/sources.js source sync (`GX.planSource`) still matches against the open workspace only.
  - Sync: snapshots, merge, conflicts and apply work on `wsFullState()` (every workspace); the platform fallback snapshot
    copies `Store.all("tasks")` / `Store.all("projects")`. Unchanged.
  - Scoped on purpose (the open workspace): every view and count, stats/Progress/analytics built from tasks, the app badge
    and title counts, the sidebar. Completion counters in `settings.log` are shared settings, so they count every workspace.
- Shared by all workspaces: contexts, tags (and their details), saved filters, Inbox sections and every setting.
- `OrgWs.move(kind, id, workspace)` moves a task (with subtasks), a project (with sub-projects and tasks) or an area (with
  its projects); deleting a workspace moves its records to the default one.

#### Inbox mode

Settings → General → **Inbox works as: a status (GTD) / a project** (Super Productivity SP-T11, Vikunja VK-P01; Todoist,
TickTick, To Do, Things and OmniFocus Inbox rows keep passing in both modes). js/projects/inbox-sections.js (start-up: the
setting) and js/projects/inbox-project.js (lazy, `TrellisInbox`: everything else); pure helpers in js/core/engine.js
(`Engine.inboxId(ws)`, `Engine.inboxProject(projects, ws)`, `Engine.liveInbox(projects, ws)`), also used by the server.

```
project.inbox: true      // the system Inbox project of its workspace; id Engine.inboxId(ws): "inbox" (default workspace),
                         // "inbox-<workspaceId>" otherwise (shared spaces: "inbox-sp<spaceId>"), the same on every device
mode(ws) = "project"     // when the workspace has such a project, not deleted and not archived; else "status" (the default:
                         // nothing exists, nothing changes for existing or new users)
```
- **Where the mode lives.** The mode is the Inbox project record itself (its existence and `status`), so it syncs like any
  record (per-field clocks, delta sync, op log, backups) and every device converges on it; there is no separate settings key
  that could disagree with the data. It is per workspace, and in a shared space it is the space's (the project is a space
  record), so all members see the same Inbox; changing it needs the editor role there like any other write.
- **Project mode.** "Unprocessed" stays `status: "inbox"`: new tasks with no project get `projectId` = the Inbox project and
  keep status inbox, so Process inbox / Clarify (`Engine.clarifyQueue`), the sidebar and tab-bar counts, the app badge, the
  weekly review's "Inbox zero" step, Mind Sweep and `status:inbox` work unchanged. The Inbox project can also hold processed
  tasks (a Todoist-style list: next, waiting …); they are no longer counted. Write rules (a Store interceptor on local, import
  and system writes; not on remote, load, sync, restore, sandbox or migrate): an open task with status inbox and no project
  goes into the Inbox project; one that is filed in another project (new, or its project changed) becomes `next` (as Clarify
  and the URL scheme already did); setting status inbox on a task of another project sends it back to the Inbox project.
  The `#inbox` route opens `#project-<id>` (a `render:before` hook; the sidebar Inbox entry shows the project's name, opens it
  and is not repeated among the projects; the phone tab bar's Inbox tab is active there), so sections, views, sort, colour, notes, cover, kanban and every other project
  feature apply; its header adds Mind sweep / Paste list / Process inbox and "Inbox zero" when nothing is unprocessed; quick
  add there makes unprocessed tasks (`routeMeta` layer: defaults `{projectId, status: "inbox"}`). It can be renamed and
  recoloured; it can't be deleted or archived (the interceptor restores it with a toast; the server API answers 409). It is
  never "due for review" or "stuck" (no next-action prompt).
- **Switching** (`TrellisInbox.ask(to)` → confirmation with counts → `TrellisInbox.run(to)`; one toast with Undo). status →
  project: the Inbox project is created (or revived, same id), Inbox sections become its sections with the same ids (tasks
  keep `sectionId`), and every live task of the workspace with status inbox and no project moves in. project → status: every
  live task in the Inbox project leaves it (unprocessed ones are back in the Inbox status; processed ones keep their status,
  with no project; tasks the user moved to other projects are untouched), its sections are added to Inbox sections, and the
  project is archived, kept with its id, sections and views for a later switch, and hidden (Projects page, archived lists;
  its route opens the Inbox). Undo restores the project's state, the Inbox sections and each moved task that is still where
  the switch put it.
- **Convergence** (`TrellisInbox.reconcile`, 0.8 s after a remote, load or restore change set; idempotent, so two devices
  write the same values): in project mode an open status-inbox task with no project (captured by an older app, a server that
  predates this, or while the module was not loaded yet) moves into the Inbox project; in status mode a task left in a
  retired Inbox project (a switch back made on another device while this one captured offline) leaves it. Two devices that
  switch at the same time create the same record (same id) and move the same tasks: one project, nothing duplicated. An
  older app sees an ordinary project called Inbox (or, in status mode, an archived one); if it deletes it, the workspace is
  back in status mode and reconcile moves the open tasks out.
- **Everywhere else.** Server (server/src/trellis.js `placeInInbox` in `createTask`): captures, e-mail in, IMAP, public forms,
  MCP, CalDAV and REST creates land in the live Inbox project of the task's workspace. Client captures (quick add, capture
  sheet, paste list, Mind Sweep, share target, URL scheme, importers, integrations) all go through `createTask` and the
  interceptor. Filters: `#inbox` matches the Inbox list in both modes (also a renamed Inbox project: the filter's project map
  carries `inbox`), `status:inbox` the unprocessed tasks, `project:Inbox` the project. URL scheme `list=Inbox` (or the
  Inbox project's name or id) means the Inbox in both modes. Inbox sections (settings.inboxSections) are the status mode's
  sections; the project's own sections take over in project mode. Sharing: moving the Inbox project into a shared space
  makes it that space's Inbox (if it has none) and puts the personal workspace back in status mode; nothing blocks it.
- The module loads only when an Inbox project exists or Settings → General is shown (so a switch made offline works);
  start-up carries the setting row and one Store listener. Tests: test/inbox-mode.smoke.js (IBX-01…06), test/inbox-sync.smoke.js
  (IBXS-01…03, two devices and the server), server/test/inbox-mode.test.js (IBXSV-01…05).

#### Workspace isolation

**Workspace icon, description and homepage** (FULL-ANYTYPE 98): `settings.workspaces[]` entries may carry `icon` (≤ 2
characters), `desc` (≤ 300) and `home` (a route: `page-<id>`, `project-<id>`, `dash-<id>`, a built-in view); set in Settings →
Workspaces → "Icon, description, homepage" (js/notes/pages-extras.js `wsMeta`), synced with the list. `switchWs` opens `home`
when it resolves (`routeMeta`), else keeps the old behaviour.

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Workspace isolation** (Mindwtr 241). Per device, in device meta (never synced):
```
meta.wsConf: {[workspaceId]: {sync: "shared"|"own", settings: "shared"|"own", values: {key: value}}}   // absent = shared/shared
```
- `sync: "own"` (not offered for the default workspace): js/core/storage.js `meta.get/set/patch/all` redirect the sync keys
  `TrellisStorage.meta.WS_KEYS` (sync, webdav, syncEnc, syncEncKeys, settingsTrack, settingsTombstones, tombstones, syncGroups,
  syncHistory, gxDropbox, gxMs, gxAutoSync) to `"ws:<id>:<key>"` while that workspace is open (`meta.wsPrefix()`), so it has its
  own provider, credentials, encryption, sync history and tombstones. js/platform/platform.js uses `trellis-platform-v1:ws:<id>:` for its
  config (copied from the shared config with `sync` removed the first time) and prefixes its secrets the same way.
  Switching to or from an isolated workspace flushes storage and reloads the page (SyncEnc and platform read their config at load).
- Sync while an isolated workspace is open (the sync snapshot hook and the `"snapshot:apply"` listener): the snapshot holds only that workspace's
  tasks, projects and areas **without `workspaceId`** (a plain library, so another device can use that target as its main
  library), plus its preference keys when it has its own settings; incoming records and areas are stamped with the workspace (a js/core/store.js interceptor while the snapshot is applied).
  Shared settings (contexts, tags, filters, workspaces …) are neither sent nor applied. While a shared workspace is open, the
  snapshot leaves out every isolated workspace's records and areas, and incoming copies of them are ignored (areas kept).
  Copies already on the shared target stay there. The desktop sync folder (one per device) is unavailable to isolated workspaces.
- Reminders: with any isolated workspace, `activeReminderTimes` returns nothing for tasks of isolated workspaces that are not
  open, and while an isolated workspace is open only its tasks remind (Mindwtr: only the open workspace reminds).
- `settings: "own"`: the preference keys (`W5BUI.PREF_KEYS`: the gtd / appearance / calendar sync groups plus timeZone,
  quickAddMode, keyMap, listThemes, editorLayout, qaTokens, weekStartAuto, remindAtStart, remindAtDue) take the workspace's
  values (`wsConf[id].values`, only keys that differ) while it is open. `S.settings` gets a non-enumerable `toJSON` that
  restores the shared values, so storage, backups and the shared snapshot keep the shared ones; a shared sync that changes a
  preference updates the shared value and leaves the workspace's own value on screen.
- The window title ends with “ — <workspace name>” when there are two or more workspaces (“ — Sandbox” in the sandbox).

#### Project bookmarks

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
project.bookmarks[]: {id, title, kind: "file"|"command", target}   // besides {id, title, url} links
```

#### Project pickers and sidebar

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- Every `<select>` holding project options (value `id` or `p:id`) is regrouped by a MutationObserver: Someday / Waiting projects go to a
  trailing `<optgroup class="w6u-parked">`.

- Sidebar project drag: top / bottom 30 % of a project row → reorder among its siblings (`W6U.sideReorder(id, targetId, after)`, takes
  the target's parent and area); the middle (or Alt held) → js/projects/project-pages.js nests it as before.

#### Headings

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- Alt+Shift+N (all presets, not while typing): insert a heading in a project — above the highlighted to-do through Magic Plus's
  inline form (`W5U.mpInsertAt`), otherwise a dialog adds it at the end. Things' Cmd+Shift+N is browser-reserved.

#### User-defined properties and database views

**Loading.** js/projects/database.js stays at start-up with everything start-up files and synced data need: values and
`PROP_TYPES`, columns, grouping, property writes, the list views (plain or grouped), plain boards' card properties and column
colours, the toolbar pieces, the calendar settings bar, `AFDB.sheetSpec` (office exports call it synchronously) and the
`Filter.compile` / `Filter.search` replacement. The grid, a board grouped by a property, gallery, feed, form, chart and calendar
views, the property editors and the property manager are js/projects/database-ui.js with js/projects/database-calendar.js, the
Lazy group "database" (section 5 "Lazy groups"; a core feature, no switch): loaded on first use and prefetched when the browser
is idle. First use is `PROJECT_VIEW_EXT` drawing one of those views ("Loading…", then the body redraws), the drawer of a project
task (its Properties section redraws once loaded, unless a field there has focus), `AFDB.openProperties` or any of the group's
actions (`Lazy.act` stubs). database.js keeps every ACT, AFTER, DRAWER_SECTIONS entry and document listener of the group at its
old place (the AFTER entries and listeners delegate to `AFDB._ui` / `AFDB._ev`), and the views' style rules are appended to
database.js's own style element, so registry, listener and cascade order are unchanged (database-calendar.js's AFTER entry is
now pushed before js/ai/ai-writer.js's; it only marks calendar chips). `AFDB` is defined at start-up; `AFDB.saved` (files the
grid exported) stays the test hook.

*From the old contract, "AppFlowy package C: user-defined properties and database views (js/projects/database.js, prefix afd)":*

- `project.fields = [{id, name, type, icon, options:[{id, name, color}], format:{style: plain|thousands|percent|currency, currency, decimals, time},
  relation:{projectId}, rollup:{rel, target, targetName, fn}}]`; values in `task.cf = {fieldId: value}` (shapes per type in the module header:
  text/url/person string, number, select option id, multi [option id], date "YYYY-MM-DD[THH:MM]", daterange {start, end}, checkbox true,
  checklist [{id, text, done}], relation [task id], files [{id, name, url | "att:<attachment id>"}]; created/modified/rollup are computed).
  Both ride on the project/task records, so they sync, merge (newest record wins), back up and duplicate with them.
- Global `PROP_TYPES` (typeId → {label, icon, render(task, prop), edit(task, prop, el), parse(str, prop), compare(a, b, prop), text(value, prop),
  calc: "number"|"check"|"date"|"text", value(task, prop)? (computed), inline? (grid editor kind), group?, options?}); `AFDB.registerType(id, def)`.
  `AFDB.get/set(task, prop[, value])`, `AFDB.fieldsOf(project)`, `AFDB.openProperties(projectId)`.
- View settings (project/filter `views[]`): `cols` (built-in keys and `cf:<fieldId>`), `hiddenProps`, `colW {key: px}`, `calcs {key: fn}`, `groupBy`
  (list, kanban, table), `cardProps`, `cardCover` ("" | "att" | "cf:<id>"), `dateProp`, `hideWeekends` (calendar), `chart {type, by, metric}`,
  `form {title, desc, fields}`. New view kinds `gallery`, `feed`, `form`, `chart` (pushed into `ProjectUI.KINDS`).
- js/projects/project-pages.js hooks: `window.PROJECT_VIEW_EXT(R, view, tasks)` → HTML or null (null = built-in renderer), `window.PROJECT_WIDE_KINDS`;
  `ProjectUI` also exports TCOLS, DEFAULT_COLS, KINDS, cmpBy, manualCmp, popHTML, ctxOf, ownerTasks, realOwner, activeView, cardHTML,
  kanbanHTML, listViewHTML.
- Filters: `cf.<Name> <op> <value>` (also `cf."Long name"`), ops = != > >= < <= like, `is [not]`, value `empty`; combine with && / || and other
  Vikunja-style conditions (`Filter.compile/search/validate` are wrapped; Mindwtr key:value terms can't be mixed in). Plain-word search also matches property text.

#### Nested areas

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
area.parentId: area id | absent    // nested project folders (sidebar, Projects page, Area filter includes nested areas)
```

#### Project tools (W13B)

*From the old contract, "Wave 13 B: projects, areas, review, bulk editing (js/projects/project-tools.js W13B; prefix w13b, strings w13b.*)":*

Clean-room build from the behaviour specs (no Mindwtr code read). js/projects/project-tools.js loads on first use: js/core/ui-base.js keeps
`W13B` (null until loaded), `w13b()` (load, → Promise<W13B>) and `w13h(fn, …args)` (W13B[fn](…) once loaded, else "" and one
redraw when it arrives). API: `W13B = {delProject(pid), settingsHTML(), colsHTML(R, view, o), aswHTML(), estBulkHTML(), recapHTML(done)}`.
- **Deleting a project (row 129).** Every delete entry (project page ⋯, Projects list ⋯ button and right-click, sidebar menu,
  Delete on a focused sidebar project, History → Completed projects) calls `W13B.delProject(pid)`: a project and sub-projects
  without live tasks go to Trash at once; otherwise `S.settings.projectDeleteTasks` decides — `"keep"`: `trashProject(pid,
  false)` (tasks keep their status, `projectId`/`sectionId` cleared, `prevProjectId` = the old project), `"trash"`:
  `trashProject(pid, true)` (tasks `trashedWith` the project, archived and completed ones too), `"ask"` or unset: a dialog
  (keep / Trash too / cancel). One change set (one Ctrl+Z step); the notice counts the tasks and has Undo (`restoreProject`).
  The key is synced (lib/sync-merge.js SYNC_KEYS, optional group `gtd`); old devices ignore it. **Re-attach:** when a project
  is restored (a local put whose `deletedAt` went from set to empty), js/projects/project-menu.js gives back `projectId` to live tasks
  with `prevProjectId` = that project and no project now, and drops `prevProjectId` (a later change set).
- **Columns (row 119).** A project with sections gets a Columns toggle on its List view toolbar; per device:
  `lpGet("pjColumns")` = `{[projectId]: true}`. Columns = "No section" (shown when it has tasks or while dragging) then the
  sections in order; cards are the list rows (`.pj-list` / `.pj-sec-list[data-sec]` / `data-drag-task`), so a drop writes
  `sectionId` and the list's manual order (`order`, `pos[viewId]`) through ui-project's listReorder; header drag and the
  column ⋯ menu (rename, flow, move left/right, delete) use the section-order storage (`project.sections`). Alt+←/→ moves a
  focused card; Shift+wheel and the middle button pan; under 600 px one column with a section switcher. No format change.
- **Area switcher (row 132).** Per device `lpGet("areaSwitcher")` `"buttons"` | `"switcher"`; unset = switcher in the Mindwtr
  look (`settings.lookFeel === "mindwtr"`), buttons otherwise. The switcher sits at the bottom of the sidebar
  (`#side > .w13b-asw[data-w13b-asw="side"]`, before `.side-foot`) and in the header under 768 px
  (`.top > .w13b-asw[data-w13b-asw="top"]`, before `#topTitle`); it reads and writes `S.ui.areaFilter` exactly like the
  per-area buttons (`"in"` / `"out"`, `"__none"` = No area).
- **Weekly review look-back (N3).** `W13B.recapHTML(done)` under the counts of the last weekly step (js/review/flows.js rvComplete):
  the same completed set grouped by project or area (per device `lpGet("rvRecapGroup")` `"project"` | `"area"`), sums of
  estimates and tracked time, titles open a read-only dialog.
- **Fill in estimates (N4).** Next / Focus / Board filters (`S.ui.nextFilter.time`, saved Focus filters `filter.time`) take
  `"none"` = no estimate (besides minutes); the filter language takes `time:none` (also `time=none`). Old devices compare
  `estimate <= "none"`, which matches nothing: a saved filter with `"none"` shows an empty list there. The bulk bar's Time
  estimate control (presets 5–240 min, Custom…, Clear) writes `estimate` on every selected task in one change set.
Tests: test/w13-org.smoke.js (W13B-xx).

*Module notes kept out of start-up files (the start-up trim):*

##### `app/js/projects/database.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* AppFlowy-style database features for projects (package C of docs/benchmarks/FULL-APPFLOWY.md; prefix afd).
 * AppFlowy is AGPL-3.0: behaviour from its public documentation and product knowledge only, no code copied.
 *
 * Data model (synced and merged like any other record field: whole-record newest-wins, see js/sync/sync.js):
 *   project.fields = [{id, name, type, icon, options:[{id, name, color}], format:{style, currency, decimals, time},
 *                      relation:{projectId}, rollup:{rel, target, targetName, fn}}]
 *   task.cf = {fieldId: value}            value shapes per type are documented on each PROP_TYPES entry below.
 *   view (project.views[] / filter.views[]): cols[] (built-in keys and "cf:<fieldId>"), colW{key: px}, calcs{key: fn},
 *     groupBy (column key), cardProps[], cardCover ("" | "att" | "cf:<id>"), dateProp, hideWeekends, chart{type, by, metric},
 *     form{title, desc, fields[]}.
 * Saved filters show tasks from many projects: a property column there matches each task's own property by id, then by name.
 *
 * Global registry PROP_TYPES: typeId -> {label, icon, render(task, prop), edit(task, prop, el), parse(str, prop), compare(a, b),
 *   text(value, prop), calc ("number" | "check" | "date" | "text"), value(task, prop) for computed types, inline (cell editor kind)}.
 *   js/ai/ai-writer.js registers AI field types into it (AFDB.registerType or a plain assignment).
 * Filters: a property condition is written cf.<Name> <op> <value> (or cf."Long name"), e.g. cf.Budget > 100 && done = false;
 *   values: numbers, dates (2026-11-20, now+7d), option names, true/false, empty. Plain-word search also finds property text.
 * Plugs in through window.PROJECT_VIEW_EXT (project-pages.js), BODY.project (calendar), ACT, AFTER, DRAWER_SECTIONS,
 *   a wrapped Filter.compile / Filter.search / Filter.validate, and ProjectUI.KINDS (Gallery, Feed, Form, Chart views). */
```

<a id="feature-views"></a>

### 6.5 views: Lists and boards over many tasks: Focus, Today / Upcoming boards, planner, filters, reports, history, quick open

Folder `app/js/views` ([code map](../docs/CODEMAP.md#area-views)). Read-mostly surfaces that are not one project.

Read-mostly lists and boards over many tasks: Focus, Today / Upcoming boards, the planner, the filter builder, reports, the logbook and app badge, quick open and the palette's page entries.

**At a glance** (`node scripts/contract-check.js --glance views` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/views/views.js` (start-up): Trellis views: Focus (Mindwtr) + Pomodoro, History, Trash, Progress, Board Loads at start-up (an index.html script). ACT handlers: pomo-toggle, pomo-reset, pomo-skip, … ACT: `pomo-toggle`, `pomo-reset`, `pomo-skip`, `pomo-stop`, `pomo-kind`, `pomo-preset`, `pomo-cd-min`, `pomo-link`, `pomo-done`, `pomo-slim`, `pomo-link-sel`, `focus-group`, `focus-range`, `focus-only`, `focus-timer`, `form:ff-save`, `ff-all`, `ff-apply`, `ff-del`, `mark-reviewed`, `review-week`, `hist-tab`, `hist-restore`, `hist-trash`, `proj-reactivate`, `trash-tab`, `trash-selall`, `trash-restore`, `trash-purge`, `trash-prestore`, `trash-ppurge`, `trash-empty`, `board-clear`. Registers: `AFTER ×2`, `BODY ×2`, `Layers: body:search`, `Layer points: body:focus, body:trash, act:trash-empty, body:progress`. Settings written: `countdownLast (not in SYNC_KEYS)`, `focusFilters (not in SYNC_KEYS)`, `metrics`, `pomo (not in SYNC_KEYS)`. Stored: `layout focusOnly`, `layout group:focus`, `layout pomoSlim`, `layout sort:focus`, `layout timer`. Strings: `board.*`, `filters.*`, `focus.*`, `nav.*`, `pomo.*`, `r10p.*`, `trash.*`. Tests: features.smoke.js, startup-split.test.js, ui-sp.smoke.js.
- `js/views/views-pages.js` (lazy, loaded by `js/views/views.js Lazy.group("vwpages")`): The History, Trash and Progress pages of js/views/views.js (their actions stay in views.js) Strings: `trash.*`. Tests: features.smoke.js, startup-split.test.js.
- `js/views/view-options.js` (start-up): Calendar URL, timeline, row play → Pomodoro, search filters, contexts browser, smaller rows. ACT: `ev-task`, `tl-status`, `sf-status`, `sf-scope`, `sf-loc`, `sf-inc`, `cb-pick`, `cb-mode`, `cb-filters`, `cb-clear`, `cb-status`, `cb-proj`, `cb-save`, `form:cb-save`, `cl-add-link`, `mg-plink-del`, `mg-patt-del`, `mg-patt-add`, `form:mg-newproj`, `form:mg-bulknew`, `sdsec-proj`, `hist-ptrash`, `set-palette`, `mg-datefmt`, `mg-schedtime`, `getting-started`, `rv-share-card`, `d-to-project`, `form:mg-toproj`, `export-tasknotes`. Registers: `ROUTES`, `AFTER ×5`, `SETTINGS_SECTIONS ×3`, `BULK_AFTER`, `QA_LAYERS`, `Pipes: md:html`, `Layers: act:tc-nav, act:tc-mode, act:tc-day, act:sp-play, act:f-clear, body:search, body:contexts, act:edit-project, interact:openMenu, act:bulk-status, act:bulk-project, body:someday, act:twist`, `Layer points: act:ev-task, act:d-to-project`, `SETTINGS_CATEGORY_OF: tasknotes`. Settings written: `areas`, `dateFormat`, `defaultScheduleTime (not in SYNC_KEYS)`, `filters`. Stored: `layout expanded`, `layout palette`. Routes: `history`. Tests: extension-order.smoke.js, mindwtr-gaps.smoke.js.
- `js/views/date-format-section.js` (lazy, loaded by `js/views/view-options.js Lazy.group("datefmt")`): Settings → Date format: the section's HTML (section datefmt), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/views/view-options.js, which hands the names it needs over in Lazy.ctx("datefmt"). Loads lazily: the Lazy group "datefmt" (js/views/view-options.js), when Settings first draws the section. Tests: extension-order.smoke.js, mindwtr-gaps.smoke.js.
- `js/views/planner.js` (start-up; `VX`): Day-column cards, Filters popover, Today / Upcoming boards, Planner (VX. ACT: `vx-f-assignee`, `vx-save-view`, `vx-layout`, `vx-pl-nav`, `vx-pl-n`. Registers: `ROUTES`, `AFTER ×2`, `NAV_EXTRA ×2`, `BODY`, `Layers: filterState, activeFilterCount, areaFiltered, body:today, body:upcoming`. Settings written: `boards`. Stored: `layout vxLayout:`, `layout vxPlN`. Strings: `lzf.*`. Routes: `today`, `upcoming`, `planner`, `project-<id>`. Tests: views-extra.smoke.js.
- `js/views/boards.js` (start-up): Boards: more panel rules, list layout, keyboard (prefix vx). ACT: `vx-prule`, `vx-b-layout`. Registers: `ROUTES`, `AFTER ×2`, `Layers: sp:matchPanel, body:sp-board, body:boards, body:progress, body:worklog, act:sp-fd-save`. Routes: `summary`. Tests: views-extra.smoke.js.
- `js/views/reports.js` (lazy, loaded by `js/views/boards.js Lazy.group("reports")`): Metrics charts, Summary report, celebration, worklog export. ACT: `vx-sum`, `vx-sum-copy`, `vx-sum-share`, `vx-sum-dl`, `vx-share-summary`, `vx-wl-export`, `vx-celebrate-set`. Registers: `BODY`. Settings written: `vxCelebrate (not in SYNC_KEYS)`. Tests: features.smoke.js, views-extra.smoke.js.
- `js/views/focus-page.js` (start-up): Focus page notes and sounds, time tracking switch, Domina mode. ACT: `vx-snd`, `vx-snd-play`, `vx-fnotes`, `vx-set`, `vx-domina`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `DRAWER_AFTER`, `Hooks: tracking:start`, `Layers: body:focus`. Settings written: `dominaMode (not in SYNC_KEYS)`, `vxSound (not in SYNC_KEYS)`. Tests: views-extra.smoke.js.
- `js/views/focus-page-section.js` (lazy, loaded by `js/views/focus-page.js Lazy.group("vx-track")`): Settings → Focus → Tracking: the section's HTML (section vx-track), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/views/focus-page.js, which hands the names it needs over in Lazy.ctx("vx-track").
- `js/views/filter-builder.js` (lazy, Lazy group "filterbuilder" of `js/projects/project-views.js`, loaded when idle or when the saved filter dialog or Manage views first opens): Point-and-click builder in the saved filter dialog and (Build filter) on each view filter of Manage views; the fields include the database's own properties with the conditions of their type, written as `prop."Name"` conditions (FULL-AFFINE row 77). VX._h: `mountBuilder`, `mountViewBuilders`. Tests: views-extra.smoke.js, features.smoke.js, g-notes.smoke.js GN-10.
- `js/views/logbook-and-badge.js` (start-up): Logbook timing and the app icon badge. ACT: `vx-logbook-now`, `vx-set-sel`. Registers: `AFTER ×2`, `SETTINGS_SECTIONS ×2`, `COMPLETE_HOOKS`, `Layer points: settings:vx-badge.html`. Stored: `trellis-vx-linger-v1`. Strings: `w5d.*`. Tests: views-extra.smoke.js.
- `js/views/logbook-section.js` (lazy, loaded by `js/views/logbook-and-badge.js Lazy.group("vx-logbook")`): Settings → Logbook: the section's HTML (section vx-logbook), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/views/logbook-and-badge.js, which hands the names it needs over in Lazy.ctx("vx-logbook"). Loads lazily: the Lazy group "vx-logbook" (js/views/logbook-and-badge.js), when Settings first draws the section. Tests: views-extra.smoke.js.
- `js/views/logbook-and-badge-section.js` (lazy, loaded by `js/views/logbook-and-badge.js Lazy.group("vx-badge")`): Settings → Appearance → Badge: the section's HTML (section vx-badge), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/views/logbook-and-badge.js, which hands the names it needs over in Lazy.ctx("vx-badge").
- `js/views/karma-and-filter-colors.js` (start-up): Karma penalty for overdue tasks, filter colours and favourites. ACT: `w5d-filter-color`, `w5d-filter-fav`. Registers: `ROUTES`, `AFTER`, `NAV_EXTRA`, `SIDE_AFTER`, `BODY`. Routes: `filters`. Tests: wave5-data.smoke.js.
- `js/views/quick-open.js` (start-up): Quick Open: projects, tags, perspectives (openQuickOpen); Summary smart list (w6u). ACT: `w6u-qo-go`, `w6u-qo`. Strings: `nav.*`, `plan.*`, `vx.*`. Tests: wave6-ui.smoke.js.
- `js/views/quick-open-recent.js` (start-up): Quick Open: recent places first on an empty query (w7u). Registers: `AFTER`. Stored: `trellis-w7u-recent-v1`. Tests: wave7-ui.smoke.js.
- `js/views/palette-pages.js` (start-up): Command palette: ↑ ↓ / Enter reach the Pages group; Quick Open lists pages (window.qoExtraItems; prefix w9u). Tests: wave9-ui.smoke.js.
- `js/views/filter-lists.js` (start-up): Saved filters and search, Todoist style (tt): a /Section query names a section, and a comma-separated query shows one group per part. The query atoms live in js/core/parse.js (todoistAtom, splitLists).
- `js/views/smart-lists.js` (start-up; `TTX`): The Planned (Earlier / Today / Tomorrow / This week / Later), All (by list) and Tomorrow smart lists (tt). Creates TTX, the namespace of the tt features and their test hooks, and the "ttpages" Lazy group that holds their pages (js/views/smart-list-pages.js).
- `js/views/list-toolbar-tools.js` (start-up): List toolbar tools (tt): Reverse order when a sort is chosen, and print or e-mail the list on screen. ACT: `tt-rev`.
- `js/views/smart-list-pages.js` (lazy, loaded by `js/views/smart-lists.js Lazy.group("ttpages")`): Pages and dialogs of the tt features (the smart lists, countdowns, habits, focus statistics, rescheduling, list printing). ACT: `step-promote`, `form:tt-cd-add`, `tt-cd-del`, `tt-hcal`, `tt-hmon`, `tt-hday`, `tt-fs-range`, `tt-fnote`, `form:tt-fnote`, `tt-resched`, `tt-resched-go`, `form:tt-resched`, `tt-nldate`, `tt-print`, `tt-mail`. Registers: `BODY ×4`. Settings written: `countdowns`, `metrics`. Tests: features.smoke.js, startup-split.test.js.
- `js/views/worklog-by-tag.js` (start-up): Worklog: time per tag under the Worklog page (spv).
- `js/views/filter-autocomplete.js` (start-up): Filter query autocomplete (spv): field names, operators and values (labels, projects, people) under filter inputs.
- `js/views/palette-scopes.js` (start-up): Scoped search in the Ctrl+K palette (spv): +project *label @person !prio, with the symbols of the quick-add style; the call site is js/plane/plane.js palFilter.
- `js/views/skip-link.js` (start-up): A main landmark and a skip link to the content (spv). ACT: `spv-skip`.
- `js/views/home-greeting.js` (start-up): The Upcoming page greets by time of day and lists recently viewed projects (spv). ACT: `spv-recent-tog`.

#### Quick Open

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

- Ctrl/Cmd+O: Quick Open (`openQuickOpen()`), projects, tags (`tag-<name>` routes) and perspectives (saved filters, built-in
  perspective routes) only. Ctrl/Cmd+K stays the command palette.

#### Assigned to me

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
settings.myName: string|null       // "Assigned to me" (route assigned) also lists tasks whose assignee is this name
```

Round "collab": it also lists tasks of every workspace and shared space whose `assigneeId` is this device's member there
(`TrellisSpaces.isMe`), and its sidebar count covers every workspace ("Collaboration in shared spaces").

<a id="feature-calendar"></a>

#### Round 10 views (package r10-views; test app/test/r10-views.smoke.js, ids R10V-xx)

- **Upcoming past the range** (Things #4): after the day groups, `upcomingLaterHTML(ts, end, upDay)` (js/core/ui-base.js) adds up to
  four week groups, then one group per month for a year ("Rest of <month>" when it starts mid-month), then Later. Device-only
  switch `S.ui.upcoming.later` (the Later chip; unset = on in the Things look only, other looks keep the plain range); off while a
  custom date range is set.
- **Deadline countdown** (Things #26): in the Things look (`settings.lookFeel === "things"`) a row's due chip adds "N days left" /
  "N days ago" (`dueCountdown(t)`).
- **Areas in the sidebar drag** (Things #66): js/projects/sidebar-drag.js makes area headers draggable; a drop reorders
  `settings.areas` (`W6U.areaReorder(id, targetId, after)`).
- **Board columns from sections** (Todoist gap 6): a project Kanban view with `bucketMode: "sections"` takes its columns from the
  project's sections (ids `sec:<id>`, `sec:` = No section); moving a card sets `sectionId`, the add box adds to that section and
  "+ Add a section" adds a column. The Columns switch (Status / Sections) sits above project boards; status buckets stay the default.
- **Calendar categories** (Mindwtr 200): whether a feed splits into category calendars is decided per event list (a WeakMap
  cache), not by a cache shared across ranges.
- **Review** (Mindwtr 181): review-home opens on an All tasks pill whose rows carry status pills.
- **Mindwtr defaults** (Mindwtr 12, 103, A37): choice C06b (Clean up date text) is off for Mindwtr; new choice C74b
  (`pomo.enabled`, the focus timer) is off for Mindwtr; the Mindwtr look card (`MODES.mindwtr.detailSet`) switches the editor to
  In-row when picked from the Trellis look (from another look it is offered, so a chosen pane is kept).
- **Viewport** (Mindwtr bug 5): the before-first-paint script in index.html adds a viewport meta when the page has none (the plain
  file:// page); claude.ai's wrapper and the builds bring their own.

### 6.6 calendar: Calendar surface, holidays, lunar dates, external calendars, subscriptions, two-way sync

Folder `app/js/calendar` ([code map](../docs/CODEMAP.md#area-calendar)). Time-based views and calendar data in and out.

The calendar surface, public holidays and own days off, Chinese lunisolar dates and festivals, week numbers, calendar systems, subscribed calendar feeds (ICS) and their visibility, external calendars and two-way sync.

**At a glance** (`node scripts/contract-check.js --glance calendar` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/calendar/calendar.js` (start-up): Trellis calendar: Month / Week / Day / Schedule planning surface with time blocking, deadline markers, a "Plan next actions" panel and future-recurrence previews. … ACT: `tc-mode`, `tc-day`, `tc-nav`. Registers: `ROUTES`, `AFTER`, `Layer points: act:tc-mode, act:tc-day, act:tc-nav`. Stored: `layout calStarts`, `localStorage trellis-tc-days`. Strings: `w6u.*`, `w7u.*`. Routes: `calendar`. Tests: ui-calendar.smoke.js, ui-sp.smoke.js, w13-wave-e.smoke.js.
- `js/calendar/subscriptions.js` (start-up): Calendar subscriptions by iCal URL or .ics file. Registers: `Pipes: cal:cap`. Settings written: `vxIcs (not in SYNC_KEYS)`. Stored: `trellis-vx-ics-v1`. Tests: views-extra.smoke.js.
- `js/calendar/holiday-repeats.js` (start-up): Public holidays, holiday-aware workday repeats. ACT: `ox-hol-country`, `form:ox-hol-add`, `ox-hol-del`, `ox-skip-hol`. Registers: `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `COMPLETE_HOOKS`. Settings written: `holidayCountry`, `holidayDates`. Tests: org-extra.smoke.js.
- `js/calendar/holiday-settings.js` (lazy, loaded by `js/calendar/holiday-repeats.js Lazy.group("ox-hol")`): Settings → Calendar → Holidays and workdays (prefix ox, part of OrgWs): the section's HTML and its handlers (ACT ox-hol-country, form:ox-hol-add, ox-hol-del). Skipping holidays in repeats stays at start-up in js/calendar/holiday-repeats.js, which shares holidayConfig through Lazy.ctx("ox-hol").
- `js/calendar/external-calendars.js` (start-up): External calendars: the event filter every calendar view needs (prefix gx): feed colours, hidden calendars, Show in Areas, colouring of event chips, the calendar toggle bar, the project's linked-event card and event → task. ACT: `gx-cal-toggle` (and `Lazy.act` stubs for the group file's eight names). Registers: `AFTER ×3`, `Hooks: event:toTask`, `Pipes: cal:events, px:events`, `Layers: act:ev-task`. Shares `GXUI._h.xcal` (feed and event helpers) with js/calendar/external-calendars-ui.js. Stored: `trellis-gx-hidden-cal-v1`. Tests: integrations-extra.smoke.js, r10-views.smoke.js, wave9-data.smoke.js.
- `js/calendar/bookmark-hash.js` (start-up): A freshly opened calendar bookmark keeps its own hash. Registers: `AFTER`, `Layers: act:tc-nav, act:tc-mode, act:tc-day, act:tc-today, act:tt-yday, act:nav`. Tests: extension-order.smoke.js, wave5-data.smoke.js.
- `js/calendar/ics-fetch.js` (start-up): Calendar feeds whose hosts block CORS. Tests: wave6-data.smoke.js.
- `js/calendar/lunar.js` (start-up; `W7Lunar`): Chinese lunisolar calendar from an embedded table (TickTick lunar dates. Tests: calendar-lazy.smoke.js*, globals.smoke.js*, todo-tt.smoke.js*, wave7-data.smoke.js, lunar-calendar.test.js.
- `js/calendar/subscription-visibility.js` (start-up): Show or hide one subscribed calendar in Today and Upcoming (W9D. ACT: `w9d-cal-show`. Registers: `Pipes: cal:events`, `Layers: settings:vx-ics.html`. Settings written: `w9dCalHide (not in SYNC_KEYS)`. Tests: wave9-data.smoke.js.
- `js/calendar/calendar-page.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): Trellis calendar page. ACT: `tc-plan-more`, `tc-days`, `tc-done`, `tc-starts`, `tc-panel`, `tc-sched`, `tc-flow`, `tc-pin`. Registers: `Layer points: body:calendar`. Stored: `layout calStarts`, `localStorage trellis-tc-days`. Strings: `w12u.*`. Tests: calendar-lazy.smoke.js.
- `js/calendar/holidays.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): Calendar holidays and lunar dates, with their Settings section (w6u) ACT: `w6u-set`. Registers: `AFTER`. Tests: wave6-ui.smoke.js.
- `js/calendar/lunar-festivals.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): Lunar festivals and solar terms for the calendar (window.w7dLunarOf. Tests: extension-order.smoke.js, wave7-data.smoke.js.
- `js/calendar/subscriptions-ui.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): Calendar subscriptions in Settings. ACT: `form:vx-ics-add`, `vx-ics-refresh`, `vx-ics-del`, `vx-ics-file`. Settings written: `vxIcs (not in SYNC_KEYS)`. Strings: `w13c.*`. Tests: extension-order.smoke.js.
- `js/calendar/external-calendars-ui.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): External calendars, the on-demand UI: Settings → External calendars (`GXUI._h.feedsHTML`; its `Lazy.settings` stub "gx-feeds" stays in js/sync/auto-sync.js at its place) and the project ↔ calendar event link picker. ACT: `gx-feed-color`, `gx-feed-auto`, `gx-cat-color`, `gx-cat-show`, `gx-feed-area`, `gx-plink-pick`, `gx-plink-set`, `gx-plink-clear`. Settings written: `gxFeeds (not in SYNC_KEYS)`. Stored: `trellis-gx-hidden-cal-v1`. Tests: integrations-extra.smoke.js, wave9-data.smoke.js.
- `js/calendar/two-way-sync.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("calsync")`): Two-way calendar sync with Google or Outlook. ACT: `gx-cal-on`, `gx-cal-provider`, `gx-cal-id`, `gx-cal-inbox`, `gx-cal-import`, `gx-cal-auto`, `gx-cal-proj`, `gx-cal-sync`. Registers: `Hooks: task:saved`. Settings written: `gxCal (not in SYNC_KEYS)`. Strings: `w5d.*`. Tests: features.smoke.js, integrations-extra.smoke.js, wave9-data.smoke.js.
- `js/calendar/week-numbers.js` (lazy, loaded by `js/calendar/calendar.js Lazy.group("calendar")`): Calendar week numbers. ACT: `w7u-wk`. Registers: `AFTER`. Settings written: `calWeekNumbers (not in SYNC_KEYS)`. Tests: wave7-ui.smoke.js.
- `js/calendar/google-calendar.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("calsync")`; `GCalDirect`): Two-way calendar sync with Google Calendar outside claude.ai: the Calendar API v3 transport for `GX.cal.run` (provider `google`), PKCE sign-in on the page (account `gxGoogle`, optionally exchanged and refreshed by the sync server's `POST /v1/oauth/google/token`) or `TrellisPlatform.google` in the apps. ACT: `gx-gcal-signin`, `gx-gcal-signout`, `gx-gcal-via`. Strings: `gx.gc*`. Tests: d-integrations.test.js, d-integrations.smoke.js.
- `js/calendar/year-view.js` (start-up): Calendar Year view (#calendar-year-<date>, tt): twelve months with a dot per busy day; a day opens Day view. ACT: `tt-yday`.
- `lib/ics-expand.js` (lazy, loaded by `js/calendar/subscriptions.js`; `TrellisIcsExpand`): Trellis calendar feeds. Tests: w13-cal.smoke.js, ics-recurrence.test.js.

**Loading.** The calendar page is the Lazy group "calendar" (registered by js/calendar/calendar.js; no switch, `eager: "idle"`): js/calendar/calendar-page.js (the Month / Week / Day / Schedule grids, toolbar, Plan panel, capacity and flow, drag, resize and keys on the time grid, styles), js/calendar/lunar-festivals.js, js/calendar/holidays.js and js/calendar/week-numbers.js (the page's decorations and their Settings sections) and js/calendar/subscriptions-ui.js (the Calendar subscriptions section's list, form and actions; its `Lazy.settings` stub stays in subscriptions.js at its place, with the refresh and cache as `VX._ics`), then js/calendar/external-calendars-ui.js (f-split: the External calendars Settings section, a `Lazy.settings` stub in js/sync/auto-sync.js at its old place, and the project-link picker, whose ACT names are `Lazy.act` stubs in js/calendar/external-calendars.js). js/calendar/external-calendars.js keeps at start-up what every calendar view needs (the `cal:events` / `px:events` filter, chip colours, the toggle bar), the project's linked-event card (an `AFTER` entry, so its order among the AFTER entries is unchanged) and event → task (`Hooks "event:toTask"` and the `act:ev-task` layer stay eager: `window.eventToTask` is public and callers read its result at once, XO-35). What start-up and other pages need stays eager in js/calendar/calendar.js: `calDay` / `calMode` / `calRange` / `CAL_MODES`, `calItems` and `calPlannedBlock` (planner, free time, Today / Upcoming), the mutations (`calMoveBlock`, `calScheduleTask`, `calShiftTask`, `calResizeBlock`; drag to lists), `calWH` / `calAvailMin`, `calCapDepth`, the route, the `tc-mode` / `tc-day` / `tc-nav` handlers (so bookmark-hash.js and view-options.js layer them at start-up), the `AFTER` entry that binds the grid (it calls the page's `calPageAfter` once loaded, keeping its place among the AFTER entries) and two `Lazy.settings` stubs ("w6u-cal", "w7u-wk"; registered at DOMContentLoaded so they stay last in Settings → Calendar; their html is `W6U.calSettingsHTML` / `W7U.wkSettingsHTML`). `BODY.calendar` is a `Lazy.body` stub: a cold start on `#calendar…` or the first open shows "Loading…", loads the group and draws again; the page's `body:calendar` layers (year mode) run only once it is there. Subscriptions, feeds, the event lines (`calEventsDayHTML`), `W7Lunar` and holiday rules (`OrgX`) stay at start-up. `W7U` is made by js/tasks/task-names-in-views.js. Tests: app/test/calendar-lazy.smoke.js (DCAL-xx).

**Loading.** Two-way calendar sync (js/integrations/sources-cal.js, the engine that left js/integrations/sources.js, then js/calendar/google-calendar.js and js/calendar/two-way-sync.js) is the Lazy group "calsync" (registered by js/sync/auto-sync.js; Features → Two-way calendar sync, `featCalSync`, on by default): `eagerWhen` loads it at start-up once sync is switched on (settings `gxCal.on`), so its task:saved hook and 15-minute run work from boot; otherwise its Settings section loads it. The Pipes `gcal:raw` filter that keeps its own events out of the Google Calendar overlay stays at start-up in js/sync/auto-sync.js.

**See also:** [Date and time representation](#date-and-time-representation) (section 3); [Native shells: server and desktop features (W13D)](#native-shells-server-and-desktop-features-w13d) (platform: the device calendar).

#### Holidays and lunar dates

*From the old contract, "Wave 6 UI (wave6-ui.js, prefix w6u)":*

New settings (synced with the rest of `S.settings`):
```
settings.calHolidays: false         // hide public holidays in calendar views (default shown; names from OrgX.COUNTRIES rules + settings.holidayDates)
settings.calLunar: true             // show Chinese lunisolar dates (Intl "zh-u-ca-chinese") in calendar views (default off)
```

#### Calendar subscriptions and feeds

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- `window.icsFetchText(url, feed)`: browser fetch → Tauri `fetch_ics` → the user's sync server `GET /v1/fetch-ics`
  (`W6D.icsVia[feedId]` = "browser" | "desktop" | "server"). js/calendar/subscriptions.js uses it for iCal subscriptions.
  The answer is checked at the [inbound boundary](#inbound-boundary) (`icsFetchChecked`: text, no NUL, size capped; a refused
  feed throws with `w6d.icsRefused`; a server error body is read with `TrellisInbound.json`).

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
settings.w9dCalHide: {feedId: true}   // subscribed calendars left out of Today / Upcoming (still in Calendar)
```

*From the old contract, "Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)":*

Files: js/tasks/link-titles.js (start-up, small: `W13C`; was wave13-cal.js), the lazy modules merged into `W13CM` (was wave13-cal-more.js, loaded on first use: js/tasks/link-titles-fetch.js, js/io/outlook-tasks.js, js/sync/dropbox-files.js, js/ai/stt-offline.js), js/ai/stt-local.js
(`TrellisSttLocal`, on first use), lib/ics-expand.js (`TrellisIcsExpand`, on first use; also `module.exports`). Strings `w13c.*`.
Tests: test/ics-recurrence.test.js (W13I-xx), test/outlook-tasks-import.test.js (W13M-xx), test/w13-cal.smoke.js (W13C-xx).
Start-up weight: wave C adds one script line and pays it back by loading the feed expander and the template gallery data
(js/tasks/template-gallery-data.js, called through `W10A.setGallery`) on first use.

- **Offline speech engine (wave H).** The built-in engine is js/ai/stt-whisper-worker.js, a module worker started from the
  app's address (a blob worker would inherit the page's CSP, which blocks WebAssembly compilation), with the whisper.cpp
  runtime from vendor/ (`whisper-node.js`, `whisper-node.wasm`; pinned by SHA-384 in `TrellisSttLocal.BUILTIN` and in
  scripts/build-web.js; not precached, fetched on the first model download and kept in Cache Storage `trellis-stt-v1` under
  `builtin/<name>`). Models are never shipped: Settings → Voice capture → "Model address" points at a folder with a
  `manifest.json` (`{models: {tiny|base: {url, sha256, bytes?, language?: "en"|"multi"}}}`, URLs relative to it, `runtime` absent or
  `"builtin"`), or, left empty, at the sync server's `/v1/models` (its token is sent to that server only). Every file is
  checked against its sha256 before it is cached; a mismatch caches nothing. `TrellisSttLocal.transcribe(blob, {model, lang,
  signal, onProgress})` reports `done` 0…1 and rejects with `AbortError` "Transcription cancelled." when the signal fires (the
  worker is terminated). Ramble shows the progress and a Cancel button (`sttTxCancel`) in `[data-w13c-tx]`. In the phone app
  js/ai/stt-native.js adds the on-device engine (`device`; offered only when the plugin answers `{available, onDevice}`).
  Settings and Ramble say the audio never leaves the device (`w13c.sttPrivate`). Features → AI off: none of these files load and
  nothing downloads. A page opened from file:// can't use the built-in engine (`w13c.sttHttp`).

- **Calendar feeds (N2).** `VX.parseICS(text)` → master events (array) with `.overrides` `{uid: [event]}` and `.warnings`
  (`"rrule"` per unreadable rule); `VX.expandICS(events, lo, hi, source, feedId, overrides?)` → the same instance shape as
  before. Both come from lib/ics-expand.js once loaded (`VX.icsReady()` loads it; before that they return `[]` and the
  calendar redraws when it arrives; `VX.addFeedText` keeps the text until then). Rules: DAILY / WEEKLY / MONTHLY / YEARLY,
  INTERVAL, COUNT (counted from DTSTART, which is always instance 1), UNTIL, BYDAY (ordinals in MONTHLY / YEARLY; within
  the month when BYMONTH is set), BYMONTHDAY (negative from the end), BYMONTH, BYSETPOS, WKST (default Monday); EXDATE on
  date and time for timed events; RDATE; RECURRENCE-ID overrides (move, retitle, `STATUS:CANCELLED` removes), wherever the
  original and the replacement fall relative to the window. Other FREQs and BYHOUR / BYMINUTE / BYSECOND / BYWEEKNO /
  BYYEARDAY count as unreadable: DTSTART only, and the feed shows "N repeat rules could not be read". TZID values keep their
  wall-clock time. All-day DTEND is exclusive. Bounds: 5,000 instances per event per call, 20,000 loop steps per event
  (a rule without COUNT jumps straight to the window). VALARM and other parts inside a VEVENT are skipped.
  Cache `localStorage["trellis-vx-ics-v1"][feedId] = {v: 2, fetchedAt, events, overrides, warn, error}`; an entry without
  `v: 2` is fetched again at the next refresh (per device).

*From the old contract, "Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (wave13-e.js W13E; prefix w13e, strings w13e.*)":*

- **Calendar "Starts" (E1, G2).** A chip beside "Completed" (`data-act="tc-starts"`, `aria-pressed`). Per device:
  `lpGet("calStarts") === false` is off (unset is on; never synced). Off: `calItems` pushes no date-only `start` items (also not
  for future repeats), so month, week, day, agenda (schedule) and the year view show due dates, planned days, timed blocks (a
  timed start stays a block) and calendar feeds only; a task whose start and due share a day shows once, for its due.

#### Calendar systems

*From the old contract, "Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*)":*

- **Calendar system** (Settings → General, beside Date format): `S.settings.calendarSystem`, an Intl calendar id (`persian`,
  `islamic-umalqura`, `islamic-civil`, `hebrew`, `buddhist`, `japanese`, `indian`, `chinese`; unset or `gregory` = Gregorian).
  Synced, settings group **appearance** (lib/sync-merge.js SYNC_KEYS / SYNC_GROUPS); older clients ignore it. Only systems the
  browser's `Intl.DateTimeFormat` accepts are offered. Display only: `fmtDateCal(ymd, intlOptions?)` (core.js) formats the
  non-relative branch of `fmtDate` / `fmtWhen` and the calendar's headers (`calLong`, month title = the calendar's months the
  Gregorian month spans); with Date format dmy / mdy / dmon the preset uses that calendar's day, month and year; `iso` stays
  Gregorian. Today / Tomorrow / weekday names win as before. Stored dates, typed dates, pickers, CSV / JSON / iCalendar /
  Markdown exports stay ISO Gregorian.

*From the old contract, "Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)":*

- **Calendar system (A35).** `calLong(ymd, intlOptions)` (core.js; was js/calendar/calendar.js) = `fmtDateCal(ymd, o)` or the Gregorian
  `toLocaleDateString(undefined, o)`; used by the calendar headers, Today / Upcoming / Forecast subtitles, My Day's subtitle,
  "Created" in the editor and the weekly review's "Since". `fmtExact` (hover titles) uses `fmtDateCal` (with a Date format: the
  Gregorian weekday + the preset on that calendar's numbers; ISO stays Gregorian). Group by completion: months of that calendar
  (key from the month's first day). Gregorian output unchanged.

<a id="feature-review"></a>

### 6.7 review: GTD flows: Clarify, Weekly / Daily Review, Mind Sweep, next-action prompts (and the Settings modal frame in flows.js)

Folder `app/js/review` ([code map](../docs/CODEMAP.md#area-review)). The guided GTD processes.

The guided GTD flows: Clarify, Weekly / Daily Review (with the optional Contexts step), Mind Sweep, the next-action prompt, and the Settings modal frame in js/review/flows.js.

**At a glance** (`node scripts/contract-check.js --glance review` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/review/flows.js` (start-up; `Flows`): Trellis UI flows, the start-up core. ACT: `fl-change`, `form:fl`, `fl`, `settings`, `examples`. Registers: `ROUTES ×3`, `Layer points: body:contexts`. Settings written: `areas`, `contexts`, `people`, `pomo (not in SYNC_KEYS)`, `quickAddModeChosen (not in SYNC_KEYS)`, `tagColors`, `trashDaysSet (not in SYNC_KEYS)`. Strings: `cho.*`, `diag.*`, `nav.*`, `pomo.*`, `review.*`, `settings.*`, `shell.*`, `w13e.*`. Routes: `review`, `daily`, `review-home`, `people`, `contexts`. Tests: ai-writer.smoke.js, features.smoke.js, ui-flows.smoke.js, w13-wave-e.smoke.js, wave5-data.smoke.js, wave9-ai.smoke.js.
- `js/settings/settings-page.js` (lazy, loaded by `js/review/flows.js Lazy.group("settingspage")`): The Settings page, prefix fl: `BODY.settings` (the category list and the open category's sections), the built-in sections, the targeted redraws (`Hooks: body:draw`), the redraw guards (`Hooks: body:guard ×3`, `AFTER_LAST ×2`), `Flows.refreshSettings` (what `window.refreshSettings` runs) and `Flows.redraws`, data-do `set`, `set-btn`, `pomo`, `gcal-sync`. ACT: `tab-slot`, `nav-hide`, `about-update`. Stored: `layout navHidden`, `layout tabSlot`. Tests: settings-redraw.smoke.js, features.smoke.js. Custom priority levels (GAPS-INDUSTRY row T42): the setting `priorityStyle` takes a fourth value, "custom", and the new setting `prioNames` (a list: index 0 is no priority, then 2 to 5 level names) holds the names; `prioNames()`, `prioLabel` and `prioChoices` in js/core/core.js read it; the editor is `.fl-prio-names` (ACT `prio-levels`, `prio-name`; strings `settings.prioCustom`, `settings.prioLevels`, `settings.prioLevel`). Test: `test/industry-gaps.smoke.js` IG-42b.
- `js/review/reflection-card.js` (start-up): The weekly review's reflection card. ACT: `fx-card-style`, `rv-share-card`. Registers: `AFTER`. Stored: `layout cardStyle`. Tests: fixes-ui.smoke.js.
- `js/review/next-action-fed.js` (start-up; `W6D`): No "What's the next action?" prompt for projects an integration keeps in step, and "What's the next action?" only in context (napInContext, folded in from the former next-action-context script) (W6D. Registers: `NEXT_ACTION_SKIP`. Stored: `localStorage w6d-`. Tests: extension-order.smoke.js*, globals.smoke.js*, office-export.smoke.js*, wave5-big.smoke.js*, wave6-data.smoke.js.
- `js/review/clarify.js` (lazy, loaded by `js/review/flows.js Lazy.group("clarify")`): Clarify (process inbox), prefix fl, data-do cl-*. ACT: `process`. Tests: features.smoke.js.
- `js/review/review-wizard.js` (lazy, loaded by `js/review/flows.js Lazy.group("review")`): Weekly and Daily Review, prefix fl, data-do rv-*, dv-*, rh-*, wf-*, sd-*. Registers: `BODY`. Settings written: `lastDailyReview (not in SYNC_KEYS)`, `lastReview (not in SYNC_KEYS)`, `reviewNotes (not in SYNC_KEYS)`, `reviewState (not in SYNC_KEYS)`. Strings: `nav.*`, `review.*`. Tests: features.smoke.js.
- `js/review/mind-sweep.js` (lazy, loaded by `js/review/flows.js Lazy.group("sweep")`): Mind Sweep and Paste list (brain dump), prefix fl, data-do sweep-*, bd-*. ACT: `mindsweep`, `braindump`. Tests: features.smoke.js.
- `js/review/flows-data.js` (lazy, loaded by `js/review/flows.js Lazy.group("flowsdata")`): Settings → Data's export, restore and import plans, prefix fl. Settings written: `areas`. Stored: `meta tombstones`. Strings: `plx.*`, `w11x.*`. Tests: features.smoke.js.
- `js/review/agenda-core.js` (lazy, loaded by `js/review/flows.js Lazy.group("agendas")`; `AgendaCore`): Agendas, the pure part: templates, capture rules, Finish meeting's roll-over, the published Markdown, transcript parsing and the checks on drafted minutes. Strings: `agd.*`. Tests: agenda-core.test.js, agendas.smoke.js.
- `js/review/agendas.js` (lazy, loaded by `js/review/flows.js Lazy.group("agendas")`; `Agendas`): Agendas: the agenda builder with templates and optional AI minutes, prefix agd, data-do agd-*. Registers: `BODY.agenda`, `AFTER`, `DRAWER_SECTIONS`, `DRAWER_AFTER`, `TASK_MENU`, `DocsPublish.kinds.agenda`. Settings written: `agendaTemplates`, `agendas`, `people`. Strings: `agd.*`. Tests: agendas.smoke.js, agenda-core.test.js.
- `js/security/host-lock.js` (lazy, loaded by `js/review/flows.js Lazy.group("hostlock")`, at start while `settings.hostLock` is on; `HostLock`): the optional list of the only hosts this page may contact. It adds a second content policy; `HostLock.check(url)` is the same rule for the phone app's requests (`js/platform/platform.js http()`). Settings `hostLock`, `hostList` stay on this device. ACT `hl-on hl-add hl-del hl-allow hl-reload`.
- `js/review/cue-card.js` (lazy, loaded by `js/review/flows.js Lazy.group("cues")`; `CueCard`): One small card at a time at the top right, right after the skip link in the page. `show({id, title, body, say, pic, tone, onClose})`, `close(id)`. ACT cue-close. Strings: `cue.*`. Emptied by the app lock (js/security/applock.js `CONTAINERS`).
- `js/review/checkin-core.js` (lazy, loaded by `js/review/flows.js Lazy.group("checkins")`; `CheckinCore`): The rules of check-ins: which question is worth asking now, how often, and the tasks most like a text. Tests: checkin-core.test.js.
- `js/review/checkins.js` (lazy, loaded by `js/review/flows.js Lazy.group("checkins")`; `Checkins`): Check-ins inside Trellis and the Settings section, prefix ckn, ACT ckn-*, form:ckn-done, form:ckn-plan. Settings written: `checkinMode`, `checkins`, `rewardMode`, `coach.log`. Strings: `ckn.*`. Tests: checkins.smoke.js.
- `js/review/checkin-desktop.js` (lazy, loaded by `js/review/flows.js Lazy.group("checkins")`; `CheckinDesktop`): Check-ins for work outside Trellis (desktop app), ACT ckw-*. Settings written: `checkins.desk`. Strings: `ckw.*`. Tests: checkin-desktop.smoke.js.
- `js/review/rewards-core.js` (lazy, loaded by `js/review/flows.js Lazy.group("rewards")`; `RewardsCore`): The rules of rewards: what counts, points, plants, hidden rewards, and taking back. Tests: rewards-core.test.js.
- `js/review/rewards.js` (lazy, loaded by `js/review/flows.js Lazy.group("rewards")`): The Garden page and the reward cards, prefix rwd, ACT rwd-*, form:rwd-treat. Registers: `BODY.rewards`. Settings written: `rewards`, `rewardMode`. Strings: `rwd.*`. Tests: rewards.smoke.js.
- `js/review/coach-core.js` (lazy, loaded by `js/review/flows.js Lazy.group("coach")`; `CoachCore`): The coach's pure rules: the one task to do now and why, stuck tasks, if-then plans, day plans and their capacity check, importance and urgency, the vital few, which tasks suit an AI assistant, estimates against tracked time, observations, the method quiz. Tests: coach-core.test.js, coach.smoke.js.
- `js/review/coach.js` (lazy, loaded by `js/review/flows.js Lazy.group("coach")`): The Coach page, prefix coach, ACT coach-* and form:coach-*. Registers: `BODY.coach`, `Layers "body:focus"`. Settings written: `coach`, `coachMode`, `counters`, `tagColors`. Strings: `coach.*`. Tests: coach.smoke.js.
- `js/review/contexts-step.js` (lazy, loaded by `js/core/ui-base.js`; `ContextsStep`): Weekly review: the optional Contexts step (ContextsStep, merged into W13E; strings w13e.*). Lazy: js/core/ui-base.js w13eh("ctxStep"). S.settings.reviewContexts adds … ACT: `w13e`. Strings: `afp.*`, `filters.*`, `ix.*`, `nav.*`, `review.*`, `w13e.*`. Tests: codemap.test.js, w13-wave-e.smoke.js.

**Loading.** js/review/flows.js stays at start-up: the Settings route, its categories (`SETTINGS_CATEGORY_OF`, `openSettingsAt`) and
`window.refreshSettings` (a relay that does nothing until the page has loaded), the next-action prompt, People, Contexts & Tags (`BODY.contexts`,
which js/views/view-options.js layers), the Examples loader (the sandbox runs it synchronously), the routes, the `fl` /
`fl-change` / `form:fl` dispatch and the global const `Flows` (the helpers the group files share). The big flows are Lazy
groups of it (section 5 "Lazy groups"; core features, so no Features switch: always on, loaded on first use and prefetched
when the browser is idle): "clarify" (js/review/clarify.js: Clarify (process inbox)), "review" (js/review/review-wizard.js: the Weekly and Daily Review wizards and the review overview (`review-home`)), "sweep" (js/review/mind-sweep.js: Mind Sweep and Paste list), "flowsdata" (js/review/flows-data.js: Settings → Data's export, restore and import plans), "settingspage" (js/settings/settings-page.js: the Settings page itself, out of start-up; its BODY stub loads it when a Settings route opens, and settings search (the page and Ctrl+K), Export / Import settings (its preview reads the page's labels), `openSettingsAt` and its `data-do` names load it first). Their `ACT` and `BODY` entries
are `Lazy.act` / `Lazy.body` stubs, and a `data-do` button of a group that isn't loaded yet loads it, then runs
(`run()` in js/review/flows.js); Weekly Review and Mind Sweep start Clarify through `Flows.startClarify`. A smoke suite that
calls into a group's code right after start-up first runs `Lazy.load("<group>")`.

**See also:** [Settings added by the bench-gap work](#settings-added-by-the-bench-gap-work) (section 3: review interval, `autoCompleteParent`).

#### Check-ins and rewards

Two switches, both off by default, per device and not in `SYNC_KEYS`: `settings.checkinMode` and `settings.rewardMode`
(tests CKC-xx, CKS-xx, CKW-xx, RWC-xx, RWS-xx; the evidence: docs/MOTIVATION.md).

- `settings.checkins = {pace: "calm"|"normal"|"often", off: {kind: 1}, hide: {kind or "kind:id": ms}, no: {kind: n}, last: ms,
  day: {day, n}, from, to, desk: {mail, docs, calls, now}}`. `CheckinCore.next(s)` → the one question to ask, or null. Kinds:
  steps, timer, meeting, back, revisit, writing, evening, stale. Device preference `ckSeen`: the time of the last activity.
- Desktop: commands `activity_support` → `"ok"|"permission"|"wayland"|"none"`, `activity_start {kinds}` (asks the person the
  first time; rejects with `"denied"`), `activity_stop` (also forgets the consent). Event `trellis://activity` `{kind: "mail"|
  "docs"|"calls", title, reply, mins}` to the main window. `desktop.json` `activityKinds`: what was allowed.
- `settings.rewards`: see the header of js/review/rewards-core.js. A completion counts through `task:complete` /
  `task:completed`; `task:saved` with the task open again takes back what it gave.

#### Coach

Help with doing the work, not only with sorting it (js/review/coach-core.js, js/review/coach.js; the Lazy group "coach" of
js/review/flows.js; tests test/coach.smoke.js COS-xx, test/coach-core.test.js COA-xx). Rule-based and local: it reads the
tasks on the device, sends nothing and needs no AI provider.

- Coaching mode is `settings.coachMode`, off by default and not in `SYNC_KEYS` (a choice per device). Off: the Coach page
  shows the switch and the methods as reading matter; nothing is suggested anywhere. On: the page shows its cards and the
  `body:focus` layer puts the "Do this now" card above the Focus page (not while a work session runs), with Turn off on it.
- Data: `settings.coach = {sorted: {taskId: day}, hide: {observationId: day}, hours, shape, method, planned, closed,
  energy, snooze: {nudgeId: ms}, body, asked: {taskId: day}, cap, wip, slack, clear: {taskId: 1}, nochase: {taskId: 1},
  seen: {taskId: day}, log: [{at, tech, id}]}`, not in
  `SYNC_KEYS`; `CoachCore.tidy` drops entries of closed tasks and past days at every write. Everything else it writes is
  ordinary task data (the tags `urgent` and `important` that the Eisenhower board preset reads, `myDay`, `focused`,
  `planned`, `steps`, `notes`, `status`) and habit counters (`settings.counters`), so it syncs like any other edit.
- Do this now (`CoachCore.whatNow`): the heaviest ready task by `weight` (overdue, due soon, important, priority, put off
  often, in Today's Focus) with its reasons. Start for 5 minutes starts the focus timer (`POMO`, a five-minute countdown)
  on it; Something else skips it for the visit; I'm stuck on this opens Unstick.
- One suggestion (`CoachCore.observations`): plain statements with their numbers, heaviest first, one shown; Not now hides
  one for seven days. No observation counts streaks or missed days.
- Sessions (`S.ui.coach.s`): Unstick a task (a reason from `REASONS`, then a first step at the head of `steps`, "Done
  means" and an if-then line appended to `notes`, or Waiting For / Someday / archive with Undo); Build a habit (a `click`
  counter titled "After I <cue>, I will <small action>", `trackStreaks` false unless ticked); Plan the day (`propose` for
  the shapes 1-3-5, six in order, frog and two; `capacity` against `coach.hours`, multiplied by `calibration().ratio` once
  five finished tasks have an estimate and tracked time; applying sets `myDay` and fills Today's Focus up to its limit);
  Hand to AI (`aiFit` sorts ready tasks by the English words of their titles into a draft to check, a part to prepare
  and work for a person; Copy a prompt puts `aiPrompt` on the clipboard and sends nothing); Sort by importance
  (importance is asked first; an overdue or soon-due date answers urgency); The vital few (`vitalQuota`: a fifth, at most
  ten); Quick wins (estimate of five minutes or less).
- Decide on neglected tasks (`CoachCore.neglected`: active, not waiting, not focused, untouched for 30 days, not in
  `coach.asked` within 30 days; observation `neglected` from three): five questions in the order of `ASK_STEPS` (needed,
  cost, when, who, next). `askState(answers)` says what the answers allow: archive (not needed, or nothing happens
  without it), someone else's (a hand-off, which is the same as delegating: the whole task is transferred; it adds
  "Hand off to <who>: <title>" and archives the task), Waiting For (a task that stays mine while someone owes me
  input: status `waiting` with `assignee` and a note, offered at the next-action step), a next action
  (the head of `steps`), and Someday only for a task that is wanted, has no deadline and that nothing depends on. No
  bulk move exists on purpose.
- Keeping the list short and startable. `vague(title, english)` ("short": one word; "noVerb": two English words not
  starting with a verb of `VERBS`) and `vagueTasks` (not Inbox, not waiting, not in `coach.clear`); session `sharpen`
  renames or writes `coach.clear[taskId]`. `started(tasks, begun)` (some steps done and some not, or focus time in
  the last 14 days) against `wipLimit(co)` (`coach.wip`, 3 when unset, 0 off): observation `wip`, session `finish`,
  and `whatNow(…, begun, limit)` offers a started task first (reason `finish`). `capacity(…, fill)` with `SLACK` (0.7)
  unless `coach.slack === false`. `coach.cap`: observation `overCap`, and a `task:save` hook shows one reminder when a
  task just created by the person takes the list over it (at most one in ten minutes; nothing is blocked).
  `noFollowUp` (waiting, no `reviewAt`, not in `coach.nochase`): observation `noChase`, session `chase` sets
  `reviewAt`. `somedayDue` (someday, untouched 90 days, not in `coach.seen` within 90 days): observation `someday`,
  session `someday` (keep writes `coach.seen[taskId] = day`, start sets status `next`, let go archives).
- What works for this person. `coach.log = [{at, tech, id}]` (`logUse`, newest 300; `TECH`: five, ifThen, woop, next,
  plan, each with the days a task has to get done). `evidence(log, tasksById, now)` gives used, judged, done and a
  rate from five judged uses; `outcomes(tasks, log, today, now)` gives open, added, finished, net, oldest, planned and
  planDone. Both are shown in "What your history says". Per device, like the rest of `coach`.
- Nudges (`CoachCore.nudges`, shown with the observations and as one line on the Focus card): `late`, `break` (a
  `focusRun` of fifty minutes in `metrics[today].focusSessions`), `planDone`, `close`, `lapse`, `lowEnergy`, `progress`,
  `energy`, `freshStart`. Later / Not now writes `coach.snooze[id]` (`snoozeUntil`); `coach.body === false` drops the
  ones about the body. `coach.energy = {day, level}` is today's answer to the energy question and `whatNow` follows it
  (low: a task of half an hour or less; high: the one put off most).
- More sessions: Picture it, then plan (`woop`: outcome, obstacle, if-then plan appended to `notes`), One-minute reset
  (`breath`: in for 4, out for 6, six times, then moving), Close the day (`dayState`: done today, still open from
  today's plan with Tomorrow / Off the plan, tomorrow's first task; writes `coach.closed`).
- The methods list labels each method as well studied, some evidence, or tradition; the quiz is `CoachCore.recommend`.
- English strings of lazy code go through `LX`'s plain fallback, which fills `{name}` only: `coach.*` strings use no ICU
  plurals (a one and a many key instead).

#### Agendas

An agenda builder with templates, for "I must raise x with y" (js/review/agenda-core.js, js/review/agendas.js; the Lazy group
"agendas" of js/review/flows.js, no switch, `eager: "idle"`; tests test/agendas.smoke.js AGD-xx, test/agenda-core.test.js AGC-xx).

- Data: `settings.agendas` and `settings.agendaTemplates`, both in lib/sync-merge.js `SYNC_KEYS` (library data in no sync
  group, so always synced to the user's own devices, merged per item id by `updatedAt`; like `people`, never sent into a
  shared space) and refused by the settings file (library data), kept in backups and exports with the rest of the settings.
  The record shapes are in js/review/agenda-core.js's header. An agenda belongs to a person (`kind: "person"`, `personId`:
  a `settings.people` entry, at most one open agenda each), a recurring meeting (`"meeting"`, `tag`: its hyphenated handle,
  unique among open agendas) or a one-off meeting (`"oneoff"`, closed by Finish meeting).
- Capture: an open task with an @context equal to the person's name (lower case, spaces as hyphens, the `person:` filter's
  rule) or the meeting's handle shows on that agenda; nothing is copied and quick add is unchanged. Its per-agenda state
  (discussed, outcome, section) is `marks[taskId]`. "Add to agenda…" (`TASK_MENU`, the drawer's More menu) adds a live
  reference (`items[].task`: the task's current title, status and due date; a click opens it). Talking points are
  `items[].text`; template items are `standing` (kept, emptied, after each meeting).
- Finish meeting (`AgendaCore.finish`): a dated record of every item in `history` (newest first, at most 100), discussed
  items leave (captured tasks are completed or lose the @context, as the dialog chooses), undiscussed ones roll over, a
  repeating agenda's `next` moves past today, a one-off agenda is `closed`.
- Templates: built-ins (`AgendaCore.BUILTINS`, ids `b:…`: 1:1, Team sync, Board meeting, Project review, Simple list) and
  the user's own, edited as an outline (a section per line, "- " before a standing item); Save as template copies an agenda's
  sections and standing items; `cap` is the section captured and referenced items land in.
- Sharing: the agenda page's Share… opens the publish dialog (js/notes/docs-publish.js) for `agenda:<id>`;
  `DocsPublish.kinds.agenda` builds a `page` copy whose Markdown holds sections, talking points with outcomes, referenced
  and captured tasks with their title and status only (no notes, no outcome against a task, no task of a shared space), and
  the latest minutes' summary and action titles and status (the kept transcript only when the agenda's `pubTx` is on; never
  audio). The server renders it with lib/doc-render.js like any published page; auto-update follows task and settings changes.
- Minutes (optional; shown only while Features → AI is on, after the "ai" group loaded): a recording made on the page or an
  audio file is transcribed by `AFA.transcribe` (the offline engine or `TrellisSttEngines` entry when chosen in Settings → AI →
  Voice capture, else the provider's speech to text); a .vtt / .srt / .txt transcript from a meeting service is parsed by
  `AgendaCore.parseTranscript` without AI. Draft minutes calls `AFA.meetingJSON` (js/ai/ai-writer.js, shared with the
  drawer's Meeting notes) with the agenda as context and checks the answer with `AgendaCore.cleanMinutes` (unknown item keys,
  wrong types and empty entries dropped, texts cleaned and capped, at most 20 topics and 30 actions). A review form shows
  everything editable; only Apply changes data: outcomes and discussed boxes, new topics as talking points, actions as
  tasks (owner me) or waiting-fors (`assignee` = the owner, also referenced on that person's open agenda), and
  `agendas[].minutes` (moved into the record by Finish meeting). The page names the provider audio and text go to; the audio
  is dropped after transcription unless "Keep the recording" (default from Voice capture's keep setting) saves it as a file;
  the transcript is kept only when asked.

#### Next-action prompt

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- `nextActionPrompt` is skipped for projects fed by a live integration (`W6D.fedByIntegration`: task-source project name,
  `gxCalSync`, calendar `importProjectId`, or any task with `ext.source` / `ext.syncedAt` / `gxCal` / `obsVault` / Jira).

#### Contexts step and Wave 13 E loader

*From the old contract, "Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (wave13-e.js W13E; prefix w13e, strings w13e.*)":*

Clean-room build from the behaviour spec (no Mindwtr code read). js/review/contexts-step.js and js/sync/move-guard.js (was wave13-e.js; both merge into `W13E`) load on first use: js/core/ui-base.js keeps `W13E`
(null until loaded), `lzJS(name)` (the loader W13B now shares), `w13e(fn, …)` (→ Promise of `W13E[fn](…)`) and `w13eh(fn, …)`
(its HTML, or "" and one redraw when it arrives). API: `W13E = {ctxStep(), ctxGroups(), moveGuard(to), missingFor(to), W}`.

- **Contexts step (E2, G3).** `S.settings.reviewContexts` (bool, unset = off), synced: lib/sync-merge.js SYNC_KEYS and the
  optional **gtd** group (so it travels only between devices with that group on; older clients ignore it). Switch: Settings →
  Focus (beside "Include the Focus step in Daily Review") and the review overview (`review-home`). On: `STEPS.weekly` (js/review/flows.js)
  inserts step id `contexts` after `waiting` and before `projects` (texts `i7.rv.weekly.contexts.*`; skipped, like other empty
  steps, when no open next action has a context). Off: the step list is the old array itself. Body `W13E.ctxStep()`: contexts in
  the Contexts page order (`allContexts()`), each with its open next actions (`status: "next"`, exact context); a context with
  none is listed (collapsed, 0) only when it is in `S.settings.contexts` and not one of core.js's six seeded defaults. Rows are
  `rowHTML` (complete, open, ⋯ menu) plus Move to… (`c:<context>` replaces the task's contexts, `p:<project id>` files it into
  an active project), Someday and Trash (`ACT.w13e`, `data-op`). "Looks good" collapses a context until the review restarts
  (memory only, keyed by `reviewState.weekly.started`).

- Start-up weight: the module, the dialog and the step body load on first use; the start-up stubs and 12 strings are paid back
  by moving js/core/store.js's header comment to "Module notes kept out of start-up files" below.
Tests: test/w13-wave-e.smoke.js (W13E-00…06; the Dropbox fake answers `/2/auth/token/revoke`, like test/w13-cal.smoke.js now).

<a id="feature-notes"></a>

### 6.8 notes: Block editor, document pages, slip box (Zettelkasten), search, citations, docs features, office export

Folder `app/js/notes` ([code map](../docs/CODEMAP.md#area-notes)). Long-form text: the AppFlowy / AFFiNE / Obsidian-style surfaces.

Long-form text: the block editor (`AFE`), document pages and the page tree (`AFP`, the pages collection `W9P`), the slip box (`ZK`), search and citations, note templates and daily notes, the docs features (history, publishing, comments, embeds, views, collections and folders) and office exports.

**At a glance** (`node scripts/contract-check.js --glance notes` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/notes/editor-core.js` (start-up; `AFE`, `W9UTable`): Trellis block editor for notes and pages, the start-up part: the block parser and renderer, the editor DOM → Markdown writer, the Markdown preview layer, the registries other files extend at start-up and the drawer and block-link hooks. Registers: `AFTER`, `DRAWER_BEFORE`, `DRAWER_AFTER`, `MD_LAYERS`, `TYPING_TARGETS`, `Lazy.group "editor"`. Strings: `afe.*`, `om.*`, `w12u.*`. Tests: block-editor.smoke.js, page-tree.smoke.js, docs-editor.smoke.js, docs-embeds.smoke.js, globals.smoke.js*, r10.smoke.js*, redteam-client3.smoke.js, ui-extra.smoke.js, wave10-ai.smoke.js, wave10-ui.smoke.js, wave11-notes.smoke.js, wave12-ui.smoke.js*, wave9-ui.smoke.js*.
- `js/notes/editor.js` (lazy, loaded by `js/notes/editor-core.js Lazy.group("editor")`, always on: on first use or when the browser is idle; adds `AFE.mount` and the other editing calls): the block editor's editing part (typing, menus, find and replace, undo, paste, the drawer's rich notes). Strings: `afe.*`. Tests: block-editor.smoke.js, page-tree.smoke.js, docs-editor.smoke.js, docs-embeds.smoke.js, globals.smoke.js*, r10.smoke.js*, redteam-client3.smoke.js, ui-extra.smoke.js, wave10-ai.smoke.js, wave10-ui.smoke.js, wave11-notes.smoke.js, wave12-ui.smoke.js*, wave9-ui.smoke.js*., features.smoke.js.
- `js/notes/mermaid-render.js` (lazy, loaded by `js/notes/editor-core.js` renderMermaid on the first diagram; adds `AFE.mermaidRun`, `AFE.mermaidClean`, `AFE.mermaidSize`, `AFE.mermaidTooBig`): Mermaid diagrams: loads the pinned library (vendor/ first, then its CDN file with SRI), initialises it strict with HTML labels off and the security settings locked, defers over-limit diagrams behind "Render anyway", renders one at a time as they scroll into view, and sanitises the returned SVG before inserting it. Tests: client-trust.smoke.js, block-editor.smoke.js, redteam-client3.smoke.js.
- `js/notes/pages.js` (start-up; `AppflowyPages`): AppFlowy parity, package B. ACT: `afp-go`, `afp-task-page`, `afp-tfav`, `afp-open-hit`, `afp-exp-md`, `afp-exp-zip`, `afp-print`. Registers: `ROUTES`, `AFTER ×2`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `SWEEP_HOOKS`, `SIDE_AFTER`, `MD_LAYERS`, `BODY ×3`, `Hooks: linkpicker:open`, `Layers: act:w7d-uns-use, act:lp-pick, body:search, body:trash`, `Layer points: body:afp-page, afp:write`, `SETTINGS_CATEGORY_OF: afp-io`. Stored: `layout oxSearchAllWs`, `meta tombstones`, `meta w7dUnsplash`. Strings: `dx.*`. Routes: `pages`, `page-`, `afpcover-<id>`. Tests: ai-writer.smoke.js, page-tree.smoke.js, docs-io.smoke.js, globals.smoke.js*, hooks-pipes.test.js, inbound-coverage.test.js, restore-pages.smoke.js*, track-sync.smoke.js*, ui-layout.smoke.js, wave11-notes.smoke.js, csl-citations.smoke.js.
- `js/notes/pages-view.js` (lazy, loaded by `js/notes/editor-core.js Lazy.group("editor")`): Pages, editing part (prefix afp; the Lazy group "editor" of js/notes/editor-core.js). Tests: test/page-tree.smoke.js (AFP-xx). Split out of js/notes/pages.js for … ACT: `afp-cal`, `afp-new`, `afp-sub`, `afp-fav`, `afp-full`, `afp-lock`, `afp-toc`, `afp-toc-go`, `afp-block-del`, `afp-embed-view`, `afp-restore`, `afp-purge`, `afp-more`, `afp-trash`, `afp-dup`, `afp-move-ws`, `afp-move`, `afp-move-to`, `afp-turn`, `afp-turn-do`, `afp-pick`, `afp-pick-new`, `afp-link`, `afp-view`, `afp-view-own`, `afp-view-add`, `afp-view-new`, `afp-icon`, `afp-icon-set`, `form:afp-icon-own`, `afp-icon-file`, `afp-cover`, `afp-cover-set`, `afp-cover-file`, `afp-cover-pos`, `afp-cover-pos-ok`, `afp-import`, `afp-import-files`. Registers: `Layer points: act:afp-more`. Strings: `xo.*`. Tests: render-safety.smoke.js.
- `js/notes/editor-tables.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`, after js/notes/editor.js): Block editor: pop-ups survive a pending save; tables get column widths and row / column drag (prefix w9u; the cell format `W9UTable` and the `TYPING_TARGETS` entry are in js/notes/editor-core.js). Tests: wave9-ui.smoke.js.
- `js/notes/pages-store.js` (start-up; `W9P`): The pages collection: a write-through cache over the Store, per-block merge stamps, migration of the old pages map (W9P; prefix w9p). Registers: `SWEEP_HOOKS`, `Store.on`, `Store.snapshotHook`, `Layers: act:ox-ws-del`. Settings written: `pages`. Stored: `meta tombstones`. Tests: crdt.test.js*, docs-ai.smoke.js*, docs-comments.smoke.js*, docs-editor.smoke.js*, docs-history.smoke.js*, docs-io.smoke.js*, docs-org.smoke.js*, docs-publish.smoke.js*, edgeless-sync.smoke.js*, edgeless.smoke.js*, globals.smoke.js*, live-edit.smoke.js*, objects.smoke.js*, office-export.smoke.js*, r10.smoke.js*, r2-affine.smoke.js*, r2-anytype.smoke.js*, r2-bugs.smoke.js*, r3-affine.smoke.js*, restore-pages.smoke.js*, spaces-r3.smoke.js*, w13-cal.smoke.js*, wave10-ai.smoke.js*, wave11-notes.smoke.js*, render-safety.smoke.js*, live-upload-switch.smoke.js*, csl-citations.smoke.js*, wave9-pages.smoke.js, wave9-pages.test.js*, zettel.smoke.js*.
- `js/notes/link-previews.js` (start-up): Link preview cards fetched through the sync server (W9P. Tests: wave9-pages.smoke.js.
- `js/notes/mentions-page.js` (start-up): @person mentions: the Mentions page and sidebar entry, `AFA.mentionsIn` / `AFA.allMentions` / `AFA.liveTasks`, and the @ picker in the notes (split out of js/ai/ai-writer.js). ACT: `afa-men`, `afa-mention`. Registers: `ROUTES`, `BODY`, `NAV_EXTRA`. Routes: `mentions`. Tests: ai-writer.smoke.js, wave9-ai.smoke.js, ai-switch.smoke.js.
- `js/notes/mentions.js` (start-up): Mentions: unread state per device, the sidebar count, archive, and a notice when a mention arrives (W9A; prefix w9a, w12u). ACT: `w12u-men-arch`, `w12u-men-unarch`, `w12u-men-archall`, `w9a-men-open`, `w9a-men-all`. Registers: `BODY`. Strings: `afa.*`, `w12u.*`. Tests: wave10-data.smoke.js, wave9-ai.smoke.js.
- `js/notes/zettel.js` (start-up; `ZettelCore`): Trellis Zettelkasten mode. ACT: `zk-set-on`, `zk-set-ws`, `zk-set-ids`, `zk-set-words`. Registers: `ROUTES ×2`, `AFTER`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`, `SIDE_AFTER`, `PALETTE_PROVIDERS`, `Layers: body:afp-page`, `Layer points: zk:index, zk:write, zk:search, zk:importFiles`, `SETTINGS_CATEGORY_OF: zk`. Settings written: `zk`. Stored: `meta deviceName`. Strings: `dx.*`, `zkx.*`. Routes: `zk-graph`, `graph`. Tests: perf-data.js, wave11-notes.smoke.js, csl-citations.smoke.js, zettel.smoke.js, slip-box-extras.smoke.js.
- `js/notes/zettel-settings.js` (lazy, loaded by `js/notes/zettel.js Lazy.group("zk-settings")`): Settings → General → Zettelkasten (prefix zk, part of ZK): the section's HTML. The mode, its switches (ACT zk-set-*) and the slip box stay in js/notes/zettel.js, which shares cfg, OW and extra through Lazy.ctx("zk-settings").
- `js/notes/zettel-views.js` (lazy, loaded by `js/notes/zettel.js Lazy.group("zkview")`): Slip-box views (prefix zk; the Lazy group "zkview" of js/notes/zettel.js). Tests: test/zettel.smoke.js (ZK-xx). Split out of js/notes/zettel.js for the start-up weight: … ACT: `zk-gg-add`, `zk-gg-del`, `zk-gg-q`, `zk-gg-col`, `zk-new`, `zk-open`, `zk-random`, `zk-add`, `zk-type`, `zk-after`, `zk-branch`, `zk-local`, `zk-ftype`, `zk-sort`, `zk-sort-rev`, `zk-omni`, `zk-more`, `zk-ftag`, `zk-skip`, `zk-proc`, `zk-proc-lit`, `zk-proc-del`, `zk-link-mention`, `zk-g-type`, `zk-g-tag`, `zk-g-color`, `zk-g-depth`, `zk-g-orphans`, `zk-g-arrows`, `zk-g-set`, `zk-g-reset`, `zk-g-setopen`, `zk-g-global`, `zk-g-zoom`, `zk-g-fit`, `zk-split`, `zk-merge`, `zk-merge-do`, `zk-link-note`, `zk-link-do`, `zk-task`, `zk-task-do`, `zk-import`, `zk-import-files`, `zk-export`. Registers: `AFTER ×3`, `Layer points: body:zk, act:zk-import, act:zk-import-files`. Strings: `om.*`. Tests: zettel.smoke.js.
- `js/notes/app-link-previews.js` (start-up): PDF embeds by web address and link preview cards in the desktop and mobile apps (W10A. Tests: wave10-ai.smoke.js.
- `js/notes/note-text.js` (start-up; `W11NCore`): Pure note text helpers. Tests: globals.smoke.js*, wave11-notes.smoke.js, note-text.test.js, csl-citations.smoke.js.
- `js/notes/templates-and-daily.js` (start-up; `W11N`): Note templates ({{date}} … {{cursor}}, a default per note type) and daily notes with their day view (W11N. ACT: `w11n-day`, `w11n-day-new`, `w11n-today`, `w11n-cal`. Registers: `ROUTES`, `BODY`. Strings: `afp.*`, `zk.*`. Tests: globals.smoke.js*, objects.smoke.js*, r2-affine.smoke.js*, r2-anytype.smoke.js*, r3-affine.smoke.js*, wave11-notes.smoke.js, note-text.test.js*, render-safety.smoke.js*, csl-citations.smoke.js.
- `js/notes/wikilinks.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`; a page waits for that group): Wiki links in pages: [[ picker, link chips, heading / block links, live ![[embeds]], aliases (W11N; prefix w11n). ACT: `w11n-go`, `w11n-create`, `w11n-alias-del` (`Lazy.act` stubs and the picker's key listener stay at start-up in js/notes/templates-and-daily-ui.js). Strings: `nav.*`. Tests: page-tree.smoke.js, wave11-notes.smoke.js, render-safety.smoke.js, csl-citations.smoke.js, notes-lazy.smoke.js.
- `js/notes/templates-and-daily-ui.js` (start-up): Template and daily-note page chrome, template commands (slash, palette, keys), the Today button and Settings (W11N. ACT: `w11n-tpl-def`, `w11n-starters`, `w11n-tpl-add`, `w11n-tpl-use`, `w11n-tpl-open`, `w11n-tpl-make`, `w11n-starters-m`, `w11n-tpl-ins`, `w11n-set-def`, `w11n-set-fmt`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `SIDE_AFTER`, `PALETTE_PROVIDERS`, `Layers: body:afp-page`, `SETTINGS_CATEGORY_OF: w11n`. Tests: wave11-notes.smoke.js, csl-citations.smoke.js.
- `js/notes/templates-and-daily-ui-section.js` (lazy, loaded by `js/notes/templates-and-daily-ui.js Lazy.group("w11n")`): Settings → Notes → Templates and daily notes: the section's HTML (section w11n), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/notes/templates-and-daily-ui.js, which hands the names it needs over in Lazy.ctx("w11n"). Loads lazily: the Lazy group "w11n" (js/notes/templates-and-daily-ui.js), when Settings first draws the section. Tests: test/wave11-notes.smoke.js (W11N-xx), test/csl-citations.smoke.js.
- `js/notes/search-query.js` (start-up; `W11Query`): Search query language, pure. Tests: globals.smoke.js*, search-citations.smoke.js, search-citations.test.js, csl-citations.smoke.js.
- `js/notes/citations-core.js` (lazy, Lazy group "cite" of `js/notes/search.js`; `W11Bib`): Citations, pure: BibTeX and CSL JSON import, [@key] clusters, author-date and APA formatting (W11Bib; Node tests). Tests: globals.smoke.js*, search-citations.smoke.js, search-citations.test.js, csl-citations.smoke.js, csl-citations.test.js.
- `js/notes/search.js` (start-up; `W11S`): App-wide search (W11S. ACT: `w11s-run`, `w11s-style`. Registers: `ROUTES ×2`, `AFTER`, `SETTINGS_SECTIONS`, `SIDE_AFTER`, `PALETTE_PROVIDERS`, `SEARCH_DIALECTS`, `BODY`, `Layers: body:search, zk:search, body:zk, zk:importFiles, act:zk-import, act:zk-import-files, body:afp-page`. Settings written: `w11sBib`, `w11sSaved`, `w11sStyle`. Stored: `layout oxSearchAllWs`. Strings: `om.*`. Routes: `w11s-bib`. Tests: notes-lazy.smoke.js*, extension-order.smoke.js*, features.smoke.js, globals.smoke.js*, search-citations.smoke.js, csl-citations.smoke.js.
- `js/notes/search-dialogs.js` (lazy, loaded by `js/notes/search.js`): App-wide search dialogs (W11S. ACT: `w11s-save`, `form:w11s-save`, `w11s-pin`, `w11s-del`, `w11s-manage`, `w11s-syntax`.
- `lib/search-rank.js` (lazy, loaded by `js/notes/search.js` on the first search; `TrellisSearchRank`): Relevance ranking of search results, pure (BM25F; "Search and citations", "Ranking"). Tests: search-rank.test.js.
- `js/notes/citations.js` (lazy, Lazy group "cite" of `js/notes/search.js`: idle, at boot once the bibliography has references, on first use; no switch): Citations in notes: literature notes, [@key] chips and references, @ autocomplete, the bibliography page (W11S; prefix w11s). The bibliography model and import, the slip-box import layers, the route, Settings → Citations and the stubs at its old places stay at start-up in js/notes/search.js. ACT: `w11s-refs-insert`, `w11s-refs-copy`, `w11s-refs-export`, `w11s-cite-pop`, `w11s-lit`, `w11s-bibfile`, `w11s-bibpaste`, `w11s-bibdel`. Registers: `BODY`, `ZK.noteMdExt`. Settings written: `w11sBib`. Strings: `w12n.*`, `xo.*`. Tests: search-citations.smoke.js, csl-citations.smoke.js, notes-lazy.smoke.js.
- `lib/docmodel.js` (lazy, Lazy group "office" of `js/notes/docs-io.js`; `TrellisDocModel`): Trellis document model for office exports (CONTRACT.md "Office exports") Tests: globals.smoke.js, odf-sanitiser.test.js, odf.test.js, office-export.smoke.js, ooxml.test.js.
- `lib/odf.js` (lazy, Lazy group "office"; `TrellisOdf`): Trellis OpenDocument writers (CONTRACT.md "Office exports") Tests: globals.smoke.js, odf-sanitiser.test.js, odf.test.js, office-export.smoke.js, ooxml.test.js.
- `lib/ooxml.js` (lazy, Lazy group "office"; `TrellisOoxml`): Trellis Office Open XML writers (CONTRACT.md "Office exports") Tests: globals.smoke.js, office-export.smoke.js, ooxml.test.js.
- `js/notes/csl.js` (lazy, Lazy group "cite" of `js/notes/search.js`; `W12Csl`): A small CSL 1.0 processor, pure. Tests: csl-citations.smoke.js, csl-citations.test.js.
- `js/notes/zettel-tools.js` (start-up; `W12N`, `ZKX`): Slip-box tools, start-up part: W12N (filled by js/notes/zettel-note-tools.js and js/notes/citation-styles.js) with the #tag autocomplete's key listener, and the slip-box extras (ZKX: the Lazy group "zettelkasten", which needs "cite"). Registers: `AFTER`, `SETTINGS_SECTIONS` (zkx-css; w12n-csl through `Lazy.settings("cite")`), `PALETTE_PROVIDERS`, `Layers: edg:embed.html`, `SETTINGS_CATEGORY_OF: zkx-css, w12n-csl`. Stored: `meta zkxFolder`. Strings: `afe.*`, `tw2.*`, `zkx.*`, `w12n.*`. Tests: office-export.smoke.js*, ooxml.test.js*, csl-citations.smoke.js, csl-citations.test.js*, zettel.smoke.js*, slip-box-extras.smoke.js, notes-lazy.smoke.js.
- `js/notes/zettel-note-tools.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`): Slip-box note tools: copy / change note ID, #tag autocomplete, warm-up, note head (source mode, word goal), outline and local graph, footnotes and ```query blocks, large attachments of an import (W12N; prefix w12n). ACT: `w12n-copy-id`, `w12n-copy-link`, `w12n-edit-id`, `form:w12n-id`, `w12n-goal`, `form:w12n-goal`, `w12n-src`, `w12n-jump`, `w12n-fn`. Registers: `AFTER`, `ZK.headExtra`, `ZK.panelTop`, `ZK.panelEnd`. Tests: csl-citations.smoke.js, slip-box-extras.smoke.js, notes-lazy.smoke.js.
- `js/notes/citation-styles.js` (lazy, Lazy group "cite" of `js/notes/search.js`, after js/notes/csl.js; the office and zettelkasten groups need it): Citation styles (CSL files, IEEE and Harvard built in) and export with citations as PDF / DOCX (W12N.citedDoc, docxBytes, exportPdf, exportDocx, cslSettingsHTML). ACT: `w12n-csl-file`, `w12n-csl-del`, `w12n-csl-loc-del`, `w12n-exp-pdf`, `w12n-exp-docx`. Settings written: `w11sStyle`, `w12nCsl (not in SYNC_KEYS)`, `w12nCslLocale (not in SYNC_KEYS)`. Tests: ooxml.test.js, csl-citations.smoke.js, notes-lazy.smoke.js.
- `js/notes/office-export.js` (lazy, Lazy group "office": loaded when idle while Features → Office documents (`featOffice`) is on, and by its first `xo-*` action; `OfficeExport`): Trellis office exports, UI (CONTRACT.md "Office exports". ACT: `xo-export`, `xo-open-page`, `xo-open-task`, `xo-open-project`, `xo-open-view`, `xo-open-tasks`, `xo-cited-odt`. Stored: `layout ioExpDone`. Strings: `afd.*`, `xo.*`. Tests: globals.smoke.js, office-export.smoke.js.
- `lib/doc-render.js` (lazy, loaded by `js/notes/docs-ai.js`, `js/notes/docs-publish.js Lazy.group("publish")`, `js/notes/zettel-more-ui.js`; `TrellisDocRender`): Trellis strict document renderer (docs and sharing wave. Tests: docs-publish.smoke.js, features.smoke.js, globals.smoke.js.
- `js/notes/docs-core.js` (start-up; `DocsCore`): Trellis docs and sharing wave. Stored: `meta deviceName`. Strings: `dx.*`.
- `js/notes/docs-history.js` (start-up; `DocsHistory`): Version history for document pages, start-up part. Registers: `AFTER`, `AFP.moreItems`, `Store.on`. Stored: `IndexedDB trellis-dochist`. Strings: `lzf.*`. Tests: docs-history.smoke.js.
- `js/notes/docs-history-ui.js` (lazy, loaded by `js/notes/docs-history.js Lazy.group("history")`): Version history for document pages, the history browser. ACT: `dxh-open`, `dxh-pick`, `dxh-mode`, `dxh-restore`. Tests: features.smoke.js.
- `js/notes/docs-publish.js` (start-up; `DocsPublish`): Publish to the web and standalone HTML. Registers: `AFTER`, `SWEEP_HOOKS`, `AFP.moreItems`, `Store.on`, `SETTINGS_CATEGORY_OF: dxp-pubs`. Strings: `i7.*`, `lzf.*`, `plx.*`. Tests: collab.smoke.js*, docs-publish.smoke.js, globals.smoke.js, r10.smoke.js, r2-bugs.smoke.js*, spaces-r3.smoke.js.
- `js/notes/docs-publish-ui.js` (lazy, loaded by `js/notes/docs-publish.js Lazy.group("publish")`): Publish to the web, the dialogs. ACT: `dxp-open`, `dxp-mode`, `dxp-publish`, `dxp-update`, `dxp-rotate`, `dxp-unpublish`, `dxp-copy`, `dxp-html`, `dxp-html-page`, `dxp-share-view`, `dxp-load`, `dxp-un-id`, `dxp-pull`. Strings: `afp.*`, `dx.*`. Tests: features.smoke.js, globals.smoke.js.
- `js/notes/docs-comments.js` (start-up; `DocsComments`): Comments on page text, start-up part (DocsComments / DXC. Registers: `AFTER`, `Store.on ×2`. Strings: `lzf.*`. Tests: docs-comments.smoke.js.
- `js/notes/docs-comments-ui.js` (lazy, loaded by `js/notes/docs-comments.js Lazy.group("comments")`): Comments on page text, the UI. ACT: `dxc-start`, `dxc-toggle`, `dxc-close`, `dxc-tab`, `dxc-go`, `dxc-resolve`, `dxc-edit`, `dxc-save`, `dxc-cancel`, `dxc-cancel-new`, `dxc-del`, `form:dxc-new`, `form:dxc-reply`. Tests: features.smoke.js.
- `js/notes/docs-embeds.js` (start-up; `DocsEmbeds`): Embeds, link cards and diagrams; the ```drawing block with `DXE.drawing.parse` / `svg` / `md` (pages draw drawings at once); `DXE.drawing.open(blockEl)` loads js/notes/drawing-editor.js (`lzJS`) and returns a Promise; the editor gets the drawing helpers as `DXE._draw`. ACT: `dxe-kroki`, `form:dxe-embed`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `AFE.registerBlock ×2`, `AFE.registerPreview ×4`, `AFE.registerBlockMenu`, `SETTINGS_CATEGORY_OF: dxe-diagrams`. Tests: docs-embeds.smoke.js.
- `js/notes/drawing-editor.js` (lazy, loaded by `js/notes/docs-embeds.js` `lzJS("notes/drawing-editor")` on the first "Edit drawing": the block's button or the Drawing slash item): the drawing editor (modal canvas: pen, rectangle, ellipse, arrow, text, eraser, colours, undo, clear; Save writes the block back). Exposes `DXE._drawEd.open`. ACT: `dxe-tool`, `dxe-col`, `dxe-undo`, `dxe-clear`, `dxe-save`. Tests: docs-embeds.smoke.js (DXE-04).
- `js/notes/docs-diagrams.js` (lazy, loaded by `js/notes/docs-embeds.js`): Built-in diagram renderers of js/notes/docs-embeds.js.
- `js/notes/docs-editor.js` (start-up; `DocsEditor`): Editor fixes and gaps: links to blocks and pages, property blocks, the Links panel; the block selection's `AFE.registerKey` stub. ACT: `dxk-pagelink`, `dxk-prop-ins`. Registers: `AFTER ×2`, `AFP.moreItems`, `AFP.pageExtras`, `Store.on`, `AFE.registerBlock`, `AFE.registerKey`, `AFE.registerBlockLink`. Strings: `afd.*`, `afe.*`, `afp.*`. Tests: docs-editor.smoke.js.
- `js/notes/docs-blocksel.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`): Block selection in page editors: Esc / arrows / drag from the margin, the selection bar (turn into, colours, align, move, duplicate, delete, to database); Ctrl+Z / Ctrl+Y end the selection and undo in the editor's history (prefix dxk). Tests: docs-editor.smoke.js, notes-lazy.smoke.js (DN-08).
- `js/notes/docs-ai.js` (start-up; `DocsAI`): AI for document pages, start-up part. Registers: `AFTER`, `AFP.moreItems`, `AFE.registerBlockMenu`, `Hooks: settings:saved`. Strings: `lzf.*`. Tests: docs-ai.smoke.js.
- `js/notes/docs-ai-ui.js` (lazy, loaded by `js/notes/docs-ai.js Lazy.group("docsai")`): AI for document pages, the tools. ACT: `dxa-copy`, `dxa-ins`, `dxa-deck`, `dxa-deck-md`, `dxa-slides`, `dxa-slides-board`, `dxa-mind`, `dxa-mind-go`, `dxa-open`, `dxa-close`, `dxa-ctx-del`, `dxa-m-ins`, `dxa-m-copy`, `form:dxa-ask`. Tests: features.smoke.js.
- `js/notes/docs-io.js` (start-up; `DocsIO`): Import and export for pages. ACT: `dxi-copymd`. Registers: `AFP.moreItems`. Tests: docs-io.smoke.js.
- `js/notes/docs-io-readers.js` (lazy, loaded by `js/notes/docs-io.js`): the .docx and .odt readers and the Obsidian vault import (`DXI._r`); `DXI.docxToMd`, `importDocx` and `obsidian` (async, as before) load it on first use.
- `js/notes/link-check.js` (lazy, the Lazy group `linkcheck` declared in `js/notes/docs-io.js`): a page's More → Check web links… (`ACT dxl-open`, `dxl-run`); lists the page's http(s) addresses and asks each one whether it answers (`DocsIO.linkCheck.urlsOf`).
- `js/notes/docs-publish-talk.js` (lazy, loaded by `js/notes/docs-publish.js`; `DocsPublish.talk`): a published view's public layout (table / list / kanban) and visitor votes and comments (project or saved filter `pubView` {layout, votes, comments, approve}, synced with the record, sent as doc.layout / doc.interact), and moderation of visitor comments (server/src/publish.js `/v1/publish/<id>/talk`). ACT: `dxpt-opt`, `dxpt-load`, `dxpt-mod`. Strings `dx.pubt.*`. Tests: server/test/publish.test.js PUB-S08, docs-publish.smoke.js PGS-48.
- `js/notes/pages-extras.js` (lazy; `PagesX`): block selection align and move to another object (docs-editor.js bar), card / embed form switch (docs-views.js), workspace icon / description / homepage (workspaces.js; `settings.workspaces[].icon|desc|home`), Page mode reading flow of a board's own notes in page order (edgeless-note-order.js; note.ph hides one; lib/edgeless-model.js allows `ph`). Registers: `AFTER` (mounts the flow editors). ACT: `pgx-move-to`, `form:pgx-ws`. Tests: PGS-59, PGS-73, PGS-98, PGS-170.
- `js/notes/docs-org.js` (start-up; `DocsOrg`): Organisation of documents, start-up part. ACT: `dxo-tag-add`, `dxo-tag-del`. Registers: `ROUTES`, `AFTER`, `NAV_EXTRA`, `AFP.moreItems`, `Store.on`. Strings: `filters.*`. Routes: `docs`, `folder-`, `doctag-`, `coll-`. Tests: docs-org.smoke.js, io-more.smoke.js*, ui-layout.smoke.js.
- `js/notes/docs-org-ui.js` (lazy, loaded by `js/notes/docs-org.js Lazy.group("docsorg")`): Organisation of documents, the pages. ACT: `dxo-tag-color`, `form:dxo-tag-ren`, `dxo-addtag`, `dxo-save-view`, `form:dxo-save-view`, `dxo-view-apply`, `dxo-view-del`, `dxo-rule`, `dxo-set`, `dxo-view`, `dxo-objview`, `dxo-pick`, `dxo-all`, `dxo-bulk`, `dxo-bulk-coll`, `dxo-bulk-folder`, `dxo-new`, `dxo-rename`, `form:dxo-rename`, `dxo-del`, `dxo-dropm`, `dxo-addm`, `dxo-addm-do`, `dxo-pg-coll`, `dxo-pg-coll-tg`, `form:dxo-pg-newcoll`, `dxo-pg-folder`, `dxo-pg-folder-do`. Registers: `BODY ×3`. Settings written: `docViews (not in SYNC_KEYS)`, `tagColors`. Strings: `common.*`, `drawer.*`, `dx.*`, `i7.*`, `ix.*`, `zk.*`. Tests: features.smoke.js.
- `js/notes/docs-views.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`; fills `DocsViews`): Docs views: peek, synced docs, the linked-doc switch, page info. ACT: `dxr-peek-open`, `dxr-sync`, `dxr-lv-peek`, `dxr-lv`. Registers: `AFTER`. Strings: `afe.*`, `dx.*`, `edg.*`, `i7.*`, `interact.*`, `om.*`. Tests: r2-affine.smoke.js, pages-parity.smoke.js, r10.smoke.js, notes-lazy.smoke.js.
- `js/notes/docs-code-blocks.js` (lazy, Lazy group "editor" of `js/notes/editor-core.js`): Docs code blocks: line-number, wrap and HTML preview toggles (prefix dxr; Settings → Editor stays at start-up in js/notes/docs-png-export.js). ACT: `dxr-code`, `dxr-code-pv`. Registers: `AFTER`. Strings: `afe.*`. Tests: r2-affine.smoke.js, r10-notes.smoke.js, notes-lazy.smoke.js.
- `js/notes/docs-png-export.js` (start-up; `DocsViews`, `DXR`): Docs views, start-up part (the journal header placeholder, Ctrl+click peek, rendered notes with code blocks or embeds load the editor group, Settings → Editor) and More → Export as PNG, the page drawn on a canvas at 2× (prefix dxr). ACT: `dxr-png`, `dxr-set`. Registers: `AFP.moreItems`, `AFP.headExtras`, `AFTER`, `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: dxr-editor`. Strings: `afp.*`, `dx.*`.
- `js/notes/docs-png-export-section.js` (lazy, loaded by `js/notes/docs-png-export.js Lazy.group("dxr-editor")`): Settings → Notes → Editor: the section's HTML (section dxr-editor), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/notes/docs-png-export.js, which hands the names it needs over in Lazy.ctx("dxr-editor"). Loads lazily: the Lazy group "dxr-editor" (js/notes/docs-png-export.js), when Settings first draws the section. Tests: test/r2-affine.smoke.js, test/r3-affine.smoke.js, test/extension-order.smoke.js, test/notes-lazy.smoke.js.
- `js/notes/docs-png-render.js` (lazy, loaded by `js/notes/docs-png-export.js`): the PNG drawing (`DXR.exportPng`, `DXR.lastPng`, `DXR.lastPngOps`); the start-up file keeps the menu item, ACT `dxr-png` and an `exportPng` stub that loads it.
- `js/notes/zettel-folder.js` (lazy, loaded by `js/notes/zettel-more-ui.js`, `js/notes/zettel-tools.js`; `ZKF`): Live folder of Markdown files for the slip box (row 102. Registers: `Store.on`. Stored: `IndexedDB trellis-zkfolder`, `meta zkxFolder`. Tests: slip-box-extras.smoke.js.
- `js/notes/zettel-more-ui.js` (lazy, loaded by `js/notes/zettel-tools.js`): Slip-box extras, loaded on first use by js/notes/zettel-tools.js (ZKX.M. ACT: `zkx-prop`, `zkx-pdel`, `zkx-padd`, `form:zkx-padd`, `zkx-pdef`, `zkx-base`, `zkx-basec`, `zkx-reg`, `zkx-goal`, `zkx-ssort`, `zkx-hist`, `zkx-xh`, `zkx-focus`, `zkx-tw`, `zkx-exp`, `zkx-compile`, `zkx-cmpo`, `zkx-cmp`, `zkx-board`, `zkx-boardc`, `zkx-idpat`, `zkx-idrx`, `zkx-fold`, `zkx-css`. Registers: `AFTER`, `Store.on`. Settings written: `customCss (not in SYNC_KEYS)`. Stored: `meta zkxFolder`, `meta zkxWords`. Strings: `afd.*`, `afe.*`, `afp.*`, `bulk.*`, `capture.*`, `common.*`, `dx.*`, `edg.*`, `filters.*`, `i7.*`, `io.*`, `mg.*`, `om.*`, `plx.*`, `settings.*`, `sort.*`, `twb.*`, `vx.*`, `w12n.*`, `xo.*`, `zk.*`, `zkx.*`. Tests: slip-box-extras.smoke.js.

**See also:** [Object model](#object-model) (objects: pages as objects); [Edgeless whiteboards](#edgeless-whiteboards); [Nested arrays and block text](#nested-arrays-and-block-text) (sync: block merge of page bodies); [The same paragraph, live (co-editing)](#the-same-paragraph-live-co-editing) (spaces).

#### Document pages and the page tree

*From the old contract, "AppFlowy package B: document pages and the page tree (js/notes/pages.js, prefix afp)":*

- Since wave 9 pages are a record collection, `S.pages` = `{[id]: page}` (see "Wave 9 pages collection" below); the wave-8
  `settings.pages` map is migrated into it and stays an empty legacy sync key. Page: `{id, title, body, parentId|null, order, icon ("" | emoji | "img:<data URL>"), cover: null | {kind: "color"|"gradient"|"img"|"url",
  v, y (0..100), credit?}, full, locked, favorite, workspaceId? (absent = default), createdAt, updatedAt, deletedAt|null, trashedWith?}`.
- Body = Markdown + tokens: `[[page:<id>|Title]]` (inline mention; alone on a line = page card), `[[view:project|filter:<id>:<viewId|cal>]]`
  (linked view), `[[toc]]` (outline). Task notes previews render `[[page:…]]` as links (the outermost `MD_LAYERS` layer).
- Routes `page-<id>`, `taskpage-<taskId>` (a task as a full page; `task.pageFav` = sidebar favourite), `pages` (index).
- API `window.AFP` (= `AppflowyPages`): pages(o), get, create(f), update(id, patch), trash/restore/purge, move(id, parentId, index),
  moveWs, duplicate, segments/joinSegs, backlinks, importMarkdown(files), importNotion(files), pageMd(page), search(q).
- Page bodies use builder A's `AFE.mount` (slash items Sub-page, Link to page, Linked view, Outline via `AFE.registerSlash`); without it,
  a small rich editor on `UX.mdToHtml`/`UX.htmlToMd`. Per device: localStorage `afp-recent-v1` (sidebar Recent).
- (Wave 9 lifted the wave-8 limits: pages follow wave-5 workspace isolation and merge block by block.)

#### Block editor

**Selection align and move** (FULL-ANYTYPE 73): the block-selection bar (js/notes/docs-editor.js) has Align left / centre /
right (P and H blocks: `data-align`, saved as `<!-- align:… -->`, one undo step) and Move to… (js/notes/pages-extras.js: a page
or task picked by name; the blocks' Markdown is appended to its body / notes and removed here). **Linked-page forms**
(FULL-AFFINE 170): js/notes/docs-views.js shows Inline / Card / Embed on inline mentions, cards (`.afp-card`) and whole-page
embeds (`.w11n-embed`); a card or embed is rewritten by `PagesX.switchForm` (the n-th of its kind for that page).

*From the old contract, "Block editor for notes (js/notes/editor.js, wave 8 package A)":*

- `AFE.mount(el, {value, onChange(md), readOnly, placeholder, label, task?, attach?(file) → Promise<{src, name}>, onReminder?(at, text),
  blockLink?(blockId) → url, count?: false})` → `{el, getValue(), setValue(md), setReadOnly(bool), focus(), undo(), redo(), destroy()}`.
  The task drawer's Rich text notes (`#ux-rich`) use the same engine (`data-afe` marks an AFE editor; js/tasks/rich-text-editor.js leaves those alone and its
  `htmlToMd` delegates to `AFE.htmlToMd`). `AFE.registerSlash({id, label, keywords, icon, run(state)})` adds slash-menu items.
  Also `AFE.parse(md)` (block list), `AFE.renderHTML(md)` (read-only HTML), `AFE.mdToHtml`, `AFE.htmlToMd(root)`, `AFE.roundTrip(md)`, `AFE.stats(md)`.
- Value format: plain Markdown that syncs as-is, with Trellis extensions (full list in the module header): `> [!NOTE] 💡` callouts,
  `<details>`/`<summary>` toggles (`<summary><h2>` = toggle heading), ```` ```lang ```` code (```` ```mermaid ```` diagrams), `$$…$$` / `$…$` math,
  `<u>`, `==…==`, `<span class="afe-c-<colour>">`, `<mark class="afe-bg-<colour>">`, `![caption|50%|center](src)` images, `:::gallery`,
  `:::: columns` / `::: column`, `[name](src "file"|"video"|"audio"|"pdf"|"card")`, `[label](url "mention")`, `@date(YYYY-MM-DD)` /
  `@remind(YYYY-MM-DD HH:MM)` (also writes an `abs` reminder), trailing ` ^blockid`, leading U+200E/U+200F for paragraph direction.
- An `MD_LAYERS` layer of `notesMarkdownHTML` renders the extensions in previews; `mdFallback` (CDN blocked) is the editor's own block renderer (`MD_FALLBACK.set`).
  KaTeX 0.16.9 (cdnjs) and Mermaid 10.9.8 (jsDelivr) load lazily; without them math uses a built-in MathML renderer and diagrams show a note.

#### Pages collection

*From the old contract, "Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (wave9-pages.js, prefix w9p)":*

- **Pages are records** like tasks and projects: `S.pages` = `{[id]: page}`. Storage backends implement `putPage(p)` / `deletePage(id, ts)`
  (localStorage blob key `pages`, IndexedDB store `pages` in schema version 2, claude.ai db collection `data/users/<uid>/ws/pages`; a db that
  can't open that collection still loads). core.js `persistPage(p, del)`; deletes leave record tombstones (device meta `tombstones`, a WS_KEYS
  key, so an isolated workspace keeps its own). Snapshots carry `pages: {id: page}` (`TrellisSync.buildSnapshotFrom`, `planApply` →
  `putPages` / `delPages`, `applySnapshot`); the sync server stores, validates and merges them (vendored sync.js; `GET /v1/pages`).
- **Workspaces**: `S.pages` is the open workspace's view like `S.tasks` (js/core/store.js, `wsFullState().pages`, `inAllWorkspaces`);
  js/notes/pages.js and js/notes/pages-store.js work on every workspace's pages (`Store.all("pages")`, filtering by workspace
  themselves); js/projects/workspace-isolation.js puts only the open isolated workspace's pages (without `workspaceId`) in its snapshot and leaves
  isolated workspaces' pages out of the shared one. A deleted workspace's pages move to the default workspace.
- **Saving**: js/notes/pages.js edits page objects in place and calls `W9P.flush()`, which writes every page whose JSON changed since it
  was stored (removed keys → deletes) and, when a body changed, updates `page.blk = {unitId: ±ms}` with `TrellisSync.stampPageBlocks`.
  `syncLiveState` flushes first. Code that changes pages directly should call `W9P.flush()` (or `persistPage`).
- **Block-level merge** (`TrellisSync.pageUnits` / `mergePageBodies` / `pickPage`): a body splits into units (a block with ` ^id` = that id;
  other blocks — paragraphs, list items, headings, tables, fences, callouts, toggles, columns — = hash of their Markdown + occurrence).
  Two live copies merge unit by unit (units one side added are kept unless the other side removed them later; ` ^id` blocks edited on both
  sides take the newer stamp); when both sides rewrote the same block, or neither copy has `blk`, the newest whole page wins.
- **Migration** (`W9P.migrate`, also lazily from every AFP read): `settings.pages` entries move into `S.pages` keeping id and `updatedAt`,
  unless the collection has a copy at least as new or a tombstone is newer; then `settings.pages = {}` (its settings tombstones clear the
  legacy copies on other devices). Idempotent; two devices migrating at once write identical records. Backups carry pages as
  `settings.pages` (core.js `allWorkspacesData()` adds them, plus `.pages`), so restoring merges them back (newer copy wins); recovery
  snapshots replace them (`W9P.replacePages`).

#### Link cards and Unsplash

*From the old contract, "Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (wave9-pages.js, prefix w9p)":*

- **Link cards**: with a sync server, `.afe-e-card` links get title / description / site name / https image from `GET /v1/link-preview`
  (DOM only, the Markdown is unchanged); device cache localStorage `w9p-lp-v1` (7 days, 150 entries).
- **Unsplash**: without an own key (`w7dUnsplash`), js/settings/list-backgrounds.js searches through `/v1/unsplash/search` when the server reports
  `{available: true}` (`W9P.unsplashServer()` / `unsplashReady()` / `unsplashPing(dl)`).

#### Slip box (Zettelkasten)

*From the old contract, "Zettelkasten (js/notes/zettel.js, prefix zk)":*

- **Mode**: `settings.zk = {on: bool, ws: {[workspaceId]: bool}, idStyle: "time"|"luhmann", wordLimit: number (default 500)}`, a synced
  settings key (SYNC_KEYS "zk"). `Zettel.on()` / `ZK.on()`: the open workspace's entry in `ws` wins over `on`. Off (the default): no
  sidebar section, the `zk*` routes resolve to nothing, pages render unchanged, no palette entries or shortcuts.
- **Notes are pages** (no new collection): a slip-box note is a record in `S.pages` with a `zk` sub-object, so storage, sync (block
  merge; whole-page fields such as `zk` follow the newer copy), trash / restore, backups and workspace hiding apply unchanged.
  ```
  page.zk = {id: "202611171000" | "1a2",                 // unique note ID (timestamp YYYYMMDDHHmm, next free minute; or Folgezettel)
             type: "fleeting"|"literature"|"permanent"|"structure",
             src?: {author, title, year, url, page},     // literature notes (strings)
             up?: noteId, rel?: "seq"|"branch",          // "New note after this" / "New branch from this" origin
             tags?: string[],                            // front-matter tags (lower case, no "#"); #tags / #a/b in the body count too
             aliases?: string[],                         // front-matter aliases (Obsidian): [[Alias]] resolves after IDs and titles
             seen?: ms, processed?: ms, mergedInto?: noteId}
  page.zk = {box: true}        // the open workspace's "Slip box" container page; new notes are filed under it (it stays collapsed)
  task.zkNote = pageId         // task made from a line of a note; its notes start with [[page:<id>|Title]]
  ```
- **Links** in note bodies: `[[ID]]`, `[[ID Title]]` (resolved by ID, so renames don't break them), `[[Title]]` (Obsidian style, by
  title) and the pages' `[[page:<id>|Title]]`. Code spans / fences are skipped. In the editor they show as `.afe-atom.zk-atom` chips
  that keep their Markdown in `data-md` (a `[[x|alias]]` chip shows the alias). Renaming a note in its title field rewrites
  `[[Old]]`, `[[Old|alias]]` and `[[Old#heading]]` links in every page (`ZK.renameLinks`, Undo toast). Folgezettel parent: a Luhmann ID's prefix (1a2 → 1a) when that note exists, else `up`
  (a branch hangs under it, a sequence note beside it). "After" takes the next ID in the sequence, or a branch when it is taken.
- Routes `zk` (notes: search, type and tag filters), `zk-inbox` (process fleeting notes, counts per type), `zk-graph` (canvas,
  own Barnes–Hut force layout; local graph via `S.ui.zkG.center` + depth 1–2), `zk-tree`, `zk-review`, `zk-tags`. Session state:
  `S.ui.zkQ / zkType / zkTag / zkG / zkSkip / zkLit`. The note page (route `page-<id>`) gets the ID, type picker, word count, source
  fields, tools and a panel (sequence, backlinks with context, unlinked mentions, orphan notice, open tasks) through a wrapper
  on `BODY["afp-page"]`.
- API `window.ZK` (= `Zettel`): `core` (pure `ZettelCore`: tsId, seqId, branchId, lhParent, natCmp, parseLinks, hashtags,
  frontMatter, parseFileName, tagCounts, layout), `on`, `cfg`, `setCfg`, `createNote(f)`, `setZk`, `setType`, `newRelated(pid, rel)`,
  `addToBox`, `index()`, `backlinks`, `unlinked`, `linkMention`, `orphans`, `noOutgoing`, `unrevisited`, `search(q, {type, tag})`,
  `randomNote`, `tagTree`, `splitText`, `merge(targetId, srcId)`, `taskLines`, `lineToTask`, `noteTasks`, `importFiles([{name, text}])`,
  `exportZip()` ("ID Title.md" files with front matter), `noteMd`. Shortcuts (rebindable): Alt+Shift+Z new note, Alt+Shift+R random,
  Alt+Shift+G graph, Alt+Shift+I process inbox. Tests: test/zettel.smoke.js (ZK-01…ZK-11).

*From the old contract, "Wave 11 search and citations (wave11-search.js, prefix w11s)":*

- js/notes/zettel.js fixes (audit): backlink / unlinked-mention context drops list, quote and task markers and keeps `#tags` (`ctxText`);
  `[[Title with spaces]]` previews show the title; graph labels are placed most-important first with overlap culling, "…" truncation,
  clamped inside the canvas, full title for the hovered node (`ZK.perf.labels`).

*From the old contract, "Wave 12 notes / Zettelkasten (wave12-notes.js, prefix w12n; surgical edits in js/notes/zettel.js)":*

- **Slip-box list** (js/notes/zettel.js): `settings.zk.sort` = "" (modified) | "created" | "id" | "title" | "links", `settings.zk.sortRev`
  (synced with settings.zk). `ZK.sortNotes(list, by, rev)`, `ZK.sortList(hits, get)` (search hits keep best-match order unless a
  sort was chosen). The list renders 200 rows at a time (`S.ui.zkLim`, "Show more", auto-load on scroll; `ZK.test.noAutoMore`).
  `window.zkResultsHTML(q, o, api)` now gets `api.lim`, `api.moreHTML`, `api.sort`. **Omnibar**: Enter in `#zk-q` → `ZK.omni(q)`
  opens the note whose title equals the query (any case) or creates it (`.zk-omni` row offers it).
- **Note page hooks**: `ZK.headExtra`, `ZK.panelTop`, `ZK.panelEnd` — arrays of `p => html` added to the note head / panel.
  `ZK.outgoing(pid)` → `{to: pages, missing: names}` (panel section "Outgoing links").
- **Graph**: `S.ui.zkG` adds `q` (text filter), `orphans`, `size`, `link`, `arrows`, `rep` / `dist` (layout forces, passed to
  `ZettelCore.layout(n, edges, {rep, dist})` and the worker), depth 1–5; dragged notes are pinned in `ZK.graph().pins`.
- **Vault attachments over 2 MB** (`ZK.importFiles`): stored with `W7D.files.putFile` (IndexedDB large-file store, per-device cap),
  linked as `attachment:<id>`, recorded on the page as `page.attachments = [{id, name, size, type, local: "idb", device, deviceName}]`
  (resolved by js/tasks/rich-notes.js attOf and loaded by js/tasks/attachments-large.js like task attachments). `ZK.lastImport.stored` is a promise.
- **Note IDs**: `W12N.changeId(pid, id)` → `{count, changes, undo}` | `{error: "format"|"taken"|"note"}`.
- **Per-note goal**: `page.zk.goal` (words). **Source mode**: `S.ui.w12nSrc = pid` (session only). Footnotes `[^id]` render as
  `sup.afe-atom.w12n-fn` (data-md keeps the Markdown); ```query blocks get a `.w12n-qres.afe-ui` box (not saved).
- **Citations**: `W11Bib.ext[id] = {label, numeric, cluster(items, lib, narrative, ctx), entry(it, ctx), bibliography(keys, lib)}`
  extends js/notes/citations-core.js; `W11Bib.styleList()`. `W12Csl.compile(xml)` (pure, Node) is a CSL 1.0 subset processor; built-in
  `ieee`, `harvard`; loaded styles in `settings.w12nCsl = {"csl:<id>": {title, xml, updatedAt}}` (device). `settings.w11sStyle` may
  hold any registered id. Export with citations: `W12N.exportPdf(pid)` (W9P.PDF), `W12N.exportDocx(pid)` (`W12N.docxBytes(title, md, refs,
  heading)` = lib/ooxml.js on the shared document model, see "Office exports").
- **Sidebar**: a page with `zk.box` and more than 150 children is not auto-expanded in the page tree (js/notes/pages.js).
- Tests: test/csl-citations.smoke.js (W12N-01…11, W12N-PERF), test/csl-citations.test.js (W12N-U01…U05).

#### Slip-box extras

*Parity round (zk theme): FULL-ZETTELKASTEN rows 3, 45, 81, 82, 95, 101, 102, 111, 124, 126, 128, 129, 133. Clean room from the
documented behaviour of Zettlr, Obsidian and The Archive.* The end of js/notes/zettel-tools.js (start-up, `ZKX`) only registers; the work is
in js/notes/zettel-more-ui.js (`ZKX.M`, loaded on the first note page, slip-box tab, whiteboard or Settings section that needs it)
and js/notes/zettel-folder.js (`ZKF`, the live folder). zettel-more-ui.js is the Lazy group "zettelkasten" (section 5 "Lazy
groups"): while Features → Slip box tools is on (`featZettelkasten`; unset, it follows `zk.on`) it also loads when the browser
is idle. Tests: features.smoke.js FT-04, FT-05, FT-09.

- **Extension points added to js/notes/zettel.js**: `ZK.tabs` (more slip-box tabs: `{r: route, label(), title(), body()}`; routes
  `zk-table`, `zk-reg`, `zk-stats` resolve only while the mode is on), `ZK.setExtra` (list of `c => html` appended to the
  Zettelkasten settings section), `ZK.newId(o, taken)`.
- **Note IDs** (row 3): `settings.zk.idStyle` may be `"custom"`, with `settings.zk.idPattern` (Zettlr tokens `%Y %y %M %D %h %m %s
  %X`; default `%Y%M%D%h%m%s`) and `settings.zk.idRegex` (first group = the ID; checked with `W11Query.safeRegex`, used by
  `ZK.importFiles` on file names, then text outside code and links). `ZettelCore.patId(pattern, date, taken)`: the next free second
  (or minute), else a `-2` suffix. A pattern whose ID fails the note-ID rule is refused in Settings.
- **Properties** (row 128): `page.zk.props = {key: string | number | boolean | string[]}` (keys `[A-Za-z_][\w-]{0,39}`, ≤ 50,
  values ≤ 1,000 characters); types in `settings.zk.props = [{k, t: text|number|date|checkbox|select|list|url, o?: choices}]`,
  else guessed from the values. Front-matter keys the importer doesn't know become properties; `ZK.noteMd` writes them back.
  Both ride on `page.zk` / `settings.zk`, so they sync, back up and export like the rest of the slip box. The note page shows
  them under the head (`.zkx-props`). API: `ZKX.setProp(pid, k, v)`, `ZKX.define(k, t, choices)`, `ZKX.typeOfProp(k)`.
- **Table / card views** (row 133, route `zk-table`): `settings.zk.base = {view: "table"|"cards", cols, sort: {k, d}, f: [{k, op:
  has|is|not|empty|set|gt|lt, v}]}`; columns ID, title, type, tags, created, updated, words, characters, links and every property;
  property cells edit in place; selected rows (`S.ui.zkxSel`) compile. `ZKX.rows()`.
- **Register** (row 45, route `zk-reg`): every tag path A–Z with its count, entry notes (pinned in `settings.zk.reg = {keyword:
  [noteId]}`, ≤ 5; else the keyword's structure notes) and the other notes; a keyword filter (`S.ui.zkxRq`).
- **Statistics** (row 82, route `zk-stats`): totals, words / characters per note, words written per day on this device (meta
  `zkxWords = {"YYYY-MM-DD": n}`, 400 days; counted from local edits of slip-box notes, not imports or sync), daily goal
  `settings.zk.dailyGoal`, streak. `ZKX.writing()`.
- **Note head** (`.zkx-tools`): Version history (`DXH.open`, row 101: js/notes/docs-history.js already records slip-box notes),
  Focus mode (row 95: `html.zkx-focus` hides the app chrome, full screen where allowed, typewriter scrolling keeps the caret at 45 %
  of #scroll, Esc leaves), Extract heading (row 81: also a button beside the heading under the pointer, and the palette;
  `ZKX.extract(pid, k)` → `{note, link, undo}`: the section becomes a note branching from this one, `[[ID Title]]` stays),
  Compile (row 111: the note and its outgoing links, a structure note's links only; `ZKX.compileMd(ids, {title, heads, showIds,
  links})`; Markdown, Word via `W12N.docxBytes`, HTML via lib/doc-render.js, or a new manuscript page) and Export (row 129:
  `ZKX.exportNote(pid, "md"|"docx"|"html"|"pdf")`; links as text and citations rendered by `W12N.citedDoc`).
- **Whiteboard** (row 126): "Add slip-box notes" in the board's top bar puts notes on the board as linked-page cards (`embed
  {doc}`, js/whiteboard/edgeless-notes.js) in a grid, with a curved arrow (`connector`) for each link between notes on the board;
  cards of notes show the ID and a type-coloured edge (Layers `edg:embed.html`). `ZKX.toBoard(ids, {links, linked})`.
- **Live folder** (row 102, `ZKF`): File System Access API; the handle in IndexedDB `trellis-zkfolder`, meta `zkxFolder = {name,
  at, ws}` (this device; `ws` = the workspace it was chosen in, none = "default"). The folder is read, and new files imported,
  only while that workspace is open, and only that workspace's notes are written to it (scan, change writer, start-up scan);
  in a shared space it is bound only after the warned opt-in (`ZKF.pick({shared: true})`, Settings checkbox
  `#zkxFoldShared`), never in an end-to-end space; Settings names the workspace when another is open (ZKX-15). Notes ↔ "ID Title.md" files (top level only): app edits are written after 0.7 s; the folder is read every
  3 s (changed file → note, new file → `ZK.importFiles`, removed file → note to the trash with Undo); on the first scan the newer
  side wins. A folder chosen earlier reconnects at start when the permission persists, else Settings offers "Allow access".
  Settings explains when the browser has no API.
- **CSS snippets** (row 124): `settings.customCss = {on, items: [{id, name, css, on, scope: "notes"|"app"}]}`, this device only
  (not in SYNC_KEYS). `ZKX.cleanCss(css)` removes comments, `@import` / `@namespace`, every `url()` / `src()` except data: PNG /
  JPEG / GIF / WebP, `image-set()`, `image()`, `cross-fade()`, `element()`, `expression()`, `-moz-binding`, `behavior` (every
  escape, hex or not, is decoded first, so `image\-set(` is caught; escaped quotes, braces, backslashes and line breaks stay;
  the AI "Make it real" style cleaner does the same) and refuses unbalanced braces or quotes (`null`); "notes" snippets are wrapped in
  `@scope (.afp-doc, .zk-list, .zk-panel, .zkx-cards)`; `ZKX.applyCss()` writes `<style id="zkx-css">`, kept the last child of `<head>` (after the theme styles; a MutationObserver moves it back) and applied on the first render; `?nocss` in the address
  starts without them. This is the one shared "Custom CSS" setting: other features (Anytype custom CSS) add an item to
  `settings.customCss.items` and call `ZKX.load().then(() => ZKX.applyCss())`. Settings → Appearance → CSS snippets.
- Strings `zkx.*`. Tests: test/slip-box-extras.smoke.js (ZKX-01…14).

#### Search and citations

*From the old contract, "Wave 11 search and citations (wave11-search.js, prefix w11s)":*

```
settings.w11sSaved: [{id, name, q, where: "all"|"zk", pinned: bool, updatedAt}]   // saved searches (SYNC_KEYS, merged per id)
settings.w11sBib:   {[citekey]: CSL-JSON item + updatedAt}                         // citation library (SYNC_KEYS, merged per key)
settings.w11sStyle: "chicago" (author-date, default) | "apa"                       // citation style (SYNC_KEYS)
page.w11sKey: citekey   // a literature *page* made from an entry while Zettelkasten mode is off (notes use page.zk.src.key)
```
- **Query language** (pure `W11Query`): words (AND), `"phrase"`, `-x` / `NOT x` / `-( … )`, `a OR b`, `( … )`, `#tag` / `tag:a/b`
  (nested tags match), `type:` (fleeting | literature | permanent | structure | note | page | task), `title:` (word, "quoted", /re/),
  `in:notes` (notes + pages) | `in:zk` | `in:pages` | `in:tasks`, `created:` / `modified:` (alias `updated:`) = day | month | year |
  today | 7d (since that day) | >=X | <X | A..B (open ends), `id:` (prefix), `/regex/flags` (always case-insensitive; nested repeats,
  overlapping quantified alternations and back-references are refused; a 250 ms budget per search stops it and the results say so).
  `W11Query.compile(q, {now, ext(raw, doc), budget, clock})` → `{test(doc), hl, errors[{code, v, msg}], scope, needsAdvanced, timedOut}`;
  `snippet(text, hl)` / `mark(s, hl)` give `<mark class="w11s-hl">` HTML.
- **Where it applies**: the app-wide search (notes and pages group with snippets replaces js/notes/pages.js's Pages group), the
  Ctrl+K palette's page hits, the slip-box search (js/notes/zettel.js `resultsHTML` calls `window.zkResultsHTML(q, {type, tag}, {noteRow})`;
  `ZK.search` is wrapped) and saved searches. **Tasks keep their filter dialects**: js/tasks/cross-tool-extras.js `compileSearchQuery` asks its `SEARCH_DIALECTS` entry first, which passes
  every query to js/core/parse.js unchanged unless it needs something those dialects lack (parentheses, /regex/, `title:`, `type:`, `in:`,
  `modified:`, a `created:`/`updated:` range with `..`); then task-only terms (status:, @ctx, project:, %person, +x, !n, cf. …) are
  delegated term by term to js/core/parse.js. Queries with `&&`, `||` or `cf.` search tasks only (Vikunja / properties); `& | !` (trellis
  operators) go to js/core/parse.js for tasks and to a plain word search for notes. Saved filters (`settings.filters`) keep the task syntax.
- **Ranking**: `W11S` `searchDocs` orders the notes and pages that match by relevance, with lib/search-rank.js
  (`TrellisSearchRank.rank`, pure BM25F: K1 1.2, B 0.75; a word in the title weighs 3, in the text 1; idf over the
  matches). The query still decides what matches: filters (`#tag`, `type:`, `in:`, dates, `id:`, /regex/, NOT) stay hard
  filters, and only the query's words and phrases score. Equal scores keep the previous order (title matches first, then
  newest), as does a query with no words. The module loads on the first search, and that search re-renders once it has
  loaded. Tests: test/search-rank.test.js SR-01…06.
- **Saved searches**: route `w11s-s-<id>` (editable query, notes + tasks results), sidebar group `data-nav-group="w11s"` (pinned ones),
  palette Navigate entries (a `PALETTE_PROVIDERS` entry at order 3, after every other entry), slip-box chips; `W11S.searches.{list, add, patch, del}`.
- **Citations** (pure `W11Bib`): `parseBibtex` / `bibToCsl` (BibTeX, biblatex, Better BibTeX), `parseCslJson`, `parseAny`,
  `findCitations(md, has)` (Pandoc `[@key]`, `[see @a, p. 3; -@b]`, bare `@key` when known; code, `[[links]]`, e-mail, `@date(` skipped),
  `cluster` (in-text), `entry` / `bibliography` ({md, html, text}), `renderText`. No CSL engine is loaded.
  UI: route `w11s-bib` (import file / pasted text, filter, literature notes, delete), Settings → Citations, `[@` / `@` autocomplete
  in AFE editors (`.w11s-ac`, ↑ ↓ Enter/Tab Esc), `.w11s-cite` atoms (keep `data-md`) with hover details, a References section on every
  page that cites known keys (style switch, Insert into note → a `## References` section, Copy, Export with citations). `ZK.importFiles`
  and the slip-box import take `.bib` / `.json`; `ZK.noteMd` → `W.noteMdExt` appends References (zip export keeps `[@key]`).

- API `window.W11S`: `Q`, `B`, `plan(q)`, `compileSearchQuery`, `notesGroupHTML`, `searches`, `lib()`, `style()`, `importText`,
  `addItems`, `litNote(key, open)`, `findLit`, `renderMd`, `refsMd`, `insertRefs(pid)`, `atomize`, `files` (exports), `test`
  (`noDownload`, `popDelay`, `budget`, `clock`). Tests: test/search-citations.smoke.js (W11S-01…12), test/search-citations.test.js.

#### Note templates, daily notes, links and aliases

*From the old contract, "Wave 11 notes: templates, daily notes, [[ picker, heading / block links, embeds, aliases (wave11-notes.js, prefix w11n)":*

- **Templates are pages** (no new collection or settings key, so they sync, back up and follow workspaces like pages): the
  open workspace's container `page.tplBox = true` ("Templates"); its live children are templates, each with optional
  `page.tpl = {types: ["fleeting"|"literature"|"permanent"|"structure"], daily: bool}` (one template per type / daily, `W11N.setDefault`).
  Variables (pure `W11NCore.expand(tpl, {date, title, id, lang})` → `{text, marked, cursor}`): `{{date}}`, `{{time}}`, `{{title}}`,
  `{{id}}`, `{{date:FORMAT}}`, `{{time:FORMAT}}` (`formatDate`: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A a ww, `[literal]`),
  `{{cursor}}` (stored as U+2063 until the page opens; the caret goes there, or after Enter in an empty title). js/notes/zettel.js
  `createNote` calls `W11N.typeBody(type, {title, id})` when no body is given (`body: ""` = no template). UI: Settings → Templates and
  daily notes, the template page's own panel, "New page / note from template" (palette, `W11N.tplModal`), slash item "Template".
- **Daily notes**: pages under `page.dailyBox = {fmt}` ("Daily notes", title format default YYYY-MM-DD) with `page.daily = "YYYY-MM-DD"`.
  "Today's note" (`W11N.openToday`, palette, Alt+Shift+J = key action `w11nToday`, Pages sidebar button); previous / next day and a
  calendar picker (`W11N.openCal`); route `w11n-day-<date>` for a day without a note. Daily pages list that day's open tasks planned
  or due on it and the tasks completed that day (`W11N.dayTasks(date)` → `{planned, done}`).
- **Links**: `[[Note#Heading]]`, `[[Note#^blockid]]`, `[[#Heading]]` (same page), `[[page:<id>#Heading|Title]]`; `![[Note]]`,
  `![[Note#Heading]]`, `![[Note#^id]]` embeds. js/notes/zettel.js `parseLinks` drops the `#…` part for resolving (`frag`), its atomize leaves
  embeds and `#` links to this module, import keeps `#heading`. Resolution (`W11N.resolve(inner, fromPid)`): `page:<id>`, then notes
  (ID, "ID Title", title, alias) in Zettelkasten mode, then any page's note ID / title / alias. Chips: `.afe-atom.w11n-link`
  (`data-act="w11n-go"`, `data-h` / `data-b`; also `.zk-atom` for notes in Zettelkasten mode), plain page mentions get
  js/notes/pages.js's `.afp-mention` markup, unresolved `.afe-atom.w11n-unres` (`data-act="w11n-create"`: slip-box note in
  Zettelkasten mode, else a sub-page). An embed alone in a top-level paragraph becomes a `div.w11n-embed[contenteditable=false]
  [data-md]` block (the editor saves its `data-md`), rendered with `AFE.renderHTML` read-only, refreshed when a source's
  `updatedAt` changes; `data-w11n-chain` keys (`pageId#heading^block`) guard cycles, depth ≤ 4. Attachment targets (`file.png` …) are left alone.
- **[[ picker**: js/notes/pages.js's `[` input handler asks `W11N.onBracket(e)` first (the modal page picker stays only for the
  Markdown-textarea fallback). `#w11n-lp` listbox; `W11N.items(q, pid)`; fuzzy `W11NCore.fuzzy`; writes `[[ID Title]]` for notes in
  Zettelkasten mode, `[[page:<id>|Title]]` otherwise; after `#` headings, after `#^` blocks (a block without an id gets ` ^xxxxxx`).
- **Aliases**: alias editor `.w11n-alias` in the note panel (`W11N.addAlias` / `delAlias` → `zk.aliases`).
- **Alignment** (js/notes/editor.js): `data-align` on P / H1–H6, Markdown `text <!-- align:left|center|right --> ^id`; block menu
  "Align …" and the floating toolbar's align buttons. Tests: test/wave11-notes.smoke.js (W11N-01…10), test/note-text.test.js.

#### Office export

*From the old contract, "Office exports: OpenDocument, Word, Excel and LibreOffice conversion (lib/docmodel.js, lib/odf.js, lib/ooxml.js)":*

Clean-room writers from the public specifications (OASIS OpenDocument 1.3; no LibreOffice code: it is MPL/LGPL). Pure modules
in `app/lib/` (classic scripts in the page, CommonJS in Node, vendored to the server as `vendor/docmodel.js` / `vendor/odf.js`).
- **One intermediate representation** (`TrellisDocModel`, lib/docmodel.js; shapes in its header):
  `fromMarkdown(md, meta)` → DocModel (`{kind: "doc", meta, blocks, notes}`: headings, paragraphs, nested bullet / numbered /
  to-do lists, quotes, callouts (`> [!NOTE]`), code, LaTeX (`$…$`, `$$…$$`, as text), pipe tables (with
  `<!-- trellis:table widths=… -->`), rules, images (`![caption|50%|center](src)`), file blocks, toggles, columns, galleries,
  footnotes `[^id]`, a bibliography from `meta.refs`; runs carry b / i / u / s / code / mark / sup / sub / math / href);
  `sheetModel({title, sheets: [{name, columns: [{label, type: text|number|bool|date|auto, width}], rows, filter}]})` → typed
  cells `{t: s|n|b|d|dt|e, v}` (`cell(v, type)`; sheet names cleaned to the ODF / Excel rules, 31 characters, unique);
  `slideModel({title, slides: [{title, bullets, notes, image}]})` / `slidesFromDoc(doc, {title, titleSlide})` (a slide per
  top-level heading, else per top-level outline item; 12 bullets a slide, then "(2)"). Helpers: `zip(files)` (stored ZIP,
  entries in order), `xml` / `attr` (escaping; illegal XML characters dropped), `safeHref` (http(s), mailto, #fragment only),
  `guardFormula`, `imageInfo(bytes)` (PNG / JPEG / GIF / WebP / BMP sizes), `dataUrl`.
- **ODF** (`TrellisOdf`, lib/odf.js): `odt(doc, {images})`, `ods(sheet)`, `odp(slides)` → `Uint8Array`. Packages: `mimetype`
  first, stored, no extra field; `META-INF/manifest.xml` lists every file; content / styles / meta at `office:version="1.3"`.
  ODT: Title paragraph, `Heading_20_n` outline levels, automatic span styles, links (`Internet_20_link`), one list style per
  top-level list (a level per nesting depth; to-dos as `text:style-override` with ☐ / ☑), `Quotations`, framed `Callout`
  paragraphs, `Preformatted_20_Text` (spaces as `text:s`), `Formula` (LaTeX text), tables with header rows and stored column
  widths, `Horizontal_20_Line`, embedded pictures (`opts.images = {src: {bytes, type}}` or data: URLs; sized from the image
  header, `%` of the 17 cm text width, captions), `text:note` footnotes, `Bibliography` paragraphs, document metadata. ODS: a
  table per sheet, bold header row (`ceHead`), column widths, `float` / `date` (with date data styles) / `boolean` / `string`
  cells, an autofilter range over the shown rows (`table:database-range` with filter buttons). Text is always a string cell and
  no cell carries `table:formula`, so `=`, `+`, `-`, `@` values stay text. ODP: 16:9, title + outline frames, nested bullets,
  an image per slide (right of the bullets, or the whole slide), speaker notes. **For the whiteboard's frames**: call
  `TrellisOdf.odp(TrellisDocModel.slideModel({title, slides: [{title: frame name, bullets, notes, image: {bytes: PNG}}]}))`.
- **Word and Excel** (`TrellisOoxml`, lib/ooxml.js, ECMA-376) from the same models, so every format agrees: `docx(doc, {images})`
  (styles Title, Heading1-6, ListParagraph, Quote, Callout, Code, Formula, Caption, TableContents / TableHeading, FootnoteText,
  Bibliography, Hyperlink, TableGrid; numbering.xml with one definition per top-level list and to-do variants (☐ / ☑), real
  footnotes, external hyperlink relationships (http(s) / mailto only), inline pictures, a repeating table header row, core
  properties) and `xlsx(sheet)` (inline strings only, never `<f>`; dates as serials with yyyy-mm-dd / yyyy-mm-dd hh:mm formats,
  booleans, numbers; bold header row frozen, column widths, autofilter with `_xlnm._FilterDatabase`). `serial(cell)`.
  `W12N.docxBytes(title, md, refs, heading)` keeps its signature and paragraph styles on top of it.
- **UI** (js/notes/office-export.js, hook object `OfficeExport`, i18n `xo.*`; loaded after js/integrations/issue-providers.js, the three libraries before
  js/notes/csl.js). An "Export…" dialog (`OfficeExport.open({kind, id, ok, vid})`) where export already lives: a page's More
  dialog (`xo-open-page`; so every slip-box note) and a task's full page (`xo-open-task`): ODT, Word, and for pages ODP (a slide
  per heading or outline item); the grid toolbar next to Export CSV (`xo-open-view`) and the project menu (`xo-open-project`):
  ODS and Excel with one sheet per view (`AFDB.sheetSpec(kind, owner, {views, tasks})`, js/projects/database.js: the view's columns,
  filter, sort and stored column widths; numbers, check boxes and dates typed; the current view first), projects also as a
  document (sections with their tasks as to-dos) and as slides (a slide per section, subtasks nested); Settings → Data →
  Export formats (`xo-open-tasks`): every task as a spreadsheet, a sheet per project plus "No project", following that
  section's "Include completed tasks" and workspace switches (`IOXUI.dataNow`); the citations panel: "OpenDocument with
  citations" (`xo-cited-odt`; pages that cite use `W12N.citedDoc`, so every export carries the rendered citations and the
  reference list). Images: data: URLs, `attachment:` / `att:` ids (the record's attachments, then the large-file store
  `W7D.files.getFile`) and blob: URLs are embedded; web images are linked, never fetched. **LibreOffice**: when the desktop
  app's soffice (`CAP.office.status()` → `{available, formats}`, `CAP.office.convert(bytes, kind, to)`: js/platform/platform.js
  re-packs the file through `TrellisOdf.clean()` and calls the Tauri commands `office_status` / `office_convert`, raw IPC body,
  desktop/src-tauri/src/office.rs, which re-checks the package and runs soffice isolated) or
  the user's Trellis Sync server (`GET /v1/convert` → `{available: true, formats: {odt: [pdf, docx], ods: [pdf, xlsx], odp:
  [pdf, pptx]}, maxBytes}`, checked once per 10 minutes) answers, the dialog adds "PDF via LibreOffice", "Word via LibreOffice"
  and "PowerPoint via LibreOffice": the ODF file is written here and converted there (`POST /v1/convert?to=…`). Downloads use
  `CAP.downloads` where present (claude.ai), else a link. Test hooks: `OfficeExport.files`, `.test.noDownload`, `.build(src,
  fmt)`, `.converter()`, `.pageDoc(id)`, `.taskDoc(id)`, `.sheetSpec(kind, id, vid)`, `.allTasksSpec()`.
- `TrellisOdf.clean(entries)` (pure; the server runs it before LibreOffice, the app before the desktop bridge): keeps content /
  styles / meta and real pictures (drops `settings.xml` and every other part), drops macros, scripts and event listeners,
  embedded objects, forms, DDE, database fields, linked sections / tables / fonts, `meta:template` / `meta:auto-reload`,
  `office:binary-data`, formulas (`*:formula`, `*:expression`, conditions other than `value()` / `list-level()` comparisons),
  `xml:base`, external cell references, and every URI attribute that is not a picture kept in the package: any `*:href`
  (background, fill, header, bullet and font images included), `text:url`, `*-url` / `-uri` / `-src`, `draw:engine`, and any
  attribute whose value carries a URL or an office scheme (`file:`, `vnd.sun.star.*`, `macro:`, `private:`, `.uno:` …); links
  in `text:a` / `draw:a` keep http(s) / mailto / `#`. **Namespace-aware** (red team R7-01): every element and attribute name
  is resolved to {namespace URI, local name} through the in-scope declarations and the rules apply to the resolved name;
  binding a known namespace to a non-canonical prefix (`xmlns:xl` = xlink), re-binding a canonical prefix to another URI,
  a default namespace, a near-miss of a known URI (another version, case, spaces, legacy OpenOffice.org forms), an
  undeclared prefix or an encoding other than UTF-8 are refused (`odf_unsafe`); namespaces the writers don't use are
  stripped with their content; processing instructions other than the XML declaration are removed. Also refuses DTDs /
  entities (`odf_unsafe`) and anything that is not a text / spreadsheet / presentation package or not well-formed
  (`odf_invalid`); rewrites the manifest. The writers' own files pass through byte for byte (`stripped` 0). The desktop's
  `office.rs` applies the same namespace rules and refuses (rather than strips) anything `clean()` would change.
- Tests: test/odf.test.js (ODF-U01…U14; ODF-U14 opens every file in LibreOffice when `soffice` is installed),
  test/odf-sanitiser.test.js (ODF-S01…S07: aliased and re-bound namespaces, URI attributes, a fuzz of prefix / namespace
  permutations checked by an independent resolver, the writers' files unchanged, the R7 payloads through the real soffice),
  test/ooxml.test.js (OOX-U01…U08: OPC structure, styles / numbering / footnotes / relationships, typed cells, escaping, ODT and
  DOCX paragraphs equal from one model; OOX-U08 opens both in LibreOffice), test/office-export.smoke.js (XO-01…10: every
  entry point downloads each format and the file passes the ODF / OPC checks; the LibreOffice options with a mocked server,
  the desktop bridge and, in XO-10, the real sync server with soffice end to end), server/test/convert.test.js (CV-S01…S15),
  desktop/src-tauri/src/office.rs tests (`cargo test --lib`), test/odf-check.js (strict XML parser and ODF essentials checker, shared with the other office-export tests).

#### Docs features (history, publish, comments, embeds, views, org)

**Published views: layout and visitor input** (FULL-PLANE 48): a view copy carries `layout` (table | list | kanban; the
owner's `pubView.layout`, else the view's own kind), `group` (1: State, for kanban) and,
when the owner allows it, `interact {votes, comments, approve}` with `keys` (one per row: the task id in the built copy, uploaded
as HMAC-SHA-256(salt, id) cut to 16 base64url characters, the salt made per publication and kept as `salt` in "dxp-pubs-v1" on
the publishing device; no keys without interaction; security review v80, PGS-48). Moderation maps keys back through the view's
current tasks and warns when the server says `heldFull` (200 comments waiting for approval); `pubView` lives on the project or saved filter (synced). The
server renders the layout and, with `interact`, per-row vote and comment forms (server/src/publish.js "Visitor votes and
comments"; docs/SECURITY-MODEL.md). js/notes/docs-publish-talk.js (lazy) is the dialog part: layout, switches, moderation.

*From the old contract, "Docs and sharing wave (js/notes/docs-*.js, prefixes dx / dxh / dxp / dxc / dxe / dxk / dxa / dxi / dxo; server/src/publish.js)":*

Clean-room from docs/benchmarks/FULL-AFFINE.md, FULL-ANYTYPE.md and the Plane audit; each module's header holds its full spec.
Scripts load after js/integrations/issue-providers.js: js/notes/docs-core.js, then history, publish, comments, embeds, editor, ai,
io, org (all classic scripts, one global each: `DX`/`DocsCore`, `DXH`, `DXP`, `DXC`, `DXE`, `DXK`, `DXA`, `DXI`, `DXO`). Their UI
parts load on first use as Lazy groups (section 5 "Lazy groups"): "history" (js/notes/docs-history-ui.js, Features → Page
history, featDocsHistory), "publish" (lib/doc-render.js and js/notes/docs-publish-ui.js, Features → Publishing,
featPublish), "comments" (js/notes/docs-comments-ui.js, Features → Comments on pages, featDocComments; loaded with the
first page view), "docsai" (js/notes/docs-ai-ui.js, Features → Page AI tools, featDocsAI; preloaded when idle while an AI
provider is set up) and "docsorg" (js/notes/docs-org-ui.js: the All docs, tag, folder and collection pages; no switch). What records, syncs or notifies (versions, auto-updates of published items, notices of remote comments)
stays at start-up.
- **Strings**: `DX.IT(key, fallback, vars)` reads `dx.<key>` (I18n.EN / locales/*.json, ICU plurals). The slash items H4–H6 and
  the dots divider use `afe.slash.h4|h5|h6|dots`.
- **Page record fields** (pages collection; merge rules in lib/crdt-fields.js, vendored to server/vendor):
  - `hist` ("id" array): synced version-history entries `[{id, at, dev, devName, blob, enc?, size}]`, newest 20; the text is a
    blob in the server's blob store (sealed with the sync key when encryption is on). Local snapshots live in IndexedDB
    `trellis-dochist` (store `v`), never in the record.
  - `comments` ("id" array): `[{id, bid, start, end, quote, text, at, by, dev, editedAt?, resolved?, resolvedAt?, parent?,
    mentions?}]`; root comments carry the anchor (block id + offsets + quote), replies carry `parent`.
  - `otype: "collection" | "folder"` with `members` ("set" array of object ids: pages, tasks, projects, any later object type)
    and `parentId` (folders). AFP.pages(), page search, the page tree and the server's page API (server/src/pages.js) leave
    otype records out; they sync, back up and follow workspaces like pages.
  - `slides: true` marks a page made by "Slides (AI)" (slides separated by `---`; exported with `DXA.deckHTML(pid)`).
  - `formSource: {pub, title, ref}` on a task made from a public form answer.
- **Block editor registries** (js/notes/editor.js `AFE`): `registerBlock({id, line?: RegExp, fence?: lang, render(md, mode,
  match)})`, `registerPreview(lang, render(el, code, mode))`, `registerKey(fn(st, e) → handled)`, `registerBlockLink(fn(st, bid)
  → url)`, `registerBlockMenu(fn(st, blockEl) → [{icon, label, run}])`, `runPreviews(root)`, `replaceBlock(st, el, md)` (one
  undo step), `blockMd(el)`. Headings go to H6; `* * *` is the dots divider (`hr.afe-dots`); Ctrl+Alt+0–9 turn the block into
  text / H1–H3 / quote / callout / to-do / bullets / numbers / toggle.
- **Page hooks** (js/notes/pages.js `AFP`): `moreItems` = [(page, button) → html] (page More menu), `pageExtras` = [page →
  html] (under the page body), `importers` = [{match(file), run(file, parentId)} | {prepZip(entries) → entries}].
- **DOM safety net** (js/security/sanitizer.js `W11X.frameOk`): checkers `el → true` that vouch for an iframe (DXE: an allow-listed player
  address with the fixed sandbox); every other iframe is still removed.
- **Event `trellis:notify`** (CustomEvent on `document`, `DX.emit("notify", …)`): detail `{kind: "comment" | "mention", source:
  "page-comment", pageId, commentId, threadId, text, people, by, at, local}` for every new comment, local or arriving by sync.
  A notifications inbox consumes it; nothing else depends on it.
- **Links**: block / page links are `<app address>?docblock=<blockId>#page-<id>` and `#page-<id>`.
- **Publish API** (server/src/publish.js; needs the read permission to list, write to change):
  `GET /v1/publish`, `POST /v1/publish {kind: page|view|form, ref, title, doc, expiresAt?}`, `PUT /v1/publish/<id>`,
  `DELETE /v1/publish/<id>`, `POST /v1/publish/<id>/rotate`, `GET|DELETE /v1/publish/<id>/submissions` (queued answers of an
  encrypted library). Public pages at `/p/<slug>` (GET; POST for form answers), rendered by lib/doc-render.js
  (`TrellisDocRender`, vendored as server/vendor/doc-render.js). Config: `TRELLIS_SYNC_PUBLISH` (on), `_PUBLISH_MAX_BYTES`
  (6 MB), `_PUBLISH_MIN_FILL_MS` (2500), `_PUBLISH_VIEW_MAX` (300/min/IP), `_FORM_POST_MAX` (5 per 10 min per IP and form),
  `_FORM_POST_FORM_MAX` (100/hour/form). Security rules: docs/SECURITY-MODEL.md (threat table rows "Public pages", "XSS on public pages", "Form spam", "Publishing from an end-to-end encrypted library").
- **Device storage**: `dxp-pubs-v1` (this device's published items), `dxc-seen-v1` (mentions already notified), `dxe-kroki-v1`
  (the user's Kroki address; off when empty), `dxo-docs-v1` (All docs filters and display).
- **CSP**: frame-src lists exactly the embed player hosts (app/index.html and server/src/security.js `EMBED_FRAMES`).
- Tests: test/docs-history|docs-publish|docs-comments|docs-embeds|docs-editor|docs-ai|docs-io|docs-org.smoke.js (DXH, DXP, DXC,
  DXE, DXK, DXA, DXI, DXO), shared harness test/docs-lib.js; server/test/publish.test.js (PUB-S01…S07).

*From the old contract, "Module notes kept out of start-up files":*

##### `app/js/notes/docs-history.js`

```
Version history for document pages (prefix dxh; FULL-AFFINE 149, FULL-PLANE 78, FULL-ANYTYPE 107). Clean-room from the
auditors' specs: automatic snapshots of each page while it is edited, a history list with time and device, a block-level
diff, and restore (which is itself a new version, so nothing is lost).

Snapshots (local, IndexedDB database "trellis-dochist", store "v"; an in-memory map where IndexedDB is unavailable):
  {id, page, at, dev, devName, title, body, size, closed, label?, remote?}
  - a local edit of a page's title or body (a Store "change" op on "pages" whose origins hold none of remote / sync / load /
    restore / sandbox) updates this device's newest open snapshot of the page when it is younger than cfg.coalesceMs
    (5 minutes), else adds a new one. The first edit of a page with no history also keeps the text before it.
  - leaving the page (route change), hiding the tab and restoring close the newest snapshot: the next edit starts a new one.
  - retention per page: at most cfg.maxPerPage (100), none older than cfg.maxAgeDays (90) except the newest cfg.keepMin (5);
    after 7 days one snapshot per day. All pages together: at most cfg.maxBytes (40 MB) of text, oldest first.
Synced history (when a Trellis Sync server is set up): a closed snapshot, at most one per cfg.uploadEveryMs (30 minutes)
  per page, is uploaded to the server's blob store (PUT /v1/attachments/blobs/<sha256>: sealed with the sync key when sync
  encryption is on, js/tasks/attachments-server.js blobBody) and listed on the page record as `page.hist` = [{id, at, dev, devName, blob,
  enc?, size}] (newest cfg.syncKeep = 20; an "id" array merged per item, lib/crdt-fields.js). Other devices list those
  entries and fetch the blob when one is opened. The server's per-namespace blob quota bounds the space.
Restore: the current text is kept as a closed snapshot, then title and body are written as a new local edit (Store.put stamps
  it now, so it merges like any edit: the restore wins over older concurrent text, block by block) and recorded as a new
  snapshot labelled "Restored from …".
UI: page More menu → "Version history" (modal): versions by time with device, "Changes in this version" or "Compared with
  the current text" (block diff: added blocks green, removed red), Restore (second click confirms). The dialog and the diff
  are js/notes/docs-history-ui.js, the Lazy group "history" (Features → Page history, featDocsHistory, on by default),
  loaded on the first DXH.open / dxh-open. Off: the menu entry hides; recording, upload and restore go on.
API: DXH = {list(pid), get(vid), full(pid, v), close(pid), record(pid), restore(pid, vid), open(pid), diff(oldMd, newMd),
  blocks(md), upload(pid), cfg, test} (diff and blocks once the group is loaded). Tests: test/docs-history.smoke.js (DXH-xx).
```

##### `app/js/notes/docs-org.js`

```
Organisation of documents (prefix dxo; FULL-AFFINE 89, 91, 98, 109; FULL-ANYTYPE 24). Clean-room from the auditors' specs.

Collections and folders are their own records, kept in the pages collection with an object type, so they sync, merge,
back up and follow workspaces like pages without a new store (js/notes/pages.js leaves otype records out of every
page list, search and tree):
  {id, otype: "collection" | "folder", title, icon, members: [object ids], parentId (folders: the parent folder | null),
   workspaceId?, createdAt, updatedAt, deletedAt: null}
`members` is a "set" array merged per item (lib/crdt-fields.js): docs added or removed on two devices at once all count.
A member is any object id — today pages, tasks and projects — so a later object-model wave can put any object type in a
collection (DXO.resolve(id) → {kind, rec, route, label}). Removing a member never deletes the object; deleting a
collection or folder removes only that record (a tombstone), never its members.
UI:
 - "All docs" (route docs, in the sidebar's extras list): every page of the workspace with a filter bar (text,
   created / edited within, favourites, collection, folder), group by (none, parent page, last edited, favourite,
   collection), sort, list or grid, and checkboxes for bulk actions (favourite, unfavourite, add to a collection, move to a
   folder, export as a ZIP of Markdown, move to the Trash with a second click). Filters and display are per device.
 - Collection pages (route coll-<id>) and folder pages (folder-<id>): rename, add docs or tasks by hand (picker), remove,
   list or grid; folders hold docs, collections and sub-folders.
 - Sidebar group "Folders and collections": folders as a tree with their collections and docs, then collections; + buttons.
 - Page More menu: "Add to collection…", "Move to folder…".
API: DXO = {collections(), folders(), create(otype, title, parentId?), rename(id, title), remove(id), add(id, memberId),
  drop(id, memberId), members(id) → [{kind, rec, id, route, label}], resolve(id), allDocs(opts) → rows, test}.
Tests: test/docs-org.smoke.js (DXO-xx).
```

#### Round-2 additions to docs, objects, whiteboards and Plane

*From the old contract, "Round-2 audit fixes (docs-r2.js DXR, edgeless-r2.js, plane-r2.js PlaneR2; server/src/prsync.js)":*

Fixes and S/M gaps from docs/benchmarks/FULL-AFFINE.md, FULL-PLANE.md and FULL-ANYTYPE.md (round 2). Tests: test/r2-bugs.smoke.js
(R2B-xx), test/r2-anytype.smoke.js (R2A-xx), test/r2-affine.smoke.js (R2F-xx), test/r2-plane.smoke.js (R2P-xx),
server/test/prsync.test.js (PRS-xx).

- Data added (all optional, older clients ignore them):
  - pages: `tags: [names]` (docs-org), `projectId` (project pages), `showDesc` (description under the title), `tplType` templates now carry `cf`, `cover`, `lprops` into new objects;
  - collections: `rules: {tag, fav, when}`, `excluded: [ids]` (members = rule matches ∪ members − excluded);
  - type records: `showDesc`; settings: `omDefaultType`, `docViews: [{id, name, u}]`, `codeLang`, `codeLn`, `codeWrap`, `pageFull`, `notifPrefs: {event: {app, mail}}`;
  - tasks: `cancelledAt` (a Cancelled workflow state keeps status `done` + `cancelled`, not archived), `formSource.email`;
  - projects / cycles: `updates: [{id, status: on|risk|off, text, at, by, reactions, comments}]`; project.itemTypes[].required = [field ids];
  - whiteboard elements: `note.po` (page order, 1–9999), `embed.url` (https, the docs embed allow-list) — lib/edgeless-model.js and its vendored copy;
  - page Markdown: `[[prop:om:<propId>]]` (property block), `[[frame:<pageId>~<frameId>]]` (live frame picture).
- Public whiteboard (publish, kind page with `doc.board`): an SVG data URL accepted only by lib/doc-render.js `safeSvg` (no script,
  foreignObject, handler, animate/set/use, style, entities, event attributes, javascript:, external url(); href only to inline
  raster data: images) and shown only as an `<img>` inside `.board` on the strict-CSP page.
- Server: `POST /v1/integrations/prs {provider, repo, base?, token, since?}` → `{items, pages, truncated}` through the SSRF-safe fetcher
  (private hosts only via TRELLIS_SYNC_SOURCE_ALLOW_HOSTS), up to 10 pages of 100; the token is used once and never stored or
  returned. Integrations e-mail gains `follow`, `followEvents` (state, prop, comment, mention, assign) and `lastFollow`: changes to
  subscribed tasks (their activity) e-mailed at most every 15 minutes; your own edits (activity `by: "you"`) are left out unless
  `followMine` is true (round-3 audit fix). Form answers of a `form:<projectId>` publication join that project.
- Hooks: `ProjectUI.HEAD_EXTRAS` (project page header), `Plane.statusBadge(o)` / `Plane.updatesHTML(kind, o)`, `Plane.cancelKeep(id)`,
  `AFDB.requiredMissing(task)`, `PLI.viaServer`, `IOXUI.deliver`, `Edgeless._.svgOf(pid, o)`, `ProjectUI.fCompile`.

*Module notes kept out of start-up files (the start-up trim):*

##### `app/js/notes/editor.js`

Moved here by the start-up trim (start-up weight), unchanged but for the docs files' current path.

```
/* Trellis — AppFlowy-style block editor for notes (wave 8, package A).
   Behaviour modelled on AppFlowy's public documentation and release notes only (AppFlowy is AGPL-3.0: no code copied).

   One editor engine serves the task drawer's "Rich text" notes (#ux-rich, built by js/tasks/rich-text-editor.js) and any other host
   through AFE.mount(el, {value, onChange, readOnly}) → {getValue, setValue, focus, destroy} (document pages, pages.js).

   STORAGE FORMAT — notes stay plain Markdown (that is what syncs). Trellis extensions, all readable as Markdown/HTML:
     # / ## / ### … ######                headings H1–H6        ---  (* * * = dots)      divider
     - item / 1. item / - [ ] / - [x]     lists, nested by 2–3 spaces of indent (Tab / Shift+Tab)
     > text                               quote
     > [!NOTE] 💡  (TIP, IMPORTANT, WARNING, CAUTION)   callout: GitHub alert syntax; optional emoji after the marker
     <details open>\n<summary>Title</summary>\n\nbody\n\n</details>        toggle list (body is Markdown)
     <summary><h2>Title</h2></summary>    toggle heading (h1–h3)
     ```lang … ```                        code block with language; ```mermaid renders a diagram
     $$ … $$  (own lines) / $x^2$ inline  math (KaTeX from cdnjs; built-in MathML fallback)
     **b** *i* ~~s~~ `code` <u>u</u> ==highlight==   inline marks
     <span class="afe-c-red">…</span> / <mark class="afe-bg-blue">…</mark>     text / background colour (names in COLORS)
     ![caption|50%|center](src)           image block: caption, width (px or %), align (left|center|right) — Obsidian-style alt
     ::: gallery … :::                    photo gallery (one image per line)
     :::: columns / ::: column … ::: / :::: columns block (2–4 columns; remark-directive style fences)
     [name](src "file"|"video"|"audio"|"pdf"|"card")   file / media / PDF block and link preview card (own line)
     [label](url "mention")               link shown as a mention chip
     @date(2026-11-18) / @remind(2026-11-18 09:00)      inline date chip; @remind also wrote a real Trellis reminder
     text ^ab12cd                         block id (for "Copy link to block"), Obsidian-style
     U+200F / U+200E at the start of a paragraph        right-to-left / left-to-right paragraph (default: automatic)
     text <!-- align:center -->           paragraph / heading alignment (left|center|right; before any ^id), HTML comment
                                          so other Markdown tools hide it (wave 11, FULL-APPFLOWY 170; default: start)
     <!-- trellis:table widths=160,0,90 -->            line right before a pipe table: column widths in px, 0 = automatic
                                          (wave 9, js/notes/editor-tables.js; other Markdown tools hide the comment)
     | - [ ] a<br>- [x] b | - c<br>1. d | cell lines split by <br>: "- " bullet, "- [ ] "/"- [x] " to-do, "1. " numbered

   REGISTRIES for other modules (docs wave, js/notes/docs-*.js):
     AFE.registerBlock({id, line?: RegExp, fence?: "lang", render(md, mode, match) → inner HTML})   a whole-line or whole-fence
                                          block shown as a non-editable box (the editor keeps its Markdown in data-md)
     AFE.registerPreview(lang, render(el, code, mode))   a rendered preview under a ```lang code block (like Mermaid)
     AFE.registerKey(fn(st, e) → true when handled)      editor key handling before the built-in shortcuts
     AFE.registerBlockLink(fn(st, blockId) → url | "")   the address "Copy link to block" copies
     AFE.registerBlockMenu(fn(st, blockEl) → [{icon, label, run(st, blockEl)}])   extra block-menu items
     AFE.registerLive({change(st), keep(node)}) / AFE.liveApplied(st)   live co-editing (step S7, js/spaces/live-edit.js): told of
                                          every content change; a top-level block it keeps is left in place by AFE.patch
*/
```

##### `app/js/notes/docs-comments.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* Comments on page text (prefix dxc; FULL-AFFINE 150, 151). Clean-room from the auditor's spec: select text → Comment; threads
 * with replies, edit, delete, resolve / reopen; a comment panel; commented text highlighted; anchors that survive edits.
 *
 * Data: `page.comments` = [{id, bid, start, end, quote, text, at, by, dev, editedAt?, resolved?, resolvedAt?, parent?, mentions?}]
 *   (root comments carry the anchor; replies carry `parent`). An "id" array merged per item (lib/crdt-fields.js), so comments
 *   added, edited or resolved on two devices at once all survive.
 * Anchor: the block's id (`bid`: the editor's ` ^id` block id, added to the paragraph / heading / list item when it has none)
 *   plus the character offsets of the selection in that block's text and the quoted text. Resolution: the occurrence of the
 *   quote in that block nearest the stored offset; else the first occurrence anywhere on the page; else the thread is shown as
 *   "detached" (its text was changed or removed). Highlights use the CSS Custom Highlight API (no change to the text or DOM).
 * Mentions: "@Name" of a person in Settings → People (or settings.myName). Every new comment, local or arriving by sync,
 *   dispatches document event "trellis:notify" with detail {kind: "comment"|"mention", source: "page-comment", pageId,
 *   commentId, threadId, text, people, by, at, local} — the hook a notifications inbox consumes (CONTRACT.md "Docs and sharing
 *   wave"). A mention of settings.myName that arrives from another device also raises a system notification once (seen ids in
 *   localStorage "dxc-seen-v1").
 * UI: a floating "Comment" button under a text selection in a page (also Ctrl+Alt+M), a "Comments" button in the page tools,
 *   the panel (right side; bottom sheet on phones) with Open / Resolved, reply, edit, delete (second click), resolve / reopen.
 * API: DXC = {list(pid), add(pid, anchor, text), reply(pid, parent, text), edit(pid, id, text), remove(pid, id),
 *   resolve(pid, id, on), resolveAnchor(pid, c), openPanel(pid, id?), refresh(), test}. Tests: test/docs-comments.smoke.js. */
```

##### `app/js/notes/pages.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* AppFlowy parity, package B (prefix afp): document pages and the page tree. Tests: test/page-tree.smoke.js (AFP-xx ids
 * cited in docs/benchmarks/FULL-APPFLOWY.md). AppFlowy is AGPL-3.0: behaviour only, nothing copied.
 *
 * Data (wave 9, js/notes/pages-store.js): `S.pages` = {[id]: Page}, a record collection like tasks and projects: its own storage
 * (localStorage blob / IndexedDB store / claude.ai db collection), sync snapshots (`snapshot.pages`, merged block by block,
 * purged pages travel as record tombstones), the sync server, and workspace hiding (js/projects/workspaces.js). The wave-8 settings map
 * `settings.pages` is migrated into it once (W9P.migrate) and stays an empty legacy sync key. Page:
 *   {id, title, body (Markdown + Trellis tokens), parentId|null, order, icon ("" | emoji | "img:<data URL>"),
 *    cover: null | {kind: "color"|"gradient"|"img"|"url", v, y (0..100 vertical position), credit?},
 *    full: bool (full width), locked: bool (read-only), favorite: bool, workspaceId? (absent = default workspace),
 *    createdAt, updatedAt, deletedAt|null, trashedWith? (id of the page whose deletion took this one along)}
 * Body tokens (each keeps the body readable as plain Markdown):
 *   [[page:<id>|Title]]                 inline: a page mention; alone on a line: a "link to page" card
 *   [[view:project:<id>:<viewId>]]      a linked view of a project (any of its views, or "cal" = month calendar)
 *   [[view:filter:<id>:<viewId>]]       a linked view of a saved filter
 *   [[toc]]                             an outline (table of contents) of the page's headings
 * Task fields: `pageFav: true` = the task is a favourite full page (sidebar). Routes: page-<id>, taskpage-<taskId>.
 * Per device (localStorage): "afp-recent-v1" (Recent section).
 * The body editor is builder A's AFE.mount (editor.js) when present, else a small rich editor on js/tasks/rich-text-editor.js's
 * Markdown converters (UX.mdToHtml / UX.htmlToMd), else a Markdown textarea. */
```

##### `app/js/notes/zettel.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* Trellis Zettelkasten mode (prefix zk). Tests: test/zettel.smoke.js (ZK-xx).
 * The established slip-box method (Luhmann; Ahrens, "How to Take Smart Notes"), with Obsidian, Zettlr and The Archive as
 * reference behaviour from their public documentation only. Nothing is copied from any of them.
 *
 * Data: slip-box notes are ordinary document pages (S.pages, pages.js + js/notes/pages-store.js) carrying a `zk`
 * sub-object, so storage, sync (block-level merge), trash, backups and workspaces work exactly as for pages:
 *   page.zk = {id: "202611171000" | "1a2" (unique note ID), type: "fleeting"|"literature"|"permanent"|"structure",
 *              src?: {author, title, year, url, page} (literature notes), up?: note ID it continues or branches from,
 *              rel?: "seq"|"branch", tags?: string[] (front-matter tags; #tags in the body count too),
 *              aliases?: string[] (front-matter aliases; [[Alias]] resolves after IDs and titles),
 *              seen?: epoch ms (last opened, for "Oldest unrevisited"), processed?: epoch ms (left the inbox),
 *              mergedInto?: note ID (a note merged into another and moved to the Trash)}
 *   page.zk = {box: true}                the per-workspace "Slip box" container page new notes are filed under
 *   task.zkNote = page id                a task made from a line of a note (its notes link back with [[page:<id>|Title]])
 *   settings.zk = {on: bool, ws: {[workspaceId]: bool}, idStyle: "time"|"luhmann", wordLimit: number}   (synced, SYNC_KEYS)
 * Links in a note body: [[ID]], [[ID Title]] (resolved by ID, so they survive renames), [[Title]] (Obsidian style, by title)
 * and the pages' own [[page:<id>|Title]] tokens; [[…#Heading]], [[…#^block]] and ![[…]] embeds are rendered by js/notes/wikilinks.js. Renaming a note in its title field rewrites [[Old title]] links in every page
 * (renameLinks, with an Undo toast). */
```

Function notes moved out of the file by the slip-box extras (start-up weight), each followed by the line it describes:

```
/** Zettlr's default ID (pattern %Y%M%D%h%m%s, found with the regex (\d{14})) written anywhere in the text, e.g. a line
   * "20231105143012" or "@ID:20231105143012". Links, code and link targets are skipped, as Zettlr does. "" when none. */
function bodyId(text) {

/* Note list order (wave 12, w12n; The Archive / Obsidian sort menu): modified (default), created, ID, title, link count.
     sortRev flips the direction. Search results keep their best-match order unless a sort was chosen (sortList). */
const SORTS = ["modified", "created", "id", "title", "links"];

/** After note `pid` was renamed from `oldTitle`, rewrite [[Old title]], [[Old title|alias]] and [[Old title#heading]] links in every
   * page to the new title ([[ID Title]] when the new title has characters a link can't hold); embeds ![[Old title]], ![[Old title#heading]]
   * and ![[Old title#^block]] follow too (mapLinks passes the "!" through; test W11N-07). Links that resolve by ID, and the old
   * title while another note still has it, are left alone. Returns {count, changes, undo} or null; o.toast shows an Undo toast. */
function renameLinks(pid, oldTitle, o = {}) {

/* Attachments (Obsidian ![[image.png]], ![](img.png), [[file.pdf]]): stored in the note's Markdown as data: URLs, the way
     the page editor stores an uploaded image or file (2 MB each, like the editor; bigger files stay as text). */
const ATT_MAX = 2 * 1024 * 1024;

/** files: [{name, text}] (Obsidian vault, Zettlr or The Archive folder) plus attachment files [{name, data: Uint8Array}] → notes.
   * IDs from front matter, file names or (Zettlr) the body; tags and aliases from front matter and #tags; the Folgezettel origin
   * from branch-of / follows; [[ID]] / [[ID Title]] / [[Title]] / [[Alias]] / [[file|alias]] / [t](file.md) links rewritten to
   * [[ID Title]]; attachment embeds become data: URLs. W.lastImport = {notes, attachments, skipped}. */
function importFiles(files) {

/* mode "notes": the slip box; mode "all": the global graph of every object (route graph). Its nodes, edges and settings
     bar come from W.objGraph(u) / W.objGraphBar(u) (js/objects/objects-ui.js, object-model wave): {nodes: [{p: {id, title}, deg,
     color, icon?, route?, hub?}], edges, bi, rel?: [edge is a relation-property link], center}; the canvas, layout, zoom,
     drag and local depth are shared. */
const G = { cache: null, key: "", view: null, viewKey: "", mode: "notes" };
```

<a id="feature-whiteboard"></a>

### 6.9 whiteboard: Edgeless whiteboards

Folder `app/js/whiteboard` ([code map](../docs/CODEMAP.md#area-whiteboard)). A self-contained canvas feature.

Edgeless whiteboards: a page in edgeless mode holds elements that sync per element (lib/edgeless-model.js, lib/edgeless-geom.js).

**Loading.** The canvas is the Lazy group "whiteboard" (section 5 "Lazy groups"): lib/edgeless-geom.js and every js/whiteboard/edgeless*.js file,
in that order, load when the browser is idle while Settings → Choose how Trellis works → Features → Whiteboards (`featWhiteboard`, on
by default) is on, and on first use either way. js/whiteboard/whiteboard.js stays at start-up at the old position of edgeless.js: it
makes the `Edgeless` object (`Edgeless._` with `M` and the hook lists, so files that add to `R.hooks` at start-up, such as
js/notes/zettel-tools.js, js/ai/chat.js and js/spaces/live.js, keep working), the route of a page in edgeless mode (first of the
routes) and the "edgeless" list route with their BODY stubs, the AFTER that adds the Page / Edgeless switch (only while the feature
is on) and mounts the board, the ACT stubs `edg-mode` and `edg-new`, the sidebar entry, the palette items and the page-mode reading
flow (`AFP.pageExtras`), and the board's window keydown / keyup (capture) and document copy / cut / paste listeners, which hand over
to `Edgeless._.on` (so the board's Ctrl+Shift+Z still runs before js/taskwarrior/undo.js's). edgeless.js adds `mount`, `destroy`, `setMode`, `state` and `framesToSlides` to that object when it loads.
The element model lib/edgeless-model.js is the first file of the group; boards are page fields, so with the feature off they still sync, export
and back up, and opening one loads the group. Test suites that reach into the canvas first run `Lazy.load("whiteboard")`.

**At a glance** (`node scripts/contract-check.js --glance whiteboard` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `lib/edgeless-model.js` (lazy, first file of Lazy group "whiteboard"; `TrellisEdgeless`): Trellis edgeless whiteboards. Strings: `tpl.*`. Tests: edgeless-merge.test.js, edgeless-model.test.js, globals.smoke.js*, pages-parity.smoke.js*.
- `js/whiteboard/whiteboard.js` (start-up): Edgeless whiteboards, start-up registrations. Registers: `ROUTES ×2`, `AFTER`, `AFP.pageExtras`, `PALETTE_PROVIDERS ×2`. Strings: `lzf.*`. Routes: `edgeless`. Tests: globals.smoke.js.
- `js/whiteboard/edgeless-arrange.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: organising (prefix edg) — edgeless-arrange.js. Frames (named areas that carry what lies in them, presentation order, a navigator panel), groups … ACT: `edg-nav`, `edg-frame-go`, `edg-frame-mv`, `edg-grid`, `edg-align-m`, `edg-layer-m`, `edg-align`, `edg-layer`, `edg-group`, `edg-ungroup`, `edg-lock`, `edg-frame-sel`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-elements.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: elements (prefix edg) — edgeless-elements.js. Text, sticky notes, connectors, pen and highlighter strokes, the eraser and images, on the canvas … ACT: `edg-image`. Registers: `Layers: act:edg-setsel, edg:setTool, act:edg-tool, act:edg-sub`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-embeds.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Whiteboard web embeds and AI on the canvas. ACT: `edg-web`, `form:edg-web`, `edg-ai-sum`, `edg-ai-expand`, `edg-ai-list`. Registers: `Layers: edg:embed.html, edg:embed.render`. Strings: `capture.*`, `common.*`, `dx.*`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-export.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: export (prefix edg) — edgeless-export.js. CONTRACT.md "Edgeless whiteboards"; test EDG-60. Clean-room (AFFiNE behaviour only). The whole board, the … ACT: `edg-export-m`, `edg-export`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-frame-pictures.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Whiteboard frame pictures in pages. ACT: `edg-fpic`. Registers: `AFTER`, `Store.on`, `AFE.registerBlock`. Strings: `common.*`, `dx.*`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-geometry.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards, geometry, colours and text. Tests: features.smoke.js.
- `js/whiteboard/edgeless-input.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards, input. Registers: `Layer points: edg:setTool`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-inspector.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards, chrome and inspector. ACT: `edg-menu`, `edg-tool`, `edg-zoom`, `edg-undo`, `edg-redo`, `edg-mini`, `edg-dup`, `edg-del`, `edg-copy`, `edg-paste`, `edg-pop`, `edg-set`, `edg-setsel`, `edg-mode`. Registers: `Layer points: act:edg-tool, act:edg-setsel`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-mindmap.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: mind maps (prefix edg) — edgeless-mindmap.js. CONTRACT.md "Edgeless whiteboards"; tests EDG-4x. Clean-room (AFFiNE behaviour only). A mind map is a … ACT: `edg-mm-outline`, `edg-mm-from`, `edg-mm-from-do`. Registers: `Layers: act:edg-setsel`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-note-order.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Whiteboard notes (prefix edg; FULL-AFFINE): Split note (at the caret or by paragraphs) and the page order of a board's notes (the order Page mode reads them in, shown on … ACT: `edg-split`, `edg-split-at`, `edg-po-up`, `edg-po-down`, `edg-po-tg`, `edg-po-page`, `edg-pm-tg`. Strings: `common.*`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-notes.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: notes and the doc ↔ edgeless switch (prefix edg) — edgeless-notes.js. CONTRACT.md "Edgeless whiteboards"; tests EDG-3x. Clean-room (AFFiNE … ACT: `edg-link`, `edg-link-add`, `edg-copylink`, `edg-slash-pick`. Registers: `AFTER`, `Layer points: edg:embed.html, edg:embed.render`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-present.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: presentation mode (prefix edg) — edgeless-present.js. CONTRACT.md "Edgeless whiteboards"; test EDG-50. Clean-room (AFFiNE behaviour only). Plays … ACT: `edg-pres-laser`, `edg-present`, `edg-pres-go`, `edg-pres-exit`. Tests: features.smoke.js.
- `js/whiteboard/edgeless-quick-connect.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Whiteboard quick connect. Tests: features.smoke.js.
- `js/whiteboard/edgeless-render.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards, drawing. Tests: features.smoke.js.
- `js/whiteboard/edgeless-templates.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards: templates and the whiteboards list (prefix edg) — edgeless-templates.js. CONTRACT.md "Edgeless whiteboards"; test EDG-70. Clean-room (AFFiNE … ACT: `edg-templates`, `edg-tpl`, `edg-tpl-del`, `edg-tpl-save`, `edg-tpl-save-do`, `edg-new`. Registers: `BODY`. Settings written: `edgTemplates (not in SYNC_KEYS)`. Tests: features.smoke.js.
- `js/whiteboard/edgeless.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`): Edgeless whiteboards, canvas core. ACT: `edg-sub`, `edg-theme`. Registers: `BODY`, `Store.on`, `Layer points: act:edg-sub`. Tests: a11y-gaps.smoke.js, features.smoke.js.
- `lib/edgeless-geom.js` (lazy, loaded by `js/whiteboard/whiteboard.js Lazy.group("whiteboard")`; `TrellisEdgelessGeom`): Trellis edgeless whiteboards. Tests: edgeless-geom.test.js, features.smoke.js, globals.smoke.js.

**See also:** [Round-2 additions to docs, objects, whiteboards and Plane](#round-2-additions-to-docs-objects-whiteboards-and-plane) (notes).

#### Edgeless whiteboards

**Page mode reading flow** (FULL-AFFINE 59): in Page mode a board's own notes (`type: "note"` without `doc`, with text,
without `ph: true`) follow the page body in page order (`po`, then position), each mounted as an editor that writes the note's
`md` back into `page.edgeless` (js/notes/pages-extras.js). The note menu toggles `ph` ("Hide / Show in Page mode");
lib/edgeless-model.js allows `ph` (boolean) on notes.

*From the old contract, "Edgeless whiteboards (js/whiteboard/edgeless*.js, lib/edgeless-model.js, lib/edgeless-geom.js, prefix edg)":*

Clean-room: AFFiNE's edgeless mode was studied for its behaviour only (its UI strings and the auditor's specs in
docs/benchmarks/FULL-AFFINE.md); none of its code (blocksuite, the editor) is used.
- **Data model.** A page may be a whiteboard: `page.mode = "doc" | "edgeless"` (absent = doc), `page.edgelessTheme =
  "auto" | "light" | "dark"` (absent = auto) and `page.edgeless = [element]`. Element (lib/edgeless-model.js, strict: any
  other key, type or value is invalid): `id` (`[A-Za-z0-9_-]{1,40}`), `type`, `x y w h` (finite, |x|,|y| ≤ 1e7, 0 ≤ w,h ≤ 1e6),
  `r` (degrees), `z` (fractional order key, base 62, ≤ 64 characters; ties by id; frames draw first), `locked`, `group`
  (a group element's id), `style {fill, stroke, color (palette names or #rgb / #rrggbb), sw, dash, fs, font, align, op}`,
  `text` (plain text, ≤ 10,000 characters, no control characters). Per type: `shape {kind: rect | rounded | ellipse |
  triangle | diamond}`; `connector {from, to: {id, a: "auto" | [fx, fy]} | {x, y}, mode: straight | elbow | curve, sa, ea:
  none | arrow | triangle | circle | diamond, lp}`; `stroke {tool: pen | highlighter, pts: [x0, y0, …] relative to x / y, ≤
  2,000 points}`; `text`, `sticky`; `image {att: an id in page.attachments, alt}`; `frame {title, fo: presentation order
  key}`; `group {title}`; `note {md | doc: pageId}`; `embed {doc}`; `mindmap {layout: right | left | balanced | radial, ms:
  0–3}` (the root, at x / y) and `mmnode {map, parent, ord, collapsed}` (positions are computed from the tree, not stored).
- **Sync.** `edgeless` is an id array of lib/crdt-fields.js: every element merges on its own (concurrent edits of
  different elements both survive; the newer edit of one element wins, as a whole element: two devices changing
  different keys of the same element at once keep only the newer one's version, since the item has one clock; a delete
  beats only the version it saw). Checked by app/test/edgeless-merge.test.js EM-01…03 (step S9: random concurrent edits
  on three devices, through a server and device to device, converge with these outcomes) and crdt-fields CF-14.
  Delta sync sends changed elements only. Mind-map nodes, groups and frames are separate elements, so adding nodes or
  moving different elements on two devices merges. The board edits deep copies of the page's valid elements and writes
  them back in one Store write per gesture (`AFP.update`): untouched elements keep their stored object and place, and
  invalid / unknown elements are kept as stored (never drawn, never dropped). A remote change of the open board reloads
  its copies (Store listener) unless a gesture is running.
- **Caps** (client: `TrellisEdgeless.validateElement / validateBoard / usable`; server: `validateSnapshot` refuses with 400 via
  vendor/edgeless-model.js). At most `MAX_ELEMENTS` = 2,000 elements per board (raised from the 500 items per field:
  boards of 1,000+ elements were a requirement; still bounded: `CF.ITEM_CAPS.pages.edgeless` = 2,000, page `_clk` ≤ 4,096
  entries, the server's merge budget counts board elements), 2,000 points per stroke and 200,000 per board, 10,000
  characters of text, 50,000 of note Markdown, 200 of titles. R4-01 (depth 64) and R5-02 (merge budget) are unchanged.
  Rendering takes only `usable()` elements (valid, first of each id, within the caps) and never throws on junk.
- **Rendering.** SVG (crisp at every zoom, the same markup exports): pan / zoom set one transform; a re-render rebuilds
  only elements whose markup changed; hit testing runs on the model (lib/edgeless-geom.js), so mouse, pen and touch
  agree. Notes and linked-doc cards live in an HTML layer with the same transform (the block editor is HTML). Text is
  escaped SVG `<text>`; images draw only `data:image/(png|jpeg|gif|webp)` attachment data or this device's `blob:` URL
  (SVG files are refused on insert); note HTML is AFE.renderHTML through DOMPurify. Text under ~5 px is not drawn.
- **UI.** Route `page-<id>` of an edgeless page (`ROUTES.unshift`, kind `edg-page`), `page-<id>~<elementId>` opens any page's
  board focused on an element, `edgeless` lists the boards ("New whiteboard"; sidebar More and palette). The page tool row
  gets a Page / Edgeless switch. Keys while the board has focus (`[data-keys-own]` keeps js/settings/key-presets.js, js/settings/key-rebinding.js and the
  pane navigation away): V H S C P Shift+P E T N F M, Delete, Enter (edit), Tab (cycle; mind map: child), arrows (nudge,
  Shift: 10; mind map: move), Alt+arrows (resize, Shift: 10; the new position or size is announced), Ctrl+A / C / X / V / D / Z / Shift+Z / Y / G / Shift+G / Shift+L, ] [ Ctrl+] Ctrl+[, Shift+1 / Shift+2,
  Ctrl+= / - / 0, space-drag, F5 / Alt+P (present). Per device: localStorage `edg-view-v1` (view per page), `edg-grid-v1`,
  `edg-mini-v1`, `edg-style-v1` (last style per tool). Synced: `settings.edgTemplates = [{id, name, els, updatedAt}]` (≤ 30
  of ≤ 300 elements; checked with the schema when used).
- **API.** `Edgeless.mount(pid, focusId)`, `Edgeless.destroy()`, `Edgeless.setMode(pid, "doc" | "edgeless")`,
  `Edgeless.state` (the open board: `{pid, els, sel, view, …}`), `Edgeless.framesToSlides()` (open board) and
  `Edgeless.slides(pageId)` → `[{id, title, x, y, w, h, elementIds}]` in frame order (the model for presentation and a
  future ODP export: each slide is one frame's area). Internal API for the js/whiteboard/edgeless-*.js files: `Edgeless._` (types,
  tools, hooks; js/whiteboard/edgeless.js header). Pure: `TrellisEdgeless` (schema, `keyBetween` / `spread`, `framesToSlides`,
  `toOutline` / `fromOutline`, `remap`, `TEMPLATES`, `pdf(pages)`), `TrellisEdgelessGeom` (bbox under rotation, hit tests,
  anchors and connector routes, snapping, align / distribute, resize, smoothing, mind-map layouts, view maths).
- **Files.** js/whiteboard/edgeless.js (core: view, selection, undo, clipboard, keys, touch, minimap, shapes, SVG export builder),
  js/whiteboard/edgeless-elements.js (text, sticky, connector, pen, highlighter, eraser, image), js/whiteboard/edgeless-arrange.js (frames,
  navigator, groups, align, snap, grid, layers, lock), js/whiteboard/edgeless-notes.js (notes, cards, doc switch, links:
  `[[edgeless:<page>~<element>|Label]]`), js/whiteboard/edgeless-mindmap.js, js/whiteboard/edgeless-present.js, js/whiteboard/edgeless-export.js (PNG at 2×,
  sanitised SVG, PDF of JPEG pages with frame titles), js/whiteboard/edgeless-templates.js.
- Tests: test/edgeless.smoke.js (EDG-01…90, EDG-PERF), test/edgeless-sync.smoke.js (EDG-S1, EDG-S2),
  test/edgeless-model.test.js (EM-01…08), test/edgeless-geom.test.js (EG-01…08), test/crdt-fields.test.js (CF-14),
  server/test/merge.test.js ("edgeless whiteboards").

*Module notes kept out of start-up files (the start-up trim):*

##### `app/js/whiteboard/edgeless.js`

Moved here by the start-up trim (start-up weight), unchanged but for the edgeless files' current path.

```
/* Edgeless whiteboards, canvas core (prefix edg) — edgeless.js. CONTRACT.md "Edgeless whiteboards"; tests:
 * test/edgeless.smoke.js (EDG-xx), test/edgeless-model.test.js, test/edgeless-geom.test.js.
 * Clean-room: AFFiNE's edgeless mode was studied for its behaviour only (public docs, UI strings, the auditor's specs in
 * docs/benchmarks/FULL-AFFINE.md); none of its code (blocksuite, the editor) is used.
 *
 * Data: page.mode = "edgeless" and page.edgeless = [element] (lib/edgeless-model.js; an id array of lib/crdt-fields.js, so
 * every element syncs and merges on its own). The board edits deep copies of the page's valid elements (st.els) and writes
 * them back in one Store write per gesture (commit): elements it did not change keep their stored object and position in
 * the array, invalid or unknown ones are kept untouched (never drawn, never dropped), and every commit is one undo step
 * (the diff against the last committed copies).
 *
 * Rendering: SVG. A board is mostly vector shapes and text that must stay crisp at every zoom and export losslessly, and
 * SVG gives both (export = the same markup with colours resolved). Pan and zoom change one transform on the world group
 * (no re-render); a re-render rebuilds only elements whose markup changed (string compare per element), so a
 * 1,000-element board pans at the compositor's speed (perf: EDG-PERF in test/edgeless.smoke.js). Hit testing runs in
 * JavaScript on the model (lib/edgeless-geom.js), not on SVG nodes, so mouse, pen and touch behave the same.
 * Notes and linked-doc cards live in an HTML layer above the SVG with the same transform (the block editor is HTML).
 *
 * Extension (the later js/whiteboard/edgeless-*.js files): Edgeless._ = R, the internal API —
 *   R.types[type] = {label, render(el, g, ctx) → SVG markup, html?(el, g) → HTML layer markup, hit?(el, g, x, y, tol),
 *     edit?: {field, multi}, move?(el, dx, dy), scale?(el, box, old), selectable?(el)}
 *   R.tools[name] = {key, icon, label, cursor, down(p, ev), move(p, ev), up(p, ev), sub?() → HTML}
 *   R.hooks: resolve(geo), normalize(), drawUI() → markup, inspector(sel) → HTML, topbar() → HTML, keys(ev, k) → bool,
 *     menu(sel) → [[label, act]], select(), afterDraw(), mounted(), dblclick(id, p) → bool, paste(data) → bool
 *   R.draw(), R.drawSoon(), R.commit(label), R.sel(), R.select(ids), R.add(els), R.remove(ids), R.newId(), R.topZ(),
 *   R.geo(id), R.box(id), R.toWorld(ev), R.colour(v, role), R.textSvg(…), R.startEdit(id), R.page(), R.ro() */
```

<a id="feature-objects"></a>

### 6.10 objects: Object model: types, properties, objects, files as objects, object views and graph

Folder `app/js/objects` ([code map](../docs/CODEMAP.md#area-objects)). The Anytype-style layer over tasks, projects and pages.

The Anytype-style object layer over the existing records: types, the property library, objects, queries (sets), dates, the graph, widgets and files as objects. No parallel store: everything lives in the pages collection and record fields.

**At a glance** (`node scripts/contract-check.js --glance objects` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `lib/objmodel.js` (start-up; `ObjModel`): Trellis object model, pure part (object-model wave. Tests: objects.smoke.js, objmodel.test.js.
- `js/objects/objects.js` (start-up; `OM`): Object model: types, the property library, objects, widgets (object-model wave; prefix om, strings om.*; CONTRACT.md "Object model"). Clean-room from the Anytype audit's … ACT: `om-pm-lib`, `om-desc`, `om-desc-tg`, `om-deftype`. Registers: `ROUTES`, `AFTER ×5`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `AFP.moreItems ×2`, `PALETTE_PROVIDERS`, `BODY ×2`, `Store.on ×2`, `Store.intercept`, `SETTINGS_CATEGORY_OF: om-deftype`. Settings written: `homeRoute`, `homeWidgets (not in SYNC_KEYS)`, `omDefaultType (not in SYNC_KEYS)`. Strings: `afd.*`, `afe.*`, `afp.*`, `dx.*`, `nav.*`, `om.*`, `plx.*`, `w7u.*`, `zk.*`. Routes: `library`, `library-types`, `library-props`, `files`, `graph`. Tests: files.smoke.js, objects.smoke.js, ui-layout.smoke.js.
- `js/objects/files.js` (lazy, loaded by `js/objects/objects.js`; `FilesUI`): Files as objects (prefix fo, strings om.f*; CONTRACT.md "Files as objects"). Clean room from the documented behaviour of Anytype's file objects: every attachment and … Registers: `Store.on`. Stored: `meta deviceName`. Strings: `afd.*`, `afe.*`, `common.*`, `dx.*`, `filters.*`, `i7.*`, `interact.*`, `mg.*`, `om.*`, `tpl.*`, `tt.*`, `vx.*`. Tests: files.smoke.js, native-shell.test.js, w13-wave-e.smoke.js.
- `js/objects/objects-dates.js` (lazy, loaded by `js/objects/objects.js`): Dates as objects: route date-<YYYY-MM-DD> lists what was created, edited, due or dated, and mentioned that day (object-model wave, item 5; prefix om). Part of the … Strings: `afd.*`, `dx.*`, `w11n.*`.
- `js/objects/objects-graph.js` (lazy, loaded by `js/objects/objects.js`): The global graph of every object for js/notes/zettel.js mode "all" (route graph) Strings: `afe.*`, `dx.*`, `plx.*`, `zk.*`. Tests: sw-cache.smoke.js.
- `js/objects/objects-ui.js` (lazy, loaded by `js/objects/objects.js`; `OMUI`): Object model UI (object-model wave. ACT: `om-modal-done`, `om-type-set`, `om-ap-pick`, `form:om-ap-new`, `form:om-nt`, `om-no-type`, `form:om-no`, `om-rel-go`, `form:om-w-add`, `form:om-lp-new`. Strings: `afd.*`, `afe.*`, `afp.*`, `capture.*`, `common.*`, `dx.*`, `gx.*`, `i7.*`, `lf.*`, `om.*`, `plx.*`, `ux.*`, `vx.*`, `w11n.*`, `w5u.*`, `w7u.*`.
- `js/objects/objects-views.js` (lazy, loaded by `js/objects/objects.js`): Views over any objects (grid with inline editing, list, gallery, kanban, calendar, timeline, graph), queries (set-<id>), the library's objects tab and collection views … ACT: `om-lib-type`. Settings written: `homeRoute`. Strings: `afd.*`, `afp.*`, `dx.*`, `edg.*`, `focus.*`, `ix.*`, `nav.*`, `plx.*`, `vx.*`, `w12u.*`.
- `lib/fileobj.js` (lazy, loaded by `js/objects/objects.js`; `FileObj`): Trellis files as objects, pure part (CONTRACT.md "Files as objects") Tests: fileobj.test.js, files.smoke.js, native-shell.test.js*.
- `lib/uda.js` (lazy, loaded by `js/integrations/plugin-objects.js`; `TrellisUda`): Plug-in attributes (Taskwarrior audit row 19. Tests: taskwarrior-r4.smoke.js, uda.test.js.

**See also:** [Round-2 additions to docs, objects, whiteboards and Plane](#round-2-additions-to-docs-objects-whiteboards-and-plane) (notes); [Document pages and the page tree](#document-pages-and-the-page-tree).

#### Object model

**Featured properties** (FULL-ANYTYPE 131): `record.featured` (pages and tasks: [propIds]) or, when absent, the type
record's `featured` lists the properties shown under the title as "name value" (`OM.featOf`; objects.js draws an empty
`[data-om-feat]` list, objects-ui.js `fillFeat` fills it and `featModal` picks them for the object or the type; ★ by the
type chip and on the type page). Per-field last-writer-wins like the other record fields. Each value is a button
(`om-feat-ed`) that turns into the property's own editor in place (`editorHTML`, as in the property panel); links, files,
computed values and locked objects stay plain text, and the line is drawn again once focus leaves it.

*From the old contract, "Object model (lib/objmodel.js ObjModel, js/objects/objects.js OM, js/objects/objects-ui.js, objects-views.js, objects-graph.js and objects-dates.js OMUI; prefix om, strings om.*)":*

Clean-room from the Anytype audit's gap list (docs/benchmarks/FULL-ANYTYPE.md; Anytype is source-available: behaviour only).
One system on the records Trellis already has; no parallel store.
- **Objects** are pages (pages collection, `otype` absent), queries and collections (pages with `otype: "set" | "collection"`),
  tasks and projects. Every object has a type: `page.typeId` / `task.typeId`; absent = the built-in of its kind (Page, Task,
  Query, Collection; projects are the built-in Project). `OM.typeIdOf(rec, coll)` resolves it (a typeId whose type is gone
  falls back to the built-in). Plane work-item types (`project.itemTypes`, js/plane/types.js) and `"epic"` are task types of
  the same system, scoped to their project: `OM.types()` lists them, they have type pages, and their settings stay in
  `project.itemTypes` (name, icon, `fields` = the type's properties), so Plane features and older clients read them as before.
- **Type records** (pages collection): `{id, otype: "type", title, plural, icon, layout, props: [propIds] (set), tplId,
  views (id array), viewId, builtin?: key, workspaceId?}`. Layouts (`ObjModel.LAYOUTS`): basic, profile (round icon, centred
  title), task (objects are tasks), note (no title), set, collection, bookmark (Source and Description properties).
  Built-ins (`ObjModel.BUILTIN`: page, note, task, bookmark, human, set, collection, project, file — see "Files as objects") are virtual until changed; the
  record of a changed built-in has the deterministic id `"ot-<key>"` (+ `"-<workspace>"` outside the default workspace), so two
  devices changing it at once write one record. Deleting a type is a tombstone; its objects fall back to Page / Task (their
  typeId is cleared) or go to the Trash (`OM.removeType(id, {trashObjects})`).
- **Property library**: `{id, otype: "prop", title, ptype, icon, options (id array), format, relation, objTypes: [typeIds],
  src?: project id}`. `ptype` is a js/projects/database.js `PROP_TYPES` key (one format registry): text, number, date, select,
  multi, object (links to any objects, `objTypes` limits the types), files, checkbox, url, email (mailto), phone (tel),
  createdBy / modifiedBy (computed), created / modified, and the project formats (date range, checklist, person, relation,
  rollup, AI). Built-in library properties `sp-source`, `sp-desc`, `sp-email`, `sp-phone` are virtual until used.
  `OM.asField(rec)` gives the project-field shape, so every `PROP_TYPES` renderer applies to pages and tasks alike.
- **Values**: `record.cf = {propId: value}` on tasks and pages (the store task custom fields already used), merged per property
  (lib/crdt-fields.js kind `"map"`: item entries `"cf.<propId>"` with evidence, tombstones, order clock, digest; a copy without
  `cf` is an empty map). `record.lprops` = properties added to one object only. `OM.propsOf(rec, coll)` = the type's
  properties, then lprops, then any other library property the record holds a value for. `OM.setVal(coll, id, propId, v)`
  (empty clears), `OM.val(row, key)` → `{value, format}` for keys title, type, kind, created, modified, createdBy, modifiedBy,
  due, done, tags and `"cf:<propId>"`. Store interceptor: local task and page writes stamp `modifiedBy` (and a new page's
  `createdBy`) = `settings.myName` or `"me"` (tasks already stamped `createdBy`, js/plane/home-analytics.js).
- **Migration** (`OM.migrate()`, idempotent, after start and after every local project write): each `project.fields` entry gets
  a library property with the **same id** (`ObjModel.migratePlan`), so every `task.cf[fieldId]` value stays valid and nothing is
  rewritten; name, icon, type and options are mirrored both ways between the library record and the project fields sharing its
  id. New records are ordinary local writes (stamped clocks, delta sync), so two devices migrating at once write the same ids
  and merge per field.
- **Change type** (`OM.changeType(coll, id, typeId)`): within a kind it sets typeId; between page and task kinds the record moves
  collection **under the same id** (old one deleted with a tombstone: `W9P.remove` / `purgeTask`), keeping title, text (body ↔
  notes), icon, cf, lprops, createdAt, createdBy, so links, collections and relations keep working. Queries / collections
  change only among list types; projects do not change type.
- **Queries** (`otype: "set"`, route `set-<id>`): `query = {types: [typeIds], conds: [{key, op, v}], any?: bool}` evaluated
  live by `ObjModel.query` over `OM.objects()` (pages without the Templates / daily / slip-box containers and templates,
  queries, collections, tasks, projects). Operators per format: `ObjModel.OPS`. Views (`views` on the query, collection or
  type record; the library's in localStorage `om-lib-v1`, Plane / Project types' in `om-tv-<id>`): `{id, kind: grid | list |
  gallery | kanban | calendar | timeline | graph, title, cols, cardProps, conds, sorts: [{key, dir}], group, date, start, end,
  tplId}`. Collections (js/notes/docs-org.js) show their members in the same views (List / Grid / Views switch).
- **Templates**: template pages (children of the Templates page, js/notes/templates-and-daily.js) carry `tplType` (the type they belong
  to); a type's `tplId` is its default; a view's `tplId` overrides it for objects made in that view; "Use as template" copies
  any object (body / notes, icon, cf) into its type's templates. `OM.createObject(typeId, {title, tplId, open})`.
- **Dates** (route `date-<YYYY-MM-DD>`, js/objects/objects-dates.js): `ObjModel.dayIndex` lists objects created, edited (updatedAt,
  task activity, page versions), due or dated (task dates, date properties) and mentioned (`@date(…)`, `@remind(…)`,
  `[[date:…]]`) that day. The date chip editor (js/notes/editor.js) has "Open this date".
- **Graph**: js/notes/zettel.js mode `"all"` (route `graph`) takes nodes, edges and its settings bar from `ZK.objGraph(u)` /
  `ZK.objGraphBar(u)` (js/objects/objects-graph.js); `S.ui.omG` = {titles, icons, rels, files, cluster, orphans, kinds, hideTypes, q,
  center, depth, only (an owner key: a view's rows)}. Relation edges (object / relation properties, task relations,
  collection membership, task → project) are dashed; cluster by type adds hidden hub nodes.
- **Widgets** (one system with js/plane/home-analytics.js): object widgets are entries of `settings.homeWidgets` `{id: "ow…", on, ref,
  style: link | list | compact | tree, side}` (ref: an object id, `"type:<id>"`, `"recent"`, `"favs"`); plane-home resolves
  them through `PLH.kinds` and keeps their fields when it saves, so they show on Home and in the sidebar group "Objects"
  (js/objects/objects.js) and reorder in one list. Homepage: `settings.homeRoute` may be any object's route ("Set as homepage").
- **Page layout fields**: `page.layout` (own layout), `page.width` (480–1600 px), `page.align` (`center` | `right`).
- **Hooks added**: `AFDB.pmExtras` [project → html] in a project's property manager (js/objects/objects.js: "Add from the library",
  which adds the library property to the project's fields under its own id); `AFP.headExtras` [(record, coll) → html] under the title of pages and task pages; `AFP.iconHTML`,
  `AFP.coverCSS`; `PLH.kinds`, `PLH.layout`, `PLH.saveLayout`, `PLH.wdef`; `ZK.objGraph` / `ZK.objGraphBar`; DXO.resolve routes
  `set-` / `type-` records.
- **Lazy loading**: js/objects/objects.js (model, routes, panel container, sidebar widgets, PROP_TYPES formats, palette and slash
  commands) loads at start; `OM.ui()` loads js/objects/objects-ui.js then js/objects/objects-views.js, -dates.js, -graph.js on first use
  (route bodies show "Loading…" until then). The builds copy every js/ file; the PWA service worker warms these into its
  runtime cache after install and caches them on first use (offline from then on), since it precaches only the preload
  block (see scripts/build-web.js `precachePlan`, `warmLazy`).
- **Compatibility**: snapshot format unchanged. Older clients hide otype records from page lists, tree, search and the server's
  page API (as for collections), keep `typeId`, `cf`, `lprops` as plain fields, and show project fields as before (the
  library reuses their ids). An older client's edit makes the copy's clocks stale, so `cf` merges by the whole-record rule there;
  the next new-client edit describes the map again. A task whose typeId is a library type is untyped for older Plane code.
- Tests: test/objmodel.test.js (OMU-01…05), test/crdt-fields.test.js OMC-01 (per-property merge, old-format devices), OMC-02
  (type / property records and type changes across devices), test/objects.smoke.js OBJ-01…10 (OBJ-10: two devices on the sync
  server).

#### Files as objects

*From the old contract, "Files as objects (lib/fileobj.js FileObj, js/objects/files.js FilesUI; prefix fo, strings om.f*)":*

Clean room from the documented behaviour of Anytype's file objects: no Anytype code read. A file is an object of the built-in
type **File** (`ObjModel.BUILTIN` key `"file"`, `sys: true`: not offered for new objects or "change type"; `OM.types({sys: true})`
lists it).
- **No new store, no copies.** Attachments stay `{id, name, type, size, data | url | local, addedAt}` items in the `attachments`
  list of a task, project or page. The Files library is `FileObj.index({tasks, projects, pages})`, computed when shown and
  cached until the next store change: one entry per attachment id of a live record (trashed owners are left out), so every
  attachment made before this feature is listed without a migration.
- **File record** (pages collection, made on first need, deterministic id):
  `{id: "fo-<attachment id>", otype: "file", att: <attachment id>, title, tags?: [string], cf?, lprops?, attachments?, workspaceId?}`.
  It is made when a file gets tags, a property or a new name (`FilesUI.ensureRec`), with the attachment owner's `workspaceId`;
  a file added in the library is a record that holds its own attachment (`attachments: [att]`: inline data up to 5 MB, the
  claude.ai asset store where present, else the device's large-file store). Two devices that tag the same file at once write
  one record (merged per field like any page; `tags` is a whole-field value). It is an ordinary page record: it syncs, backs up,
  is sealed in end-to-end spaces and follows space roles; no sync or e2e format changed. `OM.typeIdOf` → `"file"`,
  `OM.route` → `"file-<attachment id>"`; `AppflowyPages.pages()` leaves it out (it has an `otype`).
- **Uses (backlinks)**: the records holding the attachment (`how: "attached"`) and every live record whose notes, body, property
  values or whiteboard elements reference it (`attachment:<id>`, `att:<id>`, `data-att="<id>"`, `{att: <id>}`; `how: "linked"`).
- **Linkable everywhere (round 10, FULL-ANYTYPE gap 3).** `OM.fileList()` (js/objects/objects.js) is the open workspace's
  file index (lib/fileobj.js loads on the first call; empty until then). The page editor's [[ picker offers files and
  stores `[[file:<attachment id>|name]]`, drawn as a 📎 chip (js/notes/editor-core.js) that opens `file-<id>`; the search page
  lists files whose name has every plain word; an Object property offers files (picking one makes its file record); a Files
  property value may be `{id, name, file: <attachment id>}`, a link to an existing file instead of an upload.
- **Library** (route `files`, sidebar Objects → Files, palette "Library: files"): name with thumbnail and tags, kind (image, PDF,
  audio, video, text, other), size, date added, users; search by name, filter by kind and tag, sortable columns (`aria-sort`),
  Upload. **File page** (route `file-<attachment id>`): preview (image `<img>`; PDF `<object>` on a `blob:` URL; `<audio>` /
  `<video>` with controls; text: the first 200 KB as plain text; otherwise none), tags, the object model's property panel and
  "Add property", users, rename (renames the attachment where it is held and the record), download, delete.
- **Delete** (`FilesUI.askRemove`): when anything uses the file the dialog says how many objects do and names them, and the button
  reads "Delete anyway"; deleting removes the attachment from every holder (and a task cover pointing at it), trashes the record,
  and frees the stored bytes where this device holds them (asset store, large-file store). References in text stay as they were.
- In a space where this member can only view (`TrellisSpaces.readOnly`), the file page has no editing controls.
API: `FileObj = {PREFIX, recId, kindOf(type, name), index(data), filter(list, {q, kind, tag}), sortBy(list, key, dir)}`;
`FilesUI = {body(m), after(m), entries(), entry(id), ensureRec(id), setTags(id, tags), rename(id, name), remove(id), askRemove(id),
add(files)}`. js/objects/files.js and lib/fileobj.js load on first use. Tests: test/fileobj.test.js (FOU-xx), test/files.smoke.js (FO-xx), test/files-safety.smoke.js (R19F-03: Download opens an address on another site in a new tab, never in the app's tab).

*From the old contract, "Round 10 (clean-room build) — wave D: server and native shells (js/platform/native-shell.js W13D; prefix w13d, strings w13d.*)":*

- **Files preview (N8, js/objects/files.js).** `FilesUI.previewKind(entry)` → `image` (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO), `pdf`,
  `audio`, `video`, `text` (text/plain, Markdown, CSV, TSV, JSON, logs) or `other` (offered as a download). SVG, HTML, XHTML
  and XML are `other`.

<a id="feature-integrations"></a>

### 6.11 integrations: Issue sources, connectors, plug-ins, automation, Obsidian vault, Microsoft and Google services

Folder `app/js/integrations` ([code map](../docs/CODEMAP.md#area-integrations)). Everything that talks to another product's API or runs user code.

Everything that talks to another product's API or runs user code: issue and task sources (`GX.SOURCES`, shared with the sync server's runner), issue providers, connectors and accounts, Microsoft Planner / OneDrive and Google services, plug-ins (sandboxed iframes) and their API, plug-in packages, automation, the Obsidian vault, and the server's e-mail-in.

**At a glance** (`node scripts/contract-check.js --glance integrations` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/integrations/connectors.js` (start-up): Connectors at start-up. Registers: `ROUTES`, `Hooks: task:complete, task:completed, route:change`. Strings: `lzf.*`. Routes: `jira`. Tests: globals.smoke.js, integrations.test.js.
- `js/integrations/google-connectors.js` (start-up): The Google Calendar overlay and parity's Settings sections (globals PX helpers px*. ACT: `px-email-labels`, `px-email-label`, `px-email-remove`, `px-email-import`, `px-gcal-toggle`, `px-gcal-refresh`, `px-ai-suggest`, `px-lang`. Registers: `AFTER ×2`, `SETTINGS_SECTIONS`. Settings written: `aiSuggest (not in SYNC_KEYS)`, `emailCapture (not in SYNC_KEYS)`, `gcalOverlay (not in SYNC_KEYS)`, `language`. Strings: `density.*`, `email.*`, `gcal.*`, `ix.*`, `settings.*`.
- `js/integrations/gmail-capture.js` (lazy, loaded by `js/integrations/google-connectors.js Lazy.group("gmail")`): Gmail capture and its Settings section. ACT: `px-email-labels`, `px-email-label`, `px-email-remove`, `px-email-import`. Tests: parity.smoke.js.
- `js/integrations/plugins.js` (start-up): Plug-ins at start-up (pure. Registers: `COMPLETE_HOOKS`, `PALETTE_PROVIDERS`, `TASK_MENU`, `Layer points: orgx:pluginTask`. Stored: `trellis-plugins-v1`. Strings: `lzf.*`, `ox.*`, `w10i.*`, `w5b.*`, `w7d.*`. Tests: org-extra.smoke.js, r11.smoke.js.
- `js/integrations/plugin-runner.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`; `trellis`): Plug-in runner, loaded lazily (lazy, loaded by js/integrations/plugins.js Lazy.group("plugins")), not at start-up. ACT: `ox-plg-enable`, `form:ox-plg-add`, `ox-plg-example`, `ox-plg-toggle`, `ox-plg-del`, `ox-plg-run`, `ox-plg-panel`. Registers: `Layer points: plugin:command`. Stored: `trellis-plugins-v1`. Tests: ai-writer.smoke.js*, database-views.smoke.js*, applock.smoke.js*, bench-engine.smoke.js*, bench-features.smoke.js*, benchmark-regressions.smoke.js*, choices.smoke.js*, collab.smoke.js*, contract.test.js*, crdt-converge.test.js*, crdt-fields.test.js*, plugins-switch.smoke.js, docs-comments.smoke.js*, edgeless-merge.test.js*, edgeless-sync.smoke.js*, envelope4.test.js*, extension-order.smoke.js*, features.smoke.js*, files.smoke.js*, final.smoke.js*, fixes-data.test.js*, fixes-ui.smoke.js*, i18n-extra.build.test.js*, i18n-extra.smoke.js*, i18n-extra.test.js*, identity.test.js*, ids.test.js*, inbox-mode.smoke.js*, integrations-extra.smoke.js*, integrations-extra.test.js*, io-extra.smoke.js*, io-more.smoke.js*, link-preview-net.test.js*, lookfeel.smoke.js*, mindwtr-gaps.smoke.js*, net-sec.smoke.js*, odf-sanitiser.test.js*, odf.test.js*, office-export.smoke.js*, ooxml.test.js*, oplog.test.js*, org-extra.smoke.js*, p2p-rdv.test.js*, parity.smoke.js*, parity2.smoke.js*, parity3.smoke.js*, parse.test.js*, perf-app.js*, perf-w11p.smoke.js*, platform.smoke.js*, presets.smoke.js*, pwa-plus.smoke.js*, r10-collab.smoke.js*, r10-notes.smoke.js*, r10-presets.smoke.js*, r10-tasks.smoke.js*, r10-views.smoke.js*, r11.smoke.js*, r12.smoke.js*, r14.test.js*, p2p-admin-key.smoke.js*, r15.test.js*, r16.test.js*, r17.test.js*, r2-affine.smoke.js*, r2-plane.smoke.js*, redteam-client.smoke.js*, redteam-client2.smoke.js*, redteam-crypto2.smoke.js*, redteam-crypto2.test.js*, safe-json.test.js*, settings-file.smoke.js*, shell.smoke.js*, spaces.smoke.js*, sw-cache.smoke.js*, sync-crypto.test.js*, sync-delta.test.js*, sync-merge.test.js*, sync.test.js*, taskwarrior-b.smoke.js*, taskwarrior-big.smoke.js*, taskwarrior-r2.smoke.js*, taskwarrior-r2.test.js*, taskwarrior-r3.smoke.js*, taskwarrior-r3.test.js*, taskwarrior-r4.smoke.js*, taskwarrior.smoke.js*, taskwarrior.test.js*, todo-tt.smoke.js*, uda.test.js*, ui-calendar.smoke.js*, ui-extra.smoke.js*, ui-flows.smoke.js*, ui-interact.smoke.js*, ui-layout.smoke.js*, ui-plane.smoke.js*, views-extra.smoke.js*, w13-cal.smoke.js*, native-shell.smoke.js*, native-shell.test.js*, w13-org.smoke.js*, w13-tasks.smoke.js*, w13-wave-e.smoke.js*, sync-block-merge.test.js*, wave10-int.smoke.js*, wave10-int.test.js*, wave10-ui.smoke.js*, search-citations.smoke.js*, render-safety.smoke.js*, render-safety.test.js*, live-upload-switch.smoke.js*, wave12-ui.smoke.js*, wave5-big.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, wave7-data.smoke.js*, wave9-data.smoke.js*, wave9-pages.smoke.js*, wave9-pages.test.js*, wave9-ui.smoke.js*.
- `js/integrations/sources.js` (start-up; `GX`): HTTP, OAuth, file transports, task sources, calendar sync (GX. Tests: d-integrations.test.js, google-tasks.test.js, inbound-coverage.test.js, integrations-extra.smoke.js, integrations-extra.test.js, planner-sources.test.js, qc-omniproject.test.js, startup-split.test.js, todo-inert.smoke.js, wave9-data.smoke.js.
- `js/integrations/sources-cal.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("calsync")`): Two-way calendar sync engine (GX.cal. Tests: features.smoke.js, startup-split.test.js, wave5-data.smoke.js.
- `js/integrations/accounts.js` (start-up; `GXUI`): Microsoft and Dropbox accounts and sync providers (GXUI. ACT: `gx-signin`, `gx-signout`. Stored: `localStorage gx-meta-`. Tests: audit8-app.smoke.js*, extension-order.smoke.js*, features.smoke.js*, globals.smoke.js*, integrations-extra.smoke.js, taskwarrior-r4.smoke.js*, w13-cal.smoke.js*, wave10-int.smoke.js*, wave12-ui.smoke.js*, wave5-big.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, wave7-data.smoke.js*, wave9-data.smoke.js.
- `js/integrations/google-tasks.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("gtasks")`; `GTasks`): Google Tasks two-way sync, the engine: the Tasks API v1 adapter (`GTasks.restAdapter`) and `GTasks.run` (incremental pulls, pushes, deletes both ways, subtasks, order, conflicts). Pure; runs in Node. Tests: google-tasks.test.js, google-tasks.smoke.js.
- `js/integrations/google-tasks-ui.js` (lazy, loaded by `js/sync/auto-sync.js Lazy.group("gtasks")`): Google Tasks two-way sync, the page side: Settings → Integrations → Google Tasks sync, Sync now, automatic runs, the Trellis side of `GTasks.run`. ACT: `gt-on`, `gt-dir`, `gt-auto`, `gt-lists`, `gt-list-on`, `gt-list-target`, `gt-sync`. Registers: `Hooks: task:saved`. Settings written: `gxTasks (not in SYNC_KEYS)`. Strings: `gt.*`, `gx.*`. Tests: google-tasks.smoke.js.
- `js/integrations/task-sources.js` (start-up): Task sources, the start-up part (prefix gx): the saved list, the timer, and the Lazy groups "sources" and "trackers". Tests: integrations-extra.smoke.js, wave9-data.smoke.js, startup-split.test.js.
- `js/integrations/task-sources-run.js` (lazy, loaded by `js/integrations/task-sources.js Lazy.group("sources")`): Task sources: GitHub, GitLab, Microsoft To Do, Outlook flagged mail, Planner: the sync and the Settings section. ACT: `form:gx-src-add`, `gx-src-del`, `gx-src-wb`, `gx-src-sync`, `gx-src-server`, `gx-src-auto`. Tests: integrations-extra.smoke.js, wave7-data.smoke.js, wave9-data.smoke.js.
- `js/integrations/plugins-api.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`): Plug-ins: the wider API (projects, tags, perspectives, dialogs) and plug-ins shared through sync, allowed per device by SHA-256 (prefix w5b). Loads lazily (lazy, loaded … ACT: `w5b-plg-dlg`, `form:w5b-plg-form`, `w5b-plg-share`, `w5b-plg-unshare`, `w5b-plg-allow`, `w5b-plg-block`. Registers: `PLUGIN_BOOT`, `Layer points: plugin:projects.update`. Settings written: `filters`, `syncedPlugins`, `tagColors`. Stored: `localStorage trellis-plugins-v1`, `trellis-plugins-v1`. Tests: plugins-switch.smoke.js, wave5-big.smoke.js.
- `js/integrations/obsidian-vault.js` (start-up): Obsidian vault at start-up. Registers: `COMPLETE_HOOKS`, `Hooks: task:reopened`. Strings: `lzf.*`, `w5b.*`. Tests: wave5-big.smoke.js, wave6-data.smoke.js.
- `js/integrations/issue-sources.js` (start-up): Gitea and Redmine issue sources. ACT: `w5b-wl-up`, `w5b-wl-task`. Registers: `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `SOURCE_LABELS ×2`, `GX.SOURCES: gitea, redmine`. Strings: `w12u.*`. Tests: wave5-big.smoke.js.
- `js/integrations/issue-sources-section.js` (lazy, loaded by `js/integrations/issue-sources.js Lazy.group("w5b-wl")`): Settings → Integrations → Worklogs: the section's HTML (section w5b-wl), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/integrations/issue-sources.js, which hands the names it needs over in Lazy.ctx("w5b-wl").
- `js/integrations/planner-plan-bucket.js` (start-up): Microsoft Planner: default plan and bucket per source, in Settings → Integrations (W6D; prefix w6d). Loads at start-up (index.html). ACT: w6d-pl-load, w6d-pl-plan, … ACT: `w6d-pl-load`, `w6d-pl-plan`, `w6d-pl-bucket`. Registers: `SETTINGS_SECTIONS`, `Layer points: settings:w6d-planner.html`. Tests: wave6-data.smoke.js.
- `js/integrations/plugin-api-folders.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`): OmniFocus plug-in API. Registers: `PLUGIN_BOOT`. Settings written: `areas`, `filters`, `tagMeta`. Tests: plugins-switch.smoke.js, wave6-data.smoke.js.
- `js/integrations/plugin-commands.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`): Plug-in commands in the palette and task menu, and the plug-in catalogue in Settings (W7D. ACT: `ox-plg-run`, `w7d-cat-install`, `w7d-cat-remove`. Registers: `PLUGIN_BOOT`, `Layers: plugin:command`. Stored: `layout sort:`. Tests: plugins-switch.smoke.js, wave7-data.smoke.js.
- `js/integrations/plugin-objects.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`): Plug-in object model and limits (W9D. Registers: `PLUGIN_BOOT`, `Layers: orgx:pluginTask, plugin:projects.update`. Tests: plugins-switch.smoke.js, wave9-data.smoke.js.
- `js/integrations/microsoft-planner.js` (start-up): Microsoft Planner: tasks assigned to me, their plan on the row (W9D; prefix w9d). Loads at start-up (index.html). ACT: form:w9d-me, w9d-pl-un. Registers: ROUTES, … ACT: `form:w9d-me`, `w9d-pl-un`. Registers: `ROUTES`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`, `BODY`, `Layers: settings:w6d-planner.html`. Settings written: `myName (not in SYNC_KEYS)`. Routes: `assigned`. Tests: wave9-data.smoke.js.
- `js/integrations/tracker-sources.js` (lazy, loaded by `js/integrations/task-sources.js Lazy.group("trackers")`): Jira, OpenProject, Azure DevOps, Linear sources (pure. Registers: `AFTER`, `Layers: act:form:gx-src-add`. Tests: features.smoke.js, startup-split.test.js, wave10-int.smoke.js, wave10-int.test.js.
- `js/integrations/automation.js` (start-up): Automation: outgoing webhooks, incoming URLs, Slack digest (prefix w10i). Loads at start-up (index.html). ACT: w10i-hooks-load, form:w10i-hook-add, w10i-hook-del, … ACT: `w10i-hooks-load`, `form:w10i-hook-add`, `w10i-hook-del`, `w10i-hook-test`, `form:w10i-in-add`, `w10i-in-del`, `form:w10i-slack`, `w10i-slack-now`, `w10i-slack-off`. Registers: `SETTINGS_SECTIONS`, the Lazy group "slack" (`Lazy.settings` section `w10i-slack`), `TASK_MENU` (Send to Slack, only once the server has a Slack webhook: device meta `w10iSlack`). Tests: wave10-int.smoke.js, d-integrations.smoke.js.
- `js/integrations/automation-settings.js` (lazy, loaded by `js/integrations/automation.js Lazy.group("w10i-hooks")`): Settings → Integrations → Automation (prefix w10i): outgoing webhooks, incoming URLs and the Slack daily digest, through the sync server's /v1/hooks. The section's HTML (Lazy.ctx("w10i-hooks")) and its buttons' handlers (ACT w10i-hooks-load, form:w10i-hook-add, w10i-hook-del, w10i-hook-test, form:w10i-in-add, w10i-in-del, form:w10i-slack, w10i-slack-now, w10i-slack-off).
- `js/integrations/slack.js` (lazy, loaded by `js/integrations/automation.js Lazy.group("slack")`): Slack beyond the daily digest, through the sync server: reminders posted when due, Send to Slack from the task menu (the device renders the message), capture from a Slack app's slash command / message action (signing secret and request URL kept on the server, `POST /slack/in/<secret>` verified with Slack's v0 signature). ACT: `w10i-slk-load`, `w10i-slk-rem`, `form:w10i-slk-cap`, `w10i-slk-cap-off`. Globals: `W10IUI.slackHTML`, `W10IUI.slackSend`. Strings: `w10i.slk*`. Tests: d-integrations.smoke.js, server/test/d-integrations.test.js.
- `js/integrations/nextcloud.js` (lazy, loaded by `js/integrations/automation.js Lazy.group("nextcloud")`): Nextcloud and other CalDAV accounts, Talk and Matrix notices and the openDesk / La Suite checklist, all through the sync server (`/v1/nextcloud`, `/v1/chat-notify`, `/v1/suites`, server/src/int-nextcloud.js). Connect with Nextcloud Login Flow v2 (no password typed into Trellis); per calendar Off / Tasks / Calendar events; Deck as a task source; backups to a Nextcloud folder; the task menu's "Link a Nextcloud file" (META flag `qncFiles`). ACT: `qnc-load`, `form:qnc-login`, `form:qnc-caldav`, `qnc-mode`, `qnc-proj`, `qnc-evproj`, `qnc-evinbox`, `qnc-auto`, `qnc-sync`, `qnc-discover`, `qnc-deck`, `qnc-del`, `qnc-bk-on`, `form:qnc-bk`, `qnc-bk-now`, `form:qnc-talk`, `form:qnc-mx`, `qnc-chat-test`, `qnc-chat-off`, `qnc-pick-dir`, `qnc-pick-file`. Globals: `W10IUI.qncHTML`, `W10IUI.qncPick`. Strings: `qnc.*`. Tests: nextcloud.smoke.js, server/test/nextcloud.test.js.
- `js/integrations/omniproject.js` (lazy, loaded by `js/integrations/automation.js Lazy.group("omniproject")`, after `lib/omniproject-source.js`): OmniProject, the hub over Jira, ServiceNow, SAP and its other connectors, through the sync server (server/src/int-omniproject.js): connect (address, API token sent once, your assignee name), the source's items as linked tasks, reminders through OmniProject's notification routing (Slack webhook fallback) and a signed refresh webhook. Settings section `omni-hub`. ACT: `omni-load`, `form:omni-connect`, `omni-sync`, `omni-off`, `omni-cat`, `form:omni-notify`, `omni-ntest`, `form:omni-hook`, `omni-hook-off`. Globals: `W10IUI.omni`, `W10IUI.omniHTML`. Strings: `omni.*`. Tests: qc-omniproject.test.js, server/test/omniproject.test.js.
- `lib/omniproject-source.js` (lazy, loaded before `js/integrations/omniproject.js`; vendored by the server as vendor/omniproject-source.js): OmniProject as a task source on the GX.SOURCES contract (fetch, close / reopen write-back), pure UMD, no DOM, every request through GX.http with the caller's fetch. Global: `TrellisOmniSource`. Tests: qc-omniproject.test.js.
- `js/integrations/workspace.js` (lazy, loaded by `js/integrations/automation.js Lazy.group("workspace")`): Microsoft 365 and Google Workspace through the sync server (server/src/int-ws.js; tokens never reach the device): connect (sign-in in a new tab), Outlook calendar for dated tasks, To Do / Calendar push, Gmail to Inbox, Teams / Google Chat digests, and the task menu's "Link a cloud file" (META flag `qwsLink`). Settings section `qws-ws`. ACT: `qws-load`, `qws-connect`, `qws-disconnect`, `qws-cal`, `qws-cal-sync`, `qws-gmail`, `qws-gmail-now`, `qws-gwatch`, `qws-subs`, `form:qws-chat`, `qws-chat-test`, `qws-chat-off`, `form:qws-link`. Globals: `W10IUI.ws`, `W10IUI.wsHTML`, `W10IUI.wsLink`. Strings: `qws.*`. Tests: workspace-connections.smoke.js, server/test/workspace-connections.test.js.
- `js/integrations/plugin-packages.js` (lazy, loaded by `js/integrations/plugins.js Lazy.group("plugins")`): Plug-in packages (pure. ACT: `w10i-plg-file`, `form:w10i-plg-url`, `w10i-plg-cancel`, `w10i-plg-install`, `form:w10i-idx`, `w10i-idx-load`, `w10i-idx-reset`, `w10i-cat-pick`. Tests: plugins-switch.smoke.js, redteam-client2.smoke.js, wave10-int.smoke.js, wave10-int.test.js.
- `js/integrations/issue-providers.js` (start-up): Issue providers: Jira / OpenProject worklogs through the sync server, ClickUp / Trello / Deck and Bugwarrior trackers loaded on first use (prefix w12u). Loads at … Registers: `AFTER`. Tests: wave12-ui.smoke.js.
- `js/integrations/issue-sources-more.js` (lazy, loaded by `js/integrations/issue-providers.js`; `W12S`): Trellis wave 12: more issue providers on the GX.SOURCES contract (Super Productivity SP-D07: ClickUp, Trello as an issue provider, Nextcloud Deck). Pure module (no DOM): … Tests: wave12-ui.smoke.js.
- `js/integrations/jira-omni.js` (lazy, loaded by `js/integrations/connectors.js Lazy.group("connectors")`; `Integrations`): Trellis integrations: Jira (through the viewer's Atlassian connector in claude.ai, MCP tools JIRA_TOOLS), OpenProject CSV (import and export), OmniFocus CSV / JSON and … Settings written: `areas`, `jira (not in SYNC_KEYS)`, `openproject (not in SYNC_KEYS)`. Tests: audit8-app.smoke.js*, bench-features.smoke.js*, choices.smoke.js*, features.smoke.js, globals.smoke.js, integrations-extra.smoke.js*, integrations.smoke.js*, taskwarrior-b.smoke.js*, taskwarrior-r4.smoke.js*, native-shell.smoke.js*, wave10-int.smoke.js*, wave12-ui.smoke.js*.
- `js/integrations/obsidian-watch.js` (lazy, loaded by `js/integrations/obsidian-vault.js Lazy.group("obsidian")`): Obsidian vault: watch a vault folder and write completions back (File System Access API; prefix w5b, strings w5b.obs*). Part 1 is pure (W5B in the page, module.exports … ACT: `w5b-obs-pick`, `w5b-obs-again`, `w5b-obs-scan`, `w5b-obs-off`, `w5b-obs-opt`. Stored: `IndexedDB w5b-obs`. Tests: features.smoke.js.
- `lib/bw-sources.js` (lazy, loaded by `js/integrations/issue-providers.js`; `TrellisBwSources`): Issue trackers from Bugwarrior's documented service list (Taskwarrior audit row 203), on the GX.SOURCES contract of js/integrations/sources.js. Tests: taskwarrior-r4.smoke.js.

**See also:** [Plug-in attributes (UDA) and user shortcuts](#plug-in-attributes-uda-and-user-shortcuts) (taskwarrior: the UDA field plug-ins and sources fill); [Dropbox](#dropbox) (sync).

#### Google Tasks sync

Two-way sync of chosen Google Tasks lists with Trellis outside claude.ai (setup: docs/google-tasks.md; tests HGT-Uxx in
app/test/google-tasks.test.js, HGT-Sxx in app/test/google-tasks.smoke.js against the Tasks API of test/fixtures/fake-google.js).

- **Account.** The Google account of two-way calendar sync (device meta `gxGoogle`, js/calendar/google-calendar.js; the
  apps' keychain entry `gcal-refresh`). Its stored `scope` is what Google granted (`GX` token responses keep `scope`; a sign-in
  from before that holds the Calendar scope only). The Tasks scope `https://www.googleapis.com/auth/tasks` is asked for only
  from the Google Tasks section (`gx-gcal-signin` with `data-v="tasks"`) or while `gxTasks.on`; every Google authorize URL
  carries `include_granted_scopes=true`, so the new token covers both. A calendar-only sign-in keeps working untouched.
- **Settings** `gxTasks` (this device, not in `SYNC_KEYS`): `{on, direction: "two" | "import", auto, known: [{id, title}],
  lists: {listId: {on, title, target (project id; "" = Inbox; "new" = make a project named after the list on the next run),
  since (updatedMin cursor), fullAt}}, lastRun, lastResult}`.
- **Task field** `t.gxTasks = {id, list, sig, rsig, upd, etag, pos, parent, ord, at}` (synced with the task, like `t.gxCal`):
  the Google task it is linked to, the signatures of both sides at the last sync, Google's position and parent, and the
  Trellis `order` then.
- **Mapping.** title, notes (≤ 8192), done ↔ completed, due date ↔ due (date only; a Trellis time of day is kept), the
  subtask relation ↔ parent (one level in Google: deeper subtasks go under their top linked ancestor), `order` ↔ position.
  A pull writes only these fields, through `updateTask` / `completeTask` / `reopenTask` / `relateTasks` (activity by
  "Google Tasks"). Completed Google tasks are not imported; new open Trellis tasks of a list's project (or Inbox tasks, for a
  list mapped to the Inbox) are created in Google.
- **Runs.** Each list: full listing when it has no cursor or the last full one is a day old, else `updatedMin` with
  `showDeleted`, `showHidden` and `showCompleted`; trashed here → deleted there (two-way; live subtasks are moved to the top
  level first), deleted there → Trellis Trash; both changed → the newer change wins (Google's `updated` vs `updatedAt`) and
  the losing version is logged in the task's activity; an edit here after a remote delete puts the task back. Import-only
  never writes to Google. Sign-in, scope and network failures stop the run; others are counted in `errors`.
- **Loading.** The Lazy group "gtasks" (section 5), with automatic runs every 15 minutes and 20 s after an edit to a linked
  or targeted task (after one sync started by hand), like two-way calendar sync.

#### Plug-ins

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

Routes: `activity` (activity log across projects), `tag-<encoded tag>` (one tag's tasks, nested tags included).
Plugins (Settings → Integrations): stored per device in localStorage `trellis-plugins-v1`, off by default (since wave 5 a plug-in can be shared on purpose through `settings.syncedPlugins`; each device must allow it, see “Wave 5”);
each runs in `<iframe sandbox="allow-scripts">` and calls a checked postMessage API (tasks.list/add/update/complete,
projects.list, toast, command, on("taskCompleted")).

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
settings.syncedPlugins: [{id, name, code, hash, by, updatedAt}]    // SYNC_KEYS: plug-ins shared on purpose
```

**Per device (not synced)**: localStorage `w5b-plg-ok-v1` {pluginId: code hash} (shared plug-ins this device allowed),
`w5b-obs-v1` {group, requiredTag,
writeBack, vault}; IndexedDB `w5b-obs` (the vault folder handle); layout pref `w5bBgSync` (default on); device meta `w5bTrello`
{key, token}.

**Plug-ins** (js/integrations/plugin-runner.js runs them; the "plugins" Lazy group, section 5): `OrgPlugins.API` gained projects.add / update / complete, tags.list / rename,
perspectives.list / add / open / tasks and ui.alert / confirm / prompt / form (calls may return promises; dialogs name the
plug-in). `PLUGIN_BOOT` entries (before restructure step 5, `window.OXPLG_BOOT`) extend the iframe's `trellis` object; `window.OXPLG_EXTRA()` adds shared plug-ins that this device
allowed with the current code hash. Still `sandbox="allow-scripts"`, off by default per device.

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- Plug-in API adds `trellis.folders.{list,add,update,move}`, `trellis.tags.{tree,setParent}`,
  `trellis.perspectives.{rules,update,remove}`; filter objects may carry `rules: {match, rules:[{field, op, value, not}]}`.

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

Plug-in API (OrgPlugins.API): task objects also carry flagged / starred, focused, recurrence, repeat, rrule, reminders, reviewAt,
attachments (metadata), createdAt / updatedAt / completedAt; tasks.add / update validate the full model (W9D.modelFields): unknown
fields and changed read-only fields are errors and nothing is applied. New calls: tasks.addMany / updateMany (≤ 100 items), tasks.page
(query, {offset, limit ≤ 500}), limits(); projects.update takes reviewEvery and rejects unknown fields. New tasks: 500 a minute.

#### Obsidian vault

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

```
task.obsVault: vault name           // task imported by the Obsidian watcher (deleted notes remove these tasks)
```

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- Obsidian watch: `IOX.obsidian(files, {keepTags: true})` keeps inline #tags in titles (ids hash the tag-free text).

#### Issue sources

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Issue sources**: `GX.SOURCES.gitea` / `GX.SOURCES.redmine` (needs baseUrl + token) and `comment(p, ref, body, o)` on
github / gitlab / gitea, `timeEntry(...)` on redmine, used by the worklog upload. Labels come from `SOURCE_LABELS` (before restructure step 5, `window.GX_SRC_LABELS()`).
The sync server's source runner (vendored sources.js) does not include Gitea / Redmine.

*From the old contract, "Plug-in attributes, user shortcuts and more issue trackers (lib/uda.js TrellisUda, js/taskwarrior/shortcuts.js TW4U, lib/bw-sources.js TrellisBwSources; prefix tw4)":*

- **Issue trackers (row 203).** `TrellisBwSources.installSources(GX)` adds `youtrack`, `bugzilla`, `pagure`, `taiga`,
  `phabricator`, `todoist`, `kanboard`, `shortcut`, `trac` to GX.SOURCES (same contract: `fetch(p, o)` → items,
  `close` / `reopen(p, item, o)`; `p` = the saved source {baseUrl, token, user, …}). Optional per-source settings:
  YouTrack `query` (default `for: me`), `closeCommand` / `reopenCommand` (default `State Fixed` / `State Open`); Bugzilla
  `reopenStatus` (default `CONFIRMED`); Phabricator `closeStatus` (default `resolved`). The account field (`user`) is the
  login for Bugzilla (else `GET /rest/whoami`), Pagure (else `POST /api/0/-/whoami`), Kanboard and Trac.
  - In the page, js/integrations/issue-providers.js registers a stand-in per type (`{stub: true, bw: true, label, system, webName, needs*}`)
    whose fetch / close / reopen load js/integrations/issue-sources-more.js and lib/bw-sources.js (`W12U.loadSources()`) and hand over;
    `js/integrations/issue-sources-more.js` is no longer a start-up script. A web page runs every type with a `webName` on the sync server
    (js/integrations/tracker-sources.js `serverRunner`). Labels: `w12u.srcBw` "{name}: assigned to me".
  - Server: vendor/bw-sources.js (server/scripts/vendor.js), types listed in `GET /v1/integrations` `sourceTypes`.
    src/safe-fetch.js on a redirect to another origin also drops `X-BUGZILLA-API-KEY` and `Shortcut-Token`, and refuses
    to follow when the request has a body (a 307 / 308 would resend it; Conduit's `api.token` is a form field).

#### Microsoft Planner and OneDrive

*From the old contract, "Wave-6 data fixes (wave6-data.js, prefix w6d)":*

- Planner sources: `src.planId` / `src.bucketId` (Settings → Integrations → "Microsoft Planner: new tasks"); with a plan,
  `GX.SOURCES.planner.pushFor(src)` is `true` (create / delete in Planner), otherwise `"edit"`.
- OneDrive reads use `@microsoft.graph.downloadUrl` without the Authorization header (fallback: `/content`).

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

```
gx source.includeUnassigned: bool  // Planner: import the default plan's unassigned tasks (default off); ext.ref carries planId, plan,
                                   // bucketId, bucket, mine, unassigned
```

#### E-mail in

*From the old contract, "Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)":*

- **Mail charsets (G1).** `parseRaw(raw)` takes the message as a Buffer (bytes kept: the IMAP watcher and `message/rfc822`
  webhook bodies pass it so) or a string (taken as UTF-8 text). `decodeText(bytes, charset)` = TextDecoder(charset); none, US-ASCII
  or an unknown label → UTF-8 if valid, else windows-1252. `decodeBody(body, transferEncoding, charset)` undoes base64 /
  quoted-printable first. `decodeWords(header)` decodes RFC 2047 words by charset, joins adjacent words (whitespace between them
  dropped, also across folds; same-charset words decoded together) and reads the bytes between them like an unknown charset.
- **Mail images stay text (NET-02).** Notes made from mail (`emailToTask`, the IMAP watcher's `mailToTask` / `headerOnlyTask`)
  pass through `inertImages(text)`: `![` → `!\[` and `<img` / `<image` → `&lt;img`, so the app's Markdown renderer shows the
  sender's image syntax as text and opening the task loads nothing from the sender's server (no read-receipt pixel).
  `<video` `<audio` `<source` `<picture` `<object` `<embed` `<iframe` `<link` are escaped the same way, and a Markdown link's title
  is dropped (`[x](url "pdf")` → `[x](url)`), so the block editor's embed lines (`"pdf"` object, `"card"` link-preview fetch,
  `"video"` / `"audio"` players, `"file"`) stay plain links (R19 follow-up; server/test/net-sec.test.js NSS-02b).

<a id="feature-io"></a>

### 6.12 io: Import, export, PDF, backups and recovery snapshots

Folder `app/js/io` ([code map](../docs/CODEMAP.md#area-io)). Files in and out.

Files in and out: importers (Node-testable `Importers`, `IOX` / `IOXUI`), export formats, the backup ZIP, automatic backups and recovery snapshots, PDF export, imports by signing in (Trello, Microsoft To Do), Outlook Tasks CSV.

**At a glance** (`node scripts/contract-check.js --glance io` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/io/zip.js` (start-up; `Zip`): Trellis ZIP reader for imports (Todoist, TickTick, DGT GTD and OmniFocus backups) Tests: page-tree.smoke.js*, docs-io.smoke.js, globals.smoke.js*, helpers.test.js, io-extra.smoke.js*, io-extra.test.js, io-more.smoke.js, mindwtr-gaps.smoke.js, home-analytics.test.js, files-safety.smoke.js*, redteam-client3.smoke.js, wave10-int.smoke.js, wave10-int.test.js, render-safety.test.js, csl-citations.smoke.js*, wave5-data.smoke.js*, wave9-data.smoke.js*, workspaces-scope.smoke.js*, zettel.smoke.js*, zip.test.js.
- `js/io/recovery-snapshots.js` (start-up): Debug log, recovery snapshots, archive retention, attachment cleanup. ACT: `dlog-toggle`, `dlog-view`, `dlog-copy`, `dlog-clear`, `rec-take`, `rec-del`, `rec-restore`, `att-orphans`, `ret-confirm`. Registers: `SETTINGS_SECTIONS ×2`, `Layers: act:bulk-trash, act:trash-bulk-purge, act:trash-empty`. Settings written: `archiveRetentionDays`, `pages`. Stored: `layout debugLog`, `trellis-debug-log-v1`, `trellis-recovery-v1`. Tests: mindwtr-gaps.smoke.js, r12.smoke.js.
- `js/io/recovery-settings.js` (lazy, loaded by `js/io/recovery-snapshots.js Lazy.group("mg-settings")`): Settings → About → Debug log and Settings → Data → Recovery snapshots (prefix mg): the two sections' HTML and their buttons (ACT dlog-toggle, dlog-view, dlog-copy, dlog-clear, rec-take, rec-del, rec-restore, att-orphans: unused attachment cleanup). Recording the log, taking and restoring snapshots stay at start-up in js/io/recovery-snapshots.js, which shares them through Lazy.ctx("mg-settings").
- `js/io/import-ui.js` (start-up; `IOXUI`): Settings → Data → More importers. ACT: `io-int-undo`, `io-int-keep`, `sf-export`, `sf-pick`, `sf-import`. Registers: `SETTINGS_SECTIONS ×3`, `SYNC_HOOKS.start`, `Store.on ×2`, `Store.intercept`. Settings written: `filters`. Stored: `layout ioExpWsOnly`. Strings: `lzf.*`, `sf.*`; the sections' HTML is `js/io/import-settings.js`. Tests: extension-order.smoke.js*, features.smoke.js*, globals.smoke.js, inbox-mode.smoke.js*, io-extra.smoke.js, io-extra.test.js, r11.smoke.js, r12.smoke.js, r2-bugs.smoke.js*, settings-file.smoke.js, taskwarrior-big.smoke.js*, w13-cal.smoke.js*, wave5-data.smoke.js*, wave6-data.smoke.js*, workspaces-scope.smoke.js*.
- `js/io/backups.js` (start-up): Automatic backups (prefix io, strings io.*; part of IOXUI): on a schedule (Settings → Data → Automatic backups: on by default, daily, keep 7) a JSON backup of every … ACT: `io-bk-folder`, `io-bk-folder-perm`, `io-bk-folder-off`, `io-bk-set`, `io-bk-now`, `io-bk-dl`, `io-bk-del`, `io-bk-restore`. Registers: `SETTINGS_SECTIONS`, `SWEEP_HOOKS`. Stored: `IndexedDB trellis-autobackup-v1`, `layout ioBackup`, `layout ioBackupAt`, `trellis-autobackup-v1`. Tests: io-extra.smoke.js, io-extra.test.js.
- `js/io/backups-settings.js` (lazy, loaded by `js/io/backups.js Lazy.group("io-backup")`): Settings → Data → Automatic backups (prefix io, part of ImportUI): the section's HTML, its buttons (ACT io-bk-folder, io-bk-folder-perm, io-bk-folder-off, io-bk-set, io-bk-now, io-bk-dl, io-bk-del, io-bk-restore) and restoring a backup. The schedule, the backup store and the folder copies stay at start-up in js/io/backups.js, which shares them through Lazy.ctx("io-backup").
- `js/io/sign-in-import.js` (start-up): Trello and Microsoft To Do import by signing in (pure. ACT: `form:w5b-tr-key`, `w5b-tr-signin`, `w5b-tr-boards`, `w5b-tr-import`, `w5b-ms-signin`, `w5b-ms-import`. Registers: `SETTINGS_SECTIONS`, `DRAWER_AFTER`, `Hooks: render:end`. Stored: `localStorage w5bTrelloHandoff`, `localStorage w5bTrelloPendingAt`. Tests: redteam-client.smoke.js, wave5-big.smoke.js.
- `js/io/sign-in-import-settings.js` (lazy, loaded by `js/io/sign-in-import.js Lazy.group("w5b-imp")`): Settings → Data → Import by signing in (prefix w5b, part of W5BUI): Trello (API key, sign-in, boards, import) and Microsoft To Do (import through the Microsoft account of Settings → Integrations). The section's HTML and its buttons' handlers (ACT form:w5b-tr-key, w5b-tr-signin, w5b-tr-boards, w5b-tr-import, w5b-ms-signin, w5b-ms-import).
- `js/io/trello-handoff.js` (start-up; `W7D`): Trello sign-in hand-off between tabs (W7D. ACT: `w7d-tr-close`. Stored: `localStorage w5bTrelloHandoff`, `localStorage w5bTrelloPendingAt`. Tests: page-tree.smoke.js*, extension-order.smoke.js*, globals.smoke.js*, files-safety.smoke.js*, redteam-client.smoke.js*, redteam-crypto2.smoke.js*, taskwarrior-r4.smoke.js*, track-sync.smoke.js*, w13-cal.smoke.js*, w13-wave-e.smoke.js*, wave10-data.smoke.js*, live-upload-switch.smoke.js*, csl-citations.smoke.js*, wave7-data.smoke.js, lunar-calendar.test.js*, wave9-data.smoke.js*, wave9-pages.smoke.js*.
- `js/io/pdf-writer.js` (lazy, loaded by `js/io/pdf-unicode.js` and the "cite" group; `Wave9Pages`): Built-in PDF writer, pure. Tests: wave9-pages.smoke.js, wave9-pages.test.js.
- `js/io/pdf-export.js` (start-up): Export a page as PDF with the built-in writer, from the page's More dialog (W9P. ACT: `w9p-pdf`. Registers: `Layers: act:afp-more`. Tests: wave9-pages.smoke.js.
- `js/io/export-zip.js` (start-up; `IOPS`): Export everything as one ZIP and restore it. ACT: `w9d-zip`, `w9d-zip-restore`, `w9d-trash`, `w9d-keep`. Registers: `AFTER`, `SETTINGS_SECTIONS`. Settings written: `keepTrackingOnDone`, `trashDays`, `trashDaysSet (not in SYNC_KEYS)`. Strings: `afp.*`, `iop.*`, `vx.*`. Tests: io-more.smoke.js, wave9-data.smoke.js.
- `js/io/pdf-unicode.js` (start-up): PDF export with an embedded Unicode font (W10A. ACT: `w9p-pdf`. Tests: wave10-ai.smoke.js.
- `js/io/export-formats.js` (lazy, loaded by `js/io/import-ui.js Lazy.group("importers")`): Settings → Data → Export formats. ACT: `io-export-taskpaper`, `io-export-html`, `io-exp-done`, `io-exp-ws`, `io-export-todoist`, `io-export-template`. Stored: `layout ioExpDone`, `layout ioExpWsOnly`. Tests: features.smoke.js, io-extra.smoke.js, io-extra.test.js, workspaces-scope.smoke.js.
- `js/io/diagnostics.js` (lazy, loaded by `js/sync/sync-settings.js`; `Diagnostics`): Opt-in diagnostic report for beta testers, built only when asked, shown for review and never sent. ACT: `dgr-copy`, `dgr-save`. Tests: diagnostics.smoke.js.
- `js/io/export-zip-core.js` (lazy, loaded by `js/io/export-zip.js`, `js/io/io-more-core.js`): Export everything as one ZIP and restore it, the part loaded on first use (W9D.
- `js/io/import-preview.js` (lazy, loaded by `js/io/import-ui.js Lazy.group("importers")`): Settings → Data → More importers, the part loaded on first use (Lazy group "importers", registered by js/io/import-ui.js, after js/io/importers.js and … ACT: `io-file`, `io-obs-opt`, `io-dupes`, `io-apply`, `io-cancel`, `io-undo`, `form:io-planka`. Strings: `w13c.*`. Tests: features.smoke.js.
- `js/io/import-settings.js` (lazy, loaded by `js/review/flows.js Lazy.group("settingspage")`): Settings → Data → More importers and Export formats, the HTML of the two sections (`IOXUI.importHTML`, `IOXUI.exportHTML`); `js/io/import-ui.js` registers the sections at start-up. Stored: `layout ioExpDone`, `layout ioExpWsOnly`. Strings: `io.*`, `w13c.*`, `xo.*`. Tests: io-extra.smoke.js, r11.smoke.js, r12.smoke.js, settings-file.smoke.js.
- `js/io/importers-more.js` (lazy, loaded by `js/io/import-ui.js Lazy.group("importers")`; `IOX`): More importers and export formats (IOX. Tests: extension-order.smoke.js*, features.smoke.js, globals.smoke.js*, io-extra.smoke.js, io-extra.test.js, taskwarrior.test.js, wave6-data.smoke.js*.
- `js/io/importers.js` (lazy, loaded by `js/io/import-ui.js Lazy.group("importers")`; `Importers`): Trellis importers — pure functions: input text (+ context) -> import plan. Written from the public documentation of Mindwtr / Vikunja only (behaviour), no source code … Tests: extension-order.smoke.js*, features.smoke.js, globals.smoke.js, importers.test.js, integrations.test.js, io-extra.smoke.js*, io-extra.test.js, tracker-importers.test.js, safe-json.test.js, sync-merge.test.js, taskwarrior-r4.smoke.js*, taskwarrior.test.js, ui-calendar.smoke.js, ui-flows.smoke.js, w13-tasks.smoke.js*, render-safety.smoke.js*, wave5-data.smoke.js*.
- `js/io/io-look.js` (lazy, loaded by `js/io/export-zip.js`; `IOPL`): Shortcut map file and wallpaper. ACT: `iop-km-apply`, `iop-wp-set`, `iop-wp-col`, `iop-wp-grad`, `iop-wp-dim`, `iop-wp-up`. Settings written: `keyMap`, `keyPreset`, `wallpaper`. Stored: `layout w5bBgSync`. Strings: `bulk.*`, `common.*`, `iop.*`, `ux.*`.
- `js/io/io-more-core.js` (lazy, loaded by `js/io/export-zip.js`; `IOP`): Bear / OneNote import, whole-space Markdown export, CSV as a collection and the web clipper. ACT: `form:iop-clip`. Strings: `afd.*`, `afp.*`, `common.*`, `drawer.*`, `dx.*`, `gx.*`, `iop.*`, `om.*`, `plx.*`, `sort.*`, `sub.*`, `ux.*`. Tests: io-more.smoke.js*.
- `js/io/clickup-csv.js` (lazy, in the Lazy group "importers" of `js/io/import-ui.js`, after `js/io/importers-more.js`): `ImportFormats.clickupCSV(text, {name, now})`, a ClickUp CSV export as an import plan (lists as projects, statuses as sections, subtasks by Parent ID; `ext.system` "clickup", import ids `clickup:<Task ID>`). Import source kind `clickup` (`data-act-change="io-import-clickup"`, the card in `js/io/import-settings.js`, the dispatch in `js/io/import-preview.js`). `ImportFormats.kit` gains `section`. Strings: `plx.cu.*`. Tests: `test/clickup-import.test.js` CU-01, CU-02; `test/industry-gaps.smoke.js` IG-40.
- `js/io/outlook-tasks.js` (lazy, loaded by `js/tasks/link-titles.js`): Microsoft To Do from a classic Outlook Tasks CSV export (lazy. Strings: `w13c.*`. Tests: outlook-tasks-import.test.js.
- `js/io/pdf-unicode-writer.js` (lazy, loaded by `js/io/pdf-unicode.js`): PDF export with an embedded Unicode font (subset on the device), images and table grid lines, around the built-in writer (W10A. Strings: `w9p.*`.
- `js/io/settings-file.js` (lazy, loaded by `js/io/import-ui.js`, `js/settings/presets.js`): Settings file (prefix sf; strings sf.*; CONTRACT.md "Settings file", docs/settings-file.md): Settings → Data → Export settings / Import settings. Loaded on demand … ACT: `sf-apply`. Settings written: `quickAddModeChosen (not in SYNC_KEYS)`, `trashDaysSet (not in SYNC_KEYS)`. Strings: `common.*`, `settings.*`, `sf.*`, `w13a.*`. Tests: settings-file.smoke.js.

**Loading.** The parsers (js/io/importers.js `Importers`, js/io/importers-more.js `IOX`), reading import files and the preview (js/io/import-preview.js) and the export formats (js/io/export-formats.js) are the Lazy group "importers" (section 5 "Lazy groups"; Features → Importers and export formats, `featImporters`, on by default), loaded on first use. js/io/import-ui.js stays at start-up: `IOXUI.deliver` / `dataNow`, applying and undoing plans, the interrupted-import offer, the More importers and Export formats sections (hidden while the feature is off) and the ACT stubs. Every other caller runs `await Lazy.use("importers")` (or `Lazy.load`) first; the connectors group names it in `needs`. Backups work with the feature off: the schedule is in js/io/backups.js and a restore loads the group.

**See also:** [Undo journal and timers (red team round 12)](#undo-journal-and-timers-red-team-round-12) (taskwarrior: the journal an import writes).

#### Imports by signing in

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Imports by signing in**: Trello REST (`/members/me/boards`, `/boards/<id>?lists&cards&checklists…`) and Microsoft Graph To Do
lists feed IOX.trello / IOX.msTodo and the usual preview (`IOXUI.preview`).

#### Backup ZIP

*From the old contract, "Wave 9 data (wave9-data.js, prefix w9d)":*

Export: `W9D.buildZip()` → {bytes, manifest} (backup.json, manifest.json, attachments/<owner>/<id>-<name>; owner and attachment ids reduced to `[A-Za-z0-9_-]` and the name to one segment, so no entry has a `..` or `/` from synced data: R19-06, test R19F-02). `Zip.write` itself never writes a `.` or `..` segment (each becomes `_`) or a leading `/`, whoever builds the names, and the page tree export (js/notes/pages.js `afp-exp-zip`) turns a title made only of dots into `_` so its relative links match (R19-10, test R19F-06); `W9D.restoreZip(file)`.

#### PDF export

*From the old contract, "Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (wave9-pages.js, prefix w9p)":*

- **PDF**: page More menu → Export as PDF (`ACT["w9p-pdf"]`, `W9P.pagePdf(id)`, pure `Wave9Pages.PDF.build(title, md)` → `{bytes, pages, bad}`):
  PDF 1.4, A4, Helvetica / Helvetica-Bold / Helvetica-Oblique / Courier with WinAnsi text, headings, lists, to-dos, quotes, code, rules,
  tables as rows, page numbers; emoji and block ids are left out. Text outside WinAnsi (`bad`) falls back to the print dialog.

#### Import workspace, undo and recovery (red team round 12)

*From the old contract, "Red team round 12 (io-extra.js imports, js/taskwarrior/undo.js TWJ, org-extra.js OrgWs.hold, js/core/main.js, mindwtr-gaps.js)":*

Tests: test/r12.smoke.js (R12F-xx, R12S-01), server/test/redteam-r12.test.js (R12H-xx).

- **An import's workspace** is the one open when it starts (`rec.ws`). While it applies (`IOXUI.applyPlan`,
  `applyPlanAsync`) an interceptor at `Store.PRIO.INTERCEPT + 0.5` (after org-extra's stamp, before spaces' roleGuard) files
  every record it creates there, whatever `workspaceId` the plan carried; existing records keep theirs. `OrgWs.hold(msg)` →
  `release()`: while held, `OrgWs.switchTo` (returns false) and deleting a workspace are refused with the message; the
  sliced import holds it. A dialog holding an element with `data-modal-lock` is not closed by Escape, Ctrl+G or a click
  outside (the import progress dialog); if it is closed anyway, `#io-chip` shows the progress with Cancel.
- **Import undo** (Cancel, Ctrl+Z, the toast, "Undo import"): restores only what is still as the import left it
  (`rec.wrote`: each record's JSON as the import's slices committed it). Added tasks unchanged since are purged; changed
  ones go to the Trash. An updated task gets back each field that still holds the import's value; a field changed since is
  left. Records no longer in `rec.ws` are left. `rec.kept = {changed, fields, elsewhere}` feeds the report. The session's
  own undo expires at the next sync (`SYNC_HOOKS.start`, or a change set with origin `remote` / `sync`): then `undoAny`
  uses `TWJ.undoEntry(journalId, ws)`, the checked generic steps.

- **Interrupted import**: before the first slice the journal action (`unfinished: true`, written at once) and the meta key
  `ioImportRunning` = `{tab, ws, journalId, batch, src, at}` (heartbeat every 2 s) are stored; each slice appends its steps.
  At start-up a marker left by this tab, or one older than 10 s, opens "An import didn't finish" (`io-int-undo`: generic
  undo of the action, or trash the batch's tasks when the action is gone; `io-int-keep`: keep and close the action).

- **Recovery snapshots** too large for localStorage (`recoverySnapshots.lsMax`, default 5 M characters) are stored in
  IndexedDB `trellis-recovery` / `snaps` key `list` (flag `trellis-recovery-idb` in localStorage) and read back at start-up
  (`recoverySnapshots.ready`).

#### Outlook Tasks CSV

*From the old contract, "Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)":*

- **Outlook Tasks CSV (N6).** Settings → Data → More importers → "Microsoft To Do (Outlook)": `IOX.outlookTasksCSV(text,
  {fileName, plan, now, legacy})` (attached by js/io/outlook-tasks.js; it uses `IOX.kit`, and importers.js now exports
  `detectDateFormat`). One header table `W13CM.OL_COLS` (English and Simplified Chinese names per column; unknown columns
  ignored; another language → an error listing the expected headers). Bytes are read as UTF-8 (BOM or not) or UTF-16 LE / BE
  (`W13CM.decodeCsv`); replacement characters add a "save as CSV UTF-8" warning. subject → title (empty: skipped and
  counted, `plan.counts.skipped`), notes → notes, categories (`;` or `,`) → tags, priority High 3 / Low 1 / Normal 0,
  start / due → start / due (ISO preferred, else `detectDateFormat` over all three date columns; ambiguous → a warning with
  the reading), Completed or Complete = true / 100 → done with `completedAt` from Date Completed (local noon; missing →
  import time and a warning), "Waiting on someone else" → waiting, Deferred → someday, else next. Every task goes into one
  project named after the file (an active project of that name is reused). Each task has
  `importId = "outlook-csv:<file name>:<hash of title|start|due|status>"` and `ext = {system: "outlook-csv", id: "<file
  name>:<hash>"}`, so re-importing the file skips unchanged rows ("already imported") and imports changed rows as new tasks.
  Caps: 20 MB, 50,000 rows. Preview, Undo import and the journal are io-extra's.

#### Space export, clipper and wallpaper

*Parity round (theme io; prefix iop, strings `iop.*`). Rows FULL-AFFINE 146, 159; FULL-ANYTYPE 110, 116, 119, 122, 124. Tests: test/io-more.smoke.js (IOP-01…10).*

- **Start-up part** (the end of js/io/export-zip.js, so no new start-up file; global `IOPS = {core(), look(), clip, bm}`): Settings → Data "Bear, OneNote, CSV, export and
  clipper" (`iop-io`), Settings → Keyboard "Shortcut map file" (`iop-keys`), Settings → Appearance "Wallpaper" (`iop-wp`); lazy
  ACT names (`iop-bear`, `iop-onenote`, `iop-csv`, `iop-exp`, `iop-bm`, `iop-km-exp`, `iop-km-imp`, `iop-wp`) load
  js/io/io-more-core.js (`IOP`) or js/io/io-look.js (`IOPL`). An entry `unshift`ed into `AFP.importers` (before docs-io's Obsidian
  vault reader, since a Bear backup has `[[links]]`) takes `.bear2bk`, `.textpack`, `.textbundle`, `.bearnote`, `.mht(ml)` and a ZIP of
  TextBundles in Pages → Import too.
- **Bear** (`IOP.bear(files, parentId)`): a backup / TextPack / ZIP of `.textbundle` or `.bearnote` folders (`text.md|markdown|txt`,
  `info.json` `net.shinyfrog.bear` {creationDate, trashed}, `assets/`) or plain Markdown. Leading `# ` heading = title. Tags `#tag`,
  `#nested/tag`, `#multi word#` (not in code, headings or links) become doc tags (`DocsOrg.setTags`: the leaf and the full path); the
  note is filed under its first tag's path as nested pages inside a "Bear" page. `![](assets/…)` and Bear 1 `[image:…]` → data: images
  (docs-io's `dataUrlOf`, shrunk when large). Trashed notes are skipped; `createdAt` from creationDate.
- **OneNote** (`IOP.onenote`): `.mht` / `.mhtml` (OneNote for Windows: File → Export → Single File Web Page) is unpacked here
  (`IOP.mht(bytes)`: MIME multipart/related, base64 and quoted-printable, charset, images matched by Content-Location (full or file
  name) or `cid:`) and imported as an HTML page through `DXI.htmlToPage`; `.docx` (Export → Word) and `.html` use docs-io's readers.
  OneNote's `.onepkg` and the Mac app's PDF-only export are not read.
- **Imported pages hold remote images**: Bear, OneNote and clipped pages get `importId` (`bear:` / `onenote:` / `clip:` + hash), so
  `RTC.ext(page)` is true; the block editor now holds images of a page as it does for a task: `AFE.mount(host, {hold: () => record})`
  (js/notes/pages.js passes the page; js/notes/editor.js `held()` and the read-only render use `RTC.holdHTML` / `RTC.hold`). docs-io's
  HTML import reads the sanitised HTML in an inert document and hands the editor's converter `data-src` images (it copies nodes into
  the page, where an `<img src>` would be fetched).
- **Whole-space Markdown export** (`IOP.buildSpaceZip()` → `{bytes, count, files, missing}`; Settings → Data → Export (ZIP),
  `trellis-space[-<workspace>]-<date>.zip` through `DX.deliver`): every object of the open workspace (`OM.objects()`, every page incl.
  templates / slip-box / daily pages, every project and task) as `<Type plural>/<title>.md` (duplicates get the id's tail). YAML front
  matter: id, type, title, created, updated, task fields (status, due, start, context, assignee, priority, done), `project` / `parent`
  as relative paths, `tags`, `properties` (every value as its `PROP_TYPES` text; Object values as relative paths). `[[page:…]]`
  mentions and page cards become relative links; data: images and attachments (`W9D._z.attBytes`, the backup ZIP's reader) go to
  `files/<object id>/…` and are linked relatively (`attachment:<id>` references too); collections list their members, queries their
  current rows, projects their tasks as `- [ ]` links.
- **CSV as a collection** (`IOP.csvOpen(text, name)`, `IOP.csvCreate()`): options delimiter (auto , ; tab |), header row, transpose
  (`Importers.parseCSV`); one column is the title, every other column a new library property (`OM.createProp`) whose type
  `IOP.csvGuess(values)` proposes (checkbox, date, number, url, email, multi, select, else text) and the user can change or leave out;
  a preview of the first rows; then one object per row of the chosen type (`OM.createObject`) with its values (`PROP_TYPES[t].parse`;
  numbers with a decimal comma when the column uses one, dates in the column's detected order, select / multi options from the
  distinct values) and the properties as `lprops`, and a new collection (`OM.createObject("collection")`) with them as members and a
  grid view of the title and every new property. At most 5,000 rows.
- **Web clipper**: the bookmarklet (`IOP.bookmarklet()`, class `spv-bm-link` and the "add to Trellis" prefix, so js/security/sanitizer.js
  keeps its href) takes the selection, else `<article>` / `<main>` / `[role=main]` / the block with the most paragraph text, and opens
  `index.html?clip=1&ct=<title>&cu=<address>#clip=<nonce>` (a random nonce made on the page); that window posts
  `"trellis-clip-ready"` to its opener, which answers with `{trellisClip: {title, url, html (≤ 3 MB), sel, n: <nonce>}}` (target
  origin: the app's). The stub accepts only the first message from `window.opener` whose `n` equals the fragment's nonce (no nonce:
  none; security review v80), clears the query and fragment, and the dialog says "Sent by the page at <origin>" (`IOPS.clip.from`,
  `[data-iop-from]`; IOP-07, IOP-07b). `IOP.clipMd(html, url)`: DOMPurify (else the app's sanitiser), an inert document, links and images made absolute against an
  http(s) page address (others dropped), the editor's converter. The dialog (title, type, collection or a new one, preview held through
  `RTC.hold`) saves an object with "Source: <url>", the Source property (`sp-source`) and `importId`. Nothing is fetched; anyone can open
  `?clip=1`, so nothing is saved without the user's Save. The OS share target and the sync server's capture endpoint are unchanged
  (they make Inbox tasks with images kept inert).
- **Shortcut map file** (`IOPL.kmFile()`, `IOPL.kmCheck(obj)`, `IOPL.kmApply(plan)`): `{format: "trellis-shortcuts", version: 1, preset,
  keys: {actionId: key | ""}, exportedAt}` = `settings.keyMap` and the preset. Import checks each entry (a known action from
  `UX.actions()`, a key name ≤ 32 characters: modifiers + one key) and lists the rest as left out, computes the keys the map would give
  (`UX.defKey(id, preset)` for the others) and shows clashes and browser-reserved keys (`UX.keyReserved`) before Apply. js/settings/
  key-rebinding.js exposes `UX.defKey`, `UX.keyLabel`, `UX.keyReserved` for it.
- **Wallpaper** (`settings.wallpaper = {bg, dim} | null`, in `SYNC_KEYS`, ungrouped like `listThemes`): bg `preset:<id>` (the
  list-background presets), `img:<photo id>` (uploaded with `UX.addPhoto`, kept in this device's photo store and synced small through
  `settings.bgPhotos` when photo sync is on), `color:#rrggbb`, `grad:#rrggbb,#rrggbb,<deg>`; dim 0–80 (a veil of `--bg`). `IOPL.applyWp()`
  sets `body.iop-wp` and `--iop-wp` / `--iop-wpsz` / `--iop-veil`; the sidebar turns translucent; a list's own background still shows
  over it. Values are re-checked when applied (synced data): anything else (a `url:` value, a remote address) is ignored.
- **Custom CSS** (FULL-ANYTYPE 126) is the Zettelkasten builder's shared setting, not built here.

<a id="feature-ai"></a>

#### Settings file

Settings → Data → **Export settings** downloads `trellis-settings.json`; **Import settings** reads one (js/io/settings-file.js,
loaded on the first click; the two buttons and `SettingsFile` are the only start-up part). The file is portable: the same
download (`IOXUI.deliver`, which the desktop and mobile shells already route for backups) and file picker work in the browser,
the PWA and the shells. The sync server has no settings of its own (it stores synced settings inside the snapshot), so there
is nothing server-side. Format and an example: [docs/settings-file.md](../docs/settings-file.md).

- `{"format": "trellis-settings", "version": 1, "exportedAt": ISO, "app": TRELLIS_VERSION, "settings": {…}, "device": {…}}`,
  pretty-printed (2 spaces), keys sorted at every level, so it diffs and hand-edits well.
- `settings`: the allow-listed `S.settings` preferences (`SettingsFile.KEYS`: quick add, priorities, Focus, Clarify,
  reminders and digests, focus timer, calendar and dates, density, notes look, language and time zone, shortcuts, …), each
  with a `SafeJSON.check` shape; `device`: this device's look and layout prefs (`SettingsFile.DEVICE`: theme, accent, list
  tint, undo notices, sidebar items, tab slot, …). Keys added with `SettingsFile.allow` (section 5) join either list.
- Never in the file: secrets (sync and server settings and tokens, API keys, OAuth tokens, `urlToken`, the app lock, keys and
  the recovery phrase, the vault, webhooks, push subscriptions) and library data (tasks, projects, pages, areas, people,
  workspaces, boards, logs, stats and every other record-like settings key): an explicit allow-list, plus `SF_DENY` and a
  library deny-list that also bind registered keys.
- Import: `SafeJSON.parse` (1 MiB, depth 16, an object); another `format`, a missing or non-integer `version` or one below 1
  is refused with a message and nothing changes; a newer version is read with a note, its unknown keys ignored. Each known key
  is checked against its shape: out of range or not allowed → skipped and listed; unknown keys → ignored and listed; keys the
  file leaves out keep their current values; object-valued keys (`pomo`, `digests`, …) merge into the current object. The
  preview lists each change (the control's Settings label in the current language where there is one, the key, current →
  new) and nothing is written before **Apply**. Apply writes `S.settings` and calls `saveSettings()` (sync, `"settings:saved"`),
  device keys through `lpSet`, then offers one Undo (toast and Ctrl+Z, `S.lastUndo`) that puts every changed key back.
- `SettingsFile` (after the module loads): `KEYS`, `DEVICE`, `keysOf(device)`, `build()`, `text()`, `plan(text)` →
  `{ok, error} | {ok, meta, changes, skipped, unknown, newer}`, `apply(plan)` → undo, `exportFile()`, `importFile(file)`,
  `importText(text)`, `labels()`. Strings `sf.*`; tests app/test/settings-file.smoke.js (SF-*).

### 6.13 ai: AI writer, copilot, chat, dictation, voice capture and transcription

Folder `app/js/ai` ([code map](../docs/CODEMAP.md#area-ai)). Every model call and speech feature.

Every model call and speech feature: the AI writer and provider order (`AFA`), the copilot, AI chat, dictation, voice capture, ramble and offline transcription.

**At a glance** (`node scripts/contract-check.js --glance ai` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/ai/speech-and-suggestions.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`): Dictation and AI suggestions in quick add (globals DICT, DICTATION_TARGETS, pxDict*, pxSuggest*, pxCopilotInput. ACT: `px-dict`, `px-dict-smart`, `px-sugg`. Settings written: `dictSmart (not in SYNC_KEYS)`.
- `js/ai/dictation.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`): Voice dictation outside claude.ai, in one of three modes (in-app speech model, on-device recognition by the browser, the browser's speech service; "Dictation modes" below). Registers: `AFTER`. Stored: `layout dictServiceE2e`. Tests: dictation.test.js, wave5-ui.smoke.js.
- `js/ai/ai-writer.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`; adds the AI part of `AFA`; its registrations are `AiSwitch` slots, the theme files and mentions moved to js/settings/theme-files.js, js/settings/theme-files-ui.js and js/notes/mentions-page.js): AppFlowy parity, package D. ACT: `afa-settings`, `afa-tone`, `afa-lang`, `afa-run`, `form:afa-ask`, `afa-retry`, `afa-discard`, `afa-copy`, `afa-insert`, `afa-replace`, `afa-items-apply`, `afa-img-insert`, `afa-open`, `afa-page-open`, `w9a-tr-lang`, `form:afa-chat`, `afa-chat-clear`, `afa-chat-all`, `afa-chat-src`, `afa-ov`, `afa-ov-x`, `afa-dict`, `afa-stt`, `afa-meet`, `afa-cfg`, `w9a-extra`, `w9a-models`, `afa-key`, `afa-key-clear`, `afa-test`, `afa-cc`, `afa-cc-reset`, `afa-font`, `afa-font-name`, `afa-scale`, `afa-theme-export`, `afa-theme-import`, `afa-theme-clear`, `afa-men`, `afa-mention`. Registers: `ROUTES ×2`, `AFTER`, `NAV_EXTRA ×2`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS ×3`, `DRAWER_AFTER`, `DICTATION_TARGETS`, `BODY ×2`, `Layers: body:search`, `Layer points: body:afa-chat, afa:status, afa:askJSON`. Stored: `IndexedDB trellis-afa`, `layout accent`, `layout afaChatSrc`, `layout afaFont`, `layout afaFontName`, `layout afaScale`, `layout afaTheme`, `layout listTint`, `trellis-afa-ai-key-v1`, `trellis-afa-ai-v1`. Strings: `afa.*`, `aib.*`, `settings.*`, `w13a.*`, `w9a.*`. Routes: `string`, `ai-chat`, `mentions`. Tests: ai-build.smoke.js*, ai-writer.smoke.js, database-views.smoke.js, docs-ai.smoke.js, extension-order.smoke.js*, globals.smoke.js*, redteam-client.smoke.js*, w13-tasks.smoke.js*, wave10-ai.smoke.js, render-safety.smoke.js*, wave9-ai.smoke.js.
- `js/ai/copilot.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`): Copilot in the task editor (W9A. ACT: `w9a-cop-go`, `w9a-cop`. Registers: `DRAWER_AFTER`. Tests: wave10-data.smoke.js, wave9-ai.smoke.js.
- `js/ai/ramble.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`): Ramble (W9A; prefix w9a, strings w9a.rb*): speak several tasks at once outside claude.ai; the recording is transcribed by the AI provider's speech model and split by the … ACT: `w9a-ramble`, `w9a-rb-start`, `w9a-rb-stop`, `w9a-rb-cancel`, `w9a-rb-reset`, `w9a-rb-extract`, `w9a-rb-add`. Registers: `AFTER`, `Layer points: act:w9a-rb-add`. Tests: wave10-data.smoke.js, wave9-ai.smoke.js.
- `js/ai/chat.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`; adds to `W10A`): AI chat: answer actions (add to page, copy, make tasks, regenerate) and saved chats on this device (W10A: merged test hook; prefix w10a). ACT: `form:afa-chat`, `afa-chat-clear`, `w10a-chat-new`, `w10a-chat-open`, `w10a-chat-ren`, `form:w10a-chat-ren`, `w10a-chat-del`, `w10a-ans-copy`, `w10a-ans-regen`, `w10a-ans-tasks`, `w10a-ans-page`, `w10a-pg-pick`, `form:w10a-ans-page`, `aib-mode`, `aib-start`. Registers: `AFTER ×2`, `PALETTE_PROVIDERS`, `AFE.registerBlockMenu`, `Layers: body:afa-chat, act:form:afa-chat`, `Layer points: act:form:afa-chat`. Stored: `layout afaChatSrc`. Strings: `aib.*`. Tests: extension-order.smoke.js, globals.smoke.js*, link-preview-net.test.js*, net-sec.smoke.js*, wave10-ai.smoke.js.
- `js/ai/voice-capture.js` (lazy, Lazy group "ai" of `js/settings/ai-switch.js`, its last file): Voice capture settings (W10A. ACT: `w10a-v`. Registers: `SETTINGS_SECTIONS`, `Layers: afa:status, afa:askJSON, act:w9a-rb-add`. Stored: `layout sttLocalReady`. Strings: `afa.*`, `w13c.*`, `w9a.*`. Tests: wave10-ai.smoke.js.
- `js/ai/stt-local.js` (lazy, loaded by `js/ai/stt-offline.js`): Wave 13 C, FULL-MINDWTR row 29. Stored: `trellis-stt-v1`. Strings: `w13c.*`. Tests: w13-cal.smoke.js.
- `js/ai/stt-offline.js` (lazy, loaded by `js/tasks/link-titles.js`): Offline transcription for Ramble with js/ai/stt-local.js. Stored: `layout sttLocalModel`, `layout sttLocalReady`, `layout sttModelSource`, `layout sttProvider`. Strings: `common.*`, `vx.*`, `w13c.*`.
- `js/ai/stt-whisper-worker.js` (lazy, a module worker started by `js/ai/stt-local.js` from the app's own address): the built-in offline recogniser (whisper.cpp WebAssembly from vendor/, single thread). Speaks stt-local.js's worker protocol (`init` / `run` → `progress`, `text`, `error`); never fetches anything. Tests: speech-offline.smoke.js.
- `js/ai/stt-native.js` (lazy, loaded by `js/ai/stt-offline.js` in the Android / iOS app only; `TrellisSttNative`): the phone's on-device recogniser through the `TrellisSpeech` Capacitor plugin, registered in `TrellisSttEngines` as `device`. Strings: `w13c.*`. Tests: speech-offline.test.js, speech-offline.smoke.js.
- `js/ai/ai-build.js` (lazy, loaded by `js/ai/chat.js`; `AIB`): AI builder: chat "Make changes", starter space, the review list and undo; loaded on first use by js/ai/chat.js (prefix aib; CONTRACT.md "AI builder"; FULL-PLANE 128, … ACT: `aib-pick`, `aib-apply`, `aib-undo`, `aib-drop`, `form:aib-st`. Registers: `AFTER`. Stored: `layout afaChatSrc`. Strings: `afa.*`, `afd.*`, `aib.*`, `bulk.*`, `common.*`, `dx.*`, `edg.*`, `filters.*`, `ix.*`, `mg.*`, `nav.*`, `om.*`, `plx.*`, `projects.*`, `sort.*`, `toast.*`, `vx.*`. Tests: ai-build.smoke.js*.
- `js/ai/ai-canvas.js` (lazy, loaded by `js/ai/chat.js`): AI on the whiteboard and on pictures. ACT: `form:aib-wb`, `aib-real-dl`, `aib-real-note`, `aib-tu-ai`, `aib-tu-ok`. Strings: `afa.*`, `aib.*`, `common.*`, `dx.*`, `edg.*`, `ix.*`, `ux.*`, `vx.*`.
- `js/ai/ai-context.js` (lazy, loaded by `js/ai/chat.js`): More context for the chat beside a page. ACT: `aib-att`, `aib-ws-ok`. Strings: `aib.*`, `capture.*`, `common.*`, `plx.*`, `ux.*`.

#### Dictation modes

js/ai/dictation.js picks one of three modes for each dictation. The microphone button's title names the mode, and the
button carries it as `data-mode`.

- `app`, the in-app speech model: the microphone is recorded and transcribed on this device by the offline model or
  engine of Settings → AI → Voice capture (`W13C.stt`). No audio leaves the device.
- `device`, on-device recognition by the browser: `SpeechRecognition` with `processLocally = true`. It is used once
  `SpeechRecognition.available({langs: [language], processLocally: true})` answers `"available"`. When it answers
  `"downloadable"`, pressing the microphone calls `SpeechRecognition.install()` with the same options, for the next
  dictation. `available()` is asked only when the microphone is pressed, never at set-up (some Chromium builds without
  the on-device service crash the page when asked): the first press waits for the answer, later presses use the cached
  answer and refresh it. Until the first press the button names no mode.
- `service`, the browser vendor's speech service: the Web Speech API without `processLocally`. The audio goes to it.

The choice is made at every start. The in-app model comes first when Voice capture is set to "On this device" and a
model or engine is ready. Next comes on-device recognition when it is available. In an end-to-end encrypted space the
in-app model comes next, and the vendor service is refused unless this device allowed it for encrypted spaces (device
setting `dictServiceE2e`, offered by the notice that explains the refusal). Elsewhere the vendor service is used.
Browsers without `processLocally`, `available` or `install` keep the previous behaviour, except in encrypted spaces.
Tests: test/dictation.test.js DI-01…06 (stubbed recognisers), test/wave5-ui.smoke.js W5U-14.

#### AI writer, providers and AI properties

*From the old contract, "AppFlowy package D: AI and settings extras (js/ai/ai-writer.js, prefix afa)":*

- Provider order (`AFA.status()` / `AFA.ask(input, {system, tier})` / `AFA.askJSON(prompt)`): the claude.ai host model
  (`CAP.sample`), then the apps' bring-your-own-key adapter (`window.TRELLIS_AI`, js/platform/platform-ai.js), then the web provider
  (PWA / browser / self-hosted: Anthropic or OpenAI-compatible endpoint). None → `{ok: false, why}` and an "AI unavailable" state.
  When the web provider is on and there is no host model it is also `CAP.sample`, so the older AI buttons use it.
- Per device, never synced: localStorage `trellis-afa-ai-v1` {enabled, provider, baseUrl, model, images, imageModel, sttModel};
  `trellis-afa-ai-key-v1` {v, iv, data} = the API key AES-GCM-encrypted with a non-extractable key in IndexedDB `trellis-afa`
  (store `keys`, id `device`); `afa-lang` (last translate language). Layout prefs (lpGet): `afaChatSrc` (chat sources),
  `afaTheme` {name, colors:{light, dark}} (imported theme colours, token names only, colour values only), `afaFont`, `afaScale`,
  `afaFontName` (with `afaFont: "custom"`: an installed font's family name, round 10 wave A).
- AI property types `aiSummary` / `aiTranslate` are registered into `PROP_TYPES` (AFDB.registerType); values are strings in
  `task.cf[fieldId]`; `prop.options.lang` picks the translation language.
- Theme file: `{format: "trellis-theme", version: 1, name, mode, palette, accent, listTint, font: {family, scale, name?}, colors: {light, dark}}`.
  `font.name` only with `family: "custom"`; an import applies it only when that font is installed on the device.
- `AFA.openWriter({text, sel: {start, end, text} | null, apply(newText), current(), title, taskId?})` opens the AI writer on any text.
- AI on pictures (gap G7, FULL-AFFINE 124 and 126; strings `aimg.*`; tests ai-images.smoke.js AIM-01…03):
  `AFA.imgAvail()` → `"ok"` (the web provider is OpenAI-compatible with pictures on), `"host"` (inside claude.ai: the items
  show and the dialog says image output isn't available there) or null (items hidden). `AFA.editImage(blob, prompt)` posts
  multipart `model`, `prompt`, `n`, `size`, `image` (a PNG of at most 1,024 px made through a canvas) to `/images/edits`; the
  answer goes through the `ai.image` inbound shape like `generateImage`. `AFA.imageDialog({mode: "restyle" | "generate", src,
  prompt, insert(blob), replace?(blob)})`: styles sketch, clay, watercolour, anime or an own prompt (restyle), the prompt,
  Generate, a preview, then Insert / Replace / Discard (ACT `aimg-style`, `form:aimg-run`, `aimg-put`, `aimg-discard`). Entry
  points: the page image bar's `[data-aimg]` button and the block menu of a picture block (js/notes/editor.js: stored as an
  upload is, through the editor's attach hook, the task's attachments or a data URL of at most 1,280 px), and the board menu
  (js/whiteboard/edgeless-elements.js, ACT `edg-aimg`: "Generate image…" from the selected sticky notes' and texts' words,
  and "Restyle with AI…" for one selected picture; Insert is `R.insertImages`, Replace changes the element's `att` in one
  commit).
- Routes `ai-chat` (AI chat) and `mentions` (tasks whose notes or comments @mention a known person).

#### AI builder

*AI parity (prefix aib, strings `aib.*`; the entry points at the end of js/ai/chat.js (start-up), js/ai/ai-build.js, ai-canvas.js and ai-context.js on
first use). Clean room from the audit rows (FULL-PLANE 128, FULL-AFFINE 118, 124, 126, FULL-ANYTYPE 127).*

- **Every call goes through `AFA`** (provider order and consent as above). `AFA.ask` / `AFA.askJSON` now refuse (error code
  `off`, `aib.off`) while `Sandbox.active` or the app lock is shown (`isLocked()`), and pass string prompts and string message
  contents through `W11X.redact` (js/security/redaction.js: the app's own secrets and key shapes) before anything is sent or
  recorded. `AIB.gate()` checks the same plus `AFA.status().ok` before any builder call.
- **Review list (plan)**: `AIB.plan(ops, skipped)` → `{id, ops, pick: [bool], state: "open" | "applied" | "undone" |
  "dropped", n, skipped}`, in memory only. Ops (all fields checked, clamped and limited; ids must name live records of the open
  workspace, else the change is left out and counted in `skipped`): `task.create {f: {title, notes, due, status, tags,
  priority}, projectId | projectRef, ref}`, `task.update {id, f}`, `task.done {id}` (not for repeating tasks), `project.create
  {f: {name, notes, due}, ref}`, `project.update {id, f}`, `page.create {f: {title, body}, parentId | parentRef, ref}`,
  `page.update {id, f: {title}, append}`, `prop.create {ref, f: {name, ptype}}` (text, number, date, checkbox, url, email),
  `type.create {ref, f: {name, plural, icon, layout: basic | task}, props: [refs]}`, `obj.create {typeRef, parentRef, f: {title,
  body}, vals: {propRef: value}}` (values through the format's `PROP_TYPES[ptype].parse`). Nothing is written until Apply
  (`aib-apply`), which writes the ticked ops in dependency order (properties, types, projects, pages, objects, tasks, edits)
  through the ordinary writers (`createTask`, `updateTask`, `completeTask`, `createProject`, `saveProject`, `AFP.create` /
  `update`, `OM.createProp` / `createType` / `createObject` / `setVal`), so they sync, export and back up like any record.
  Undo (`aib-undo`, the toast's Undo, Ctrl+Z through `S.lastUndo`) runs in reverse: created records are purged (`purgeTask`,
  `purgeProject` only when no task is left in it, `AFP.purge`, `OM.removeType`, `OM.removeProp`), completions reopened, and each
  edited field put back only while it still holds the value Apply wrote.
- **AI chat "Make changes"** (`aib-mode`, a per-session switch above the chat box): the question, the chat's sources
  (`afaChatSrc`), `AFA.contextBlock` (cited `[t:id]` / `[p:id]`) and the project ids (`[pr:id]`) go to `AFA.askJSON`; the answer
  is `{summary, changes: [{do: create_task | update_task | complete_task | create_project | update_project | create_page |
  update_page, …}]}` (a task's `priority` takes the app's whole scale, 0–5 or a word such as "urgent"); the summary becomes the assistant message (saved with the chat, js/ai/chat.js) and the plan shows under it.
- **Starter space** (`aib-start`: Library → Types, Ctrl+K "Starter space (AI)"): a description → `{name, summary, props, types,
  objects, projects: [{name, notes, tasks}], pages}` → ops (at most 8 properties, 5 types, 20 objects, 4 projects with 8 tasks
  each, 5 pages); a home page named after the space holds the sample objects and pages. Create (`aib-apply`) / Undo as above.
- **Page chat context** (js/notes/docs-ai.js `DocsAI.ctxMore` = `[{id, opts(pid, chat) → html, pick(value, add, pid)}]`; a
  chip `{kind: "ext", id, label, text, max}` is sent as it is, capped at `max`, within the chat's 24,000-character budget):
  "Attach a file…" (`#aibFile`; text, Markdown, CSV, TSV, JSON, YAML, XML, log, HTML as text; ≤ 2 MB read, first 8,000 characters;
  PDF and office files refused, the app has no text extraction for them), "An attachment…" (text attachments of the open
  workspace's tasks, projects and pages; only `data:`, `blob:` or same-origin addresses are read), "Whole workspace…"
  (`AIB.digest()`: the open workspace only, filtered by `OrgWs.of`; projects with up to 8 open tasks, 30 tasks without a
  project, 120 page titles with their first 140 characters, tags; ≤ 16,000 characters; a dialog shows its size and a preview
  first, and an end-to-end encrypted space (`TrellisSpaces.get(ws).e2e`) needs the "Send it anyway" tick).
- **Whiteboard** (`Edgeless._.hooks.menu`): "Brainstorm onto the board (AI)" (always; a topic plus the selection's text → a
  Markdown outline → `R.mindCreate` or up to 12 stickies in one `R.add`, one board undo step), "Turn into tasks (AI)" (selection
  → `create_task` changes → the plan in a dialog), "Make it real (AI)" (the selection's kinds, positions, sizes and text → an
  HTML document, cleaned by `AIB.cleanHTML`: no script, frame, form, object, link, meta, base, event handler, `srcdoc`,
  `srcset`, script URL or outside address (only `#…` and raster `data:` images stay; CSS `@import` and outside `url()` removed),
  plus a meta CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'`; previewed in
  `iframe.aib-real sandbox=""` with `srcdoc`, which the DOM safety net lets through only for that exact document (`W11X.frameOk`);
  Download, or Add as a note with an html code block).
- **Pictures** (page image block menu "Touch up and filters (AI)"): brightness, contrast (50–150 %), saturation (0–200 %),
  warmth (±50), sharpen (0–100) and a style (`none | bw | sepia | vintage | pixel | sketch | poster`), computed on this device
  per pixel (`AIB.filtered(img, o, maxPx)`, no `ctx.filter`); "Suggest (AI)" sends a ≤ 768 px JPEG copy (Claude or Anthropic /
  OpenAI-compatible endpoints; the apps' adapter and Gemini get `dx.ai.noVision`) and takes `{brightness, contrast, saturation,
  warmth, sharpen, style, why}`. No picture is generated. Replace swaps the `data:` image in the page body (≤ 1600 px, PNG stays
  PNG) with an Undo toast; only pictures stored in the page (`data:` / `blob:`) can be edited.
- Tests: test/ai-build.smoke.js AIB-01…07.

#### Offline transcription

*From the old contract, "Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)":*

- **Offline transcription (29).** Settings → AI → Voice capture → "Transcribe with: On this device (offline)":
  `lpSet("sttProvider", "local")`, `lpSet("sttLocalModel", "tiny" | "base")`, `lpSet("sttModelSource", url)` (else the sync
  server's `/v1/models`), `lpGet("sttLocalReady")` = the downloaded model. Nothing is fetched before Download. Download
  reads `<source>/manifest.json` = `{runtime: {url, sha256}, files?: [{name, url, sha256}], models: {tiny|base: {url,
  sha256, bytes?}}}`, checks every file's SHA-256 (a mismatch refuses the download and keeps nothing) and stores them in the
  Cache API store `trellis-stt-v1`. Engine protocol (the runtime is a Web Worker made from its verified bytes):
  `{type: "init", model: ArrayBuffer, files: {name: ArrayBuffer}}` → `{type: "ready"}` | `{type: "error", message}`;
  `{type: "run", id, pcm: Float32Array (16 kHz mono), lang}` → `{type: "text", id, text}` | `{type: "error", id, message}`.
  A real model: a WebAssembly build of a recogniser (for example whisper.cpp) wrapped in a worker that speaks this protocol,
  served with its model files and the manifest. Transcribing makes no request. With no AI provider Ramble gets an offline
  mic button (`#w13cMic`) and "Find tasks" uses the quick-add rules (`W13CM.splitSpoken`), unless the AI provider's base URL
  is on this computer (localhost / 127.x / [::1]). `AFA.transcribe` / `AFA.status().stt` / `AFA.askJSON` (Ramble's step)
  follow the setting (js/ai/voice-capture.js). Remove model empties the store.

<a id="feature-security"></a>

### 6.14 security: Sanitiser, secret vault and redaction, red-team hardening, app lock

Folder `app/js/security` ([code map](../docs/CODEMAP.md#area-security)). Code whose job is to make other code safe, reviewed together.

Code whose job is to make other code safe: the sanitiser and DOM safety net, secret vault and redaction, red-team client hardening (`TrellisSafe`), sync safety and the app lock. The threat model is docs/SECURITY-MODEL.md (section 7).

**At a glance** (`node scripts/contract-check.js --glance security` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/security/secrets-and-allowlists.js` (start-up): Trellis red-team client fixes, part 1. Stored: `IndexedDB trellis-vault`, `trellis-device-v1`, `trellis-vault-v1`. Strings: `rtc.*`. Tests: redteam-client.smoke.js, redteam-client2.smoke.js, w13-wave-e.smoke.js.
- `js/security/redaction.js` (start-up; `Redaction`): Secrets never shown or logged. Registers: `Pipes: toast:msg, dlog:msg`. Tests: render-safety.smoke.js.
- `js/security/no-code.js` (start-up, before every other script of the app; `NoCode`): Text never becomes code: the page's Trusted Types policy. `NoCode.frame(el, html)` is the only way to fill a frame with a document (sandboxed, never with this page's origin), `NoCode.codeUrl(code)` the only way to give code the app itself wrote an address, `NoCode.install(win)` puts the policy on a window the app opens. Never make another policy. Tests: no-code.smoke.js, no-code.test.js.
- `js/security/sanitizer.js` (start-up; `Sanitizer`): One HTML sanitiser for everything rendered from Markdown or HTML (window.TrellisSanitize, notesMarkdownHTML's final scrub) and the DOM safety net (Sanitizer. Registers: `Pipes: md:out`. Tests: redteam-client2.smoke.js, redteam-client3.smoke.js, render-safety.smoke.js.
- `js/security/client-hardening.js` (start-up): Trellis red-team client fixes, part 2. ACT: `rtc-img-load`. Registers: `Store.intercept ×2`, `Pipes: md:out`. Strings: `rtc.*`. Tests: redteam-client.smoke.js, deep-nesting.smoke.js.
- `js/security/applock.js` (lazy, loaded by `js/core/ui-base.js`; `AppLock`): App lock (prefix lk, strings lock.*; CONTRACT.md "App lock", docs/SECURITY-MODEL.md "App lock"). Clean room from the documented behaviour of Anytype's PIN lock: an … Stored: `trellis-autobackup-v1`. Strings: `common.*`, `ix.*`, `lock.*`, `p2p.*`. Tests: applock.smoke.js.
- `js/security/atrest.js` (lazy, loaded by `js/core/storage.js`; `TrellisAtRest`): Encryption at rest behind the app lock (CONTRACT.md "Encryption at rest"). ACT: `form:atrest-on`, `form:atrest-off`. Registers: `Hooks: sync:before`. Stored: `trellis-atrest-v1`, `IndexedDB trellis-atrest`. Strings: `atrest.*`. Tests: atrest.smoke.js.
- `js/security/pass-ui.js` (lazy, loaded by `js/sync/sync-settings.js Lazy.group("passcheck")`; `PassUI`): Passphrase strength meter, checks and "Generate a passphrase" for the forms that set a NEW passphrase (package l-crypto, prefix pw, strings pwq.*) ACT: `pw-gen`. Stored: `meta deviceName`, `meta w5dServer`, `meta webdav`. Tests: key-derivation.smoke.js.
- `js/security/pow-solve.js` (lazy, loaded by `js/sync/account.js` when the server's abuse controls answer 401 `pow_required` / `pow_invalid`; `TrellisPow`): the proof of work a hosted sync server asks for instead of a third-party CAPTCHA (package p-edge, server/src/edge-abuse.js). `solve(challenge, bits)` finds the counter with SubtleCrypto SHA-256, yielding to the page; `fetchChallenge`, `withPow(send)`, `label()`. The account screen's `api()` solves and sends the request once more with `X-Trellis-Pow`. Strings `pow.*`. Tests: server abuse-pow.test.js PW-03/04, accounts-abuse.test.js PAB-04.
- `js/security/recovery-phrase.js` (lazy, loaded by `js/sync/sync-settings.js` and the direct-sync screens; `RecoveryPhrase`): the generated 12-word recovery phrase (BIP-39 English wordlist encoding of 128 random bits + 4-bit SHA-256 checksum). The normalised phrase is the sync encryption passphrase (same PBKDF2 → AES-256-GCM path); shown once, confirmed by re-entry, restores on any device; the P2P recovery code (16 bytes) is also shown and accepted as 12 words. ACT: `rp-next`, `form:rp-confirm`, `form:rp-restore`, `form:rp-signin`, `form:rp-regon`, `rp-off-go`, `rp-retry`, `rp-status` (`rp-open`, `px-rp-off` stubs in sync-settings.js). Wave G (FULL-ANYTYPE 103, phrase sign-in): `RecoveryPhrase.signInToken(words)` = `trp_` + base64url(HKDF-SHA256(the 16 bytes, info `trellis-recovery-signin-v1`)); with the web sync server as the provider (`selfhosted-web`, meta `w5dServer`), the confirm and restore forms carry a "Let these words sign in…" switch, **off by default** (package i-phrase: nothing registers a token unless the person turns it on), that registers it (`PUT /v1/recovery`); Settings → Sync offers "Sign in with a recovery phrase" (`open("signin")`: server address, prefilled with the saved one or the page's origin, and the words, or a pasted line with both, `splitJoin`) while no provider or no web token is set. Package i-phrase: once the web server has a token, `pxRpHTML` (sync-settings.js) draws `RecoveryPhrase.settingsHTML()` (`.px-rp-signin[data-rp-state=checking|on|off|error]`): the server's state from `GET /v1/recovery` (`refreshStatus`, cached a minute) as "On since <date>" / "Off", with "Turn on phrase sign-in…" (`open("regon")`: the words typed and checked against this device's key with `SyncEnc.ring`), "Update phrase sign-in…" and "Turn off phrase sign-in" (`px-rp-off` → `open("off")`, a confirmation saying signed-in devices lose access at once, then `DELETE`); a warning when device meta `rpSignin.salt` (the salt when the words were registered) differs from the current one. "Change recovery phrase…" (encryption section, when `SyncEnc.state().phrase`; `open("change")`): a new phrase shown and typed back, then `SyncEnc.rotate(words, {phrase: true})` (which also sets meta `deltaSnap` so the next sync rewrites the whole sealed copy), `pxRunSync`, and when sign-in is on `PUT` of the new token; a failure keeps the dialog with Try again (`rp-retry`) / Turn off. `SyncEnc` keeps `phrase` (encryption from a recovery phrase) in meta `syncEnc` (`enable`/`unlock`/`rotate` take `{phrase}`). Tests: g-collab.smoke.js GCO-04, phrase-sign-in.smoke.js IPH-01…06. Strings `rp.*`. Round 10 (FULL-ANYTYPE bug 2): "Use your recovery phrase" is offered whenever encryption is off too; a sync that finds the location sealed while encryption is off sets device meta `syncEnc.remoteSealed` (`SyncEnc.markRemoteSealed`, `SyncEnc.state().remoteSealed`; cleared by a plain sync or turning encryption on), and Settings → Sync then shows "Locked" with a passphrase form (`form:px-enc-join`) and the phrase; either turns encryption on (`SyncEnc.enable`) and the sync that follows restores the data. Tests: r3-affine.smoke.js PGS-103, r10-collab.smoke.js R10C-01.
- `lib/applock.js` (lazy, loaded by `js/core/ui-base.js`; `AppLockCore`): Trellis app lock, pure part (CONTRACT.md "App lock". Stored: `trellis-lock-v1`. Tests: applock.smoke.js, applock.test.js.
- `lib/inbound.js` (start-up; `TrellisInbound`): Trellis inbound boundary: the one validator for input from outside the app ([Inbound boundary](#inbound-boundary); docs/SECURITY-MODEL.md "Client inbound boundary"). Also a service-worker import. Tests: inbound.test.js, inbound-coverage.test.js, sync-split.test.js, wave10-int.test.js.
- `lib/inbound-schemas.js` (lazy, loaded by `lib/inbound.js` `TrellisInbound.load()`): The inbound boundary's named shapes for AI provider answers. Tests: inbound.test.js.
- `lib/atrest.js` (lazy, loaded by `js/core/storage.js`; `AtRestCore`): Trellis encryption at rest, pure part (CONTRACT.md "Encryption at rest"). Stored: `trellis-atrest-v1`. Tests: atrest.test.js.
- `lib/common-passwords.js` (lazy, loaded by `js/sync/sync-settings.js Lazy.group("passcheck")`): The 10,000 most common passwords, most frequent first (package l-crypto)
- `lib/pass-strength.js` (lazy, loaded by `js/sync/sync-settings.js Lazy.group("passcheck")`; `TrellisPassStrength`): Passphrase strength rules for NEW sync and app-lock passphrases (package l-crypto. Tests: key-derivation.test.js.

**See also:** docs/SECURITY-MODEL.md; [Render guards in shared spaces](#shared-spaces-on-the-device) (spaces).

#### Safe JSON

One parser for JSON text that comes from outside the app's own memory: imported files and ZIP entries, pasted text, the
clipboard, sync files and server answers, peer / live / sealed-space messages, plug-in packages and catalogues, URL
parameters, web API and AI answers, and localStorage values another tab or an older version may have written. It lives in
`lib/sync-merge.js` (`TrellisSyncMerge.safeJSON`, page global `SafeJSON`), which the page now loads right after
`js/core/parse.js` (before `js/io/importers.js` and every other start-up script that parses JSON) and which the server
vendors (`server/src/security.js` `safeJsonParse` uses it). Node modules take it with
`((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("…/lib/sync-merge.js")).safeJSON`.

- `SafeJSON.parse(text, opts?) → {ok: true, value, error: null, issues, dropped}` or `{ok: false, value: undefined, error:
  {code, message}}`. **It never throws** and never evaluates anything. Codes: `type` (not a string: Buffers, objects and
  numbers are refused, not coerced), `size` (`text.length` over `maxBytes`, checked first), `depth` / `nodes` (one pass over
  the text before `JSON.parse`, no recursion: nesting of `[` / `{` outside strings over `maxDepth`; objects, arrays, `,` and
  `:` over `maxNodes`), `syntax`, `schema`. A leading BOM is dropped. Keys `__proto__`, `constructor` and `prototype`
  (`UNSAFE_KEY`, the same rule as `dropProtoKeys`) are removed at every depth, escaped spellings included; `dropped` lists the
  names removed (the Taskwarrior importer reports them). Duplicate keys: the last wins, as in `JSON.parse`.
- `opts`: `maxBytes` (default 64 Mi UTF-16 units), `maxDepth` (256), `maxNodes` (8,000,000), `want: "object" | "array"` (other
  roots fail with `schema`), `schema` (a shape for `SafeJSON.check`; the cleaned value is returned and `issues` lists what was
  dropped). Defaults: `SafeJSON.LIMITS`.
- `SafeJSON.or(text, fallback, opts?)` → the value, or `fallback` on any failure (the many `try { JSON.parse } catch { return d }` sites).
- `SafeJSON.check(value, shape) → {value, issues: [{path, code, message}]}`: the light schema. `shape`: `type` (`"string"`,
  `"number"`, `"integer"`, `"boolean"`, `"object"`, `"array"`, `"any"`, or a list), `nullable`, `enum`, `min` / `max` (numbers;
  string and list lengths), `keys` (per-key shapes; other keys dropped with `unknown` unless `values` or `extra: "keep"`),
  `values` (every value of a map), `items` (every list item; bad items dropped). A value that fails comes back `undefined`.
- Limits used: one message / small payload `{maxBytes: 1 MiB, maxDepth: 32}`; web API answers 16 MiB / 64; sync snapshots and
  whole-data files depth 1024 (pruned to `MAX_DEPTH` 64 afterwards, R4-01); URL `data=` 256 KiB / 16; plug-in manifests 256 KiB / 16.
- Left raw on purpose (app/test/json-parse-allow.json, ratcheted by app/test/arch.test.js ARCH-5): deep clones of our own
  objects (`JSON.parse(JSON.stringify(x))`, `JSON.parse(J(x))`), the Store's committed JSON and op-journal `prev` JSON,
  memo copies, Node-only reads of the repository's own files, `lib/roster.js` (signed ops in which `constructor` is a legal
  node name; depth checked first, strict shapes), and the server's own files in `DATA_DIR`. Tests: app/test/safe-json.test.js (SJ-*).

#### Inbound boundary

One validator for every input the client receives from outside its own code (docs/SECURITY-MODEL.md "Client inbound
boundary"): `lib/inbound.js` (`TrellisInbound`, start-up, right after `lib/sync-merge.js`; also the first service-worker
import, scripts/build-web.js `SW_IMPORTS`; CommonJS in Node) and its lazily loaded named shapes `lib/inbound-schemas.js`
(`TrellisInbound.load()`: `lzSrc` in the page, `require` in Node; a failed load fails closed). Rule: allow-list, reject by
default, fail closed; an object is rebuilt from the keys its shape names, so prototypes, getters and unknown keys never reach
the handler. Rejections are counted per family (`stats()`, `recent()`: family, code, path and time only, never the value).

- `check(value, spec, opts?) → {ok: true, value} | {ok: false, code, path}`; `accept(family, …)` → the clean value or
  `undefined`; `must(family, …)` throws `{code: "bad_input", message, path, reason}`; `guard(family, spec, fn, pick?)` → a
  listener that calls `fn(clean, event)` only when `pick(event)` (default `event.data`) passes; `json(family, text, spec,
  opts?)` parses with SafeJSON (above) and refuses the whole text when it held a `__proto__` / `constructor` / `prototype` key
  or a NUL; `message(e, {origins, source})` checks a postMessage's origin and window.
- Spec types: `text` (no C0 / DEL controls, tab / LF / CR only when `multiline`, `controls: "nul"` for file and paste bodies;
  no unpaired surrogates; `max` default 4096; `pattern`, `enum`, `nfc`), `id` (NFC, `^[A-Za-z0-9_.:@+-]+$`, never a prototype
  name, no bidi controls), `number` / `integer` (`min`, `max`; finite), `boolean`, `null`, `literal`, `enum`, `url`, `bytes`,
  `array` (`items`, `max` default 10,000), `object` (`keys`, `extra: "reject"` default / `"drop"` / `"allow"`, `maxKeys`),
  `map` (`key`, `values`), `oneOf`, `custom`, `any` (JSON-like, still walked). `optional`, `nullable` on any. `opts`:
  `maxDepth` 32, `maxNodes` 100,000, `maxChars` 16 MiB, `unsafeKeys: "reject" | "drop"`.
- Helpers: `url(u, {schemes = ["https:"], origins, hosts, base, loopbackHttp, max, credentials})` → normalised href or "";
  `origin(u)`; `route(s)` (the address's `#hash` and a link's `route`: ASCII route characters, ≤ 512); `deepLink(raw)` →
  `{action, params}` for `trellis://` / `web+trellis:` (keys `[a-z][a-z0-9_-]{0,40}`, each once; `id` / `list-id` /
  `area-id` checked as ids; `data` ≤ 256 KiB; other values ≤ 64 KiB) or null; `fileMeta(family, file, {max = 64 MB, ext})`,
  `fileText(family, file, opts)` (refuses NUL / binary text, throws `bad_input`); `dragId(e, types?)`; `pasteText(e, {type,
  max = 1 MB})` ("" when nothing was pasted, null when refused); `optText(max, multiline?)` (an optional, nullable text
  spec); `UNSAFE(k)` / `UNSAFE_KEYS`.
- Named shapes (`define`, `spec`): `ai.openai`, `ai.anthropic`, `ai.gemini`, `ai.image` (https URL or base64 only),
  `ai.transcript`, `ai.models`, used by js/ai/ai-writer.js `replyJSON(r, shape)` / `postJSON(url, headers, body, shape)`
  (also on `AFA`; js/ai/voice-capture.js uses `AFA.replyJSON`) and js/platform/platform-ai.js `aiText` (`aiReply`). A refused
  answer throws `bad_reply` (strings `afa.errReply`).
- Entry points and their shapes: js/platform/platform-pure.js `parseDeepLink` (calls `deepLink`), platform.js `handleLaunchParams`
  (`LP`), `onNotificationAction` (`NOTIF_ACTION`), Tauri / Capacitor events, service-worker messages (`SWMSG`);
  js/platform/web-push.js `PUSH` (push payload and notification data; a refused payload shows the generic reminder);
  js/platform/pwa-sw.js `parseShare` (refused fields become "", refused files are skipped), `widgetClick`, worker messages; js/platform/pwa-plus.js `launchURL` (`LAUNCH_MAX`);
  js/platform/web-push-settings.js (`OPEN_TASK`); js/platform/native-shell.js (local API bodies, the native queue
  `QUEUE_ITEM`, IMAP answers); js/integrations/plugin-runner.js `CALL` (after the frame-source check); js/io/export-zip.js
  (`CLIP`); js/io/trello-handoff.js (`TOKEN`, `HANDOFF`); js/security/applock.js (BroadcastChannel); js/core/main.js,
  js/sync/account.js, js/io/recovery-snapshots.js (`route`); js/tasks/interact.js, js/spaces/spaces.js (`#task=`, `#join=`);
  js/sync/live-push.js (`EV_NAME`, `LIVE`), js/spaces/live.js; js/spaces/peer-rtc.js (`FRAME_IN`), js/spaces/p2p-lan.js
  (`RECV`); js/sync/sync.js `parseSnapshot` (`SNAPSHOT_IN`; unsafe keys dropped, failures are `bad_file`);
  js/io/importers.js `backup` (`BACKUP_IN`); file imports through `fileText` (js/io/settings-file.js, import-preview.js,
  io-more-core.js, js/review/flows-data.js, js/plane/importers.js; ZIP entries in js/io/zip.js); drops through `dragId` and
  pastes through `pasteText` (whiteboard, notes, docs embeds, quick add, planning, views, time tracking, attachments);
  js/integrations/sources.js `answerJSON` (optional in the server's vendored copy), issue-providers.js;
  js/calendar/ics-fetch.js (`icsFetchChecked`, string `w6d.icsRefused`).
- Coverage: app/test/inbound-coverage.test.js (IBC-01…04) scans app/js for listeners of outside data (`message`,
  `onmessage`, `storage`, `hashchange`, `paste`, `drop`, `push`, `notificationclick`, native events, the launch queue) and
  the named entry functions, and fails on one that neither calls the validator nor sits on its commented `ALLOW` list
  (`--list` prints them all). Unit tests: app/test/inbound.test.js (IN-01…19).

#### One-time secrets

*From the old contract, "Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c)":*

- **One-time secrets** shown to the user (the new API token) go in a read-only `<input>`, not a text node, so the wave-11
  redactor (text inside role=status/alert) leaves them; copy falls back to select + `execCommand("copy")`.

#### Remote images in imported text

Owner decision (round 20 reviews). Text imported from an external source, a task with `ext` (task sources: Outlook flagged mail,
GitHub / GitLab / Jira and the other trackers, Gmail capture), `importId`, `importBatch` or `formSource`, or whose first activity
entry was written `by` `webhook`, `capture`, `email`, `imap` or `form` (tasks the sync server made), renders with its remote images
held until clicked, as in a shared space: `RTC.ext(t)` says so, `RTC.hold(t, fn)` (js/security/client-hardening.js) runs a render
with `RTC.held` raised, and the `"md:out"` stage then turns every remote `<img>` into the `rtc-img-load` button
(`rtc.imgHeld`, "Image from <host> (not loaded). Load it") and drops `<video>` / `<audio>` / `<source>`. The drawer's Markdown
preview renders through it; the rich-text editor (js/tasks/rich-text-editor.js `heldHTML`) shows such an image as
`<img class="rtc-img-ph" data-act="rtc-img-load" data-src data-alt>` (round-trips to the same Markdown) until clicked, as does
the block editor that takes the drawer's editor over (js/notes/editor.js: `attachDrawer` and every later render of a task's
editor, `held(st, html)` in `patchState`, `replaceBlock`, `replaceAtom` and paste), and for a page with `importId` (Bear, OneNote and clipped pages: `AFE.mount` option
`hold`, see "Space export, clipper and wallpaper"). A click loads it without a referrer. On
the sync server, notes from a one-way task source (no write-back) pass email-in's `inertImages` on create and update
(server/src/integrations.js), and so do the notes of incoming webhooks (server/src/push-hooks.js `hookIn`), capture
(server/src/service.js `capture`) and public form answers (`formIn`): `![` and raw media / embed tags stay text. A two-way source's
notes are not rewritten (they would be written back); the app holds their images.

#### Refresh tokens in the keychain

Owner decision (round 20 reviews). Device meta `gxDropbox` / `gxMs` credential fields were already sealed in the vault
(`SECRET_META`, never plain in `trellis-device-v1`). In the desktop and mobile apps (Tauri `secret_*` commands, Capacitor
`SecureStoragePlugin`, on Android `SecureStorage`) the refresh tokens (`meta:[ws:<id>:]gxDropbox#refreshToken`, `…gxMs#refreshToken`) go to the platform
secret store that keeps WebDAV and sync-server secrets: js/platform/platform.js sets `TrellisVault.home(name) → {set, del}` for
those names, the vault's `vset` writes there instead of `trellis-vault-v1` (and removes any copy there), `TrellisVault.adopt`
reads them back at start (localStorage `trellis-vault-native` lists the names, never values; key `vault:<name>`), and a refresh
token sealed in the vault before moves once. A keychain write that fails leaves the value sealed in the vault (moved at a
later start); a delete always removes the vault copy, and a keychain delete that fails is listed in localStorage
`trellis-vault-native-del` (names only), retried at every start and never read back. `TrellisVault.wipeNative()` deletes every
keychain entry Trellis made (the listed refresh tokens and the platform secrets of every workspace); "Forgot it? → Erase"
(js/security/applock.js `wipe`) calls it before clearing storage. Plain copies left in device meta move at the first load
(`migrateMeta`). None is in exports, backups, recovery snapshots, `meta.all()` or sync snapshots; js/security/redaction.js also
learns `refresh_token=` / `token=` from request form bodies, and the apps' native HTTP (js/platform/platform.js `http`) passes
every request through `W11X.learn` too, so the debug log and toasts redact them. Tests RTC-04c, RTC-04d.

#### App lock

*From the old contract, "App lock (lib/applock.js AppLockCore, js/security/applock.js AppLock; prefix lk, strings lock.*)":*

Clean room from the documented behaviour of Anytype's PIN lock (optional; asked on open and after inactivity): no Anytype code read.
Per device, never synced, never in a backup:
```
localStorage "trellis-lock-v1" = {v: 1, kind: "pin" | "pass", kdf: {name: "PBKDF2", hash: "SHA-256", iter: 600000},
  salt (16 random bytes, base64), hash (32 bytes, base64), idle: 1 | 5 | 15 | 60 | 0 (minutes; 0 = never), hide: bool,
  fails (wrong attempts in a row), until (epoch ms before which no attempt is checked)}
```
- The PIN (4–12 digits) or passphrase (6–128 characters, NFC) is never stored: only `PBKDF2-SHA256(secret, salt, iter)` through
  WebCrypto (`AppLockCore.hashSecret`); a record with fewer than 310,000 iterations or another KDF is not a lock (`norm` → null).
  Verification compares in constant time. The lock is device-local: there is no lock record in synced settings.
- **Start**: the inline script in index.html (before first paint, with the theme) sets `<html data-lk>` when the record exists;
  CSS hides every body child but `#appLock`; `render()` and `renderBody()` (js/core/ui-base.js `isLocked()`) return at once. js/core/ui-base.js
  then loads lib/applock.js + js/security/applock.js, which lock once every page script has run (DOMContentLoaded). Nothing else of the
  lock is in the startup scripts.
- **Locked**: each content container (`#side #viewHead #viewBody #drawer #modalWrap #toasts #alerts #bulkbar #tabbar #topTitle`)
  is replaced by an empty shallow copy (same id, classes) and kept detached, so nothing that was drawn is in the DOM; anything
  written into a copy while locked is removed (MutationObserver); `document.title` is "Trellis" (or "Trellis — <workspace>",
  js/projects/workspace-isolation.js `fixTitle`); scheduled redraws are held (`holdRender`); every other body child is `inert`; keyboard,
  clipboard (copy, cut, paste) and drag-and-drop events reach no app listener: a window capture guard in js/core/ui-base.js runs
  before every other (the keyboard presets' window listener included, and before js/security/applock.js has loaded) and hands
  keydown to `AppLock.key` (R19-01). Sync keeps running and writes records; they are drawn on unlock. In-page notifications fired
  while locked are "Trellis" / `lock.notif` (js/tasks/reminders.js `sysNotify`, js/platform/platform.js `nativeNotify`); reminders the native
  shells schedule with the OS carry the same generic text while a lock is set (js/platform/platform.js `upcoming`). The desktop tray tooltip and tray menu line
  read "Trellis" only while locked (js/platform/native-shell.js `createTray({locked})`, R19-02).
- **Web Push while a lock is set** (owner decision): every write of the lock record (set, change, remove, attempts) calls
  `W10IUI.pushPrefsSync()` (js/platform/web-push-settings.js). While a record exists `pushPrefs()` carries `private: true` (left
  out otherwise) and `labels()` always carries `private: L("lock.notif")`. While this device is subscribed, `pushPrefsSync` first
  writes the lock flag (below), then `W13C.call("pushSync", W10IUI)` (js/platform/web-push-sync.js, lazy) re-sends the subscription
  (`POST /v1/push/subscriptions`) to every server it is on whose copy differs: `w10iPush.servers = [{base, ws, prefs}]`
  (`pushAdd` records the server on Turn on; `ws` is the workspace prefix whose device meta `<ws>w5dServer` and vault token
  `meta:<ws>w5dServer#token` reach that server), never to whatever server the open workspace uses; a subscription from before
  the list is taken to be on the current server. When the preferences change while a request is out, the flag is written and
  they are sent again (at most three rounds). The server pushes `title: "Trellis"`,
  `body: labels.private` (else "You have a reminder."), `private: true` with no task text, keeping `taskId`, `tag` and `actionUrl`
  (server/src/push-hooks.js `pushReminders`, server/src/push-reminders.js `cleanPrefs`). Second layer: the page writes
  `{locked, text: L("lock.notif"), origins}` (`origins`: the sync servers this device subscribed with; the only origins besides its
  own that a push's Complete/Snooze `actionUrl` may name, `W10I.pushUrl`) to IndexedDB `trellis-lockflag` (store `f`, key `lock`; `W10I.lockFlag(v)`) before it
  re-sends, and when it subscribes; the service worker reads it on every push (`W10I.swInstall(sw, flag)`) and, while locked or
  for a `private` payload, shows "Trellis" / that text and keeps no task text in the notification's `data`. It fails closed: a
  read that errors or is blocked (`onerror`, `onblocked`, an aborted transaction, no IndexedDB) counts as locked. Complete and Snooze
  stay on locked notifications (owner decision: kept). "Forgot it?" deletes `trellis-lockflag` with the other databases.
- **Lock screen** `#appLock`: `role="dialog"`, `aria-modal`, `aria-labelledby="lkT"`, a labelled password field (`inputmode=numeric`
  for a PIN), a polite status line (`#lkSt`) for wrong attempts and waits, Tab / Shift+Tab kept inside, Escape leaves the erase
  warning; direction and language follow the page (re-labelled when the catalogue arrives).
- **Wrong attempts**: `fails` and `until` are written with the record on every wrong attempt, so a reload keeps them. Three free
  attempts, then 15 s, doubling per wrong attempt, at most one hour (`AppLockCore.delayFor`). During the wait nothing is
  checked (`AppLock.unlock` → `"wait"`). A right secret resets both. An attempt is counted (written as wrong) before the slow
  check and reset when it was right, so attempts made at the same time in other tabs see the wait (R19-08); Settings' "current
  secret" check does the same.
- **Idle and hidden**: no pointer, key, wheel or touch input for `idle` minutes locks (checked every 5 s); `hide` locks on
  `visibilitychange` to hidden.
- **Forgot it?** shows a warning; "Erase and start over" clears localStorage and sessionStorage, deletes every IndexedDB database
  of the origin (`indexedDB.databases()`, plus the known Trellis names) and the `trellis-rt*` runtime caches, stops the unloading
  page from writing anything back, and reloads. Copies on a sync server, in a sync folder, on other devices or in the claude.ai
  host database are not touched.
- **Several tabs** (R19-03): "Lock now" locks every open tab (BroadcastChannel `trellis-lock`; idle and hidden locks stay per tab);
  a tab started before a lock was set loads the lock when another tab sets one (`storage` event). When the record goes away
  while a tab is locked (erased in another tab, or removed there), that tab reloads instead of opening (after an erase it writes
  nothing back first); `AppLock.unlock` without a record on a locked page reloads too. An erase (`localStorage.clear()` seen as a
  `storage` event with no key) stops writes and reloads every other tab, unlocked ones included (R19-11, LK-12). "Turn on" never replaces an existing
  record (R19-04).
- **Settings → General → App lock** (section id `lock`): turn on (PIN or passphrase, entered twice), idle minutes, lock when
  hidden, Lock now, change (current secret required), remove (current secret required). Under the intro, in both states,
  `lock.privacy` (`.lk-privacy`) says the lock hides Trellis on this device but doesn't encrypt data on disk, and that sync
  and backups keep running while locked; with encryption at rest on it reads `atrest.privacyOn` instead. The section ends
  with the "Encrypt this device's data" sub-section (`TrellisAtRest.html`, below). "Lock now" is also in the Ctrl+K palette
  and on Ctrl+Shift+L (Cmd+Shift+L); without a lock it points to Settings.
- **Biometrics**: a "Use biometrics" button appears only when a Capacitor `NativeBiometric` plugin is present
  (`verifyIdentity`); none ships today and no native code was added.
- **Passkey** (round 10): with a user-verifying platform authenticator on a secure page, Settings → App lock offers "Add a
  passkey" (form `lk-pk-add`, current secret required) and "Remove the passkey" (`lk-pk-off`); the record gains `pk: {id,
  spki, alg}` (lib/applock.js `norm` keeps only a well-formed one). The lock screen shows "Use passkey" (`#lkPk`); the
  assertion is verified in the page against `pk` (`AppLock.pkVerify`); success resets the counter like a right PIN. Without
  encryption at rest it gates the screen only (docs/SECURITY-MODEL.md "Passkey unlock"). With encryption at rest on, adding a
  passkey also enrols its PRF wrap of the data key, and a passkey added earlier shows `lock.pkNoPrf` with form `lk-pk-prf`
  (current passphrase, "Let the passkey open it"); once wrapped the section says `lock.pkPrfOn` (`[data-lk-prf="on"]`).
  While the data is sealed, `#lkPk` is shown only when the passkey has a wrap, and it must open the data key
  (`TrellisAtRest.unlockPrf`); see "Encryption at rest" → Passkey. "Remove the passkey" also removes its wrap. Strings `lock.pk*`.
- On its own it does not encrypt anything (a privacy screen; the Settings section says so): see docs/SECURITY-MODEL.md
  "App lock". The opt-in "Encryption at rest" below does, for passphrase locks.
API: `AppLock = {lockNow(), lock(), unlock(secret) → Promise<"ok" | "wrong" | "wait">, fill(el), html(), rec(), locked(), wipe()}`;
`AppLockCore = {KEY, ITER, MIN_ITER, IDLE_CHOICES, check(kind, s), hashSecret(s, salt?, iter?), verify(rec, s), delayFor(n),
norm(rec), afterFail(rec, now), afterOk(rec), waitLeft(rec, now)}`. Tests: test/applock.test.js (LKU-xx), test/applock.smoke.js (LK-xx).
`AppLock.key(e)`: the lock screen's keydown handler, called by js/core/ui-base.js's guard.

#### Encryption at rest

Opt-in (Settings → App lock → "Encrypt this device's data with the lock passphrase"); passphrase locks only: a 4–12 digit PIN
has at most 10^12 values and an offline guess of each costs one PBKDF2 run, so the section explains why it is refused
(`atrest.pin`). Web, PWA and the desktop / mobile apps' local backends; not the claude.ai host database (`kind "db"`) or the
sandbox.

- **Keys.** A random 256-bit AES-GCM data key, wrapped (`wrapKey`, AAD `trellis-atrest-v1|data-key`) by a KEK from
  `PBKDF2-SHA256(passphrase, 16-byte salt, 600,000)`. localStorage `"trellis-atrest-v1"` = `{v: 1, kdf: {name: "PBKDF2", hash:
  "SHA-256", iter, salt}, wrap: {iv, ct}, state: "enabling" | "on" | "disabling", at}` (lib/atrest.js `norm` refuses fewer than
  310,000 iterations or another hash). The opened data key is non-extractable and lives only in the page's memory. `kdf.name` picks
  the derivation from `AtRestCore.KDFS`; a build without that name refuses the record (`kdf_unavailable`). Hook for Argon2id:
  register `AtRestCore.KDFS.argon2id = async (passphrase, kdf) => CryptoKey` (AES-GCM, usages wrapKey + unwrapKey); nothing else changes.
- **Seam.** js/core/storage.js `choose(o)`: when the record exists and the backend is local, it returns a proxy backend
  (`AtRestBoot`) that loads lib/atrest.js + js/security/atrest.js and hands over to `TrellisAtRest.boot(o)`. The sealed backend is
  an IndexedDbStorage over database `"trellis-atrest"` whose records are `{id, s: "tra1." + base64(iv ‖ ciphertext)}` (AAD
  `trellis-atrest-v1|<collection>|<id>`; settings `settings|s`; op-log entries `{id, ops: [], s}` with AAD `oplog|<id>`). Its
  `init()` waits for the key, so `S.ready` stays false until unlock: nothing renders, syncs, reminds or backs up before.
- **Unlock.** The lock screen's passphrase derives the KEK, opens the data key (`TrellisAtRest.unlock`; a wrong passphrase is a
  wrong attempt with the lock's back-off), then the records open in slices of 1000. Records that fail to open are dropped
  (counted in `stats.dropped`). Biometrics are hidden while the data is sealed; the passkey is shown only with a wrap (next).
- **Passkey.** The wrap record may carry `wraps: [{kind: "prf", id (the lock passkey's credential id, base64url), salt (the
  32-byte PRF input, base64), iv, ct}]` (at most 4; `norm` drops malformed ones): the same data key wrapped (AES-GCM, AAD
  `trellis-atrest-v1|data-key|prf|<id>`) under `HKDF-SHA256(PRF output, salt, info "trellis-atrest-v1|prf-kek")`, PRF outputs
  shorter than 32 bytes refused. `AtRestCore.prfSalt()`, `addPrf(rec, passphrase, {id, salt, out})` (the passphrase must open
  the data key; replaces the wrap for that id), `unlockPrf(rec, id, out)` → non-extractable data key (codes `no_wrap`,
  `wrong`), `prfWrap(rec, id)`, `dropPrf(rec)`; `rewrap` keeps `wraps` (same data key). Page side: `TrellisAtRest.prfSalt(id)`
  ("" without a wrap), `newPrfSalt()`, `addPrf(pass, id, salt, out)`, `dropPrf()`, `unlockPrf(id, out)` (resolves the waiting
  start like `unlock`); like a re-wrap, a wrap change is a write of the record, so other tabs reload.
  js/security/applock.js asks the authenticator: `pkVerify(pk, {prf})` adds `extensions.prf.eval.first` and returns the
  output in `o.out` after the assertion verified; `pkCreate` asks for `extensions.prf`. Tests ARU-07, ARU-08, AR5-11, AR5-12.
- **Lock.** `AppLock.lock()` with the key in memory flushes every write (store and vault) and reloads: the key and plaintext leave
  memory. Lock when hidden therefore reloads on every hide.
- **Sync, reminders, push.** Before unlock, sync is refused (`Hooks "sync:before"` → `{code: "locked"}`, `atrest.syncLocked`) and
  nothing is loaded, so no in-page reminder fires. Notifications the OS already holds carry the lock's generic text (a lock is
  set). Web Push needs no plaintext: the server's payload is already generic while a lock is set (App lock above).
- **Other stores.** Sealed while on: automatic backups' `data` (AAD `bk|<id>`), document-page history title and body
  (`hist|<id>`, js/notes/docs-history.js), large attachments' chunks (`file|<id>|<i>`, `enc: 1`, js/tasks/attachments-large.js).
  Kept in memory only: recovery snapshots (js/io/recovery-snapshots.js) and the Taskwarrior undo journal (js/taskwarrior/undo.js).
  Downloads and restores open them; a folder backup stays plain (the user chose that folder).
- **Turning it on** (`enable`, current passphrase required, plus an acknowledgement that a forgotten passphrase means erasing the
  device): record `state: "enabling"`; writes go to both copies (`tee`); the whole library and op log are written sealed and read
  back; then one record write `state: "on"` commits; the plain copies are erased (`erasePlain`: localStorage library and op-log
  keys, the plain stores of `trellis-web` / `trellis`, `trellis-recovery`) and the side stores are sealed. A start that finds
  `"enabling"` drops `trellis-atrest` and keeps the plain copy (toast `atrest.interrupted`).
- **Turning it off** (`disable`, passphrase required; also required before the lock can be removed or changed to a PIN): record
  `state: "disabling"`; the sealed copy stays authoritative while the plain copy is written and read back; removing the record
  commits; then `trellis-atrest` is deleted and side stores are opened. A start that finds `"disabling"` uses the sealed copy and
  moves the record back to `"on"`.
- **Change passphrase** re-wraps the same data key (`rewrap`); records are not rewritten.
- **Forgot it?** erases the device as before (`trellis-atrest` is in the wipe list): there is no recovery.
- **Several tabs.** Turning it on or off reloads every other tab (BroadcastChannel `trellis-atrest` and the `storage` event on
  the record); their storage is frozen first (`TrellisStorage.freeze`) so they write nothing back.

API: `TrellisAtRest = {boot(o), unlock(pass), waiting(), on(), active(), enable(pass), disable(pass), rewrap(old, new), prfSalt(id),
newPrfSalt(), addPrf(pass, id, salt, out), dropPrf(), unlockPrf(id, out), drop(),
sealText(aad, s), openText(aad, s), sealBytes(aad, u8), openBytes(aad, u8), html(lockRec), available(), erasePlain(key), stats}`;
`AtRestCore = {KEY, DB, ITER, MIN_ITER, PREFIX, KDFS, create(pass, {iter}), unlock(rec, pass), rewrap(rec, old, new), norm(rec),
seal(key, aad, text), open(key, aad, s), sealBytes, openBytes, isSealed(s), prfSalt(), addPrf(rec, pass, {id, salt, out}),
unlockPrf(rec, id, out), prfWrap(rec, id), dropPrf(rec)}`. Tests: test/atrest.test.js (ARU-xx),
test/atrest.smoke.js (AR4-xx keys remembered on the device, AR5-xx encryption at rest). Unlock timing (10,000 tasks, headless
Chromium): passphrase derivation about 85 ms, opening the records about 0.75 s, unlock to ready about 1.5 s.

#### Safe links

*From the old contract, "Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)":*

- **Safe links (N8).** Drawer links render an `href` only when `W13D.safeHref` accepts it (scheme-less text gets `https://`;
  `host:port` counts as scheme-less); js/security/secrets-and-allowlists.js `safeUrl` (TrellisSafe.url) also refuses what `W13D.safeHref` refuses, so every
  `safeUrl` caller follows it. Rendered notes: `data:` image / audio / video / PDF links become `href="#" data-act="att-open"
  data-src=…`; other refused links lose their `href`. Attachments: `attA(a, src)` = `<a data-act="att-open" data-v=id>` with a
  real `href` only for a non-`data:` source of a viewable type; `attOpen(src, name, type)` turns a `data:` source into a `blob:`
  copy (revoked after 60 s), opens viewable types (`ATT_VIEW`: PNG, JPEG, GIF, WebP, AVIF, BMP, PDF, audio, video, text/plain;
  for `data:` the URL's own type counts) in a new tab without an opener, and downloads everything else under the file's name
  (an `<a download>` with `target="_blank"` `rel="noopener"`: another site's address ignores download, R19-07).
  Used by the task drawer, the project dialog (js/views/view-options.js) and the PDF fallbacks (js/tasks/row-order.js).
  A stored (synced) type is not trusted (R19-05): `attMime(t)` = the part before the first `;`, which must be one bare
  `type/subtype` (lower-cased; parameters dropped, a comma inside them is fine), else `application/octet-stream` (a comma list
  in the type part included (a `blob:` URL typed "image/png,text/html" opens as
  HTML in the app's origin); `attView(t)` = `ATT_VIEW` (anchored) on `attMime(t)`. Every Blob made from a stored type takes
  `attMime`: the large-file store (`W7D.files.putFile` / `getFile`), the sync server's and Dropbox's downloads (`W10D.blobFile`)
  and the slip-box import (js/notes/zettel.js). PDF `<object>`s built from attachment data (js/tasks/row-order.js preview and
  View larger, js/notes/editor.js PDF blocks) take `pdfData(src)`: another site's `https:` address as `data`, any other source
  as `data-pdf`, which `pdfObjs()` replaces with a PDF-typed `blob:` copy, so a local file whose own type is HTML or SVG is never
  embedded under only `type="application/pdf"` (WebKit and Firefox may follow the content's type; R19-09). js/objects/files.js
  already re-wraps. Tests: test/files-safety.smoke.js (R19F-xx).

*From the old contract, "Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (wave13-e.js W13E; prefix w13e, strings w13e.*)":*

- **Safe links (E5, N8 follow-up).** `linkHref(u)` (ui-base.js) = scheme-less text gets `https://`, then `W13D.safeHref`; used
  by the drawer links (js/tasks/drawer.js), people links (js/review/flows.js `p.link`) and Plane module links (js/plane/plane.js): a refused link
  renders without `href`. The Files page Download (js/objects/files.js) is a button (`fo-dl`): a `data:` source becomes a `blob:` copy
  (revoked after 60 s) downloaded under the file's name; no `data:` href is put in the page.

<a id="feature-platform"></a>

### 6.15 platform: Native and PWA glue: platform layer, native shells, Web Push service-worker side

Folder `app/js/platform` ([code map](../docs/CODEMAP.md#area-platform)). Only meaningful in the desktop, mobile and PWA builds.

Native and PWA glue: the platform layer the builds inject (js/platform/platform.js), the native shells' features (tray, window options, local API, device calendar, iOS App Group), and Web Push on the service-worker side.

**At a glance** (`node scripts/contract-check.js --glance platform` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/platform/web-push.js` (start-up; `W10I`): Web Push, service-worker side (W10I.swInstall) Tests: globals.smoke.js*, sw-cache.smoke.js, wave10-int.smoke.js, wave10-int.test.js.
- `js/platform/web-push-sync.js` (lazy, loaded by `js/tasks/link-titles.js` `W13C.call`): the push subscription's per-server preference re-send (`pushSync`, `pushAdd`; merged into `W13CM`). Stored: device meta `w10iPush.servers`. Tests: applock.smoke.js (LK-13, LK-14).
- `js/platform/web-push-settings.js` (start-up; `W10IUI`): Web Push settings (notifications with Trellis closed) ACT: `w10i-push-on`, `w10i-push-off`, `w10i-push-load`, `w10i-push-test`. Registers: `SETTINGS_SECTIONS`, `Hooks: settings:saved`. Stored: `localStorage w10i-meta-`. Tests: audit8-app.smoke.js*, extension-order.smoke.js, globals.smoke.js*, redteam-client2.smoke.js*, sw-cache.smoke.js, wave10-int.smoke.js, wave12-ui.smoke.js*.
- `js/platform/web-push-section.js` (lazy, loaded by `js/platform/web-push-settings.js Lazy.group("w10i-push")`): Settings → Reminders → Notifications with Trellis closed (prefix w10i, part of W10IUI): the section's HTML. Subscribing, unsubscribing and the handlers stay at start-up in js/platform/web-push-settings.js, which shares pushBlocker through Lazy.ctx("w10i-push").
- `js/platform/desktop-images.js` (lazy, desktop only, loaded by `js/platform/platform.js`; `DesktopImages`): Pictures from other sites come through the shell, from approved sites only. Tests: desktop-images.smoke.js.
- `js/platform/native-shell.js` (lazy, loaded by `js/platform/platform.js`, `index.html (inline)`; `W13D_NATIVE`): Round 10 clean-room build, wave D (strings w13d.*) ACT: `form:w13d-imap`, `w13d-imap-check`, `w13d-imap-off`, `w13d-win`, `w13d-api`, `w13d-api-regen`, `w13d-api-copy`, `w13d-cal-on`, `w13d-cal-refresh`, `w13d-cal-target`. Stored: `meta calPush`. Strings: `common.*`, `drawer.*`, `dx.*`, `nav.*`, `settings.*`, `vx.*`, `w10a.*`, `w13d.*`, `w5b.*`. Tests: native-shell.smoke.js, native-shell.test.js.
- `js/platform/platform-ai.js` (native / PWA builds only): Trellis platform glue, part 3 of 4, bring-your-own AI key. Tests: inbound-coverage.test.js, atrest.smoke.js, redteam-client.smoke.js.
- `js/platform/platform-ics.js` (native / PWA builds only): Trellis platform glue, part 2 of 4, calendar feeds. Stored: `trellis-ics-cache-v1`. Tests: atrest.smoke.js, redteam-client.smoke.js.
- `js/platform/platform-pure.js` (native / PWA builds only; `TrellisPlatformPure`): Trellis platform glue, part 1 of 4, pure helpers. Tests: inbound-coverage.test.js, atrest.smoke.js, redteam-client.smoke.js.
- `js/platform/platform.js` (native / PWA builds only; `TrellisPlatform`): Trellis platform glue, part 4 of 4, the runtime. ACT: `pf-set`, `pf-secret`, `pf-provider`, `pf-webdav`, `pf-autostart`, `pf-shortcut`, `form:pf-ics`, `pf`. Registers: `Store.on`. Stored: `localStorage trellis-lock-v1`, `localStorage trellis-net-hosts-v1`, `localStorage trellis-platform-v1`, `localStorage trellis-secret:`, `meta wsConf`, `trellis-lock-v1`, `trellis-net-hosts-v1`, `trellis-net-hosts-v2`, `trellis-platform-v1`. Strings: `ha.*`, `lock.*`, `pwa.*`, `w10a.*`. Tests: arch.test.js*, bench-features.smoke.js*, browser-lib.test.js, collab.smoke.js*, d-integrations.test.js, inbound-coverage.test.js, inbound.test.js, atrest.smoke.js, link-preview-net.test.js, net-sec.smoke.js*, parity3.smoke.js*, platform-selfhosted.test.js, platform.smoke.js, pwa-plus.smoke.js*, redteam-client.smoke.js, secret-fields.test.js, sync-writer-tab.test.js, wave10-ai.smoke.js*.
- `js/platform/pwa-plus.js` (lazy, loaded by `js/platform/platform.js Lazy.group("pwaplus")`): The installed web app's extras, page side. ACT: `pwa-persist`, `pwa-contact`, `pwa-float-timer`, `pwa-float-notes`, `pwa-float-sticky`. Registers: `AFTER`, `DRAWER_AFTER ×2`, `Store.on`, `Hooks: notify:show, render:end, task:saved, settings:saved`. Stored: `localStorage trellis-lock-v1`, `trellis-lock-v1`, `trellis-pwa-persist-v1`, `trellis-pwa-v1`. Tests: pwa-plus.smoke.js.
- `js/platform/pwa-sw.js` (lazy, loaded by `js/platform/platform.js Lazy.group("pwaplus")`; `PWASW`): The installed web app's extras, service-worker side. Stored: `trellis-pwa-v1`. Tests: pwa-plus.smoke.js.

#### Installed app (PWA)

The PWA build (`node scripts/build-web.js pwa`) uses the web platform's installed-app features. Everything is feature-detected
and only the PWA build carries it: js/platform/platform.js registers the Lazy group "pwaplus" (js/platform/pwa-sw.js, then
js/platform/pwa-plus.js; no Features switch, `eager: "idle"`) only when `TRELLIS_PLATFORM` is `"pwa"`, so the claude.ai
artifact, file:// pages and the desktop and mobile shells never load it. At start-up only a few lines run (`pwaBoot`): the
launch-queue consumer, the service worker's message listener, the two Settings sections and the layout rule for the window
controls overlay. Tests: test/pwa-plus.smoke.js (PWA-xx), scripts/build-web.test.js.

- **Manifest** (scripts/build-web.js `manifest()`): `share_target` POST `multipart/form-data` at `./?share-target=1` (title,
  text, url, `files`: images, PDF, text files); `file_handlers` (`./?file-handler=1`: .md / .markdown, .txt / .taskpaper, .ics,
  .csv, .json); `launch_handler.client_mode` `["navigate-existing", "auto"]` (the open window loads the launch address, so a POST share, a file and a shortcut each arrive as a start-up address; focus-existing would drop a share's POST body); `handle_links: "preferred"`; `protocol_handlers`
  web+trellis; shortcuts Inbox, Today's Focus, Quick add (`./?pwa=quick-add`), Mind sweep (`?pwa=mind-sweep`), Weekly review
  (`#review`), Calendar (`#calendar`), Search (`?pwa=search`); `note_taking.new_note_url` `./?pwa=new-page`; `edge_side_panel`;
  categories; `screenshots` (wide and narrow PNGs drawn at build time by `renderScreenshot`, cached on first use, not precached);
  `widgets` (Windows widgets board, Edge on Windows 11, experimental): "today" and "quickadd", Adaptive Card templates
  `assets/widgets/today.json` / `assets/widgets/quick-add.json` written by the build (`WIDGET_TEMPLATES`), data `widgets/*-data.json`
  answered by the worker.
- **Service worker** (`SW_REV` 5; `SW_IMPORTS` adds js/platform/pwa-sw.js, `PWASW.install(self)`): the share-target POST is
  the only non-GET request it answers (`PWASW.parseShare`: at most 10 files and 25 MB; images, text and PDF only), keeps the
  share in IndexedDB `trellis-pwa-v1` (stores `kv`, `shares`, `queue`) and answers 303 to `./?share-target=1&shared=<id>`
  (`share-error=1` when it could not be kept). Notification actions have one path: the page's reminders carry the Web Push
  reminders' actions (`complete`, `snooze`) and js/platform/web-push.js's `notificationclick` takes both kinds: with the sync
  server's `actionUrl` it posts there as before; with `data.local` and no `actionUrl` it calls `self.trellisLocalAction`
  (`PWASW.localAction`), which puts the action into `queue` and tells every window `{type: "trellis-pwa", what: "queue"}`; a
  plain click focuses the task (`trellis-open-task`) for both. Widgets: `widgetinstall` / `widgetresume` send template and
  data (`self.widgets.updateByTag`), a `widgetclick` "add" queues `{kind: "capture", text}` for the page, the page's
  `{what: "widgets"}` message and a periodic refresh update them. `periodicsync`
  "trellis-refresh": open windows get `what: "periodic"`; with none, the calendars in kv `feeds` (https only, direct requests)
  are fetched into kv `ics:<id>` and the badge is set from kv `badge`. `sync` "trellis-flush": open windows get `what: "flush"`.
  No new network endpoints.
- **Quick Entry with Autofill** (wave G, Things #40): the manifest shortcut Quick entry (`./?pwa=quick-entry`, also with
  `&title=&url=&text=`, which js/platform/platform.js passes on for this action only) runs `PWAX.quickEntry(q)`: the web-page add
  dialog (`spvOpenBookmark`, js/tasks/bookmarklet.js) filled from those parameters, else from the clipboard (a link →
  its address, text → title and notes) where the browser lets the page read it. The desktop app's quick capture window
  (capture.html, the global shortcut) fills in a link copied to the clipboard once per link. Deferred (needs native code): the
  frontmost app's page or mail message (macOS: AppleScript for Safari / Chrome tabs and Mail's selected message; Windows: UI
  Automation of the browser's address bar), read by a Tauri command the capture window calls when it opens.
- **Page side** (`PWAX`): the launch queue's files open the importers' previews (.md → Obsidian checklists, .txt / .taskpaper →
  TaskPaper, .ics → Apple Reminders, .csv → the CSV mapper, .json → the settings file, another app's export by
  `IOX.detectJSON`, or a Trellis backup's restore dialog); nothing is imported until the user confirms. `targetURL` launches
  run `?pwa=` actions, deep links and routes; the start-up address (`TRELLIS_PWA_BOOT_URL`) is handled once. A share becomes
  one Inbox task (first line the title, the rest notes, files through `uploadFiles`). Reminders: sysNotify asks Hooks
  `"notify:show"` (`{title, body, taskId}`, false = shown), and the page shows task reminders through the worker with Done /
  Snooze 10 min; queued actions run through `ACT["al-done"]` / `ACT["al-snooze"]` at start, on the worker's message and when
  the window comes back; queued Quick add widget captures go through `quickAdd` to the Inbox. kv `widget-today` holds the Today
  list (open tasks due or planned today or earlier, at most 8; empty while App Lock is on) and kv `widget-labels` the Quick add
  labels. Periodic sync is registered (at most every 12 h) when the permission is granted; a periodic message
  runs `TrellisPlatform.runSync("periodic")`, `VX.icsRefreshAll` and `VX.icsIngest` (js/calendar/subscriptions.js). A task
  saved offline with sync on registers Background Sync; the online event runs a sync round too. `navigator.storage.persist()`
  is asked once (`trellis-pwa-persist-v1`) after the first real task in the installed app (not the sandbox). The window
  controls overlay gets `#pwaTitlebar` (name and a search box feeding `#search`; drag region via `app-region`). The Contact
  Picker adds a button to the drawer's Assigned to / Waiting on label. kv `badge` follows `VX.badge`. Float (Document
  Picture-in-Picture, where `documentPictureInPicture` exists; the button is not drawn elsewhere): the focus timer card
  (`AFTER`) and the drawer's Notes heading (`DRAWER_AFTER`) get a Float button (`pwa-float-timer`, `pwa-float-notes`; wave G: each
  sticky of the Stickies page too, `pwa-float-sticky` / `PWAX.floatSticky(id)`: title and text in the sticky's colour, saved to
  `S.settings.stickies` through saveSettings and following `settings:saved`; without Picture-in-Picture a small ordinary window
  from `window.open`, not kept on top) that
  opens one always-on-top window with the page's styles: the timer's phase, time and Start / Pause (`ACT["pomo-toggle"]`),
  or the task's notes in a text box saved through `updateTask` (and following `Store` changes made elsewhere).
- **Settings**: About → Installed app (`pwa-installed`: whether installed, the badge count shown, and a table of each capability
  with "available here" and where it works) and Data → Storage on this device (`pwa-storage`: kept or may be cleared, usage,
  "Ask to keep Trellis's data").
- **Already there and listed in the table**: Badging (js/views/logbook-and-badge.js), Wake Lock (js/views/views.js), Web Share,
  BarcodeDetector (js/spaces/p2p-ui.js), Web Push (js/platform/web-push*.js), backups to a folder (js/io/backups.js) and the
  Obsidian vault folder (js/integrations/obsidian-watch.js) through the File System Access API.
- **Strings**: `pwa.*` (76 keys), translated into every shipped language.

#### Desktop shell commands

*From the old contract, "Wave 5 (wave5-big.js, prefix w5b)":*

**Desktop shell** (desktop/src-tauri/src/signed_marks.rs): a bookmark is `{id, title, kind: "file" | "command", target, sig:
{k, s}}`; `sig` is the Ed25519 public key and signature (hex) of the computer it was added on, over its id, kind and target.
`bookmark_sign(id, kind, target)` shows the target in a native question and returns `sig` (null: the person said no).
`bookmark_open(id, kind, target, sig)` opens the path / spawns the program (no shell), after another native question, only
when this computer or a linked one signed exactly that; otherwise it fails with `bookmark:unsigned`, `bookmark:changed` or
`bookmark:unlinked`. `bookmark_links()` → `{me, list: [{k, name, at}]}`; `bookmark_link_remove(k)`. Linking:
`bookmark_link_start(name)` → hello, `bookmark_link_answer(hello, name)` → answer, `bookmark_link_reveal(answer, name)` →
reveal, then `bookmark_link_confirm(reveal | null, name)` on both (the six digits, a native question). The messages travel
in `settings.bookmarkLink` `{"<attempt>:<1|2|3>": {m, at, updatedAt}}` (SYNC_KEYS). These replace the unsigned
`bookmark_open_path(path)` and `bookmark_run(program, args)` and the page's own confirmations (localStorage `w5b-bm-ok-v1`, no
longer read), which are gone.

#### Native shells: server and desktop features (W13D)

*From the old contract, "Round 10 (clean-room build) — wave D: server and native shells (js/platform/native-shell.js W13D; prefix w13d, strings w13d.*)":*

Loaded on first use, never at start-up. `index.html` carries a small inline stub that defines `W13D.safeHref(url,
{preview})` (N8: returns the URL, or `null` for `javascript:`, `vbscript:`, `file:` and `data:` links; raster `data:image`
only with `preview`) and adds `js/platform/native-shell.js` 3 s after start when the apps' platform layer or a Trellis Sync server
is present; `js/platform/platform.js` adds it when a native feature needs it. The module extends the same `W13D` object
(`full: true`) and wires itself through `SETTINGS_SECTIONS` (ids `w13d-imap` → Integrations, `w13d-win` → General,
`w13d-api` → Integrations, `w13d-cal` → Calendar) and `ACT` (`form:w13d-imap`, `w13d-imap-check`, `w13d-imap-off`,
`w13d-win`, `w13d-api`, `w13d-api-regen`, `w13d-api-copy`, `w13d-cal-on`, `w13d-cal-target`, `w13d-cal-refresh`).
Pure parts (tests: `test/native-shell.test.js`, `test/native-shell.smoke.js`): `safeHref`, `version(rec)` (64-bit FNV-1a ETag),
`traySummary`, `createTray`, `windowPrefsHTML`, `windowPrefsPatch`, `titlebarHTML`, `createApi`, `eventFor`, `createCalPush`,
`captureFields`, `importQueue`, `snapshotOf`, `writeSnapshot`, `wireAppGroup`, `createQuitGuard`.

- **Desktop close warning (SP-FD08, desktop part).** A real quit (the tray's "Quit Trellis", the close button set to quit or
  with the tray icon off, "Quit" in the ask-on-close dialog) goes through lib.rs `request_quit`: it emits
  `trellis://quit-request {id}` to the main window and waits up to 2 s (native13 `QUIT_ANSWER_MS`) for the command
  `quit_answer({id, action})`. The page (`createQuitGuard({listen, invoke, open, confirm})`, wired by install() with
  `S.settings.warnUnfinishedDay && spDayOpen()`) answers `"quit"` at once when the day is finished or the warning (C72) is off;
  otherwise `"wait"` (the shell shows the window and stops its timer), the native confirm, then `"quit"` or `"stay"`. Answers to
  an older request are ignored; without an answer in time (page not loaded yet, frozen) Trellis quits anyway. Hiding to the tray
  never asks.
- **Tray tooltip (26).** `tray_set_summary({text})`: "Trellis · N in Today's Focus" and up to four titles (5 lines, 120
  characters); debounced 1 s after a Store change and again at local midnight. Linux has no tray tooltips: the tray menu's
  first, disabled item shows the first line.
- **Window options (301).** `desktop.json` `window: {close: "tray"|"quit"|"ask", tray: bool, frame: "system"|"builtin"}`
  (device only, next to `sync_folder`). Commands `window_prefs_get` → `{close, tray, frame, activeFrame}`,
  `window_prefs_set({close?, tray?, frame?})`, `tray_set_visible({visible})`, `window_control({action: "minimize" |
  "toggle_maximize" | "close"})`. Tray off: closing quits and launch at login opens the window. "Ask": a native dialog,
  then "Remember this choice?". `frame` applies at start (frameless window plus the app's `.w13-tb` title bar with a drag
  region; double-click maximises).
- **Local API (249).** `desktop.json` `localApi: {enabled, port (47821), token (64 hex), allowChanges, allowArchive,
  allowDelete, origin}`. Commands `local_api_get`, `local_api_set({patch})`, `local_api_regenerate`, `local_api_ready`,
  `local_api_reply({id, status, headers, body})`; the shell emits `trellis://api-request` `{id, method, target, headers,
  body}`. Routes (as server `/v1`, N7, without the prefix): `GET /health`; `GET /tasks` (status, query, all, deleted,
  projectId, isFocusedToday, limit, offset; `versions`, ETag, 304); `GET/PATCH/DELETE /tasks/:id` (If-Match; DELETE moves to
  Trash); `POST /tasks` (`{title, props}` or quick-add `{input}`); `POST /tasks/:id/complete|archive|restore|reopen`;
  `GET/POST /projects`, `GET/PATCH /projects/:id`; `GET/POST /areas` (find-or-create); `GET/POST /sections`,
  `PATCH /sections/:id` (409 on a name clash); `GET /people`; `GET /search?query=`. Errors `{error, message?}`.
- **Device calendar (201).** Device meta `calPush: {enabled, targetId, targetName, map: {taskId: eventId}, hashes}` (never
  synced). `TrellisPlatform.cal`: `requestAccess()`, `targets()` → `[{id, title, account, writable}]`, `find({calendarId,
  marker})`, `upsert({calendarId, eventId, taskId, title, notes, location, allDay, start, end, marker})` → `{eventId}`,
  `delete({calendarId, eventId, marker})` → `{deleted}`. Desktop: `cal_supported`, `cal_access`, `cal_targets`, `cal_find`,
  `cal_upsert({ev})`, `cal_delete` (macOS Calendar, Linux Evolution Data Server; UID `trellis-<id>@trellis.app`). Apps: the
  `TrellisCalendar` Capacitor plugin (iOS EventKit, Android calendar provider). A timed start → an event lasting the
  estimate (30 min default); a date-only start or a due date only → all day; done, archived, deleted, reference and undated
  tasks have their event removed. Marker `trellis:task/<id>` in the URL / custom app URI and at the end of the notes; events
  without it are never changed. Debounced 10 s after a task change, on start and on resume. Calendar feeds read by the apps
  skip events carrying the marker (`URL:trellis:task/…`, `X-TRELLIS-TASK`).
- **iOS App Group (27, 246).** Container `group.app.trellis.tasks`: `queue/<ms>-<id>.json` `{v: 1, id, source, createdAt,
  title?, text?, url?, note?, tags[], project?, due? (YYYY-MM-DD), confirm, attachments: [{file, type, size, name}]}` and its
  files `queue/<ms>-<id>-<n>.<ext>` (images and PDF, at most 5, 20 MB each); `snapshot` `{v: 1, savedAt, lists: {inbox,
  focus, next, waiting, someday: [{id, title, status, due}]}}` (50 per list), excluded from backups; `locked` while App Lock
  is on (no snapshot then). `TrellisPlatform.appGroup` (plugin `TrellisAppGroup`): `list("queue")`, `read(name)`,
  `readFile(name)` (base64), `write("snapshot"|"locked", text)`, `remove(name)`, `onChange(fn)`. Items become Inbox tasks
  (links get the supplied title, so no page-title lookup); `confirm: true` (the Capture intent) opens the capture sheet
  pre-filled instead.
- **Strings.** 44 keys `w13d.*` in `locales/en.json`, `js/i18n/i18n.js` and every locale.

<a id="feature-i18n"></a>

### 6.16 i18n: Message catalogue and interface languages

Folder `app/js/i18n` ([code map](../docs/CODEMAP.md#area-i18n)). Referenced by path from scripts/i18n-embed.js and scripts/build-web.js.

The English catalogue (`I18n`, js/i18n/i18n.js, which keeps only the strings the first screens read, its "en-core" block written by scripts/i18n-embed.js; the whole catalogue is js/i18n/i18n-en.js, preloaded by index.html beside the start-up scripts and run by `I18n.whenFull`, which core.js initBackend waits for (at most 4 s) before the first screen; `I18n.fill` takes it, `I18n.onFull` listeners redraw when a string was looked up before it came), interface languages loaded on demand (`I18nX`, js/i18n/languages.js; app/locales/*.json) and leftover strings. Every user-facing string goes through `I18n.t`; the strings prefixes of each feature are in its "At a glance" list.

**At a glance** (`node scripts/contract-check.js --glance i18n` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/i18n/i18n.js` (start-up; `I18n`): Trellis i18n: tiny message catalogue with {name} interpolation and ICU-style plurals. I18n.t("toast.completed", { title: "Buy milk" }) → "Completed “Buy milk”" … Strings: `afa.*`, `afd.*`, `afe.*`, `afp.*`, `alerts.*`, `bench.*`, `board.*`, `bulk.*`, `capture.*`, `common.*`, `date.*`, `density.*`, `diag.*`, `drawer.*`, `dx.*`, `edg.*`, `em.*`, `email.*`, `enc.*`, `fd.*`, `filters.*`, `focus.*`, `fx.*`, `gcal.*`, `group.*`, `gx.*`, `hold.*`, `i7.*`, `interact.*`, `io.*`, `ix.*`, `keys.*`, `lang.*`, `lf.*`, `links.*`, `lists.*`, `live.*`, `lock.*`, `ltb.*`, `mg.*`, `nav.*`, `om.*`, `ox.*`, `p2p.*`, `plan.*`, `planned.*`, `plx.*`, `pomo.*`, `projects.*`, `qa.*`, `ref.*`, `repeat.*`, `review.*`, `route.*`, `row.*`, `rtc.*`, `settings.*`, `shell.*`, `sort.*`, `sp.*`, `spv.*`, `sub.*`, `sync.*`, `tab.*`, `timeline.*`, `toast.*`, `today.*`, `tpl.*`, `trash.*`, `tt.*`, `tw2.*`, `tw4.*`, `twa.*`, `twb.*`, `up.*`, `ux.*`, `vx.*`, `w10a.*`, `w10d.*`, `w10i.*`, `w10u.*`, `w11n.*`, `w11s.*`, `w11x.*`, `w12c.*`, `w12n.*`, `w12u.*`, `w13a.*`, `w13b.*`, `w13c.*`, `w13d.*`, `w13e.*`, `w5b.*`, `w5d.*`, `w5u.*`, `w6d.*`, `w6u.*`, `w7d.*`, `w7u.*`, `w9a.*`, `w9d.*`, `w9p.*`, `w9u.*`, `xo.*`, `zk.*`. Tests: extension-order.smoke.js*, globals.smoke.js*, i18n-extra.build.test.js, i18n-extra.smoke.js*, i18n-extra.test.js, parity.smoke.js, perf-app.js*, perf-w11p.smoke.js*, roster-unknown-op.smoke.js*, sw-cache.smoke.js*, wave10-ai.smoke.js*, wave10-ui.smoke.js*, wave6-ui.smoke.js*, wave7-ui.smoke.js*.
- `js/i18n/languages.js` (start-up; `I18nX`): Trellis i18n extras (languages.js) ACT: `px-lang`, `ix-tz`, `ix-ws`, `fl-change`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `Hooks: render:before, render:after`, `SETTINGS_CATEGORY_OF: ix-region`. Settings written: `language`, `timeZone (not in SYNC_KEYS)`, `weekStart`, `weekStartAuto (not in SYNC_KEYS)`. Stored: `trellis-lang-v1`. Strings: `ix.*`, `lang.*`. Tests: globals.smoke.js*, i18n-extra.build.test.js, i18n-extra.smoke.js, i18n-extra.test.js, perf-w11p.smoke.js, wave10-ai.smoke.js*, wave6-ui.smoke.js*.
- `js/i18n/leftovers.js` (start-up; `W9A`): Leftover strings in the UI language. Registers: `Pipes: quickadd:chips`. Tests: globals.smoke.js*, wave10-data.smoke.js, wave12-ui.smoke.js*, wave9-ai.smoke.js.

**See also:** [Date and time representation](#date-and-time-representation) (section 3: the time zone setting).

#### Interface language and translations

*From the old contract, "Date/time representation (everywhere)":*

- **Language** (`settings.language`: `"auto"`/unset = the browser's language, or
  `en|es|de|fr|pt-BR|ar|it|nl|pl|ja|zh-CN|ko|ru|tr|fa`). UI strings go through `I18n.t` (catalogues: locales/<code>.json,
  loaded on first use by js/i18n/languages.js — fetched, or app/locales/<code>.js on file:// pages; wave 11); `toLocale*String()` calls without a locale use the chosen language's locale (Automatic
  keeps the browser's); `<html lang dir>` follow it (`ar` and `fa` are RTL). Plurals use ICU `{count, plural, …}` with
  the language's Intl.PluralRules categories (Polish/Russian one/few/many/other, CJK other only).
  `settings.weekStartAuto: true` derives `weekStart` from the locale (Intl week info); otherwise `weekStart` is explicit.
  Quick add passes the UI language as `opts.lang`, so js/core/parse.js also reads that language's date words (`LOC_WORDS`;
  Japanese/Chinese match without spaces).
- **Adding UI strings — translations are required.** test/i18n-extra.test.js (IX-U1) fails when any shipped locale lacks
  an EN key. When you add keys to EN (js/i18n/i18n.js + locales/en.json), either add the translation to every
  `app/locales/<code>.json` (keep `{placeholders}` and plural variables identical) and run `node scripts/i18n-embed.js`,
  or — if you cannot translate now — list the keys (or `"block.*"`) in `app/locales/pending.json`; pending keys fall back
  to English and the test passes. Remove pending entries once translated (stale entries fail the test).
  `node scripts/i18n-embed.js` warns about untranslated keys.

*From the old contract, "Wave 11 performance at scale (wave11-perf.js, prefix w11p)":*

- **Languages load on demand.** The page carries English only (js/i18n/i18n.js). js/i18n/languages.js fetches `locales/<code>.json`; where the
  page cannot fetch its own files (file://, fetch refused) it loads `locales/<code>.js` (generated by `node scripts/i18n-embed.js`, which
  also keeps the `ix-catalogues` block = `CATS.__fetch/__script` current; `--check` in tests). The builds fetch only and do not ship the
  .js copies. `I18nX.preload()`: core.js initBackend waits (≤ 4 s) for the saved language before `S.ready`, so the first screen is in
  that language; localStorage `trellis-lang-v1` (per device, a hint only) starts loading last time's language while the page loads.
  New UI strings still go into app/locales/*.json; nothing else changes for modules.

*Module notes kept out of start-up files (the start-up trim):*

##### `app/js/i18n/languages.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* Trellis i18n extras (languages.js): interface languages, right-to-left layout, locale-aware dates and numbers,
 * first day of the week from the language, and a time-zone setting.
 *
 *  - Languages: English (built into i18n.js) plus Spanish, German, French, Portuguese (Brazil), Arabic (RTL), Italian,
 *    Dutch, Polish, Japanese, Simplified Chinese, Korean, Russian, Turkish, Persian (RTL), Traditional Chinese (zh-Hant;
 *    zh-TW/zh-HK/zh-MO browsers pick it), Hindi, Vietnamese, Ukrainian, Czech, Swedish, Danish, Hungarian, Indonesian,
 *    Thai, Greek, Romanian, Hebrew (RTL; iw browsers pick it), Bulgarian and Finnish (30 in all). Native names
 *    live in LANGS. The catalogues live in app/locales/<code>.json and load on first use (see ensure()): fetched by the
 *    builds and the artifact, or read from the generated app/locales/<code>.js (`node scripts/i18n-embed.js`) where the page
 *    cannot fetch its own files (file://). Only English is part of the page (i18n.js). test/i18n-extra.test.js checks the
 *    .js copies match and that every locale has every EN key with the same {placeholders}. Missing keys fall back to English.
 *  - Settings → Appearance: Language (Automatic = the browser's language) switches live, without a reload; <html lang dir>
 *    follow it. Settings → Appearance → Language and region: Time zone (default = this device) and First day of the week
 *    (Automatic = from the language, or Monday/Sunday/Saturday).
 *  - Dates and numbers: toLocaleDateString/TimeString/String calls that do not name a locale use the chosen language's
 *    locale (with Automatic they keep the browser's).
 *  - Quick add: QuickAdd.parse / parseBatch / parseDate get the UI language (opts.lang), so js/core/parse.js also reads that
 *    language's date words (morgen, mañana, demain, amanhã, غدا, weekday names, "in 3 days"…). English always works.
 *  - Time zone: tzWallNow() gives the wall-clock time in the chosen zone; core.js wallNow() (today(), nowStr(), ctx())
 *    and reminders.js use it, so Today, overdue, quick-add dates and reminders follow that zone. See CONTRACT.md.
 * Strings: IX("ix.*") keys in the ix block of i18n.js and locales/en.json.
 */
```

<a id="feature-settings"></a>

### 6.17 settings: Settings search, appearance and look-and-feel presets, list themes, density, keyboard presets and rebinding, quick tour

Folder `app/js/settings` ([code map](../docs/CODEMAP.md#area-settings)). How the app looks and is configured, as opposed to what it does.

How the app looks and is configured: Settings search, appearance and look-and-feel presets, list themes and backgrounds, density, date display, keyboard presets and rebinding, the quick tour.

**At a glance** (`node scripts/contract-check.js --glance settings` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/settings/key-presets.js` (start-up; `KP`): Trellis keyboard presets modelled on other apps. ACT: `form:kp-subtask`. Registers: `Layer points: act:form:kp-subtask`. Strings: `w13a.*`. Tests: bench-features.smoke.js, fixes-data.smoke.js.
- `js/settings/ai-switch.js` (start-up; `AFA`, `W10A`, `AiSwitch`): The AI Features switch (Features → AI, `featAI`) and the start-up stubs of the Lazy group "ai" (the js/ai/ folder), at js/ai/ai-writer.js's old slot (section 5 "Lazy groups"). Registers: `AFTER`, `DRAWER_AFTER ×2`, `ROUTES`, `Lazy.body`, `Lazy.nav`, `lazyLayer body:search`, `DRAWER_SECTIONS`, `Lazy.settings` (afa-ai), `AFE.registerSlash` (ask-ai), `Lazy.group "ai"`. Strings: `afa.*`, `lzf.aiAll*`. Tests: ai-switch.smoke.js, features.smoke.js, features.test.js.
- `js/settings/theme-files.js` (start-up): applies the font, text size and custom theme colours of this device (`AFA.applyLook`, `AFA.look`). Tests: ai-writer.smoke.js, w13-tasks.smoke.js, ai-switch.smoke.js.
- `js/settings/theme-files-ui.js` (lazy, loaded by `js/settings/theme-files.js Lazy.group("theme-files")`): The Settings sections for theme files, font family and text size per device (split out of js/ai/ai-writer.js; adds `AFA.importTheme`, `AFA.themeJSON`). ACT: `afa-cc`, `afa-cc-reset`, `afa-font`, `afa-font-name`, `afa-scale`, `afa-theme-export`, `afa-theme-import`, `afa-theme-clear`. Registers: `SETTINGS_SECTIONS ×2`. Stored: `layout accent`, `layout afaFont`, `layout afaFontName`, `layout afaScale`, `layout afaTheme`, `layout listTint`. Tests: ai-writer.smoke.js, w13-tasks.smoke.js, ai-switch.smoke.js.
- `js/settings/ai-switch-tail.js` (start-up): Start-up stubs of the Lazy group "ai" at js/ai/chat.js's old slot: the Starter space (AI) palette row and Settings → AI → Voice capture. Registers: `PALETTE_PROVIDERS`, `Lazy.settings` (w10a-voice). Tests: ai-switch.smoke.js, extension-order.smoke.js.
- `js/settings/smart-nav-setting.js` (start-up): Settings → Appearance. ACT: `fx-smart-nav`. Stored: `layout smartNav`. Tests: fixes-ui.smoke.js.
- `js/settings/list-themes.js` (start-up; `UX`): List themes and backgrounds per project or list (UX. ACT: `ux-theme`, `ux-bg-set`, `ux-bg-upload`, `ux-img-del`. Registers: `SETTINGS_SECTIONS`, `Layer points: act:ux-theme, act:ux-bg-set, act:ux-bg-upload, act:ux-img-del`. Settings written: `listThemes`. Stored: `trellis-ux-bg-v1`. Tests: ui-extra.smoke.js.
- `js/settings/key-rebinding.js` (start-up): Per-key rebinding, To Do key preset. ACT: `ux-rebind`, `ux-keymap-clear`, `ux-keymap-reset`, `ux-keymap-reset-all`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `HELP_SECTIONS`. Settings written: `keyMap`. Tests: ui-extra.smoke.js.
- `js/settings/quick-tour.js` (start-up): the Quick tour's Help button, palette command and first-run check. Registers: `HELP_SECTIONS`, `PALETTE_PROVIDERS`. Tests: wave7-ui.smoke.js.
- `js/settings/quick-tour-ui.js` (lazy, loaded by `js/settings/quick-tour.js Lazy.group("tour")`): Quick tour, with the time tracking and Planner steps (w7u, w9u). ACT: `w7u-tour`. Stored: `trellis-w7u-tour-v1`. Tests: wave7-ui.smoke.js, wave9-ui.smoke.js.
- `js/settings/list-backgrounds.js` (start-up): Unsplash list backgrounds with the user's own access key (W7D. ACT: `form:w7d-uns-key`, `w7d-uns-forget`, `form:w7d-uns-q`, `w7d-uns-use`. Registers: `AFTER`, `Layers: act:ux-theme, act:ux-bg-set, act:ux-bg-upload`, `Layer points: act:w7d-uns-use`. Settings written: `listThemes`. Tests: page-tree.smoke.js, wave7-data.smoke.js.
- `js/settings/things-keys.js` (start-up): Things keys in a browser. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: w9u-thkeys`. Tests: wave9-ui.smoke.js.
- `js/settings/things-keys-section.js` (lazy, loaded by `js/settings/things-keys.js Lazy.group("w9u-thkeys")`): Settings → Things keys in a browser: the section's HTML (section w9u-thkeys), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/settings/things-keys.js, which hands the names it needs over in Lazy.ctx("w9u-thkeys"). Loads lazily: the Lazy group "w9u-thkeys" (js/settings/things-keys.js), when Settings first draws the section. Tests: test/wave9-ui.smoke.js.
- `js/settings/things-evening-keys.js` (start-up): The Things key preset's Ctrl/Cmd+E (This Evening) and Ctrl/Cmd+Shift+M (Move) next to its Alt keys, with Help rows (w5u).
- `js/settings/adding-and-planning.js` (start-up): Settings sections "Adding and planning" (Magic Plus, suggested days, create project from task; General) and "Completion sound" (the rising pitch; Time tracking) (w5u). ACT: `w5u-set`, `w5u-set-sel`. Registers: `SETTINGS_SECTIONS ×2`.
- `js/settings/adding-and-planning-section.js` (lazy, loaded by `js/settings/adding-and-planning.js Lazy.group("w5u-lists")`): Settings → Adding and planning: the section's HTML (section w5u-lists), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/settings/adding-and-planning.js, which hands the names it needs over in Lazy.ctx("w5u-lists"). Loads lazily: the Lazy group "w5u-lists" (js/settings/adding-and-planning.js), when Settings first draws the section. Tests: wave5-ui.smoke.js.
- `js/settings/smart-lists-and-completion.js` (start-up): Hide empty smart lists in the sidebar, and the Settings section "Smart lists and completion" (tt). ACT: `tt-set`.
- `js/settings/smart-lists-and-completion-section.js` (lazy, loaded by `js/settings/smart-lists-and-completion.js Lazy.group("tt-lists")`): Settings → Smart lists: the section's HTML (section tt-lists), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/settings/smart-lists-and-completion.js, which hands the names it needs over in Lazy.ctx("tt-lists").
- `js/settings/settings-search.js` (start-up; `W10U`): Settings search: a search box on the Settings pages, and settings in Ctrl/Cmd+K (prefix w10u; W10U is the merged test hook); also the start-up `cho` section that loads js/settings/choices.js. ACT: `w10u-ss-go`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `PALETTE_PROVIDERS`. Strings: `cho.*`. Tests: choices.smoke.js*, extension-order.smoke.js*, globals.smoke.js*, wave10-ui.smoke.js, live-upload-switch.smoke.js*, wave6-ui.smoke.js*, wave7-data.smoke.js*.
- `js/settings/choices.js` (lazy, loaded by `js/settings/look-and-feel.js`, `js/settings/settings-search.js`, `js/tasks/confirm-delete.js`; `Choices`): Settings → Choose how Trellis works. ACT: `cho-apply`, `cho-set`, `cho-reset`, `cho-tool`, `cho-offer`, `cho-link`. Settings written: every row's key (below), `completeSubtasks`, `quickAddModeChosen (not in SYNC_KEYS)`, `starredTop`, `trashDaysSet (not in SYNC_KEYS)`, `weekStartAuto (not in SYNC_KEYS)`. Strings: `cho.*` (and the existing labels it shows). Tests: choices.smoke.js.
- `js/settings/presets.js` (lazy, loaded by `js/settings/settings-search.js`, `js/io/import-ui.js`; `Presets`): Settings → Choose how Trellis works → Presets: a preset per tool, Trellis defaults, your own presets and preset files. ACT: `pst-preview`, `pst-apply`, `form:pst-save`, `pst-ren`, `form:pst-ren`, `pst-del`, `pst-export`, `pst-import` (and `pst-open` in js/settings/settings-search.js). Settings written: each preset's keys (below), `userPresets`. Strings: `pst.*` (and the labels it shows). Tests: presets.smoke.js.
- `js/settings/date-display.js` (start-up): How dates show: 12 / 24-hour time format, task age in rows (with their Settings section), lunar dates in the UI language (prefix w10u). Registers: `ROW_META`, `SETTINGS_SECTIONS`, `Pipes: lunar:label`. Tests: wave10-ui.smoke.js.
- `js/settings/date-display-section.js` (lazy, loaded by `js/settings/date-display.js Lazy.group("w10u-display")`): Settings → Appearance → Time format and task rows: the section's HTML (section w10u-display), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/settings/date-display.js, which hands the names it needs over in Lazy.ctx("w10u-display").
- `js/settings/look-presets.js` (start-up; `LookPresets`): Look presets: the Things look's compact in-place card, the Vikunja look's label pills (LookPresets; prefix w12u). ACT: `w12u-c-notes`, `w12u-c-when`, `w12u-c-due`, `w12u-c-step`, `w12u-c-steptext`, `w12u-c-stepadd`, `w12u-c-tag`, `w12u-c-untag`, `w12u-c-full`. Registers: `UX.drawerHooks`. Tests: wave12-ui.smoke.js.
- `js/settings/look-and-feel.js` (start-up; `LF`): Trellis look-and-feel modes; a card picked in Settings offers its detail pane with its quick-add syntax and keys (and "All <tool> choices…", js/settings/choices.js) instead of setting the pane. ACT: `lf-fold`, `lf-set`, `lf-more`, `lf-offer`, `lf-notes`, `lf-serif`. Registers: `AFTER`, `ROW_META ×2`, `SETTINGS_SECTIONS`, `SIDE_AFTER`, `SETTINGS_CATEGORY_OF: lf-look`. Settings written: `editorLayout`, `keyPreset (not in SYNC_KEYS)`, `lfNotesSerif (not in SYNC_KEYS)`, `notesLook (not in SYNC_KEYS)`, `quickAddMode`, `quickAddModeChosen (not in SYNC_KEYS)`. Stored: `layout lfFolded`. Strings: `lf.*`. Tests: lookfeel.smoke.js.
- `js/settings/add-and-reminder-options.js` (start-up): Settings sections of the spv features: adding tasks (short syntax on edit, add at top, default estimates, notes template), reminders (all off, tracking reminder) and the bookmarklet. ACT: `spv-set`, `spv-set-n`, `spv-set-s`.
- `js/settings/add-and-reminder-options-section.js` (lazy, loaded by `js/settings/add-and-reminder-options.js Lazy.group("spv-add")`): Settings → Adding tasks: the section's HTML (section spv-add), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/settings/add-and-reminder-options.js, which hands the names it needs over in Lazy.ctx("spv-add"). Loads lazily: the Lazy group "spv-add" (js/settings/add-and-reminder-options.js), when Settings first draws the section. Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.

#### Choose how Trellis works

A Settings category (`#settings/choices`, section `cho`) for the behaviours where the tools Trellis follows disagree (the
conflict catalogue C01–C78, with round-10 additions C08, C08b, C29b, C45, C72). Each row shows the choice, a line of help where there is one, which tools work each way, notes
("Kept on each task or project and shared in a space…", "This device only", "A workspace's own settings can change it") and
Reset to default; rows are grouped by area and filtered by the box at the top (label, help, options, tool names). "Start from
a tool" lists what working like that tool would change, with a box per change, and applies the ticked ones. The same step
replaces the silent behaviour changes of the presets: a look-and-feel card picked in Settings offers its detail pane next to
its quick-add syntax and keys (`LF.setMode(id, {ask: true})`; programmatic `LF.setMode(id)` still sets the pane), with "All
<tool> choices…"; the To Do and Things key presets offer Confirm before deleting and the completion sound / a plain date = planned and checklist →
tasks (`Choices.offerKeys`: a notice whose button opens the step, so the keyboard stays free). Nothing moved: every key keeps its name and its old control, which still works.
The look's offer also lists its tool's defaults ("Defaults only"; js/settings/look-and-feel.js BEH): Microsoft To Do the completion
sound and Confirm before deleting (C76, C28); Super Productivity the close warning (C72) and the Inbox as a project; Vikunja trash
kept 30 days (C29), new saved filters including tasks without a value (C45), pasted lines added at once (C08) and the Inbox as a
project. The Inbox mode is a workspace record: accepting opens js/projects/inbox-project.js's confirm (`TrellisInbox.ask`), as
applying a tool preset whose Inbox works the other way does (js/settings/presets.js askInbox).
Wave G rows (keys sync in the "choices" group and go into the settings file): C26 `defaultRelation` (the relation kind the
drawer's relation picker starts on; Vikunja and Plane: `related`, the default), C41 `projectLabels` (labels belong to a
project: project records carry `labels: [tag…]`, managed in Plane project settings → Labels, and the drawer's label picker,
`taskLabelChoices(t)` in js/core/core-projects.js, offers the project's labels plus the task's own when the project has any; a label
typed there joins them; Plane on), C47 `alwaysShowBucketCount` (every kanban column shows its count, not only those with a
limit; Plane on, Vikunja off). The Vikunja look's defaults (BEH) also offer C26 and C47 back to Vikunja's values, the Plane
look's offer C41 and C47 on. Tests: g-collab.smoke.js GCO-01…03.
Round 10 rows (keys sync in the "choices" group and go into the settings file): C08 `pasteLinesDirect` (pasting several lines
into quick add adds one task per line without asking; Vikunja), C08b `shareLiteral` (text shared from other apps or a
trellis://add link becomes the title unparsed: `quickAdd(text, defaults, {shared: true})`; Super Productivity), C29b `searchTrash`
(deleted tasks matching every word show under the search results with Restore; Super Productivity), C45 `filterIncludeEmpty` (a
new saved filter starts with "Include tasks that don't have a value set" on; Vikunja on, Plane off), C72 `warnUnfinishedDay`
(beforeunload asks when time was tracked on the logical day and Finish day wasn't saved, `spDayOpen()` in js/tasks/time-tracking.js;
the browser words the prompt; in the desktop app a real quit asks first, a close to the tray does not: `createQuitGuard`
below; Super Productivity).

**Features** (the first area, rows `F-<group>`): a switch per optional Lazy group (section 5 "Lazy groups": a group with a
`key` and a `label`), with its help line, its approximate size ("About {kb} KB", strings `lzf.*`) and "Turning a feature off
takes effect the next time Trellis starts." The row reads `Lazy.on(id)`, so an unset key shows the group's default (on, or
an existing switch such as `zk.on`); its options carry tool tags, so presets switch groups (Taskwarrior: Taskwarrior tools;
Zettlr: Slip box tools; Trellis defaults: every default). Today: Office documents (`featOffice`, group "office", js/notes/docs-io.js),
Taskwarrior tools (`featTaskwarrior`, js/taskwarrior/reports.js), Slip box tools (`featZettelkasten`, js/notes/zettel-tools.js), Whiteboards (`featWhiteboard`, group "whiteboard", js/whiteboard/whiteboard.js; the AFFiNE preset turns it on).
Activity (`featActivity`, group "activity", js/projects/activity-log.js: the Activity page and its sidebar entry), Template
gallery (`featGallery`, group "gallery", js/tasks/templates.js: the Templates page section and the gallery buttons), Summary
(`featReports`, group "reports", js/views/boards.js: Progress metrics charts, the Summary page and its sidebar entry, worklog
Share summary and row exports, the Finish day celebration), Worklog and Finish day (`featTimeTracking`, group
"timetracking", js/tasks/time-tracking.js: the Worklog and Finish day pages, billable time and the weekly timesheet (js/tasks/billable.js), the worklog export and the Settings section
Time tracking, breaks and timers, which loads on first use even while the switch is off because its timers keep running;
the sidebar entries and the Daily Review's Finish day button hide while it is off; the Super Productivity preset turns it on).
Docs pages (js/notes/docs-*.js; what records, syncs or notifies stays at start-up): Page history (`featDocsHistory`, group
"history": the history browser), Publishing (`featPublish`, group "publish": the Share dialogs, the HTML export and Settings →
Published to the web; items already published keep re-publishing themselves while it is off), Comments on pages
(`featDocComments`, group "comments": the panel, highlights and Comment button; remote comments still notify) and Page AI tools
(`featDocsAI`, group "docsai": loaded when idle while an AI provider is set up). The AFFiNE preset turns all four on (Anytype and
Plane: page history; Plane: publishing).
Nearby (`featPlaces`, group "places", js/projects/tags.js; **off by default**, `def: () => false`): places on tags and the
Nearby list in Extras (js/projects/places.js, G14); while off the sidebar entry and the tag details' Place… button are hidden
and nothing reads the position.
The keys sync in the "choices" group (lib/sync-merge.js `CHOICE_KEYS`) and go into the settings file as booleans
(`Lazy.group` calls `SettingsFile.allow`). Only UI and behaviour code is gated: the features' data (pages, tasks, UDAs,
journals, the slip box) still load, sync, export and back up. Tests: features.smoke.js FT-01–FT-12, features.test.js.

**Start-up weight.** js/core/ui-base.js holds the `CHOICES` registry and two helpers (`filterMode()`, `plainDateField(wide)`);
js/settings/settings-search.js the `cho` section, which loads js/settings/choices.js on first use (the Settings search index
is rebuilt once its rows exist: its key includes `CHOICES.length`).

**API** (`Choices`, once loaded): `add(def)` registers or replaces a row (`type` is inferred: all-boolean options → "bool",
else "enum"; or give "int" with `min`/`max`, "time", or `link: <section id>` for a row that only opens another section);
`list()`, `get(id)` (the effective value: `def` when unset or unknown; `get()` of the def overrides), `set(id, v)` (validated;
an automatic default `""` is stored as no key, so the code's old rule applies; runs `apply(v)`, saves, re-renders),
`reset(id)`, `isDefault(id)`, `presets()` (tool ids that tag an option), `plan(tool, only?)` → `[{id, from, to}]`,
`offer(tool, only?)` (the confirm step), `offerKeys(preset)`, `shapes()`, `tools()`, `toolsOf(id)`, `html()`.

**Settings file shapes:** `Choices.shapes()` →
`{key: {type: "enum" | "bool" | "int" | "time", options?: [values], min?, max?, scope: "user" | "device"}}`, one entry per row
(dotted keys for nested ones, `lp:<name>` for the per-device layout preferences). The settings file (see "Settings file")
carries them: when Export / Import settings first loads its module, js/io/import-ui.js (`sfLoad`) also loads this module
and calls `SettingsFile.allow` for every row whose key the file doesn't list yet, with the row's options as the allowed
values (`""`, "automatic", means unset and is never written) and the row's label in the import preview. Rows on nested
keys are skipped (their parent object, e.g. `editorLayout`, is listed by the file itself). Test: settings-file SF-09.

**New keys** (all in sync group "choices"; unset = the behaviour before this screen):

| Key | Values (unset first) | Read by | Catalogue |
|---|---|---|---|
| `filterDialect` | unset (= `quickAddMode`), mindwtr, trellis, todoist, ticktick | `filterMode()`: js/core/ui-base.js `compileFilter`, js/projects/project-pages.js, js/tasks/cross-tool-extras.js | C02 |
| `plainDateMeans` | unset (todoist / superprod styles: planned in quick add; todoist only for voice capture and Type a date; plus the Things keys in Suggested days), due, planned | js/core/parse.js (`opts.plainDate`, also the sync server's captures), `plainDateField()`: js/ai/ramble.js, js/tasks/countdowns.js, js/tasks/suggested-days.js (`wide`) | C03 |
| `defaultRepeatStrategy` | unset (strict; exact in the Vikunja style), strict, exact, fluid, defer | `QuickAdd.repeatDefaults(rule, opts \| S.settings)`: replaces the constructors' "strict" (an explicit "after completion" stays): js/core/parse.js, js/tasks/drawer.js, js/tasks/quick-add-bar.js | C04, C38 |
| `defaultRepeatMode` | unset (copy), inPlace, byDate (fixed schedules only) | the same | C39 |
| `nextActionPrompt` | unset (dialog), toast, off | js/review/flows.js `nextActionPrompt` | C12 |
| `todayModel` | unset (Focus, My Day and Today), focus, myday, today | js/core/ui-base.js `navItemsHTML` (hides the other two) | C13 |
| `myDayCarryOver` | false, true | js/tasks/completion-and-my-day.js `SWEEP_HOOKS` (own records only) | C14 |
| `parentComplete` | ask, complete, leave | `parentCompleteMode()` (js/tasks/outline.js): the toast and the Complete subtasks hook; `completeSubtasks: true` still means complete, `false` turns complete back into ask | C24 |
| `defaultProjectFlow` | parallel, seq-all | js/core/core-projects.js `createProject` (an explicit `flow` wins) | C43 |
| `listOrder` | unset (each list's own order, then the hand-made ranks), smart (no hand-made ranks), due, priority, urgency (the default of `viewSort`) | js/core/ui-base.js `viewSort`, js/tasks/move-by-hand.js `applyOrder`, js/tasks/row-order.js (drag refused in smart) | C48 |
| `floatToTop` | pinned, both (= `starredTop: true`), none | js/tasks/row-order.js, js/tasks/starred-top.js | C48 |
| `staleDays` | 14 | js/review/flows.js `stale()` → `Engine.staleItems` | C58 |
| `linkStyle` | unset (page picker `[[page:id\|Title]]`, slip box `[[id Title]]`), id, title | js/notes/pages.js `pageToken`, js/notes/zettel.js `linkText` | C60 |
| `undoModel` | unset (history), last | js/taskwarrior/undo.js (`S.lastUndo`, redo keys) | C66 |

Existing keys on the screen (same names, same old controls): quickAddMode (now with Super Productivity in Settings → Quick
add), detectDates, cleanDates, spvAddTop, defaultDueTime, clarifyMode, autoMyDay, includeStartingToday, priorityStyle,
plannedOverdue, dueSoonDays, weekStart (a choice here stops `weekStartAuto`), autoCompleteParent, toProjExpand,
confirmDelete, trashDays, projectDeleteTasks, editorLayout.mode, editorLayout.notes, lp f2Mode, mdTitles,
showFutureRecurrence, projectAutoComplete, defaultView, cycleAutoRollover, logbookMove, autoArchiveDays,
archiveRetentionDays, lp hideDoneSub, hideEmptySmart, homeRoute, badgeCount, includeFocusStep, zk.idStyle, keyPreset,
keepTrackingOnDone, rowPlay, remindAtStart, remindAtDue, spvRemOff, completeSound, magicPlus, suggestDays; and a link row to
the Inbox mode (a workspace record).

**Personal, not shared.** Settings are the user's own (spaces never sync settings: they skip `SYNC_KEYS`). The new keys and
the behavioural keys that used to stay on one device (keyPreset, confirmDelete, plannedOverdue, completeSubtasks,
keepTrackingOnDone, logbookMove, lookFeel, autoMyDay, toProjExpand, starredTop, spvAddTop, detectDates, cleanDates,
hideEmptySmart, defaultView, rowPlay, mdTitles, completeSound, magicPlus, suggestDays, cycleAutoRollover, spvRemOff,
includeFocusStep, badgeCount, defaultDueTime) form sync group "choices" (on by default; Settings → Sync → Choose which
settings sync). Workspace isolation (js/projects/workspace-isolation.js `PREF_KEYS`) is unchanged and does not include the
"choices" group: a workspace with its own settings does not override a choice (decision: a choice describes how *you* work;
the keys of the gtd / appearance / calendar groups and the few listed in `PREF_KEYS` keep their per-workspace override, and
their rows say so). Choices that live on records stay on the record and are shared in a space (each task's repeat rule,
each project's flow and auto-complete, kanban columns, Plane states, the Inbox mode): their rows say "shared in a space" and
set only the default for new ones.

**Shared spaces and the sweeps** (js/core/core-projects.js `spaceRec(r)` = `TrellisSpaces.isSpaceRec`): `sweep()` applies this
member's `autoArchiveDays`, `trashDays` and `archiveRetentionDays` to their own records only; a shared space's records get the
app defaults (archive after 7 days, trash kept 90 days, archived kept for ever), so every member's device does the same to
them. The cycle rollover (`cycleAutoRollover`) leaves shared records alone. Auto-add to My Day (`autoMyDay`) and the My Day
carry-over now cover shared tasks too: what they write is this member's own My Day (below), never the record.

**Personal view state on shared tasks** (C68; js/spaces/spaces.js "C68" block, js/core/core-projects.js `VS`). My Day (`myDay`),
Today's Focus (`focused`, `focusOrder`), Pin (`pinned`) and the hand-made list ranks (the `pos` keys `"r:<list>"` of
js/tasks/row-order.js and js/tasks/move-by-hand.js, and `"board"` of the status board) of a shared space's task are each
member's own:
```
settings.memberView: {"<wsId>:<taskId>|<field>": {v, updatedAt}}   // field: myDay | focused | focusOrder | pinned | pos (the personal ranks only)
```
- **Private.** The map is a personal setting in `SYNC_KEYS` (always synced, in no group): it travels between the person's own
  devices (personal sync, P2P device groups, backups and full exports, which carry settings) and never to a space (a space
  syncs records only, no settings), a share-a-project copy, a publication or the live channel. One entry per field, so the
  settings-map merge (newest `updatedAt` per entry, settings tombstones for removed entries) merges field by field. The
  space server stores and merges nothing per member. Not in `SettingsFile.allow`: it is library-like data, not a preference.
- **One accessor.** `VS(task, field)` reads a task's field as this member sees it: a personal (non-space) record's own field,
  exactly as before; for a space record the member's entry (defaults: myDay null, focused false, pos `{}`). Engine.focusSections
  takes it as `c.vs` (core.js `ctx()`), the filter words `myday` / `focus` as `vs` in the filter context (Layers
  "filter:compile" / "filter:search"). Routed readers: the sidebar counts and badge (ui-base.js `counts`), row meta and the
  Focus toggle (ui-base.js), My Day in ui-base.js and in time-tracking.js (`mydaySections`, the day summary, estimates, the
  next My Day task, rollover to tomorrow, auto-add on tracking), the Focus screen and its order (views.js `toggleFocus`,
  drag order, engine.js), the status board ranks (views.js), the drawer (My Day button, Focus star, Pin), row-order.js (pin
  to top, drag ranks, Focus order), pinned-group.js, project-views.js (pinned notes and rows), planner.js, move-by-hand.js
  (`rankOf`, Focus order, place on top), sidebar-drops.js (sidebar drop on My Day), completion-and-my-day.js (auto My Day, carry-over),
  interact.js (Focus actions), task-menu.js, flows.js (daily review Focus), key-rebinding.js and key-presets.js (My Day keys),
  reminders.js (Focus count), calendar.js (today's list), view-options.js (board Focus star), plane.js (Focus menu item),
  urgency.js (`next` term), plugin-objects.js (`focused` in the plug-in API), native-shell.js (`isFocusedToday`), parse.js.
- **Writes go to the overlay only.** Writers are unchanged: a `Store.intercept` at `PRIO.INTERCEPT` (`vsDivert`) sees every
  local put of a space task (not remote, load, migrate, restore or sandbox writes), moves a changed value of these fields to
  the member's entry and puts the record's own value back; when nothing else changed, the put is refused (`op.reject`), so a
  My Day / pin / drag on a shared task writes nothing to the space. `updateTask` (Pipes "task:patch") and a completion
  (Hooks "task:complete") first set the member's values on the record object, so the edit rules (inbox → next when focused,
  reference clears Focus, a status change clears the board rank) see them. Project database view ranks (`pos[viewId]`,
  `order`), `starred` and a project's priority star stay on the record and are shared.
- **Migration and compatibility.** The first sweep on each device (device meta `vsMig`) copies the values the space records
  it holds carry into the member's entries, stamped `updatedAt: 1` (any real edit on another of their devices wins), so
  nobody loses their My Day or pins. After that a space record's own fields are not read by this version and not written by
  it; they are not erased: an older version still reads and writes them (and its members see one shared value, as before),
  and a new task made in a space gets the defaults on the record. Personal records keep the fields on the record (no
  migration).
- **Clean-up.** A purge of a space task (here, or from the space) drops its entries; leaving a space with its data
  (`forget(ws, {removeData: true})`) drops the space's entries; each sweep drops the entries of a workspace that is no
  longer a space on this device or in the synced workspace list (so they stay while any of the person's devices is in it).
- **On screen.** Pinning, My Day, Focus and dragging a shared task behave exactly as on a personal task, for the acting
  member only. The Choose how Trellis works rows for carry-over, auto-add to My Day, list order and float to top say
  "Yours alone, also on shared tasks" (`cho.own`; rows with `own: true`).
- Tests: app/test/space-view-state.smoke.js PVO-01…05 (two members, a second device of one, migration, clean-up, an
  end-to-end encrypted space, personal records unchanged).

#### Presets

The top card of Settings → Choose how Trellis works (section `pst`, js/settings/presets.js, global `Presets`, loaded on first use
after js/settings/choices.js). Also reached from "Start from a tool" (a Presets button next to it, `pst-open`) and the command palette (Settings search lists
the section). No first-run hook: the empty-list card's markup is pinned by extension-order.smoke.js and the tour's extra steps
are one function, so neither takes another entry without changing an existing suite.

- **A preset is data:** `{id, name, about(), choices: {rowId: value}, settings: {key: value}, device: {key: value}, lookFeel?, keyPreset?,
  quickAddMode?, notesLook?, inbox?: "status" | "project"}`. A built-in tool preset starts from the options its tool is tagged with in
  `CHOICES` and adds its own values: the look-and-feel mode, key preset, quick-add syntax, density, priorities and estimates on/off,
  priority style, date format, urgency badge, review interval and contexts step, sidebar items (`lp navHidden`), home route and
  default project view. Built in: Mindwtr, Todoist, Things, Microsoft To Do, TickTick, Super Productivity, Vikunja, OmniFocus,
  Taskwarrior, Plane, Obsidian, AFFiNE, Anytype, Zettlr, AppFlowy, and Trellis defaults (every row's default and the defaults of the
  keys above: "Reset everything to Trellis defaults").
- **Keys a preset may name** (`Presets.resolve(scope, key)`): every `CHOICES` row (by its key; `lp:` rows in `device`), `lookFeel`,
  `notesLook`, `keyPreset`, and `priorities`, `estimates`, `urgencyBadge`, `density`, `dateFormat`, `focusLimit`, `reviewContexts`,
  `reviewEvery` (settings) and `navHidden` (device), each with its shape (the row's options or min/max, the settings file's shape).
  Nothing that matches `SF_DENY` or the settings file's library deny-list (a row may name one field of a library object, C61
  `zk.idStyle`), so never library data, secrets, accounts or sync settings. `Presets.valid(scope, key, v)` checks a value; an
  invalid one is dropped, never written (test PRE-01 runs every built-in value through its shape).
- **Preview and apply:** `Presets.plan(id, only?)` → `[{id: "scope:key", scope, key, area, from, to}]` (only what differs),
  `Presets.preview(id)` opens the confirm step (grouped by area, current → new, a tick each; the Inbox mode, a workspace record,
  is only described with a link to its control), `Presets.apply(id, only?)` writes the ticked keys (look first, then
  `Choices.set` for rows, `LF.setMode` / `LF.setNotesLook`, `keyPreset` directly so no "work like" notice follows, `lpSet` for
  device keys), saves once and returns one undo for every changed key (toast and Ctrl+Z). A preset changes only what it lists.
  `Presets.matches(id)` → `{n, total}`, `Presets.closest()` → the built-in tool preset with the most matching settings ("Matches
  Plane: 18 of 22 settings").
- **Your own presets:** `settings.userPresets = {[id "u…"]: {name, updatedAt, settings: {key: value}, device: {key: value}}}` (at
  most 50; sync group "choices", merged per preset; read back through the same checks). `Presets.user.save(name)` keeps the current
  value of every key a preset can set; `rename`, `remove` (with Undo), applied like the built-in ones. Export / Import settings
  carries the key (`SettingsFile.allow("userPresets", …)` when the settings file loads; each preset checked strictly).
- **Preset files:** `{format: "trellis-preset", version: 1, name, exportedAt, app, settings, device}` (`trellis-preset-<name>.json`,
  `IOXUI.deliver`). `Presets.readFile(text)`: `SafeJSON.parse` (64 KiB, depth 8), another format or version refused; a secret,
  library key or prototype key anywhere refuses the whole file; unknown keys and values that fail their shape are skipped and
  listed; the name is plain text (≤ 60). `Presets.importText(text)` adds it to your presets.
- Choices fix on the way: `Choices.get` reads a stored `null` as a value when the row offers it ("Never" for C52 archive after),
  instead of the default.

#### Appearance, editor layout and keyboard

*From the old contract, "Appearance, editor and keyboard (ui-extra.js)":*

```
project.theme: {bg, dim} | null        // list background (synced with the project). bg: "preset:<id>" | "daily" | "img:<id>" | "none";
                                       // dim 0..80 = % of --bg laid over the background (default 20)
settings.listThemes: {[route]: {bg, dim}}   // same for built-in lists / saved filters (synced). My Day defaults to {bg: "daily"}
settings.editorLayout: {mode: "panel"|"popup"|"inrow", notes: "preview"|"edit"|"rich", hidden: {[field]: true},
                        order: [section keys], fields: [field keys]}            // Mindwtr task editor layout (synced)
settings.qaTokens: {[kind]: false}     // switched-off short-syntax kinds stay in the title (synced); settings.qaHighlight false = no inline highlight
settings.keyMap: {[action]: keyName | ""}   // per-key rebinding over the preset ("" = no key; synced). keyName as KP.keyName
```
Photos for `img:` backgrounds live only in this device's IndexedDB (`trellis-ux-bg-v1`). Since wave 5 an uploaded photo is also kept small in synced `settings.bgPhotos` (js/tasks/rich-notes.js), so other devices show it. Its `QA_LAYERS` layer (section 5): literal
(un-highlighted) ranges of #qa / #capText and switched-off kinds are masked before parsing. js/settings/key-presets.js calls
`window.uxKeyHook(e)` first for every keydown; `typingIn()` treats contenteditable (the rich notes editor) as typing, and
asks `TYPING_TARGETS` (section 5) about anything else.
Key preset `mstodo` (Microsoft To Do) is added to `KP.P` / `KEY_PRESET_IDS`.

#### Undo notices

*From the old contract, "Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*)":*

- **Undo notices** (Settings → Keyboard → "Offer Undo after each change"): per device, `lpGet("undoToasts") === false` is off
  (unset is on; never in `S.settings`). Off: `toast(msg, undo)` still runs `UNDO_WRAP` and sets `S.lastUndo`, so Ctrl/Cmd+Z, `z`
  and the Undo history work as before, but draws nothing; `toast(msg, undo, true)` (keep) draws the text without the button.
  Toasts without an undo are unchanged.

#### Installed font

*From the old contract, "Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*)":*

- **Installed font** (Settings → Appearance → Font family → "Installed font…"): per device `afaFont: "custom"` +
  `afaFontName` (letters, digits, space, `-`, `_`, ≤ 100 characters, quoted in CSS, the theme font behind it). With
  `window.queryLocalFonts` (or a desktop `TrellisPlatform.fontsList`, when present) the family names are listed after the user
  picks the choice; otherwise the Font name field alone. The list stays in memory on the page only.

<a id="feature-taskwarrior"></a>

### 6.18 taskwarrior: Taskwarrior parity: urgency, undo journal, properties, contexts, hooks, colours, reports, timers

Folder `app/js/taskwarrior` ([code map](../docs/CODEMAP.md#area-taskwarrior)). One benchmark family with its own prefix and lib/ modules.

Taskwarrior parity: urgency, the undo journal (`TWJ`), user-defined properties, contexts, hooks, colour rules, reports, virtual tags and timers, user shortcuts. Its pure parts are lib/tw-prio.js, lib/tw-r2.js and lib/uda.js.

**At a glance** (`node scripts/contract-check.js --glance taskwarrior` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `lib/tw-prio.js` (start-up; `TwPrio`): One Taskwarrior priority table (round-2 audit bug 2. Tests: taskwarrior-r2.test.js, taskwarrior-r3.test.js, twb.test.js.
- `js/taskwarrior/taskwarrior.js` (start-up; `TWA`): Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes". ACT: `twa-exp`, `twa-ahead`, `twa-qo`, `twa-export`, `twa-set`. Registers: `ROUTES`, `AFTER ×2`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`, `COMPLETE_HOOKS ×2`, `SWEEP_HOOKS ×2`, `BODY`. Strings: `io.*`, `twa.*`. Routes: `blocked`. Tests: area-split.test.js, r11.smoke.js, r11.test.js, r12.smoke.js, safe-json.test.js, taskwarrior-r2.smoke.js*, taskwarrior-r2.test.js, taskwarrior.test.js.
- `js/taskwarrior/taskwarrior-section.js` (lazy, loaded by `js/taskwarrior/taskwarrior.js Lazy.group("twa")`): Settings → Data → Taskwarrior: the section's HTML (section twa), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/taskwarrior/taskwarrior.js, which hands the names it needs over in Lazy.ctx("twa"). Loads lazily: the Lazy group "twa" (js/taskwarrior/taskwarrior.js), when Settings first draws the section. Tests: test/features.smoke.js.
- `js/taskwarrior/tw-format.js` (lazy, loaded by `js/io/import-ui.js Lazy.group("importers")`, `js/taskwarrior/taskwarrior.js`): Taskwarrior import and export formats. Tests: area-split.test.js, features.smoke.js, r11.smoke.js, taskwarrior-r2.smoke.js.
- `lib/urgency.js` (start-up; `UrgencyLib`): Urgency score (Taskwarrior gap wave B, item 3) Tests: r11.test.js, urgency.test.js.
- `js/taskwarrior/urgency.js` (start-up; `TWU`): Taskwarrior gap wave B, item 3. Registers: `ROUTES`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`, `BODY`, `Store.on`, `Layer points: twu:propsOf`, `SETTINGS_CATEGORY_OF: twu-urgency`. Settings written: `urgency (not in SYNC_KEYS)`, `urgencyBadge (not in SYNC_KEYS)`. Strings: `plx.*`, `sort.*`. Routes: `urgent`. Tests: extension-order.smoke.js*, taskwarrior-b.smoke.js*, taskwarrior-r2.smoke.js*, urgency.test.js*.
- `js/taskwarrior/undo.js` (start-up; `TWJ`): Taskwarrior gap wave B, item 6. Registers: `SETTINGS_SECTIONS`, `UNDO_WRAP`, `PALETTE_PROVIDERS`, `Store.on`, `SETTINGS_CATEGORY_OF: twj-undo`. Stored: `trellis-twb-undo-v1`, `trellis-twb-undo-v2`. Strings: `common.*`, `toast.*`. Tests: r11.smoke.js, r12.smoke.js, taskwarrior-b.smoke.js*, taskwarrior-big.smoke.js*.
- `js/taskwarrior/properties.js` (start-up; `TWP`): Taskwarrior gap wave B, item 5. ACT: `twp-val`. Registers: `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`, `Store.on ×2`, `Store.intercept`, `Layers: twu:propsOf`, `SETTINGS_CATEGORY_OF: twp-global`. Strings: `afd.*`. Tests: objmodel.test.js*, taskwarrior-b.smoke.js*, taskwarrior-r2.smoke.js*, taskwarrior-r3.smoke.js*.
- `lib/twb.js` (start-up; `TwbLib`): Taskwarrior gap wave B, pure helpers (Node-requireable. Tests: r11.test.js, taskwarrior-r2.smoke.js*, taskwarrior-r2.test.js, taskwarrior-r3.test.js, twb.test.js.
- `js/taskwarrior/contexts.js` (start-up; `TWC`): Taskwarrior gap wave B, item 9. Registers: `ROUTES`, `AFTER`, `NAV_EXTRA`, `PALETTE_PROVIDERS`, `BODY`, `Store.on`, `Store.intercept`, `Store.addViewFilter`. Settings written: `twContexts (not in SYNC_KEYS)`. Stored: `layout twc:active`. Strings: `plx.*`. Routes: `twcontexts`. Tests: taskwarrior-b.smoke.js*, taskwarrior-r2.smoke.js*, taskwarrior-r3.smoke.js*.
- `js/taskwarrior/hooks.js` (start-up; `TWH`): Taskwarrior gap wave B, item 7. Registers: `SETTINGS_SECTIONS`, `PLUGIN_BOOT`, `Store.on`, `Store.intercept`, `SETTINGS_CATEGORY_OF: twh-hooks`. Tests: r11.smoke.js, r12.smoke.js, taskwarrior-b.smoke.js*.
- `js/taskwarrior/colors.js` (start-up; `TWK`): Taskwarrior gap wave B, item 12. Registers: `AFTER`, `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: twk-colors`. Settings written: `colorRules (not in SYNC_KEYS)`. Strings: `afd.*`, `fd.*`, `plx.*`, `twb.*`. Tests: taskwarrior-b.smoke.js*, taskwarrior-r2.smoke.js*.
- `js/taskwarrior/reports.js` (start-up; `TWR`): Taskwarrior gap wave B, items 10 and 11 (startup part. ACT: `form:twr`, `twr`. Registers: `ROUTES`, `NAV_EXTRA`, `BODY`. Strings: `dx.*`, `om.*`. Routes: `twhistory`.
- `lib/tw-r2.js` (start-up; `TwR2Lib`): Taskwarrior round-2 follow-up, pure helpers (Node-requireable. Tests: taskwarrior-r2.test.js.
- `js/taskwarrior/virtual-tags-and-timers.js` (start-up): Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md "Round-2 fixes". ACT: `tw2-more`, `tw2-ctx`, `form:tw2-bulk`, `tw2-set`, `tw2-along`, `tw2-stop`, `form:tw2-free`, `tw2`, `tw4u`. Registers: `ROUTES`, `AFTER ×3`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS ×2`, `BODY`, `Store.on ×2`, `Store.intercept`, `SETTINGS_CATEGORY_OF: tw4-usc`. Settings written: `filters`, `twBulkConfirm (not in SYNC_KEYS)`, `twTimeLog (not in SYNC_KEYS)`, `twTimers (not in SYNC_KEYS)`. Strings: `common.*`, `dx.*`, `om.*`, `ox.*`, `tw2.*`, `tw4.*`. Routes: `twactive`. Tests: r12.smoke.js.
- `js/taskwarrior/virtual-tags-and-timers-section.js` (lazy, loaded by `js/taskwarrior/virtual-tags-and-timers.js Lazy.group("tw2")`): Settings → Taskwarrior: the section's HTML (section tw2), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/taskwarrior/virtual-tags-and-timers.js, which hands the names it needs over in Lazy.ctx("tw2").
- `js/taskwarrior/reports-ui.js` (lazy, Lazy group "taskwarrior" of `js/taskwarrior/reports.js`, loaded on first use; Features → Taskwarrior tools (`featTaskwarrior`, on by default, on in the Taskwarrior preset) hides the group's sidebar entries and Settings section while off): Taskwarrior gap wave B, items 10 and 11 (loaded on first use by js/taskwarrior/reports.js. Strings: `afd.*`, `plx.*`, `route.*`, `sort.*`, `twb.*`. Tests: sw-cache.smoke.js.
- `js/taskwarrior/shortcuts.js` (lazy, Lazy group "taskwarrior", loaded by `js/taskwarrior/virtual-tags-and-timers.js`): Taskwarrior audit row 194. Registers: `AFTER`. Settings written: `keyMap`, `userShortcuts`. Strings: `ux.*`, `w7d.*`. Tests: extension-order.smoke.js, taskwarrior-r4.smoke.js.
- `js/taskwarrior/timers-and-stats-ui.js` (lazy, Lazy group "taskwarrior", loaded by `js/taskwarrior/virtual-tags-and-timers.js`): Taskwarrior round-2 follow-up, pages (loaded on first use by js/taskwarrior/virtual-tags-and-timers.js. ACT: `nav-search`. Strings: `date.*`, `dx.*`, `fd.*`, `filters.*`, `focus.*`, `i7.*`, `ix.*`, `lf.*`, `nav.*`, `ox.*`, `projects.*`, `tt.*`, `tw2.*`, `twb.*`, `vx.*`, `w7d.*`.

**See also:** [Import workspace, undo and recovery (red team round 12)](#import-workspace-undo-and-recovery-red-team-round-12) (io).

#### Round-2 follow-up: priority, virtual tags, timers

*From the old contract, "Taskwarrior round-2 follow-up (lib/tw-prio.js TwPrio, lib/tw-r2.js TwR2Lib, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/timers-and-stats-ui.js TW2UI; prefix tw2)":*

Bugs and gaps from the round-2 Taskwarrior audit (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-2 fixes"). Tests:
test/taskwarrior-r2.test.js (TW2-xx), test/taskwarrior-r2.smoke.js (TW2S-xx).

- **Taskwarrior priority** (one table, lib/tw-prio.js; the importer and exporter in js/taskwarrior/taskwarrior.js, the filter term
  `priority:H` in js/core/parse.js, urgency in js/taskwarrior/urgency.js and context write defaults in lib/twb.js all read it):

  | Taskwarrior | Trellis level | import | export | filter `priority:X` | urgency term | context write default |
  |---|---|---|---|---|---|---|
  | H | 3 High (4 Urgent and 5 Do now fold into H) | 3 | 3, 4, 5 → H | 3–5, the H band (round 3; `priority:high` is exactly 3, `priority.over:M` takes 3–5) | 3, 4, 5 score H (6.0) | 3 |
  | M | 2 Medium | 2 | M | 2 | 3.9 | 2 |
  | L | 1 Low | 1 | L | 1 | 1.8 | 1 |
  | none | 0 | 0 | no priority | `priority:none` = 0 | 0 | — |

  A context warns (toast) when a new task with its write defaults would not match its own read filter (TWC.selfCheck).
- Filter language (js/core/parse.js): `NOT +VIRTUAL` = `-VIRTUAL`, `NOT +tag` = `-#tag`; in the field dialect `!` / `NOT` negate the
  next condition or `( … )`; `xor` in every dialect, at the level of `or` (left to right); `=` approximate (case-insensitive,
  a project with its sub-projects) vs `==` exact (case-sensitive text and labels, the project alone) and `!==`; space-separated
  Taskwarrior terms (`attr:v`, `attr.mod:v`, `+VIRTUAL`) are AND (Mindwtr dialect) unless the query uses `& | ! ( )`;
  `unknown.mod:x` is an error. `name.mod:value` on global and project properties (js/taskwarrior/properties.js term). `limit:N` /
  `limit:page`: `Filter.limitOf(q)` → `{limit, query}`; compiled filters carry `.limit`; the search list and saved filters
  show that many rows with Show more. Virtual tags `+TEMPLATE` (holds a repeat rule), `+INSTANCE` (the rule's task or an
  occurrence ahead, `twaSeries`), `+ORPHAN` (a `cf` value no global or project property owns; the Filter.setTasks provider
  answers `isOrphan`, and `activeIds` lists tasks with an extra timer for `+ACTIVE`). Quick add refuses upper-case virtual
  tag names as tags (a warning); the tag editors call `TW2.refuseTag`.
- Data added (optional): `task.intervals: [{s, e, k?}]` (ms, newest last, at most 100; `k: "alongside"` for an extra
  timer); `settings.twTimers: [{id, taskId | null, since, note, tags}]` (extra timers; the main one stays
  `settings.tracking`); `settings.twTimeLog: [{id, s, e, note, tags}]` (timers without a task, at most 300);
  `settings.twBulkConfirm: N | null`; saved filter `ignoreContext: true`. Timer bookkeeping writes with origin `timer`
  (not an undo step). Stopping an extra timer adds its seconds to `task.tsd` per logical day (lib/tw-r2.js splitByDay).
- Colour rules: html[data-theme] and prefers-color-scheme changes re-run `TWK.apply()` at once.
- Pages: `twactive` (Active timers), `twstats` (Statistics, lib/tw-r2.js stats), `twudas` (Properties report, udaUsage);
  js/taskwarrior/timers-and-stats-ui.js loads on first use.

#### Round-3 fixes: filters, bulk gate, occurrences ahead

*From the old contract, "Taskwarrior round-3 fixes (js/core/parse.js, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/properties.js, js/taskwarrior/taskwarrior.js fill ahead, server/src/push-hooks.js; prefix tw3)":*

Bugs from the round-3 Taskwarrior audit (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-3 fixes"). Tests:
test/taskwarrior-r3.test.js (TW3-xx), test/taskwarrior-r3.smoke.js (TW3S-xx), server/test/tw-r3.test.js (TW3H-xx).

- **Filter terms and word operators** (js/core/parse.js `isTermWord`, `isFilterQuery`, `opWords`). A *filter term* is a word
  that can only be a condition: `#tag`, `+tag`, `@context`, `-#tag`, or `attr:value` / `attr.mod:value` for a built-in
  attribute (TW_ATTR) or a Mindwtr key. A query holding one is a *filter*:
  - terms joined by spaces mean AND in every dialect (`#a #b`, `size.is:large +work`, `#weekend priority >= 2`,
    `priority >= 2 dueDate < now`); in the field dialect a multi-word value ends where the next condition starts
    (a field followed by an operator, a term, `(`, `!`, `not`);
  - `and` / `or` / `xor` in any case are operators (field, Mindwtr and word dialects);
  - an operator with nothing on one side is an error ("An operator … needs a condition on both sides", "AND / OR needs a
    condition on both sides"), never a silent always-true or always-false.
  A query without a filter term is a *plain word search*: `and` / `or` stay words, and `xor` is an operator only with a
  word on both sides (`cipher xor notes`); a dangling `xor` is searched as a word (`cipher xor` = both words).
- **`+name`** (js/core/parse.js `plusTerm`) is the tag `name` in every dialect. In the Mindwtr and Super Productivity quick-add
  modes, where `+` names a project when you capture, it also matches tasks in a project whose name starts with `name`, so
  existing `+project` searches keep finding the project while Taskwarrior-style `+tag` queries work. Contexts compile their
  filter exactly as the search box does (js/taskwarrior/contexts.js no longer rewrites `+name` to `#name`, which in the Trellis and
  Todoist modes meant a project); the context write default for `+name` stays the tag, which the read filter matches.
- **`=` vs `==`** (field dialect): `=` / `!=` on title and description: the text starts with the value, any case; on dates:
  the same day (hour and minutes ignored); `==` / `!==` exact (case-sensitive text, the exact time). Projects keep
  `=` with sub-projects, `==` the project alone.
- **Priority H band** (lib/tw-prio.js): `priority:H` = levels 3–5 (High, Urgent, Do now: what export and urgency call H);
  `M`, `L` and the Trellis names stay exact.
- **limit:** `Filter.limitOf(q)` → `{limit, query, error?}`: `limit:0` keeps `limit: 0` with an error, `limit:abc` /
  `limit:-1` an error (no text search); a saved filter with an error shows its banner. The list views take the rows past
  the limit out of the list (not hidden), so select-all, ranges, j / k, copy and bulk actions see only the shown rows;
  "Show more" re-renders with more.
- **One bulk gate**: `TW2.confirmBulk(n, run)` asks when `n > settings.twBulkConfirm`; `TW2.needsConfirm(n)`. Every
  multi-task entry point calls it: the bulk bar (one capture listener for every action in `#bulkbar` except bulk-clear,
  bulk-export, trash restore / purge, select-all), the task menu (`runMenu` for every entry that changes tasks, its New
  project form, js/views/view-options.js New project), dropping several dragged rows, Quick Move. Inside a confirmed run nested
  calls do not ask again.
- **Timer on a trashed task**: the time-log entry is `{id, s, e, note: <task title>, tags, taskId}`; restoring the task
  (any local write that brings it back from the Trash) adds the logged time to `task.tsd` and `task.intervals` and removes
  the entry.
- **Global property copies**: project copies carry `twpGlobal: true`. When the global property's record is trashed
  (`TWP.formerGlobal(id)`), its copies stop counting as project properties at once (+ORPHAN, the Properties report) and
  `TWP.ensure()` removes them; task values are kept (orphan values) and come back with the property.
- **Occurrences ahead**: a trashed carrier hands its rule to the latest open occurrence of its series; the fill steps over
  dates whose occurrence exists and never makes a date up to `recurrence.twaLast` (the furthest date the series made), so a
  purged occurrence stays gone. Ids stay `<series>o<yyyymmdd[hhmm]>`; one generator per space series; read-only spaces skipped.
- **Server before-write hook**: one 3 s deadline per write, batches of 50 asked together; a batch without a 2xx answer by
  the deadline refuses the write (503); a rejection refuses it (409); answers apply only when every batch passed. One client
  request may change at most 500 tasks while a hook is set (413, with that advice); task-source pulls commit in writes of
  at most 400 task changes, each checked (server/src/integrations.js SOURCE_CHUNK).

#### Round-10 tasks fixes (r10-tasks; test/r10-tasks.smoke.js R10T-xx)

- **One filter compiler**: the search box (compileSearchQuery), saved filters (Filter.compile) and contexts read a query the
  same way. The Mindwtr dialect takes parenthesised groups (`(#a OR #b) status:next`, `-(…)` negates one); in the trellis
  dialect `and` / `or` are operators inside a query with parentheses (`(paint or report)`); the note query language
  (js/notes/search.js plan) leaves a query whose only advanced part is parentheses to the task filter. In a query with a
  tag term (+tag / #tag) `-word` means "not tagged word"; otherwise it stays a word. `status:` also takes the Taskwarrior
  words pending (inbox, next, waiting, someday), completed (done) and recurring (open and repeating).
- **Quick add**: in every mode `project:Name` (`Home.Garden` = Garden under Home), `due:<date>` (a deadline: due) and
  `priority:H|M|L` are read; a line with one of them reads `+word` as a tag in every mode (TickTick always). In Todoist and
  Trellis modes `#Multi word project` takes the longest existing name; Todoist `+Ann` assigns the one person whose first
  name is Ann. The look-and-feel offer always has "Apply all".
- **Repeats**: the next occurrence's planned day moves by the series step (Engine.buildNext); completing a task shows its
  notice before COMPLETE_HOOKS as before; their writes then join the notice's undo step (UNDO_JOIN, set by js/taskwarrior/undo.js), so one Ctrl+Z undoes the completion.
- **Calendar**: a timed planned date with an estimate and no timed start is a block in the Week / Day grid
  (calPlannedBlock); moving it moves `planned`.
- **Imports / sources**: TickTick parentId rows are subtasks; a bare TaskPaper @tag naming an existing context is that
  context; a Microsoft To Do source without its own project name puts each list but the default one in a project of the
  list's name (GX.listProjectName; planSource opts.listProjects sends new tasks to that list). The server's source runner
  still uses one project.

#### Plug-in attributes (UDA) and user shortcuts

*From the old contract, "Plug-in attributes, user shortcuts and more issue trackers (lib/uda.js TrellisUda, js/taskwarrior/shortcuts.js TW4U, lib/bw-sources.js TrellisBwSources; prefix tw4)":*

The last three partial Taskwarrior rows (docs/benchmarks/FULL-TASKWARRIOR.md, "Remaining partial rows"). Tests:
test/uda.test.js (UDA-xx), test/taskwarrior-r4.smoke.js (TW4S-xx), server/test/bw-sources.test.js (BWS-xx).

- **Plug-in attributes (row 19).** New task field `uda`: a flat map `{"<ns>.<name>": value}`.
  - *Plug-in API* (js/integrations/plugin-objects.js): `tasks.add`, `tasks.update`, `tasks.addMany`, `tasks.updateMany` accept
    `uda: {name: value | null}` in the fields. It is written into the calling plug-in's namespace only (`ns` = its running
    id with every character outside `[A-Za-z0-9_-]` turned into `_`, at most 40; a prototype key gets a `p` prefix); `null`
    removes the attribute; other namespaces are kept untouched. Every task the API returns carries
    `uda: {ns: {name: value}} | null` (all namespaces, objects without a prototype); a copy sent back with `uda` null or
    equal to that view changes nothing (like the read-only fields). Any other unknown field is still an
    error ("unsupported field"), as before.
  - *Rules* (lib/uda.js `apply`, all-or-nothing, every problem named): names `^[A-Za-z][A-Za-z0-9_-]{0,39}$` and never
    `__proto__` / `constructor` / `prototype`; values are JSON (string, finite number, boolean, null, plain arrays without
    holes and plain objects), no prototype key anywhere inside, ≤ 6 levels, ≤ 200 keys / items per object / array,
    ≤ 4,096 bytes of JSON each; ≤ 50 attributes and ≤ 16,384 bytes per namespace; ≤ 65,536 bytes for the whole map.
    `TrellisUda.LIMITS` has these numbers. Stored keys that break the rules (from sync or a backup) are skipped when read.
  - *Merge*: `lib/crdt-fields.js` FIELDS.tasks.uda = "map" (per attribute, like `cf`): concurrent writes of different
    attributes both survive; a removal removes the version it saw. A device without the stamper merges the field as one
    value. The sync server (vendored merge), backups (JSON / ZIP), REST reads and the Store seam's
    `TrellisSafe.cleanData` (script URLs and bad colours inside values are dropped, as everywhere) keep it.
  - lib/uda.js is loaded on the first plug-in call that sends `uda`; nothing at start-up.
- **User shortcuts (row 194).** `S.settings.userShortcuts = {slots: [{n: 1–9, name, target}], scripts: [{id, name,
  modify, run}]}` (synced: lib/sync-merge.js SYNC_KEYS "userShortcuts").
  - Slot n is the key action `"usc.<n>"` (`UX.addKeyActions`); its key is `settings.keyMap["usc.<n>"]` (synced). Adding a
    slot sets Alt+n only when `UX.conflicts()` reports no other action with it; otherwise the slot has no key until one is
    recorded (`ux-rebind`, the same recorder as Customise shortcuts).
  - `target`: `"key:<action id>"` (`UX.runAction(id)`), `"plg:<plug-in id>|<command id>"` (`W7D.runCommand`, with the
    selected task when the command has `context: "task"`), `"cmd:<palette label>"` (`Plane.palAll()`; when no entry has
    the label and a task is selected but not open, the task is opened first so its "Set status: …" entries exist) or
    `"script:<id>"`. A missing target toasts "“…” isn't available on this device." and does nothing.
  - A script applies `modify` (quick-add text through `parseQuick` / `fieldsFromParsed`, tags and contexts added;
    `-#tag` / `-@context` remove one; status `done` completes) to the selected tasks (`S.sel`, else the keyboard cursor or
    the open task; more than one goes through `TW2.confirmBulk`), then runs `run` (a target; scripts nest ≤ 5).
  - New UX helpers (js/settings/key-rebinding.js): `UX.actions(skipRegex?)` → `[[id, label]]`, `UX.runAction(id)` → the action's
    result, or `null` when there is no such action. `Plane.palAll()` (js/plane/plane.js) lists the palette entries.
  - js/taskwarrior/shortcuts.js loads on first use (a bound key, or Settings → Keyboard); js/taskwarrior/virtual-tags-and-timers.js registers the bound slots'
    key actions at start-up.

#### Undo journal and timers (red team round 12)

*From the old contract, "Red team round 12 (io-extra.js imports, js/taskwarrior/undo.js TWJ, org-extra.js OrgWs.hold, js/core/main.js, mindwtr-gaps.js)":*

- **Journal** (js/taskwarrior/undo.js): `TWJ.action({label, ops, undo, ws, unfinished})` records into workspace `ws`'s journal and
  stamps `entry.ws` (generic undo then skips records outside it); an import's update steps carry `fields: {k: [before,
  after]}`. `append(id, ops, ws)`, `finish(id, {label}, ws)`, `detach(id)` (drop the session closure), `undoEntry(id, ws)`,
  `forget(id, ws)`, `find(id, ws)`.

- **Occurrences-ahead hand-over** moves a trashed carrier's rule only to an occurrence in the carrier's workspace, and in a
  space only to one the same member created (`createdBy`).
- **Timer log on restore**: the entries a restore claims are removed from `settings.twTimeLog` only once the restore is
  committed (a change listener); a refused restore keeps them.
- **Filters**: a run of `not` / `!` folds to one negation or none (no recursion per word); `( … )` nests at most 100 deep
  ("The filter nests groups more than 100 levels deep.").
- **Server before-write hook**: tasks a write removes (tombstones in API-token uploads and delta pushes, purges) are
  `beforeDelete` changes and count toward the bound of 500 per HTTP request (an MCP JSON-RPC batch shares one budget:
  `service.withHookBudget`); a 2xx answer that is not a JSON object, or a present but falsy `reject`, refuses the write.

*Module notes kept out of start-up files (the start-up trim):*

##### `app/js/taskwarrior/taskwarrior.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"; prefix twa).
 * Taskwarrior is MIT-licensed; this is written from its documented behaviour (task(1), taskrc(5)), no code copied.
 *
 * Pure part (global TWA, also module.exports for Node tests):
 *   readExport(text) → [record] | {error}: a `task export` JSON array, a single object, or one JSON object per line.
 *   parseDate(s) → ms | null: compact 20261118T170000Z (UTC) and ISO-8601 with Z / an offset.
 *   recurRule(s) → Recurrence Rule | null: daily, weekdays, weekly, biweekly, fortnight, monthly, quarterly, semiannual,
 *     annual / yearly, biannual / biyearly (every two years, as Taskwarrior documents it), hourly, and Nd / Nwks / Nmo /
 *     Nqtrs / Nyrs / Nh forms.
 *   toPlan(text | records, opts) → an import plan in the js/io/import-ui.js shape (preview → apply → undo) or {error}:
 *     uuid → ext {system: "taskwarrior", id} (re-import updates by uuid) · description → title · project a.b.c → nested
 *     projects · tags → tags · priority H/M/L → 3/2/1 · due → due · scheduled → planned · wait → start (wait in 9999 →
 *     Someday) · until → expires · entry / modified / end → createdAt / updatedAt / completedAt · status pending → next,
 *     completed → done, deleted → Trash, waiting → next with its start date, recurring → one repeating task ·
 *     depends → "Blocked by" relations (after every task exists) · annotations → comments with their times ·
 *     recur / until / mask / imask / parent → ONE task per series: the pending child with the lowest imask carries the
 *     template's rule (until ends the series); the template and the other children are not imported as tasks ·
 *     UDAs (any other key) → properties of the task's project, type inferred (number, date, select of the values seen,
 *     text); loose tasks keep them only in ext.raw · every original record is kept in ext.raw ({task, template, history};
 *     capped at 32 KB of JSON per task, past which only the standard fields, or the uuid alone, are kept: truncated: true),
 *     so nothing below the cap is lost and an export writes the unknown keys back. urgency and id are computed and dropped.
 *   toExport(tasks, projects) → [record]: Taskwarrior 3 JSON (round trip of an imported file keeps uuids, raw keys, the
 *     template and generated children; native tasks get stable uuids derived from their ids).
 *   parseIds(spec) → [n] | null: short working-set numbers "#12", "12-15", "12,14" (at most 500).
 * Browser part: Filter.setTasks (blocked / active / short-id lookups for filters), the Blocked view and "Now available"
 * toast, Settings → Data → Taskwarrior (import, export, options), comment lines under titles, the expiry date (drawer field,
 * hourly sweep to Trash or Archive with Undo, row chip), N occurrences ahead for repeating tasks, short working-set ids
 * (numbered per view, renumbered when the view opens; Quick Open "#12" opens, "12-15" selects). */
```

##### `app/js/taskwarrior/virtual-tags-and-timers.js`

Moved here by the start-up trim (start-up weight), unchanged.

```
/* Taskwarrior round-2 follow-up (docs/benchmarks/FULL-TASKWARRIOR.md "Round-2 fixes"; prefix tw2, strings tw2.*).
 * Clean-room from task(1), taskrc(5) and Timewarrior's documented behaviour; no Taskwarrior code was read or copied.
 *   - Virtual-tag names are not tags (row 68, bug 10): quick add warns and leaves +OVERDUE out (js/core/parse.js); the tag
 *     editors call TW2.refuseTag, which says why.
 *   - Colour rules follow the theme (bug 7): the row tints are recomputed (TWK.apply) as soon as the app theme
 *     (html[data-theme]) or the system colour scheme changes, without waiting for a render.
 *   - Several timers (rows 9, 134, 200, 201): next to the main timer (S.settings.tracking, js/tasks/time-tracking.js) any number of
 *     extra timers run in S.settings.twTimers = [{id, taskId | null, since, note, tags}]: "Track alongside" on a task, or
 *     a timer without a task. Stopping one adds its time to the task's days (task.tsd, as the main timer does) and an
 *     interval {s, e} to task.intervals (newest last, at most 100); a timer without a task goes to S.settings.twTimeLog
 *     (at most 300). Every start / stop of the main timer also leaves an interval on its task. +ACTIVE, the urgency term
 *     and the "being timed" colour rule count every running timer. The Active timers page lists them, with today's
 *     intervals; the task drawer lists the task's intervals.
 *   - limit:N / limit:page (row 53): the search list and saved filters show the first N rows (after sorting) with
 *     "Show more" (js/core/parse.js Filter.limitOf takes the term out of the filter).
 *   - +TEMPLATE / +INSTANCE / +ORPHAN (rows 65, 67): js/core/parse.js; ORPHAN asks TW2.filterCtx().isOrphan here.
 *   - Statistics and Properties report pages (rows 144, 145): timers-and-stats-ui.js, loaded on first use.
 *   - Per-report context opt-out (row 151): a saved filter with ignoreContext shows every task while a filter context
 *     (contexts.js) is active; the toggle sits in the saved filter's header.
 *   - Bulk confirmation (row 106): Settings → Taskwarrior → "Ask before changing more than N tasks at once"
 *     (S.settings.twBulkConfirm = N, off by default; Taskwarrior's rc.bulk is 3). Bulk status, project, tag, context,
 *     date, priority and other bulk-bar changes and Done ask first; Undo stays.
 * API: TW2 = {refuseTag(name), timers(), startTimer(taskId | null, o), stopTimer(id), isActive(taskId), filterCtx(),
 *   isOrphan(task), intervalsOf(task), confirmBulk(n, run) (round 3: the one bulk gate), needsConfirm(n), limitRows(), load()}. Tests: test/taskwarrior-r2.smoke.js
 *   TW2S-xx, test/taskwarrior-r2.test.js TW2-xx. */
```

<a id="feature-plane"></a>

### 6.19 plane: Plane parity: workflow states, cycles, modules, work items, types, analytics, Plane importers

**Dashboards and Your work** (FULL-PLANE 91, 99): `settings.dashboards = [{id, name, updatedAt, widgets: [{id, kind, w,
h, …}]}]` (SYNC_KEYS "dashboards", merged per dashboard id); `kind` is a Home widget id (home-analytics.js WIDGETS) or a
home-widgets.js kind (links, dash, updates), whose controls find dashboard widgets too (`wOf`). Routes `dashboards`,
`dash-<id>`, `your-work` (js/plane/dashboards.js, lazy). Your work reads "me" through `PlaneDash.mine(t)` / `byMe(v)`:
`settings.myName`, "me" / "you" and every shared-space `memberId` this device holds, so assignees may be names or member ids.
Round 10: the page adds charts (open items by priority, items by state group, completions in the last 12 weeks) and "Work of"
(`pld-who`, `S.ui.pld.who`), which opens the same page for a shared-space member or an assignee name (`PlaneDash.people()`,
`keysFor(who)`: a member id also matches the member's name). The chart widget (`dash`) also draws "line" (items created and
completed per week, last 8 weeks) and "table" (one row per axis value: items, open, done), bound to all open items, a project
or a saved filter like the others.

Folder `app/js/plane` ([code map](../docs/CODEMAP.md#area-plane)). One benchmark family with its own prefix.

Plane parity: workflow states, cycles and modules, work items, item types, home and analytics widgets, required fields and status updates, Plane importers.

**At a glance** (`node scripts/contract-check.js --glance plane` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/plane/plane.js` (start-up; `Plane`): Trellis × Plane-style planning. ACT: `pl-ps`, `pl-pal-run`. Registers: `ROUTES ×5`, `AFTER ×2`, `NAV_EXTRA ×4`, `DRAWER_SECTIONS`, `ROW_META ×4`, `COMPLETE_HOOKS`, `SWEEP_HOOKS ×3`, `Hooks: task:save`, `Layers: body:inbox`. Settings written: `cycles`, `modules`, `stickies`. Strings: `dx.*`, `toast.*`. Routes: `cycles`, `modules`, `analytics`, `stickies`, `project-settings-<id>`, `project-<id>`, `cycle-<id>`, `module-<id>`. Tests: ai-build.smoke.js*, area-split.test.js, bench-features.smoke.js*, ai-switch.smoke.js*, extension-order.smoke.js*, features.smoke.js, g-collab.smoke.js*, g-platform.smoke.js*, i18n-extra.dom.smoke.js*, importers.test.js*, objects.smoke.js*, parse.test.js*, perf-app.js*, plane-a.smoke.js*, plane-b.smoke.js*, home-analytics.test.js*, tracker-importers.test.js*, presets.smoke.js*, r10-collab.smoke.js*, r10-presets.smoke.js*, r2-bugs.smoke.js*, r2-plane.smoke.js*, sp-vik.smoke.js*, spaces-r3.smoke.js*, taskwarrior-r3.smoke.js*, ui-plane.smoke.js, ui-plane.test.js, w13-wave-e.smoke.js, wave9-ai.smoke.js.
- `js/plane/plane-pages.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): Plane-style pages, the part loaded on first use. ACT: `pl-ax`. Registers: `BODY ×7`. Settings written: `cycleAutoRollover`, `cycles`, `modules`, `stickies`, `tagColors`. Strings: `gco.*`, `plx.*`. Tests: area-split.test.js, features.smoke.js.
- `js/plane/views.js` (start-up; `PLV`): Plane-style views (docs/benchmarks/FULL-PLANE.md. Registers: `AFTER`, `BULK_EXTRA`, `VIEW_FILTERS`, `Layer points: afdb:pl:cycle.avail, afdb:pl:module.avail, afdb:defaultGroup`. Settings written: `filters`, `myName (not in SYNC_KEYS)`. Strings: `plx.*`. Tests: perf-app.js, plane-a.smoke.js*, taskwarrior-b.smoke.js*.
- `js/plane/cycle-module-pages.js` (start-up; `PLP`): Plane-style cycle and module pages (docs/benchmarks/FULL-PLANE.md group 5. Registers: `Layers: afdb:defaultGroup`. Strings: `plx.*`.
- `js/plane/work-items.js` (start-up; `PLW`): Plane-style work items (docs/benchmarks/FULL-PLANE.md group 6. Registers: `ROUTES ×2`, `AFTER`, `NAV_EXTRA ×2`, `DRAWER_SECTIONS`, `BODY ×2`, `Store.on`, `Store.intercept`. Settings written: `drafts (not in SYNC_KEYS)`. Stored: `trellis-plx-inbox-v1`. Strings: `plx.*`. Routes: `inbox-notifications`, `drafts`. Tests: crdt-fields.test.js, plane-b.smoke.js*, r2-plane.smoke.js*.
- `js/plane/types.js` (start-up; `PLT`): Plane-style work-item types, epics and initiatives (docs/benchmarks/FULL-PLANE.md group 7. ACT: `plt-type`. Registers: `ROUTES ×2`, `NAV_EXTRA ×2`, `DRAWER_SECTIONS`, `ROW_META`. Strings: `plx.*`. Routes: `epics`, `initiatives`, `initiative-<id>`. Tests: area-split.test.js.
- `js/plane/types-pages.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): Plane-style work-item types, the part loaded on first use. Registers: `BODY ×3`. Settings written: `initiatives (not in SYNC_KEYS)`. Tests: area-split.test.js, features.smoke.js.
- `js/plane/milestones.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): project milestones (`project.milestones`, `task.milestoneId`). Registers a `Plane.psSections` entry (the Milestones section of project settings), a `DRAWER_SECTIONS` entry (the Milestone field) and the ACT handlers `form:plm-add`, `plm-name`, `plm-date`, `plm-del`, `plm-set`; sets `Plane.milestones(project)` and `Plane.msProgress(milestone)`, which js/projects/project-gantt.js reads for the diamonds on the Gantt and the Timeline. Test: test/industry-gaps.smoke.js IG-04.
- `js/plane/key-links.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): item keys (WEB-12) in notes and comments as links. Registers a `Pipes "md:html"` stage (before the `"md:out"` sanitizer stages), a `DRAWER_SECTIONS` entry (Mentioned in) and a `DRAWER_AFTER` entry (links the keys in the drawn comments); sets `Plane.linkKeys(html)` and `Plane.mentionsOf(task)`. Links are built with DOM calls, only for keys of existing tasks. Test: test/industry-gaps.smoke.js IG-06.
- `js/notes/docs-publish-tree.js` (lazy, in the Lazy group "publish" of `js/notes/docs-publish.js`, which also loads it by itself before it auto-updates a `tree:` copy): the publish reference `tree:<page id>`, a page with its sub-pages as one public page. `DXP.kinds.tree(pageId)` → `{kind: "page", title, doc: {md, images}, count}`; `DXP.treeParts(pageId)` → `[{id, title, depth}]` (left out: hidden sub-pages and what is under them, trashed pages, pages of another workspace or space than the first page's); `DXP.treeMarkdown(parts)` (a `[[toc]]` line, each page under a heading one level deeper per tree level, its own headings moved down). In `js/notes/docs-publish.js`, `recOf` and the auto-update treat a `tree:` reference as its first page, and any page change of the namespace re-checks the copy. The dialog (`js/notes/docs-publish-ui.js`) offers `data-act="dxp-mode" data-v="tree:<id>"` when the page has sub-pages and shows `.dxp-tree`. Strings: `dx.pub.mTree`, `dx.pub.treeNote`. Tests: `test/industry-gaps.smoke.js` IG-46, `test/industry-gaps.test.js` IGU-40.
- `js/notes/page-verify.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): a page verified by an owner until a date. Page field `verified` = `{by, at, until}` (`until` is `YYYY-MM-DD`, the last day the check holds; `null` once removed). `AFP.verifyState(page, today)` → `""`, `"ok"` or `"due"`; `AFP.verifyUntil(today, days)`; `AFP.reviewDue(today?)` → the live pages whose review is due. Adds to `AFP.headExtras` (the chip `.pgv-chip` with `.pgv-ok` or `.pgv-due`) and `AFP.moreItems` (`data-act="pgv-open"`). Actions: `pgv-open`, `pgv-span`, `pgv-clear`, `form:pgv-save`. Strings: `pgv.*`. Tests: `test/industry-gaps.smoke.js` IG-47, `test/industry-gaps.test.js` IGU-41.
- `js/notes/page-hover.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): the preview of a linked page on hover or keyboard focus (`#pgh-pop.pgh-pop`, `role="tooltip"`), for `[data-zk-prev]` link chips and `.afp-mention[data-route^='page-']` mentions; not drawn while Zettelkasten mode is on (`js/notes/zettel-views.js` draws its own). `AFP.hoverCard(page)` → `{title, icon, path, text}`; `AFP.showHover(el)`, `AFP.hideHover()`; `AFP.test.hoverDelay`. String: `pgh.empty`. Tests: `test/industry-gaps.smoke.js` IG-48, `test/industry-gaps.test.js` IGU-42.
- Version names (`js/notes/docs-history-ui.js`, Lazy group "history"): a version record may carry `name` (at most 80 characters) and `note` (at most 300), set by `form[data-form="dxh-name"]` in the history dialog through `DXH.nameVersion(version, name, note)`; a named version gets `keep` and `closed`. Both stay in the device's version store and are not part of the synced history (`page.hist`). List classes `.dxh-name`, `.dxh-note`. Strings: `dx.hist.namePh`, `dx.hist.notePh`, `dx.hist.nameSave`. Test: `test/industry-gaps.smoke.js` IG-49.
- `js/notes/search-scope.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): three more search terms for notes and pages, `under:<page title, id or folder name>`, `line:"words"` and `section:"words"`. The query language (`js/notes/search-query.js`, start-up) has an open table for such terms: `SearchQuery.more[key] = value => doc => boolean`, with the key pushed to `SearchQuery.FIELDS`; an unregistered key stays a plain search word. Pure helpers: `SearchQuery.scope = {wordsOf, sameLine(text, words), sameSection(markdown, words), under(page, value, {get, title, folders})}`. Help rows in `js/notes/search-dialogs.js` (`w11s.hUnder`, `w11s.hNear`, `w11s.hNotes`). Tests: `test/industry-gaps.smoke.js` IG-50, `test/industry-gaps.test.js` IGU-43.
- `js/notes/page-marks.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): a status chip inside text and a decision block. Markdown forms (plain text, never renamed): `@status(<colour>|<text>)` with colour `gray`, `green`, `blue`, `yellow`, `red` or `purple` and text of at most 60 characters without brackets or bars; `[[decision:<open|decided|dropped>|<YYYY-MM-DD or empty>|<text>]]` alone on a line, text of at most 300 characters. `AFP.marks = {COLORS, STATES, statusMd, decisionMd, decisionOf, decisionsIn}`; `AFP.decisions(rootId?)` → `[{page, state, date, text}]`. Uses the editor's inline registry `AFE.registerInline({re, has, cls, html(match, esc), extra?})` (start-up, `js/notes/editor-core.js`: the chip is an atom in the editor and a `<span class="cls">` in the reading view; its text stays as written in the Markdown), `AFE.registerBlock` (id `decision`), `AFE.registerSlash` (`pgm-status`, `pgm-decision`) and `AFE.insertInline(st, html)` (`js/notes/editor.js`: an atom at the caret). Adds to `AFP.moreItems` (`data-act="pgm-list"`). Actions: `pgm-st-edit`, `pgm-st-color`, `pgm-dec-edit`, `pgm-list`, `pgm-list-all`, `form:pgm-st`, `form:pgm-dec`. Classes: `.pgm-st`, `.pgm-chip`, `.pgm-<colour>`, `.pgm-dec`, `.pgm-dec-<state>`, `.pgm-list`, `.pgm-row`. Published pages (`src/lib/doc-render.js`) show a status as `<mark>` text. Strings: `pgm.*`. Tests: `test/industry-gaps.smoke.js` IG-51, `test/industry-gaps.test.js` IGU-44.
- `js/notes/page-archive.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): archive a page. Page fields (synced, never renamed): `archivedAt` (ms, or null) and `archivedWith` (the id of the page it was archived with, or null). `AFP.pages()` (start-up, `js/notes/pages.js`) leaves archived pages out unless called with `{archived: true}`; `AFP.get(id)` still returns one, so links to it open it. `AFP.archive(id)` → pages archived (the page and the pages below it that are neither archived nor in the Trash); `AFP.unarchive(id)` → pages restored (the page and those archived with it); `AFP.archived()` → pages archived by themselves, newest first; `AFP.archiveSet(page, descendants, now)` → `[{id, patch}]` (pure). Adds to `AFP.moreItems` (`pga-archive` or `pga-restore`, and `pga-list` while anything is archived) and `AFP.headExtras` (`.pga-chip`). Actions: `pga-archive`, `pga-restore`, `pga-list`. Classes: `.pga-chip`, `.pga-list`, `.pga-row`, `.pga-none`. Strings: `pga.*`. Tests: `test/industry-gaps.smoke.js` IG-52, `test/industry-gaps.test.js` IGU-45.
- Merged table cells (`js/notes/editor-tables.js`, lazy, Lazy group "editor"). Markdown forms (never renamed): `<!-- span:<columns>x<rows> -->` at the start of a cell's text, after its colour comment (each 1 to 9), on the top left cell of a merged block, and `<!-- span:0x0 -->` in every cell the block covers (kept in the pipe table, empty). Read and written by `js/notes/editor-core.js` (start-up): `<td colspan rowspan>` and `<td hidden>`; `app/src/lib/doc-render.js` draws them on published pages and leaves the covered cells out. Toolbar buttons (`AFE.tableTools`): `mergeR`, `mergeD`, `split`. `AFE.tableOps` (`js/notes/editor.js`): `[{before?(table, v, cell), after?(table, v)}]`, run around every table toolbar command (`before` ahead of the built-in change, `after` ahead of the save). `W9U.table` gains `mergeCell(table, cell, "r" | "d") → boolean`, `splitCell(table, cell) → boolean` and `fixSpans(table)` (cuts spans at the table's edge and at the end of the header or body, hides covered cells, shows cells no longer covered). `moveRow` and `sortBy` return false while a cell spans rows, `moveCol` while one spans columns (a notice says to split first). Tests: IG-69, IGU-57.
- Table extras (`js/notes/editor-tables.js`, lazy, Lazy group "editor"): header column, numbered rows, cell colour, sort. Markdown forms (never renamed): the table's extras line `<!-- trellis:table [widths=…] [opts=hcol,num] -->` (widths first; `hcol`: the first column is a header, `num`: the body rows are numbered) and `<!-- bg:<colour> -->` at the start of a cell's text (one of the editor's nine colour names; an unknown one is dropped). Read and written by `js/notes/editor-core.js` (start-up): `<table data-opts="hcol num">`, `<td class="afe-bg-<colour>">`. `AFE.tableTools` (`js/notes/editor.js`): `[{v, label, title(), cls?, run(st, cell, table, column)}]`, more buttons of the table toolbar (`data-tv="<v>"`; `run` returns `false` when there is nothing to save); registered here: `hcol`, `num`, `sort`, `bg`, `bg-none`, `bg-<colour>`. `W9U.table` gains `toggleOpt(table, opt)`, `sortOrder(texts, desc?)` → indices, `sortBy(table, column)`, `cellColor(cell, colour)`. Published pages (`src/lib/doc-render.js`): `<table class="hc nm">`; exports (`src/lib/docmodel.js`) keep the widths. Strings: `w9u.t.hcol`, `w9u.t.num`, `w9u.t.sort`, `w9u.t.bg`. Tests: `test/industry-gaps.smoke.js` IG-53, `test/industry-gaps.test.js` IGU-46.
- `js/io/notes-import.js` (lazy, loaded by `js/io/io-more-core.js` on first use; `IOP.notes`): import notes from Evernote (`.enex`), Google Keep (the Keep folder of a Takeout `.zip`, or its `.json` files) and the HTML export of a Confluence space (`.zip`). `IOP.notes = {md5(bytes), when(evernoteTime), todoMd(md), enmlHtml(enml, resources), enexNotes(text), keepNote(json), isKeepNote(json), isZip(entries), importFiles(files, parentId) → {pages, projects}}`; `importFiles` throws for a file that is none of the three. Entry points: Settings → Data button (`data-act-change="iop-notes"`, start-up part in `js/io/export-zip.js`), and Pages → Import through the existing `AFP.importers` entry (`.enex` by name; a `.zip` when `IOP.isBearZip` says so, which is now also true for the ZIPs this file reads). `IOP._h` (`js/io/io-more-core.js`): `{utf8, base, norm, dec, dataUrl, mark, readZip, bin}` for this file. Import marks (`page.importId` prefix): `evernote:`, `keep:`, `confluence:`. Limits: 5,000 notes or pages a file, 200 attachments a note, 4 MB a Keep `.json` or Confluence `.html`; the file itself through `TrellisInbound.fileText` or `Zip.read`. All note HTML goes through `DXI.htmlToPage`. Strings: `nim.crypt`. Tests: `test/industry-gaps.smoke.js` IG-54, `test/industry-gaps.test.js` IGU-47.
- `js/notes/page-present.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): present a page as slides. `AFP.slidesOf(markdown)` → `string[]` (pure: a new slide at each rule, which is dropped, and at each heading of the highest level used, plus level 2 when that is level 1; never inside a code block; a `[[toc]]` line is left out; at most 500); `AFP.present(pageId, at?)` → the number of slides (the first is the page's title with what comes before the first break, unless the page starts with its own title as a heading); `AFP.presenting()` → `{i, n}` or null; `AFP.presentEnd()`. Each slide is a read-only `AFE.mount`. Element `#pgp` (`role="dialog"`, `.pgp-slide`, `.pgp-bar`, `.pgp-n`). Keys while open (capture phase; no other shortcut runs): → ↓ PageDown Space Enter, ← ↑ PageUp Backspace, Home, End, F (full screen), Esc. Adds to `AFP.moreItems` (`data-act="pgp-open"`). Actions: `pgp-open`, `pgp-next`, `pgp-prev`, `pgp-full`, `pgp-close`. Nothing is stored. Strings: `pgp.*`. Tests: `test/industry-gaps.smoke.js` IG-55, `test/industry-gaps.test.js` IGU-48.
- `js/notes/page-readtime.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): reading time. `AFE.readMinutes(markdown)` (`js/notes/editor.js`) → whole minutes (200 words a minute, the words as `AFE.stats` counts them; 0 without words, else at least 1), shown after the counts in an editor's `.afe-count` line. `AFP.readTime(page)` → the same for a page, 0 under 100 words; adds to `AFP.headExtras` (`.pgr-rt` under the title). String `afe.readTime`. Test: `test/industry-gaps.smoke.js` IG-58.
- `js/notes/page-mail.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): send a page by e-mail. `AFP.mail = {LIMIT, draft(pid) → {subject, body, cut, url, href} or null}`: the subject is the page's title; the body is the page's public link when it has one (`DocsPublish.mine()["page:" + id].url`, https only), then its exported Markdown without the title line, cut at a line end to `LIMIT` (1,800) percent-encoded characters with "…" after it; `href` is the `mailto:` link. Action `pmail-send` opens it with a click on a hidden link and says so in a toast when the text was cut. One entry in `AFP.moreItems`. Nothing is sent by Trellis. Strings `pmail.*` (lazy). Tests: WKT-19.
- `js/notes/wiki-extras.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): five page tools. New page fields `likes` (an array of names, at most 200; the heart in the page header, action `wkx-like`) and `noSubs` (true: the page takes no sub-pages; `AFP.create` puts a page made under it beside it and `AFP.move` refuses a move into it, both in `js/notes/pages.js`; action `wkx-nosubs`). `AFP.wikiX = {like(pid, name?), section(body, k) → {a, b, text} or null, putSection(pid, k, was, text) → boolean, htmlFiles(pid) → Promise<[{name, data}]>, csvPages(name, text, parentId) → [page]}`: `section` is heading k (0-based, code left out) with its text up to the next heading of the same or a higher level, and `putSection` replaces it only while it still reads `was`; `htmlFiles` is the HTML export with sub-pages (`lib/doc-render.js`; `DocsPublish.pageDoc(pid, body)` takes the body to use); `csvPages` is registered in `AFP.importers` for a `.csv` file on its own. Strings `wkx.*`. Tests: `test/wiki-tools.smoke.js` WKT-20 to WKT-24.
- `js/notes/page-langs.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): language versions of a page. New page fields `lang` (a code of `I18n.languages()`, on any page) and `langOf` (on a version: the id of the page it is a version of; a version of a version is not followed). `AFP.langs = {originOf(page), family(page) → [original, …versions] or [], add(pid, code) → the new page or null, unlink(pid), setLang(pid, code)}`. A version is made as a sub-page of the original with its title and text. Actions `lgv-open-dlg`, `lgv-add`, `lgv-unlink`, `lgv-set` (change). It adds one entry to `AFP.moreItems`, one to `AFP.headExtras` (`nav.lgv` of `.lgv-chip` buttons, `aria-current="page"` on the open one, `.lgv-mine` on the interface language) and one to `AFTER` (the `lang` attribute on the open page's title and text). Strings `lgv.*` (lazy). Tests: WKT-18.
- `js/notes/sandbox-pages.js` (lazy, loaded by `js/core/sandbox.js` with `lzJS` each time the sandbox is filled): `SandboxPages.fill()` → the number of pages added (3, or 0 outside the sandbox or when they are there already). The pages are ordinary pages made with `AFP.create` under the store origin "sandbox"; strings `w6u.sbp.*`. Tests: WKT-17.
- `js/notes/page-suggest.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): suggested edits. New page field `sugg: {body, base, by, at}` (the proposed Markdown, the page text it was made from, who, when; `null` for none). Page More → "Suggest edits" (through `AFP.moreItems`) edits the proposal in its own editor; a chip under the title (through `AFP.headExtras`) opens the review, where each proposed change is shown in place with Accept and Reject. A proposal made from an older text is carried over to the page as it is now; changes that no longer fit are left out and counted. `AFP.suggest` = `{ranges(A, B) → [{a0, a1, b0, b1}] (pure), words(a, b) → [{op, text}] (pure), rebase(base, cur, prop) → {body, dropped} (pure), pending(page) → {body, dropped, by, at, n} | null, count(page), save(id, text) → n | -1, resolve(id, k, accept), resolveAll(id, accept)}`. Actions `sg-edit`, `sg-save`, `sg-review`, `sg-acc`, `sg-rej`, `sg-all`. Not for locked pages, slip-box notes or whiteboard pages. Strings: `sg.*`. Tests: `test/industry-gaps.smoke.js` IG-66, `test/industry-gaps.test.js` IGU-56.
- `js/objects/file-marks.js` (lazy, loaded by `js/objects/files.js` the first time a PDF's page is shown): the "Pages and highlights" section of a PDF file's page. Link form `[[file:<attachment id>#page=<n>|label]]`: its chip opens the route `file-<attachment id>@<n>`, the file's page shown at that page (kept in `S.ui.foAt = {id, page}`; the browser's PDF viewer is given `#page=<n>`). New field on a file's record: `marks: [{id, page, text, at}]` (at most 200; text at most 2000 characters). `FilesUI` gains `sections` (functions `(entry, locked) → markup` drawn under the preview), `locked(entry)`, `patch(id, patch)`, `pageAt(id)`, `showPage(id, n)`; `FilesUI.marks` = `{MAX, pageNo(v), linkTo(entry, page), list(entry), add(id, page, text), remove(id, markId)}`. Actions `fom-go`, `fom-jump`, `fom-copy`, `fom-del`, form `fom-add`. Strings: `fom.*`. Tests: `test/industry-gaps.smoke.js` IG-65, `test/industry-gaps.test.js` IGU-55.
- `js/notes/page-news.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): the news block. Markdown line `[[news]]` (the page it is in) or `[[news:<page id>]]` (that page): the page's sub-pages as posts, newest first (ten, then "Show all"), each with date, title and the start of its text; "New post" makes a sub-page dated today. New page field `postAt` ("YYYY-MM-DD"): a post's date; a sub-page without one counts from the day it was made. A post page shows "Posted <date>" (a date field) through `AFP.headExtras`. `AFP.news` = `{LIMIT, newsOf(line) → {pid} | null, excerpt(md, max?) (pure), dayOf(page), postsOf(pid), isPost(page), newPost(pid)}`. Registered with `AFE.registerBlock` (id `news`) and `AFE.registerSlash` (id `pgn-news`); actions `pgn-new`, `pgn-all`, `pgn-date` (change). Published pages and exports leave the line out (`js/notes/docs-publish.js`, `src/lib/docmodel.js`). Strings: `pgn.*`. Tests: `test/industry-gaps.smoke.js` IG-64, `test/industry-gaps.test.js` IGU-54.
- `js/notes/graph-timelapse.js` (lazy, loaded with `lzJS("notes/graph-timelapse")` by the Time-lapse button `.zk-lapse` that `js/notes/zettel-views.js` puts on the graph): plays the graph back in creation order. While `ZK.graph().lapse = {t}` is set, `drawGraph` and the hit test of `js/notes/zettel-views.js` leave out every node whose object was made after `t` (`createdAt`, else `created`; unknown counts as 0) and every link with such an end; the layout does not change and nothing is stored. `ZK.drawGraph(canvas)` is exported for it. `ZK.lapse` = `{at(sortedTimes, frac) → time (pure: even pace by rank), duration(n) → ms (4 to 30 s), toggle(), open(), close(), play(), pause(), seek(frac), state() → {frac, playing, total, t} | null}`. The bar `.zkl-bar` sits after `.zk-gwrap` (Play / Pause `zkl-play`, slider `.zkl-range` read on `input`, date and count, Close `zkl-close`, Esc); with reduced motion it opens paused. Strings: `zkl.*`. Tests: `test/industry-gaps.smoke.js` IG-63, `test/industry-gaps.test.js` IGU-53.
- `js/notes/page-bookmarks.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): bookmarks of places in a page. New page field `bmarks` = `[{id, key, label, group?, at}]` (at most 200 a page; synced with the page; the page's text is not changed). `key` = `<tag>|<first 80 characters of the block's text>|<n>` (n counts equal blocks from 0) names a top-level block of the page's editors. `AFP.bookmarks` = `{MAX, keyOf(blk), find(pid, key) → element | null, list() → [{p, b}] (by group, none last, then page title), add(pid, key, label) → bookmark | null, remove(pid, id), setGroup(pid, id, group), jump(pid, id)}`. Places: `AFE.registerBlockMenu` (Bookmark / Remove bookmark; pages only, not task pages), `AFP.moreItems` and `PALETTE_PROVIDERS` ("Bookmarks": the list); actions `pgk-open`, `pgk-go`, `pgk-del`, `pgk-group` (change). Strings: `pgk.*`. Test: `test/industry-gaps.smoke.js` IG-62.
- `js/notes/page-links.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): for ordinary pages (not slip-box notes, which have their own tools, and not whiteboard pages). `AFP.links` = `{unlinked(pid) → [{p, ctx}] (at most 50), linkMention(srcId, targetId) → boolean, merge(srcId, targetId) → boolean, random(exceptId) → page | null, mapPlain(body, fn)}`. A mention is the page's title or an alias (3 characters or more) as whole words in any case, outside code, links, HTML tags and heading lines; `linkMention` writes `[[page:<id>|<words as written>]]`. `merge` adds the source's text at the end of the target under `## <source title>`, moves its sub-pages there, points every wiki link to it (by id, title or alias; pages and task notes) at the target as `[[page:<target id>…]]` and puts the source in the Trash; it refuses locked pages. Places: `AFP.pageExtras` (section `.pgl-um`), `AFP.moreItems` (`data-act="pgl-random"`, `"pgl-merge"`), `PALETTE_PROVIDERS` ("Open a random page"); actions `pgl-link`, `pgl-merge`, `pgl-merge-do`, `pgl-random`. Strings: `pgl.*`. Tests: `test/industry-gaps.smoke.js` IG-61, `test/industry-gaps.test.js` IGU-52.
- `js/notes/page-folds.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): fold a heading (hides everything up to the next heading of the same or a higher level, page cards and linked views included) or a list (hides its sub-items). View state only: the page's text never changes and nothing syncs. Kept in localStorage `trellis-page-folds-v1` = `{<doc key>: [fold key, …]}` (at most 300 documents; a fold key is `h<level>|<text, 80 chars>|<n>` or `l|<first item's text>|<n>`, n counting equal keys from 0). Drawn by the style sheet `#pgf-style` (nth-child rules under `.afp-body[data-afp-doc]`), rebuilt after each redraw (`AFTER`) and each change of a page editor's blocks; the editor's DOM is not touched. A fold that would hide the caret opens. `AFP.folds` = `{plan(seq, foldedSet) → [{hide, folded}] (pure), keys(docKey) → Set, toggle(docKey, key) → folded now, setAll(docKey, on) → count, apply(), scan(body)}`. Places: `AFE.registerBlockMenu` (Fold / Unfold on a heading or a list with sub-items), a click on the "⋯" after a folded heading, `AFP.moreItems` (`data-act="pgf-all"`: Fold all / Unfold all). Strings: `pgf.*`. Tests: `test/industry-gaps.smoke.js` IG-60, `test/industry-gaps.test.js` IGU-51.
- `js/notes/page-buttons.js` (lazy, in the Lazy group "editor" of `js/notes/editor-core.js`): a button block. Markdown form (persisted): a line `[[button:<kind>|<target>|<label>]]`, kind `page` (target: a template page's id; a click makes a sub-page of the page from it and opens it), `task` (target: a project's id; a click adds a task there and opens it) or `status` (target: `draft`, `progress`, `ready` or empty; a click sets `page.pstatus`). Registered with `AFE.registerBlock` (id `button`) and `AFE.registerSlash` (id `pgb-button`). `AFP.buttons` = `{KINDS, buttonMd(kind, target, label), buttonOf(md), run(button, pageId)}`; `run` returns `"page:<id>"`, `"task:<id>"`, `"status:<s>"` or `""` (target gone, page missing or in the Trash). Published pages (`js/notes/docs-publish.js`) and exports (`src/lib/docmodel.js`) leave the line out. Actions: `pgb-run`, `pgb-edit`, `pgb-kind`, `form:pgb`. Strings: `pgb.*`. Tests: `test/industry-gaps.smoke.js` IG-56, `test/industry-gaps.test.js` IGU-49.
- `js/io/json-canvas.js` (lazy: `lzJS("io/json-canvas")` from `js/whiteboard/edgeless-export.js` and `js/io/io-more-core.js`): whiteboards as JSON Canvas 1.0 files. `AFP.jsonCanvas` = `{toCanvas(elements, {title(pageId)}) → {canvas: {nodes, edges}, skipped}, fromCanvas(data, {newId, pageByFile(path)}) → {elements, skipped}, importFile(file, parentId) → {pages: [page]}, MAX_BYTES}`. Out: shape, text, sticky, note → text node; a note or card of a page → file node `<title>.md`; frame → group; mind map → one text node with its outline; a connector attached at both ends → edge; strokes, pictures, groups and free connectors are counted in `skipped`. In: text → note, group → frame, link → note (only http and https become links), file → a card of the page with that name, else a note naming the file; edge → connector; every element passes `TrellisEdgeless.validateElement` or is left out; at most `MAX_ELEMENTS`. Nothing is fetched. Export menu entry `data-act="edg-export" data-v="canvas:board"`; Pages → Import takes `.canvas` (a new whiteboard page). Strings: `jcv.*`. Tests: `test/industry-gaps.smoke.js` IG-57, `test/industry-gaps.test.js` IGU-50.
- `js/plane/image-pins.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): comments pinned to a point on an image attachment. An attachment gains `pins` = `[{id, x, y, text, at, by}]` (x, y in percent of the picture; at most 50). A `DRAWER_AFTER` entry adds the button `.plip-open` after each image row's Cover button; the dialog has `.plip-wrap` (the picture `img.plip-img`, pins `.plip-pin[data-plip-pin]`, `.new` for the point just picked), the form `plip-add` and the list `.plip-list li[data-plip]`. `Plane.pinAt(rect, clientX, clientY)`, `Plane.addPin(attachment, pin)`; ACT `plip-open`, `plip-pick`, `plip-del`, `form:plip-add`. Strings: `plx.ip.*`. Tests: `test/industry-gaps.smoke.js` IG-45, `test/industry-gaps.test.js` IGU-39.
- `js/plane/history-query.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): filter and search queries over a task's change log (`task.activity`). Query words `was:<field>=<value>`, `changed:<field>`, `changed:<field>><date>` and `changed:<field><<date>` (date: `YYYY-MM-DD` or `<n>d` days ago; `project` stands for `projectId`); they join the rest of the query with "and" at the top level. A `Layers` "filter:compile" and "filter:search" layer takes them out, compiles the rest and tests both; a date it cannot read is added to the result's `errors`. `Plane.historyTerms(query)` → `{rest, terms}`, `Plane.historyMatch(task, term, now)`. Tests: `test/industry-gaps.smoke.js` IG-44, `test/industry-gaps.test.js` IGU-38.
- `js/plane/response-targets.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): response-time targets per priority. New project field `targets` = `{[priority 1 to 5]: hours}`; the clock runs from the task's `createdAt` and follows its current priority. `Plane.targetOf(task, project, now)` → null or `{dueAt, left, state}` ("ok", "soon" under a quarter left, "late", "met", "missed"); `Plane.spanText(ms, lang)`. A `Plane.psSections` entry `.plrt-ps` (ACT `plrt-set`), a `DRAWER_SECTIONS` entry `.plrt-row[data-plrt]` (rewritten each minute while the panel is open), a `ROW_META` chip `.plrt-chip` for late and soon tasks. Strings: `plx.rt.*`. Tests: `test/industry-gaps.smoke.js` IG-43, `test/industry-gaps.test.js` IGU-37.
- `js/plane/type-states.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): different states per work item type. A type in `project.itemTypes` gains `states` (state ids it uses; absent: all). `Plane.typeAllowsState(project, typeId, stateId)` lives in `js/plane/workflow-rules.js` and its `Plane.stateGuard` refuses a person's move into a state the task's type does not use (string `plx.flow.typeBlocked`). This file adds `Plane.typeStates(project, type)`, a `Plane.psSections` entry `.plts-ps` (rows `[data-plts]`), a `DRAWER_AFTER` entry (greys out the unused states in `#pl-d-state`) and ACT `plts-set`. Strings: `plx.ts.*`. Tests: `test/industry-gaps.smoke.js` IG-42, `test/industry-gaps.test.js` IGU-36.
- `js/plane/project-links.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): project details and projects that wait for other projects. New project fields `lead` (a name), `health` ("" | "on" | "risk" | "off"), `priority` (0 to 4) and `after` (ids of the projects it waits for; a link that would close a loop is refused). A `Plane.psSections` entry `.plpl-ps`; on the Projects page a Table switch `.plpl-bar` and the table `.plpl-tbl` (`S.ui.plplTable`); on the Timeline the lines `.plpl-deps` (`path.plpl-dep`, `.late` when the project starts before the other ends, `data-plpl-dep="<other>><project>"`). `Plane.projectAfter(p, projects)`, `Plane.afterLoops(projects, id, otherId)`, `Plane.projectRows(projects, info)`; ACT `plpl-set`, `plpl-after-add`, `plpl-after-del`, `plpl-table`. Tests: `test/industry-gaps.smoke.js` IG-41, `test/industry-gaps.test.js` IGU-35.
- `js/plane/column-actions.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): actions on one board column. A `BUCKET_MENU` entry `.plca-menu` (sort the column once by due date, priority or title; move all its cards to another column; archive all its cards after a confirmation) and an `AFTER` entry that shows the column's estimate-point total `.plca-sum` in its header. `Plane.colOrder(tasks, key)`, `Plane.colTotal(tasks)`; ACT `plca-sort`, `plca-move`, `plca-arch-ask`, `plca-arch`. Nothing new is stored. Tests: `test/industry-gaps.smoke.js` IG-38, `test/industry-gaps.test.js` IGU-33.
- `js/plane/commit-links.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): the commits that name a task, on its panel. New task field `commits` (`[{id, provider, title, url, at}]`, the newest 30), written by `js/plane/importers.js` `runLinks` (`PLI.fetchCommits`, `PLI.withCommit`; through the sync server, `POST /v1/integrations/prs` with `commits: true`). A `DRAWER_SECTIONS` entry `.plcm-dr` with chips `.plcm-c`. Tests: `test/industry-gaps.smoke.js` IG-37, `test/industry-gaps.test.js` IGU-32, `test/tracker-importers.test.js` PLB-92b.
- `js/plane/on-time.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): a completed task shows whether it met its due date. `Plane.metDue(task)` returns `{late}` (whole days after the due day, 0 on time) or `null`; nothing new is stored. A `DRAWER_SECTIONS` entry `.plot-row` (`.ok` or `.late`, `data-plot` = the days). Tests: `test/industry-gaps.smoke.js` IG-36, `test/industry-gaps.test.js` IGU-31.
- `js/plane/tag-groups.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): tag groups where a task takes one tag of the group. New field `one` of `settings.tagMeta[tag]`; the group's tags are those nested under it (`parent`) or named as a path under it. `Plane.tagGroupOf(tag, meta)`, `Plane.oneOfGroup(before, after, meta)`, `Plane.tagGroupChange(changeSet)` (the `Store` "change" listener; this device's changes only). A `MODAL_AFTER` entry adds the switch `.pltg-one` (`data-act-change="pltg-one"`) to the tag details dialog. Tests: `test/industry-gaps.smoke.js` IG-35, `test/industry-gaps.test.js` IGU-30.
- `js/plane/multi-home.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): one task in several projects. New task field `alsoIn` (ids of other projects the task is shown in; `projectId` stays its home). `ProjectUI.ownerTasks` (js/projects/project-pages.js, start-up) lists a project's own tasks and those with the project in `alsoIn`; progress and totals count own tasks only. `Plane.alsoIn(task)`, `Plane.setAlsoIn(taskId, ids)`. A `DRAWER_SECTIONS` entry `.plmh-row` (chips `data-act="plmh-del"`, the list `data-act-change="plmh-add"`); an `AFTER` entry marks guest rows on a project's page with `.plmh-guest` and the chip `.plmh-home`. Tests: `test/industry-gaps.smoke.js` IG-34, `test/industry-gaps.test.js` IGU-29.
- `js/plane/votes.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): votes on tasks. New task field `votes` (a list of names, each once; the voter is the setting `myName`, or `"me"`). `Plane.voteCount(task)`, `Plane.voter()`, `Plane.toggleVote(taskId, who)`. A `DRAWER_SECTIONS` entry `.plvt-row` with the button `.plvt-btn` (`data-act="plvt-vote"`); the sort key `votes` added to `ProjectUI._h.SORTS` and `LIST_VAL` (tasks without votes last). Tests: `test/industry-gaps.smoke.js` IG-33, `test/industry-gaps.test.js` IGU-28.
- `js/plane/auto-assign.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): a project's default assignee and "assign me when I start a task". New project fields `defAssignee` (name) and `selfAssign` (boolean). `Plane.autoAssignee(prev, task, project, me)` returns the name to assign or `""`; `Plane.autoAssignChange(changeSet)` is the `Store` "change" listener (this device's changes only; never over an existing assignee; activity entry field `assignee`, by `auto`). `Plane.psSections` entry `.plaa-ps`; ACT `plaa-def`, `plaa-self`, `plaa-me` (sets the setting `myName`). Tests: `test/industry-gaps.smoke.js` IG-32, `test/industry-gaps.test.js` IGU-27.
- `js/plane/sprint-plan.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): backlog and cycle planning on one screen. `Plane.planModel(cycle, tasks, query)` returns `{backlog, cycle, totals}`; nothing new is stored (a move sets or clears `cycleId`). An `AFTER` entry puts the button `.plsp-open` or the panel `.plsp-box` first on a cycle's page: two lists `.plsp-col[data-plsp="backlog"|"cycle"]` with running totals `[data-plsp-tot]`, rows `.plsp-row[data-id]` (draggable) with `data-act="plsp-move"`, the search `data-act-change="plsp-q"`, the capacity chip `[data-plsp-cap]` from `Plane._capacity`. UI state `S.ui.plsp`. Tests: `test/industry-gaps.smoke.js` IG-30, `test/industry-gaps.test.js` IGU-25.
- `js/plane/rules.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): the rule builder. A project keeps `rules` = `[{id, name, on, detail, if, then, enabled, ran}]` and a task keeps `ruled` = `{[rule id]: due date}` (both new fields). `on` is `created`, `state`, `field`, `due` or `daily`; `if` holds up to two conditions `{f, op, v}`; `then` up to two actions `{do, v}` (`state`, `priority`, `assignee`, `due`, `tag`, `comment`, `create`). Rules run in the app only: a `Store` `change` listener notes the task changes this device made (never `remote`, `sync`, `load`, `migrate`, `restore`, `sandbox` or `import`) and runs matching rules in a microtask; a rule's own changes can fire other rules at most three deep and never the same rule twice in a chain. A timer runs the `due` and `daily` rules. A state move by a rule obeys `Plane.flowAllows`. `Plane.ruleEvent`, `Plane.ruleMatches`, `Plane.ruleApply`, `Plane.rulesTick`, `Plane.rulesChange`, `Plane.rulesDrain`. UI: a `Plane.psSections` entry (`.plru-ps`, rows `[data-plru]`, `data-act="plru-new"`, `plru-edit`, `plru-del`, `data-act-change="plru-on"`) and the dialog `form[data-form="plru"]`. Tests: `test/industry-gaps.smoke.js` IG-27, `test/industry-gaps.test.js` IGU-22.
- `js/plane/goal-targets.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): a measurable target on an initiative. An initiative keeps `goal` = `{kind: "number" | "money" | "yesno" | "work", from, to, now, unit}` (a new field). `Plane.goalProgress(goal, work)` returns `{pct, text, reached}`; the `work` kind reads `PLT.initProgress(initiative)`. An `AFTER` entry puts the Target block first on an initiative's page (`.plgo-box`: the bar `.plgo-bar`, `data-act-change="plgo-now"`, `data-act="plgo-edit"`, `plgo-remove`) and a line `.plgo-line` on each card of the Initiatives page; the dialog is `form[data-form="plgo"]`. Tests: `test/industry-gaps.smoke.js` IG-26, `test/industry-gaps.test.js` IGU-21.
- `js/plane/gantt-tools.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): Gantt handling on a project's Gantt. An `AFTER` entry adds `.plg-ctl` to the toolbar (`data-act="plg-svg"`: the Gantt as an SVG file through `saveDownload`; `data-act="plg-print"`: prints the Gantt alone under `body.plg-printing`) and a link handle `.g-link[data-glink]` inside each bar of an editable Gantt: dragging it onto another bar calls `Plane.ganttLink(a, b)`, which makes a precede b with `relateTasks` unless they are linked already, and offers undo. `Plane.ganttSVG(model)` returns SVG text for `{title, from, days, dw, today?, rows: [{name, bars: [{x, w, color, done}]}]}` (text escaped, colours checked); `Plane.ganttModel(root, title)` reads that model from a drawn Gantt. Tests: `test/industry-gaps.smoke.js` IG-25, `test/industry-gaps.test.js` IGU-20.
- `js/plane/critical-path.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`, after cfd.js): critical path and slack on a project's Gantt. `Plane.criticalPath(tasks)` returns `{end, slack: {[task id]: days}}` over the open, dated tasks: a task that precedes or blocks another must end before that one's latest start, less the link's lag; one with no follower may end on the last day; slack 0 is critical; a loop of links is not followed round. An `AFTER` entry adds to the drawn Gantt a tick box `.plc-ctl` (`data-act-change="plc-on"`, kept in the Plane pages' UI state as `crit`) and, while it is on, the class `g-crit` on critical bars and a dashed line `.g-slack[data-gslack]` after each other bar, as long as its slack. Tests: `test/industry-gaps.smoke.js` IG-24, `test/industry-gaps.test.js` IGU-19.
- `js/plane/baselines.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): baselines on a project's Gantt. A project keeps `baseline` = `{at: "YYYY-MM-DD", dates: {[task id]: [start, end]}}` (a new field). `Plane.baselineTake(tasks, day)` makes one from the tasks that have a Gantt bar, `Plane.baselineDrift(baseline, task)` returns `{start, end}` in days (positive: later than planned) or null, `Plane.baselineSummary(baseline, tasks)` returns `{late, early, same}` over open tasks. An `AFTER` entry adds to the drawn Gantt: `.plb-ctl` in its toolbar (`data-act="plb-set"`, `plb-clear`, the summary `.plb-info`), a strip `.g-base[data-gbase]` under each bar that is in the baseline and a difference `.g-drift[data-gdrift]` (`late` / `early`) after a bar whose end moved. It also sets `Plane._projectOpen()` (the project whose page is open, or null), which critical-path.js and gantt-tools.js read. Tests: `test/industry-gaps.smoke.js` IG-23, `test/industry-gaps.test.js` IGU-18.
- `js/plane/workflow-rules.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): workflow rules. A project keeps `flow` = `{[from state id]: [state ids a task may move to]}` (no entry: anywhere) and `flowNote` = `[state ids that need a comment to move into]` (both new fields). `Plane.flowAllows(project, fromId, toId)` and `Plane.flowNeedsNote(project, toId)` read them. The file sets `Plane.stateGuard(task, fromState, toState)`, which `Plane.setTaskState` asks before a move that is not quiet: false refuses the move (a message, or the comment dialog `form[data-form="plf-move"]`, which adds the comment and then moves). Sync, quiet moves and completing a task by its checkbox are not checked. A `Plane.psSections` entry draws the Workflow rules section (`.plf-ps`: `data-act-change="plf-allow"` per pair, `plf-note` per state) and a `DRAWER_AFTER` entry disables the refused options of `#pl-d-state`. Tests: `test/industry-gaps.smoke.js` IG-22, `test/industry-gaps.test.js` IGU-17.
- `js/plane/releases.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): releases. A module keeps its release day in the new field `releasedAt` (YYYY-MM-DD). `Plane.releaseInfo(module, tasks)` returns `{released, day, done, total, open}` and `Plane.releaseNotes(module, tasks)` the release notes as Markdown text (name, release or planned day, description, finished tasks under their work item type's name, open tasks under "Not finished"; cancelled tasks and tasks in Trash left out). An `AFTER` entry adds the Release block to a module's page after its first `.pl-sec` card (`.plr-box`: `data-act="plr-release"` / `plr-undo`, `plr-notes`); the notes dialog has `#plr-text` and `data-act="plr-copy"`. Tests: `test/industry-gaps.smoke.js` IG-21, `test/industry-gaps.test.js` IGU-16.
- `js/plane/comment-replies.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): replies on a task's comments. New comment field `re` (the id of the comment it answers; a reply to a reply answers the same first comment). `Plane.commentThreads(task)` returns `[{c, replies}]` in the stored order (replies oldest first; a reply whose comment is gone is a thread of its own) and `Plane.replyTo(taskId, commentId, text)` adds a reply and returns it, or null. A `DRAWER_AFTER` entry moves each reply's `.cmt` under its comment (class `cmt-reply`), adds a `.cmr-btn` Reply button (`data-act="cmr-open"`) to each first comment, and draws the reply field (`#cmr-text`) under the thread named by `S.ui.cmtReply`. Actions `cmr-open`, `cmr-cancel`, `cmr-post`. Tests: `test/industry-gaps.smoke.js` IG-17, `test/industry-gaps.test.js` IGU-12. Quote and saved replies (row T31): `Plane.quoteOf(text)`, `Plane.saveReply(text)`, `Plane.forgetReply(id)`; setting `savedReplies` = `[{id, text}]`; buttons `.cmq-btn` (`data-act="cmr-quote"`), the row `.cmr-saved` with `#cmr-pick` (`data-act-change="cmr-saved"`), `cmr-save`, `cmr-forget`; UI state `S.ui.cmtDraft`. Tests: IG-31, IGU-26.
- `js/plane/step-details.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): an assignee and a due date on a checklist step. New step fields `who` (a name, at most 80 characters) and `due` (`YYYY-MM-DD`); a step with neither is stored as before. `Plane.setStepDetails(taskId, stepId, {who?, due?})` sets or removes them (true when the step changed; a due that is not a date is refused) and `Plane.stepInfo(step, today?)` returns `{who, due, overdue}` or null. A `DRAWER_AFTER` entry puts one `.step-info` button (`data-act="stp-open"`) before each step's remove button: an icon, or the assignee and date (class `step-over` when overdue and not done). Actions `stp-open` (the dialog), `stp-clear`, `form:stp-save`. Promoting a step (`step-promote`) and turning a task into a project copy both fields to the new task. Tests: `test/industry-gaps.smoke.js` IG-16, `test/industry-gaps.test.js` IGU-11.
- `js/plane/similar-add.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): similar tasks while adding one. Listens for `input` on `#qa` (250 ms after the last key), Enter in it and `submit` on `#qaForm`; draws `#qaSimilar` (role status) after `#qaPreview` with up to three open tasks as `data-act="open"` chips, and removes it when nothing matches, the field is emptied or the task is added. `Plane.similarOpen(title)` returns the matches: words of three characters or more, quick-add tokens left out; a task matches when it shares two words, or every word of the shorter title. Test: `test/industry-gaps.smoke.js` IG-15.
- `js/plane/workload.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): workload. `Plane.workload(tasks, {unit: "hours"|"points"|"count", weeks?, today?})` returns `{weeks, rows: [{who, cells, total}]}`: open, dated work per assignee per week (`cells[0]` is work due before the first week; weeks start on the `weekStart` setting; done, cancelled, Someday, reference and trashed tasks are left out). Registers a `Plane.analyticsSections` entry (a table following the page's Project filter; UI state `S.ui.pl.wlUnit`) and the actions `pl-wl-unit`, `pl-wl-cap`. New setting `workloadHours` (hours per person per week, 1 to 168, 40 when unset): in hours, a week's cell above it is marked. Test: `test/industry-gaps.smoke.js` IG-14.
- `js/plane/approvals.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): approvals. New task field `approval` `{state: "pending"|"approved"|"changes"|"rejected"|"", by, at, note, log: [{state, by, at, note}]}` (the log keeps its last 50 steps; `""` is a withdrawn request). `Plane.approval(task)` returns the field while it has one of the four states, else null; `Plane.setApproval(id, state, note?)` records a step (a decision needs a pending request; `"pending"` asks, also again after a decision; `""` withdraws) and returns true when it did. Registers a `TASK_MENU` entry ("Ask for approval"), a `DRAWER_SECTIONS` entry (Approval, shown once the task has an `approval` field) and the actions `apv-ask`, `apv-set`, `apv-clear`. Test: `test/industry-gaps.smoke.js` IG-13.
- `js/plane/cfd.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): the cumulative flow diagram. `Plane.cfd(tasks, days, now?)` returns `{dates, series: [{key, counts}]}`: tasks per state group (Completed, Started, Unstarted, Backlog) at the end of each day, rebuilt from each task's activity history (`state` entries, else `status`); tasks in Trash, cancelled tasks and reference items are left out. Registers a `Plane.analyticsSections` entry (a card with a 14 / 30 / 90 day period, following the page's Project filter; UI state `S.ui.pl.cfdDays`) and the action `pl-cfd-days`. Test: `test/industry-gaps.smoke.js` IG-12.
- `js/plane/time-in-state.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): time in state. `Plane.timeInState(task, now?)` reads the task's activity history (its `state` entries, else its `status` entries) and returns `{kind, rows: [{name, ms, current}], lead, cycle}` or null when it never changed; lead time is created → completed, cycle time is the first move into a Started workflow state → completed. Registers a `DRAWER_SECTIONS` entry ("Time in each state", a closed `<details>`). Test: `test/industry-gaps.smoke.js` IG-11.
- `js/plane/merge-tasks.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): merge one task into another. Registers a `TASK_MENU` entry ("Merge into…", one task) and the actions `mg-open` and `mg-pick`. `Plane.mergeTasks(fromId, intoId)` gives the kept task the other's notes, steps, comments, attachments, links, tags, contexts, tracked time, relations and any empty date, priority, estimate, points or assignee, then trashes the merged one as "Duplicate of" it; the toast's Undo restores every touched task. Test: `test/industry-gaps.smoke.js` IG-10.
- `js/plane/dep-dates.js` (lazy, loaded by `js/plane/plane.js Lazy.group("planepages")`): dependency-driven dates. A precedes / blocking relation may carry `lag` (days); a follower may start the day after its predecessor ends plus the lag. Registers a `Pipes "task:patch"` stage (with the setting `depShift` on, a date change moves the followers that would be in conflict, after the edit is saved; its own edits pass `opts.dep`), a `DRAWER_SECTIONS` entry (Dependencies) and the ACT handlers `dep-shift`, `dep-lag`, `dep-fix`; sets `Plane.depConflict(a, b, rel)`, which js/projects/project-gantt.js reads to mark an arrow, and `Plane.shiftFollowers(id)`. Test: test/industry-gaps.smoke.js IG-07.
- `js/plane/home-analytics.js` (start-up; `PLH`): Plane-style analytics, Home and project features at start-up (docs/benchmarks/FULL-PLANE.md group 8. ACT: `plh-feat`. Registers: `ROUTES ×2`, `AFTER`, `Store.intercept`, `Layers: afdb:pl:cycle.avail, afdb:pl:module.avail`. Settings written: `homeWidgets (not in SYNC_KEYS)`. Strings: `lzf.*`, `pld.*`, `plx.*`. Routes: `home`, `your-work`. Tests: features.smoke.js*, home-analytics.test.js.
- `js/plane/importers.js` (lazy, loaded by `js/plane/pr-links.js Lazy.group("planeimport")`; `PLI`): Plane-style importers and pull-request links (docs/benchmarks/FULL-PLANE.md group 9. Strings: `plx.*`. Tests: area-split.test.js, features.smoke.js, plane-b.smoke.js, tracker-importers.test.js, r2-plane.smoke.js.
- `js/plane/pr-links.js` (start-up): Plane-style importers and pull-request links, the start-up part. Registers: `AFTER`, `DRAWER_SECTIONS`. Stored: `localStorage trellis-plx-pr-token:`. Strings: `plx.*`. Tests: area-split.test.js, features.smoke.js, plane-b.smoke.js, r2-plane.smoke.js.
- `js/plane/required-and-updates.js` (start-up; `PlaneUpdates`): Plane required properties, notification preferences, status updates and project pages (PlaneUpdates. ACT: `plr-np`, `plr-up-open`, `form:plr-up`, `plr-rx`, `form:plr-cm`, `plr-pg-new`, `plr-pg-move`, `plr-pg-move-do`. Registers: `ROUTES`, `DRAWER_SECTIONS`, `SETTINGS_SECTIONS`, `AFP.moreItems`, `BODY`, `SETTINGS_CATEGORY_OF: plr-notif`. Settings written: `notifPrefs (not in SYNC_KEYS)`. Strings: `afa.*`, `afp.*`, `common.*`, `dx.*`.
- `js/plane/required-and-updates-section.js` (lazy, loaded by `js/plane/required-and-updates.js Lazy.group("plr-notif")`): Settings → Notifications of project updates: the section's HTML (section plr-notif), moved out of start-up in 2026-12. Its handlers and what it shows stay in js/plane/required-and-updates.js, which hands the names it needs over in Lazy.ctx("plr-notif").
- `js/plane/dashboards.js` (lazy, loaded by `js/plane/home-widgets.js`; `PlaneDash`): Named dashboards on a resizable grid, and the Your work page. ACT: `pld-tab`. Settings written: `dashboards`. Strings: `dx.*`, `ox.*`, `pld.*`, `plx.*`. Tests: pages-parity.smoke.js*.
- `js/plane/home-ui.js` (lazy, loaded by `js/plane/home-analytics.js Lazy.group("planehome")`): Plane Home, custom analytics and widgets, the part loaded on first use (Lazy group "planehome", registered by js/plane/home-analytics.js. Registers: `BODY`. Tests: features.smoke.js.
- `js/plane/home-widgets.js` (lazy, loaded by `js/plane/home-analytics.js Lazy.group("planehome")`): Plane Home widgets: quick links, dashboards bound to a filter or project, latest status updates (prefix plr, strings plx.*). Loads lazily, last file of the Lazy group … ACT: `form:plr-l-add`, `plr-l-del`, `plr-l-move`, `plr-l-edit`, `form:plr-l-save`, `plr-d-set`, `plr-w-add`. Registers: `AFTER`. Settings written: `dashboards`, `homeWidgets (not in SYNC_KEYS)`. Strings: `afd.*`, `common.*`, `drawer.*`, `dx.*`, `sort.*`, `tt.*`. Tests: features.smoke.js.

**Loading.** Home, its widgets, Your work, dashboards and the custom analytics card are the Lazy group "planehome" (js/plane/home-ui.js, js/plane/home-widgets.js; section 5 "Lazy groups"; Features → Home, analytics and dashboards, `featPlaneHome`, on by default; the Plane preset turns it on). js/plane/home-analytics.js keeps the createdBy record, `PLH.kinds` / `layout` / `wdef` / `saveLayout`, `Plane.featureOn` with the per-project features, the pure analytics helpers (Node) and the stubs at the old places. js/plane/pr-links.js (pull-request timer, drawer section, project-settings section) stays at start-up; js/plane/importers.js is the "planeimport" group and the pages of plane.js and types.js the "planepages" group (section 5 "Lazy groups").

**See also:** [Round-2 additions to docs, objects, whiteboards and Plane](#round-2-additions-to-docs-objects-whiteboards-and-plane) (notes); [User-defined properties and database views](#user-defined-properties-and-database-views) (projects).

#### Plane gaps

*From the old contract, "Plane gaps (js/plane/views.js PLV, js/plane/cycle-module-pages.js PLP, js/plane/work-items.js PLW, js/plane/types.js PLT, js/plane/home-analytics.js PLH, js/plane/importers.js PLI; strings plx.*)":*

Clean-room from Plane's documentation (AGPL-3.0, no code read). Loaded after js/integrations/issue-providers.js, in that order. docs/benchmarks/FULL-PLANE.md.
- **Hooks added to existing files** (registries, no global wrappers): `AFDB.GROUPERS[key] = {label(), avail(R)?, groups(R, tasks), of(t, R),
  apply(t, from, to, R)}`, `AFDB.BI` / `AFDB.EXTRA_COLS` (grid columns; inline kinds `choice` and `names`), `AFDB.defaultGroup(R, v)`,
  `defaultProps`, `rowProps`, `groupIcon`, `fieldVisible(t, f)`, `AFDB.gkey(R, v)` (a view's group key: `groupBy` "" = none, unset = the
  default); `ProjectUI.VIEW_FILTERS` (fn(R, view, tasks) → tasks, before any layout), `ProjectUI.OWNERS[kind] = {get, save, tasks}` (view
  owners "cycle" / "module"), `ProjectUI.ensureViews`; `BULK_EXTRA` (main.js bulk bar); `Plane.setTaskState / projectStates /
  enableStates / psRefresh`, `Plane.psSections` (project-settings sections), `Plane.analyticsSections`, `Plane.pageViews(kind, o, tasks)`,
  `Plane.personChip`, `Plane.featureOn(pid, key)`; `Filter.setContext(fn)` (js/core/parse.js: state / cycle / module / type lookups).
- **View fields** (project.views[] / filter.views[] / cycle.views[] / module.views[]): `groupBy`, `subGroupBy`, `orderBy {by, dir}`,
  `showEmpty: false`, `showSub: false`, `displayProps [TCOLS keys]`, `pf` (Plane filters: state [group:name keys], stateGroup, priority,
  assignees ["p:name" | "me" | ""], mine, tags, cycle [id | "@current" …], module, points, created / updated / start / due {p} | {from, to}).
- **Filter language** (vendored parse.js): fields `state`, `stateGroup`, `cycle` (name, id, current / upcoming / completed / draft, none),
  `module`, `estimate` (points; comparisons), `type`, `assignee(s)` (= me → settings.myName); aliases due / start / label / points. A
  `field op value` on an unknown field is a Vikunja-dialect error ("Unknown field"). New saved filters start with includeNulls off.
- **Task fields**: `assignees` [names] (CRDT set in lib/crdt-fields.js, vendored; `assignee` = first, folded back from older clients by
  `PLW.assigneesOf`; migrated on the next local save), `reactions` {emoji: ["you"]}, `subscribed` (true on create), `createdBy`,
  `typeId` (project type id or "epic"), `prs` [{id, provider, number, title, state, url}], comment `editedAt`.
- **Project fields**: `itemTypes` [{id, name, icon, fields}], `features` {cycles, modules, intake, pages: false = off}, `prLink`
  {provider, repo, base, map {open, merged, closed}} (token per device: localStorage `trellis-plx-pr-token:<pid>`). Modules: `lead`,
  `members`. Settings (synced): `drafts`, `initiatives`, `homeWidgets`. Device: the notifications inbox (localStorage
  `trellis-plx-inbox-v1`, change entries for subscribed items, origin local / auto / sync).
- **Routes**: home, inbox-notifications, drafts, epics, initiatives, initiative-<id>. Look-and-feel mode `plane` (js/settings/look-and-feel.js);
  keyboard preset `plane` (js/settings/key-presets.js); Ctrl/Cmd+/ opens the shortcut list (not in Emacs). Server: the Slack digest lists current cycles
  and subscribed items updated in the last day (server/src/push-hooks.js `slackText(d, s, base, now)`).
- Tests: test/plane-a.smoke.js (PLA-xx), test/plane-b.smoke.js (PLB-6x…100), test/home-analytics.test.js, test/tracker-importers.test.js, PLB-0x /
  PLB-3x in parse.test.js and importers.test.js, PLB-60 in crdt-fields.test.js, PLB-95 in server/test/wave10-int.test.js; perf metric
  `view.planeSheetMs`.

<a id="feature-spaces"></a>

### 6.20 spaces: Shared spaces, live channel and co-editing, device identity, direct peer-to-peer sync

Folder `app/js/spaces` ([code map](../docs/CODEMAP.md#area-spaces)). The multi-user networking layer (docs/P2P-MULTIUSER-PLAN.md).

The multi-user networking layer of docs/P2P-MULTIUSER-PLAN.md: device identity and the signed roster, direct peer-to-peer sync between one user's devices, shared spaces (server and device), their live channel and co-editing, and end-to-end encrypted spaces. Most of it loads on demand.

**At a glance** (`node scripts/contract-check.js --glance spaces` prints this list from the sources; each file's globals, override sites and tests by global are in the code map):

- `js/spaces/spaces.js` (start-up; `TrellisSpaces`): Trellis shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md Feature 2, steps S3 and S4. ACT: `sp-on`, `sp-open`, `sp-share`, `sp-sync`. Registers: `AFTER`, `SETTINGS_SECTIONS`, `SWEEP_HOOKS`, `PALETTE_PROVIDERS`, `Store.on`, `Store.intercept ×3`, `Store.snapshotHook`, `Hooks: task:complete`, `Pipes: task:patch`, `Layers: filter:compile, filter:search`, `SETTINGS_CATEGORY_OF: sp-spaces`. Strings: `sp.*`. Tests: ai-build.smoke.js*, collab.smoke.js*, crdt-converge.test.js, edgeless-live.smoke.js*, extension-order.smoke.js*, live-edit.smoke.js*, live.smoke.js*, pages-parity.smoke.js*, r10.smoke.js, r11.smoke.js, r12.smoke.js*, e2e-spaces-hostile.smoke.js*, r15.test.js, roster-unknown-op.smoke.js*, space-view-state.smoke.js, spaces-e2e.smoke.js, spaces-r3.smoke.js, spaces.smoke.js, slip-box-extras.smoke.js*.
- `js/spaces/p2p.js` (start-up; `TrellisP2P`): Direct sync between devices, the start-up stub (docs/P2P-MULTIUSER-PLAN.md P4, P6. ACT: `p2p-on`, `p2p-open`. Registers: `SETTINGS_SECTIONS`, `SETTINGS_CATEGORY_OF: p2p-direct`. Stored: `meta p2p`. Strings: `p2p.*`. Tests: p2p-lan.test.js*, p2p-signal.smoke.js*, p2p.smoke.js, p2p-admin-key.smoke.js*.
- `js/spaces/share-ui.js` (lazy, loaded by `js/spaces/spaces.js` and js/notes/docs-publish-ui.js; `TrellisShareUI`): per-page sharing, guests and project roles (with "No access" and restricted projects), the device side (round 10; d-collab). ACT: `shr-open`, `shr-reload`, `shr-edit`, `shr-cancel`, `form:shr-save`, `form:shr-cmt`, `shr-level`, `form:shr-add`, `form:shr-guest`, `shr-copy`, `shr-proj`, `shr-pj`, `shr-prole`, `shr-prestrict`. Registers: `BODY`. Strings: `r10c.*`. Routes: `shared` (registered by spaces.js). Tests: r10-collab.smoke.js, server/test/space-share.test.js.
- `js/spaces/people-objects.js` (lazy, loaded by `js/spaces/collab.js`; `TrellisPeople`): WS4 G12 (Anytype 1; docs/GAP-REAUDIT-2026-12.md G12): the members of a shared space as Human objects in that space. Lazy: js/spaces/collab.js loads it (with the … ACT: `ppl-go`. Strings: `afd.*`, `ppl.*`.
- `js/spaces/space-accounts.js` (lazy, loaded by `js/spaces/spaces.js`; `TrellisSpaceAccounts`): WS4 G10 (Anytype 103; docs/P2P-MULTIUSER-PLAN.md 2.12 item 2; docs/SECURITY-MODEL.md "WS4: spaces and people"): the shared spaces this person belongs to, kept in the … Stored: `trellis-space-accounts-v1`. Strings: `rsp.*`.
- `js/spaces/collab.js` (lazy, loaded by `js/spaces/spaces.js`): Trellis collaboration inside shared spaces. ACT: `form:spc-share`, `spc-asg`, `spc-asg-me`, `spc-ntf`, `spc-space`, `form:spc-send`, `spc-reply`, `spc-reply-x`, `spc-ref-x`, `spc-react-pick`, `spc-react`, `spc-edit`, `spc-edit-cancel`, `form:spc-edit`, `spc-del`, `spc-open-ref`, `spc-discuss`, `spc-mention`. Registers: `ROUTES`, `AFTER`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`, `QA_LAYERS`, `BODY`, `Store.intercept ×2`. Stored: `localStorage trellis-lock-v1`, `trellis-lock-v1`. Strings: `afa.*`, `afd.*`, `dx.*`, `focus.*`, `i7.*`, `lock.*`, `plx.*`, `spc.*`, `sub.*`, `tpl.*`, `vx.*`, `w6d.*`. Routes: `space-chat`. Tests: collab.smoke.js.
- `js/spaces/identity.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisIdentity`): Trellis device identity (docs/P2P-MULTIUSER-PLAN.md "F-A". Tests: bytes.test.js, envelope4.test.js, identity.test.js, p2p-lan.test.js, p2p-signal.smoke.js*, p2p.smoke.js*, peer-proto.test.js, r14.test.js, p2p-admin-key.smoke.js*, r15.test.js, r16.test.js, roster.test.js, spaces-e2e.smoke.js*, spaces-e2e.test.js.
- `js/spaces/live-board.js` (lazy, loaded by `js/spaces/live.js`; `TrellisLiveBoard`): Trellis shared spaces, whiteboard presence (docs/P2P-MULTIUSER-PLAN.md step S9. Tests: edgeless-live.smoke.js.
- `js/spaces/live-edit.js` (lazy, loaded by `js/spaces/live.js`; `TrellisLiveEdit`): Trellis shared spaces, live co-editing of one block (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7. Tests: live-edit.smoke.js.
- `js/spaces/live.js` (lazy, loaded by `js/spaces/spaces.js`; `TrellisLive`): Trellis shared spaces, the live channel on the device (docs/P2P-MULTIUSER-PLAN.md 2.7, step S6. Registers: `AFTER`, `Store.on`. Strings: `live.*`. Tests: edgeless-live.smoke.js, live-edit.smoke.js*, live.smoke.js, e2e-spaces-hostile.smoke.js*, spaces-e2e.smoke.js*.
- `js/spaces/p2p-app.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisP2PApp`): Trellis direct sync between devices, the device side (docs/P2P-MULTIUSER-PLAN.md 1.5 and step P4. Registers: `Store.on`. Strings: `p2p.*`. Tests: p2p-signal.smoke.js*, p2p.smoke.js, p2p-admin-key.smoke.js.
- `js/spaces/p2p-lan.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisP2PLan`): Trellis direct sync on the local network (docs/P2P-MULTIUSER-PLAN.md 1.2 and steps P7a / P7b. Strings: `p2p.*`. Tests: p2p-lan.test.js.
- `js/spaces/p2p-signal.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisP2PSignal`): Trellis direct sync: automatic connections between paired devices (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P6; CONTRACT.md "Peer sync", "Signalling"). Loaded on demand … Stored: `meta w5dServer`. Tests: p2p-signal.smoke.js.
- `js/spaces/p2p-ui.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisP2PUI`): Trellis direct sync between devices. ACT: `p2p-home`, `p2p-yes`, `p2p-no`, `p2p-pair`, `p2p-sync`, `p2p-copy`, `p2p-scan`, `p2p-revoke`, `p2p-leave`, `form:p2p-create`, `form:p2p-answer`, `p2p-lan`, `p2p-lan-go`, `p2p-lanpair`, `form:p2p-accept`, `form:p2p-unlock`, `p2p-auto`, `form:p2p-stun`. Strings: `p2p.*`, `rp.*`. Tests: p2p.smoke.js, p2p-admin-key.smoke.js.
- `js/spaces/peer-rtc.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisPeerRtc`): Trellis direct sync over WebRTC with manual signalling (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P4. Tests: bytes.test.js, p2p-lan.test.js, p2p.smoke.js, peer-rtc.test.js.
- `js/spaces/peer-sync.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisPeerSync`): Trellis direct sync between one user's devices (docs/P2P-MULTIUSER-PLAN.md 1.3–1.4, steps P2/P3. Stored: `meta deltaSnapGen`, `meta hlcFloor`, `meta oplogSeq`, `meta p2pSync`, `meta tombstones`. Tests: crdt-converge.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, p2p.smoke.js.
- `js/spaces/spaces-e2e.js` (lazy, loaded by `js/spaces/spaces.js`; `TrellisSpacesE2E`): Trellis end-to-end encrypted shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8. Stored: `trellis-chat-v1`, `trellis-cmt-del-v1`, `trellis-cmt-item-v1`, `trellis-comment-v1`, `trellis-invite-v1`, `trellis-invite-v2`, `trellis-join-v3`, `trellis-live-v1`, `trellis-note-v1`. Tests: edgeless-live.smoke.js, r14.test.js, roster-unknown-op.smoke.js, spaces-e2e.smoke.js, spaces-e2e.test.js.
- `js/spaces/spaces-ui.js` (lazy, loaded by `js/spaces/spaces.js`): Trellis shared spaces. ACT: `spu-go`, `spu-home`, `spu-export`, `form:spu-create`, `form:spu-paste`, `form:spu-join`, `form:spu-invite`, `spu-copy`, `spu-letin`, `spu-approve`, `spu-role`, `spu-remove`, `spu-leave`, `form:spu-transfer`, `spu-audit`, `spu-forget`. Stored: `meta w5dServer`. Tests: roster-unknown-op.smoke.js, spaces-e2e.smoke.js, spaces-r3.smoke.js, spaces.smoke.js.
- `lib/bytes.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisBytes`): Byte and text helpers shared by the signed roster (lib/roster.js), the peer protocol (lib/peer-proto.js), device identities (js/spaces/identity.js) and peer links … Tests: bytes.test.js.
- `lib/hpke.js` (lazy, loaded by `js/spaces/identity.js` on the first wrap or unwrap; `TrellisHpke`): HPKE (RFC 9180), the npm packages `@hpke/core` and `@hpke/common` joined unchanged by `scripts/lib-bundle.js` (generated: never edited by hand). Tests: scripts/lib-bundle.test.js, identity.test.js.
- `lib/gc-mark.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisGcMark`): Trellis tombstone watermark without a server (docs/P2P-MULTIUSER-PLAN.md 1.6, step P5. Tests: p2p-gc.test.js, r16.test.js.
- `lib/p2p-rdv.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisRdv`): Trellis direct sync: rendezvous ids and sealed signalling messages (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P6; CONTRACT.md "Peer sync", "Signalling"). Pure: WebCrypto … Tests: p2p-rdv.test.js, p2p-signal.smoke.js.
- `lib/peer-proto.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisPeerProto`): Trellis peer session protocol (docs/P2P-MULTIUSER-PLAN.md 1.3. Tests: bytes.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, p2p.smoke.js, peer-proto.test.js, e2e-spaces-hostile.test.js, r16.test.js, r17.test.js.
- `lib/qr.js` (lazy, loaded by `js/spaces/p2p.js`; `TrellisQR`): Trellis QR code encoder (docs/P2P-MULTIUSER-PLAN.md 1.2 / 1.5. Tests: qr.test.js.
- `lib/roster.js` (lazy, loaded by `js/spaces/p2p.js`, `js/spaces/spaces.js`; `TrellisRoster`): Trellis signed roster (docs/P2P-MULTIUSER-PLAN.md "F-C". Tests: bytes.test.js, envelope4.test.js, identity.test.js, p2p-converge.test.js, p2p-gc.test.js, p2p-lan.test.js, peer-proto.test.js, r14.test.js, p2p-admin-key.smoke.js*, r15.test.js, r16.test.js, roster.test.js, spaces-e2e.test.js.
- `lib/live-text.js` (lazy, loaded by `js/spaces/live.js` after `lib/yjs.js`; `TrellisLiveText`): Trellis live character merge for one block of text, done by Yjs (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7). Tests: live-edit.smoke.js, live-text.test.js, sync-props.test.js.
- `lib/yjs.js` (lazy, loaded by `js/spaces/live.js`; `TrellisY`): the Yjs library, the npm packages `yjs` and `lib0` joined unchanged by `scripts/lib-bundle.js`. Tests: scripts/lib-bundle.test.js, live-text.test.js.

**See also:** [Delta sync](#delta-sync) and [Per-field clocks](#per-field-clocks) (sync); docs/P2P-MULTIUSER-PLAN.md; docs/SECURITY-MODEL.md sections 5a–5c.

#### The same paragraph, live (co-editing)

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**The same paragraph, live (step S7, js/spaces/live-edit.js `TrellisLiveEdit`, lib/live-text.js `TrellisLiveText`; before Yjs: `TrellisSeqText`).** In a shared
space whose live channel is up, people with the editor role typing in the same paragraph, heading or list item of a page
body or task notes at the same time all keep their text: the block gets a live session (a sequence CRDT of the block's
text, keyed by record, field, segment, the block's ordinal `"o<i>"` and the hash of its text before the first edit, so two
people starting from the same text share one), local typing becomes ops over `/v1/live`, remote ops are
applied to the block's own text nodes with the caret kept, and every member's editor then saves the same converged text
through the normal path (so the per-block merge above loses nothing; while the session runs, `AFE.patch` keeps the
block's node in place of an older synced version of it). Joining late or after a missed message: the member asks the
others for the session's state (`sync`) and takes its own copy in without dropping a character
(`TrellisLiveText.joinMerge`, before Yjs `TrellisSeqText.joinMerge`); two sessions for one block (one member typed from an older copy): the one that sorts second
gives way the same way. A session ends 6 s after its last op; the block is then just saved, and a stored change held back
for it is shown (`EditMerge.refresh(coll, id)`). **Offline concurrent edits of one paragraph still resolve last writer
wins** until the persistent per-block sequence state of plan step S10. Not live: personal workspaces (js/spaces/live-edit.js is
never loaded), end-to-end encrypted spaces (no ops relayed until S8), viewers and commenters (the server refuses their
ops; read-only editors follow through the saves), code blocks, tables and embeds; structure edits (splitting or joining
paragraphs) travel through the saves; undo inside a co-edited block does not take characters back while its session runs.

**Done by Yjs.** The live session's document is a Yjs text: `lib/live-text.js`
(`TrellisLiveText`) around the Yjs library `lib/yjs.js` (`TrellisY`, the npm packages `yjs` and `lib0`, generated by
`scripts/lib-bundle.js`). The hand-written sequence CRDT it replaced (the seq-text module, `TrellisSeqText`) is gone. What stayed: the session key, the
messages and their limits, the join merge (`TrellisLiveText.joinMerge`), giving way, the 6 s end, the fallback to the
per-block merge. What changed: an op is `{u: "<one Yjs update, base64>"}` (at most 4,096 bytes, 1,024 characters and 64
delete ranges) and a session's state is `{v: 2, u}`; the server and every member check each one with
`TrellisLiveText.validOp` (Yjs must decode it, and it may hold only plain text of the block's one text: no formats,
embeds, maps or other types, never typed as the base). Every member builds the block's base text as Yjs client 1, so
its characters have the same ids everywhere; each editing session types as a client id hashed from its site name. A
device on the older app and one on this app do not share a live session (each refuses the other's ops, and a server
on this version answers the old form with 400): their typing still meets through the per-block merge on save. Update
the devices of a space together to co-edit live.

#### Identity, envelope v4 and the signed roster

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Identity, envelope v4 and the signed roster** (docs/P2P-MULTIUSER-PLAN.md step P1, the shared foundation of peer-to-peer
sync and end-to-end shared spaces). Opt-in building blocks: no page loads `js/spaces/identity.js` or `lib/roster.js` at start
(no script tag; the builds copy them, so the PWA's service worker caches them); js/spaces/spaces.js loads them on demand for an
end-to-end encrypted space (step S8, "End-to-end encrypted spaces" below), the only sender of envelope v4 so far.
Existing devices see no change: the passphrase relay keeps envelope v3, v1/v2 snapshots are untouched, and the
Keyring state gains `ch` only once a channel is used.
- **Device identity** (`js/spaces/identity.js`, `TrellisIdentity`; a classic script and a CommonJS module). Two WebCrypto key pairs
  per device, both P-256: ECDSA / SHA-256 for signing (signatures IEEE P1363 r||s, 64 bytes, base64 where stored) and ECDH
  for key wrapping and handshakes. Made on the first call (`get()`), never at load. The private keys are generated
  non-extractable and stored as CryptoKey objects in IndexedDB (database `trellis-identity`, store `keys`, record
  `device`, add-if-absent so two tabs keep one identity), the scheme TrellisVault uses (js/security/secrets-and-allowlists.js); without IndexedDB
  they live in memory for the session. Never in localStorage, device meta, backups or sync. `kid` = `fp` = `devId` =
  base32 (RFC 4648, lower case) of SHA-256(SPKI(signPub) || SPKI(dhPub)), first 26 characters (130 bits); a signing-only
  key (a P2P admin key) hashes SPKI(signPub) alone. API: `get() → {devId, kid, fp, signPub, dhPub}` (base64 SPKI),
  `sign(bytes) → Uint8Array(64)`, `signer() → {kid, sign}`, static `verify(signPub, bytes, sig)`, `deriveShared(peerDhPub,
  info, length = 32)` (ECDH → HKDF-SHA256, zero salt), static `wrapFor(peerDhPub, keyBytes, aad)` → `"w2.<enc>.<ct>"`
  (base64url; HPKE base mode, RFC 9180, by the HPKE library `lib/hpke.js` (`TrellisHpke`: the npm packages `@hpke/core`
  and `@hpke/common`, generated by `scripts/lib-bundle.js`, loaded on first use): DHKEM(P-256, HKDF-SHA256),
  HKDF-SHA256, AES-256-GCM, info `"trellis-wrap-v2"`, the caller's context as associated data), `unwrap(wrapped, aad)`
  (`{code: "bad_wrap"}`; also opens the older `"w1.<epk>.<iv>.<ct>"` wraps: an ephemeral ECDH key, HKDF-SHA256 with info
  `"trellis-wrap-v1\n" + SPKI(ephemeral) +
  SPKI(recipient)`, AES-256-GCM with a random IV and the caller's context as associated data), static `fingerprint`, `forget()`,
  `create({store})` for a separate identity. Test: app/test/identity.test.js ID-01…12.
- **Envelope v4** (`js/sync/sync.js`, Keyring `channel(id)`, `sealBatch4` / `batchAccepted4` / `openBatch4` / `commitBatch4`;
  `TrellisSync.encryptBatch4` / `decryptBatch4` / `verifySig`; the seal, open and channel handles themselves are in
  `js/sync/sync-channels.js`, loaded lazily by js/spaces/p2p.js and js/spaces/spaces.js before any channel opens: until then
  `channel(id)` throws `not_loaded` and `encryptBatch4` / `decryptBatch4` read as undefined in a page). `{format: "trellis-sync-enc", v: 4, ch, epoch, iv, data,
  node, seq, kid, sig}`: `ch` = `"p2p:<gid>"` or `"space:<id>"`, `epoch` = the channel key's epoch, `kid` = the signer's
  fingerprint, `sig` = ECDSA P-256 / SHA-256 over aad4 || SHA-256(UTF-8 of `data`), aad4 = JSON `[format, v, ch, epoch, iv,
  node, seq, kid]` (also the AES-GCM associated data). Plaintext `"TRELLIS-ENC4\n" + {node, seq, prev, vector, low, at} +
  "\n" + payload` (v3's meta plus `low`, an HLC watermark for later GC, and `at`, the sealing time; since red team R13 also
  `ph` = base64 SHA-256 of the previous batch's `sig`, so a chain is hash-linked (`prev`, an IV, is the writer's choice),
  and in e2e spaces `rh` / `re`, the writer's roster heads and epoch when it sealed; older readers ignore them). The key is a random
  AES-256 group key per channel and epoch (from the roster's wraps), never derived from the passphrase, kept in memory
  only (`channel(id).setKey(epoch, CryptoKey | 32 bytes)`; raw bytes are imported non-extractable). Each channel has its
  own `{bseq, bprev, bpend, bseen, bseenIv}` in the Keyring state under `ch[id]` (device meta `syncEnc.ch`), so a channel
  and the server relay never share a seq stream; `anchor(vector, ivs)` starts a channel from authenticated positions (a
  signed HAVE or a sealed snapshot vector) and never lowers one. `open(env, {roster, verify?, expect?, upTo?, minEpoch?})`
  checks in this order: a plain object → `plaintext_rejected` (no plaintext path); shape and caps (flat, known fields only,
  `maxSyncBytes`) → `bad_file` / `too_large`; `ch` ≠ the channel → `wrong_channel`; `kid` not in the roster →
  `unknown_signer`; `node` not owned by `kid` → `node_not_owned`; a removed `kid` past `cutoffFor(node)` → `cutoff`; the
  signature → `bad_signature`; replay / gap per channel (v3's rule) → `replay` (`{dup: true}` for the very same envelope) /
  `gap`; `minEpoch` → `old_epoch`; no key for the epoch → `needs_key`; AES-GCM and the sealed node / seq → `tampered`; the
  sealed `prev` (and `ph` against the previous batch's signature) → `fork`. R13: `ctx.chain {seq, iv}` (a snapshot's claim
  on the node) lets the batch at `seq + 1` follow the claim only if its sealed `prev` is that IV (`claim_chain`); a removed
  key's cutoff chain point `{seq, iv, h}` refuses the batch at `seq` unless IV and signature hash match (`cutoff`) and one
  before it unless `ctx.chainOk` (the caller walked the hash chain to it: `cutoff_chain`); `peek(env, {roster})` returns a
  batch's sealed header with no position check; `commit(env, {noChain})` takes a position without its chain link. The sealed vector comes back trimmed to well-formed roster nodes. `roster` is any object with
  `member(kid)` (`{status, signPub}`), `nodeOwner(node)` and `cutoffFor(node)`: a `lib/roster.js` state. Test:
  app/test/envelope4.test.js E4-01…13.
- **Signed roster** (`lib/roster.js`, `TrellisRoster`; pure, vendored to the server as `vendor/roster.js`, which its
  end-to-end encrypted spaces use). A hash-linked DAG of signed ops `{v: 1, ch, id, parents, at, by, sig, op}`: `id` = hex SHA-256 of the canonical JSON
  (keys sorted) of `{v, ch, parents, at, by, op}` with `parents` sorted and unique (at most 32), `at` an HLC, `sig` =
  ECDSA P-256 / SHA-256 by `by` over `"trellis-roster-v1\n" + id`. `op.type`: `genesis {admin, signPub, dhPub?, name, kind:
  "p2p" | "space", nodes?}` (no parents, by = admin; the admin is `admin` in a P2P group, `owner` in a space), `add {kid,
  signPub, dhPub?, role, nodes?, name?, wrap?}` (`wrap`: the current epoch's key wrapped to the new key), `role {kid, role}`,
  `nodes {kid, add}`, `remove {kid, cutoff: {node: seq | {seq, iv, h?}}}` (nodes the cutoff does not name freeze at 0; R13-06:
  a chain point pins the removed key's batch at `seq` by IV and SHA-256 of its signature, `cutoffPoint(node)`), `rotate
  {epoch: current + 1, wraps: {kid: wrapped}}` (wraps kept only for active keys whose `add` the rotation descends from,
  R13-01), `transfer {to}` (spaces: the owner becomes an
  admin), `checkpoint {n, prev, state, owners}` (red team R15-03, below). Keys are self-certifying (an add or genesis whose kid is not the fingerprint of its keys is refused), so
  signatures verify independently of the order. Linearisation: topological order from the pinned genesis (`create(ch,
  {genesis})`; unpinned, the only genesis present, none when there are several); among ready ops the signer with the
  highest precedence in the roster computed so far (owner > admin > other active > anyone else), then the smaller
  effective HLC (red team R14-11: an op's own `at` when it is later than every parent's, else just past the latest parent's,
  so a roster written at 089888a with a skewed clock keeps its ops; signers still stamp with `atFor(parents, hlc)` /
  `atAfter`), then the smaller id. An op applies only if its signer holds the role it needs in the op's causal past (its
  add, role changes and removal that the op descends from) and, except for `remove` and `role`, is still active at that
  position; otherwise it is kept and ignored (`state.ignored`: `signer`, `permission`, `role`, `target`, `epoch`,
  `node_taken`, `nodes`, `members`, `limit`, `revoked`, `checkpoint`, `checkpoint_signer` / `_past` / `_prev` / `_state`,
  `checkpointed`, `fenced`; `at` is no longer produced; R15-01: `bad_signature` and `unknown_signer` are no longer
  produced: such ops are never stored).
  Red team R13-01 / R14-01/02/03: a removal wins over its target's concurrent ops (every op of the removed key the removal
  does not descend from), a demotion or transfer over the demoted key's concurrent management ops (`revoked`), except
  that removals and demotions that revoke one another in a cycle (two keys removing each other concurrently, or a ring)
  all apply, and a removal whose signer's authority chain (the ops that gave it its role, `state.authBy`) holds an op the
  other side revokes loses to it (a key let in concurrently with its adder's removal cannot remove that remover). Another
  add of an active key that does not descend from its first add is kept (the first add's role, nodes and wrap stand) so
  the ops descending from it see the key; a second removal concurrent with the first keeps the lower cutoff per node;
  leaving (`remove` of oneself) revokes nothing; the owner, here or in the op's causal past, is never removed, and (red
  team R15, info) neither is a P2P group's admin key (the genesis admin) by any other key, nor demoted. R15 (info): a
  revoked removal or demotion leaves a "ghost" in its target's history: it still holds in the causal past of the ops that
  descend from it but from none of the ops that revoked it (their signer acted on a roster where it was removed or
  demoted), so a removed key never becomes valid through a revocation it had not seen; random histories with several
  admins now settle (fuzz-roster.js 7 p2p: 0 of 3,000 diverged, at most 6 rounds). The
  revocations are recomputed each round from what the round before applied, over the first round's order, until they
  repeat, at most `LIMITS.MAX_ROUNDS` (16) rounds; a roster that does not settle is refused: `state.diverged` (every op
  any round revoked left out), the server answers `409 roster_diverged` to a post that would make it so, js/spaces/spaces-e2e.js
  refuses it (`roster_diverged`), and `create().addSettled(ops)` (js/spaces/peer-sync.js) takes back a batch of ops that would
  (`rejected: [{code: "diverges"}]`). Ancestry is a bit set per op. Ops whose parents are missing wait (`state.orphans`). Role rules: P2P (`admin`,
  `device`): admins manage everyone and rotate; spaces (`owner`, `admin`, `editor`, `commenter`, `viewer`): the owner manages
  everyone except itself and transfers, admins manage editors, commenters and viewers (never grant admin) and rotate; any
  active member may claim new nodes for itself and leave, except the owner; a node belongs to the first key that claims it,
  for ever; a removed kid never comes back. Bounds: 2,000 ops (storage refuses more: `roster_full`; the order applies at
  most that many), 500 keys, 32 parents, 64 KB per op (canonical JSON), 32 nodes per key, depth ≤ 6 checked on the raw text
  before `JSON.parse` (R4-01).
  Red team R15-01: `add(ops)` verifies every op before storing it (signature by its signer's known key, self-certifying
  keys, only the pinned genesis: `bad_signature`, `bad_key`, `wrong_genesis`, `bad_id`), processing a batch parents first;
  an op whose signer is not known yet waits in a pool of `LIMITS.MAX_POOL` (256, oldest out), memory only: never stored,
  in `ops()` (gossip), persisted or counted in `heads()`, and taken once a stored op lets its key in. `add` returns
  `{added, rejected, pooled}`. A key is known from the pinned genesis, from an `add` signed by a manager (a key the genesis
  admin, or a manager, made admin or owner: a static closure, so it is the same whatever the order), or from a valid
  checkpoint's state: a member that may not add anyone cannot make sock keys that sign ops of their own. `heads(max = 32)`
  names only ops the roster applied (and ops not computed yet), managers' first, then the oldest, at most `max`: an op
  signed on them folds the rest in step by step. R15-03: a signer holds at most `LIMITS.MAX_PER_MEMBER` stored ops (64; a
  manager `MAX_PER_ADMIN`, 600; the owner, p2p: the genesis admin, none): `signer_budget`; `countOf(kid)`. Past `MAX_OPS`
  the owner's (p2p: the genesis admin's) `remove`, `rotate` and `checkpoint` still go in, `LIMITS.RESERVE` (128) of them,
  and apply (the order's `limit` lets only those past 2,000). A checkpoint `{type: "checkpoint", n, prev, state, owners}`
  (≤ 512 KB, ≤ 256 parents: every head) is signed by the space's owner (p2p: the genesis admin key) and states the roster
  its causal past gives (`snapshotOf(state)`: `{epoch, owner, members: [[kid, signPub, dhPub | "", role, "active" |
  "removed", name, [node…], ["node:seq[:iv[:h]]"…]]], wraps: {"<epoch>": {kid: wrap}}, epochOps: {"<epoch>": op id}}`, the
  newest two epochs' wraps); `owners` is the chain of transfer ops from the genesis to the signer (the previous checkpoint's
  chain, then the transfers applied since; at most 16). The newest valid checkpoint (highest `n`, then the smaller id) is
  the root (`state.root`, `state.rootN`): the roster is its state plus the ops that descend from it, linearised as from a
  genesis; an op that is neither in its causal past nor descends from it is ignored (`fenced`), so its past can be dropped
  (`prune()` → the ids dropped; `state.past`) and every device computes the same roster with or without that history. A
  device holding the checkpoint's whole causal past (down to the genesis or to an earlier checkpoint) takes it only if
  that roster's owner signed it, `prev` / `n` follow that roster's root, and its state is exactly `snapshotOf` of that
  roster (`checkpoint_state`), and keeps every op that roster applied as applied; a device holding only the checkpoint
  checks its owner chain (each transfer signed by the owner before it, to a key the state holds; `checkpoint_signer`
  otherwise, also when added). `checkpointBody()` → `{parents, op}` for the owner to sign; once a checkpoint is in use an
  op whose parents are all unknown is refused when added (`fenced`). Red team R16-02: an op past its signer's budget is
  still taken when a manager's op (stored, or in the same `add()` with a good signature) names it as a parent, directly or
  through ops so named (the budget never splits the stored sets: a removal naming the op one device refused applies there
  too); `heads(max, notKid)` leaves out the ops of `notKid` (js/spaces/p2p-app.js signs a removal on heads without its target's
  ops). R16-01: a space checkpoint whose causal past is held only in part (a dangling parent next to held history) is
  refused (`checkpoint_past`), and one whose past is not held checks `prev` when that op is held (`checkpoint_prev`);
  `state.rootChecked` is false when the root checkpoint was taken on its owner chain alone. Tests: app/test/r15.test.js
  R15-01a…c, R15-03a…c; app/test/r16.test.js R16-01, R16-02. State in Maps keyed by kid / node; JSON maps in ops (`cutoff`, `wraps`) are read through
  validated own keys, so `__proto__` is refused and `constructor` is an ordinary node id. State API: `member(kid)`,
  `role(kid)`, `isActive(kid)`, `nodeOwner(node)`, `cutoffFor(node)` (null while the owner key is active), `wrapFor(kid,
  epoch?)`, `epoch`, `members`, `nodes`, `order`, `applied`, `ignored`, `orphans`, `digest()` (canonical text, equal on every
  device holding the same ops), `cutoffPoint(node)`, `isAncestor(a, b)`, `epochOps` (epoch → the rotate op that started it),
  `revoke` (the removals and demotions applied), `authBy`, `diverged`, `rounds`. The crypto adapter (`{sha256, verify}`) defaults to WebCrypto; node:crypto with
  `dsaEncoding: "ieee-p1363"` gives the same results (RO-13). Test: app/test/roster.test.js RO-01…18 (RO-16: the property
  test with removals, demotions and stale signers on old parents; RO-18: the same with R14 histories: removed keys
  removing their removers and letting in keys that remove them, skewed clocks; RO-17: the R13-01 cases; app/test/r14.test.js
  R14-01…03c, R14-11) (RO-12: a seeded
  property test, random concurrent ops by 2-4 replicas with partial views; every permutation, partition and gossip order of
  the same set gives one digest; `node app/test/roster.test.js <seeds> <steps>` for long runs).

#### Peer sync (direct, between one user's devices)

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Peer sync** (docs/P2P-MULTIUSER-PLAN.md Feature 1, steps P2–P7a; direct sync between one user's devices). Off by
default: the page loads only `js/spaces/p2p.js`, which adds Settings → Sync → "Sync directly between devices (Labs)" and its switch
(device meta `p2p.on`); everything else loads on demand once the switch is on, and the sync channels below only run when
`p2p.on` is `true` and a channel is registered (step P4 registers `"p2p"` once this device is in a group). With the switch
off, `syncNow`, the op log, the delta engines and every snapshot / envelope format (v1–v4) behave as before.
- **Session protocol** (`lib/peer-proto.js`, `TrellisPeerProto`; pure, WebCrypto only: `globalThis.crypto` or the `crypto`
  option). Frames: u32 big-endian length (≤ 64 KB) + kind + body; kind 1 = handshake JSON (≤ 8 KB, only during the
  handshake), kind 2 = sealed: 8-byte counter + AES-256-GCM (nonce = direction byte + counter, associated data `"tp1"` +
  direction + counter) of a more-flag byte + chunk; app messages (UTF-8 JSON, ≤ 8 MB) are cut into chunks and reassembled
  under that cap, depth-checked on the text before parsing (R4-01), prototype keys dropped, shape-checked (`validate`).
  Each direction's counter must be exactly the next one: a repeated, skipped or reordered frame (`counter`), a frame that
  does not decrypt (`decrypt`), a handshake frame after the handshake (`plaintext_rejected`) or a sealed frame before it
  (`bad_frame`) closes the session; `receive()` only ever throws `{code, message}`. Handshake (SIGMA-I style, ephemeral
  ECDH P-256, keys = HKDF-SHA256(ECDH ‖ psk?, salt = SHA-256(transcript))): `known` and `psk`: HS1 `{v, mode, e, n}` → HS2
  `{e, n, box_k1(ident)}` → HS3 `{box_k2(ident)}` (step P7a: an optional `bind` secret, ≥ 16 bytes, is appended to the key
  material in any mode; both ends must pass the same one); `sas`: HS1 carries only `commit = SHA-256(e ‖ n)`, HS2 `{e, n}`, HS3
  reveals `{e, n, box}` (checked against the commitment: `bad_commit`), HS4 `{box}`. `ident = {signPub, dhPub, devId, sig}`
  with `devId` = the identity fingerprint (checked) and `sig` over `"trellis-p2p-hs-v1\n" + role + "\n" + hex(th) + "\n" +
  gid`. `known`: the peer must pass `trust(peer)` (active in the roster with the same keys) else `unknown_peer`; `psk`: a
  ≥ 128-bit secret from the pairing QR authenticates the first contact (a wrong one: `handshake_failed`); `sas`: both sides
  get `sas` (6 digits of HKDF(th, "sas")), app messages wait for `confirmSas(true)`, the responder allows 3 attempts per 10
  minutes (`sasLimiter`, `sas_limited`). Messages: `HELLO {gid, devId, node, rosterHead, caps, have}`, `HAVE {have}`,
  `HAVES {haves}` (step P5: other devices' signed HAVEs forwarded, ≤ 64), `ROSTER {want?, ops?}`, `WANT {node, from, to}` (≤ 200), `BATCH {env}`, `SNAPW`, `SNAP {env}`, `SIG {to, blob}` (step P6: a
  sealed signalling message for device `to`, see "Signalling"), `PING` / `PONG`, `BYE {code}`, and (step P4, pairing sessions only) `PAIR {gid, node?, name? (≤ 64),
  ok?, adminWrap? (≤ 1 KB, [A-Za-z0-9_.-]), code?}`. Signed HAVE `{devId, node, vector, low, at, ctr, gc?, cnt?, legacyAt?, ch?, sig}` (`signHave` /
  `verifyHave`; `ctr` only grows; the optional fields are signed when present, so a HAVE from before P5 verifies as before;
  step P5: `low` = `{node: ms}` or null (an HLC string from before P5 is accepted and says nothing), `gc` = `{node: ms}`,
  `cnt`, `legacyAt` ms, `ch` the channel of a statement relayed for an e2e space). Also `verify4(env, ch, roster)` (envelope v4's keyless checks, same order and codes as
  Keyring `open`), `sealSnap` / `openSnap` (`{format: "trellis-sync-snap", v: 4, ch, epoch, iv, data, node, kid, sig, at}`,
  plaintext `"TRELLIS-SNAP4\n" + {vector, ivs, low, at} + "\n" + snapshot`, signed by its producer; the vector comes back
  trimmed to roster nodes), `budget()` (50 MB, 2,000 batches, 5 failures per session), `deframer()` (byte streams: pieces
  kept in a list and joined once per frame, red team P2P-01) and `loopback()` (an in-memory link pair). Test:
  app/test/peer-proto.test.js PP-01…13.
- **Direct sync** (`js/spaces/peer-sync.js`, `TrellisPeerSync.create(env)`; a classic script and a CommonJS module). Each device is
  its own relay: `produce()` seals the records its op-log entries past the channel cursor wrote (whole, from
  `Store.committed`; purges as `{rec: null, tomb}`; changed settings keys; ≤ 500 records, the rest next time) into one v4
  batch on channel `"p2p:<gid>"` and stores it; a gap in the entries' sequence numbers or a write the log could not describe
  (device meta `deltaSnapGen` moved) republishes every record. `connect(link, {role, mode, psk?})` runs a session: HELLO
  (signed HAVE), ROSTER when the heads differ (received ops taken with `addSettled`: a batch of ops that would leave the
  roster unsettled is refused, red team R14-03), every stored batch of any roster node the peer's HAVE lacks, then HAVE; a HAVE
  is answered with what is still missing (and a newly sealed batch) and a new HAVE only when the vector moved, so the
  session goes quiet. A received batch is checked (`verify4`) before it is stored or forwarded, opened in seq order per node
  (Keyring `open`), merged with the encrypted relay's `applyBatch` (js/sync/sync-delta.js kit, unchanged), and what the merge
  holds that the sender lacks is republished; a purge of a record not held here keeps its tombstone (device meta
  `tombstones`) and a record removed by a tombstone here goes back out as that tombstone. A node a peer's HAVE claims but
  did not send, or one a sealed vector names, is asked for by `SNAPW`; the answer `SNAP` is merged and its sealed vector
  (only that, R6-03) anchors the channel for the producer's own nodes; another device's position in it is only a claim (a
  chain point `{seq, iv}` within the producer's signed HAVE, kept in `claims`), used only when the batch after it is held
  and follows its IV, never skipping batches from this device's own position (red team R13-05). A `SNAP` is taken only
  after this session's `SNAPW`, once (`unsolicited_snap` otherwise). A forwarded batch that fails here with `needs_key`
  (a rotation not taken yet) or `cutoff_chain` is kept for later, not counted against the forwarder. Red team R15-04: a
  removed device's batch past its cutoff (`cutoff`) is dropped, not counted against the forwarder either (it may have
  stored it before it heard of the removal; `result.dropped`); such batches are never offered (pushMissing skips seqs past
  `cutoffFor(node)`), and are dropped from the store when a ROSTER brings the removal and on `compactStore()`. `status().withheld` lists nodes still lacking after asking. Batch store: memory
  (`memoryBatches({perNode, bytes, onPut, onDel})`, 2,000 per node, 50 MB; `load(list)` refills it without writing: step P4
  writes it through to IndexedDB), compacted once every active roster device's signed HAVE covers a batch (devices
  silent for 90 days excluded). Step P4: `conn.sync()` makes an open, quiet session carry this device's later batches and
  the roster ops made since it began (ROSTER, then HAVE); `env.onRoster(addedIds)` runs, awaited, when ROSTER brought new ops. Per session: 50 MB, 2,000 batches, 300k merged records (yielding between batches); 5 failed
  verifications end it (`too_many_failures`) and quarantine the peer's key for an hour. State: device meta `p2pSync[ch]`
  `{sealed, vector, set, full, ctr, gen, need, peers, claims}`; the channel's Keyring state in `syncEnc.ch`. Tests:
  app/test/p2p-converge.test.js P2C-01…04 (P2C-01: 3–6 devices, random partitions, cut links, shuffled and duplicated
  batches, edits in flight, ±2 min skew, one device also on the server and one on the sync folder; identical records and
  digests everywhere, equal to the snapshot merge of all devices, no lost edit; `node app/test/p2p-converge.test.js <seeds>
  <steps>`, 400 seeds pass).
- **Channels and op-log cursors** (`js/sync/sync.js` `syncRegisterChannel(name, ch)`, `syncChannelsOn`, `syncInstallCursors`,
  `syncChannelsFeed`, `syncChannelsRun`; `js/sync/crdt.js` `oplog.hold(name, fn)`). With a channel on, `syncNow` runs the provider
  and then each enabled channel (`{cursor(), markFull(keys), run(), enabled?()}`). Every channel and every server engine
  (`TrellisDeltaSync.ackOf(meta, key, node, enc)`) registers its op-log position; `compact(mark)` then keeps every personal
  entry past the slowest position (the log's own 1,000-entry bound still applies: a channel that falls that far behind sees
  a sequence gap and falls back, the server to the snapshot exchange, a direct channel to republishing everything). No
  holder: compaction exactly as before. Bridging: records the provider run wrote (origin `remote`) are republished on each
  channel, and records a channel took in are pushed whole by every server engine (`TrellisDeltaSync.markFull`; a record gone
  here goes as its tombstone). While a channel is on, the server engine acknowledges nothing (`holdAck`: `ack: {}`), so the
  server collects no tombstone that peers it does not know may still hold (unchanged by step P5: a device bridging a
  provider keeps its tombstones and collects nothing itself, see "Tombstone watermark"). Test:
  app/test/crdt-converge.test.js CC-16 (server delta + direct + sync folder, op logs of 10 entries and a server log of 8;
  after every sync of the device in two channels its op log still holds every entry past the slower cursor) and
  app/test/sync-channels.test.js SC-01…05 (off by default, channel runs, cursors, bridging, the bound, `holdAck`).
- **Tombstone watermark** (step P5; docs/P2P-MULTIUSER-PLAN.md 1.6; `lib/gc-mark.js` `TrellisGcMark`, pure; lib/sync-merge.js
  `gcClk` / `gcRecord`, `mergeSnapshots(a, b, {gc})`). Item and block tombstones (`"<field>.<id>"` / `"<field>#<id>"` =
  `"~<del>[~<seen>]"`) are collected without a server: `gc = {below: Map(node → ms)}` drops one whose removal (`del`: node n,
  time t) has `t < below(n) − SKEW_MS` (5 min), in `cleanClk` (current clocks only) on both sides of a merge; record and
  settings tombstones keep their 90-day TTL. Each device states in its signed HAVE `low[n]`: a time up to which it applied
  every operation of node n. A node certifies its own: a batch it seals carries sealed meta `hw` (envelope v4 `hw`: the
  time it read its op log when that batch took everything left unsealed) and its HAVE `low[own node]` the same; a device's
  coverage of n is the larger of the `hw` of n's last batch it applied (`hwAt`) and `low[n]` of n's owner's latest HAVE
  once it applied n's batches up to that HAVE's vector; `low` only grows. Each device's history of statements
  `[[own seq, low]]` (16) is kept with its HAVE (`peers[kid].hist`). The watermark per node is the minimum, over the
  counted devices (active roster members with a node, not stale: no HAVE or batch seen for `staleDays`, default 90; a
  member never heard from counts from its add), of the low each stated when its own seq was at most what every counted
  device has applied of it (so every batch of its that could carry a version a removal killed is applied everywhere);
  nothing while a counted device has no statement (`why: "unknown"`), reports a legacy participant within the stale
  window (`legacyAt`: js/spaces/p2p-app.js, the last run of a file provider; `"legacy"`), or a removed member's batches stand at
  different places on counted devices (`"removed_lag"`). Removed members are not counted and their nodes get no watermark.
  Direct sync (`js/spaces/peer-sync.js`): `env.gc()` (js/spaces/p2p-app.js: no sync provider configured; a device that bridges a provider
  keeps its tombstones and only compares with the watermark, `applyBatch(payload, {gc, view})`, so a copy that differs in
  collectable tombstones alone is not sent back), `env.legacyAt()`, `env.staleDays`; merges collect, `sweep()` collects in
  the records nothing touched (a remote apply: not logged, not republished); other devices' HAVEs are forwarded (`HAVES`,
  verified with the named device's roster key, a counter above the last; red team R16 (info): a P2P HAVE names its group's
  channel, `ch = "p2p:<gid>"`, signed, and one with another `ch` is refused, `bad_have`; an older client's carries none). A device left out of a
  peer's watermark (`stale(peer.gc, low)`) enters the stale state. Red team R16-03: a HAVE's `gc` is the highest watermark
  its device ever collected under (`gcMax`, the active nodes'; `cnt` the devices it counted then); when two parts of a group
  each collected without the other, a watermark that dominates the other's (within SKEW_MS) decides at once (the part taken
  in comes back), else the first meeting decides by `cnt`, then the sum and the text of the two watermarks (the same on
  every quiet device of a part, so every pair across the parts decides alike), then the larger kid; the side that stays
  takes the other's watermark in, the side that comes back takes the producer's, and the rest of each part follows. In the
  stale state a device it seals nothing, asks `SNAPW`, and before merging the snapshot takes the snapshot's
  copy of every record it did not change since the producer last had its batches (`mine`: the records of its own batches
  past the snapshot's sealed vector, at most 2,000 keys, `mineLost` past that; unsealed op-log entries; `full` when it
  became stale), gone when the snapshot lacks it; R16-03: also the records its partners' batches past the snapshot's vector
  carried (`seen {node: [[seq, keys]]}`, 2,000 keys, `seenFloor` where they are not known: then it merges, as before).
  Red team R16-09: a device whose library is not empty when it first produces on the channel (it joined with a copy synced
  another way) publishes nothing of it as it is (`join`): it asks `SNAPW`, takes the snapshot's copy of each record whose
  every clock lies under the producer's signed `low`, and what it holds that the snapshot lacks goes out then.
  Red team R16-05: a removed member's positions count as its cutoff (`watermark({members: [{…, cut}]})`), so one device
  that applied a batch past the cutoff before the removal reached it no longer freezes collection (`removed_lag`).
  Red team R16-06: coverage is never taken past the receiving device's own clock (`coverage({now})`); a device's HLC clock
  never stamps below a coverage it stated (`hw`): peer-sync raises `env.clock` (else the page's `TrellisCrdt.clock`) to it
  and keeps device meta `hlcFloor` (`ws:<id>:hlcFloor` for a space, through `TrellisCrdt.clockOf(ws)`), which lib/hlc.js
  `create({floor})` honours up to a day past the wall clock; a tombstone a merge delivers (the other side lacks it) is not
  collected in that merge (`gc.only`).
  A collecting device merges a snapshot (SNAP, or an e2e space's sealed snapshot through `codec.gcFilter`) without the
  copies whose every clock it covers already (`filterKnown`: unless newer by `updatedAt`, `tsdAt` or the trash). State
  added to `p2pSync[ch]`: `hw, hwAt, low, hist, mine, mineLost?, stale?` (R16: `join, seen, seenFloor, gcMax, gcCnt`); `status()` adds `low, stale, gc {below, why,
  stale, collecting}`. E2E spaces (`js/spaces/spaces-e2e.js` codec `have(x)`, `takeHaves(list)`, `gcOpts()`, `gcFilter`;
  js/sync/sync-delta.js encSync sends `have` with every relay request and passes the answer's `haves`): HAVEs carry `ch =
  "space:<id>"`; the relay (server/src/delta.js, `POST /v1/delta {enc: true, have}` from a member of an e2e space only:
  src/space-e2e.js `checkSync` refuses another kid's (403 `roster_signer`), another space's or a plain space's (400))
  keeps the latest per device by counter (500 devices, 16 KB each, dropped after the stale window; red team R16-04: in
  `haves.json` next to the relay log, held in memory and written only when a device's statement moves or ten minutes after
  its last write, never in `delta.json`) and answers `haves: [...]`; members verify them against the signed roster, collect in merges and `e2eSweep`, and the sealed snapshots they
  compact the relay with no longer carry those tombstones; state in the space's e2e meta `gc`. Residual: a device stale
  past `staleDays` can bring back removals in records it changed while away (direct sync), or anything it held (e2e
  spaces: no snapshot-first rule there); a plain server with a direct channel on still collects nothing (`holdAck`).
  Tests: app/test/p2p-gc.test.js GC-01…08 (GC-07: clocks set back while editing; GC-08: a late joiner),
  server/test/delta-haves.test.js DH-01/02, app/test/r16.test.js R16-03/05/06/09, server/test/redteam-r16.test.js R16S-04.
- **WebRTC transport** (`js/spaces/peer-rtc.js`, `TrellisPeerRtc`; step P4). Manual signalling: an offer and an answer, each shown
  as text and as a QR code, pasted or scanned on the other device; a fresh pair for every connection. ICE servers: none
  unless the user typed a STUN or TURN address (device meta `p2p.stun`), so host candidates only. Two negotiated SCTP data
  channels on both sides (id 0: pairing, id 1: sync), frames sent whole, backpressure by `bufferedAmount` (1 MB high, 256 KB
  low), at most 256 frames held until a session takes the link. SDP minimiser: `[1 version][1 setup: actpass | active |
  passive][ufrag][pwd][32-byte DTLS sha-256 fingerprint][count ≤ 8][per candidate: flags (address kind IPv4 / IPv6 / mDNS
  uuid / name, passive TCP, type host / srflx / prflx / relay), address, port]`, rebuilt into a minimal data-channel SDP
  (mid 0, sctp-port 5000, end-of-candidates, priorities recomputed). Pairing text: `"TRELLIS-P2P:" + base45(bytes)` (RFC
  9285; QR alphanumeric), `[1 version = 1][1 kind]`: 1 pairing offer `gid (16) + psk (16) + genesis id (32) + kid (17) +
  SDP`, 2 pairing answer `SDP`, 3 sync offer `gid + kid + SDP`, 4 sync answer `SDP`; ≤ 4,096 characters, line breaks and
  leading spaces ignored, case-insensitive. Tests: app/test/peer-rtc.test.js PR-01…07.
- **QR codes** (`lib/qr.js`, `TrellisQR`; pure, clean room from the symbology's description). `encode(text, {ecl, minVersion,
  maxVersion, mask})` → `{version, ecl, mask, size, modules}` (one numeric, alphanumeric or UTF-8 byte segment; versions
  1–40; L / M / Q / H; Reed–Solomon blocks interleaved; the lowest-penalty mask); `toSvg`; `decode({size, modules})` reads a
  matrix back (tests). The pairing screens use level M (a pairing offer is a version 10 symbol). Test: app/test/qr.test.js
  QR-01…11.
- **The device side** (`js/spaces/p2p-app.js`, `TrellisP2PApp`; `js/spaces/p2p-ui.js` the screens). A group: `gid` (16 random bytes,
  base64url), channel `"p2p:<gid>"`, a roster of kind `p2p` whose genesis is signed by a separate admin key (ECDSA P-256),
  then `add {this device, role device, nodes [its HLC node], wrap}`; group key `K_g` (32 random bytes) per epoch, wrapped
  to each device's ECDH key with associated data `["trellis-p2p-key", gid, epoch, kid]`. Recovery code: 16 random bytes +
  the first byte of their SHA-256, 28 base32 characters shown as 7 groups of 4; the admin key's PKCS#8 sealed as
  `"a1." + salt + "." + iv + "." + ct` (base64url; PBKDF2-SHA256 310,000 iterations → AES-256-GCM, associated data
  `"trellis-p2p-admin\n" + gid + "\n" + adminKid`), kept in device meta `p2p.adminWrap` and handed to every paired device;
  unlocking checks a signature against the genesis key; "remember admin" keeps it as a non-extractable CryptoKey in
  IndexedDB `trellis-identity` (`"p2p-admin:<gid>"`): red team R15-05, a choice at creation (`create(name, {rememberAdmin})`,
  the create form's switch, off by default) or when the code is typed; otherwise the key lives in memory until the page
  closes. The admin key is the roster's genesis key: it cannot be rotated, nor removed by another key. Red team R15-01: at
  each start the roster ops read from IndexedDB go through `add` (verified); any the roster does not keep (junk stored
  before R15) are deleted from storage. R15-03: a roster past 1,000 ops gets a checkpoint signed by the admin key when
  it is at hand (after a revoke), and what a checkpoint makes useless is pruned from the roster and from storage; a
  roster that does not settle (`diverged`) is shown (`lastError: "roster_diverged"`) and not acted on. Pairing: the admin's device shows kind 1, the joiner answers with
  kind 2; on channel 0 a `psk` session (offerer = responder); joiner → `PAIR {gid, node, name}`; the admin's screen shows
  the joiner's fingerprint, the person confirms, the admin key signs `add`, then `ROSTER {ops}` and `PAIR {gid, ok,
  adminWrap}`; the joiner checks the roster from the genesis in the code (its own active entry with its node, the offering
  device active with the handshake's keys, a wrap for itself), its screen shows the other fingerprint, the person confirms,
  `BYE done`; a sync session follows on channel 1. Sync: kind 3 / kind 4 (the answering device refuses an offer from a kid
  that is not active in its roster), a `known` session on channel 1 (offerer = responder). Open sessions are nudged
  (`conn.sync()`) 0.6 s after a local change or a record taken in, and every 3 s. Revoke: `remove {kid, cutoff: node →
  {seq, iv, h}}` + `rotate {epoch + 1, wraps to the other active devices}`, sessions with the removed key close. Device meta:
  `p2p {on, gid, genesis, name, adminKid, adminWrap, stun, auto}`, `p2pRing` (the channel's Keyring state), `p2pSync`; IndexedDB
  `trellis-peer` (version 1; stores `roster`: ops by id, `batches`: envelopes by `"<node>:<seq>"`), read at each start so a
  restarted device serves every batch it holds. The channel registers as `"p2p"` (`syncRegisterChannel`): `run()` seals and
  nudges, records taken in go to the other channels (`syncChannelsFeed`). Tests: app/test/p2p.smoke.js P2P-01 (two
  browsers: pairing through pasted codes with both confirmations, edits both ways with no server running, a restart serving
  its stored batches, revoke + rotate, the removed device's later batch refused with `cutoff` and its next offer refused),
  P2P-02 (three browsers: A–B and B–C links only, A's edit reaches C through B, the recovery code unlocks admin on B, B
  withholding A's batches is caught by C and fixed once A and C connect), app/test/p2p-converge.test.js P2C-05;
  app/test/p2p-admin-key.smoke.js R15S-05a/b (remembering the admin key: off by default, kept only when ticked), R15S-01 (junk in
  IndexedDB refused and deleted at start), app/test/r15.test.js R15-04.
- **Signalling** (step P6; docs/P2P-MULTIUSER-PLAN.md 1.2; `lib/p2p-rdv.js` `TrellisRdv`, pure; `js/spaces/p2p-signal.js`
  `TrellisP2PSignal`; server/src/signal.js; all loaded on demand, and off until "Connect automatically" in the direct-sync
  screen: device meta `p2p.auto`). Paired devices exchange WebRTC offers and answers without a code pair, through the user's
  sync server (device meta `w5dServer {url, token}`, a server running `TRELLIS_SYNC_SIGNAL=1`) and through devices they are
  connected to. Room id = base64url(HKDF-SHA256(ikm = K_g of epoch e, salt = gid (16 bytes), info = `"trellis-rdv-v1\n" + e +
  "\n" + slot`, 32 bytes)), slot = floor(ms / 86,400,000); a device listens on the current day's room and, within 10
  minutes of a day boundary, on the neighbouring one, always for the newest epoch it holds the key of. Blob = base64url of
  `[1 version = 1][12-byte IV][AES-256-GCM]` under HKDF-SHA256(K_g, salt = gid, info = `"trellis-sig-v1\n" + e`), associated
  data `"trellis-sig-v1\n" + room`, plaintext UTF-8 JSON `{p: msg, s: sig}` padded with spaces to a multiple of 512 bytes;
  `sig` = base64 ECDSA P-256 / SHA-256 by the sender's device key over `"trellis-sig-v1\n" + room + "\n" + canon(msg)`;
  `msg = {k: "hello" | "offer" | "answer", from: kid, to: kid | "*", n: 16 random bytes base64url, at: ms, re?, sdp?}`
  (hello: `to` any, no `re` / `sdp`; offer: `to` a kid, `sdp` = base64url of the P4 SDP minimiser's bytes; answer: also `re`
  = the offer's `n`). `open` refuses, in this order: `bad_blob` (shape, version, size), `bad_seal` (no current room's key opens
  it), `self`, `stranger` (sender not an active device in the roster), `bad_sig`, `stale` (|now − at| > 2 min), `replay`
  (nonce seen in the last 4 minutes), `not_mine` (addressed to another device). Protocol: a hello is sent when the switch
  turns on, at start, 2.5 s after a session ends and every 45 s while an active device is not connected (to the server
  room as `to: "*"`, and through each connected device addressed to each missing one); a device that hears a hello from an
  active device it is not connected to offers if its kid sorts first, else replies with a hello (at most every 20 s per
  device); an offer is accepted only from a kid that sorts first (`glare`), an answer only for this device's own pending
  offer to its sender (`unasked`); an unanswered attempt is dropped after 30 s. The offerer runs the session as responder,
  the answerer as initiator, in `known` mode as with code pairs. Through devices: `SIG {to, blob}` (lib/peer-proto.js;
  js/spaces/peer-sync.js hands it to `env.onSig(msg, fromKid)`, `conn.sig(to, blob)` sends one); a device with the switch on
  passes a `SIG` to the device it names if connected to it (never back to the sender, at most 60 a minute per sender).
  Server: `POST /v1/signal {room, blob}` → `202 {ok, id}`; `GET /v1/signal?rooms=<id,…≤ 4>&after=<cursor>&wait=<s ≤ 25>` →
  `{msgs: [{id, room, blob, at}], cursor}` (long poll); server tokens only (`403 signal_forbidden`; members: the role
  gate's 403), rooms per token; `{room, blob}` of the sealed shape (541–16,384 bytes) only (`400 signal_bad`), the same blob
  twice in 2 minutes `409 signal_replay`, `TRELLIS_SYNC_SIGNAL_RATE` posts a minute per token (default 30, `429
  signal_rate`), 120 reads a minute, 8 waiting reads (`429 signal_waiting`), 100 rooms per token (`429 signal_rooms`), 64
  blobs per room, 4,000 in all (`503 signal_full`); memory only, 2 minutes. `TRELLIS_SYNC_SIGNAL_ONLY=1` serves the relay
  (and the web app's files) and nothing else. The screen shows the state (`listening` through the server, `peers` with no
  server, `unsupported` when the server answers 404, `offline` / `denied`). Device meta: `p2p.auto`. Tests:
  app/test/p2p-rdv.test.js RDV-01…06, server/test/signal.test.js SG-01…08, app/test/p2p-signal.smoke.js P2PS-01 (two
  browsers reconnect through the server relay after a restart with no code exchange, an edit travels both ways, every
  request is `{room, blob}` or a read of rooms, a tampered and a replayed blob refused, a removed device cannot rendezvous)
  and P2PS-02 (three browsers, no server: A and C connect through B).
- **Local network** (step P7a; docs/P2P-MULTIUSER-PLAN.md "P7a status"; `js/spaces/p2p-lan.js` `TrellisP2PLan`, loaded on
  demand with the other direct-sync files; desktop/src-tauri/src/p2p_lan.rs). Off by default: the direct-sync screen's "On this
  network" switch (device meta `p2p.lan`; it runs only while the Labs switch `p2p.on` is on too) or "Pair a new device on this
  network"; shown only where the native commands exist (the desktop app; a mobile app once step P7b's Capacitor plugin
  `TrellisP2P` exists, same shapes, method names without the `p2p_` / `p2p_lan_` prefix). Native commands: `p2p_lan_start
  {inst, tag, ptag?}` → `{port}` (listener on a random port, mDNS service `_trellis-p2p._tcp`, instance and host
  `trellis-<inst>`, TXT `v=1`, `t=<tag>` and, when `ptag` is not empty, `p=<ptag>`; a second call re-announces),
  `p2p_lan_stop`, `p2p_discover` → `{peers: [{handle, inst, tag, ptag}], mdns}` (`mdns` false once the discovery thread
  ended), `p2p_connect {handle}` → `{conn}` (handles from discovery only; a handle keeps its first-seen address, later
  announcements of the same name only add candidates tried after it; port ≥ 1024), `p2p_accept` → `{conns}`, `p2p_send {conn, data:
  base64}` → `{queued}` (error `busy` past 1 MB queued), `p2p_recv {conn}` → `{data: base64, closed}`, `p2p_close {conn}`;
  event `p2p-lan`; every page load of the main window resets it all (lib.rs `on_page_load`). `inst` = 6 characters
  `[a-z2-7]`, `tag` / `ptag` = 8–64 lowercase hex, handles and connection ids 16 lowercase hex. Address rule (one rule for
  discovered addresses, dialling and inbound sources; p2p_lan.rs `Lan::addr_ok`): IPv4 private (10/8, 172.16/12,
  192.168/16) or link-local (169.254/16), IPv6 fc00::/7, or (owner decision, the plan's "P8 / S11 status" option b) an IPv4
  host address inside the subnet of one of this computer's own interfaces (interface address + netmask; loopback,
  point-to-point and VPN / overlay / virtual interfaces (p2p_lan.rs `is_virtual`: the point-to-point flag, or a name
  starting with `tailscale`, `wg`, `utun`, `tun`, `tap`, `zt`, `ppp`, `ipsec` … or containing `wireguard`, `wintun`,
  `openvpn`, `zerotier`, `vpn`, `virtual`, `vethernet` …), interfaces with a CGNAT 100.64/10 address and masks outside
  /8…/30 give none; the network, broadcast, loopback, multicast, CGNAT and 0.0.0.0 addresses never pass), read at each
  start and again when older than 30 s at a check. Keys, per epoch e this device
  holds (red team P2P-12: never from the group id, which the codes show): HKDF-SHA256(ikm = the group key K_g of e, salt =
  `"trellis lan keys v1\n" + gid`, info `"bind\n" + e` / `"tag\n" + e`, 32 bytes each). The tag = hex of the first 10 bytes
  of HMAC-SHA256(tag key of the newest epoch held, `"trellis-lan-tag-v1\n" + day + "\n" + inst + "\n" + kid`), day =
  floor(ms / 86,400,000), recomputed at each new day and each rotation; a discovered service is the active roster device
  whose tag, for today or yesterday under one of the 4 newest epochs held, matches (else unknown). Every LAN sync session
  passes `bind` (lib/peer-proto.js: mixed into the handshake keys after the psk): the dialler that of the epoch the tag
  matched, the responder that of its newest epoch. Inbound: the first frame must be a handshake `HS1`; mode `known` → a sync
  session (responder), `psk` → the pairing this device is showing (at most one, 10 minutes), anything else closes the
  connection; 10 s for any handshake. Outbound: a found device that is not connected is dialled (each at most every 15 s, a
  round every 4 s) at once by the device whose kid sorts first, at once by any device when its tag matched under an older
  epoch than this device's newest, and by the other device once it has stayed unconnected for 20 s; "Connect" dials at
  once; the dialler is the initiator. Pairing on the network: code kind 5 of `js/spaces/peer-rtc.js` (`[1][5] gid psk genesis
  kid`, nothing after; `answer()` returns `null` for it); while the code is shown the admin's device advertises `ptag` = hex
  of the first 10 bytes of HMAC-SHA256(psk, `"trellis-lan-pair-v1\n" + inst`), the new device searches for 30 s for the
  service with that pairing tag, then `pairOn` / `joinOn` of js/spaces/p2p-app.js (the WebRTC pairing exchange, unchanged)
  and a sync session on a new connection. A fresh page stops the native side before it starts (red team P2P-06); the Labs
  switch off stops it at once (P2P-09). The screen notes that the operating system may ask about accepting connections
  (`p2p.lanFirewall`). Tests: app/test/p2p-lan.test.js LAN-01…13, `cargo test --lib p2p_lan`.

#### Shared spaces: server

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

Review status (step S11 with P8; docs/P2P-MULTIUSER-PLAN.md "P8 / S11 status"): nothing in this chapter changed with step P7a;
the `bind` option and the deframer change of lib/peer-proto.js touch no space path (spaces use its signed HAVEs and sealed
snapshots only). A full red-team round of the space server, live channel and e2e paths is still open.

**Shared spaces** (docs/P2P-MULTIUSER-PLAN.md Feature 2; server part, steps S1 and S2: server/src/spaces.js,
server/src/space-authz.js, server/README.md "Shared spaces"). Off unless the server runs with `TRELLIS_SYNC_SPACES=1`;
off, `/v1/spaces` answers `404` and the app hides the feature. The client part (step S3: js/spaces/spaces.js, js/spaces/spaces-ui.js) is
described after the server's.
- **A space is a namespace.** `ns = sha256("space:" + spaceId)` (`spaceId`: 128 random bits, base64url, 22 characters), so
  `data.json`, attachments, blobs, the storage quota, the delta log (`delta.json`), node keys and the encrypted relay are
  per space through the ordinary code paths, and the snapshot, delta and envelope v1–v3 formats are the same as a
  personal library's. A configured token cannot name a space namespace (tokens cannot contain `:`), and space namespaces
  are never in the set of configured namespaces, so path secrets (calendar, MCP, broker, e-mail in, incoming webhooks),
  CalDAV and scheduled integrations never resolve to one.
- **Metadata**: `DATA_DIR/<ns>/space.json` (mode 0600): `{v: 1, id, name, createdAt, e2e, ownerId, keyEpoch,
  settingsAllow, members: {memberId: {name, role, nodes, signPub?, dhPub?, addedBy, addedAt, tokenId, removedAt?}},
  pending: {memberId: {…, inviteId, requestedAt}}, invites: {sha256(secret): {…}}, audit: [last 500]}`; `memberId` =
  `"m"` + 16 hex. `DATA_DIR/_spaces.json` indexes spaces by the creating server token's namespace.
- **Member tokens**: `tmem_` + 32 random bytes (base64url), one per member (a person's second device joins as another
  member), in `_secrets.json` as sha256 → `{kind: "member", ns, spaceId, memberId, device, createdAt}`. A token is
  accepted only while its member is listed in `space.json` with that `tokenId` and not removed. Roles: `owner` (one),
  `admin`, `editor`, `commenter`, `viewer`; `pending` = joined by an approve-mode invite, not approved yet.
- **Nodes**: each member registers its device's HLC node id for the space (`node` at create / join; the client uses a
  per-space node, S3). A node belongs to the first member that registers it, for ever (removed members' nodes stay
  reserved). A member's `POST /v1/delta` (`node`) and `PUT /v1/data?delta=<node>:…` must name one of its own nodes
  (`403 node_not_member`), so members cannot claim or bind each other's nodes (R6-01 across members); node keys bind as in
  "Node ownership". Viewers and commenters pull without ever becoming known nodes (R6-02) and cannot push.
- **Role gate** (`authorizeMember`: `spaces.authorize` + `space-authz.js decide`): runs in the server's `v1()` before any
  route for a member token; default deny (`403 {code: "space_forbidden"}`); the first `POLICY` entry matching the method
  and path names the lowest role allowed or `{deny: reason}`. The role is read from `space.json` on every request, and every
  write or delta request re-checks it under the namespace lock (`requestGuard`), so a removal or demotion also refuses
  requests already in flight (`403 member_removed`). Matrix (plan 2.3): viewer: `GET /v1/data`, delta pull, GET tasks /
  projects / areas / sections / pages / search / attachments; editor: `PUT /v1/data`, delta pushes and sealed batches, REST
  writes, attachment and blob `PUT` / `DELETE`; commenter: `POST /v1/spaces/:id/comments` (S4); admin: attachment orphan
  cleanup, publishing (S4); owner: delete the space; every member (viewer+): the live channel `GET` / `POST /v1/live` (S6;
  its `op` and `changed` messages need editor, checked by the route). Never for
  members: capture, `/v1/events`, `/v1/presence`, API / capture tokens, secret addresses, integrations, push, webhooks, plug-in
  fetch, fetch-ics, link previews, Unsplash. Every `/v1` route family must have a `POLICY` entry
  (server/test/space-authz.test.js SA-01 discovers families in the source; SA-02 checks every family × path × method ×
  role against the plan's matrix; SA-03 / SA-04 check that no path before the gate honours a member token).
- **Endpoints**: `POST /v1/spaces` (server token) `{name, node, memberName?, e2e?, signPub?, dhPub?}` → `{spaceId,
  memberId, token, role, name, e2e}`; `GET /v1/spaces` (server token: the spaces it created); `GET /v1/spaces/:id`
  (member); `DELETE /v1/spaces/:id` (owner). `e2e: true` needs the owner's public keys (step S8: "End-to-end encrypted
  spaces" below). Tests: server/test/spaces.test.js SP-01…10, server/test/space-authz.test.js SA-01…05.
- **Membership** (S2): `PATCH /v1/spaces/:id` (admin+: `name`, `settingsAllow`, never `syncedPlugins` / `workspaces`;
  default `contexts, tagMeta, tagOrder, tagColors, inboxSections`); invites `POST /v1/spaces/:id/invites` (admin+) `{role,
  mode: "approve" | "link", expiresIn, maxUses, keyWrap?}` → `{inviteId, secret, …}` (128-bit secret shown once, stored as
  its sha256 key in `invites`; lifetime ≤ `TRELLIS_SYNC_INVITE_MAX_TTL`, default 48 h; 1–100 uses; at most 100 kept),
  `GET` / `DELETE …/invites/:iid`; `POST /v1/join` (no token) `{spaceId, secret, name, node, signPub?, dhPub?}` →
  `{spaceId, name, memberId, token, role, status, keyWrap?}` (link: active, approve: pending), `{preview: true}` →
  `{spaceId, name, role, mode, expiresAt}` without using it; failures `404 invite_invalid` / `410 invite_expired |
  invite_used | invite_revoked` count per IP and per space (`TRELLIS_SYNC_JOIN_FAILURE_MAX` / `_SPACE_MAX`, then `429`
  even for a valid secret) and toward the failed-auth limit. Invite link (client, S3): `#join=<host>/<spaceId>.<secret>`
  (fragment only). `POST …/members/:mid` (admin+) `{approve: true}` | `{role}`; `DELETE …/members/:mid` (leave yourself,
  not the owner; remove: admins editors and below and pending, the owner anyone else); `POST …/transfer` (owner) `{to}`
  (the owner becomes an admin); `GET …/audit` (admin+, last 500). Grant rules: the owner grants admin, editor, commenter,
  viewer; admins grant editor, commenter, viewer only and cannot manage admins or the owner; nobody changes their own
  role; ownership moves only by transfer (the same rules as `lib/roster.js` for spaces). **Removal** writes `removedAt` to
  `space.json` first (the gate and the lock guard refuse the member's next and in-flight requests), then revokes the
  token, then drops the member's nodes from the delta log's known nodes (into `dropped`) and their node keys
  (`delta.dropNodes`, under the namespace lock); the nodes stay reserved in the space. Then the live channel (S6) closes
  the member's streams (`bye {reason: "removed" | "left"}`; deleting the space: `"deleted"`, `spaces.js memberDelete` /
  `destroy` → `live.closeMember` / `closeSpace`). Every membership event
  goes to `space.json` `audit` and `DATA_DIR/_audit.log` (event, actor and target member ids, role, a namespace prefix;
  never a secret). Tests: server/test/spaces-members.test.js SM-01…09.
- **Content rules of plain spaces** (S4, src/space-content.js): the gate decides who writes; these decide what an
  editor's write may hold, on every write path of a member's request (delta pushes, `PUT /v1/data`, REST; the rules travel
  on the request context from `spaces.authorize`): settings only in `settingsAllow` (`403 setting_not_allowed`; REST writes
  to `settings.areas` too); `createdBy` of a new record = the pusher's member id, never changed afterwards (`403
  created_by`), REST creates get the member's id; **clock ownership** (red team R8-01, R8-02): nothing a clock of another
  member names wins the merge or lands in the stored copy. Each record is checked against its *reference copy*: the
  stored copy or, for a record the server purged while its tombstone stands, the copy it held when it purged it. The
  space keeps a server-private memory for this (src/space-grave.js, never served): `DATA_DIR/<ns>/grave.json`, those
  copies (2,000 records / 4 MB, 90 days), and `seen.json`, a fingerprint (record, key, entry and the value it described)
  of every `_clk` entry the stored copy let go of: superseded by a newer write, collected (item and block tombstones) or
  purged (the most recent 50,000). A seen entry with the same value is the server's own: a device that has not caught up
  may carry it (an outdated copy it trashed or restored whole, a tombstone collected since). Any other pushed `_clk` entry
  (fields, items, blocks, order clocks, removal clocks) that is not the reference copy's must name one of the pusher's own
  nodes, except where the merge can settle it in the reference copy's favour: (1) not newer than its entry for that key;
  (2) a removal for an item it holds no entry for, older than its newest write; (3) on a purged record, a write up to the
  purge. The server then merges against the reference copy and checks the result again: every entry of the merged copy
  that is neither the reference copy's nor seen must be the pusher's. So an admitted entry only ever loses: an item stays (a removal of an item that has
  no per-item clock on the server, e.g. a record taken whole, created over REST or imported, must name the pusher's own
  node), a removed or absent item stays removed, and a purged record stays purged unless the pusher's own edit revives it,
  carrying only the server's own entries from before the purge (the server's values win where the device's are older).
  Values are bound to clocks: in a merged copy whose clocks and the reference copy's are current, a field or id-array item
  whose value differs must carry a new clock (equal clocks merge by operation time, so a copy could otherwise put its own
  value under another member's clock, or change a field without a clock); a reference copy without current clocks (REST
  edited it) is taken over only by a copy whose newest clock is the pusher's; a copy without current clocks cannot replace
  one with them and names only the pusher in `modifiedBy` (`403 modified_by`). A **purge** carries no body and no clock, so
  it is the request's: a purge of an id the server never held (no stored copy, tombstone or remembered copy) or whose last
  writer (the newest clock of the server's copy; none counts as another member) is not the pusher must come from a request
  that names one of the pusher's nodes (the delta request's `node`, a snapshot upload's `?delta=<node>:`; app.js `checkNode`
  binds it to the member, the node key to the device). Refusals are `403 forged_clock` and nothing is written. Lost or
  bounded memory only makes the rules stricter. crdt-converge CC-17 runs every space request under these rules (no honest
  request is refused); server/test/spaces-enforce.test.js SE-09…SE-13. No encrypted envelope or sealed batch (`403 encrypted_not_allowed`).
  End-to-end spaces are checked by the clients (S8, "End-to-end encrypted spaces" below). `GET /v1/spaces/:id` members carry `nodes`.
- **Comments** (S4): `POST /v1/spaces/:id/comments` (commenter+) `{coll: "tasks" | "projects" | "pages", id, op: "add" |
  "edit" | "delete", comment: {id?, text, parent?, bid?, start?, end?, quote?, resolved?}}`: the server changes the record's
  `comments` id array (the docs wave's model on pages, the Plane wave's on tasks) with `by` = the member: add, edit and
  delete only one's own (`403 own_comment`; admins and the owner delete any). When the record's clocks are current the
  write is stamped as the member's (an HLC above every clock of the record, on the member's first node; `crdt-fields`
  per-item entries), so it merges item by item with concurrent comments; the commenter's only write (it never pushes).
- **Publishing** (S4): `/v1/publish…` for a space's content is the space's admins and owner (a public link is a decision
  like an invite); editors and below are refused by the gate. Published items live in the space's namespace.
  The app (js/notes/docs-publish.js) publishes, updates, lists and unpublishes a space record's copy with the space's member token
  on the space's server, never with the personal server and token, and shows no Publish / Share control below admin. A
  publish or update with a server token (`POST`/`PUT /v1/publish`) is refused with `403 space_content` when the body's
  `workspaceId` is a space's ("sp…", the app sends the record's workspace) or when its `ref` names a live (not deleted)
  page or project that a space created with that same server token holds and the caller's own library does not (round-3
  audit fix; red-team R10-02 / R10-03: only the caller's own spaces are consulted, from an in-memory index of each space's
  record ids read again only after its data changed, so the answer never depends on other people's spaces and costs at
  most 50 stat calls). **The server check is best-effort; the app enforces.** A member who joined with an invite has no
  link to a server token, a ref shape the server does not map (`view:filter:…`, saved filters) is accepted, and a
  member can still retype space text into a personal page: no server can tell copied text apart. The app never builds a
  personal copy from a space's records: a saved-filter view (personal settings) publishes personal tasks only, is not
  published, updated or auto-updated while a space's workspace is open (no Share there), auto-update ignores changes of
  space records for a personal copy, and a copy with any row from another namespace is refused (red-team R10-01).
- **Names of members** (round-3 audit fix): `GET /v1/spaces/:id` lists removed members as `former: [{id, name, removedAt}]`
  (space.json keeps them with `removedAt`) and `GET /v1/spaces/:id/audit` returns `names: {memberId: name}` for current,
  pending and removed members, so items and audit entries of a removed member show a name ("Former member" when none is
  known). A join (active or pending) sends the live channel's `member` event, and `TrellisSpaces.memberName` reads the roster
  again at once for an id it does not know (at most every 3 s per space).
- **Workspace of a space** (server side of S3): every record the server merges or writes into a space's namespace (delta
  pushes, `PUT /v1/data`, REST, capture) gets `workspaceId = "sp" + spaceId` (src/service.js `nsWorkspace` / `claim`), so
  records created over REST or pushed with another workspace are the space's like the rest, and members' copies (which take
  that workspace on apply) stay byte-identical to the server's (no digest mismatch, no snapshot fallback).

- **Live channel** (step S6, src/live.js; server/README.md "Live channel of shared spaces"). On with spaces unless
  `TRELLIS_SYNC_LIVE=0` (then `/v1/live` is `404`). `GET /v1/live?tab=<[a-z0-9]{1,16}>` (member token, viewer+): a Server-Sent
  Events stream of the member's own space: `hello {me, tab, e2e, peers: [presence], cursors: [cursor], at}` (the others'
  last presence and cursor per tab, kept 30 s), `changed {by: memberId | null, at}` (the space's stored data changed: the
  same content-hash check as `/v1/events` (src/event-stream.js `watch`), `by` = the member whose request wrote it; or an
  editor's `changed` message, one per space per 250 ms), `presence {member, name, tab, view, rec: {coll, id} | null, on,
  at}`, `cursor {member, name, tab, rec, field: "notes" | "body" | "title", seg, a, h, at}` (block editor; a position is
  `{b: block id, n: occurrence, i: block ordinal, o: text offset, pre?: ≤ 16 characters before it}`, null = left the
  editor) or `{member, name, tab, rec, canvas: {x, y}, sel: [elementId ≤ 50], out?: true, at}` (whiteboard; `out`: the
  pointer is off the board, the selection still counts; step S9), `op {member, name, tab,
  rec, field, seg, block, base, q, ops ≤ 200, at}` (step S7: lib/live-text.js ops, each a Yjs update checked with the vendored
  `vendor/live-text.js` and rebuilt from it; `base` `[0-9a-z]{1,64}`; `q` the sender's message counter), `sync {member,
  name, tab, rec, field, seg, block, base, want: true, at}` (a request for a live session's state, to every other member) or
  `{…, to, toTab, nonce, part, parts ≤ 64, state ≤ 3,600 characters, at}` (one piece of an answer, delivered only to member
  `to`'s tab `toTab`), `member {member, event: "removed" | "left"
  | "role" | "approved" | "transfer", at}`, `chat {n, by, at}` and `notify {n, at}` (round "collab": a new chat operation, to
  every member; a notice, to its recipient only), `leave {member, tab, at}`, `bye {reason}` (then the stream ends), a `ping`
  event every 25 s (which also re-checks the membership). `POST /v1/live` (viewer+) `{kind: "presence" | "cursor" | "op" |
  "sync" | "changed", tab, …}` → `202 {ok, delivered}`; `op`, `sync` and `changed` need editor (`403 live_forbidden`,
  checked before the rest of the message). `op` and `sync` have their own budget, `TRELLIS_SYNC_LIVE_OP_RATE` per member
  token per second (default 30, a burst of twice that), next to the general one below. Ops are never stored. Each message is
  rebuilt from the known fields (anything else dropped; ids `[A-Za-z0-9_.:-]{1,80}`, block ids `[A-Za-z0-9_-]{1,40}`,
  integers bounded, coordinates finite, text without control or bidi characters), `member` / `name` come from
  `space.json`, and it reaches only the space's other members (never the sender's own member, never another space).
  Caps: ≤ 4 KB (`413 live_too_large`, also when streamed without a length), nesting ≤ 8 before parsing (`400
  live_bad_message`, also for malformed messages), `TRELLIS_SYNC_LIVE_RATE` per member token per second with a burst of
  twice that (default 20; `429 live_rate` with `retryAfterMs`; malformed messages count), 4 streams per member (`429
  live_streams`), 64 per space and `TRELLIS_SYNC_LIVE_MAX_SUBS` per process (default 200; `503`); a subscriber with more
  than 64 KB unread misses ephemeral messages and is closed past 256 KB. A member's `POST /v1/live` counts toward this rate
  instead of the per-IP and per-token request limits. End-to-end spaces relay `changed`, `member` and `sealed` only (step
  S8: every other kind is sealed by the members; `403 live_e2e` for a plain one there). Nothing is written to `DATA_DIR`; one process only (several processes need a shared bus, out of
  scope). Tests: server/test/live.test.js LV-01…08.

#### Shared spaces on the device

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**Shared spaces on the device** (step S3: js/spaces/spaces.js, loaded with the page; js/spaces/spaces-ui.js, loaded on demand). Off
until this device joins or creates a space: with none, every hook returns at once and no behaviour changes.
- **A space is a workspace.** Its id is `"sp" + spaceId` on every member's device, so records keep that `workspaceId` on the
  space's server and in every copy (op-log patches and their hashes are valid everywhere). The entry in
  `settings.workspaces` (synced among the person's own devices) carries `space: {host, spaceId}`; what makes the space
  usable on a device is device-local: device meta `spaces` = `{on, exportSpaces?, list: {wsId: {host, spaceId, name,
  memberId, role, status: "active" | "pending" | "removed" | "unavailable", node, members: [{id, name, role, nodes}],
  pending?, lastSyncAt, lastError, lastMode}}}` and the member token in `TrellisVault` `"space:<wsId>"` (never
  localStorage). Another device of the same person sees the workspace entry and joins with its own invite (its own member).
- **Join flow.** `#join=<host>/<spaceId>.<secret>` (host: `name[:port]` for https, or `http://` for this machine only) is
  read when the page opens or the hash changes (from the event's URL: the router may already have replaced an unknown
  `#route`) and removed from the address at once. The join screen first calls `POST /v1/join {preview: true}` and shows the
  space's name, the server host and the role; joining makes a new HLC node for the space (`ws:<id>:hlcNode`,
  `TrellisCrdt.wsNode`) and sends it with the member's name; the token goes into the vault, the workspace entry is added.
  A pending member (approve-mode invite) asks `GET /v1/spaces/:id` every 15 s until approved. Joining again after a removal
  takes a new node (the old one stays reserved in the space). Creating a space uses the device's own self-hosted server and
  token (Settings → Sync).
- **Per-workspace delta** (js/sync/crdt.js, js/sync/sync-delta.js). A record of a space workspace is stamped with that space's own
  HLC clock and node and logged in an entry with `ws: <wsId>` and the space's own sequence (`ws:<id>:oplogSeq`; truncation
  `ws:<id>:oplogTrunc`, undescribed writes `ws:<id>:deltaSnap`); one change set touching several spaces logs one entry per
  space. `oplog.mark(ws)` / `compact(mark, ws)` see only that space's entries (no `ws`: the personal ones), so no sync ever
  acknowledges another's entries. `TrellisDeltaSync.create({ws, …})` keeps its vector, node key and settings bookkeeping
  under `ws:<id>:` and works on the records whose `workspaceId` is ws; one engine per space plus the personal engine (which
  gets `keep` = not a space record and only entries without `ws`). A space syncs records only (no settings), 1.5 s after a
  local change to it, every 30 s while the page is visible and from Settings; its snapshot exchange covers its records only
  (`PUT /v1/data?delta=<space node>:<seq>`), and a purge of a space record is a tombstone of the space
  (`ws:<id>:tombstones`), never of the personal library.
- **Isolation guards.** Personal snapshots (every provider, file sync) leave out space records and areas (Store
  `snapshotHook("shape")`, priority 20); records applied from a space get its workspace whatever they carry, records applied
  from the personal sync lose a space workspace, and an apply that names a record of the other side changes nothing (id
  collision); a local write cannot move an existing record across a space boundary (it keeps its workspace); in a space,
  `createdBy` of a new task or page is the member id and never changes, `modifiedBy` is the member id; exports and backups
  (JSON, CSV, the io-extra formats and automatic backups) leave space records out unless "Include shared spaces in exports
  and backups" is on (`spaces.exportSpaces`); no setting (so no `syncedPlugins`) is taken from a space.
- **Render guards.** Member content goes through the same sanitisers as any note (marked + DOMPurify `MD_PURIFY`,
  `mdAuthorClean`, js/security/sanitizer.js, `TrellisSafe.cleanData` at the Store seam); in a space workspace, remote images in
  rendered notes are held as "load image" buttons (`TrellisSpaces.holdImages()`, js/security/client-hardening.js).
- **Viewer and commenter modes** (S4). A member below editor (viewer, commenter, pending, removed) never writes the space:
  its local writes to the space's records are put back as they were (the screen's copy too) with a toast, a new record made
  in the space stays in Personal, and a commenter's change to `comments` only becomes requests to the comments endpoint
  (then the space is read again); its sync only reads (`GET /v1/data` with `If-None-Match`, taken as it is; its own
  entries for the space are dropped), so no refused push can stop it. On screen: a banner at the top of the open space
  names the space and the role and, below editor, why editing is off (body class `sp-ro` / `sp-co`; editing controls in the
  view and the detail panel are inert, the quick-add box is disabled with the reason as its title; comment controls stay
  live for commenters). Attribution: `createdBy` / "Last edited by" (js/objects/objects.js) and page comment authors
  (js/notes/docs-comments.js) show member names; "Last edited by" in a space is the member whose node wrote the record's newest
  clock (`TrellisSpaces.lastEditor`).
- **States, not errors.** `403 space_forbidden` → the role is read again (`GET /v1/spaces/:id`); `403 member_removed` or
  `401` → status `removed` (the engine stops; the copy stays, read-only; "Remove from this device" deletes it); `404` on
  `/v1/spaces/:id` without a code → `unavailable`; `sync(wsId)` resolves `{state}` for these instead of throwing.
- **Live channel** (step S6: js/spaces/live.js, `TrellisLive`, loaded on demand by `TrellisSpaces.loadLive()` once this device is an
  active member of a space; never loaded otherwise, so personal use and devices without spaces load nothing). One stream
  per active space (`TrellisSpaces.T.engines`' spaces; at most 3 per server host, the open workspace's first, since
  browsers allow six HTTP/1.1 connections per host; the rest keep the 30 s poll), read with fetch so the member token
  stays in a header (`TrellisSpaces.authFetch`). `changed` from another member runs `TrellisSpaces.sync(wsId)` after
  100–300 ms (coalesced; once more when a sync was running); `member` and `bye` read the space again (`refresh`: a removal
  becomes the `removed` state and the stream stops); a `404` (server without `/v1/live`) turns the space's stream off for
  10 minutes and the periodic sync carries on; other failures retry after 2 s doubling to 60 s (401 / 403: 5 min). Sent
  only while the space's stream is up: presence `{view, rec}` for the open workspace (`openWs()`) when it is a space (the
  drawer's task, else the `page-` / `taskpage-` record), on change and every 20 s while visible, `{on: false}` when hidden,
  on leaving the workspace and on `pagehide` (keepalive); the caret and selection of the block editor holding the focus
  (the drawer's notes, a page or task-page segment `.afp-seg[data-afp-doc][data-afp-i]`), at most every 50 ms, trailing,
  `{a: null, h: null}` on leaving it; on a board of the space (step S9, js/spaces/live-board.js, loaded by js/spaces/live.js only once a
  board of a page in a space is open) `{kind: "cursor", rec: {coll: "pages", id}, canvas: {x, y}, sel, out?}`: the pointer
  in board (world) coordinates, worked out again from its last screen point whenever this device pans or zooms (so it
  stays on the same spot of the board for everyone), the selected element ids (≤ 50, sorted), `out: true` while the
  pointer is off the board (a lifted finger or pen, the window left), one `{sel: [], out: true}` when the board closes;
  at most one message per 60 ms (trailing, deduplicated) and again every 10 s while the board stays open and the tab
  visible (a hidden tab sends none). In an e2e
  space it is sealed like every live message (nothing of it in the clear). No setting hides one's presence (none exists
  in the app); nothing of it animates, so reduced motion needs no case. On screen, for the open workspace only: avatars (initials of the member's name, `TrellisSpaces.memberName`
  first; colour from a fixed palette by member id) of the members on the same record, or on the same view when none is
  open, at the top of the drawer or the view (`.live-peers`); the others' carets with their name and their selections in
  a fixed overlay (`.live-layer`, `.live-caret`, `.live-sel`, `.live-name`), and on a board, clipped to it (`.lvb-clip`),
  their pointers with their names and a dashed outline around each element they selected (`.live-ptr`, `.live-esel`), a
  pointer outside the visible part of the board as a disc with the member's initials at the board's edge, on the line
  from the centre towards it (`.lvb-edge`); a board cursor goes after 15 s without news (`TrellisLive.board.STALE_MS`),
  besides the rules below. A position is resolved by its block id (`"b" + ^id`,
  else `"h" +` a hash of the block's own text; `n` picks among equal ones); a block whose text changed since is taken by
  its ordinal and the point placed after `pre` (nearest occurrence) or at the offset (`.live-approx`); a block that is
  gone drops the caret; so do 30 s without news, the member's presence moving to another record, and `leave`. Names and
  context text are set with `textContent` after control and bidi characters are removed; ids are checked and
  `CSS.escape`d. `TrellisLive = {state(wsId), peers(wsId), cursors(wsId), posOf(ed, node, offset), resolve(ed, pos),
  blocks(ed), send(wsId, msg), onOp(fn), onSync(fn), onHello(fn), e2e(wsId), isLive(wsId), blockOf, textNodes, ctxOf, edOf,
  editorsFor, here, tick, presenceTick, render, TAB, T, test}`; `TrellisSpaces.test.noLive = true` keeps it from loading
  (app/test/spaces.smoke.js). With it load lib/yjs.js, lib/live-text.js and js/spaces/live-edit.js (step S7, live co-editing: see "Open
  editors"; op batches at most every 50 ms, inserts of at most 256 characters and deletes of at most 64 ranges per op so a
  message stays under 4 KB in any script, retried until taken; after a `429` op and sync messages hold 1 s on their own,
  apart from presence and cursors). Tests: app/test/live.smoke.js LIVE-01…04 (three browsers against the real server:
  avatars and carets within 500 ms, positions that survive an edit, an edit reaching the others through `changed`,
  removal closing the stream, board pointers, a server without the channel); app/test/edgeless-live.smoke.js ELV-01/02
  (two browsers on a board of an e2e space: the pointer at the right board point after the sender pans and zooms and
  after the viewer does, the selection outline, the edge disc, under 20 messages a second, gone on leaving, every post
  sealed with no coordinate, element id, page id or name in it, no cursor kept by the server; a hidden tab's pointer gone
  for good past the heartbeat, and gone once stale when a tab dies silently); app/test/live-edit.smoke.js LE-01…04 (three
  browsers typing in one paragraph at once, start and end of one paragraph, a late joiner, two sessions for one block);
  app/test/live-text.test.js LVT-01…18.
- **Members screens** (Settings → Sync → Shared spaces (Labs), lazy): create, join by pasting a link, invite (role the
  member may grant, expiry 1 h…7 d, uses, approve or link mode; the link is shown once with Copy), let in pending members,
  change roles, remove (second click confirms), leave, transfer ownership (owner; second click), the audit log (admin+),
  remove a removed space from the device. API: `TrellisSpaces = {active, any, list, get, isSpaceWs, isSpaceRec, wsIdOf,
  parseJoin, preview, join, create, sync, syncAll, refresh, api, forget, forExport, memberName, lastEditor, roleOf,
  canEdit, holdImages, loadUI, loadLive, registerLive, authFetch, live, openWs, test}`.
- Tests: app/test/crdt-converge.test.js CC-17 (two people × two devices, personal plus space, hostile servers placing
  records across; converge, no leakage either way), app/test/spaces.smoke.js SPS-01…05 (two browsers: create, invite,
  join through the link, both edit and converge, isolation, exports; approve-mode join with polling; removal while
  connected; three browsers: owner, editor, viewer, the viewer read-only on screen and refused when it writes directly; a
  commenter's comments through the endpoint), server/test/spaces-enforce.test.js SE-01…08 (every write path of a viewer,
  a commenter's title edit, forged clocks, createdBy, the settings allow-list, publishing, encrypted data, concurrent
  comments).

#### Collaboration in shared spaces

**Page shares, guests and project roles** (round 10, package "collab"; server/src/space-share.js, js/spaces/share-ui.js;
FULL-APPFLOWY 128/129, FULL-AFFINE 172, FULL-PLANE gaps 2 and 9). Plain spaces only (an end-to-end encrypted space answers
409 `encrypted`: the server cannot read its pages). space.json `shares` `{pageId: {memberId: "view" | "comment" | "edit"}}` and
`projectRoles` `{projectId: {memberId: "viewer" | "commenter" | "editor"}}`, set by admins and the owner (`POST
/v1/spaces/:id/shares {page, member, level | null}`, `POST …/project-roles {project, member, role | null}`; GET both); a
member's view (`GET /v1/spaces/:id`) carries `myProjects` `{projectId: role}` and `mySharedCount` (admins: `shares`,
`projectRoles`). The member role **guest** (invited like any role, plain spaces only; `POST …/invites {role: "guest", share:
{page, level}}` also shares one page with whoever joins) reaches nothing but `GET /v1/spaces/:id` (its own entry only, no
member list), `GET …/shared` (its pages: `{pages: [{id, title, level, at}]}`), `GET …/shared/:pid` (`{page: {id, title, body,
comments, updatedAt}, level, names}`), `PUT …/shared/:pid {title?, body?, base}` (edit level; 409 `page_changed` with the
current page when `base` ≠ its updatedAt), comments on its pages and leaving (src/space-authz.js `GUEST`). Effective rank on
a record: the space role, replaced by the project role of the record's project (a task's or page's `projectId`, a project's
own id), raised by a page share; the server checks it on every write path (403 `scope_forbidden`: delta, PUT /v1/data and
REST after the merge, comments, live `op`/`sync`, the shared-page PUT); synced settings need the space's editor role. A
viewer or commenter with an editor grant pushes (its sync is no longer pull-only). Reads are narrowed only by restricted
projects (below). The device: a guest's space is no workspace (no sync, no live channel, no chat); `TrellisSpaces.recRank(wsId, coll, rec)` drives
roleGuard and the read-only editors per record; "Shared with me" (route `shared`, Extras) lists every space's shared pages
and opens them in a dialog (rendered by lib/doc-render.js; comment box at comment level; title and Markdown editor at edit
level); the page Share dialog's "People with access" box (`[data-dxp-people]`) manages a page's shares and makes guest invite
links; Members → "Project roles…" sets project roles.

**Restricted projects** (deferred-items wave, package "d-collab": the read side of project roles; server/src/space-share.js
`viewOf` / `hiddenKeys`, docs/SECURITY-MODEL.md 5b‴; wave G: when a hidden record is on screen, `hideRecords` closes and empties the
drawer and redraws at once instead of on the next frame). A project is **hidden** from a member when its project role is `"none"`
(no access: `POST …/project-roles {project, member, role: "none"}`), or when the project is **restricted** (space.json
`restricted: {projectId: true}`, `POST …/project-roles {project, restricted: true | false}`, admins and the owner; `GET
…/project-roles` → `{projectRoles, restricted}`) and the member holds no role on it. Default: nothing restricted, nobody at
`"none"`, so members read the whole space as before. Admins and the owner see everything (they cannot be given `"none"`);
guests are unaffected (they reach their shares only). A hidden project hides its tasks and pages (`projectId`; a page shared
with the member stays), the subtasks of hidden tasks (relation `parenttask`, transitively, whatever their own project) and the
child pages of hidden pages (`parentId`); effective rank -1 on all of them. The member's **view** (src/spaces.js authorize puts it
on the request context) filters every read path: `GET /v1/data` (marked `scoped: true`; its ETag carries the view's signature,
so a change of access is a change of copy), REST reads and search (404 for one record), REST writes and comments (404, the
record does not exist for it; a write works on the library without the hidden records), delta pulls (no op of a hidden record;
an op that may have moved one out of sight, one setting `projectId` / `relations` / `parentId` or a whole record over an
earlier version, names it in the answer's **`hide: [{coll, id}]`** with the hidden records below it; a visible record such an op
touched comes back whole in `wanted` with the visible records below it; no `digest`; the epoch it is told is derived from the
log's and the view's signature, so a change of its access sends its devices to the snapshot exchange), delta pushes and
`PUT /v1/data` (records whose stored copy is hidden, new records landing hidden and tombstones of hidden records are taken
out unmerged and named in `hide`; moving a visible task into a hidden project is refused like a missing project),
attachments named only by hidden records (404 for GET, PUT, DELETE), the chat (a message's `ref` to a hidden item is left
out), notices (not delivered to a member who may not see the item; its inbox leaves such notices out), the live channel
(presence, cursor, op and sync naming a hidden record reach only members who may see it, also in a stream's hello; a role or
restriction change sends `member {event: "access"}` and the devices sync at once). The device drops hidden records with
`TrellisSpaces.hideRecords(wsId, [{coll, id}])` (spaces.js): a remote apply with no op-log entry and no tombstone (so nothing is
pushed and the record comes back whole if access returns); called for a delta answer's `hide` (sync-delta.js applyAnswer
`env.hide`, which also skips those records in the answer and drops them from the records to push or fetch), a snapshot
exchange's `hide` (snapshotX) and, for members that only read (pullOnly), for every record a `scoped` copy leaves out.
Members → "Project roles…" offers "No access (hidden)" per member and a "Restricted" checkbox per project. End-to-end
encrypted spaces keep refusing project roles and restrictions (409 `encrypted`): the server cannot filter sealed data. Tests:
server/test/space-restricted.test.js RP-01…07, app/test/restricted-projects.smoke.js DCOL-01.

**Collaboration finer than a whole workspace** (round "collab": js/spaces/collab.js `TrellisCollab`, loaded on demand by
`TrellisSpaces.loadCollab()` (`lzJS("spaces/collab")`) once this device is an active member of a space or when a project is
shared; server/src/space-collab.js). Personal use loads none of it; until it loads, the start-up delegators
`TrellisSpaces.membersOf / isMe / mentionNames / personLabel / personValue` answer as for no space.
- **Share a project** (Todoist 56, MS To Do 21; ACT `sp-share`: the project menu's "Share this project…", the command
  palette on a personal project's page). The dialog lists the spaces this member may edit (editor and up) and "A new shared
  space" on the device's sync server (`TrellisSpaces.create`, then the invite screen). Confirming copies the project, its
  sub-projects and their live tasks into the space as **new records** (new ids; `workspaceId` the space's; area dropped;
  relations, sub-task links and parent ids remapped inside the copy; comments kept; clocks, `ext`, attribution, trash marks,
  reactions and reminder bookkeeping left behind, and (security review v80) the Inbox mark `inbox`, `pubView` and attachments'
  `deviceName` and Dropbox location `dbx` / `blob` / `blobEnc`; a fresh "created" activity entry), stamped by the space's own clock and
  node like anything made there, then `trashProject(pid, true)` moves the personal originals to Trash (restorable; "Keep my
  personal project too" skips it) and the space's copy opens. The Inbox project (or a tree holding it) is refused with a message
  (`spc.inboxNo`); when the originals went to Trash, their personal publications (views and forms, this device's and the
  server's list) are unpublished, and the notice says what happened (moved, or a copy shared; `spc.unpub`; COLL-07). **Why a copy:** a record never changes workspace in place, so the
  guard that refuses a move into or out of a space (js/spaces/spaces.js, js/projects/workspaces.js `sp.noMove`) stays for
  every other path; the personal library's sync, op log and tombstones never see a space id and the space's never see a
  personal one; each side keeps its own history (the personal one in the trashed originals, the space's from the share on).
  A project made less than 30 s after its last synced version can come back from Trash on the next personal sync
  ("Deletes" in Per-field clocks), as for any trash. Text the copy carries sends no mention notices.
  **Per-project members and per-doc collaborators** (Plane 121, AFFiNE 172) stay out of scope (no per-record ACLs, plan
  "Feature 2"): sharing one project into a space of its own is the supported way to give a set of people one project.
- **Assignees** (Todoist 10 / 56, MS To Do 11). A task of a space keeps `assignee` (the name, shown wherever assignees show:
  rows, board cards, filters) and `assigneeId` (the member id, a plain synced field). A local `Store.intercept` keeps them
  together: a changed `assigneeId` of a member sets the name; a changed name that exactly one member has (case-insensitive)
  sets that member's id, any other text drops `assigneeId` (a free-text person, as before). The drawer's "Member" section
  (DRAWER_SECTIONS) offers the members ("Assign to me", "Discuss in chat"); rows show the member's initials (ROW_META
  `.spc-asg-chip`, the name in its label); quick add's `+Full Name` finds members whose names have spaces (QA_LAYERS).
  "Assigned to me" (js/integrations/microsoft-planner.js) also lists tasks whose `assigneeId` is this device's member in any
  space (`TrellisSpaces.isMe`), across workspaces (`wsAllScope`; opening one switches to its workspace), and counts them.
- **Person property** (AppFlowy 108, js/projects/database.js). In a space, a typed or picked name that exactly one member has
  is stored as the member id (`setV` → `TrellisSpaces.personValue`) and shown by the member's current name
  (`personLabel`: text, cells, editors, grouping; `.afd-member`); the open space's members head the suggestions; any other
  name stays text.
- **@mentions** (AppFlowy 32, AFFiNE 31). The open space's other members are offered after "@" in page and task-page
  editors (`AFE.registerAt`, before the dates, with each member's role), task notes, task and page comments and the chat (`TrellisSpaces.mentionNames`).
  Picking a member in an editor inserts the text "@Name" and a hard space at the caret (the space typed before "@" stays);
  every "@Name" of a member in an open editor of a space record is drawn as a chip through the CSS Custom Highlight API
  (highlight `spc-mention`, no DOM change, so live co-editing and the per-block merge see the same text; round 10).
  A local write to a space record whose title, notes, body or a comment gains "@Name" of a member (longest names first, whole
  words) sends that member a notice 2.5 s after the typing stops (`TrellisCollab.test.mentionMs`), one per field kind:
  `POST /v1/spaces/:id/notify {to, kind: "mention", coll, id, where, excerpt}`; in an end-to-end space a sealed box
  `{to, sealed}`. Commenters' comments count (their write goes through the comments endpoint). Notices are read with
  `GET …/inbox?since=n` (device meta `ws:<id>:collab` `{inbox, read, push}`) when the live channel says `notify` and every 60 s,
  and become "trellis:notify" events (`{kind: "mention", forMe: true, taskId | pageId | route, title, text, by}`) that the
  Notifications inbox (js/plane/work-items.js) files once per notice; a notice on screen; a system notification when the page
  is hidden (`sysNotify`: the app lock hides the text). A missing item is synced first.
- **Push to members.** A device with Web Push on registers its subscription with each space whose server key it was made
  with (`POST …/push {subscription, private, labels}`; `private` while the app lock is set, again when that changes or daily).
  The server pushes a notice's excerpt with the sender's name, or only generic words (`labels.private`) for a private device
  and always in an end-to-end space.
- **Chat** (Anytype 100; route `space-chat`, NAV_EXTRA "Chat" with the unread count). One chat per space: messages (≤ 4,000
  characters), replies, reactions (six emoji), @mentions (a notice to the member), a link to an item of the space ("Discuss in
  chat" in the drawer; the chip opens it), edit own, delete own (admins and the owner delete any), unread counts per space
  (device meta), and per space on this device "Notify me": every message (a notice on screen, a system notification when
  hidden), mentions only (the default) or nothing (mention notices from the chat are dropped too; device meta
  `ws:<id>:collab.ntf`). Viewers read and see why they cannot post; commenters and up post. Operations are an append-only log on the
  server (`GET`/`POST …/chat`), folded on each device (an edit or reaction counts only from the message's author / the
  reacting member; a deletion from the author or an admin). Everything other members wrote is escaped first (`esc()`); round
  10 (FULL-ANYTYPE gap 7) then renders a small Markdown on the escaped text (`textHTML`: ``` blocks, `code`, **bold**,
  *italic*, ~~strike~~, `[label](https://…)` and bare http(s) links with `target="_blank" rel="noopener noreferrer nofollow"`,
  "- " bullets, "> " quotes; no tag ever comes from the text). Attachments (round 10, plain spaces, editors and up: the
  attachment store's rule): the composer's file input uploads up to 4 files (≤ 25 MB each) to `PUT
  /v1/attachments/chat/<msgid>-<name>` first, then the `msg` carries `files: [{p, name, size, type}]` (the server checks the
  shape; a message may have files and no text); members see chips (images also as a thumbnail from a blob URL) and
  download with their token (ACT `spc-file`); the orphan sweep keeps files the chat names. End-to-end spaces (wave G,
  FULL-ANYTYPE 100 / 102): each file is sealed first (js/spaces/spaces-e2e.js `sealFile(bytes, p)` → `{body, ep, h}`:
  AES-256-GCM under `HKDF(K_s[ep], "trellis-chat-file-v1")`, AAD `["trellis-chat-file", 1, ch, ep, p]`, body `TRF1` ‖ IV ‖
  ciphertext, `h` = SHA-256 hex of the body) and uploaded to an opaque `chat/<32 hex>.bin`; the file entry in the sealed box
  adds `enc: {ep, h}`, and the sealed POST names the paths in clear (`{sealed, files: [p…]}`, stored as `att`) for the orphan
  sweep. `TrellisCollab.fileBlob(wsId, p)` fetches a file (thumbnails, `spc-file`): in an e2e space it checks the hash,
  opens it (`openFile`, `file_tampered` otherwise) and types the Blob as the message says; an unsealed file is refused there.
- **End-to-end spaces.** Chat operations and notices are sealed boxes (js/spaces/spaces-e2e.js `sealBox` / `openBox`:
  `{format: "trellis-space-box", v: 1, k: "chat" | "note", ch, epoch, kid, ctr, iv, data, sig}`, AES-GCM under
  `HKDF(K_s, "trellis-chat-v1" | "trellis-note-v1")`, signed by the device key; opened only from an active roster member with
  the commenter role or above whose signature verifies and whose member id matches the roster's and the server's). AAD
  version 2 (security review v80): `["trellis-space-box", 2, k, ch, epoch, kid, ctr, iv, to]`, `to` = the notice's one
  recipient (a notice to several members is one box each) or `"*"` for chat; `openBox(entry, k, seen)` refuses a counter seen
  before from that kid or more than 10 minutes below its newest (chat: per session; notices: device meta `boxSeen` in the
  space's collab state). Boxes under the old AAD (v1, no recipient) still open with `legacy: true`; the chat folds them only
  as new messages, never as edits, deletes or reactions (COLL-06b). The wire format is unchanged. The
  server learns who wrote to the chat or mentioned whom and when (as with addressed sealed live messages), never the text,
  the item or the excerpt; its push to such a member is generic.
- **Server** (server/src/space-collab.js, behind the default-deny gate, src/space-authz.js): `GET chat` viewer+, `POST chat`
  commenter+ (`msg` with a unique id, `edit` own `403 own_message`, `del` own or admin+, `react` one emoji), `POST notify`
  commenter+ (1–20 active members other than the sender, `404 not_member`), `GET inbox` viewer+ (own notices only),
  `GET/POST/DELETE push` viewer+ (own subscriptions, https push services only). End-to-end spaces: sealed boxes of the
  member's own kid only (`400 e2e_sealed`, `403 roster_signer`, `409 e2e_epoch`); plain spaces refuse them (`400 e2e_only`).
  Re-checked under the lock (a removal refuses requests in flight). Limits: `TRELLIS_SYNC_CHAT_RATE` (30) chat operations and
  `TRELLIS_SYNC_NOTIFY_RATE` (60) notices (each recipient counts) per member token per minute (`429 collab_rate`); chat.json
  keeps the last 5,000 operations, inbox.json 4,000 notices (300 per member), push.json 4 devices per member. The live
  channel announces `chat {n, by, at}` to every member and `notify {n, at}` to the recipient only.
- Tests: server/test/space-collab.test.js COL-01…06 (every route × role, chat rules, notices, e2e boxes, rate limits, push
  with private previews), server/test/space-authz.test.js (the expectation table), app/test/collab.smoke.js COLL-01…06.

#### End-to-end encrypted spaces

*From the old contract, "Workspaces and organisation extras (org-extra.js)":*

**End-to-end encrypted spaces** (step S8; docs/P2P-MULTIUSER-PLAN.md 2.4; server/src/space-e2e.js, app/js/spaces/spaces-e2e.js
loaded on demand with lib/roster.js and js/spaces/identity.js; the members screens offer it as "End-to-end encrypted" when a
space is created, off by default). A space created with `e2e: true` stays one; a plain space can be turned into one by
its owner (WS4 G9, "Spaces and people" below), never back; personal libraries are unchanged. The server stores, relays and checks the shape of what members send, and never reads records, comments or
live messages. Attribution among editors is advisory (see below).
- **Keys.** `K_s`: 32 random bytes per epoch, made by the creator (epoch 1) and by whoever rotates. A device holds `K_s`
  only as wraps to its own ECDH key (js/spaces/identity.js `wrapFor`, AAD = JSON `["trellis-space-key", spaceId, epoch, kid]`)
  that an admin signed in the roster: the genesis carries the creator's own wrap (`genesis.wrap`, added to lib/roster.js
  for this step), `add.wrap` the current epoch's, `rotate.wraps` the new one's for every remaining member. `GET
  /v1/spaces/:id/keys/mine` → `{kid, epoch, wraps: {epoch: wrap}}` is read from the stored roster; a wrap the verified
  roster does not hold for this kid is never opened (a server can wrap a key of its own to anyone's public key; it cannot
  sign). Raw `K_s` stays in memory; the channel keys in the Keyring are non-extractable. Derived keys: live messages
  `HKDF(K_s, "trellis-live-v1")`, comment ops `HKDF(K_s, "trellis-comment-v1")`, join proofs `HKDF(K_s, "trellis-join-v2")`.
- **Roster.** lib/roster.js kind `space`, channel `space:<spaceId>`, pinned on every device to its genesis id (the creator
  makes it; a joiner reads it from the invite link): a server cannot present another roster or add anyone. `GET
  /v1/spaces/:id/roster` → `{genesis, ops, epoch, heads}`; `POST …/roster {ops: [1-16]}` (viewer+; the roster's own
  rules decide): each op signed by the poster's own kid (`403 roster_signer`), verified with vendor/roster.js, and stored
  only if the roster applies it without ignoring an op it applied before (`403 roster_refused`, `409 roster_parents` /
  `roster_conflict` / `roster_genesis`); the genesis only by the owner. Red team R17-03: space.json `keyEpoch` follows the
  built roster's epoch. Red team R15-01/03: an op refused when added keeps
  its reason (`reason`: `bad_signature` → `403 roster_refused`, `roster_full` → `409 roster_full`, `signer_budget` →
  `429 roster_budget`, `fenced` → `409 roster_conflict`, `wrong_genesis` → `409 roster_genesis`); an op whose signer the
  roster does not hold → `403 roster_refused`; a member posts at most 200 ops a day if admin, 24 otherwise (server clock,
  roster.json `rate {kid: [day, count]}`; `429 roster_budget`), the owner's remove, rotate and checkpoint never counted;
  `heads` are the applied ops'; a checkpoint the roster takes prunes roster.json to the genesis, the checkpoint and what
  follows it (body limit 1 MB for a checkpoint). Red team R16-08: the daily budget is checked on the cached roster state
  before any signature is verified, the stored roster's instance is kept per space (a POST verifies only its new ops), and
  a member's refused roster POSTs are limited to 20 a minute (`429 roster_rate`). R16-07: a checkpoint is taken (and the
  roster pruned) only once every active member's device has stated the roster protocol that knows checkpoints (`rv` ≥ 2
  in its HAVE in `POST /v1/delta`, kept as the member's `rv` in space.json): `409 roster_old_clients {members, until}`
  before. Red team R17-01: `rv` is a signed field of the HAVE (lib/peer-proto.js `signHave`, optional); the server takes it
  only from a HAVE whose signature by the member's own key verifies (vendor/peer-proto.js) and only upward (a lower or
  unsigned `rv` changes nothing; a device from before R17 that appends `rv` unsigned syncs as before and its HAVE is still
  read by the others, without it). The gate holds for 14 days from the first checkpoint it refused (space.json `cpAsk`,
  `until` = cpAsk + 14 days); past it the owner's checkpoint is taken (audit `roster.checkpoint {notice}`), and `cpAsk` is
  cleared once a checkpoint is taken or the gate is found clear. Trade-off: a device left on a release before R16 for more
  than that sees the space as its genesis alone once the owner checkpoints (R16-07's harm), but no member can hold the
  roster's compaction for longer than the notice; a device shows "update the app" (`flags.update`, `e2eUpdate`) while the served
  roster holds an operation of a type it does not know. R16-01: a device keeps what it has seen of the roster (e2e meta
  `rosterSeen {root, n, owner, ap}`: `ap` the applied ops' 16-hex prefixes) and refuses a served roster that leaves out an
  op it saw applied or goes back to an earlier root (`roster_rollback`), or whose new root checkpoint it cannot verify from
  history unless that checkpoint is signed by the owner it knew or its owner chain has that owner hand over, naming the
  root it knew as `prev` when it is the next one (`roster_checkpoint`). Clients read up to `MAX_OPS + RESERVE` ops; the owner's device
  checkpoints (`checkpoint()`, or `maintain()` once the roster holds 1,000 ops or a member nears its limit). space.json follows: `add` lets a pending member in
  (or sets the role of one who joined by link), and must name a member the server has with exactly those keys and nodes
  (`409 roster_unknown_member`, `roster_node`); `role`, `remove` (tokens revoked, nodes dropped, live streams closed, at
  once), `rotate` (`keyEpoch`), `transfer`. A member's `kid` is computed from its public keys at create / join (standard
  base64 SPKI, both required: `400 e2e_keys`). Plain approve, role change, removal of another active member and transfer
  answer `409 e2e_roster`; leaving and declining a pending member stay plain.
- **Invites and joining.** Link format `#join=<host>/<spaceId>.<secret>.<genesis>[.<k_inv>]` (genesis: base64url of the
  64-hex id, 43 characters; everything after `#` stays out of logs and Referer). Approve mode (default): the joiner sends
  `signPub`, `dhPub` with `POST /v1/join` and is pending; admins see its `kid` and keys in `GET /v1/spaces/:id`, the
  members screen shows the fingerprint (5-character groups) to compare out of band, and "Let in" signs `add` with the
  current key wrapped to it. Link mode: the inviting admin wraps `K_s` with a random `k_inv` (`keyWrap` =
  `"i2.<epoch>.<role>.<iv>.<ct>"`, AES-GCM, AAD `["trellis-invite-v2", spaceId, epoch, role]`: the invite's role is sealed
  with the key, R13-03) and its device keeps a record of the invite (device meta `ws:<id>:e2e.invites` `{tag: {epoch, role,
  exp, max, used, id, kinv}}`, tag = base64url of the first 16 bytes of SHA-256(keyWrap)); the server keeps `keyWrap` and hands it
  to `POST /v1/join {preview: true}` (`e2e: true` there too); the joiner opens it with `k_inv` from the fragment (a role the
  server states that differs from the sealed one: `bad_wrap`), keeps it as a wrap to its own key (device meta
  `ws:<id>:e2e.selfWraps`), and joins with `proof = "p3.<epoch>.<tag>." + base64url(HMAC-SHA256(HKDF(k_inv,
  "trellis-join-v3"), JSON [spaceId, epoch, kid, tag, role]))`, kept by the server (`joinProof`, shape `p3` or the older
  `p1`/`p2`) and shown with the member. Red team R14-08: the proof is keyed on the link's `k_inv`, which only the link's
  holder and the admin's device that made it (its invite record) know; the R13 `p2` proof was keyed on `K_s`, which every
  member holds, and is refused.
  The admin's device that made the invite adds a link member to the roster automatically, only with a valid proof for the
  CURRENT epoch and an invite it has a record of (within its expiry and uses), with the record's role (R13-02/03: a proof
  made with an older epoch's key, or a role the server states, never lets anyone in); every rotation drops the records and
  revokes the invites on the server. Anyone else who joined by link waits under "Joined by link, not confirmed" on the
  members screen (fingerprint shown) for a person; those the device let in are listed too. Spaces made at 089888a: an
  `i1` wrap still opens, but its `p1` proof lets nobody in by itself. Until its kid is in the roster as an editor or above, a device syncs
  read-only. Anyone holding a link before it expires or is used up gets the key; the members screen says so.
- **Members screen (R13-09).** Built from the verified roster (key, the name the roster gives, role, fingerprint); role
  changes, removal and transfer act on the row's key, and their confirm step names its fingerprint; the server's member
  list only joins a key to a member id for display.
- **REST (R13-07).** In an e2e space a member token gets `409 {code: "encrypted"}` from the REST and search routes (tasks,
  projects, areas, sections, search, pages), before and after the first sealed snapshot.
- **Batches.** Envelope v4 on channel `space:<spaceId>` (js/sync/sync.js Keyring `channel()`), through the existing encrypted
  relay (`POST /v1/delta {enc: true}`) driven by js/sync/sync-delta.js encSync with the space's codec (js/spaces/spaces-e2e.js
  `codec()`): opened only if the signer is in the roster and owns the node, the signature verifies, replay / gap / fork
  per node pass, and the signer's role is editor or above. A batch of a member past its removal cutoff, or of a member
  who may no longer edit, is skipped with its content dropped (its position is taken, so the stream goes on; the code is
  kept in `codec.skipped`). Red team R13-10: a batch seals the writer's roster heads and epoch (`rh`, `re`); one under an
  epoch a rotation replaced is skipped (`old_epoch`) when its `rh` descends from that rotation (its writer knew), else it is
  taken with a warning (device meta `flags.stale`, shown on the space's screen) and skipped once the rotation is older than
  48 h on this device (`epochSeen`, `minEpoch`); a signed batch or snapshot under an epoch the roster lacks sets
  `flags.newer`, and the device seals nothing more (`stale_roster`) until its roster reaches it. Red team R14-04: the claim
  is kept with its signer (`flags.newerBy {kid: {epoch, at}}`, capped at the roster's epoch + 1) and `newer` derived from
  the claims: an owner's or admin's, or (before R17) two members'; a claim goes when its signer is no longer active, when the roster
  reaches its epoch, or (a member's) when an owner's or admin's later batch shows a roster no newer than this device's; a
  flag without claims (set before R14) is dropped. R15 (info): only a member who may write (editor and up) has a claim
  counted. Red team R17-03: only an owner's or admin's claim sets `newer` (they make rotations; a lying admin is demoted by
  the owner, and its claim then stops nobody); members' claims, however many, are kept and shown but never stop sealing (so
  two editors cannot stop every device writing, the owner's included), and a claim counts only within REACH = 2 epochs of
  the device's roster (a label further on is no claim at all). Trade-off: a device shown an old roster by a server that
  hides a rotation keeps sealing under the old key until an owner's or admin's batch under the new one reaches it.
  Red team R15-06: a batch under an epoch the roster lacks holds its node (`{defer: true}` to js/sync/sync-delta.js: the
  node's batches wait, the others go on, the sync ends without error; `codec.held` names the signer, kid and name); once
  the grace period (48 h) has passed since this device first met it (device meta `holds {"kid|epoch": at}`) with no
  roster at that epoch, it stays held (red team R16-10: no position is taken, so a server that withholds a rotation only
  delays those batches; a member who sealed under a made-up epoch holds only her own node until she is removed). Red team
  R17-02: that is for an epoch within REACH of the roster's; a batch under one further on (no rotation this device can
  expect, e.g. 99) is that member's bad batch: held for the grace period from when this device first met it (its roster may
  be further behind), then skipped (`epoch_unknown` in `codec.skipped`, position taken, content dropped), so it neither
  freezes her node for the watermark nor leaves a claim; `holds` entries the roster has reached are dropped. A snapshot
  under such an epoch fails with `needs_key` naming its signer. R13-06: a removed member's batch before its cutoff is taken only when
  the batches after it chain (by `ph`) to the batch the cutoff pins; R14-06: the chain is walked once from the pinned
  batch and remembered; R14-07: when it goes on past the answer, the codec returns `{defer: true}` (js/sync/sync-delta.js passes
  `canDefer` and `final`), the relay is asked past the held batches, and they are offered again with the rest; only when
  the relay has no more is one that does not chain refused (`cutoff_chain`). The server takes only v4 batches whose `kid` is the pusher's own (`403 roster_signer`,
  `400 e2e_v4`), never a plain delta (`409 encrypted`), and v4 batches nowhere else (`400` in a plain space). Red team
  R17-03: a batch (and a snapshot, `PUT /v1/data`) sealed under an epoch past space.json `keyEpoch` is refused (`409
  e2e_epoch {epoch}`): honest devices seal only under keys the roster wrapped to them. Red team R18: so is a sealed comment
  (`POST …/comments`).
- **Snapshots.** `{format: "trellis-sync-enc", v: 4, kind: "snap", ch, epoch, iv, data, kid, sig}`: aad = JSON
  `["trellis-sync-enc", 4, "snap", ch, epoch, iv, kid]` (AES-GCM associated data), sig = ECDSA P-256 / SHA-256 over aad ‖
  SHA-256(data), plaintext `"TRELLIS-SNAP4\n" + {kid, ctr, at, vector, ivs?, rh?, re?, partial?, deviceId?} + "\n" + snapshot` (R13-05: `ivs`
  = each node's chain point; the writer vouches only for its own nodes, another node's position is a claim `{seq, iv}`
  that js/sync/sync-delta.js fetches from only while the relay's HAVE (`have` in the relay answer) holds that far and gives up
  when the node's next batch does not follow the IV, or (R14-10) when it is past every position the authenticated
  batches of an answer name for that node while those show batches this device lacks (`claim_uncorroborated`); a claim
  without an IV is dropped; the sealed vector holds only what
  the writer authenticated, so the relay never compacts past it). Read only if
  its writer is an active editor or above (`snap_signer`) and its counter is not below one already seen from that writer
  (`rollback`); the sealed vector is trimmed to roster nodes. js/sync/sync.js runEncSnapshot does the exchange (js/spaces/spaces-e2e.js
  `runSnapshot`): a read-only member never writes (it learns the relay's epoch with a batchless `POST /v1/delta`); an
  admin's device handed a snapshot it may not use seals its own copy in its place. `PUT /v1/data` in an e2e space takes
  only a v4 snapshot of the uploader's own kid.
- **Removal and rotation.** "Remove" signs `remove {kid, cutoff}` (cutoff = the last batch of each of its nodes this
  device applied) and `rotate {epoch + 1, wraps}` for everyone else, posted together; the server revokes the member at
  once; the next sync seals a fresh snapshot under the new epoch, which lets the relay drop the batches it covers (old
  epochs included). A member who leaves signs its own `remove`; an admin's device then rotates (`maintain()`). The removed
  member keeps what it already synced and any old-epoch ciphertext it holds; it has no wrap for the new epoch, and its
  token gets nothing more, not even old ciphertext.
- **Comments.** A commenter's comment change becomes signed sealed ops `{format: "trellis-space-cmt", v: 1, ch, epoch,
  kid, ctr, iv, data, sig}` (plaintext `{v: 1, coll, id, op: "put" | "del", item, at}`), posted to `POST
  /v1/spaces/:id/comments {sealed}` (commenter+, own kid), stored opaquely in `DATA_DIR/<ns>/comments.json` (the last
  2,000) and read with `GET …/comments?since=n`. Every member applies an op only to that record's `comments`, only to an
  item whose `kid` is the signer's (a new item, or one it made), with `by` = the member the space lists for that kid, a
  counter above the last taken from that kid, and only while the roster gives the signer commenter or above; anything
  else is ignored. R13-04: every comment item is signed by its author's key (`sig` over canon `["trellis-cmt-item-v1", ch,
  coll, record id, the item without sig, resolved, resolvedAt]`; resolving stays advisory) and checked whenever a batch or
  snapshot is opened: an item that does not verify is replaced by this device's own copy or dropped; a device signs its
  own items when it seals (unsigned, or whose signature no longer matches); an author member id must be the signer's own.
  Red team R14-05: an item carries `ver` (raised by its author at every change, signed with it); a deletion is a signed
  tombstone `{id, kid, ver, sig}` (sig over canon `["trellis-cmt-del-v1", ch, coll, record id, {id, kid, ver}]`) in the
  record's `cmtGone` list (every tombstone a device knows of for a record goes along in its batches and snapshots) or in
  the sealed `del` op (`item.ver`, `item.sig`); each device keeps the highest version and tombstone seen per item (device
  meta `cmtVer`) and treats an item at a lower version, or at or below a tombstone's, like one that does not verify. Red
  team R15-02: `cmtVer` is bounded per signer (1,500 entries a key: its own oldest go first, entries of records no longer
  on the device before those of records still here), past 5,000 in all only entries of records no longer here go, past
  20,000 the oldest; one opened batch records at most 100 new tombstones of one key (the rest are dropped from that
  batch's `cmtGone`; their author sends them again). The author label is the signer's word. An editor's device writes the result (it travels in its batches and snapshots); readers take it as
  it is. Plain comment bodies answer `400 e2e_sealed`.
- **Live channel.** Every message (presence, cursor, op, sync) is POSTed as `{kind: "sealed", tab, w, epoch, kid, ctr, iv,
  data, sig?, to?, toTab?}`: AES-GCM under the live key, AAD = JSON `["trellis-live-v1", ch, epoch, kid, ctr, tab, w, to]`,
  plaintext `{at, m}`; `w` marks op and sync, which are also signed (aad ‖ SHA-256(data)) and need the editor role on the
  server and in the roster. Receivers drop a message whose counter is not above the last from that kid and tab, older or
  newer than 30 s, sealed before this device's handle started, or that does not open (counters per key and tab, at most
  16 tabs a key, kept in device meta across reloads; R14-09: signed and unsigned messages counted apart, `liveSeenS` and
  `liveSeenU`, only a verified signature advancing the signed counter). R13-08: whether a space is e2e comes from the device's own record of
  it, never the server's hello; in an e2e space every non-sealed presence, cursor, op, sync or leave event and hello's
  peers and cursors are dropped, and a message that cannot be sealed is not sent. The server relays `sealed` (to one member when `to` is set) and keeps no
  presence for e2e spaces; other kinds answer `403 live_e2e` there, and `sealed` is refused in plain spaces. js/spaces/live-edit.js
  co-edits e2e spaces through it.
- **Attribution is advisory among editors.** A batch's sender is authenticated, but batches carry whole records, so an
  editor's batch legitimately holds other members' edits and a field clock's node does not prove who wrote that field;
  `createdBy` and "edited by" in an e2e space are the writers' claims. Roster changes and comment items are authenticated.
- **Served code.** E2E protects against the sync server only as long as the app's code is genuine: a server that also
  serves the app (`TRELLIS_SYNC_WEB_DIR`, invite links use `location.origin`) could serve a changed one. The e2e note on
  the create, join and members screens says so. Publishing an item of an e2e space needs an explicit tick (a readable copy
  goes to the server) and is never re-published by itself.
- Not covered: tombstone collection by watermark (the plan's P5: the relay is compacted by sealed snapshots, which is all
  S8 needs for rotation), and large attachments: as in plain spaces they go to the uploader's own server's blob store
  (sealed with the personal passphrase key when that is on), not to the space and not under the space key.
- Tests (red team R13): app/test/e2e-spaces-hostile.test.js (hostile server and hostile members, R13-01…10), server/test/redteam-r13.test.js,
  app/test/e2e-spaces-hostile.smoke.js (live channel and members screen behind a hostile proxy).
- Tests (red team R14): app/test/r14.test.js (R14-01…11), server/test/redteam-r14.test.js (R14S-01…04).
- Tests (red team R15): app/test/r15.test.js (R15-01…06 and the info items), server/test/redteam-r15.test.js
  (R15S-01…04), app/test/p2p-admin-key.smoke.js (R15-05, and R15-01's IndexedDB purge).
- Tests (red team R16): app/test/r16.test.js (R16-01/02/03/05/06a-c/07/09/10 and the info item), server/test/redteam-r16.test.js
  (R16S-04/07/08), app/test/roster-unknown-op.smoke.js R16S-07 ("update the app"), app/test/p2p-gc.test.js GC-07/08.
- Tests: app/test/spaces-e2e.test.js E2E-01…10 (hostile server: forged adds, another genesis, a fake link member, injected
  batches, replay / gap / withheld / moved, swapped wraps, removal and epoch 2, cutoff, a commenter's forged changes,
  link invites, sealed live messages, snapshot rollback and a removed writer's snapshot, read-only viewers);
  server/test/spaces-e2e.test.js SE2-01…08; app/test/spaces-e2e.smoke.js SPE-01…03 (two and three browsers on a real
  server: members converge while the server's files hold only ciphertext; approve with fingerprints; sealed presence;
  removal and rotation).

#### Spaces and people (WS4: G9, G10, G11, G12)

*docs/GAP-REAUDIT-2026-12.md G9–G12; docs/SECURITY-MODEL.md "WS4: spaces and people". Every route below is checked by the
role gate (server/src/space-authz.js) before it runs; older clients ignore what they do not know.*

- **G9, turning on end-to-end encryption** (server/src/space-convert.js; js/spaces/spaces-e2e.js `convert` / `converted`,
  js/spaces/spaces-ui.js "Turn on end-to-end encryption…", owner only). `POST /v1/spaces/:id/convert` (owner) `{preview:
  true}` → `{guests, pending, published, members, files, chat}`; `{signPub, dhPub}` → `{ok, e2e: true, kid, keyEpoch: 1,
  removed: [names], members}`. Refused with 409 `convert_guests` / `convert_pending` / `convert_published` / `already_e2e`
  (and 409 for the preview of an encrypted space), 400 for bad keys or unknown fields. Under the space and namespace locks
  the server revokes every invite, drops `shares`, `projectRoles`, `projectShares` and `restricted`, records the owner's
  keys, sets `e2e: true, keyEpoch: 1, convertedAt`, and deletes every file of the namespace except `space.json` (data,
  delta log and graves, attachments and blobs, comments, chat, notices, push subscriptions, HAVE / seen files), then
  closes the live channel ("converted"). The owner's device posts the signed genesis (`POST …/roster`) and uploads the
  library as a sealed v4 snapshot, as for a space made encrypted. Afterwards the plain routes answer as in any encrypted
  space (409 `encrypted`: REST, search, pages, plain snapshots and delta pushes, plain comments, project shares). A
  request let in while the space was plain whose body arrives after the switch gets 409 `encrypted` and stores nothing
  (space.json says `e2e` with `wipePending` before the wipe; a failed wipe is finished by the owner's next convert), and
  the server refuses any plain snapshot for an encrypted space's data.json. Before uploading a plain chat file the app
  reads the space; it uploads nothing while the answer says encrypted or is missing.
  A member's device notices `e2e: true` on its next read of the space (js/spaces/spaces.js refresh), pins the genesis the
  server shows (it must be signed by the key the server lists for the owner), resets its sync state for the space, sends
  its keys with `POST /v1/spaces/:id/keys` (viewer+, once: 409 `keys_set`, 409 `kid_taken`, 404 `not_e2e`) and waits until
  an owner's or admin's device lets it in from the members screen ("waiting", with fingerprints). Only plain → encrypted
  is taken from the server; a device never turns an encrypted space back to plain (red team R13-08).
- **G10, re-joining after a restore** (js/spaces/space-accounts.js; js/security/recovery-phrase.js; server
  `POST /v1/spaces/:id/rejoin`). Synced setting `spaceAccounts` (lib/sync-merge.js SYNC_KEYS; a personal-library key, never
  a space's: spaces skip every SYNC_KEYS key and the server's settings allow-list refuses it):
  `{"<spaceId>|<memberId>": {h, s, m, n, e?, g?, salt, t, at}}` (server, space id, member id, space name, encrypted?, genesis
  id, the sync-key salt, the sealed token: base64(iv 12 bytes ‖ AES-256-GCM), key = HKDF-SHA256(the personal sync key of
  `salt`, zero salt, info "trellis-space-accounts-v1"), AAD "<h>|<s>|<m>"). Written only while sync encryption is on and
  unlocked; merged per entry like other keyed settings. `POST …/rejoin` (viewer+, not guests) `{node, name?, signPub?,
  dhPub?}` → 201 `{memberId, token, role, status, spaceId, name, e2e}`: a plain space keeps the member (new token, the old
  one revoked; the node added, at most 8: 409 `nodes_max`, 409 `node_taken`); an encrypted space adds a pending member
  (`rejoinOf`, an owner's token gives admin; keys required: 400 `e2e_keys`; one at a time: 409 `rejoin_pending`). The
  token must still be the member's current one (403 `member_removed`: of two rejoins with one token exactly one
  succeeds), and a token made through a phrase sign-in that is now off gets 403 `recovery_off`. The new token keeps the
  old one's ties (library, device, phrase sign-in). With the device's own library credential instead of the member token,
  `{memberToken, node, …}` does the same and also ties the new token to that library and device (404 `member_unknown`,
  409 `member_linked` for a membership tied to another library; `memberToken` with a member token: 400). The app uses it
  on its library's own server and falls back to the member token (an older server answers 403 `member_token_needed`).
- **G11, guests on one project** (server/src/space-share.js; js/spaces/share-ui.js). space.json `projectShares: {projectId:
  {memberId: "view" | "comment" | "intake"}}`, guests only. `GET|POST /v1/spaces/:id/project-shares` (admin+) `{project,
  member, level | null}` (400 `not_a_guest`); an invite may carry `share: {project, level}` for a guest (the share is made
  when the link is used). Guests read `GET /v1/spaces/:id/guest-projects` → `{projects: [{id, name, level}]}` and
  `GET …/guest-projects/:pid` → `{project: {id, name, notes, sections, comments, updatedAt}, tasks: [fixed fields: id, title,
  notes, status, done, due, priority, sectionId, num, createdAt, updatedAt, completedAt, byGuest (the creator's member id),
  comments], level, space, names (member id → name for those creators and commenters)}` (404 for
  any other id, the same answer for a missing one); at `intake`, `POST …/guest-projects/:pid/intake {title, notes?}` makes a
  task in the project's section named Inbox / Triage / Intake (status inbox, `byGuest`, 60 attempts an hour: 429 `intake_rate`).
  Comments go through `POST /v1/spaces/:id/comments` (commenter on the task). 409 in an encrypted space.
- **G12, members as Human objects** (js/spaces/people-objects.js, loaded by js/spaces/collab.js). A page record of the
  built-in Human type per active member: `{id: "hu-<memberId>", typeId: <the Human type's id>, memberId, title: the member's
  name, workspaceId: the space, …}`, written only by the member's own device (when it may edit) or, for members below
  editor, by the owner's device, with `createdBy` = the writer's member id; it syncs like any page of the space. Devices
  treat it as the member's only when `createdBy` is the member or a current owner or admin. Its header lists "Assigned"
  and "Mentioned in".
- Tests: server/test/space-convert.test.js CV-01…05, server/test/space-ws4-review.test.js WSR-01…08 (the security review's
  regressions), server/test/space-guest-project.test.js GP-01…06,
  server/test/space-authz.test.js (route table), app/test/spaces-people.smoke.js WS4-01…04.

## 7. Security model and test ids

The threat model, assets, trust boundaries and residual risks are in [docs/SECURITY-MODEL.md](../docs/SECURITY-MODEL.md):
section 4 (mitigations in the server, the app, data safety and the app lock: feature [security](#feature-security)),
section 5 (end-to-end sync encryption: [sync](#feature-sync); 5a device identity and the signed roster, 5b end-to-end
encrypted spaces, 5c direct sync between devices: [spaces](#feature-spaces)), section 6 (the plug-in sandbox:
[integrations](#feature-integrations)) and section 7 (known residual risks, by red-team round and build wave).

### Test-id index

Id prefixes the chapters above name, with their suite and the chapter that names them (generated once from this file; `node scripts/run-tests.js --match=<suite>` runs one suite).

| Prefix | Suite | Chapter |
|---|---|---|
| AR4 | `test/atrest.smoke.js` | [security](#feature-security) |
| AR5 | `test/atrest.smoke.js` | [security](#feature-security) |
| ARU | `test/atrest.test.js` | [security](#feature-security) |
| BWS | `server/test/bw-sources.test.js` | [taskwarrior](#feature-taskwarrior) |
| CC | `test/crdt-converge.test.js` | [spaces](#feature-spaces) |
| CF | `test/crdt-fields.test.js` | [sync](#feature-sync), [whiteboard](#feature-whiteboard) |
| CS | `test/crdt-sync.smoke.js` | [sync](#feature-sync) |
| CV | `server/test/convert.test.js` | [notes](#feature-notes) |
| DC | `test/sync-delta-client.test.js` | [sync](#feature-sync) |
| DE | `test/sync-delta-enc.test.js` | [sync](#feature-sync) |
| DH | `server/test/delta-haves.test.js` | [spaces](#feature-spaces) |
| DL | `test/sync-delta.test.js` | [sync](#feature-sync) |
| DS | `server/test/delta.test.js` | [sync](#feature-sync) |
| DXH | `test/docs-history.smoke.js` | [notes](#feature-notes) |
| DXO | `test/docs-org.smoke.js` | [notes](#feature-notes) |
| E2E | `test/spaces-e2e.test.js` | [spaces](#feature-spaces) |
| E4 | `test/envelope4.test.js` | [spaces](#feature-spaces) |
| EDG | `test/edgeless-sync.smoke.js` | [whiteboard](#feature-whiteboard) |
| EDG | `test/edgeless.smoke.js` | [whiteboard](#feature-whiteboard) |
| EG | `test/edgeless-geom.test.js` | [whiteboard](#feature-whiteboard) |
| ELV | `test/edgeless-live.smoke.js` | [spaces](#feature-spaces) |
| EM | `test/edgeless-merge.test.js` | [whiteboard](#feature-whiteboard) |
| EM | `test/edgeless-model.test.js` | [whiteboard](#feature-whiteboard) |
| FO | `test/files.smoke.js` | [objects](#feature-objects) |
| FOU | `test/fileobj.test.js` | [objects](#feature-objects) |
| GC | `test/p2p-gc.test.js` | [spaces](#feature-spaces) |
| ID | `test/identity.test.js` | [spaces](#feature-spaces) |
| IX | `test/i18n-extra.test.js` | [i18n](#feature-i18n) |
| LE | `test/live-edit.smoke.js` | [spaces](#feature-spaces) |
| LIVE | `test/live.smoke.js` | [spaces](#feature-spaces) |
| LK | `test/applock.smoke.js` | [security](#feature-security) |
| LKU | `test/applock.test.js` | [security](#feature-security) |
| LPS | `test/link-providers.smoke.js` | [core](#feature-core) |
| LPV | `test/link-providers.test.js` | [core](#feature-core) |
| LV | `server/test/live.test.js` | [spaces](#feature-spaces) |
| OBJ | `test/objects.smoke.js` | [objects](#feature-objects) |
| ODF | `test/odf-sanitiser.test.js` | [notes](#feature-notes) |
| ODF | `test/odf.test.js` | [notes](#feature-notes) |
| OMC | `test/crdt-fields.test.js` | [objects](#feature-objects) |
| OMU | `test/objmodel.test.js` | [objects](#feature-objects) |
| OOX | `test/ooxml.test.js` | [notes](#feature-notes) |
| P2C | `test/p2p-converge.test.js` | [spaces](#feature-spaces) |
| P2P | `test/p2p.smoke.js` | [spaces](#feature-spaces) |
| P2PS | `test/p2p-signal.smoke.js` | [spaces](#feature-spaces) |
| PLA | `test/plane-a.smoke.js` | [plane](#feature-plane) |
| PLB | `test/plane-b.smoke.js` | [plane](#feature-plane) |
| PP | `test/peer-proto.test.js` | [spaces](#feature-spaces) |
| PR | `test/peer-rtc.test.js` | [spaces](#feature-spaces) |
| PRS | `server/test/prsync.test.js` | [notes](#feature-notes) |
| PUB | `server/test/publish.test.js` | [notes](#feature-notes) |
| R10V | `test/r10-views.smoke.js` | [views](#feature-views) |
| R12F | `test/r12.smoke.js` | [io](#feature-io) |
| R12H | `server/test/redteam-r12.test.js` | [io](#feature-io) |
| R14 | `test/r14.test.js` | [spaces](#feature-spaces) |
| R14S | `server/test/redteam-r14.test.js` | [spaces](#feature-spaces) |
| R15 | `test/p2p-admin-key.smoke.js` | [spaces](#feature-spaces) |
| R15 | `test/r15.test.js` | [spaces](#feature-spaces) |
| R15S | `test/p2p-admin-key.smoke.js` | [spaces](#feature-spaces) |
| R16 | `test/r16.test.js` | [spaces](#feature-spaces) |
| R16S | `server/test/redteam-r16.test.js` | [spaces](#feature-spaces) |
| R16S | `test/roster-unknown-op.smoke.js` | [spaces](#feature-spaces) |
| R2A | `test/r2-anytype.smoke.js` | [notes](#feature-notes) |
| R2F | `test/r2-affine.smoke.js` | [notes](#feature-notes) |
| R2P | `test/r2-plane.smoke.js` | [notes](#feature-notes) |
| RDV | `test/p2p-rdv.test.js` | [spaces](#feature-spaces) |
| RO | `test/roster.test.js` | [spaces](#feature-spaces) |
| SA | `server/test/space-authz.test.js` | [spaces](#feature-spaces) |
| SC | `test/sync-channels.test.js` | [spaces](#feature-spaces) |
| SE | `server/test/spaces-enforce.test.js` | [spaces](#feature-spaces) |
| SE2 | `server/test/spaces-e2e.test.js` | [spaces](#feature-spaces) |
| SG | `server/test/signal.test.js` | [spaces](#feature-spaces) |
| SM | `server/test/spaces-members.test.js` | [spaces](#feature-spaces) |
| SM | `test/sync-merge.test.js` | [sync](#feature-sync) |
| SP | `server/test/spaces.test.js` | [spaces](#feature-spaces) |
| SPE | `test/spaces-e2e.smoke.js` | [spaces](#feature-spaces) |
| SPS | `test/spaces.smoke.js` | [spaces](#feature-spaces) |
| LVT | `test/live-text.test.js` | [spaces](#feature-spaces) |
| TW2 | `test/taskwarrior-r2.test.js` | [taskwarrior](#feature-taskwarrior) |
| TW2S | `test/taskwarrior-r2.smoke.js` | [taskwarrior](#feature-taskwarrior) |
| TW3 | `test/taskwarrior-r3.test.js` | [taskwarrior](#feature-taskwarrior) |
| TW3H | `server/test/tw-r3.test.js` | [taskwarrior](#feature-taskwarrior) |
| TW3S | `test/taskwarrior-r3.smoke.js` | [taskwarrior](#feature-taskwarrior) |
| TW4S | `test/taskwarrior-r4.smoke.js` | [taskwarrior](#feature-taskwarrior) |
| UDA | `test/uda.test.js` | [taskwarrior](#feature-taskwarrior) |
| W10D | `test/wave10-data.smoke.js` | [sync](#feature-sync) |
| W11N | `test/wave11-notes.smoke.js` | [notes](#feature-notes) |
| W11P | `test/perf-w11p.smoke.js` | [core](#feature-core) |
| W11S | `test/search-citations.smoke.js` | [notes](#feature-notes) |
| W12N | `test/csl-citations.smoke.js` | [notes](#feature-notes) |
| W12N | `test/csl-citations.test.js` | [notes](#feature-notes) |
| W13A | `test/w13-tasks.smoke.js` | [tasks](#feature-tasks) |
| W13B | `test/w13-org.smoke.js` | [projects](#feature-projects) |
| W13C | `test/w13-cal.smoke.js` | [calendar](#feature-calendar) |
| W13D | `test/calendar-display-dates.test.js` | [tasks](#feature-tasks) |
| W13E | `test/w13-wave-e.smoke.js` | [review](#feature-review) |
| W13I | `test/ics-recurrence.test.js` | [calendar](#feature-calendar) |
| W13M | `test/outlook-tasks-import.test.js` | [calendar](#feature-calendar) |
| WS | `test/workspaces-scope.smoke.js` | [projects](#feature-projects) |
| XO | `test/office-export.smoke.js` | [notes](#feature-notes) |
| ZK | `test/zettel.smoke.js` | [notes](#feature-notes) |
