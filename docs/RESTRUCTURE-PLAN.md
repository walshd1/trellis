# Trellis restructuring plan: feature folders, named feature files, extension points

Step 1 of 5, written at `feat/sync-and-native` 608d027. It turns the app's 147 history-named classic scripts into a
layout organised by feature, in four more mergeable steps. It follows [REFACTOR-PLAN.md](REFACTOR-PLAN.md), whose data
layer steps (Store, ids, sync merge) are done. That plan's "no reassigning globals" rule is what step 5 here finishes.

The map of the code as it is now: [CODEMAP.md](CODEMAP.md). `scripts/codemap.js` generates it from the sources and from
`scripts/codemap-areas.json`, the data file this plan is written in. Steps 2 and 3 edit that file as they move code, and
CI checks the map is current.

## 0. Rules for every step

- **All suites stay green after every commit:** `node scripts/run-tests.js` (both smoke shards), the server tests
  (`cd server && node --test test/*.test.js`), `node scripts/build-web.test.js`, `npm run -s typecheck`, and the checks
  `node scripts/preload-sync.js --check`, `node scripts/arch-metrics.js`, `node scripts/i18n-embed.js --check`,
  `node scripts/codemap.js --check` and `cd server && node scripts/vendor.js ../app && git diff --exit-code -- vendor`.
- **Steps 1 to 4 change no behaviour.** They move, rename, split and document code. The scripts run in the same order
  and register the same things in the same order. Step 5 changes the mechanism (extension points instead of
  reassigned globals), not what the user sees.
- **Start-up weight never rises above its limit.** That is `app/test/perf-app.js` `startupWeight()`, the same measure as
  `app/test/startup.test.js` (scripts/startup-metrics.js): index.html plus every start-up `js/` **and `lib/`** script,
  counted **without comments** (scripts/strip-comments.js). It was 6,139,219 raw bytes (js/ only, comments included)
  against a limit of 6,144,000; rebased to code bytes it was 5,827,054, and the limit is that plus the same 4,781 B of
  headroom (app/test/startup-baseline.json `codeWeightLimit`; perf-budget.json `startup.weightKB` × 1.2). Since 2026-12-12
  the measure is token bytes (no white space either; the limit kept the 205 B of headroom left at the switch). Comments are free,
  so files keep (and gain) them; lib/ counts too, so moving a start-up file from `js/` to `lib/` no longer looks lighter.
- **Persisted names never change.** That covers localStorage, IndexedDB and meta keys (`trellis-tasks-v1`,
  `trellis-layout-v1`, `w11pLiveUpload`, …), settings keys (`w10dDateRem`, `reviewContexts`, …), sync-format and record
  fields, and plug-in API names. The same goes for names that tests, locales or user content reach: i18n string keys
  (`w13e.*`, `w10a.g.<id>`: the locale JSON files use them), `data-act` / ACT handler names, CSS class prefixes
  (`w5u-…`), route names and URL actions.
- **One commit per mechanical unit.** Examples: "move the spaces folder", "split wave6-ui.js". Each commit updates
  `scripts/codemap-areas.json` and regenerates `docs/CODEMAP.md`.

## 1. Target layout

### 1.1 Folders

`app/js/` gets 20 feature folders. `app/lib/` stays as it is: the pure layer, with UMD or CommonJS modules, no DOM, and
Node-requireable. Most of it is `// @ts-check`, and `server/scripts/vendor.js` vendors part of it to the server. No step
moves files into or out of `lib/`. Some pure modules still live in `js/`: engine, recur, parse, importers, zip,
wave7-lunar, wave12-sources, the W5B / GX / IOX / W11Query / W12Csl pure halves, and trellis-sync-http. They move with
their feature. Turning them into lib/ modules is follow-up work; `startupWeight()` counts lib/ since the code-weight rebase.

| Area | Folder | What lives here | Why a folder |
|---|---|---|---|
| core | `app/js/core/` | Domain rules, state, Store, storage seam, render loop and registries, shell and boot | Everything else builds on these and they load first. The pure domain modules (engine, recur, parse) stay in js/ rather than lib/, so the start-up weight keeps measuring them. |
| sync | `app/js/sync/` | Sync runtime and providers, delta sync, CRDT clocks, live push and upload, encryption, sync server API | One place for every path that moves records between devices and servers. |
| tasks | `app/js/tasks/` | Task rows, drawer, quick add and capture, subtasks, reminders, dates, attachments, time tracking, templates | The task as a unit of work, from capture to completion. |
| projects | `app/js/projects/` | Projects, areas, sections, tags, perspectives, workspaces, project database views | How tasks are organised into containers. |
| views | `app/js/views/` | Lists and boards over many tasks: Focus, Today / Upcoming boards, planner, filters, reports, history, quick open | Read-mostly surfaces that are not one project. |
| calendar | `app/js/calendar/` | Calendar surface, holidays, lunar dates, external calendars, subscriptions, two-way sync | Time-based views and calendar data in and out. |
| review | `app/js/review/` | GTD flows: Clarify, Weekly / Daily Review, Mind Sweep, next-action prompts (and the Settings modal frame in flows.js) | The guided GTD processes. |
| notes | `app/js/notes/` | Block editor, document pages, slip box (Zettelkasten), search, citations, docs features, office export | Long-form text: the AppFlowy / AFFiNE / Obsidian-style surfaces. |
| whiteboard | `app/js/whiteboard/` | Edgeless whiteboards | A self-contained canvas feature. |
| objects | `app/js/objects/` | Object model: types, properties, objects, files as objects, object views and graph | The Anytype-style layer over tasks, projects and pages. |
| integrations | `app/js/integrations/` | Issue sources, connectors, plug-ins, automation, Obsidian vault, Microsoft and Google services | Everything that talks to another product's API or runs user code. |
| io | `app/js/io/` | Import, export, PDF, backups and recovery snapshots | Files in and out. |
| ai | `app/js/ai/` | AI writer, copilot, chat, dictation, voice capture and transcription | Every model call and speech feature. |
| security | `app/js/security/` | Sanitiser, secret vault and redaction, red-team hardening, app lock | Code whose job is to make other code safe, reviewed together. |
| platform | `app/js/platform/` | Native and PWA glue: platform layer, native shells, Web Push service-worker side | Only meaningful in the desktop, mobile and PWA builds. |
| i18n | `app/js/i18n/` | Message catalogue and interface languages | Referenced by path from scripts/i18n-embed.js and scripts/build-web.js. |
| settings | `app/js/settings/` | Settings search, appearance and look-and-feel presets, list themes, density, keyboard presets and rebinding, quick tour | How the app looks and is configured, as opposed to what it does. |
| taskwarrior | `app/js/taskwarrior/` | Taskwarrior parity: urgency, undo journal, properties, contexts, hooks, colours, reports, timers | One benchmark family with its own prefix and lib/ modules. |
| plane | `app/js/plane/` | Plane parity: workflow states, cycles, modules, work items, types, analytics, Plane importers | One benchmark family with its own prefix. |
| spaces | `app/js/spaces/` | Shared spaces, live channel and co-editing, device identity, direct peer-to-peer sync | The multi-user networking layer (docs/P2P-MULTIUSER-PLAN.md). |

Why these 20 folders rather than 10 to 14:

- The list is the one asked for, with three merges: time tracking went into tasks, docs into notes, and look-and-feel
  into settings.
- The small folders (i18n 2 files, platform 2, review 2) are kept because build tooling names them
  (`scripts/i18n-embed.js`, `scripts/build-web.js`), or because they are a distinct product area that grows in step 3
  (review gets 3 more files).
- Benchmark families with their own prefix, lib/ modules and suites (taskwarrior, plane) stay together. Their code is
  read and changed as a unit.
- Each folder answers one question ("where is the drawer code?"). Grouping by layer (ui/, data/) would scatter a
  feature again.

Files per folder (step 2 moves the existing files; step 3 adds the split targets):

| Area | Folder | Files moved in step 2 | New files from step 3 | js files after step 3 | lib/ files (unchanged) |
|---|---|---:|---:|---:|---:|
| core | `js/core` | 11 | 6 | 17 | 0 |
| sync | `js/sync` | 7 | 10 | 17 | 4 |
| tasks | `js/tasks` | 12 | 25 | 37 | 0 |
| projects | `js/projects` | 3 | 17 | 20 | 0 |
| views | `js/views` | 1 | 12 | 13 | 0 |
| calendar | `js/calendar` | 2 | 6 | 8 | 1 |
| review | `js/review` | 1 | 3 | 4 | 0 |
| notes | `js/notes` | 13 | 14 | 27 | 4 |
| whiteboard | `js/whiteboard` | 8 | 1 | 9 | 2 |
| objects | `js/objects` | 6 | 0 | 6 | 3 |
| integrations | `js/integrations` | 2 | 15 | 17 | 1 |
| io | `js/io` | 2 | 10 | 12 | 0 |
| ai | `js/ai` | 2 | 5 | 7 | 0 |
| security | `js/security` | 3 | 2 | 5 | 1 |
| platform | `js/platform` | 2 | 1 | 3 | 0 |
| i18n | `js/i18n` | 2 | 1 | 3 | 0 |
| settings | `js/settings` | 2 | 7 | 9 | 0 |
| taskwarrior | `js/taskwarrior` | 12 | 0 | 12 | 4 |
| plane | `js/plane` | 7 | 1 | 8 | 0 |
| spaces | `js/spaces` | 13 | 0 | 13 | 6 |
| **total** | | 111 | 136 | 247 | 26 |

### 1.2 Naming

- A file is named after what it does, not when it was written. Most files keep their name. History-named files get a
  descriptive one (`wave13-org.js` becomes `projects/project-tools.js`), and so do vague ones (`ui-detail.js` becomes
  `tasks/drawer.js`).
- Within a folder the area name is not repeated, except where it would be a bare word (`core/core.js`, `plane/plane.js`).
- Lazily loaded files keep their loader stub's shape. A start-up stub plus a lazy body (taskwarrior reports,
  wave13-cal / wave13-cal-more) stay two files in the same folder.

### 1.3 Every current `app/js` file

The full assignment is in `scripts/codemap-areas.json` (`files`). Below is the snapshot at 608d027 ("#n" = start-up
position in index.html). Grab-bags marked "split" stay at `js/` root in step 2. Step 3 splits them, so they move once,
to their final place. The live version, with globals, patches and tests per file, is [CODEMAP.md](CODEMAP.md#areas).

**core** (`app/js/core/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/engine.js` | `js/core/engine.js` | #1 |  |
| `js/recur.js` | `js/core/recur.js` | #2 |  |
| `js/parse.js` | `js/core/parse.js` | #4 |  |
| `js/version.js` | `js/core/version.js` | #8 |  |
| `js/storage.js` | `js/core/storage.js` | #9 |  |
| `js/ids.js` | `js/core/ids.js` | #10 |  |
| `js/store.js` | `js/core/store.js` | #11 |  |
| `js/core.js` | `js/core/core.js` | #13 |  |
| `js/ui-base.js` | `js/core/ui-base.js` | #25 |  |
| `js/ui-layout.js` | `js/core/ui-layout.js` | #37 |  |
| `js/main.js` | `js/core/main.js` | #43 |  |

**sync** (`app/js/sync/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/sync.js` | `js/sync/sync.js` | #16 |  |
| `js/crdt.js` | `js/sync/crdt.js` | #20 |  |
| `js/edit-merge.js` | `js/sync/edit-merge.js` | #21 |  |
| `js/sync-delta.js` | `js/sync/sync-delta.js` | #22 |  |
| `js/trellis-sync-http.js` | `js/sync/trellis-sync-http.js` | #23 |  |
| `js/sync-selfhosted.js` | `js/sync/sync-selfhosted.js` | #24 |  |
| `js/parity.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-parity-js)) | #36 |  |
| `js/wave5-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave5-data-js)) | #57 |  |
| `js/wave6-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave6-data-js)) | #59 |  |
| `js/wave7-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave7-data-js)) | #62 |  |
| `js/wave9-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave9-data-js)) | #69 |  |
| `js/wave10-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave10-data-js)) | #73 |  |
| `js/wave11-perf.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave11-perf-js)) | #78 |  |
| `js/wave12-core.js` | `js/sync/live-upload-switch.js` | #80 |  |

lib/ (unchanged): `lib/crdt-fields.js`, `lib/hlc.js`, `lib/sync-delta.js`, `lib/sync-merge.js`

**tasks** (`app/js/tasks/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/reminders.js` | `js/tasks/reminders.js` | #27 |  |
| `js/ui-detail.js` | `js/tasks/drawer.js` | #28 |  |
| `js/ui-sp.js` | `js/tasks/time-tracking.js` | #35 |  |
| `js/ui-interact.js` | `js/tasks/interact.js` | #38 |  |
| `js/ui-outline.js` | `js/tasks/outline.js` | #39 |  |
| `js/templates.js` | `js/tasks/templates.js` | #40 |  |
| `js/bench.js` | `js/tasks/cross-tool-extras.js` | #41 | a per-benchmark grab-bag outside the step 3 list: moved whole, a split candidate after step 5 |
| `js/ui-plan.js` | `js/tasks/planning.js` | #42 |  |
| `js/ui-sp-vik.js` | `js/tasks/sp-vikunja-extras.js` | #45 | a per-benchmark grab-bag outside the step 3 list: moved whole, a split candidate after step 5 |
| `js/ui-todo-tt.js` | `js/tasks/todoist-ticktick-extras.js` | #46 | a per-benchmark grab-bag outside the step 3 list: moved whole, a split candidate after step 5 |
| `js/fixes-data.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-fixes-data-js)) | #47 |  |
| `js/wave5-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave5-ui-js)) | #56 |  |
| `js/wave9-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave9-ui-js)) | #67 |  |
| `js/wave13-cal.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave13-cal-js)) | #109 |  |
| `js/w10a-gallery.js` | `js/tasks/template-gallery-data.js` | lazy (wave10-ai.js) | lazy data of the template gallery (wave10-ai.js section 3 loads it) |
| `js/wave13-cal-more.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave13-cal-more-js)) | lazy (wave13-cal.js) |  |
| `js/wave13-tasks.js` | `js/tasks/inline-rename.js` | lazy (ui-interact.js) | lazy (ui-interact.js W13A); one lazy unit: in-place rename and the installed-font list |

**projects** (`app/js/projects/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/ui-project.js` | `js/projects/project-pages.js` | #30 |  |
| `js/mindwtr-gaps.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-mindwtr-gaps-js)) | #44 |  |
| `js/fixes-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-fixes-ui-js)) | #48 |  |
| `js/org-extra.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-org-extra-js)) | #53 |  |
| `js/wave5-big.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave5-big-js)) | #55 |  |
| `js/appflowy-db.js` | `js/projects/database.js` | #65 |  |
| `js/wave13-org.js` | `js/projects/project-tools.js` | lazy (ui-base.js) | lazy (ui-base.js lzJS / w13b / w13h); one lazy unit: project delete chooser, Columns layout, area switcher, bulk estimate, review look-back |

**views** (`app/js/views/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/ui-views.js` | `js/views/views.js` | #29 |  |
| `js/views-extra.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-views-extra-js)) | #51 |  |
| `js/wave6-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave6-ui-js)) | #58 |  |
| `js/wave7-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave7-ui-js)) | #60 |  |

**calendar** (`app/js/calendar/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/ui-calendar.js` | `js/calendar/calendar.js` | #31 |  |
| `js/wave7-lunar.js` | `js/calendar/lunar.js` | #61 |  |

lib/ (unchanged): `lib/ics-expand.js`

**review** (`app/js/review/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/ui-flows.js` | `js/review/flows.js` | #32 |  |
| `js/wave13-e.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave13-e-js)) | lazy (ui-base.js) |  |

**notes** (`app/js/notes/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/appflowy-editor.js` | `js/notes/editor.js` | #63 |  |
| `js/appflowy-pages.js` | `js/notes/pages.js` | #64 |  |
| `js/wave9-pages.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave9-pages-js)) | #68 |  |
| `js/zettel.js` | `js/notes/zettel.js` | #71 |  |
| `js/wave11-notes.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave11-notes-js)) | #76 |  |
| `js/wave11-search.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave11-search-js)) | #77 |  |
| `js/wave12-notes.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave12-notes-js)) | #84 |  |
| `js/office-export.js` | `js/notes/office-export.js` | #86 |  |
| `js/docs-core.js` | `js/notes/docs-core.js` | #95 |  |
| `js/docs-history.js` | `js/notes/docs-history.js` | #96 |  |
| `js/docs-publish.js` | `js/notes/docs-publish.js` | #97 |  |
| `js/docs-comments.js` | `js/notes/docs-comments.js` | #98 |  |
| `js/docs-embeds.js` | `js/notes/docs-embeds.js` | #99 |  |
| `js/docs-editor.js` | `js/notes/docs-editor.js` | #100 |  |
| `js/docs-ai.js` | `js/notes/docs-ai.js` | #101 |  |
| `js/docs-io.js` | `js/notes/docs-io.js` | #102 |  |
| `js/docs-org.js` | `js/notes/docs-org.js` | #103 |  |
| `js/docs-r2.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-docs-r2-js)) | #104 |  |

lib/ (unchanged): `lib/doc-render.js`, `lib/docmodel.js`, `lib/odf.js`, `lib/ooxml.js`

**whiteboard** (`app/js/whiteboard/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/edgeless.js` | `js/whiteboard/edgeless.js` | #111 |  |
| `js/edgeless-elements.js` | `js/whiteboard/edgeless-elements.js` | #112 |  |
| `js/edgeless-arrange.js` | `js/whiteboard/edgeless-arrange.js` | #113 |  |
| `js/edgeless-notes.js` | `js/whiteboard/edgeless-notes.js` | #114 |  |
| `js/edgeless-mindmap.js` | `js/whiteboard/edgeless-mindmap.js` | #115 |  |
| `js/edgeless-present.js` | `js/whiteboard/edgeless-present.js` | #116 |  |
| `js/edgeless-export.js` | `js/whiteboard/edgeless-export.js` | #117 |  |
| `js/edgeless-templates.js` | `js/whiteboard/edgeless-templates.js` | #118 |  |
| `js/edgeless-r2.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-edgeless-r2-js)) | #121 |  |

lib/ (unchanged): `lib/edgeless-geom.js`, `lib/edgeless-model.js`

**objects** (`app/js/objects/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/objects.js` | `js/objects/objects.js` | #106 |  |
| `js/files.js` | `js/objects/files.js` | lazy (objects.js) |  |
| `js/objects-dates.js` | `js/objects/objects-dates.js` | lazy (objects.js) |  |
| `js/objects-graph.js` | `js/objects/objects-graph.js` | lazy (objects.js) |  |
| `js/objects-ui.js` | `js/objects/objects-ui.js` | lazy (objects.js) |  |
| `js/objects-views.js` | `js/objects/objects-views.js` | lazy (objects.js) |  |

lib/ (unchanged): `lib/fileobj.js`, `lib/objmodel.js`, `lib/uda.js`

**integrations** (`app/js/integrations/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/integrations.js` | `js/integrations/connectors.js` | #33 |  |
| `js/integrations-extra.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-integrations-extra-js)) | #54 |  |
| `js/wave10-int.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave10-int-js)) | #75 |  |
| `js/wave12-sources.js` | `js/integrations/issue-sources-more.js` | lazy (wave12-ui.js) | pure; vendored by server/scripts/vendor.js (server/src requires vendor/wave12-sources.js) |

lib/ (unchanged): `lib/bw-sources.js`

**io** (`app/js/io/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/importers.js` | `js/io/importers.js` | #5 |  |
| `js/zip.js` | `js/io/zip.js` | #6 |  |
| `js/io-extra.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-io-extra-js)) | #49 |  |

**ai** (`app/js/ai/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/appflowy-ai.js` | `js/ai/ai-writer.js` | #66 |  |
| `js/wave9-ai.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave9-ai-js)) | #70 |  |
| `js/wave10-ai.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave10-ai-js)) | #74 |  |
| `js/w13-stt-local.js` | `js/ai/stt-local.js` | lazy (wave13-cal-more.js) | lazy (wave13-cal-more.js sttLoad) |

**security** (`app/js/security/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/rtc-safe.js` | `js/security/secrets-and-allowlists.js` | #12 |  |
| `js/wave11-sec.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave11-sec-js)) | #79 |  |
| `js/redteam-client.js` | `js/security/client-hardening.js` | #107 |  |
| `js/applock.js` | `js/security/applock.js` | lazy (ui-base.js) |  |

lib/ (unchanged): `lib/applock.js`

**platform** (`app/js/platform/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/platform.js` | `js/platform/platform.js` | builds only |  |
| `js/wave13-native.js` | `js/platform/native-shell.js` | lazy (platform.js, index.html (inline)) | lazy (the index.html inline W13D stub and platform.js); one lazy unit: local REST API, tray, window options, device calendar, iOS App Group, IMAP card |

**i18n** (`app/js/i18n/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/i18n.js` | `js/i18n/i18n.js` | #7 |  |
| `js/i18n-extra.js` | `js/i18n/languages.js` | #50 |  |

**settings** (`app/js/settings/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/keys.js` | `js/settings/key-presets.js` | #26 |  |
| `js/ui-extra.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-ui-extra-js)) | #52 |  |
| `js/wave10-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave10-ui-js)) | #72 |  |
| `js/wave12-ui.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-wave12-ui-js)) | #85 |  |
| `js/lookfeel.js` | `js/settings/look-and-feel.js` | #108 |  |

**taskwarrior** (`app/js/taskwarrior/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/taskwarrior-a.js` | `js/taskwarrior/taskwarrior.js` | #122 |  |
| `js/tw-urgency.js` | `js/taskwarrior/urgency.js` | #124 |  |
| `js/tw-undo.js` | `js/taskwarrior/undo.js` | #125 |  |
| `js/tw-props.js` | `js/taskwarrior/properties.js` | #126 |  |
| `js/tw-context.js` | `js/taskwarrior/contexts.js` | #128 |  |
| `js/tw-hooks.js` | `js/taskwarrior/hooks.js` | #129 |  |
| `js/tw-colors.js` | `js/taskwarrior/colors.js` | #130 |  |
| `js/tw-reports.js` | `js/taskwarrior/reports.js` | #131 |  |
| `js/tw-r2.js` | `js/taskwarrior/virtual-tags-and-timers.js` | #133 |  |
| `js/tw-r2-ui.js` | `js/taskwarrior/timers-and-stats-ui.js` | lazy (tw-r2.js) |  |
| `js/tw-reports-ui.js` | `js/taskwarrior/reports-ui.js` | lazy (tw-reports.js) |  |
| `js/tw-shortcuts.js` | `js/taskwarrior/shortcuts.js` | lazy (tw-r2.js) |  |

lib/ (unchanged): `lib/tw-prio.js`, `lib/tw-r2.js`, `lib/twb.js`, `lib/urgency.js`

**plane** (`app/js/plane/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/ui-plane.js` | `js/plane/plane.js` | #34 |  |
| `js/plane-views.js` | `js/plane/views.js` | #87 |  |
| `js/plane-pages.js` | `js/plane/cycle-module-pages.js` | #88 |  |
| `js/plane-items.js` | `js/plane/work-items.js` | #89 |  |
| `js/plane-types.js` | `js/plane/types.js` | #90 |  |
| `js/plane-home.js` | `js/plane/home-analytics.js` | #91 |  |
| `js/plane-import.js` | `js/plane/importers.js` | #92 |  |
| `js/plane-r2.js` | stays at `js/` root; split in step 3 ([sections](CODEMAP.md#split-f-js-plane-r2-js)) | #93 |  |

**spaces** (`app/js/spaces/`)

| Now | Step 2 | Loads | Note |
|---|---|---|---|
| `js/spaces.js` | `js/spaces/spaces.js` | #119 |  |
| `js/p2p.js` | `js/spaces/p2p.js` | #120 |  |
| `js/identity.js` | `js/spaces/identity.js` | lazy (p2p.js, spaces.js) |  |
| `js/live-board.js` | `js/spaces/live-board.js` | lazy (live.js) |  |
| `js/live-edit.js` | `js/spaces/live-edit.js` | lazy (live.js) |  |
| `js/live.js` | `js/spaces/live.js` | lazy (spaces.js) |  |
| `js/p2p-app.js` | `js/spaces/p2p-app.js` | lazy (p2p.js) |  |
| `js/p2p-signal.js` | `js/spaces/p2p-signal.js` | lazy (p2p.js) |  |
| `js/p2p-ui.js` | `js/spaces/p2p-ui.js` | lazy (p2p.js) |  |
| `js/peer-rtc.js` | `js/spaces/peer-rtc.js` | lazy (p2p.js) |  |
| `js/peer-sync.js` | `js/spaces/peer-sync.js` | lazy (p2p.js) |  |
| `js/spaces-e2e.js` | `js/spaces/spaces-e2e.js` | lazy (spaces.js) |  |
| `js/spaces-ui.js` | `js/spaces/spaces-ui.js` | lazy (spaces.js) |  |

lib/ (unchanged): `lib/gc-mark.js`, `lib/p2p-rdv.js`, `lib/peer-proto.js`, `lib/qr.js`, `lib/roster.js`, the seq-text module (since replaced by `lib/live-text.js` on Yjs)

## 2. Step 2: move the files into folders (no splitting)

Moves 111 files (84 start-up, 26 lazy, `platform.js` for the builds) to their planned paths, with `git mv` so history
follows. 36 grab-bags stay at `js/` root for step 3. Nothing else changes. Script order in index.html stays identical:
each tag keeps its place and only its path changes.

### 2.1 Mechanics

1. Generate the move list from `scripts/codemap-areas.json`: every `files` entry with a `to` that differs from its key.
   `git mv` each file.
2. Rewrite references with one scripted pass over the files listed in 2.2. For each move, replace `js/<old>.js` with
   `js/<new>.js`, matching on a word boundary with an exact old name. Also replace the forms listed per file in 2.2
   (`"js", "<old>.js"`, `lzJS("<old>")`, `require("./<old>.js")`). Do it in a single pass with a map, so names that
   prefix each other do not interfere: `sync.js` / `sync-delta.js` / `sync-selfhosted.js`, `objects.js` /
   `objects-ui.js`, `edgeless.js` / `edgeless-*.js`, `live.js` / `live-edit.js`, `p2p.js` / `p2p-*.js`,
   `tw-r2.js` / `tw-r2-ui.js`, `wave13-cal.js` / `wave13-cal-more.js`.
3. Fix relative requires between moved files by hand (2.2, item 3).
4. Run `node scripts/preload-sync.js` (rewrites the preload block), `node scripts/i18n-embed.js` (regenerates the 28
   `app/locales/*.js` headers that name `js/i18n-extra.js`), `cd server && node scripts/vendor.js ../app` (the vendored
   headers name the source path), `node scripts/arch-metrics.js --write-baseline` (the per-file keys of
   `app/test/arch-baseline.json` are paths) and `node scripts/codemap.js`. Commit everything together.

### 2.2 Everything that names a script path

Counts are occurrences of the 111 moved paths at 608d027.

1. **`app/index.html`** (171): the 84 moved `<script src="js/…">` tags; the preload block (regenerated, step 4 above);
   the inline W13D stub's `e.src="js/wave13-native.js"` (line 835, becomes `js/platform/native-shell.js`); and the
   comment on line 695 naming `js/ui-layout.js` and `js/applock.js`. Pattern: `grep -n 'js/[a-z0-9-]*\.js' app/index.html`.
2. **Lazy loaders in `app/js`**. Every string that loads a script by path (the "Lazy loaders" table of CODEMAP.md is
   the checklist):
   - `ui-base.js:15-19`: `lzJS(f)` prepends `js/`, so the keys become folder paths: `lzJS("wave13-org")` →
     `lzJS("projects/project-tools")`. `wave13-e` stays at root until step 3.
   - `ui-base.js:74`: `["lib/applock.js", "js/applock.js"]` → `js/security/applock.js`.
   - `ui-interact.js:666`: `js/wave13-tasks.js` → `js/tasks/inline-rename.js`.
   - `platform.js:1014`: `js/wave13-native.js`.
   - `objects.js:371-397`: objects-views / objects-dates / objects-graph / objects-ui / files.
   - `p2p.js:12-15`: `LIBS`: identity, peer-sync, peer-rtc, p2p-signal, p2p-app, p2p-ui.
   - `spaces.js:575-597`: spaces-ui, live, identity, spaces-e2e.
   - `live.js:334,455`: live-board, live-edit.
   - `tw-r2.js:239,255`: tw-r2-ui, tw-shortcuts.
   - `tw-reports.js:13`: tw-reports-ui.
   - `wave10-ai.js:261`: w10a-gallery.
   - `wave12-ui.js:190`: wave12-sources.
   - `wave13-cal.js:11`: wave13-cal-more.
   - `wave13-cal-more.js:288`: w13-stt-local.
   - lib/ paths (`lib/ics-expand.js`, `lib/uda.js`, …) do not change.

   Pattern: `grep -rnE "[\"'\`](js|lib)/[A-Za-z0-9/_-]+\.js[\"'\`]|lzJS\(" app/js`. The paths are relative to
   index.html, so a loader's own folder does not matter.
3. **Relative `require()` between scripts** (the Node side of dual-mode files). From `js/<area>/`, `../lib/` becomes
   `../../lib/` and a sibling in another folder becomes `../<area>/x.js`:
   - `crdt.js`: `../lib/hlc.js`, `../lib/sync-delta.js`, `../lib/sync-merge.js`, `./ids.js`.
   - `integrations.js`: `./importers.js`.
   - `io-extra.js`: `./importers.js`, `./recur.js`, `./taskwarrior-a.js`.
   - `parse.js`: `../lib/tw-prio.js`, plus the `./tw-prio.js` fallback, which is the server's flat vendor/ copy: keep it.
   - `peer-sync.js`: `../lib/{gc-mark,peer-proto,sync-delta,sync-merge}.js`, `./sync-delta.js`.
   - `sync-delta.js`, `sync.js`: `../lib/sync-*.js`.
   - `taskwarrior-a.js`: `../lib/tw-prio.js`.
   - `wave13-cal-more.js`: `./integrations-extra.js`, `./io-extra.js`.

   Pattern: `grep -rnoE 'require\("\.\.?/[^"]+"\)' app/js`. Files the server vendors flat (engine, recur, parse) must
   keep working both from `app/js/<area>/` and from `server/vendor/`. Keep each `try { require(A) } catch { require(B) }`
   fallback, and run the server tests.
4. **`scripts/build-web.js`**:
   - `VERSION_FILE` (line 26, `js/version.js`).
   - The injection anchors (lines 215-226: `js/core.js`, `js/storage.js`, `js/sync.js`, `js/trellis-sync-http.js`,
     `js/sync-selfhosted.js`) and the `extras` existence checks (lines 556-561).
   - `js/platform.js` (lines 219 and 549).
   - `js/i18n-extra.js` (line 552).

   The `importScripts("./js/wave10-int.js")` in the generated service worker (line 404) is untouched: that file stays at
   root until step 3.

   Watch out: these checks fail silently. If `app/js/trellis-sync-http.js` is not found, the build wraps the server's
   client and injects a second provider script. If `has("js/storage.js")` is false, it injects a tag. If the
   i18n-extra path is missing, the strip step is skipped. Pattern: `grep -n '"js"\|js/' scripts/build-web.js`.
5. **`scripts/build-web.test.js`** (lines 24-26, 43, 70-82, 150, 166, 189): the HTML fragments and asserted paths
   (`js/core.js`, `js/platform.js`, `js/storage.js`, `js/sync.js`, `js/trellis-sync-http.js`, `js/sync-selfhosted.js`,
   `js/ui-base.js`, `js/main.js`, `js/engine.js`, `js/i18n.js`, `js/live.js`, `js/tw-reports-ui.js`).
6. **`scripts/i18n-embed.js`**: `FILE = path.join(APP, "js", "i18n-extra.js")` (line 15), plus the header text it writes
   into `app/locales/*.js` (line 41). Regenerate the 28 locale scripts.
7. **`scripts/arch-metrics.js`**: already walks `app/js` recursively and reads the order from index.html. Only the
   baseline keys change (`--write-baseline`). `app/test/arch.test.js` ARCH-3 compares per-file counts by path, so a
   moved file shows as "rose" until the baseline is rewritten.
8. **`scripts/preload-sync.js`, `app/test/perf-app.js startupWeight()`**: both match `(js|lib)/[^"]+` or `js/[^"]+`, so
   subfolders work. Nothing changes; just rerun them.
9. **`server/scripts/vendor.js`**:
   - `FILES = ["engine.js", "recur.js", "parse.js"]` locates the app by `js/<name>` (line 22). Make these
     `{from: "js/core/engine.js", to: "engine.js"}` entries, and make the app-dir probe test the new paths.
   - The `OPTIONAL` string entries `"integrations-extra.js"`, `"wave5-big.js"`, `"wave10-int.js"` stay at root in step 2.
     `"wave12-sources.js"` becomes `{from: "js/integrations/issue-sources-more.js", to: "wave12-sources.js"}`, so
     `server/src` and its requires of `../vendor/wave12-sources.js` keep working.
   - `OPTIONAL` entries whose source is missing are skipped silently. A wrong path drops a vendored module without
     error, and only the server tests notice. Add a check that every OPTIONAL source exists.
   - Re-vendor and commit `server/vendor/` (CI diffs it).
10. **`app/tsconfig.check.json`** `files`: `js/recur.js`, `js/zip.js`, `js/storage.js`, `js/store.js`, `js/ids.js`,
    `js/identity.js`, `js/peer-rtc.js`. `app/types/globals.d.ts` (5 mentions, comments).
11. **Tests (`app/test`, 399 occurrences in 140 files)**:
    - `require("../js/x.js")` becomes `require("../js/<area>/x.js")`.
    - `fs.readFileSync(path.join(…, "js", "x.js"))`: `ids.test.js:33,52`, `w13-dates.test.js:16`,
      `w13-native.test.js:67`, `redteam-client.smoke.js:234` (wave5-big: root in step 2), `sw-cache.smoke.js:62`
      (wave10-int: root in step 2).
    - Script lists that build their own harness: `ui-calendar.smoke.js:20,24` and `ui-flows.smoke.js:9`.
    - Silent skips to fix in the same commit: `ui-calendar.smoke.js:20` and `ui-flows.smoke.js:9` filter the list with
      `existsSync`, so a moved file just drops out of the harness. `importers.test.js`, `integrations.test.js`,
      `parse.test.js` and `w13-dates.test.js` wrap requires in `try … catch` and skip asserts. `platform.smoke.js:146`
      skips its IndexedDB check when `app/js/storage.js` is missing. Turn each into a path from
      `scripts/codemap-areas.json`, or a hard failure, before moving.
    - Pattern: `grep -rnE 'js/[A-Za-z0-9_-]+\.js|"js", *"|ROOT, "js"' app/test`.
12. **Comments and docs** (no behaviour, but navigation): 622 occurrences in `app/js` (482 in start-up files), 49 in
    `app/lib`, 1,632 in `docs/*.md`, `README.md`, `SECURITY.md`, `app/CONTRACT.md` and `app/UI-CONTRACT.md`, and 9 in
    `desktop/src-tauri/src/*.rs` and `mobile/native/**` comments. Same scripted pass. `docs/benchmarks/*` cite paths as
    history: rewrite them too, so links resolve.
13. **CI and packaging**: `.github/workflows/*.yml` name no script paths. `pages.yml` and `release.yml` build through
    `scripts/build-web.js`. The desktop (`desktop/src-tauri`) and mobile (`mobile/`) shells load the built `dist/` and
    reference no `app/js` path in code. No change beyond the build-web fixes above.
14. **The published claude.ai artifact** maps every file by its path (index.html plus `js/…`, `lib/…`). After step 2
    every moved path is a new file and the old paths must go. That means a full republish of the artifact's file set
    (all of `js/`, `lib/` and `locales/`, plus `null` for each old path), not an update of changed files. The same holds
    for every commit in step 3 that adds or removes files.

### 2.3 Budget and acceptance

- Start-up weight: the longer paths add about 1,256 bytes to index.html (84 tags and 84 preload links), and the
  rewritten comment paths in start-up files add about 3,270. That is ≈ 6,125,857 bytes, about 18 KB under the limit.
  If it lands higher, shorten comment paths (`js/x.js` → `x.js` inside the same folder) before shortening folder names.
- Accept when: all suites green; `git diff --stat -M` shows renames at ≥ 95 % similarity for every moved file; CODEMAP
  shows no file at root except the 36 grab-bags; the PWA build's precache list (`node scripts/build-web.js pwa`) holds
  the same number of files as before.

## 3. Step 3: split the grab-bags into named feature files

**Status: done.** All 36 grab-bags are split, one commit each, in the batches of 3.2; no round-named grab-bag is left at
the `app/js` root, and the areas file's `split` table is empty. Each split was checked with `scripts/codemap.js
--fingerprint` / `--fingerprint-diff` (0 per-category order differences) and the start-up weight stayed at or under the
6,121,414 bytes it had before the last batch. Where a section's planned target loads at another slot, the section kept
its own file at its grab-bag's slot instead (the areas file's notes say which, and why), so several targets of
appendix B are now two files (for example `js/sync/live-push.js` and `js/sync/live-upload.js`, `js/calendar/holidays.js`
and `js/calendar/holiday-repeats.js`). Old globals stay as merged objects (`W5B`, `W5BUI`, `OrgX`, `W11P`, `W13CM`, …);
the new names of section 4 were added only where a split file already had its own namespace. The round history is in
[archive/ROUNDS.md](archive/ROUNDS.md). The text below is the plan as written.

36 grab-bags hold 373 sections. Their targets are 136 new feature files plus additions to existing ones. The
per-section assignment is `scripts/codemap-areas.json` `split`. For each section, [CODEMAP.md, Grab-bag split
map](CODEMAP.md#grab-bag-split-map) lists the line range, what it defines (globals, ACT handlers, registry entries),
the functions it patches, its target, and whether its move changes load order. Snapshots of the targets and of the
order-sensitive sections are in appendices B and C.

The grab-bags are: wave5-big, wave5-ui, wave5-data, wave6-ui, wave6-data, wave7-ui, wave7-data, wave9-ui, wave9-pages,
wave9-data, wave9-ai, wave10-ui, wave10-data, wave10-ai, wave10-int, wave11-notes, wave11-search, wave11-perf,
wave11-sec, wave12-notes, wave12-ui, wave13-cal, wave13-cal-more, wave13-e, fixes-data, fixes-ui, parity,
mindwtr-gaps, plane-r2, docs-r2, edgeless-r2, io-extra, views-extra, ui-extra, org-extra and integrations-extra.

Some files on the "grab-bag" list are one feature, or one lazy unit, so step 2 only renames them:

- wave7-lunar (→ `calendar/lunar.js`), wave12-core (→ `sync/live-upload-switch.js`), wave12-sources (→
  `integrations/issue-sources-more.js`), wave13-org (→ `projects/project-tools.js`, lazy), wave13-tasks (→
  `tasks/inline-rename.js`, lazy), wave13-native (→ `platform/native-shell.js`, lazy).
- tw-r2 / tw-r2-ui (→ `taskwarrior/virtual-tags-and-timers.js` / `timers-and-stats-ui.js`), i18n-extra (→
  `i18n/languages.js`), redteam-client (→ `security/client-hardening.js`), w10a-gallery (→
  `tasks/template-gallery-data.js`), w13-stt-local (→ `ai/stt-local.js`).
- Three per-benchmark grab-bags outside the list (ui-sp-vik, ui-todo-tt, bench) move whole in step 2. They can be
  split after step 5 the same way.

### 3.1 How to split one file (mechanical recipe)

1. **Slots.** By default a new feature file loads at a start-up slot where one of its source sections loads. The slot
   is the one that leaves the fewest names to check; `scripts/codemap.js` picks it and prints it as "Loads at". A
   section going to an existing file is appended to that file. Split a file into its targets in section order, and put
   each new `<script>` tag at that slot in index.html, so code keeps its order. Lazy sources stay lazy (see 3.3).
2. **IIFE locals.** Most grab-bags are one IIFE: `const X = (() => { … })()`. Its sections share locals defined before
   the first section ("file header and shared helpers" in the split map), for example
   `const IT = (k, fb, v) => LX("w5u." + k, fb, v)`, `const W = {}`, `lpGet` wrappers. Each new file copies only the
   locals it uses. For the per-prefix translator, add one helper to `core/ui-base.js` first, a one-line
   `LXP(prefix) → (k, fb, v) => LX(prefix + k, fb, v)`, so each file says `const IT = LXP("w5u.")`. Keep the i18n key
   prefix (`w5u.`) unchanged: the locale files use it.
3. **Hook objects and old globals.** The file at the old slot creates the old global as a plain object. Every split
   file adds its members (`Object.assign(W5U, { … })`), so `W5U.x` keeps working for tests and for typeof-guarded
   callers (section 3.4). A split file's own namespace (`TimeZones`, `LivePush`, …) is its new main global.
4. **Top-level scripts.** parity.js and mindwtr-gaps.js define globals at top level or through `window.X =`. Their new
   files stay top-level scripts (no IIFE wrapper) for the names other files call, so every global stays global.
5. **Styles.** Each grab-bag ends in one `addStyle(…)` block. Move each rule to the file whose markup it styles (by
   class prefix and the section that renders that class). Rules that stay unmatched go to the area's main file. CSS
   order inside one `<style>` element does not matter when selectors are distinct. Where two rules share a selector,
   keep their relative order.
6. **Settings sections.** A final "SETTINGS" section pushes several `SETTINGS_SECTIONS` entries. Each entry goes to
   its feature's file. Keep the order in which entries are pushed: per category, the Settings page renders them in
   push order. Where a split would reorder entries in one category, keep them in the earlier file and add a
   `// moves with step 5 SETTINGS order` note. Step 5's ordered registries fix it properly.
7. **Load-order checks.** 97 sections land at a different start-up slot than their grab-bag. For 37 of them,
   `scripts/codemap.js` lists names to check (appendix C):
   - globals the section uses that the files it moves past define (only a load-time use breaks);
   - its own globals those files use;
   - functions both patch ("patch order");
   - registries both add to ("R order");
   - ACT handlers both assign.

   For each name, read the use. A call inside a function, an event handler or a typeof-guarded call is fine. Then add
   the name to that rule's `"checked"` array in `scripts/codemap-areas.json`, with the reason in `"note"`. If a check
   fails (a load-time use, or an order that is visible: `SETTINGS_SECTIONS`, `DRAWER_SECTIONS`, `ROW_META`,
   `NAV_EXTRA`, `BODY`, `ROUTES`, a patch whose order matters), do not move the section. Give it its own target that
   loads at its source slot, named for the sub-feature: for example `tasks/dates-age.js` for the task-age section of
   wave10-ui. Record that in the areas file too.
8. **Delete the grab-bag** in the same commit. Move its header comment (the numbered round history) to
   `docs/archive/ROUNDS.md`, under the file's old name. Each new file gets a header of one or two lines: what it does,
   its main global, and its strings prefix.
9. **Tests and server.** Update the paths as in 2.2. Some grab-bags are read or vendored by path:
   - `wave5-big.js`: `redteam-client.smoke.js:234`, `wave5-big.test.js`, and the server vendor (the Gitea / Redmine
     normalizers, used by `server/src/integrations.js`). The normalizers go to `integrations/issue-sources.js`. Vendor
     it as `{from: "js/integrations/issue-sources.js", to: "wave5-big.js"}` until `server/src` is updated to require a
     new name in the same commit.
   - `integrations-extra.js`: the server vendors GX.
   - `io-extra.js`: wave13-cal-more requires IOX.
   - `wave10-int.js` (section 3.3).
   - `wave11-notes.js`, `wave11-search.js`, `wave12-notes.js`, `wave9-pages.js`, `wave13-cal-more.js`: unit tests
     require their pure parts.

   The pure half of each moves to one file that keeps `module.exports`.
10. **Commit per grab-bag**, in the order below, and run the suites the split map names under "Tests" for each source
    file, plus the full run before merging each batch.

### 3.2 Order (safest first)

Group the splits into batches of about 5 files. Each batch keeps all suites green.

1. **Small and late files, few cross-file effects:** edgeless-r2, docs-r2, plane-r2, wave12-ui, wave13-e (lazy; see
   3.3), wave11-sec.
2. **UI rounds:** wave10-ui, wave9-ui, wave7-ui, wave6-ui, wave5-ui (many `renderDrawer` / `renderAlerts` patches:
   keep each patch in file order).
3. **Notes and AI:** wave11-notes, wave11-search, wave12-notes, wave9-ai, wave10-ai, wave9-pages (W9P is load-bearing
   for pages sync: split the PDF writer and the server API out, and keep `notes/pages-store.js` at wave9-pages' slot).
4. **Data rounds:** wave6-data, wave7-data, wave9-data, wave10-data, wave5-data, fixes-data, fixes-ui.
5. **The large mixed files:** views-extra, ui-extra, io-extra, mindwtr-gaps, parity.
6. **Integrations:** integrations-extra (server vendor), wave10-int (service worker, server vendor).
7. **Last, riskiest:**
   - wave11-perf: render passes and the 20-function wrap list.
   - wave5-big: workspace isolation, sandbox, server vendor.
   - org-extra: the workspace view filter and Store interceptors from REFACTOR-PLAN 1.5.
   - wave13-cal / wave13-cal-more: lazy, with Node exports.

### 3.3 Special files

- **`wave10-int.js`.** The generated service worker runs `importScripts("./js/wave10-int.js")` and then
  `W10I.swInstall(self)`, inside a `try` that swallows failures. A wrong path silently disables Web Push reminders.
  `platform/web-push.js` gets the service-worker part, and it must stay DOM-free. In the same commit, update the
  `importScripts` path in `scripts/build-web.js` `serviceWorker()`, `sw-cache.smoke.js:62`, the server vendor entry and
  `server/src/integrations.js` (which runs the provider runners from `vendor/wave10-int.js`). Then check push in the
  built PWA: `node scripts/build-web.js pwa` and `node app/test/sw-cache.smoke.js`.
- **Lazy grab-bags.**
  - wave13-e is loaded by `lzJS("wave13-e")` through the `w13e` / `w13eh` stubs. Its two new files stay lazy:
    `w13e(f)` looks the file up in a name → path table and calls `lzJS("review/contexts-step")` or
    `lzJS("sync/move-guard")`. `W13E` stays as the merged object.
  - wave13-cal-more is loaded by `W13C.load`. It becomes four lazy modules: `tasks/link-titles-fetch.js`,
    `io/outlook-tasks.js`, `sync/dropbox-files.js` and `ai/stt-offline.js`. W13C stays as the loader, and
    `W13C.call(name)` looks the module up in a table. Each module keeps `module.exports` for its Node tests.
    (Done: `js/tasks/link-titles.js` holds W13C; its `MODS` table maps each module's path to a pattern of the W13CM
    names it adds, `call` / `later` / `ACT.w13c` load the module that has the name, `load()` with no name loads all
    four, and each module merges into `window.W13CM`.)
  - Do not put lazy sections into a start-up file, or start-up sections into a lazy one. `scripts/codemap.js` flags
    both.
- **Start-up weight.** 136 new files would add one `<script>` tag and one preload link each (about 120 bytes), plus a
  wrapper and a header (about 150 bytes), for about 35 KB in total. That is more than the ≈ 18 KB headroom after step 2.
  It is paid for by:
  - moving the round-history headers out of the start-up grab-bags (58,222 bytes at 608d027) into
    `docs/archive/ROUNDS.md`;
  - using `LXP(prefix)` instead of copying a translator into each file.

  Measure `startupWeight()` after every split commit. If a batch would cross the limit, merge its smallest new targets
  (under ~40 lines) into an area sibling first. CODEMAP's split map shows each section's size.

## 4. Global names

History-named globals get a descriptive name. The old name stays as a frozen alias, because about 1,600 test references
and some typeof-guarded callers use it. Stage it like this:

- **Step 3:** the new file defines the new name, and the old name is the merged object from 3.1, item 3.
- **After step 5:** the aliases move to one start-up file, `core/legacy-globals.js`, loaded last. Each alias is
  `Object.freeze`d once its members are complete. Tests may keep using old names, but new code uses only the new names.
  A test in `app/test/codemap.test.js` can forbid new code from naming an alias, by checking the alias list against
  non-test files.

No persisted key, sync field, i18n key, ACT name or CSS class is renamed.

| Old global (test refs) | Defined in now | New name(s) | Notes |
|---|---|---|---|
| `W5B` (64) | wave5-big | `TimeZones` (tasks/time-zones), `RichNotes` (tasks/rich-notes, was `W5BRich`), `ObsidianVault`, `IssueSources`, `SignInImport` | Pure helpers. The server vendors the issue-source part. |
| `W5BUI` (28) | wave5-big | `WorkspaceIsolation` (+ members from each split file) | |
| `W5B_SANDBOX` (1) | wave5-big | `Sandbox` | Step 5 adds `Sandbox.active`. |
| `W5U` (40), `W5D` (45), `W6U` (34), `W6D` (40), `W7U` (38), `W7D` (71), `W9U` (33), `W9D` (44), `W10U` (33) | the wave UI / data files | none: test-hook objects | Each split file adds its members to the merged object. The `Wave5UI`, `Wave6Data`, … IIFE constants (0 test refs) are dropped. |
| `W9P` (167) | wave9-pages | `PagesStore` | The pages collection: the busiest alias. |
| `W9A` (35) | wave9-ai | `Copilot` (+ `Mentions`, `Dictation` members) | |
| `W10A` (57) | wave10-ai | `AIChat` (+ `VoiceCapture`, `PdfExport`, `LinkPreviews`) | `W10A.appPreview` / `hostOk` are used by wave13-cal-more. |
| `W10D` (55) | wave10-data | `LivePush` | Also used by `sync/live-upload-switch.js`. |
| `W10I` (45), `W10IUI` (16) | wave10-int | `IssueProviders`, `WebPush` (`swInstall`), `Automation`, `PluginPackages` | `W10I.swInstall` is called by name from the service worker. Keep `W10I` defined in `platform/web-push.js`. |
| `W11N` (65), `W11NCore` (2) | wave11-notes | `NoteTemplates`, `WikiLinks` | |
| `W11S` (44), `W11Query` (3), `W11Bib` (13) | wave11-search | `Search`, `SearchQuery`, `Citations` | |
| `W11P` (34) | wave11-perf | `RenderPerf` (+ `LivePush.upload`) | |
| `W11X` (33) | wave11-sec | `Sanitizer`, `Redaction` | `TrellisSanitize` stays. |
| `W12C` (28) | wave12-core | `LiveUploadSwitch` | Step 2 renames the file; the alias lands in step 3. |
| `W12N` (49), `W12Csl` (1) | wave12-notes | `ZettelTools`, `Csl` | |
| `W12U` (36), `W12S` (5) | wave12-ui, wave12-sources | `LookPresets`, `IssueSourcesMore` | |
| `W13A` (ui-interact), `W13AX` | ui-interact, wave13-tasks | `InlineRename` | |
| `W13B` (16) | wave13-org | `ProjectTools` | The `w13b()` / `w13h()` stubs keep working. |
| `W13C` (32), `W13CM` (2) | wave13-cal, wave13-cal-more | `LinkTitles` (loader), per-module names | |
| `W13D` (index.html stub) | index.html, wave13-native | `NativeShell` (`W13D.safeHref` → `SafeLink.href`) | The inline stub stays in index.html. |
| `W13E` (26) | wave13-e | `ContextsStep`, `MoveGuard` | |
| `GX` (91), `GXUI` (70) | integrations-extra | `Sources`, `SourcesUI` | The server vendors GX. `GX.SOURCES` is the issue-source registry. |
| `IOX` (41), `IOXUI` (77) | io-extra | `ImportFormats`, `ImportUI` | |
| `VX` (45) | views-extra | none: test hook, merged | |
| `FDX` (2), `FixesUI` | fixes-data, fixes-ui | none: test hooks, merged | |
| `I18nX` (51) | i18n-extra | `Languages` | |
| `TW2`, `TW2UI` | tw-r2, tw-r2-ui | `TwTimers`, `TwTimersUI` | Step 2 renames the files. |
| `DocsR2` / `DXR`, `PlaneR2`, `W7Lunar` | docs-r2, plane-r2, wave7-lunar | `DocsViews`, `PlaneUpdates`, `Lunar` | |

Names that already say what they are stay: `UX`, `OrgX`, `RTC`, `TWA` / `TWU` / `TWJ` / …, `AFP`, `AFE`, `AFA`,
`AFDB`, `OM`, `ZK`, `LF`, `TTX`, `PX`, `BX`.

## 5. Step 4: CONTRACT.md by feature

**Status: done.** `app/CONTRACT.md` now follows the outline below: overview, code layout, data model, Store contract,
extension points, one chapter per folder (each with an "At a glance" list, one entry per file, printed by
`node scripts/contract-check.js --glance <area>`, then the old contract text moved to the feature that owns it, each run
marked with the old section it came from), and the security pointers with a test-id index. The old file is
`docs/archive/CONTRACT-ROUNDS.md`, verbatim below a table that maps each old heading to its new place.
`scripts/contract-check.js` (app/test/contract.test.js) checks that every backticked name, data-block field, storage key,
ACT name and server route of the old file is still in the contract (3,071 of 3,071; 16 pre-restructure script names are
counted apart), that every js/ and lib/ path in the contracts and docs/ exists, and that every script is named in its
chapter. CODEMAP.md links each area to its chapter. Stale pre-move paths were fixed in the docs and in code comments; the
start-up weight went down (sync-delta.js's 4.5 KB header moved to the contract, like the earlier module notes). Round
names in code comments ("CONTRACT.md \"Wave 13 E\"") still resolve: each moved run names its old section. The text below
is the plan as written.

`app/CONTRACT.md` (3,089 lines) is ordered by build round ("Wave 5 (js/wave5-big.js)" … "Wave 13 E"). Step 4
rewrites it in the folder order. It is documentation only: no code changes.

Target outline:

1. **Overview**: what the contract covers; links to CODEMAP.md (generated: files, globals, load order) and this plan.
2. **Code layout and load order**:
   - folders (from `scripts/codemap-areas.json`);
   - classic scripts sharing globals;
   - index.html as the ordered manifest, with lazy loading through `lzJS` and per-module loaders;
   - lib/ as the pure, vendored layer;
   - the rules from section 0.
3. **Data model**: date and time representation; Task; Recurrence rule; Project; Page; Settings (by owning area); the
   sync snapshot format; persisted keys. This merges today's sections at lines 185-317.
4. **Store contract**: today's "Store contract", plus `app/js/store.js` from "Module notes kept out of start-up files".
5. **Extension points**:
   - registries: `ROUTES`, `BODY`, `ACT`, `AFTER`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`, `SETTINGS_SECTIONS`,
     `SETTINGS_CATEGORY_OF`, `COMPLETE_HOOKS`, `SWEEP_HOOKS`, `UNDO_WRAP`, `BULK_EXTRA`, `SYNC_PROVIDERS`,
     `GX.SOURCES`, the editor's `EXT_BLOCKS` / `KEY_HOOKS` / `LINK_HOOKS` / `MENU_HOOKS` / `LIVE_HOOKS`, `VIEW_FILTERS`;
   - `Store.on` / `intercept`;
   - after step 5, the new registries, `Hooks` and `Pipes`.
6. **One chapter per folder**, in the order of section 1.1: core, sync, tasks, projects, views, calendar, review,
   notes, whiteboard, objects, integrations, io, ai, security, platform, i18n, settings, taskwarrior, plane, spaces.
   Each chapter has one subsection per file, each giving:
   - purpose; main global and API; data fields and settings keys it owns (with "synced" / "per device");
   - strings prefix; ACT names; registries it adds to; patches it applies (until step 5);
   - tests and their id prefixes (W5B-xx, EDG-xx, …).

   The content comes from the current round sections, moved to the feature that owns it. Example: "Wave 6 UI" item 5
   (calendar holidays) goes to calendar → holidays.js.
7. **Security model pointers** (docs/SECURITY-MODEL.md) and the **test-id index**: id prefix → suite → chapter.

The round-by-round history moves to `docs/archive/CONTRACT-ROUNDS.md`, unchanged, with a note on top that it is
historical and that CONTRACT.md is current. The step-3 grab-bag headers go to `docs/archive/ROUNDS.md`. Mentions of
round sections in docs/benchmarks/*.md and in code comments ("CONTRACT.md \"Wave 13 E\"") are repointed to the new
chapter. `grep -rn 'CONTRACT.md "' app docs` lists them. Acceptance: every heading of the old file maps to a chapter
or to the archive. A short table at the top of CONTRACT-ROUNDS.md lists old heading → new chapter.

## 6. Step 5: replace override sites with extension points

### 6.1 Inventory

There are 179 override sites (`scripts/arch-metrics.js`: `wrapGlobal`, `fn = (orig => …)(fn)` and `window.fn = …`
over an existing global). The live per-function list, in load order, is CODEMAP.md "Patched functions". It tags each
site with what it does: after, pass, before, around, guard, replace, other. The tag is a heuristic, so check it before
converting.

15 sites are ones arch-metrics cannot name, because the reassignment is marked on the next line or goes through a
local:

- 6 `headKey = null` cache resets (ui-todo-tt, wave5-data, appflowy-ai ×2, wave9-ai, platform), which are not overrides;
- the sandbox's `store = NOOP_STORE` swap (wave5-big);
- wave10-ui's 2 temporary `renderBody` swaps while it renders Settings off-screen;
- real overrides of `render` (i18n-extra), `notesMarkdownHTML` and `mdFallback` (appflowy-editor), `completeProject`
  (ui-plan), and `openPalette` (wave7-data, wave10-ui).

CODEMAP marks them with a `*`. They are counted in the batches below.

Extension points that exist already, to reuse rather than duplicate:

- the ui-base.js registries (`ROUTES`, `BODY`, `ACT`, `AFTER`, `NAV_EXTRA`, `DRAWER_SECTIONS`, `ROW_META`,
  `SETTINGS_SECTIONS`);
- in core.js, `COMPLETE_HOOKS`, `SWEEP_HOOKS` and `UNDO_WRAP`;
- `BULK_EXTRA` (main.js);
- `VIEW_FILTERS` (ui-project.js);
- `UX.drawerHooks` (ui-extra.js, an after-render drawer hook that wave12-ui already uses);
- `TRELLIS_CALENDAR_OVERLAYS` (parity.js);
- `GX.SOURCES` (integrations-extra.js);
- the editor's hook arrays (appflowy-editor.js);
- `Store.on` / `Store.intercept` / `Store.snapshotHook` / `Store.addViewFilter` with priorities `PRIO`
  (INTERCEPT, CRDT, PERSIST, OBSERVE, RENDER), from js/store.js.

There is no general event bus: `Hooks` from REFACTOR-PLAN never landed, because Store took its data role.

### 6.2 New primitives (batch 0: no site converted)

Add two small primitives to `core/ui-base.js`, and the registries that the batches need, before converting anything.
Together they come to under 1 KB of start-up weight.

- `Hooks.on(name, fn, prio = 0)` / `Hooks.emit(name, payload)`: lifecycle events. Listeners run in priority order,
  then registration order. `Hooks.ask(name, payload)` returns `false` if any listener returns `false`, which is how a
  listener vetoes an action.
- `Pipes.add(name, fn, prio = 0)` / `Pipes.run(name, value, ...ctx)`: value transforms, where each function returns
  the new value. Priority `Pipes.SECURITY = 1000` always runs last.

Registries are plain arrays like the existing ones. An entry may carry `{order}`, and the reader sorts by order and then
by push order. That is how a split section can register late without changing the visible order (3.1, items 6 and 7).

Convention for converting a site: the base function gains one line at its extension point. Each wrapper becomes a
registration in the same file, at the same load position, so the registration order equals the old wrapper order.
For "after" wrappers, the outermost wrapper (the last one loaded) ran last, so plain push order matches.
For "before" / "guard" / "pass" wrappers, the outermost ran first: register them with descending `prio`, or reverse
the push order, and say so in the commit. `arch-metrics` counts must fall in every batch. Lower the baseline with
`--write-baseline`.

### 6.3 Groups, extension points and batches

Batches go from the safest to the riskiest, at 23 to 30 sites each. Each one is a mergeable PR that keeps every suite
green and lowers the arch baseline.

| Batch | Group | Sites | Patched functions (sites) | What the patches do | Extension point |
|---:|---|---:|---|---|---|
| 1 | Sidebar | 10 | `renderSide` 10 | Run the original, then add, regroup or decorate nav entries in #side (zk, pages, saved searches, nested areas, filter colours, look-and-feel regrouping, hide empty smart lists). | `SIDE_AFTER` registry in ui-base.js: `SIDE_AFTER.push(side => …)`, run by renderSideNow() after it fills #side, in registration order (= today's wrapper order: the last-loaded wrapper ran last). NAV_EXTRA stays for plain items. |
| 1 | Alerts, break reminders, Super Productivity settings | 9 | `renderAlerts` 3, `spSettingsHTML` 3, `chime` 1, `sysNotify` 1, `spBreakAlertFx` 1 | Decorate break-reminder cards after render; append rows to the SP settings HTML; change the break sound / system notification text. | `ALERT_AFTER` registry (fns(alertsEl)) in reminders/ui-layout; `SP_SETTINGS` registry (fns() → html) read by spSettingsHTML; `Pipes` "notify:text" for sysNotify / spBreakAlertFx; chime becomes `Sound.play(kind)` with a `SOUNDS` table. |
| 1 | Command palette and help | 11 | `helpModal` 3, `PAL_EXTRA` 4, `openPalette*` 2, `openPalette` 2 | Re-assign window.PAL_EXTRA with fresh entries before each open; wrap openPalette to refresh them; append sections to the shortcuts help. | `PALETTE_PROVIDERS.push(() => entries)` (called on every open, no reassignment) and `HELP_SECTIONS.push(() => html)`; PAL_EXTRA kept as a frozen, read-only alias that concatenates the providers for tests. |
| 2 | Task drawer | 15 | `renderDrawer` 10, `openDrawer` 3, `closeDrawer` 2 | Mostly: run the original, then decorate the drawer DOM (comments, steps, AI copilot, rich editor, project picker); a few run first (appflowy-editor pending block, wave7-ui focus restore) or clean up on open/close. | Promote the existing `UX.drawerHooks` (ui-extra.js) to `DRAWER_AFTER` in ui-detail.js (fns(task, drawerEl) after renderDrawer), plus `DRAWER_BEFORE` for the two pre-render cases and `Hooks.on("drawer:open" | "drawer:close")`. DRAWER_SECTIONS stays for HTML sections. |
| 2 | Cache resets and render swaps (not overrides) | 11 | `headKey*` 6, `render*` 1, `renderBody*` 2, `refreshSettings` 2 | `headKey = null` (6 files) drops ui-base's header cache; wave10-ui swaps renderBody / refreshSettings for no-ops while it renders Settings off-screen; i18n-extra re-renders after a language change. | `invalidateHeader()` in ui-base.js; `withoutRender(fn)` in ui-base.js (a depth counter render/renderBody/refreshSettings respect); `Hooks.on("i18n:changed")`. |
| 3 | Menus, rows and toolbars | 15 | `renderBulkBar` 2, `calTitle` 1, `sortTasks` 1, `listToolbarHTML` 1, `taskMenuExtrasHTML` 2, `runTaskMenuExtra` 2, `forecastData` 1, `rowHTML` 1, `nestedRowsHTML` 1, `linkTaskPicker` 1, `kbBucketMenuExtra` 1, `typingIn` 1 | Append items to the task menu / bulk bar / kanban bucket menu and run them; post-process row HTML (Markdown titles) and nested rows; add sort keys; extend the forecast; widen typingIn. | `TASK_MENU.push({html(task), run(op, task)})` replacing taskMenuExtrasHTML/runTaskMenuExtra; the existing `BULK_EXTRA` (main.js) for the bulk bar; `BUCKET_MENU` registry; `Pipes` "row:html", "rows:nested", "tasks:sort", "forecast", "cal:title", "toolbar:html"; `TYPING_TARGETS` registry for typingIn. |
| 3 | Markdown rendering | 6 | `notesMarkdownHTML` 4, `notesMarkdownHTML*` 1, `mdFallback*` 1 | Pre- or post-process the notes Markdown HTML (tables, attachment images, page links, previews, mermaid / math) or swap the fallback renderer. | `Pipes.add("md:src" | "md:html", fn, prio)` run inside notesMarkdownHTML (parity.js → tasks/markdown-notes.js); `MD_FALLBACK` setter. The wave11-sec sanitiser stays last (prio SECURITY, step batch 7). |
| 3 | Derived lists | 5 | `allTags` 1, `allContexts` 1, `createProject` 1, `updateTask` 1, `areaFiltered` 1 | Add dropped tags / contexts to the lists; widen the area filter to nested areas; default fields on new projects and task patches. | `Pipes` "tags:all", "contexts:all", "areas:filtered"; `Store.intercept` (exists, js/store.js) for default fields on project create / task update. |
| 4 | Quick add, capture and search parsing | 11 | `parseQuick` 3, `submitQuickAdd` 2, `openCapture` 1, `fieldsFromParsed` 2, `pxDictAppend` 1, `previewChips` 1, `compileSearchQuery` 1 | Guard or pre-process the quick-add text (Todoist #Inbox, estimates, token switches), add fields after parsing, run extras on submit, relabel preview chips, route search to the query language, redirect dictation. | A quick-add pipeline in core/parse use sites: `QuickAdd.on("text" | "parsed" | "fields" | "submit", fn)`; `SEARCH_DIALECTS` registry (first that claims the query wins, W11Query first); `DICTATION_TARGETS` registry. |
| 4 | Calendar events and reminders | 15 | `TRELLIS_CALENDAR_OVERLAYS` 1, `pxNormEvents` 1, `listCalEvents` 2, `pxAllEvents` 1, `calCapHTML` 1, `eventToTask` 1, `activeReminderTimes` 3, `checkReminders` 1, `calItems` 1, `calEventsTodayHTML` 1, `calEventsDayHTML` 1, `w7dLunarOf` 1 | Filter or extend calendar event lists (hidden feeds, categories, time zones), event → task copies; add or drop reminder times (date-only times, per-task time zone, workspace isolation, sandbox). | `Pipes` "cal:events", "cal:items", "cal:dayHTML", "reminders:times"; the existing `TRELLIS_CALENDAR_OVERLAYS` array used by push only; `LUNAR_LABELS` provider; `Hooks.on("event:toTask")`. |
| 5 | Time tracking | 6 | `pomoFinish` 1, `spStart` 3, `spStop` 2 | Note the tracked task before / after start and stop (presence across devices, live push, focus records). | `Hooks.on("tracking:start" | "tracking:stop" | "pomo:finish", fn)` emitted by ui-sp.js / ui-views.js. |
| 5 | Attachment storage | 5 | `uploadFiles` 1, `attSrc` 2, `localAttach` 2 | Resolve where an attachment's bytes live (IndexedDB, sync server, Dropbox) and where new files go. | `ATTACHMENT_STORES` registry: `{id, claims(att), src(att), put(task, files)}`, tried in priority order (server before local). |
| 5 | Task and project lifecycle | 12 | `completeTask` 4, `completeProject*` 1, `dropOnStatus` 2, `trashTask` 1, `reopenTask` 1, `nextActionPrompt` 2, `trellisUrlAction` 1 | Veto or redirect completion (uncompletable tasks, in-place repeats, subtasks), act after completion / reopening (Jira, Obsidian), confirm trash, drop on sidebar lists, skip the next-action prompt, add URL actions. | The existing `COMPLETE_HOOKS` (core.js) for after-completion; new `Hooks.on("task:beforeComplete", fn)` returning false to veto or a replacement result; `Hooks.on("task:reopened")`, `"task:beforeTrash"`; `DROP_TARGETS` registry; `NEXT_ACTION_SKIP` predicates; `URL_ACTIONS` registry. |
| 6 | Modals, routes, settings, plug-ins | 13 | `openModal` 3, `reflectionCard` 1, `OXPLG_BOOT` 3, `go` 3, `toast` 1, `saveSettings` 1, `GX_SRC_LABELS` 1 | Decorate specific modal forms after they open; clear selection / blur on route change; turn save-failure toasts into a banner; push prefs after a settings save; append plug-in boot code; add issue-source labels. | `MODAL_AFTER.push({form: "pj-project", fn})`; `Hooks.on("route:change", {from, to})` from go(); `Pipes` "toast" (may swallow); `Store.on` settings changes (exists); `PLUGIN_BOOT.push(code)`; `GX.SOURCES` labels (exists, integrations-extra.js). |
| 6 | Data, sync and sandbox | 12 | `saveTask` 3, `render` 2, `renderBody` 1, `applySnapshot` 2, `store*` 1, `syncNow` 2, `recoverySnapshot` 1 | Reconcile Plane states on save, stamp mentions, mark calendar edits; normalise workspaces after applySnapshot or render; isolated workspaces and the sandbox (no sync, no reminders, store swapped for a no-op). | `Store.intercept` / `Store.on` (exist, js/store.js) for save-time changes; `Hooks.on("sync:before" | "sync:after")` from syncNow / applySnapshot; a `Sandbox.active` flag that core.js, sync.js and reminders.js check instead of three guards; `Store.withView` (exists) for the render-time workspace normalisation. |
| 7 | Render passes and windowed lists (wave11-perf) | 20 | `render` 1, `renderBody` 2, `renderSide` 2, `renderDrawer` 1, `saveTask` 1, `saveTaskSoon` 1, `persistTask` 1, `createTask` 1, `trashTask` 1, `purgeTask` 1, `restoreTask` 1, `applySnapshot` 1, `migrateIfNeeded` 1, `inAllWorkspaces` 1, `wsAllScope` 1, `counts` 1, `rowHTML` 1, `kbMove` 1 | One scan of S.tasks per render pass (memo dropped by every write) and windowed rows: wraps every render entry point and every task write. | Built into core: `renderPass(fn)` in ui-base.js used by render / renderBody / renderSide / renderDrawer; the memo drops on `Store.on` change sets (every write already goes through Store); `ROW_WINDOW` hook in rowHTML; `Hooks.on("kb:moved")`. |
| 7 | Security interceptors (wave11-sec) | 3 | `notesMarkdownHTML` 1, `toast` 1, `dlog` 1 | Sanitise all Markdown HTML last, redact secrets from toasts and the debug log. | `Pipes` "md:html" / "toast" / "dlog" at prio SECURITY (always last); the same file also wraps window.fetch and console (not counted by arch-metrics) — leave those as documented, sanctioned interceptors. |

Notes on the risky batches:

- **Batch 5, lifecycle.** `completeTask` has four wrappers that veto or redirect: uncompletable tasks, in-place
  repeats, subtasks first, Jira write-back. Their order decides which wins. Convert them to `Hooks.ask("task:beforeComplete")`
  with explicit priorities that reproduce the current chain. In load order the chain is integrations, ui-todo-tt,
  wave5-ui, wave9-data, with the outermost (wave9-data) asked first. The suites to run are taskwarrior*, todo-tt,
  wave5-ui, wave9-data and integrations.
- **Batch 6, data.** wave5-big's sandbox swaps `store` and guards `syncNow` / `recoverySnapshot` / `checkReminders`.
  Replace this with one `Sandbox.active` flag that core.js, sync.js and reminders.js read, plus an origin `"sandbox"`
  on Store writes (Store already has origins). org-extra's `render` / `renderBody` guards (scope depth) and
  `applySnapshot` normalisation become a Store view refresh (`Store.refreshView`, which exists) and a `withoutRender`
  depth from batch 2.
- **Batch 7, perf and security.** wave11-perf wraps every render entry point and 12 write functions to keep one task
  scan per pass. Move that into core: `renderPass(fn)` used by render / renderBody / renderSide / renderDrawer, and a
  memo dropped by `Store.on` (every write already goes through Store, so the 12 write wrappers go away). Keep
  wave11-sec's sanitiser as the `Pipes.SECURITY` stage of `md:html`. `window.fetch` and console wrapping are
  intentional interceptors that arch-metrics does not count. Document them; do not convert them.

The full site list per group, in load order, with the heuristic tag:

- **Sidebar** (batch 1): `renderSide` ui-todo-tt.js:490 after; `renderSide` org-extra.js:565 after; `renderSide` wave5-data.js:341 after; `renderSide` wave6-ui.js:578 after; `renderSide` appflowy-pages.js:718 after; `renderSide` wave9-data.js:595 after; `renderSide` zettel.js:1019 after; `renderSide` wave11-notes.js:763 after; `renderSide` wave11-search.js:709 after; `renderSide` lookfeel.js:160 after
- **Alerts, break reminders, Super Productivity settings** (batch 1): `renderAlerts` wave5-ui.js:286 after; `spSettingsHTML` wave5-ui.js:294 after; `chime` wave5-ui.js:312 other; `renderAlerts` wave6-ui.js:432 after; `spSettingsHTML` wave6-ui.js:440 after; `sysNotify` wave7-ui.js:139 pass; `spBreakAlertFx` wave7-ui.js:159 around; `renderAlerts` wave7-ui.js:165 after; `spSettingsHTML` wave7-ui.js:170 after
- **Command palette and help** (batch 1): `helpModal` ui-extra.js:872 after; `helpModal` wave6-ui.js:334 after; `helpModal` wave7-ui.js:337 after; `PAL_EXTRA` wave7-data.js:208 guard; `openPalette*` wave7-data.js:210 other; `openPalette` wave7-data.js:210 guard; `PAL_EXTRA` zettel.js:1050 replace; `PAL_EXTRA` wave10-ui.js:158 guard; `openPalette` wave10-ui.js:162 pass; `openPalette*` wave10-ui.js:163 other; `PAL_EXTRA` wave11-notes.js:755 replace
- **Task drawer** (batch 2): `renderDrawer` fixes-data.js:135 after; `renderDrawer` fixes-ui.js:32 after; `openDrawer` ui-extra.js:321 pass; `closeDrawer` ui-extra.js:570 after; `renderDrawer` ui-extra.js:574 after; `openDrawer` org-extra.js:387 pass; `renderDrawer` wave5-big.js:1079 after; `renderDrawer` wave5-ui.js:441 after; `renderDrawer` wave6-ui.js:71 after; `renderDrawer` wave7-ui.js:220 before; `renderDrawer` appflowy-editor.js:2046 before; `renderDrawer` appflowy-ai.js:439 after; `closeDrawer` wave9-ui.js:409 pass; `openDrawer` wave9-ui.js:412 pass; `renderDrawer` wave9-ai.js:132 after
- **Cache resets and render swaps (not overrides)** (batch 2): `headKey*` ui-todo-tt.js:521 other; `render*` i18n-extra.js:213 other; `headKey*` wave5-data.js:84 other; `headKey*` appflowy-ai.js:135 other; `headKey*` appflowy-ai.js:897 other; `headKey*` wave9-ai.js:301 other; `renderBody*` wave10-ui.js:53 other; `refreshSettings` wave10-ui.js:53 other; `renderBody*` wave10-ui.js:73 other; `refreshSettings` wave10-ui.js:73 other; `headKey*` platform.js:825 other
- **Menus, rows and toolbars** (batch 3): `renderBulkBar` mindwtr-gaps.js:641 after; `calTitle` ui-todo-tt.js:133 guard; `sortTasks` ui-todo-tt.js:507 after; `listToolbarHTML` ui-todo-tt.js:514 after; `taskMenuExtrasHTML` fixes-ui.js:389 after; `runTaskMenuExtra` fixes-ui.js:397 guard; `forecastData` org-extra.js:635 after; `rowHTML` wave6-ui.js:42 after; `nestedRowsHTML` wave7-ui.js:444 pass; `taskMenuExtrasHTML` wave7-data.js:216 after; `runTaskMenuExtra` wave7-data.js:225 guard; `linkTaskPicker` appflowy-pages.js:761 after; `kbBucketMenuExtra` appflowy-db.js:826 other; `typingIn` wave9-ui.js:84 before; `renderBulkBar` wave9-ui.js:438 after
- **Markdown rendering** (batch 3): `notesMarkdownHTML` mindwtr-gaps.js:633 after; `notesMarkdownHTML` wave5-big.js:851 guard; `notesMarkdownHTML` wave6-ui.js:497 guard; `notesMarkdownHTML*` appflowy-editor.js:2054 other; `mdFallback*` appflowy-editor.js:2055 other; `notesMarkdownHTML` appflowy-pages.js:754 guard
- **Derived lists** (batch 3): `allTags` fixes-data.js:209 after; `allContexts` fixes-data.js:210 after; `createProject` fixes-data.js:285 pass; `updateTask` wave9-data.js:301 pass; `areaFiltered` wave9-data.js:605 pass
- **Quick add, capture and search parsing** (batch 4): `parseQuick` mindwtr-gaps.js:697 pass; `parseQuick` ui-extra.js:706 other; `submitQuickAdd` ui-extra.js:752 after; `openCapture` ui-extra.js:753 pass; `parseQuick` wave5-ui.js:71 pass; `fieldsFromParsed` wave5-ui.js:86 after; `submitQuickAdd` wave5-ui.js:215 before; `pxDictAppend` appflowy-ai.js:650 pass; `fieldsFromParsed` wave9-data.js:309 after; `previewChips` wave9-ai.js:81 pass; `compileSearchQuery` wave11-search.js:590 pass
- **Calendar events and reminders** (batch 4): `TRELLIS_CALENDAR_OVERLAYS` views-extra.js:318 other; `pxNormEvents` integrations-extra.js:901 pass; `listCalEvents` integrations-extra.js:1046 guard; `pxAllEvents` integrations-extra.js:1047 guard; `calCapHTML` integrations-extra.js:1049 around; `eventToTask` integrations-extra.js:1147 other; `activeReminderTimes` wave5-big.js:308 guard; `checkReminders` wave5-big.js:408 guard; `activeReminderTimes` wave5-big.js:429 after; `calItems` wave5-big.js:434 after; `listCalEvents` wave9-data.js:330 after; `calEventsTodayHTML` wave9-data.js:336 replace; `calEventsDayHTML` wave9-data.js:336 replace; `w7dLunarOf` wave10-ui.js:326 other; `activeReminderTimes` wave10-data.js:57 after
- **Time tracking** (batch 5): `pomoFinish` ui-todo-tt.js:320 before; `spStart` wave7-data.js:103 before; `spStart` wave9-data.js:726 replace; `spStop` wave9-data.js:726 replace; `spStart` wave10-data.js:368 before; `spStop` wave10-data.js:368 before
- **Attachment storage** (batch 5): `uploadFiles` mindwtr-gaps.js:590 guard; `attSrc` wave7-data.js:411 guard; `localAttach` wave7-data.js:415 guard; `attSrc` wave10-data.js:214 guard; `localAttach` wave10-data.js:222 before
- **Task and project lifecycle** (batch 5): `completeTask` integrations.js:882 before; `completeProject*` ui-plan.js:245 other; `dropOnStatus` ui-todo-tt.js:152 other; `completeTask` ui-todo-tt.js:440 before; `trashTask` fixes-data.js:192 guard; `dropOnStatus` fixes-ui.js:91 other; `reopenTask` wave5-big.js:776 after; `completeTask` wave5-ui.js:94 guard; `nextActionPrompt` wave5-data.js:254 guard; `trellisUrlAction` wave5-data.js:302 guard; `nextActionPrompt` wave6-data.js:49 guard; `completeTask` wave9-data.js:520 pass
- **Modals, routes, settings, plug-ins** (batch 6): `openModal` fixes-data.js:292 after; `reflectionCard` fixes-ui.js:176 other; `openModal` org-extra.js:599 after; `openModal` wave5-data.js:258 after; `OXPLG_BOOT` wave6-data.js:218 other; `OXPLG_BOOT` wave7-data.js:205 guard; `go` wave9-ui.js:71 pass; `go` wave9-ui.js:428 pass; `OXPLG_BOOT` wave9-data.js:274 other; `toast` wave10-ui.js:246 guard; `go` wave10-ui.js:286 before; `saveSettings` wave10-int.js:448 after; `GX_SRC_LABELS` wave10-int.js:510 other
- **Data, sync and sandbox** (batch 6): `saveTask` ui-plane.js:289 other; `render` org-extra.js:310 guard; `renderBody` org-extra.js:311 guard; `applySnapshot` org-extra.js:326 after; `saveTask` integrations-extra.js:872 after; `applySnapshot` wave5-big.js:274 guard; `store*` wave5-big.js:386 other; `syncNow` wave5-big.js:406 guard; `recoverySnapshot` wave5-big.js:407 guard; `saveTask` wave5-big.js:474 pass; `render` wave5-big.js:1078 after; `syncNow` wave10-data.js:278 after
- **Render passes and windowed lists (wave11-perf)** (batch 7): `render` wave11-perf.js:37 around; `renderBody` wave11-perf.js:37 around; `renderSide` wave11-perf.js:37 around; `renderDrawer` wave11-perf.js:37 around; `saveTask` wave11-perf.js:39 around; `saveTaskSoon` wave11-perf.js:39 around; `persistTask` wave11-perf.js:39 around; `createTask` wave11-perf.js:39 around; `trashTask` wave11-perf.js:39 around; `purgeTask` wave11-perf.js:39 around; `restoreTask` wave11-perf.js:39 around; `applySnapshot` wave11-perf.js:39 around; `migrateIfNeeded` wave11-perf.js:39 around; `inAllWorkspaces` wave11-perf.js:39 around; `wsAllScope` wave11-perf.js:39 around; `counts` wave11-perf.js:42 pass; `rowHTML` wave11-perf.js:91 pass; `renderBody` wave11-perf.js:131 around; `renderSide` wave11-perf.js:153 around; `kbMove` wave11-perf.js:158 after
- **Security interceptors (wave11-sec)** (batch 7): `notesMarkdownHTML` wave11-sec.js:122 other; `toast` wave11-sec.js:237 guard; `dlog` wave11-sec.js:244 pass

## 7. Risks

1. **Silent fallbacks hide broken paths.** This is the biggest risk in steps 2 and 3. A wrong path often does not fail;
   it quietly drops code:
   - the try-wrapped `importScripts` in the service worker;
   - build-web's existence checks (a wrong `trellis-sync-http.js` path injects a second provider);
   - `vendor.js` skipping missing OPTIONAL files;
   - test harness lists filtered by `existsSync`, and `try { require }` tests that skip asserts;
   - typeof guards (1,688 of them) that turn a missing global into a missing feature.

   Mitigation:
   - fix each of these to fail loudly in the commit that moves its file (2.2);
   - diff the PWA precache list and `server/vendor` before and after;
   - compare `node scripts/codemap.js --json` globals before and after each step: every global must still be defined,
     by the planned file.
2. **Load order inside step 3.**
   - Sections moving past other files: 37 have names to check (appendix C).
   - Registry order is visible: Settings sections, drawer sections, row chips and sidebar items render in push order.
     Moving a section can reorder the UI even when no name breaks.
   - Rule 3.1.7: check, record, or keep the section at its slot.
3. **Shared IIFE locals.** A split section may rely on a local defined in another section of the same IIFE (a cache, a
   `W` hook object, a `pend` state). Copying a stateful local into two files splits the state. Before splitting, grep
   each local the section uses. If it is mutable, it moves to the file that owns the state, and the others reach it
   through that file's namespace.
4. **Start-up weight.** Step 2 uses about 4.5 KB of the 22.7 KB headroom. Step 3's 136 files cost about 35 KB, offset
   by moving 58 KB of history headers out. Measure after each commit (section 3.3).
5. **Wrapper order in step 5.** Converting "guard" or "before" wrappers to registrations reverses their order unless
   priorities say otherwise. This matters most for `completeTask`, `parseQuick`, `notesMarkdownHTML` and
   `activeReminderTimes`. Convert one function at a time, and run the suites that named it (CODEMAP lists the tests
   per file).
6. **The artifact and other branches.** Every path changes, so the claude.ai artifact needs a full republish (2.2,
   item 14). Branches open across step 2 conflict on every moved file: merge or rebase them before step 2, or replay
   them with `git mv` awareness (`git log --follow`, `-M`).
7. **Server coupling.** `server/src` requires vendored app files by flat name (`vendor/wave5-big.js`,
   `vendor/integrations-extra.js`, `vendor/wave10-int.js`, `vendor/wave12-sources.js`). Keep the flat vendored names
   until the commit that updates `server/src`, and run the server tests every time.
8. **CODEMAP drift.** `docs/CODEMAP.md` depends on every test file too (its "Tests" lines). Adding a test that names a
   script makes `--check` fail until `node scripts/codemap.js` is rerun. That is intended: the map stays true.

## Appendix A. Areas file

`scripts/codemap-areas.json`:

- `areas`: id, folder, title, why.
- `files`: path → `{area, to | split, note}`.
- `split`: grab-bag path → `{default, prelude, level, note, blocks: [{match, to, note, checked}]}`. `match` is a
  case-insensitive regular expression on the section title found in the source.

`node scripts/codemap.js --check` fails if a script has no area, if the file names a missing script, or if the map is
stale. After each step-2 move or step-3 split, edit the file, then regenerate.

## Appendix B. Step 3 targets (snapshot at 608d027)

"Loads at" is the start-up slot the new file takes (#n), or the existing file it is appended to. The live version,
with each section's line range, is CODEMAP.md's split map.

| Target | Kind | Sources (sections) | Loads at |
|---|---|---|---|
| `js/ai/chat.js` | new | wave10-ai.js ×2 | #74 |
| `js/ai/copilot.js` | new | wave9-ai.js ×2, parity.js ×1 | #70 |
| `js/ai/dictation.js` | new | wave5-ui.js ×1, wave9-ai.js ×1, parity.js ×1 | #56 |
| `js/ai/stt-offline.js` | new | wave13-cal-more.js ×1 | lazy (wave13-cal.js) |
| `js/ai/voice-capture.js` | new | wave10-ai.js ×1 | #74 |
| `js/calendar/calendar-url.js` | new | wave5-data.js ×1, mindwtr-gaps.js ×1 | #44 |
| `js/calendar/external-calendars.js` | new | integrations-extra.js ×4 | #54 |
| `js/calendar/google-overlay.js` | new | parity.js ×1 | #36 |
| `js/calendar/holidays.js` | new | wave6-ui.js ×2, wave7-ui.js ×3, org-extra.js ×2 | #58 |
| `js/calendar/lunar.js` | appended to `js/wave7-lunar.js` | wave7-data.js ×1, wave10-ui.js ×1 | #61 |
| `js/calendar/subscriptions.js` | new | wave6-data.js ×1, wave9-data.js ×1, views-extra.js ×1 | #51 |
| `js/calendar/two-way-sync.js` | new | integrations-extra.js ×3 | #54 |
| `js/core/debug-log.js` | new | mindwtr-gaps.js ×1 | #44 |
| `js/core/render-fixes.js` | new | wave9-ui.js ×1 | #67 |
| `js/core/render-perf.js` | new | wave11-perf.js ×4 | #78 |
| `js/core/sandbox.js` | new | wave5-big.js ×1, wave6-ui.js ×1 | #55 |
| `js/core/save-safety.js` | new | wave10-ui.js ×1, fixes-data.js ×1 | #72 |
| `js/core/url-scheme.js` | new | fixes-ui.js ×1 | #48 |
| `js/i18n/leftovers.js` | new | wave9-ai.js ×1 | #70 |
| `js/integrations/accounts.js` | new | integrations-extra.js ×1 | #54 |
| `js/integrations/automation.js` | new | wave10-int.js ×1 | #75 |
| `js/integrations/connector-helper.js` | new | parity.js ×1 | #36 |
| `js/integrations/email-capture.js` | new | parity.js ×1 | #36 |
| `js/integrations/http-oauth.js` | new | integrations-extra.js ×2 | #54 |
| `js/integrations/issue-providers.js` | new | wave10-int.js ×8, wave12-ui.js ×2 | #85 |
| `js/integrations/issue-sources.js` | new | wave5-big.js ×2 | #55 |
| `js/integrations/microsoft-planner.js` | new | wave6-data.js ×1, wave9-data.js ×1 | #69 |
| `js/integrations/obsidian-vault.js` | new | wave5-big.js ×2 | #55 |
| `js/integrations/plugin-catalogue.js` | new | wave7-data.js ×1 | #62 |
| `js/integrations/plugin-objects.js` | new | wave9-data.js ×2 | #69 |
| `js/integrations/plugin-packages.js` | new | wave10-int.js ×2 | #75 |
| `js/integrations/plugins-api.js` | new | wave5-big.js ×1, wave6-data.js ×2, wave7-data.js ×2 | #62 |
| `js/integrations/plugins.js` | new | org-extra.js ×2 | #53 |
| `js/integrations/task-sources.js` | new | integrations-extra.js ×5 | #54 |
| `js/io/backups.js` | new | io-extra.js ×2 | #49 |
| `js/io/export-formats.js` | new | io-extra.js ×2 | #49 |
| `js/io/export-zip.js` | new | wave9-data.js ×1 | #69 |
| `js/io/import-ui.js` | new | io-extra.js ×6 | #49 |
| `js/io/importers-more.js` | new | io-extra.js ×12 | #49 |
| `js/io/outlook-tasks.js` | new | wave13-cal-more.js ×1 | lazy (wave13-cal.js) |
| `js/io/pdf-export.js` | new | wave9-pages.js ×1, wave10-ai.js ×1 | #68 |
| `js/io/pdf-writer.js` | new | wave9-pages.js ×2 | #68 |
| `js/io/recovery-snapshots.js` | new | mindwtr-gaps.js ×1 | #44 |
| `js/io/sign-in-import.js` | new | wave5-big.js ×2, wave7-data.js ×1 | #55 |
| `js/notes/citations-core.js` | new | wave11-search.js ×4 | #77 |
| `js/notes/citations.js` | new | wave11-search.js ×5, wave12-notes.js ×1 | #84 |
| `js/notes/csl.js` | new | wave12-notes.js ×1 | #84 |
| `js/notes/docs-editor.js` | appended to `js/docs-editor.js` | docs-r2.js ×1 | #100 |
| `js/notes/docs-embeds.js` | appended to `js/docs-embeds.js` | docs-r2.js ×1 | #99 |
| `js/notes/docs-io.js` | appended to `js/docs-io.js` | docs-r2.js ×1 | #102 |
| `js/notes/docs-views.js` | new | docs-r2.js ×4 | #104 |
| `js/notes/editor-tables.js` | new | wave9-ui.js ×4 | #67 |
| `js/notes/footnotes-and-queries.js` | new | wave12-notes.js ×1 | #84 |
| `js/notes/link-previews.js` | new | wave9-pages.js ×1, wave10-ai.js ×1 | #68 |
| `js/notes/mentions.js` | new | wave9-ai.js ×1 | #70 |
| `js/notes/pages-store.js` | new | wave9-pages.js ×3 | #68 |
| `js/notes/search-query.js` | new | wave11-search.js ×5 | #77 |
| `js/notes/search.js` | new | wave11-search.js ×9 | #77 |
| `js/notes/templates-and-daily.js` | new | wave11-notes.js ×6 | #76 |
| `js/notes/wikilinks.js` | new | wave11-notes.js ×2 | #76 |
| `js/notes/zettel-tools.js` | new | wave12-notes.js ×8 | #84 |
| `js/plane/cycle-module-pages.js` | appended to `js/plane-pages.js` | plane-r2.js ×1 | #88 |
| `js/plane/home-analytics.js` | appended to `js/plane-home.js` | plane-r2.js ×1 | #91 |
| `js/plane/importers.js` | appended to `js/plane-import.js` | plane-r2.js ×1 | #92 |
| `js/plane/required-and-updates.js` | new | plane-r2.js ×4 | #93 |
| `js/platform/web-push.js` | new | wave10-int.js ×2 | #75 |
| `js/projects/activity-log.js` | new | org-extra.js ×2 | #53 |
| `js/projects/area-page.js` | new | wave12-ui.js ×1 | #85 |
| `js/projects/bookmarks.js` | new | wave5-big.js ×1, org-extra.js ×1 | #55 |
| `js/projects/database-calendar.js` | new | wave9-ui.js ×1 | #67 |
| `js/projects/nested-areas.js` | new | wave9-data.js ×1 | #69 |
| `js/projects/perspectives.js` | new | org-extra.js ×1 | #53 |
| `js/projects/project-completion.js` | new | fixes-data.js ×1 | #47 |
| `js/projects/project-cover.js` | new | wave9-ui.js ×1 | #67 |
| `js/projects/project-menu.js` | new | mindwtr-gaps.js ×3 | #44 |
| `js/projects/project-pickers.js` | new | wave6-ui.js ×1, fixes-ui.js ×1 | #48 |
| `js/projects/project-views.js` | new | views-extra.js ×1 | #51 |
| `js/projects/sections.js` | new | wave6-ui.js ×1, wave9-ui.js ×1, fixes-ui.js ×1, org-extra.js ×1 | #58 |
| `js/projects/sidebar-drag.js` | new | wave6-ui.js ×1, wave7-ui.js ×1 | #60 |
| `js/projects/single-action-lists.js` | new | wave5-data.js ×1 | #57 |
| `js/projects/tags.js` | new | fixes-data.js ×1, org-extra.js ×4 | #53 |
| `js/projects/workspace-isolation.js` | new | wave5-big.js ×5 | #55 |
| `js/projects/workspaces.js` | new | org-extra.js ×5 | #53 |
| `js/review/contexts-step.js` | new | wave13-e.js ×3 | lazy (ui-base.js) |
| `js/review/next-action.js` | new | wave5-ui.js ×1, wave6-data.js ×1 | #59 |
| `js/review/reflection-card.js` | new | fixes-ui.js ×1 | #48 |
| `js/security/redaction.js` | new | wave11-sec.js ×1 | #79 |
| `js/security/sanitizer.js` | new | wave11-sec.js ×3 | #79 |
| `js/settings/display-options.js` | new | wave10-ui.js ×1, fixes-ui.js ×1, parity.js ×1, mindwtr-gaps.js ×1 | #44 |
| `js/settings/key-rebinding.js` | new | ui-extra.js ×1 | #52 |
| `js/settings/list-backgrounds.js` | new | wave7-data.js ×1, wave9-pages.js ×1 | #62 |
| `js/settings/list-themes.js` | new | ui-extra.js ×3 | #52 |
| `js/settings/look-presets.js` | new | wave12-ui.js ×3 | #85 |
| `js/settings/quick-tour.js` | new | wave7-ui.js ×1, wave9-ui.js ×1 | #60 |
| `js/settings/settings-search.js` | new | wave10-ui.js ×3 | #72 |
| `js/sync/auto-sync.js` | new | integrations-extra.js ×1 | #54 |
| `js/sync/dropbox-files.js` | new | wave13-cal-more.js ×1 | lazy (wave13-cal.js) |
| `js/sync/encryption.js` | new | parity.js ×1 | #36 |
| `js/sync/file-providers.js` | new | integrations-extra.js ×3 | #54 |
| `js/sync/live-push.js` | new | wave10-data.js ×2, wave11-perf.js ×1 | #73 |
| `js/sync/move-guard.js` | new | wave13-e.js ×1 | lazy (ui-base.js) |
| `js/sync/server-api.js` | new | wave9-pages.js ×2, wave10-int.js ×1 | #68 |
| `js/sync/server-on-web.js` | new | wave5-data.js ×3, wave6-data.js ×1 | #59 |
| `js/sync/sync-safety.js` | new | wave11-sec.js ×2 | #79 |
| `js/sync/sync-settings.js` | new | parity.js ×3, org-extra.js ×1 | #36 |
| `js/tasks/attachments-server.js` | new | wave10-data.js ×1 | #73 |
| `js/tasks/attachments.js` | new | wave7-data.js ×1, fixes-data.js ×3, views-extra.js ×1 | #47 |
| `js/tasks/checklist.js` | new | wave6-ui.js ×1, wave7-ui.js ×1, wave9-ui.js ×1 | #60 |
| `js/tasks/comments.js` | new | wave5-big.js ×1 | #55 |
| `js/tasks/dates.js` | new | wave5-ui.js ×1, wave6-ui.js ×1, wave9-data.js ×1, wave10-ui.js ×1, fixes-data.js ×2 | #47 |
| `js/tasks/drag-to-lists.js` | new | fixes-ui.js ×2, mindwtr-gaps.js ×1 | #48 |
| `js/tasks/editor-layout.js` | new | ui-extra.js ×1 | #52 |
| `js/tasks/habits-and-focus.js` | new | wave5-ui.js ×1 | #56 |
| `js/tasks/link-titles-fetch.js` | new | wave13-cal-more.js ×3 | lazy (wave13-cal.js) |
| `js/tasks/link-titles.js` | new | wave13-cal.js ×1 | #109 |
| `js/tasks/markdown-notes.js` | new | parity.js ×1 | #36 |
| `js/tasks/multi-select.js` | new | wave9-ui.js ×1, wave10-ui.js ×2 | #72 |
| `js/tasks/quick-add-tokens.js` | new | ui-extra.js ×1 | #52 |
| `js/tasks/quick-add.js` | new | wave5-ui.js ×5, wave9-ui.js ×1, wave10-ui.js ×1 | #56 |
| `js/tasks/reminder-extras.js` | new | wave5-data.js ×1, wave10-data.js ×1 | #57 |
| `js/tasks/repeat-modes.js` | new | wave9-data.js ×1 | #69 |
| `js/tasks/rich-notes.js` | new | wave5-big.js ×2, wave6-ui.js ×1, ui-extra.js ×1 | #55 |
| `js/tasks/row-order.js` | new | wave5-ui.js ×1, wave7-ui.js ×1, views-extra.js ×1 | #51 |
| `js/tasks/task-menu.js` | new | wave5-ui.js ×1, wave7-data.js ×1, fixes-data.js ×1, fixes-ui.js ×4 | #48 |
| `js/tasks/task-names.js` | new | wave6-ui.js ×1, wave7-ui.js ×1 | #60 |
| `js/tasks/template-gallery.js` | new | wave7-ui.js ×1, wave10-ai.js ×1 | #60 |
| `js/tasks/time-zones.js` | new | wave5-big.js ×2 | #55 |
| `js/tasks/tracking-extras.js` | new | wave5-ui.js ×1, wave5-data.js ×1, wave6-ui.js ×1, wave7-ui.js ×1, wave9-data.js ×1, fixes-data.js ×1, mindwtr-gaps.js ×1 | #58 |
| `js/tasks/tracking-presence.js` | new | wave7-data.js ×1, wave9-data.js ×1 | #62 |
| `js/tasks/trash-and-archive.js` | new | wave9-data.js ×1, mindwtr-gaps.js ×1 | #44 |
| `js/views/boards.js` | new | views-extra.js ×4 | #51 |
| `js/views/cards.js` | new | views-extra.js ×3 | #51 |
| `js/views/contexts-browser.js` | new | mindwtr-gaps.js ×1 | #44 |
| `js/views/filters.js` | new | views-extra.js ×2 | #51 |
| `js/views/focus-page.js` | new | views-extra.js ×1 | #51 |
| `js/views/karma-and-filter-colors.js` | new | wave5-data.js ×1 | #57 |
| `js/views/planner.js` | new | views-extra.js ×1 | #51 |
| `js/views/quick-open.js` | new | wave6-ui.js ×2, wave7-ui.js ×1, wave9-ui.js ×1 | #60 |
| `js/views/reports.js` | new | wave6-ui.js ×1, views-extra.js ×3 | #51 |
| `js/views/search-filters.js` | new | mindwtr-gaps.js ×1 | #44 |
| `js/views/timeline.js` | new | mindwtr-gaps.js ×1 | #44 |
| `js/views/today-board.js` | new | views-extra.js ×1 | #51 |
| `js/whiteboard/edgeless-elements.js` | appended to `js/edgeless-elements.js` | edgeless-r2.js ×1 | #112 |
| `js/whiteboard/edgeless-embeds.js` | new | edgeless-r2.js ×3 | #121 |
| `js/whiteboard/edgeless-export.js` | appended to `js/edgeless-export.js` | edgeless-r2.js ×1 | #117 |
| `js/whiteboard/edgeless-notes.js` | appended to `js/edgeless-notes.js` | edgeless-r2.js ×1 | #114 |

## Appendix C. Sections whose move needs a check (snapshot at 608d027)

| Section | Title | Target | Slot | Names to check |
|---|---|---|---|---|
| `js/wave5-big.js` L535–692 | 5. Plug-ins (OmniFocus 60): wider API and shared plug-ins (j | `js/integrations/plugins-api.js` | #55→#62 | `OXPLG_BOOT`, `SETTINGS_SECTIONS order` |
| `js/wave5-ui.js` L37–63 | 1. PINNED GROUP AT THE TOP (TickTick #39) | `js/tasks/row-order.js` | #56→#51 | `AFTER order` |
| `js/wave5-ui.js` L122–145 | 3. SUGGESTED DAYS BY LOAD (Todoist) | `js/tasks/dates.js` | #56→#47 | `DRAWER_SECTIONS order` |
| `js/wave5-ui.js` L237–361 | 6. SUPER PRODUCTIVITY | `js/tasks/tracking-extras.js` | #56→#58 | `AFTER order` |
| `js/wave5-data.js` L65–91 | 2. CALENDAR URL: A FRESHLY OPENED BOOKMARK KEEPS ITS OWN HAS | `js/calendar/calendar-url.js` | #57→#44 | `AFTER order`, `headKey* (patch order)` |
| `js/wave6-ui.js` L343–357 | 9a. DUE-SOON WINDOW FOR THE APP BADGE (OmniFocus) | `js/tasks/dates.js` | #58→#47 | `VX` |
| `js/wave6-data.js` L97–141 | 3. MICROSOFT PLANNER: default plan + bucket (new tasks are c | `js/integrations/microsoft-planner.js` | #59→#69 | `SETTINGS_SECTIONS order` |
| `js/wave7-ui.js` L30–92 | 1. WEEK NUMBERS (TickTick) AND HOLIDAYS ON EMPTY SCHEDULE DA | `js/calendar/holidays.js` | #60→#58 | `AFTER order` |
| `js/wave7-ui.js` L517–575 | SETTINGS | `js/calendar/holidays.js` | #60→#58 | `SETTINGS_SECTIONS order` |
| `js/wave7-data.js` L374–453 | 6. LARGE LOCAL ATTACHMENTS (TickTick 37): files over 5 MB (u | `js/tasks/attachments.js` | #62→#47 | `DRAWER_SECTIONS order`, `SETTINGS_SECTIONS order`, `SWEEP_HOOKS order` |
| `js/wave7-data.js` L454–465 | 7. DUPLICATE BUTTON ON DONE ROWS (Mindwtr A21): completed ro | `js/tasks/task-menu.js` | #62→#48 | `AFTER order` |
| `js/wave9-ui.js` L91–118 | 2. COMMAND PALETTE PAGES (Enter) AND QUICK OPEN PAGES | `js/views/quick-open.js` | #67→#60 | `AFP` |
| `js/wave9-ui.js` L415–445 | 10. A VISIBLE "SELECT" BUTTON FOR MULTI-SELECT (Mindwtr A15) | `js/tasks/multi-select.js` | #67→#72 | `AFTER order` |
| `js/wave9-ui.js` L477–498 | 12. THINGS KEYS: NEW HEADING AND MOVE WITHOUT BROWSER CLASHE | `js/projects/sections.js` | #67→#58 | `SETTINGS_SECTIONS order` |
| `js/wave9-data.js` L276–320 | 2. DEFAULT TIMES FOR DUE, DEFER AND PLANNED DATES (OmniFocus | `js/tasks/dates.js` | #69→#47 | `fieldsFromParsed (patch order)` |
| `js/wave9-data.js` L321–358 | 3. SHOW OR HIDE ONE SUBSCRIBED CALENDAR IN TODAY AND UPCOMIN | `js/calendar/subscriptions.js` | #69→#51 | `listCalEvents (patch order)` |
| `js/wave9-ai.js` L149–240 | 3. RAMBLE: LIVE VOICE → TRANSCRIPT → SEVERAL TASKS (outside  | `js/ai/dictation.js` | #70→#56 | `AFA` |
| `js/wave10-ui.js` L190–219 | 3. SHOW TASK AGE (Mindwtr A26) | `js/tasks/dates.js` | #72→#47 | `ROW_META order`, `SETTINGS_SECTIONS order` |
| `js/wave10-ui.js` L330–379 | 8. PASTE SEVERAL LINES INTO AN INLINE NEW-TASK FIELD (TickTi | `js/tasks/quick-add.js` | #72→#56 | `W9U` |
| `js/wave10-data.js` L35–78 | 1. DATE-ONLY REMINDERS AT A CHOSEN TIME (Mindwtr A28). setti | `js/tasks/reminder-extras.js` | #73→#57 | `SETTINGS_SECTIONS order` |
| `js/wave10-int.js` L502–538 | 2. Issue providers in Settings → Integrations → Issues | `js/integrations/issue-providers.js` | #75→#85 | `AFTER order` |
| `js/wave11-search.js` L939–985 | bibliography page and settings | `js/notes/citations.js` | #77→#84 | `SETTINGS_SECTIONS order` |
| `js/fixes-data.js` L44–51 | 2. Row play button: plain tracking (default) or a Pomodoro f | `js/tasks/tracking-extras.js` | #47→#58 | `SETTINGS_SECTIONS order` |
| `js/fixes-data.js` L202–235 | 7a. OmniFocus dropped tags | `js/projects/tags.js` | #47→#53 | `AFTER order` |
| `js/fixes-ui.js` L422–462 | 8. Heading actions: Archive heading, Convert to project (Thi | `js/projects/sections.js` | #48→#58 | `AFTER order` |
| `js/parity.js` L262–276 | 3. LIST DENSITY (Ctrl/Cmd+Shift+C cycles) | `js/settings/display-options.js` | #36→#44 | `DENSITIES` |
| `js/mindwtr-gaps.js` L163–175 | 4. Drag tasks onto sidebar status lists (ui-interact.js side | `js/tasks/drag-to-lists.js` | #44→#48 | `STATUS_DROP`, `dropOnStatus` |
| `js/mindwtr-gaps.js` L388–421 | 8. Row play button → Pomodoro focus session (Mindwtr) when t | `js/tasks/tracking-extras.js` | #44→#58 | `AFTER order` |
| `js/plane-r2.js` L88–129 | Home: quick links, dashboards, updates | `js/plane/home-analytics.js` | #93→#91 | `AFTER order` |
| `js/plane-r2.js` L130–155 | project pages | `js/plane/cycle-module-pages.js` | #93→#88 | `BODY order`, `ROUTES order` |
| `js/docs-r2.js` L133–160 | code blocks: line numbers and wrap | `js/notes/docs-editor.js` | #104→#100 | `AFTER order` |
| `js/edgeless-r2.js` L21–52 | frame pictures in pages | `js/whiteboard/edgeless-export.js` | #121→#117 | `AFTER order`, `Store order` |
| `js/ui-extra.js` L206–437 | 2. RICH-TEXT NOTES EDITOR (round-trips to Markdown) | `js/tasks/rich-notes.js` | #52→#55 | `openDrawer (patch order)` |
| `js/org-extra.js` L458–477 | 2. Settings sync groups (Mindwtr 230) | `js/sync/sync-settings.js` | #53→#36 | `SETTINGS_SECTIONS order` |
| `js/org-extra.js` L676–746 | 6. Sections: archive / unarchive and convert to a project (T | `js/projects/sections.js` | #53→#58 | `AFTER order` |
| `js/org-extra.js` L760–788 | 8. Holiday-aware workday repeats (TickTick) | `js/calendar/holidays.js` | #53→#58 | `COMPLETE_HOOKS order`, `SETTINGS_SECTIONS order` |
| `js/org-extra.js` L789–822 | 9. Projects: comments (Todoist 53) and bookmarks (Super Prod | `js/projects/bookmarks.js` | #53→#55 | `AFTER order` |
