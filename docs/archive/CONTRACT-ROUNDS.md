# Trellis module contract, by build round (archive)

**Historical.** This is `app/CONTRACT.md` as it was before restructure step 4 (docs/RESTRUCTURE-PLAN.md section 5), when
it was ordered by build round ("Wave 5 (js/wave5-big.js)" … "Wave 13 E"). The current contract is
[app/CONTRACT.md](../../app/CONTRACT.md), organised by feature; it holds every fact below, moved to the feature that owns
it, with file paths brought up to date (the paths below are the ones of the time: many of those files have since been
moved into feature folders or split, see docs/RESTRUCTURE-PLAN.md and [ROUNDS.md](ROUNDS.md)). Do not edit the copy
below; `node scripts/contract-check.js` checks that every name in it is still in the current contract.

| Old heading | Now in app/CONTRACT.md |
|---|---|
| (top) | 1. Overview → [Clean-room rule](../../app/CONTRACT.md#clean-room-rule) |
| Code layout | 2. Code layout and load order → [Code layout](../../app/CONTRACT.md#code-layout) |
| Module map and layering | 2. Code layout and load order → [Module map and layering](../../app/CONTRACT.md#module-map-and-layering) |
| Store contract | 4. Store contract → [Writes, origins, hooks and views](../../app/CONTRACT.md#writes-origins-hooks-and-views) |
| Date/time representation (everywhere) | 3. Data model → [Date and time representation](../../app/CONTRACT.md#date-and-time-representation); 6. Features → i18n → [Interface language and translations](../../app/CONTRACT.md#interface-language-and-translations) |
| Task (v2 data model) — fields relevant to modules | 3. Data model → [Task](../../app/CONTRACT.md#task) |
| Recurrence Rule | 3. Data model → [Recurrence rule](../../app/CONTRACT.md#recurrence-rule) |
| Project fields (beyond the basics) | 3. Data model → [Project fields](../../app/CONTRACT.md#project-fields) |
| Settings added by the bench-gap work | 3. Data model → [Settings added by the bench-gap work](../../app/CONTRACT.md#settings-added-by-the-bench-gap-work) |
| Workspaces and organisation extras (js/org-extra.js) | 6. Features → projects → [Workspaces](../../app/CONTRACT.md#workspaces); 6. Features → sync → [Settings sync groups](../../app/CONTRACT.md#settings-sync-groups); 6. Features → sync → [settingsMeta format](../../app/CONTRACT.md#settingsmeta-format); 6. Features → sync → [Per-field clocks](../../app/CONTRACT.md#per-field-clocks); 6. Features → sync → [Op log](../../app/CONTRACT.md#op-log); 6. Features → sync → [Open editors](../../app/CONTRACT.md#open-editors); 6. Features → spaces → [The same paragraph, live (co-editing)](../../app/CONTRACT.md#the-same-paragraph-live-co-editing); 6. Features → sync → [Nested arrays and block text](../../app/CONTRACT.md#nested-arrays-and-block-text); 6. Features → sync → [Delta sync](../../app/CONTRACT.md#delta-sync); 6. Features → spaces → [Identity, envelope v4 and the signed roster](../../app/CONTRACT.md#identity-envelope-v4-and-the-signed-roster); 6. Features → spaces → [Peer sync (direct, between one user's devices)](../../app/CONTRACT.md#peer-sync-direct-between-one-users-devices); 6. Features → spaces → [Shared spaces: server](../../app/CONTRACT.md#shared-spaces-server); 6. Features → spaces → [Shared spaces on the device](../../app/CONTRACT.md#shared-spaces-on-the-device); 6. Features → spaces → [End-to-end encrypted spaces](../../app/CONTRACT.md#end-to-end-encrypted-spaces); 3. Data model → [Other fields](../../app/CONTRACT.md#other-fields); 6. Features → integrations → [Plug-ins](../../app/CONTRACT.md#plug-ins) |
| Planning views (js/tasks/planning.js) | 6. Features → tasks → [Planning views](../../app/CONTRACT.md#planning-views) |
| Reminder | 3. Data model → [Reminder](../../app/CONTRACT.md#reminder) |
| Global modules (owner → file) | 2. Code layout and load order → [Global modules (owner → file)](../../app/CONTRACT.md#global-modules-owner-file) |
| Appearance, editor and keyboard (js/ui-extra.js) | 6. Features → settings → [Appearance, editor layout and keyboard](../../app/CONTRACT.md#appearance-editor-layout-and-keyboard) |
| Wave 5 (js/wave5-big.js, prefix w5b) | 6. Features → projects → [Workspace isolation](../../app/CONTRACT.md#workspace-isolation); 6. Features → core → [Sandbox](../../app/CONTRACT.md#sandbox); 6. Features → tasks → [Time zones](../../app/CONTRACT.md#time-zones); 6. Features → tasks → [Comments](../../app/CONTRACT.md#comments); 6. Features → integrations → [Obsidian vault](../../app/CONTRACT.md#obsidian-vault); 6. Features → tasks → [Time tracking](../../app/CONTRACT.md#time-tracking); 6. Features → projects → [Project bookmarks](../../app/CONTRACT.md#project-bookmarks); 6. Features → integrations → [Plug-ins](../../app/CONTRACT.md#plug-ins); 6. Features → tasks → [Rich notes and list background photos](../../app/CONTRACT.md#rich-notes-and-list-background-photos); 6. Features → integrations → [Issue sources](../../app/CONTRACT.md#issue-sources); 6. Features → platform → [Desktop shell commands](../../app/CONTRACT.md#desktop-shell-commands); 6. Features → io → [Imports by signing in](../../app/CONTRACT.md#imports-by-signing-in) |
| Wave 6 UI (js/wave6-ui.js, prefix w6u) | 6. Features → tasks → [Markdown task names](../../app/CONTRACT.md#markdown-task-names); 6. Features → calendar → [Holidays and lunar dates](../../app/CONTRACT.md#holidays-and-lunar-dates); 6. Features → tasks → [Due soon](../../app/CONTRACT.md#due-soon); 6. Features → tasks → [Time tracking](../../app/CONTRACT.md#time-tracking); 6. Features → tasks → [Checklist](../../app/CONTRACT.md#checklist); 6. Features → projects → [Project pickers and sidebar](../../app/CONTRACT.md#project-pickers-and-sidebar); 6. Features → core → [Sandbox](../../app/CONTRACT.md#sandbox); 6. Features → projects → [Headings](../../app/CONTRACT.md#headings); 6. Features → views → [Quick Open](../../app/CONTRACT.md#quick-open); 6. Features → tasks → [Rich notes and list background photos](../../app/CONTRACT.md#rich-notes-and-list-background-photos); 6. Features → tasks → [Quick add](../../app/CONTRACT.md#quick-add) |
| Wave-6 data fixes (js/wave6-data.js, prefix w6d) | 6. Features → tasks → [Time zones](../../app/CONTRACT.md#time-zones); 6. Features → tasks → [Karma](../../app/CONTRACT.md#karma); 6. Features → tasks → [Quick add](../../app/CONTRACT.md#quick-add); 6. Features → review → [Next-action prompt](../../app/CONTRACT.md#next-action-prompt); 6. Features → calendar → [Calendar subscriptions and feeds](../../app/CONTRACT.md#calendar-subscriptions-and-feeds); 6. Features → integrations → [Microsoft Planner and OneDrive](../../app/CONTRACT.md#microsoft-planner-and-onedrive); 6. Features → integrations → [Plug-ins](../../app/CONTRACT.md#plug-ins); 6. Features → sync → [HTTP sync banner](../../app/CONTRACT.md#http-sync-banner); 6. Features → integrations → [Obsidian vault](../../app/CONTRACT.md#obsidian-vault) |
| AppFlowy package D: AI and settings extras (js/ai/ai-writer.js, prefix afa) | 6. Features → ai → [AI writer, providers and AI properties](../../app/CONTRACT.md#ai-writer-providers-and-ai-properties) |
| AppFlowy package B: document pages and the page tree (js/notes/pages.js, prefix afp) | 6. Features → notes → [Document pages and the page tree](../../app/CONTRACT.md#document-pages-and-the-page-tree) |
| AppFlowy package C: user-defined properties and database views (js/projects/database.js, prefix afd) | 6. Features → projects → [User-defined properties and database views](../../app/CONTRACT.md#user-defined-properties-and-database-views) |
| Block editor for notes (js/notes/editor.js, wave 8 package A) | 6. Features → notes → [Block editor](../../app/CONTRACT.md#block-editor) |
| Wave 9 data (js/wave9-data.js, prefix w9d) | 6. Features → tasks → [Repeat modes](../../app/CONTRACT.md#repeat-modes); 6. Features → projects → [Nested areas](../../app/CONTRACT.md#nested-areas); 6. Features → tasks → [Default times](../../app/CONTRACT.md#default-times); 6. Features → calendar → [Calendar subscriptions and feeds](../../app/CONTRACT.md#calendar-subscriptions-and-feeds); 6. Features → tasks → [Time tracking](../../app/CONTRACT.md#time-tracking); 6. Features → views → [Assigned to me](../../app/CONTRACT.md#assigned-to-me); 6. Features → integrations → [Microsoft Planner and OneDrive](../../app/CONTRACT.md#microsoft-planner-and-onedrive); 6. Features → integrations → [Plug-ins](../../app/CONTRACT.md#plug-ins); 6. Features → io → [Backup ZIP](../../app/CONTRACT.md#backup-zip) |
| Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (js/wave9-pages.js, prefix w9p) | 6. Features → notes → [Pages collection](../../app/CONTRACT.md#pages-collection); 6. Features → sync → [Sync server API tokens, previews and blobs](../../app/CONTRACT.md#sync-server-api-tokens-previews-and-blobs); 6. Features → notes → [Link cards and Unsplash](../../app/CONTRACT.md#link-cards-and-unsplash); 6. Features → io → [PDF export](../../app/CONTRACT.md#pdf-export) |
| Zettelkasten (js/notes/zettel.js, prefix zk) | 6. Features → notes → [Slip box (Zettelkasten)](../../app/CONTRACT.md#slip-box-zettelkasten) |
| Wave 10 data (js/wave10-data.js, prefix w10d; server/src/w10-data.js) | 6. Features → tasks → [Date-only reminders](../../app/CONTRACT.md#date-only-reminders); 6. Features → tasks → [Large attachments](../../app/CONTRACT.md#large-attachments); 6. Features → sync → [Live push (server events) and the merge base](../../app/CONTRACT.md#live-push-server-events-and-the-merge-base) |
| Wave 11 search and citations (js/wave11-search.js, prefix w11s) | 6. Features → notes → [Search and citations](../../app/CONTRACT.md#search-and-citations); 6. Features → notes → [Slip box (Zettelkasten)](../../app/CONTRACT.md#slip-box-zettelkasten) |
| Wave 11 notes: templates, daily notes, [[ picker, heading / block links, embeds, aliases (js/wave11-notes.js, prefix w11n) | 6. Features → notes → [Note templates, daily notes, links and aliases](../../app/CONTRACT.md#note-templates-daily-notes-links-and-aliases) |
| Wave 11 performance at scale (js/wave11-perf.js, prefix w11p) | 6. Features → core → [Render performance](../../app/CONTRACT.md#render-performance); 6. Features → i18n → [Interface language and translations](../../app/CONTRACT.md#interface-language-and-translations); 6. Features → sync → [Live upload](../../app/CONTRACT.md#live-upload) |
| Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c) | 6. Features → core → [Script preloads and CSP](../../app/CONTRACT.md#script-preloads-and-csp); 6. Features → core → [Storage seam](../../app/CONTRACT.md#storage-seam); 6. Features → security → [One-time secrets](../../app/CONTRACT.md#one-time-secrets); 6. Features → sync → [Live upload](../../app/CONTRACT.md#live-upload) |
| Wave 12 notes / Zettelkasten (js/wave12-notes.js, prefix w12n; surgical edits in js/notes/zettel.js) | 6. Features → notes → [Slip box (Zettelkasten)](../../app/CONTRACT.md#slip-box-zettelkasten) |
| Office exports: OpenDocument, Word, Excel and LibreOffice conversion (lib/docmodel.js, lib/odf.js, lib/ooxml.js) | 6. Features → notes → [Office export](../../app/CONTRACT.md#office-export) |
| Edgeless whiteboards (js/edgeless*.js, lib/edgeless-model.js, lib/edgeless-geom.js, prefix edg) | 6. Features → whiteboard → [Edgeless whiteboards](../../app/CONTRACT.md#edgeless-whiteboards) |
| Plane gaps (js/plane/views.js PLV, plane-pages.js PLP, plane-items.js PLW, plane-types.js PLT, plane-home.js PLH, plane-import.js PLI; strings plx.*) | 6. Features → plane → [Plane gaps](../../app/CONTRACT.md#plane-gaps) |
| Docs and sharing wave (js/docs-*.js, prefixes dx / dxh / dxp / dxc / dxe / dxk / dxa / dxi / dxo; server/src/publish.js) | 6. Features → notes → [Docs features (history, publish, comments, embeds, views, org)](../../app/CONTRACT.md#docs-features-history-publish-comments-embeds-views-org) |
| Object model (lib/objmodel.js ObjModel, js/objects/objects.js OM, js/objects-ui\|views\|graph\|dates.js OMUI; prefix om, strings om.*) | 6. Features → objects → [Object model](../../app/CONTRACT.md#object-model) |
| Round-2 audit fixes (js/docs-r2.js DXR, js/edgeless-r2.js, js/plane-r2.js PlaneR2; server/src/prsync.js) | 6. Features → notes → [Round-2 additions to docs, objects, whiteboards and Plane](../../app/CONTRACT.md#round-2-additions-to-docs-objects-whiteboards-and-plane) |
| Taskwarrior round-2 follow-up (lib/tw-prio.js TwPrio, lib/tw-r2.js TwR2Lib, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/timers-and-stats-ui.js TW2UI; prefix tw2) | 6. Features → taskwarrior → [Round-2 follow-up: priority, virtual tags, timers](../../app/CONTRACT.md#round-2-follow-up-priority-virtual-tags-timers) |
| Taskwarrior round-3 fixes (js/core/parse.js, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/properties.js, js/taskwarrior/taskwarrior.js fill ahead, server/src/w10-int.js; prefix tw3) | 6. Features → taskwarrior → [Round-3 fixes: filters, bulk gate, occurrences ahead](../../app/CONTRACT.md#round-3-fixes-filters-bulk-gate-occurrences-ahead) |
| Plug-in attributes, user shortcuts and more issue trackers (lib/uda.js TrellisUda, js/taskwarrior/shortcuts.js TW4U, lib/bw-sources.js TrellisBwSources; prefix tw4) | 6. Features → taskwarrior → [Plug-in attributes (UDA) and user shortcuts](../../app/CONTRACT.md#plug-in-attributes-uda-and-user-shortcuts); 6. Features → integrations → [Issue sources](../../app/CONTRACT.md#issue-sources) |
| Red team round 12 (js/io-extra.js imports, js/taskwarrior/undo.js TWJ, js/org-extra.js OrgWs.hold, js/core/main.js, js/mindwtr-gaps.js) | 6. Features → io → [Import workspace, undo and recovery (red team round 12)](../../app/CONTRACT.md#import-workspace-undo-and-recovery-red-team-round-12); 6. Features → taskwarrior → [Undo journal and timers (red team round 12)](../../app/CONTRACT.md#undo-journal-and-timers-red-team-round-12) |
| App lock (lib/applock.js AppLockCore, js/security/applock.js AppLock; prefix lk, strings lock.*) | 6. Features → security → [App lock](../../app/CONTRACT.md#app-lock) |
| Files as objects (lib/fileobj.js FileObj, js/objects/files.js FilesUI; prefix fo, strings om.f*) | 6. Features → objects → [Files as objects](../../app/CONTRACT.md#files-as-objects) |
| Round 10 (clean-room build) — wave D: server and native shells (js/platform/native-shell.js W13D; prefix w13d, strings w13d.*) | 6. Features → platform → [Native shells: server and desktop features (W13D)](../../app/CONTRACT.md#native-shells-server-and-desktop-features-w13d); 6. Features → objects → [Files as objects](../../app/CONTRACT.md#files-as-objects) |
| Module notes kept out of start-up files | 4. Store contract → [Store module notes](../../app/CONTRACT.md#store-module-notes); 6. Features → notes → [Docs features (history, publish, comments, embeds, views, org)](../../app/CONTRACT.md#docs-features-history-publish-comments-embeds-views-org); 6. Features → sync → [Per-field clocks](../../app/CONTRACT.md#per-field-clocks) |
| `app/js/core/store.js` | 4. Store contract → [Store module notes](../../app/CONTRACT.md#store-module-notes) |
| `app/js/notes/docs-history.js` | 6. Features → notes → [Docs features (history, publish, comments, embeds, views, org)](../../app/CONTRACT.md#docs-features-history-publish-comments-embeds-views-org) |
| `app/js/notes/docs-org.js` | 6. Features → notes → [Docs features (history, publish, comments, embeds, views, org)](../../app/CONTRACT.md#docs-features-history-publish-comments-embeds-views-org) |
| `app/js/sync/crdt.js` | 6. Features → sync → [Per-field clocks](../../app/CONTRACT.md#per-field-clocks) |
| Wave 13 B: projects, areas, review, bulk editing (js/projects/project-tools.js W13B; prefix w13b, strings w13b.*) | 6. Features → projects → [Project tools (W13B)](../../app/CONTRACT.md#project-tools-w13b) |
| Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c) | 6. Features → calendar → [Calendar subscriptions and feeds](../../app/CONTRACT.md#calendar-subscriptions-and-feeds); 6. Features → tasks → [Link titles](../../app/CONTRACT.md#link-titles); 6. Features → io → [Outlook Tasks CSV](../../app/CONTRACT.md#outlook-tasks-csv); 6. Features → sync → [Dropbox](../../app/CONTRACT.md#dropbox); 6. Features → ai → [Offline transcription](../../app/CONTRACT.md#offline-transcription) |
| Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*) | 6. Features → settings → [Undo notices](../../app/CONTRACT.md#undo-notices); 6. Features → calendar → [Calendar systems](../../app/CONTRACT.md#calendar-systems); 6. Features → settings → [Installed font](../../app/CONTRACT.md#installed-font); 6. Features → tasks → [Inline rename, Shift+Enter and the task menu (W13A)](../../app/CONTRACT.md#inline-rename-shiftenter-and-the-task-menu-w13a) |
| Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js) | 6. Features → tasks → [Drawer links](../../app/CONTRACT.md#drawer-links); 6. Features → security → [Safe links](../../app/CONTRACT.md#safe-links); 6. Features → calendar → [Calendar systems](../../app/CONTRACT.md#calendar-systems); 6. Features → sync → [Dropbox](../../app/CONTRACT.md#dropbox); 6. Features → integrations → [E-mail in](../../app/CONTRACT.md#e-mail-in) |
| Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (js/wave13-e.js W13E; prefix w13e, strings w13e.*) | 6. Features → review → [Contexts step and Wave 13 E loader](../../app/CONTRACT.md#contexts-step-and-wave-13-e-loader); 6. Features → calendar → [Calendar subscriptions and feeds](../../app/CONTRACT.md#calendar-subscriptions-and-feeds); 6. Features → sync → [Dropbox](../../app/CONTRACT.md#dropbox); 6. Features → sync → [Sync move check](../../app/CONTRACT.md#sync-move-check); 6. Features → security → [Safe links](../../app/CONTRACT.md#safe-links) |

<!-- verbatim copy of app/CONTRACT.md below this line -->
# Trellis v2 — shared module contract

Trellis is a single-page task manager published as a claude.ai Artifact. It reimplements, clean-room, the user-facing behaviour of Mindwtr (GTD app) and Vikunja (task manager), plus Microsoft To Do and Todoist features. **Mindwtr and Vikunja are AGPL-3.0: never copy their source code. Work from their documentation only (behaviour), in your own words and code.** Their English docs are cloned read-only at:
- Mindwtr: `/tmp/claude-0/-home-user/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/ref/src/mindwtr-web/docs/` (skip localized dirs like `zh-Hans/`)
- Vikunja: `/tmp/claude-0/-home-user/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/ref/src/website/src/content/` (`help/*.mdx`, `docs/integrations/filters.mdx`)

## Code layout
App root: `app/` in the repository (`app/index.html` is the page: the claude.ai artifact and file:// run it as is).
- `js/*.js` — classic browser scripts (no bundler, no ES modules, no imports; see docs/REFACTOR-PLAN.md section 4 for why).
  `index.html` is the manifest: it loads three CDN libraries (SortableJS, marked, DOMPurify, pinned with SRI) and then
  every `js/*.js` in a fixed order, and that order is the dependency order. scripts/build-web.js takes the script list
  (and the service worker's precache: those scripts, icons, manifest and offline page, within a 7 MB budget; every other
  file of the build is cached on first use) from it and vendors the CDN libraries into `app/vendor/` (gitignored) for the
  PWA, desktop and mobile builds. Each pure module is ONE IIFE exposing ONE global const, and also exports for Node tests:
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
  dependencies and vendors `engine.js`, `recur.js`, `parse.js`, `sync.js`, `integrations-extra.js`, `wave5-big.js` and
  `wave10-int.js` and `wave12-sources.js` (ClickUp, Trello, Nextcloud Deck sources), plus `lib/docmodel.js` and `lib/odf.js` (the
  package sanitiser and ZIP writer behind `POST /v1/convert`), by file name (`server/scripts/vendor.js`; CI fails when `server/vendor/` is stale, so re-run
  `wave10-int.js` and `wave12-sources.js` (ClickUp, Trello, Nextcloud Deck sources), plus `lib/edgeless-model.js` (whiteboard
  validation), by file name (`server/scripts/vendor.js`; CI fails when `server/vendor/` is stale, so re-run
  `node scripts/vendor.js ../app` in `server/` after changing one of them).
- Guardrails (refactor step 0): `node scripts/arch-metrics.js` counts global-function overrides, `wrapGlobal` calls,
  direct `S` writes, `typeof` guards and `window.X =`; `test/arch.test.js` fails when a count rises above
  `test/arch-baseline.json` (lower it with `--write-baseline` when counts fall). `test/globals.smoke.js` pins the public
  test globals. `npm run typecheck` type-checks the files opted in with `// @ts-check` (`tsconfig.check.json`; shared
  types in `types/globals.d.ts`).

## Module map and layering
Load order in `index.html`, by layer (a file may use only what loads before it; later files extend earlier ones):
- **Pure libraries** (Node-requireable): `engine.js` (Engine), `recur.js` (Recur), `parse.js` (QuickAdd, Filter),
  `importers.js`, `zip.js`, `i18n.js` (I18n, English catalogue), `version.js`.
- **Core**: `storage.js` (TrellisStorage backends: localStorage, IndexedDB, claude.ai db), `ids.js` (TrellisIds: record
  ids, see "Store contract"), `store.js` (Store: the write funnel with origins and change events, see "Store contract"), `core.js` (state `S`,
  the storage adapter (a Store listener) and its `persist*` compat shims, mutations `saveTask` / `saveProject` /
  `saveSettings`, lifecycle), `lib/sync-merge.js` (TrellisSyncMerge: the pure snapshot merge — build, merge, plan,
  page block merge; also vendored to the server as `server/vendor/sync-merge.js`), `lib/crdt-fields.js` (TrellisCrdtFields:
  nested arrays and text merged per item / block, loaded right before it and vendored next to it), `sync.js` (`TrellisSync`: re-exports
  the merge, plus files / encryption / providers and the runtime `applySnapshot` / `syncNow`), `lib/hlc.js` (TrellisHLC: hybrid logical clock) and `crdt.js` (TrellisCrdt:
  per-field clocks, see "Per-field clocks"), `lib/sync-delta.js` (TrellisSyncDelta: delta operations, patches, digests; vendored to the
  server) and `sync-delta.js` (TrellisDeltaSync: the device side of delta sync, see "Delta sync"), `trellis-sync-http.js`, `sync-selfhosted.js`;
  not loaded by the page yet: `identity.js` (TrellisIdentity: device keys) and `lib/roster.js` (TrellisRoster: the signed
  roster, vendored to the server), see "Identity, envelope v4 and the signed roster"; `lib/peer-proto.js`
  (TrellisPeerProto: the peer session protocol) and `peer-sync.js` (TrellisPeerSync: direct sync between devices), see
  "Peer sync"; `p2p.js` (TrellisP2P, loaded with the page: only the Labs switch) loads on demand `peer-rtc.js`
  (TrellisPeerRtc), `lib/qr.js` (TrellisQR), `lib/p2p-rdv.js` (TrellisRdv), `p2p-signal.js` (TrellisP2PSignal), `p2p-app.js`
  (TrellisP2PApp) and `p2p-ui.js` (TrellisP2PUI), see "Peer sync".
- **UI shell**: `ui-base.js` (registries `ROUTES` `BODY` `ACT` `AFTER` `NAV_EXTRA` `DRAWER_SECTIONS` `ROW_META`
  `SETTINGS_SECTIONS`, render loop, sidebar, quick add, rows), `keys.js`, `reminders.js`, `ui-detail.js`, `ui-views.js`,
  `ui-project.js`, `ui-calendar.js`, `ui-flows.js` (settings, import/export), then the later UI files up to `main.js`
  (boot).
- **Feature waves** (after `main.js`): `mindwtr-gaps.js` … `wave11-sec.js`, `wave12-*.js`, `redteam-client.js`, `lookfeel.js`. Each
  header lists its numbered features; they extend the shell through the registries and, today, by wrapping global
  functions (being replaced by Store events and hooks, docs/REFACTOR-PLAN.md phases 1-2).
- **Builds only**: `platform.js` (desktop / mobile / PWA bridge, injected by scripts/build-web.js).

## Store contract
`js/core/store.js` is the write funnel and the canonical record state for synced data (refactor steps 1.1-1.7). Every write to a task, project, page or the
settings goes through `Store.put` / `Store.delete`: the interceptors see the op, a save places the record, then the
change listeners run by priority, and one of them (core.js, priority PERSIST) writes the storage backend.
- **Writing.** `Store.put(coll, rec, {touch}?)`, `coll` = `"tasks" | "projects" | "pages" | "settings"` (settings: `rec` is
  `S.settings`). `touch` (default `true`) is a save: after the interceptors it stamps `updatedAt` (records), places the
  record in `S[coll]` (`Store.bind(() => S)` in core.js) and asks for a redraw. `touch: false` writes the record as it is
  (`updatedAt` unchanged: restores, compat callers); `{touch: false, place: true}` also places it (sync apply, migration,
  platform.js's fallback merge: core.js `placeRecord(coll, rec)`). `Store.delete(coll, rec)` takes the record or an
  `{id, deletedAt}` stub; it drops the record from the state and the views (callers that still `delete S.tasks[id]` first do no harm), and the backend records a tombstone.
  `saveTask` / `saveProject` / `saveSettings` call `Store.put(coll, rec)`; `persistTask(t, del?)` / `persistProject` /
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
  `Store.setView((coll, rec) => visible)` (js/org-extra.js: the open workspace) it is an object whose own enumerable
  properties are exactly the visible records and whose prototype is the canonical map, so a lookup by id finds any record
  while `Object.keys` / `values` / JSON list the visible ones. No non-enumerable properties, no `toJSON`. Placing,
  deleting, a put of a record already in the state (its fields may have changed) and `replaceAll` keep the views current;
  `Store.refreshView()` rebuilds them. Assigning `S.tasks = obj` is `Store.replaceAll({tasks: obj})` (assigning a view
  back changes nothing). `Store.withView(filter, fn)` runs `fn` with temporary views: `null` = every record of every
  workspace (the canonical maps; `inAllWorkspaces`), or `{tasks?, projects?, pages?: rec => kept}` = the current view
  narrowed to a plain object holding only the kept records (js/org-extra.js inbox sections and saved-filter availability,
  js/plane/plane.js snoozed inbox items); saves inside land in the state and show in every view they pass.
  `Store.collOf(obj)` names the collection of a canonical map or view (core.js `ownRecords`). A replace op's interceptor
  may add records to `op.rec` (js/org-extra.js carries other workspaces over).
- `Store.withOrigin(origin, fn)` runs `fn` with an origin; nested calls stack (the innermost names the change, all are
  listed). Origins: `local` (default: the user's edits), `remote` (`applySnapshot`), `sync` (the synchronous part of a
  `syncNow` run), `load` (start-up load and storage subscriptions in `initBackend`), `migrate` (`migrateIfNeeded`),
  `restore` (backup and recovery-snapshot restores), `import`, `sandbox` (filling the sandbox), `timer` (`spTick`, the
  time-tracking tick), `system`.
- `Store.intercept(fn, prio?)` → `off()`: `fn(op, origins)` runs before the record is placed and before any listener,
  lowest priority first (default `Store.PRIO.INTERCEPT` = 10); it may change `op.rec` in place. A throwing interceptor is
  logged and the write goes on. Interceptors today: js/security/client-hardening.js cleans every put (`TrellisSafe.cleanData`,
  priority INTERCEPT − 5, first), js/wave5-big.js re-enters a workspace's own settings before a settings write
  (INTERCEPT − 1), js/org-extra.js normalises workspaces and areas before a settings write (INTERCEPT), js/org-extra.js
  gives a new task or project its workspace on a save (`touch`; INTERCEPT, step 1.4) and js/wave5-big.js stamps every
  record put while an isolated workspace's snapshot is applied with that workspace (INTERCEPT, step 1.4). On a settings replace:
  js/wave5-big.js marks its own-settings values as no longer applied (INTERCEPT − 1) and js/org-extra.js carries other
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
  `Store.commitAtLoad(coll)` (pages: js/wave9-pages.js; tasks and projects: core.js, CRDT step 1, so the first local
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
  own `toJSON` applies, so js/wave5-big.js's own-settings values are not reported as shared changes); a replaced settings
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
  `S.settings` + `put("settings", …, {touch: false})`. `applySnapshot` (js/sync/sync.js) writes its whole plan through it, and
  platform.js's fallback merge too: storage writes the records at the end of the batch, and every listener sees one
  `remote` change set. Upload listeners skip it by origin (W11P: `Store.from(cs, "remote", "sync")`); platform.js's
  sync-after-edit still also checks its own `SY.applying` flag, which covers writes made in the tick after a sync (see
  docs/REFACTOR-PLAN.md section 5).
- Listeners today, in order: CRDT js/sync/crdt.js per-field clock stamper (see "Per-field clocks"); PERSIST core.js storage adapter (`persistOp`); OBSERVE js/org-extra.js view filter (after a
  settings write or replace: the workspace list may have changed), js/wave5-big.js own-settings capture (settings writes),
  `W9P` settings.pages migration and page memory (js/wave9-pages.js; the migration runs after the capture), `W10U`
  save-failure retry (js/wave10-ui.js: task, project and settings writes), `W11P` live upload (js/wave11-perf.js: once the
  app is ready and outside the sandbox, every origin except `remote` / `sync` counts as an edit; `timer` waits up to 60 s),
  platform.js (builds: re-schedule notifications / sync after task, project and settings writes); RENDER core.js
  `scheduleRender()` after saves (`touch`); then the test hook `window.TSTORE` (the last 50 change sets, ids only).
  `Store.stats` counts puts, notes and writes per origin. Still a wrapper: wave11-perf's render-pass memo drop on
  `persistTask` / `saveTask`. `syncNow` (js/sync/sync.js) itself runs its synchronous part as origin `sync` and first calls
  `SYNC_HOOKS.start` (W11P: the sync carries the edits waiting for a live upload).
- **Sync snapshot.** `Store.snapshot({allWorkspaces = true, sync = false}?)`: plain copies of the canonical maps (or of
  the views with `allWorkspaces: false`) and the settings. `sync: true` is the snapshot a sync uploads (js/sync/sync.js
  `syncLiveState()`): `Store.snapshotHook("before", fn, prio?)` hooks run first (js/wave9-pages.js writes pages edited in
  place, priority −10, so before anything else; js/org-extra.js normalises workspaces and areas), then
  `Store.snapshotHook("shape", fn(snap) → snap?, prio?)` hooks (js/org-extra.js copies the settings; js/wave5-big.js,
  priority 10, keeps an isolated workspace apart: its records alone as a plain library, or the shared ones without the
  isolated workspaces, plus own-settings values). Plain snapshots (recovery, backups, platform fallback) run no hooks.

- **Ids.** `newId()` (core.js) = `TrellisIds.newId()` (js/core/ids.js): 16 random characters from `crypto.getRandomValues`,
  a letter then 15 of `[0-9a-z]` (about 82 bits; unbiased), so devices that create records offline do not collide. Every
  older id stays valid everywhere and is never rewritten: the old `newId` (base-36 time + 5 random characters), the
  server's (base-36 time + 8 hex), imported ids, `pg…` page ids. Nothing may parse or validate an id's shape;
  `TrellisIds.isId(id)` only checks that a value is usable (non-empty string, no control characters, ≤ 200 characters)
  and `TrellisIds.isNew(id)` is informational.

## Date/time representation (everywhere)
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

## Task (v2 data model) — fields relevant to modules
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

## Recurrence Rule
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
}
```

## Project fields (beyond the basics)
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
```

## Settings added by the bench-gap work
```
tagHold: {[tag]: true, ["@" + context]: true}  // on-hold tags/contexts; a held context also holds its sub-contexts. Synced (SYNC_KEYS).
autoCompleteParent: bool                        // default false: completing the last open subtask completes the parent
reviewEvery: {n, unit}                          // default project review interval (default {n:1, unit:"week"})
tagKeys: {[tag]: "a".."z"|"0".."9"}             // Things tag shortcuts: ' + key filters the current list by the tag, " + key toggles it
                                                // on the highlighted/open task (js/tasks/planning.js)
upcomingRepeats: bool                           // default true: future repeats of repeating tasks show (read-only) in Upcoming and Forecast
```
Round-2 audit fixes (js/fixes-data.js):
```
confirmDelete: bool        // default true (MS To Do): delete buttons need a second click, delete keys a second press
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
Storage: every backend has `flush()`; js/fixes-data.js calls it (and saves debounced task edits) on pagehide /
visibilitychange(hidden) / beforeunload. The claude.ai db backend journals unacknowledged task/project writes in
localStorage (`trellis-db-journal-v1:<uid>`) and re-sends them on the next load when the stored copy is older.
Per-device (localStorage layout prefs, not synced): `subCollapsed` {taskId: true}, `hideDoneSub` bool,
`pfocus` {projects: id[], areas: id[]} (OmniFocus Focus: every list except Inbox is scoped to these via areaFiltered → focusScoped).
Session UI state (S.ui): `tagBar` {route: tag} (tag filter bar per list), `avail` {view: "available"|"remaining"|"first"}, `fcDay`.

## Workspaces and organisation extras (js/org-extra.js)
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
  as it is); `visibleAreas()` (js/core/core.js) is its view, the open workspace's areas (`Store.visible("areas", a)`, the same
  view filter as records; inside `inAllWorkspaces` every area). Lists, pickers, lookups (`areaById`) and name reuse in
  imports use `visibleAreas()`; writes assign or push to `S.settings.areas`. A new area without `workspaceId` gets the
  open workspace before the settings are written; a restored area list holding only the open workspace's areas keeps
  the other workspaces' areas (a settings replace interceptor).
- Code that copies a collection with `Object.assign({}, S.tasks)` / spread / `Object.values` / JSON gets the open
  workspace only; use `Store.records(coll)` / `Store.snapshot()` or `wsFullState()` when every workspace is needed.
  Helpers (js/core/core.js, falling back to plain `S` without org-extra): `allWorkspacesData()` → `{tasks[], projects[],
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
    `openDrawer(id)` is wrapped so opening a task of another workspace (alert Open, notification click/"open" action, deep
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
    Known gap: js/integrations-extra.js source sync (`GX.planSource`) still matches against the open workspace only.
  - Sync: snapshots, merge, conflicts and apply work on `wsFullState()` (every workspace); the platform fallback snapshot
    copies `Store.all("tasks")` / `Store.all("projects")`. Unchanged.
  - Scoped on purpose (the open workspace): every view and count, stats/Progress/analytics built from tasks, the app badge
    and title counts, the sidebar. Completion counters in `settings.log` are shared settings, so they count every workspace.
- Shared by all workspaces: contexts, tags (and their details), saved filters, Inbox sections and every setting.
- `OrgWs.move(kind, id, workspace)` moves a task (with subtasks), a project (with sub-projects and tasks) or an area (with
  its projects); deleting a workspace moves its records to the default one.

**Settings sync groups** (js/sync/sync.js `SYNC_GROUPS`, `skippedKeys(groups)`). Device meta `syncGroups: {group: bool}` picks
which groups this device sends (buildSnapshotFrom) and applies (planApply `{skip}`, trackAfterApply). Groups: tags
(contexts, tagColors, tagHold, tagDropped, tagMeta, tagOrder, forecastTag; on), filters (on), stats (log, metrics, counters;
on), gtd (focusLimit, review interval, archiving, clarify steps, start page …; off), appearance (language, priority style,
date format, density, estimate style; off), calendar (week start, repeats, holidayCountry, holidayDates; off). Keys in no
group (areas, people, workspaces, inboxSections, boards, …) always sync. Plain-value settings merge by settingsMeta: the
newer change wins, a tie keeps the local value.

**settingsMeta format (refactor step 1.6).** `snapshot.settingsMeta = {key: ms}` and `settingsTombstones = {key: {itemId:
ms}}`, unchanged in shape. Since step 1.6 a client stamps a key with the time it was **edited**: js/sync/sync.js records the
time of every settings write that changed a synced key (the Store's settings op `keys`; not sync applies or loads) in device
meta `settingsEdits`, and `buildSnapshotFrom` (lib/sync-merge.js) uses it for a key whose hash differs from
`settingsTrack`, when it is newer than the key's previous stamp and not in the future; otherwise (a write without a save,
an old client) the stamp is the time of the snapshot build, as before. Removed list items are tombstoned with the same
stamp. Compatibility: the merge is unchanged and both stamps are plain times, so old and new snapshots merge in either
direction and converge; between new clients the later edit wins a conflict on one key, while an old client's stamp is
still its sync time. Different keys never conflict. Tests: test/settings-meta.test.js, test/settings-meta.smoke.js.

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
  edit was made from (crdt-converge CC-10). Never stamped: `id`, `updatedAt`, `deletedAt`, `_clk`, tracked time (`tsd`,
  `timeSpent`, `tsdAt`; `TrellisSyncMerge.CLOCK_SKIP`), deletes, settings. A write that changes no stamped field (a
  time-tracking tick, a save of an unchanged record) takes no new HLC; it refreshes `"@"` when `updatedAt` moved on a
  record that has clocks, and leaves a record without clocks without them. Switch: device meta `crdt = {clocks: false}`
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
  Inside the 30 s window, a soft-deleted copy an older client trashed from a clocked copy keeps those clocks, stale: their
  `"@"` is the `updatedAt` of the version it trashed (`trashedFrom`). A live copy not newer than that version loses to
  the delete; one newer than both it and the delete (a restore) wins; anything else follows the body comparison as before.
  Without it the window rule was cyclic among three copies (an edit survives a trash as a concurrent edit, a restore beats
  the edit, the trash beats the unchanged restore) and a mixed group never settled (crdt-converge CC-07, CC-09). Copies
  without clocks keep the rule of before, which older clients also apply. A window decision that goes against time (a
  concurrent edit beats a later delete, a delete beats a later copy) returns the winner as the newest operation of the
  two: `updatedAt` 1 ms past the loser's operation time (current clocks move `"@"` along, stale ones stay stale), like a
  per-field merge result. Kept with its older time it lost by time to a third version the loser beats, and three copies
  went round in a circle even among older clients under the server's merge (CC-11); older clients prefer the result to
  every input.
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

**Open editors (js/sync/edit-merge.js `EditMerge`, round-3 audit fix).** An editor that saves a whole text field (page bodies:
the page editor, the peek and synced-embed editors of js/docs-r2.js, edgeless notes shown from a page; task notes: the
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
**The same paragraph, live (step S7, js/spaces/live-edit.js `TrellisLiveEdit`, lib/seq-text.js `TrellisSeqText`).** In a shared
space whose live channel is up, people with the editor role typing in the same paragraph, heading or list item of a page
body or task notes at the same time all keep their text: the block gets a live session (a sequence CRDT of the block's
text, keyed by record, field, segment, the block's ordinal `"o<i>"` and the hash of its text before the first edit, so two
people starting from the same text share one), local typing becomes insert / delete ops over `/v1/live`, remote ops are
applied to the block's own text nodes with the caret kept, and every member's editor then saves the same converged text
through the normal path (so the per-block merge above loses nothing; while the session runs, `AFE.patch` keeps the
block's node in place of an older synced version of it). Joining late or after a missed message: the member asks the
others for the session's state (`sync`) and takes its own copy in without dropping a character
(`TrellisSeqText.joinMerge`); two sessions for one block (one member typed from an older copy): the one that sorts second
gives way the same way. A session ends 6 s after its last op; the block is then just saved, and a stored change held back
for it is shown (`EditMerge.refresh(coll, id)`). **Offline concurrent edits of one paragraph still resolve last writer
wins** until the persistent per-block sequence state of plan step S10. Not live: personal workspaces (js/spaces/live-edit.js is
never loaded), end-to-end encrypted spaces (no ops relayed until S8), viewers and commenters (the server refuses their
ops; read-only editors follow through the saves), code blocks, tables and embeds; structure edits (splitting or joining
paragraphs) travel through the saves; undo inside a co-edited block does not take characters back while its session runs.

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
  with `delta()` (`deltaClient`: the "Trellis Sync Server (direct)" provider of js/wave5-data.js and the apps' self-hosted
  provider in js/platform/platform.js; js/sync/trellis-sync-http.js `delta(body)` posts `/v1/delta`), the op log has a backend (not the
  sandbox), and no isolated workspace shapes the snapshot (js/wave5-big.js: the delta exchange describes the whole library;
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
  info, length = 32)` (ECDH → HKDF-SHA256, zero salt), static `wrapFor(peerDhPub, keyBytes, aad)` → `"w1.<epk>.<iv>.<ct>"`
  (base64url; an ephemeral ECDH key per wrap, HKDF-SHA256 with info `"trellis-wrap-v1\n" + SPKI(ephemeral) +
  SPKI(recipient)`, AES-256-GCM with a random IV and the caller's context as associated data), `unwrap(wrapped, aad)`
  (`{code: "bad_wrap"}`), static `fingerprint`, `forget()`, `create({store})` for a separate identity. Test:
  app/test/identity.test.js ID-01…10.
- **Envelope v4** (`js/sync/sync.js`, Keyring `channel(id)`, `sealBatch4` / `batchAccepted4` / `openBatch4` / `commitBatch4`;
  `TrellisSync.encryptBatch4` / `decryptBatch4` / `verifySig`). `{format: "trellis-sync-enc", v: 4, ch, epoch, iv, data,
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

**Peer sync** (docs/P2P-MULTIUSER-PLAN.md Feature 1, steps P2–P6; direct sync between one user's devices). Off by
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
  `{e, n, box_k1(ident)}` → HS3 `{box_k2(ident)}`; `sas`: HS1 carries only `commit = SHA-256(e ‖ n)`, HS2 `{e, n}`, HS3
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
  trimmed to roster nodes), `budget()` (50 MB, 2,000 batches, 5 failures per session), `deframer()` and `loopback()` (an
  in-memory link pair). Test: app/test/peer-proto.test.js PP-01…12.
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
  app/test/r15.smoke.js R15S-05a/b (remembering the admin key: off by default, kept only when ticked), R15S-01 (junk in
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
  same content-hash check as `/v1/events` (src/w10-data.js `watch`), `by` = the member whose request wrote it; or an
  editor's `changed` message, one per space per 250 ms), `presence {member, name, tab, view, rec: {coll, id} | null, on,
  at}`, `cursor {member, name, tab, rec, field: "notes" | "body" | "title", seg, a, h, at}` (block editor; a position is
  `{b: block id, n: occurrence, i: block ordinal, o: text offset, pre?: ≤ 16 characters before it}`, null = left the
  editor) or `{member, name, tab, rec, canvas: {x, y}, sel: [elementId ≤ 50], out?: true, at}` (whiteboard; `out`: the
  pointer is off the board, the selection still counts; step S9), `op {member, name, tab,
  rec, field, seg, block, base, q, ops ≤ 200, at}` (step S7: lib/seq-text.js ops, shape-checked with the vendored
  `vendor/seq-text.js` and rebuilt from it; `base` `[0-9a-z]{1,64}`; `q` the sender's message counter), `sync {member,
  name, tab, rec, field, seg, block, base, want: true, at}` (a request for a live session's state, to every other member) or
  `{…, to, toTab, nonce, part, parts ≤ 64, state ≤ 3,600 characters, at}` (one piece of an answer, delivered only to member
  `to`'s tab `toTab`), `member {member, event: "removed" | "left"
  | "role" | "approved" | "transfer", at}`, `leave {member, tab, at}`, `bye {reason}` (then the stream ends), a `ping`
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
  `mdAuthorClean`, js/wave11-sec.js, `TrellisSafe.cleanData` at the Store seam); in a space workspace, remote images in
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
  (app/test/spaces.smoke.js). With it load lib/seq-text.js and js/spaces/live-edit.js (step S7, live co-editing: see "Open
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
  app/test/seq-text.test.js ST-01…11.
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

**End-to-end encrypted spaces** (step S8; docs/P2P-MULTIUSER-PLAN.md 2.4; server/src/space-e2e.js, app/js/spaces/spaces-e2e.js
loaded on demand with lib/roster.js and js/spaces/identity.js; the members screens offer it as "End-to-end encrypted" when a
space is created, off by default). A space created with `e2e: true` stays one; plain spaces and personal libraries are
unchanged. The server stores, relays and checks the shape of what members send, and never reads records, comments or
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
- Tests (red team R13): app/test/r13.test.js (hostile server and hostile members, R13-01…10), server/test/redteam-r13.test.js,
  app/test/r13.smoke.js (live channel and members screen behind a hostile proxy).
- Tests (red team R14): app/test/r14.test.js (R14-01…11), server/test/redteam-r14.test.js (R14S-01…04).
- Tests (red team R15): app/test/r15.test.js (R15-01…06 and the info items), server/test/redteam-r15.test.js
  (R15S-01…04), app/test/r15.smoke.js (R15-05, and R15-01's IndexedDB purge).
- Tests (red team R16): app/test/r16.test.js (R16-01/02/03/05/06a-c/07/09/10 and the info item), server/test/redteam-r16.test.js
  (R16S-04/07/08), app/test/r16.smoke.js R16S-07 ("update the app"), app/test/p2p-gc.test.js GC-07/08.
- Tests: app/test/spaces-e2e.test.js E2E-01…10 (hostile server: forged adds, another genesis, a fake link member, injected
  batches, replay / gap / withheld / moved, swapped wraps, removal and epoch 2, cutoff, a commenter's forged changes,
  link invites, sealed live messages, snapshot rollback and a removed writer's snapshot, read-only viewers);
  server/test/spaces-e2e.test.js SE2-01…08; app/test/spaces-e2e.smoke.js SPE-01…03 (two and three browsers on a real
  server: members converge while the server's files hold only ciphertext; approve with fingerprints; sealed presence;
  removal and rotation).

**Other fields** (all synced through their record or SYNC_KEYS):
```
settings.tagMeta: {[tag]: {desc?, fav?, parent?, updatedAt}}  // label description (Vikunja), favourite (Todoist), nesting (TickTick)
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
Routes: `activity` (activity log across projects), `tag-<encoded tag>` (one tag's tasks, nested tags included).
Plugins (Settings → Integrations): stored per device in localStorage `trellis-plugins-v1`, off by default (since wave 5 a plug-in can be shared on purpose through `settings.syncedPlugins`; each device must allow it, see “Wave 5”);
each runs in `<iframe sandbox="allow-scripts">` and calls a checked postMessage API (tasks.list/add/update/complete,
projects.list, toast, command, on("taskCompleted")).

## Planning views (js/tasks/planning.js)
Routes `anytime` (Things Anytime: Engine.isAnytime), `forecast` (14-day strip + Past due, counts of due/planned/defer/repeats/events),
`outline` (areas → projects → sections → action groups → actions, Engine.availabilityFilter). Hooks used by ui-base.js:
`eveningList()` (Today), `upcomingRepeats(ts, from, to, upDay)` (Upcoming ghost rows, Recur.occurrences), `focusScoped(list)`.

## Reminder
```
{ id, type: "abs", at: "YYYY-MM-DDTHH:MM" }
{ id, type: "rel", anchor: "due"|"start"|"end", offsetMin: number }   // negative = before anchor; inactive if anchor empty or date-only
```

## Global modules (owner → file)
- `Recur` → `js/core/recur.js`
- `QuickAdd` and `Filter` → `js/core/parse.js` (two globals in one file is fine here: `const QuickAdd = ...; const Filter = ...; module.exports = {QuickAdd, Filter}`)
- `Importers` → `js/io/importers.js` (may call `Recur.fromRRule` / `Recur.toRRule`; the Node tests `require("../js/core/recur.js")`)

## Appearance, editor and keyboard (js/ui-extra.js)
```
project.theme: {bg, dim} | null        // list background (synced with the project). bg: "preset:<id>" | "daily" | "img:<id>" | "none";
                                       // dim 0..80 = % of --bg laid over the background (default 20)
settings.listThemes: {[route]: {bg, dim}}   // same for built-in lists / saved filters (synced). My Day defaults to {bg: "daily"}
settings.editorLayout: {mode: "panel"|"popup"|"inrow", notes: "preview"|"edit"|"rich", hidden: {[field]: true},
                        order: [section keys], fields: [field keys]}            // Mindwtr task editor layout (synced)
settings.qaTokens: {[kind]: false}     // switched-off short-syntax kinds stay in the title (synced); settings.qaHighlight false = no inline highlight
settings.keyMap: {[action]: keyName | ""}   // per-key rebinding over the preset ("" = no key; synced). keyName as KP.keyName
```
Photos for `img:` backgrounds live only in this device's IndexedDB (`trellis-ux-bg-v1`). Since wave 5 an uploaded photo is also kept small in synced `settings.bgPhotos` (js/wave5-big.js), so other devices show it. `parseQuick` is wrapped: literal
(un-highlighted) ranges of #qa / #capText and switched-off kinds are masked before parsing. js/settings/key-presets.js calls
`window.uxKeyHook(e)` first for every keydown; `typingIn()` treats contenteditable (the rich notes editor) as typing.
Key preset `mstodo` (Microsoft To Do) is added to `KP.P` / `KEY_PRESET_IDS`.

## Wave 5 (js/wave5-big.js, prefix w5b)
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
- Sync while an isolated workspace is open (`syncLiveState` / `applySnapshot` wrappers): the snapshot holds only that workspace's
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

**Sandbox** (Mindwtr A18): `W5BUI.enterSandbox()` swaps `store` for a no-op backend, replaces `S.tasks/S.projects/S.settings` with
sample data (ACT.examples plus a few more; preference keys kept), detaches the live-storage subscription and sets
`window.W5B_SANDBOX`. Sync (`syncNow`), reminders, recovery snapshots, automatic backups (io-extra checkDue), calendar two-way
sync and task sources refuse to run. Reset rebuilds the samples; Exit (or any reload) returns to the library, which was never touched.

**Data fields**
```
task.tz: IANA zone | absent        // Todoist fixed time zone; absent = floating (times follow settings.timeZone / the device).
                                   // Stored strings stay wall-clock values in task.tz; activeReminderTimes, calItems and the row chip
                                   // convert to the app zone (W5B.convertWall). Filters / list grouping still read the stored wall time.
comment.reactions: {emoji: ["you"]}, comment.mentions: string[] (people / assignee names), comment.voice: attachment id
attachment.commentVoice: true       // the recording of a comment voice note (removed with the comment)
task.obsVault: vault name           // task imported by the Obsidian watcher (deleted notes remove these tasks)
task.wlSent: {"YYYY-MM-DD": seconds}  // worklog already uploaded to the linked issue (from task.tsd)
task.tsdAt: epoch ms                // the moment up to which task.tsd / timeSpent count time (set on every change of tracked time;
                                   // tracking does not bump updatedAt). Sync merges tsd + timeSpent + tsdAt from the copy with the
                                   // newer tsdAt, whichever copy wins the rest of the record (js/sync/sync.js withTime, SP-X06).
project.bookmarks[]: {id, title, kind: "file"|"command", target}   // besides {id, title, url} links
settings.syncedPlugins: [{id, name, code, hash, by, updatedAt}]    // SYNC_KEYS: plug-ins shared on purpose
settings.bgPhotos: [{id, name, type, size, data (JPEG data URL ≤ 400 KB), addedAt, updatedAt}]  // SYNC_KEYS: ≤ 6 photos, 1.6 MB
```
Notes Markdown: pipe tables (`| a | b |` + `| --- | --- |`) and images `![alt](attachment:<attachment id>)` (or `https://`) round-trip
through the rich editor (js/ui-extra.js mdToHtml / htmlToMd use `W5B.splitTables` / `W5B.tableToMd`); the Markdown preview
resolves `attachment:` images to the task's file.

**Per device (not synced)**: localStorage `w5b-plg-ok-v1` {pluginId: code hash} (shared plug-ins this device allowed),
`w5b-bm-ok-v1` {bookmarkId: hash of kind + target} (confirmed file / command bookmarks), `w5b-obs-v1` {group, requiredTag,
writeBack, vault}; IndexedDB `w5b-obs` (the vault folder handle); layout pref `w5bBgSync` (default on); device meta `w5bTrello`
{key, token}.

**Plug-ins** (js/org-extra.js runs them): `OrgPlugins.API` gained projects.add / update / complete, tags.list / rename,
perspectives.list / add / open / tasks and ui.alert / confirm / prompt / form (calls may return promises; dialogs name the
plug-in). `window.OXPLG_BOOT` extends the iframe's `trellis` object; `window.OXPLG_EXTRA()` adds shared plug-ins that this device
allowed with the current code hash. Still `sandbox="allow-scripts"`, off by default per device.

**Issue sources**: `GX.SOURCES.gitea` / `GX.SOURCES.redmine` (needs baseUrl + token) and `comment(p, ref, body, o)` on
github / gitlab / gitea, `timeEntry(...)` on redmine, used by the worklog upload. Labels come from `window.GX_SRC_LABELS()`.
The sync server's source runner (vendored integrations-extra.js) does not include Gitea / Redmine.

**Desktop shell** (desktop/src-tauri/src/lib.rs): `bookmark_open_path(path)` and `bookmark_run(program, args)` show a native
confirmation every time, then open the path / spawn the program (no shell).

**Imports by signing in**: Trello REST (`/members/me/boards`, `/boards/<id>?lists&cards&checklists…`) and Microsoft Graph To Do
lists feed IOX.trello / IOX.msTodo and the usual preview (`IOXUI.preview`).

## Wave 6 UI (js/wave6-ui.js, prefix w6u)
New settings (synced with the rest of `S.settings`):
```
settings.mdTitles: false            // task names show raw Markdown in rows (default: rendered — **bold**, *italic*, `code`, ~~strike~~, [link](https://…))
settings.calHolidays: false         // hide public holidays in calendar views (default shown; names from OrgX.COUNTRIES rules + settings.holidayDates)
settings.calLunar: true             // show Chinese lunisolar dates (Intl "zh-u-ca-chinese") in calendar views (default off)
settings.badgeSoonDays: 0..14|null  // due-soon window for the "Overdue and due soon" app badge; null = settings.dueSoonDays (window.badgeIsDueSoon)
settings.sp.breakImgs: false        // no picture on the break card (default: a bundled SVG illustration, or one of sp.breakPics)
settings.sp.breakPics: [{id, name, data}]   // ≤ 4 own break pictures, JPEG data URLs ≤ 480 px
```
- `rowHTML` is wrapped: the title text is replaced by inline Markdown (`mdInline`, escapes first) only when it contains markup;
  links carry `data-act="w6u-link"` (open in a new tab, the row doesn't open). Inputs (drawer title) keep the raw text.
- Checklist steps get a `.w6u-grip` (drag; ↑/↓ when focused) and `data-w6u-sid`; any vertical pointer drag from a step onto another
  reorders (`W6U.moveStep(taskId, stepId, index)`); Alt+↑/↓ in a step's text field also moves it.
- Every `<select>` holding project options (value `id` or `p:id`) is regrouped by a MutationObserver: Someday / Waiting projects go to a
  trailing `<optgroup class="w6u-parked">`.
- Sandbox: js/wave5-big.js `fillSandbox` calls `window.W6U_SB_FILL()`, which adds checklists and passes sample names through
  `w6u.sb.*` keys.
- Sidebar project drag: top / bottom 30 % of a project row → reorder among its siblings (`W6U.sideReorder(id, targetId, after)`, takes
  the target's parent and area); the middle (or Alt held) → ui-project.js nests it as before.
- Alt+Shift+N (all presets, not while typing): insert a heading in a project — above the highlighted to-do through Magic Plus's
  inline form (`W5U.mpInsertAt`), otherwise a dialog adds it at the end. Things' Cmd+Shift+N is browser-reserved.
- Ctrl/Cmd+O: Quick Open (`openQuickOpen()`), projects, tags (`tag-<name>` routes) and perspectives (saved filters, built-in
  perspective routes) only. Ctrl/Cmd+K stays the command palette.
- `notesMarkdownHTML` is wrapped (outermost): pipe tables (`W5B.splitTables`) and `![alt](attachment:id | https://…)` images become
  placeholders before the existing marked/DOMPurify (or fallback) path and are replaced afterwards by HTML built with `esc()` /
  `mdInline` here; image sources must be `data:image/…;base64`, `blob:` or `https:`, otherwise the alt text shows.
- Rich editor: pasted Markdown pipe tables convert (ui-extra.js paste test); the image picker's upload keeps the cursor as a
  child-index path (`snapRange` / `restoreRange` in wave5-big.js) across the drawer re-render.
- `SMART_NAV_ALL` / `SMART_NAV_DEFAULT` gain `"summary"`. Below 520 px the quick-add destination picker moves to the second line
  and a placeholder wider than the input becomes `w6u.qaShort` (full text as the tooltip).

## Wave-6 data fixes (js/wave6-data.js, prefix w6d)
- `task.tz` also applies to a timed `planned` date (Todoist date): Time zone section, row chip, calendar and reminders.
- Karma penalty (`karmaPenalty`) counts passed `planned` dates (no `due`) when past planned dates count as overdue.
- Todoist quick-add style: bare mon/wed/sat/sun are dates at the end of the text or before a time; before another word they
  stay words (js/core/parse.js, `C.after`).
- `nextActionPrompt` is skipped for projects fed by a live integration (`W6D.fedByIntegration`: task-source project name,
  `gxCalSync`, calendar `importProjectId`, or any task with `ext.source` / `ext.syncedAt` / `gxCal` / `obsVault` / Jira).
- `window.icsFetchText(url, feed)`: browser fetch → Tauri `fetch_ics` → the user's sync server `GET /v1/fetch-ics`
  (`W6D.icsVia[feedId]` = "browser" | "desktop" | "server"). js/views-extra.js uses it for iCal subscriptions.
- Planner sources: `src.planId` / `src.bucketId` (Settings → Integrations → "Microsoft Planner: new tasks"); with a plan,
  `GX.SOURCES.planner.pushFor(src)` is `true` (create / delete in Planner), otherwise `"edit"`.
- OneDrive reads use `@microsoft.graph.downloadUrl` without the Authorization header (fallback: `/content`).
- Plug-in API adds `trellis.folders.{list,add,update,move}`, `trellis.tags.{tree,setParent}`,
  `trellis.perspectives.{rules,update,remove}`; filter objects may carry `rules: {match, rules:[{field, op, value, not}]}`.
- HTTP sync banner on the main views, dismissed per destination origin in device meta `w6dHttpHidden`.
- Obsidian watch: `IOX.obsidian(files, {keepTags: true})` keeps inline #tags in titles (ids hash the tag-free text).

## AppFlowy package D: AI and settings extras (js/ai/ai-writer.js, prefix afa)
- Provider order (`AFA.status()` / `AFA.ask(input, {system, tier})` / `AFA.askJSON(prompt)`): the claude.ai host model
  (`CAP.sample`), then the apps' bring-your-own-key adapter (`window.TRELLIS_AI`, js/platform/platform.js), then the web provider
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
- Routes `ai-chat` (AI chat) and `mentions` (tasks whose notes or comments @mention a known person).

## AppFlowy package B: document pages and the page tree (js/notes/pages.js, prefix afp)
- Since wave 9 pages are a record collection, `S.pages` = `{[id]: page}` (see "Wave 9 pages collection" below); the wave-8
  `settings.pages` map is migrated into it and stays an empty legacy sync key. Page: `{id, title, body, parentId|null, order, icon ("" | emoji | "img:<data URL>"), cover: null | {kind: "color"|"gradient"|"img"|"url",
  v, y (0..100), credit?}, full, locked, favorite, workspaceId? (absent = default), createdAt, updatedAt, deletedAt|null, trashedWith?}`.
- Body = Markdown + tokens: `[[page:<id>|Title]]` (inline mention; alone on a line = page card), `[[view:project|filter:<id>:<viewId|cal>]]`
  (linked view), `[[toc]]` (outline). Task notes previews render `[[page:…]]` as links (notesMarkdownHTML wrapper).
- Routes `page-<id>`, `taskpage-<taskId>` (a task as a full page; `task.pageFav` = sidebar favourite), `pages` (index).
- API `window.AFP` (= `AppflowyPages`): pages(o), get, create(f), update(id, patch), trash/restore/purge, move(id, parentId, index),
  moveWs, duplicate, segments/joinSegs, backlinks, importMarkdown(files), importNotion(files), pageMd(page), search(q).
- Page bodies use builder A's `AFE.mount` (slash items Sub-page, Link to page, Linked view, Outline via `AFE.registerSlash`); without it,
  a small rich editor on `UX.mdToHtml`/`UX.htmlToMd`. Per device: localStorage `afp-recent-v1` (sidebar Recent).
- (Wave 9 lifted the wave-8 limits: pages follow wave-5 workspace isolation and merge block by block.)

## AppFlowy package C: user-defined properties and database views (js/projects/database.js, prefix afd)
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

## Block editor for notes (js/notes/editor.js, wave 8 package A)
- `AFE.mount(el, {value, onChange(md), readOnly, placeholder, label, task?, attach?(file) → Promise<{src, name}>, onReminder?(at, text),
  blockLink?(blockId) → url, count?: false})` → `{el, getValue(), setValue(md), setReadOnly(bool), focus(), undo(), redo(), destroy()}`.
  The task drawer's Rich text notes (`#ux-rich`) use the same engine (`data-afe` marks an AFE editor; js/ui-extra.js leaves those alone and its
  `htmlToMd` delegates to `AFE.htmlToMd`). `AFE.registerSlash({id, label, keywords, icon, run(state)})` adds slash-menu items.
  Also `AFE.parse(md)` (block list), `AFE.renderHTML(md)` (read-only HTML), `AFE.mdToHtml`, `AFE.htmlToMd(root)`, `AFE.roundTrip(md)`, `AFE.stats(md)`.
- Value format: plain Markdown that syncs as-is, with Trellis extensions (full list in the module header): `> [!NOTE] 💡` callouts,
  `<details>`/`<summary>` toggles (`<summary><h2>` = toggle heading), ```` ```lang ```` code (```` ```mermaid ```` diagrams), `$$…$$` / `$…$` math,
  `<u>`, `==…==`, `<span class="afe-c-<colour>">`, `<mark class="afe-bg-<colour>">`, `![caption|50%|center](src)` images, `:::gallery`,
  `:::: columns` / `::: column`, `[name](src "file"|"video"|"audio"|"pdf"|"card")`, `[label](url "mention")`, `@date(YYYY-MM-DD)` /
  `@remind(YYYY-MM-DD HH:MM)` (also writes an `abs` reminder), trailing ` ^blockid`, leading U+200E/U+200F for paragraph direction.
- `notesMarkdownHTML` is wrapped so previews render the extensions; `mdFallback` (CDN blocked) is the editor's own block renderer.
  KaTeX 0.16.9 and Mermaid 10.9.1 load lazily from cdnjs; without them math uses a built-in MathML renderer and diagrams show a note.

## Wave 9 data (js/wave9-data.js, prefix w9d)
```
recurrence.mode: absent | "copy" | "byDate" | "inPlace"   // Engine.complete: byDate → no successor on completion (the sweep adds each
                                   // instance on its date, done or not; strict only); inPlace → Engine.advanceInPlace: the same task stays
                                   // open with its dates / reminders / checklist moved to the next occurrence (lastDoneAt, doneCount)
area.parentId: area id | absent    // nested project folders (sidebar, Projects page, Area filter includes nested areas)
settings.defaultStartTime / defaultPlannedTime: "HH:MM" | null   // with defaultDueTime: a date-only value set by the user (updateTask
                                   // without opts.by, typed quick-add start / planned) gets the field's default time
settings.w9dCalHide: {feedId: true}   // subscribed calendars left out of Today / Upcoming (still in Calendar)
settings.keepTrackingOnDone: bool  // completing the tracked task keeps the timer running (js/tasks/time-tracking.js)
settings.myName: string|null       // "Assigned to me" (route assigned) also lists tasks whose assignee is this name
gx source.includeUnassigned: bool  // Planner: import the default plan's unassigned tasks (default off); ext.ref carries planId, plan,
                                   // bucketId, bucket, mine, unassigned
```
Plug-in API (OrgPlugins.API): task objects also carry flagged / starred, focused, recurrence, repeat, rrule, reminders, reviewAt,
attachments (metadata), createdAt / updatedAt / completedAt; tasks.add / update validate the full model (W9D.modelFields): unknown
fields and changed read-only fields are errors and nothing is applied. New calls: tasks.addMany / updateMany (≤ 100 items), tasks.page
(query, {offset, limit ≤ 500}), limits(); projects.update takes reviewEvery and rejects unknown fields. New tasks: 500 a minute.
Export: `W9D.buildZip()` → {bytes, manifest} (backup.json, manifest.json, attachments/<owner>/<id>-<name>); `W9D.restoreZip(file)`.

## Wave 9 pages collection, sync-server tokens / previews / Unsplash, PDF export (js/wave9-pages.js, prefix w9p)
- **Pages are records** like tasks and projects: `S.pages` = `{[id]: page}`. Storage backends implement `putPage(p)` / `deletePage(id, ts)`
  (localStorage blob key `pages`, IndexedDB store `pages` in schema version 2, claude.ai db collection `data/users/<uid>/ws/pages`; a db that
  can't open that collection still loads). core.js `persistPage(p, del)`; deletes leave record tombstones (device meta `tombstones`, a WS_KEYS
  key, so an isolated workspace keeps its own). Snapshots carry `pages: {id: page}` (`TrellisSync.buildSnapshotFrom`, `planApply` →
  `putPages` / `delPages`, `applySnapshot`); the sync server stores, validates and merges them (vendored sync.js; `GET /v1/pages`).
- **Workspaces**: `S.pages` is the open workspace's view like `S.tasks` (js/core/store.js, `wsFullState().pages`, `inAllWorkspaces`);
  js/notes/pages.js and js/wave9-pages.js work on every workspace's pages (`Store.all("pages")`, filtering by workspace
  themselves); js/wave5-big.js puts only the open isolated workspace's pages (without `workspaceId`) in its snapshot and leaves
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
- **API tokens** (Settings → Sync → API tokens): `/v1/api-tokens` on the user's Trellis Sync server (`W6D.syncServer()`), scopes read / write /
  capture, optional project ids, expiry (7/30/90/365 days or never). Server rules: server/README.md.
- **Link cards**: with a sync server, `.afe-e-card` links get title / description / site name / https image from `GET /v1/link-preview`
  (DOM only, the Markdown is unchanged); device cache localStorage `w9p-lp-v1` (7 days, 150 entries).
- **Unsplash**: without an own key (`w7dUnsplash`), js/wave7-data.js searches through `/v1/unsplash/search` when the server reports
  `{available: true}` (`W9P.unsplashServer()` / `unsplashReady()` / `unsplashPing(dl)`).
- **PDF**: page More menu → Export as PDF (`ACT["w9p-pdf"]`, `W9P.pagePdf(id)`, pure `Wave9Pages.PDF.build(title, md)` → `{bytes, pages, bad}`):
  PDF 1.4, A4, Helvetica / Helvetica-Bold / Helvetica-Oblique / Courier with WinAnsi text, headings, lists, to-dos, quotes, code, rules,
  tables as rows, page numbers; emoji and block ids are left out. Text outside WinAnsi (`bad`) falls back to the print dialog.

## Zettelkasten (js/notes/zettel.js, prefix zk)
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

## Wave 10 data (js/wave10-data.js, prefix w10d; server/src/w10-data.js)
```
settings.w10dDateRem: {time: "HH:MM", start: bool, due: bool} | null   // date-only start / due dates remind at `time` on their
                                   // day (activeReminderTimes keys "start-day" / "due-day"); the dates stay date-only; today and later
attachment.blob: sha256 hex        // a large (local:"idb") file is also in the sync server's blob store
                                   // (PUT/GET /v1/attachments/blobs/<sha256>); other devices download it on demand into IndexedDB
attachment.blobEnc: {v: 1, salt}   // set when the blob was sealed under sync encryption (red team CRY-R2-04): `blob` is then the
                                   // SHA-256 of the sealed body (TrellisSync.sealBlob / openBlob, key from the sync key of `salt`)
```
- Sync (js/sync/sync.js): `planApply(state, merged, {base})` — `base` = the snapshot the sync uploaded; records created or edited and
  settings changed while the sync was in flight are kept / merged again instead of deleted or put back (`applySnapshot(merged, base)`).
  `syncNow()` called during a run whose snapshot misses newer local changes returns one shared follow-up run (`_syncInFlight` covers it).
- Sync server push: `GET /v1/events` (SSE: `hello`, `changed {by, at, enc}`, `presence`), `POST/GET /v1/presence`. The app's
  self-hosted client sends `X-Trellis-Device` on every request; an upload that changes no data sends no `changed`.
- API `window.W10D`: `remCfg`, `dateOnlyTimes(t)`, `server()`, `blobHandles(a)`, `uploadPending()`, `download(a, force)`,
  `loadDownloaded()`, `push` (state "off" | "connecting" | "live" | "polling", nudges, syncs, presence), `connect`, `disconnect`,
  `pushTick`, `onEvent`, `parseStream`, `publishPresence`. Tests: test/wave10-data.smoke.js (W10D-01, 04–07), test/wave10-data.test.js,
  server/test/wave10-data.test.js.

## Wave 11 search and citations (js/wave11-search.js, prefix w11s)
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
  `ZK.search` is wrapped) and saved searches. **Tasks keep their filter dialects**: bench.js `compileSearchQuery` is wrapped and passes
  every query to js/core/parse.js unchanged unless it needs something those dialects lack (parentheses, /regex/, `title:`, `type:`, `in:`,
  `modified:`, a `created:`/`updated:` range with `..`); then task-only terms (status:, @ctx, project:, %person, +x, !n, cf. …) are
  delegated term by term to js/core/parse.js. Queries with `&&`, `||` or `cf.` search tasks only (Vikunja / properties); `& | !` (trellis
  operators) go to js/core/parse.js for tasks and to a plain word search for notes. Saved filters (`settings.filters`) keep the task syntax.
- **Saved searches**: route `w11s-s-<id>` (editable query, notes + tasks results), sidebar group `data-nav-group="w11s"` (pinned ones),
  palette Navigate entries (`window.PAL_EXTRA` is an accessor that appends them), slip-box chips; `W11S.searches.{list, add, patch, del}`.
- **Citations** (pure `W11Bib`): `parseBibtex` / `bibToCsl` (BibTeX, biblatex, Better BibTeX), `parseCslJson`, `parseAny`,
  `findCitations(md, has)` (Pandoc `[@key]`, `[see @a, p. 3; -@b]`, bare `@key` when known; code, `[[links]]`, e-mail, `@date(` skipped),
  `cluster` (in-text), `entry` / `bibliography` ({md, html, text}), `renderText`. No CSL engine is loaded.
  UI: route `w11s-bib` (import file / pasted text, filter, literature notes, delete), Settings → Citations, `[@` / `@` autocomplete
  in AFE editors (`.w11s-ac`, ↑ ↓ Enter/Tab Esc), `.w11s-cite` atoms (keep `data-md`) with hover details, a References section on every
  page that cites known keys (style switch, Insert into note → a `## References` section, Copy, Export with citations). `ZK.importFiles`
  and the slip-box import take `.bib` / `.json`; `ZK.noteMd` → `W.noteMdExt` appends References (zip export keeps `[@key]`).
- js/notes/zettel.js fixes (audit): backlink / unlinked-mention context drops list, quote and task markers and keeps `#tags` (`ctxText`);
  `[[Title with spaces]]` previews show the title; graph labels are placed most-important first with overlap culling, "…" truncation,
  clamped inside the canvas, full title for the hovered node (`ZK.perf.labels`).
- API `window.W11S`: `Q`, `B`, `plan(q)`, `compileSearchQuery`, `notesGroupHTML`, `searches`, `lib()`, `style()`, `importText`,
  `addItems`, `litNote(key, open)`, `findLit`, `renderMd`, `refsMd`, `insertRefs(pid)`, `atomize`, `files` (exports), `test`
  (`noDownload`, `popDelay`, `budget`, `clock`). Tests: test/wave11-search.smoke.js (W11S-01…12), test/wave11-search.test.js.

## Wave 11 notes: templates, daily notes, [[ picker, heading / block links, embeds, aliases (js/wave11-notes.js, prefix w11n)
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
  "Align …" and the floating toolbar's align buttons. Tests: test/wave11-notes.smoke.js (W11N-01…10), test/wave11-notes.test.js.

## Wave 11 performance at scale (js/wave11-perf.js, prefix w11p)
- **Benchmark**: `npm run perf` (scripts/perf.js → app/test/perf-app.js; not in `npm test`), data from app/test/perf-data.js (10,000
  tasks / 50 projects, one with 2,000 tasks; 5,000 slip-box notes with ~15,000 links; 500 pages; a year of tracked time), stored in
  IndexedDB (`TRELLIS_PLATFORM = "pwa"` set before load), served by the real sync server. Budgets and the pre-wave baseline:
  app/test/perf-budget.json; a metric fails above budget + 20 % (`PERF_TOLERANCE`). Behaviour tests: test/perf-w11p.smoke.js (W11P-01…07).
- **Languages load on demand.** The page carries English only (js/i18n/i18n.js). js/i18n/languages.js fetches `locales/<code>.json`; where the
  page cannot fetch its own files (file://, fetch refused) it loads `locales/<code>.js` (generated by `node scripts/i18n-embed.js`, which
  also keeps the `ix-catalogues` block = `CATS.__fetch/__script` current; `--check` in tests). The builds fetch only and do not ship the
  .js copies. `I18nX.preload()`: core.js initBackend waits (≤ 4 s) for the saved language before `S.ready`, so the first screen is in
  that language; localStorage `trellis-lang-v1` (per device, a hint only) starts loading last time's language while the page loads.
  New UI strings still go into app/locales/*.json; nothing else changes for modules.
- **Render passes**: `render` / `renderBody` / `renderSide` / `renderDrawer` run as one pass; `all()` (core.js `ALL_MEMO`) scans
  `S.tasks` once per pass and returns a copy per call; `saveTask`, `createTask`, `trashTask`-style writes, `applySnapshot`,
  `inAllWorkspaces` drop the scan. `counts()` is computed once per pass. Code that mutates `S.tasks` in place *during* a render and
  reads `all()` again in the same pass must go through those functions.
- **Windowed lists**: inside `renderBody`, `rowHTML` returns full rows for the first 150 rows (and the open task) and light rows after
  that: `<div class="row w11p-ph" data-act="open" data-id>` with the title. Boards (js/projects/project-pages.js cards), tables (ui-project.js,
  js/projects/database.js grids) and the Pages sidebar tree use `W11P.win(items, render, {kind: "card"|"tr"|"nav", keep})` (lists of more
  than 1.5× the limit only). Light items become full when near the screen (IntersectionObserver, one target in 8), when the keyboard
  lands on them (`kbMove`) or get focus; `W11P.hydrateAll()` fills every one (tests, printing). Code that walks `.row[data-id]` sees
  every task; code that needs a row's inner controls on a far row should call `W11P.hydrate(el)` first. Rows and cards use
  `content-visibility: auto`.
- **Other fixes**: js/notes/pages.js page tree in one pass (was O(n²): 25 s with 5,000 notes); js/notes/zettel.js `index()` reused within
  a task (`ZK.ixCool()` ends it; AFP writes call it); slip-box graphs over 600 notes are laid out in a Web Worker
  (`W11P.layoutAsync`, main-thread fallback), with a provisional 8-iteration layout first; Date#toLocale*String formatters cached
  (js/i18n/languages.js); js/wave6-ui.js placeholder fitting no longer forces a layout on wide windows.
- **Sync**: server `mergeSnapshots` compares records without building sorted JSON (`sameStable`) and answers `upToDate: true` when its
  merged copy equals the upload; the clients (wave5-data.js, sync-selfhosted.js, platform.js) then skip downloading the snapshot.
  js/sync/sync.js memoises each record's JSON during one merge.
- **Upload at once while live** (TickTick #123): with the wave-10 live channel connected (`W10D.push.state === "live"`), local writes
  (Store change events, not those with origin `remote` (`applySnapshot`) or `sync`) start a sync 1.5 s after the last one; at least
  1.5 s (or 2× the last sync's duration) between uploads; tracked-time saves from the timer wait up to 60 s; a sync started by anything
  else carries pending edits. Per device off switch: Settings → Sync → Live upload (js/sync/live-upload-switch.js) or `W11P.setLiveUpload(false)` (device meta `w11pLiveUpload: false`). State:
  `W11P.upload` {pending, runs, edits, lastMs, lastWhy}.

## Wave 12 hardening + platform (js/sync/live-upload-switch.js, prefix w12c)
- **Script preloads**: the page's meta Content-Security-Policy turns off Chromium's preload scanner, so `index.html` carries a
  generated `<link rel="preload" as="script">` block right after the CSP (every local script, and the pinned CDN scripts with
  their SRI). **After adding, removing or reordering a `<script src>` tag run `node scripts/preload-sync.js`**
  (test/wave12-core.test.js W12C-N03 fails otherwise). scripts/build-web.js drops the CDN preloads (builds use app/vendor).
- **Plain-page storage overflow** (js/core/storage.js `LocalStorageStorage`, kind still `"local"`): a quota error on the blob moves
  everything to IndexedDB database `trellis-web` (stores tasks / projects / pages / kv, written completely first), then sets
  localStorage `trellis-backend-v1 = "idb"` and removes the blob; loads with that marker read IndexedDB and move small data
  (< 1 M characters of JSON) back to the blob. `where()` → `"localStorage" | "indexeddb"`. "Storage is full" only when
  IndexedDB fails too. Device meta stays in localStorage. Persist calls and Store events are unchanged.
- **One-time secrets** shown to the user (the new API token) go in a read-only `<input>`, not a text node, so the wave-11
  redactor (text inside role=status/alert) leaves them; copy falls back to select + `execCommand("copy")`.
- **Live upload switch**: Settings → Sync → "Live upload" (`W12C.liveUpload()`, `W12C.setLiveUpload(on)`).

## Wave 12 notes / Zettelkasten (js/wave12-notes.js, prefix w12n; surgical edits in js/notes/zettel.js)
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
  (resolved by js/wave5-big.js attOf and loaded by js/wave7-data.js like task attachments). `ZK.lastImport.stored` is a promise.
- **Note IDs**: `W12N.changeId(pid, id)` → `{count, changes, undo}` | `{error: "format"|"taken"|"note"}`.
- **Per-note goal**: `page.zk.goal` (words). **Source mode**: `S.ui.w12nSrc = pid` (session only). Footnotes `[^id]` render as
  `sup.afe-atom.w12n-fn` (data-md keeps the Markdown); ```query blocks get a `.w12n-qres.afe-ui` box (not saved).
- **Citations**: `W11Bib.ext[id] = {label, numeric, cluster(items, lib, narrative, ctx), entry(it, ctx), bibliography(keys, lib)}`
  extends js/wave11-search.js; `W11Bib.styleList()`. `W12Csl.compile(xml)` (pure, Node) is a CSL 1.0 subset processor; built-in
  `ieee`, `harvard`; loaded styles in `settings.w12nCsl = {"csl:<id>": {title, xml, updatedAt}}` (device). `settings.w11sStyle` may
  hold any registered id. Export with citations: `W12N.exportPdf(pid)` (W9P.PDF), `W12N.exportDocx(pid)` (`W12N.docxBytes(title, md, refs,
  heading)` = lib/ooxml.js on the shared document model, see "Office exports").
- **Sidebar**: a page with `zk.box` and more than 150 children is not auto-expanded in the page tree (js/notes/pages.js).
- Tests: test/wave12-notes.smoke.js (W12N-01…11, W12N-PERF), test/wave12-notes.test.js (W12N-U01…U05).

## Office exports: OpenDocument, Word, Excel and LibreOffice conversion (lib/docmodel.js, lib/odf.js, lib/ooxml.js)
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
- **UI** (js/notes/office-export.js, hook object `OfficeExport`, i18n `xo.*`; loaded after js/wave12-ui.js, the three libraries before
  js/wave12-notes.js). An "Export…" dialog (`OfficeExport.open({kind, id, ok, vid})`) where export already lives: a page's More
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
## Edgeless whiteboards (js/edgeless*.js, lib/edgeless-model.js, lib/edgeless-geom.js, prefix edg)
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
  gets a Page / Edgeless switch. Keys while the board has focus (`[data-keys-own]` keeps js/settings/key-presets.js, js/ui-extra.js and the
  pane navigation away): V H S C P Shift+P E T N F M, Delete, Enter (edit), Tab (cycle; mind map: child), arrows (nudge;
  mind map: move), Ctrl+A / C / X / V / D / Z / Shift+Z / Y / G / Shift+G / Shift+L, ] [ Ctrl+] Ctrl+[, Shift+1 / Shift+2,
  Ctrl+= / - / 0, space-drag, F5 / Alt+P (present). Per device: localStorage `edg-view-v1` (view per page), `edg-grid-v1`,
  `edg-mini-v1`, `edg-style-v1` (last style per tool). Synced: `settings.edgTemplates = [{id, name, els, updatedAt}]` (≤ 30
  of ≤ 300 elements; checked with the schema when used).
- **API.** `Edgeless.mount(pid, focusId)`, `Edgeless.destroy()`, `Edgeless.setMode(pid, "doc" | "edgeless")`,
  `Edgeless.state` (the open board: `{pid, els, sel, view, …}`), `Edgeless.framesToSlides()` (open board) and
  `Edgeless.slides(pageId)` → `[{id, title, x, y, w, h, elementIds}]` in frame order (the model for presentation and a
  future ODP export: each slide is one frame's area). Internal API for the js/edgeless-*.js files: `Edgeless._` (types,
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
## Plane gaps (js/plane/views.js PLV, plane-pages.js PLP, plane-items.js PLW, plane-types.js PLT, plane-home.js PLH, plane-import.js PLI; strings plx.*)
Clean-room from Plane's documentation (AGPL-3.0, no code read). Loaded after js/wave12-ui.js, in that order. docs/benchmarks/FULL-PLANE.md.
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
  and subscribed items updated in the last day (server/src/w10-int.js `slackText(d, s, base, now)`).
- Tests: test/plane-a.smoke.js (PLA-xx), test/plane-b.smoke.js (PLB-6x…100), test/plane-home.test.js, test/plane-import.test.js, PLB-0x /
  PLB-3x in parse.test.js and importers.test.js, PLB-60 in crdt-fields.test.js, PLB-95 in server/test/wave10-int.test.js; perf metric
  `view.planeSheetMs`.
## Docs and sharing wave (js/docs-*.js, prefixes dx / dxh / dxp / dxc / dxe / dxk / dxa / dxi / dxo; server/src/publish.js)
Clean-room from docs/benchmarks/FULL-AFFINE.md, FULL-ANYTYPE.md and the Plane audit; each module's header holds its full spec.
Scripts load after js/wave12-ui.js: lib/doc-render.js, js/notes/docs-core.js, then history, publish, comments, embeds, editor, ai,
io, org (all classic scripts, one global each: `DX`/`DocsCore`, `DXH`, `DXP`, `DXC`, `DXE`, `DXK`, `DXA`, `DXI`, `DXO`).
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
- **DOM safety net** (js/wave11-sec.js `W11X.frameOk`): checkers `el → true` that vouch for an iframe (DXE: an allow-listed player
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
## Object model (lib/objmodel.js ObjModel, js/objects/objects.js OM, js/objects-ui|views|graph|dates.js OMUI; prefix om, strings om.*)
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
- **Templates**: template pages (children of the Templates page, js/wave11-notes.js) carry `tplType` (the type they belong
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
  (route bodies show "Loading…" until then). The builds copy every js/ file; the PWA service worker caches these on first
  use (offline from then on), since it precaches only the preload block (see scripts/build-web.js `precachePlan`).
- **Compatibility**: snapshot format unchanged. Older clients hide otype records from page lists, tree, search and the server's
  page API (as for collections), keep `typeId`, `cf`, `lprops` as plain fields, and show project fields as before (the
  library reuses their ids). An older client's edit makes the copy's clocks stale, so `cf` merges by the whole-record rule there;
  the next new-client edit describes the map again. A task whose typeId is a library type is untyped for older Plane code.
- Tests: test/objmodel.test.js (OMU-01…05), test/crdt-fields.test.js OMC-01 (per-property merge, old-format devices), OMC-02
  (type / property records and type changes across devices), test/objects.smoke.js OBJ-01…10 (OBJ-10: two devices on the sync
  server).

## Round-2 audit fixes (js/docs-r2.js DXR, js/edgeless-r2.js, js/plane-r2.js PlaneR2; server/src/prsync.js)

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

## Taskwarrior round-2 follow-up (lib/tw-prio.js TwPrio, lib/tw-r2.js TwR2Lib, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/timers-and-stats-ui.js TW2UI; prefix tw2)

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

## Taskwarrior round-3 fixes (js/core/parse.js, js/taskwarrior/virtual-tags-and-timers.js TW2, js/taskwarrior/properties.js, js/taskwarrior/taskwarrior.js fill ahead, server/src/w10-int.js; prefix tw3)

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
  project form, js/mindwtr-gaps.js New project), dropping several dragged rows, Quick Move. Inside a confirmed run nested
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

## Plug-in attributes, user shortcuts and more issue trackers (lib/uda.js TrellisUda, js/taskwarrior/shortcuts.js TW4U, lib/bw-sources.js TrellisBwSources; prefix tw4)

The last three partial Taskwarrior rows (docs/benchmarks/FULL-TASKWARRIOR.md, "Remaining partial rows"). Tests:
test/uda.test.js (UDA-xx), test/taskwarrior-r4.smoke.js (TW4S-xx), server/test/bw-sources.test.js (BWS-xx).

- **Plug-in attributes (row 19).** New task field `uda`: a flat map `{"<ns>.<name>": value}`.
  - *Plug-in API* (js/wave9-data.js): `tasks.add`, `tasks.update`, `tasks.addMany`, `tasks.updateMany` accept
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
  - New UX helpers (js/ui-extra.js): `UX.actions(skipRegex?)` → `[[id, label]]`, `UX.runAction(id)` → the action's
    result, or `null` when there is no such action. `Plane.palAll()` (js/plane/plane.js) lists the palette entries.
  - js/taskwarrior/shortcuts.js loads on first use (a bound key, or Settings → Keyboard); js/taskwarrior/virtual-tags-and-timers.js registers the bound slots'
    key actions at start-up.
- **Issue trackers (row 203).** `TrellisBwSources.installSources(GX)` adds `youtrack`, `bugzilla`, `pagure`, `taiga`,
  `phabricator`, `todoist`, `kanboard`, `shortcut`, `trac` to GX.SOURCES (same contract: `fetch(p, o)` → items,
  `close` / `reopen(p, item, o)`; `p` = the saved source {baseUrl, token, user, …}). Optional per-source settings:
  YouTrack `query` (default `for: me`), `closeCommand` / `reopenCommand` (default `State Fixed` / `State Open`); Bugzilla
  `reopenStatus` (default `CONFIRMED`); Phabricator `closeStatus` (default `resolved`). The account field (`user`) is the
  login for Bugzilla (else `GET /rest/whoami`), Pagure (else `POST /api/0/-/whoami`), Kanboard and Trac.
  - In the page, js/wave12-ui.js registers a stand-in per type (`{stub: true, bw: true, label, system, webName, needs*}`)
    whose fetch / close / reopen load js/integrations/issue-sources-more.js and lib/bw-sources.js (`W12U.loadSources()`) and hand over;
    `js/integrations/issue-sources-more.js` is no longer a start-up script. A web page runs every type with a `webName` on the sync server
    (js/wave10-int.js `serverRunner`). Labels: `w12u.srcBw` "{name}: assigned to me".
  - Server: vendor/bw-sources.js (server/scripts/vendor.js), types listed in `GET /v1/integrations` `sourceTypes`.
    src/safe-fetch.js on a redirect to another origin also drops `X-BUGZILLA-API-KEY` and `Shortcut-Token`, and refuses
    to follow when the request has a body (a 307 / 308 would resend it; Conduit's `api.token` is a form field).

## Red team round 12 (js/io-extra.js imports, js/taskwarrior/undo.js TWJ, js/org-extra.js OrgWs.hold, js/core/main.js, js/mindwtr-gaps.js)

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
- **Journal** (js/taskwarrior/undo.js): `TWJ.action({label, ops, undo, ws, unfinished})` records into workspace `ws`'s journal and
  stamps `entry.ws` (generic undo then skips records outside it); an import's update steps carry `fields: {k: [before,
  after]}`. `append(id, ops, ws)`, `finish(id, {label}, ws)`, `detach(id)` (drop the session closure), `undoEntry(id, ws)`,
  `forget(id, ws)`, `find(id, ws)`.
- **Interrupted import**: before the first slice the journal action (`unfinished: true`, written at once) and the meta key
  `ioImportRunning` = `{tab, ws, journalId, batch, src, at}` (heartbeat every 2 s) are stored; each slice appends its steps.
  At start-up a marker left by this tab, or one older than 10 s, opens "An import didn't finish" (`io-int-undo`: generic
  undo of the action, or trash the batch's tasks when the action is gone; `io-int-keep`: keep and close the action).
- **Recovery snapshots** too large for localStorage (`recoverySnapshots.lsMax`, default 5 M characters) are stored in
  IndexedDB `trellis-recovery` / `snaps` key `list` (flag `trellis-recovery-idb` in localStorage) and read back at start-up
  (`recoverySnapshots.ready`).
- **Occurrences-ahead hand-over** moves a trashed carrier's rule only to an occurrence in the carrier's workspace, and in a
  space only to one the same member created (`createdBy`).
- **Timer log on restore**: the entries a restore claims are removed from `settings.twTimeLog` only once the restore is
  committed (a change listener); a refused restore keeps them.
- **Filters**: a run of `not` / `!` folds to one negation or none (no recursion per word); `( … )` nests at most 100 deep
  ("The filter nests groups more than 100 levels deep.").
- **Server before-write hook**: tasks a write removes (tombstones in API-token uploads and delta pushes, purges) are
  `beforeDelete` changes and count toward the bound of 500 per HTTP request (an MCP JSON-RPC batch shares one budget:
  `service.withHookBudget`); a 2xx answer that is not a JSON object, or a present but falsy `reject`, refuses the write.

## App lock (lib/applock.js AppLockCore, js/security/applock.js AppLock; prefix lk, strings lock.*)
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
  js/wave5-big.js `fixTitle`); scheduled redraws are held (`holdRender`); every other body child is `inert`; key events
  stop at the lock screen. Sync keeps running and writes records; they are drawn on unlock. In-page notifications fired
  while locked are "Trellis" / `lock.notif` (js/tasks/reminders.js `sysNotify`, js/platform/platform.js `nativeNotify`); reminders the native
  shells schedule with the OS carry the same generic text while a lock is set (js/platform/platform.js `upcoming`).
- **Lock screen** `#appLock`: `role="dialog"`, `aria-modal`, `aria-labelledby="lkT"`, a labelled password field (`inputmode=numeric`
  for a PIN), a polite status line (`#lkSt`) for wrong attempts and waits, Tab / Shift+Tab kept inside, Escape leaves the erase
  warning; direction and language follow the page (re-labelled when the catalogue arrives).
- **Wrong attempts**: `fails` and `until` are written with the record on every wrong attempt, so a reload keeps them. Three free
  attempts, then 15 s, doubling per wrong attempt, at most one hour (`AppLockCore.delayFor`). During the wait nothing is
  checked (`AppLock.unlock` → `"wait"`). A right secret resets both.
- **Idle and hidden**: no pointer, key, wheel or touch input for `idle` minutes locks (checked every 5 s); `hide` locks on
  `visibilitychange` to hidden.
- **Forgot it?** shows a warning; "Erase and start over" clears localStorage and sessionStorage, deletes every IndexedDB database
  of the origin (`indexedDB.databases()`, plus the known Trellis names) and the `trellis-rt*` runtime caches, stops the unloading
  page from writing anything back, and reloads. Copies on a sync server, in a sync folder, on other devices or in the claude.ai
  host database are not touched.
- **Settings → General → App lock** (section id `lock`): turn on (PIN or passphrase, entered twice), idle minutes, lock when
  hidden, Lock now, change (current secret required), remove (current secret required). "Lock now" is also in the Ctrl+K palette
  and on Ctrl+Shift+L (Cmd+Shift+L); without a lock it points to Settings.
- **Biometrics**: a "Use biometrics" button appears only when a Capacitor `NativeBiometric` plugin is present
  (`verifyIdentity`); none ships today and no native code was added.
- It does not encrypt anything: see docs/SECURITY-MODEL.md "App lock".
API: `AppLock = {lockNow(), lock(), unlock(secret) → Promise<"ok" | "wrong" | "wait">, fill(el), html(), rec(), locked(), wipe()}`;
`AppLockCore = {KEY, ITER, MIN_ITER, IDLE_CHOICES, check(kind, s), hashSecret(s, salt?, iter?), verify(rec, s), delayFor(n),
norm(rec), afterFail(rec, now), afterOk(rec), waitLeft(rec, now)}`. Tests: test/applock.test.js (LKU-xx), test/applock.smoke.js (LK-xx).

## Files as objects (lib/fileobj.js FileObj, js/objects/files.js FilesUI; prefix fo, strings om.f*)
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
add(files)}`. js/objects/files.js and lib/fileobj.js load on first use. Tests: test/fileobj.test.js (FOU-xx), test/files.smoke.js (FO-xx).

## Round 10 (clean-room build) — wave D: server and native shells (js/platform/native-shell.js W13D; prefix w13d, strings w13d.*)

Loaded on first use, never at start-up. `index.html` carries a small inline stub that defines `W13D.safeHref(url,
{preview})` (N8: returns the URL, or `null` for `javascript:`, `vbscript:`, `file:` and `data:` links; raster `data:image`
only with `preview`) and adds `js/platform/native-shell.js` 3 s after start when the apps' platform layer or a Trellis Sync server
is present; `js/platform/platform.js` adds it when a native feature needs it. The module extends the same `W13D` object
(`full: true`) and wires itself through `SETTINGS_SECTIONS` (ids `w13d-imap` → Integrations, `w13d-win` → General,
`w13d-api` → Integrations, `w13d-cal` → Calendar) and `ACT` (`form:w13d-imap`, `w13d-imap-check`, `w13d-imap-off`,
`w13d-win`, `w13d-api`, `w13d-api-regen`, `w13d-api-copy`, `w13d-cal-on`, `w13d-cal-target`, `w13d-cal-refresh`).
Pure parts (tests: `test/w13-native.test.js`, `test/w13-native.smoke.js`): `safeHref`, `version(rec)` (64-bit FNV-1a ETag),
`traySummary`, `createTray`, `windowPrefsHTML`, `windowPrefsPatch`, `titlebarHTML`, `createApi`, `eventFor`, `createCalPush`,
`captureFields`, `importQueue`, `snapshotOf`, `writeSnapshot`, `wireAppGroup`.

- **Files preview (N8, js/objects/files.js).** `FilesUI.previewKind(entry)` → `image` (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO), `pdf`,
  `audio`, `video`, `text` (text/plain, Markdown, CSV, TSV, JSON, logs) or `other` (offered as a download). SVG, HTML, XHTML
  and XML are `other`.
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

## Module notes kept out of start-up files

Round 10 (clean-room build, wave D) moved these header comments here unchanged, to keep the page's start-up weight within its
budget (the scripts are loaded at start; this file is not).

### `app/js/core/store.js`

Moved here by Round 10 wave E (same reason).

```
Trellis store: the write funnel for synced data and the canonical record state (docs/REFACTOR-PLAN.md steps 1.1-1.7;
CONTRACT.md "Store contract"). Loaded after storage.js and before core.js.

The Store holds the canonical maps of every workspace's tasks, projects and pages. S.tasks / S.projects / S.pages
(Store.expose(S) in core.js) are views of them: with no view filter a view is the canonical map itself; with one
(js/org-extra.js: the open workspace) it is an object whose own, enumerable properties are exactly the visible records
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

### `app/js/notes/docs-history.js`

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
  encryption is on, js/wave10-data.js blobBody) and listed on the page record as `page.hist` = [{id, at, dev, devName, blob,
  enc?, size}] (newest cfg.syncKeep = 20; an "id" array merged per item, lib/crdt-fields.js). Other devices list those
  entries and fetch the blob when one is opened. The server's per-namespace blob quota bounds the space.
Restore: the current text is kept as a closed snapshot, then title and body are written as a new local edit (Store.put stamps
  it now, so it merges like any edit: the restore wins over older concurrent text, block by block) and recorded as a new
  snapshot labelled "Restored from …".
UI: page More menu → "Version history" (modal): versions by time with device, "Changes in this version" or "Compared with
  the current text" (block diff: added blocks green, removed red), Restore (second click confirms).
API: DXH = {list(pid), get(vid), close(pid), record(pid), restore(pid, vid), open(pid), diff(oldMd, newMd), blocks(md),
  upload(pid), cfg, test}. Tests: test/docs-history.smoke.js (DXH-xx).
```

### `app/js/notes/docs-org.js`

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

### `app/js/sync/crdt.js`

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
 * is a tombstone); settings (they keep settingsMeta); id, updatedAt, deletedAt, _clk and tracked time (tsd, timeSpent,
 * tsdAt: they merge on tsdAt) are never stamped fields (TrellisSyncMerge.CLOCK_SKIP).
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

## Wave 13 B: projects, areas, review, bulk editing (js/projects/project-tools.js W13B; prefix w13b, strings w13b.*)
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
  is restored (a local put whose `deletedAt` went from set to empty), js/mindwtr-gaps.js gives back `projectId` to live tasks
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
- **Weekly review look-back (N3).** `W13B.recapHTML(done)` under the counts of the last weekly step (ui-flows.js rvComplete):
  the same completed set grouped by project or area (per device `lpGet("rvRecapGroup")` `"project"` | `"area"`), sums of
  estimates and tracked time, titles open a read-only dialog.
- **Fill in estimates (N4).** Next / Focus / Board filters (`S.ui.nextFilter.time`, saved Focus filters `filter.time`) take
  `"none"` = no estimate (besides minutes); the filter language takes `time:none` (also `time=none`). Old devices compare
  `estimate <= "none"`, which matches nothing: a saved filter with `"none"` shows an empty list there. The bulk bar's Time
  estimate control (presets 5–240 min, Custom…, Clear) writes `estimate` on every selected task in one change set.
Tests: test/w13-org.smoke.js (W13B-xx).

## Wave 13 C: calendar feeds, page titles, Outlook Tasks CSV, Dropbox, offline speech (prefix w13c)
Files: js/wave13-cal.js (start-up, small: `W13C`), js/wave13-cal-more.js (`W13CM`, loaded on first use), js/ai/stt-local.js
(`TrellisSttLocal`, on first use), lib/ics-expand.js (`TrellisIcsExpand`, on first use; also `module.exports`). Strings `w13c.*`.
Tests: test/w13-ics.test.js (W13I-xx), test/w13-import.test.js (W13M-xx), test/w13-cal.smoke.js (W13C-xx).
Start-up weight: wave C adds one script line and pays it back by loading the feed expander and the template gallery data
(js/tasks/template-gallery-data.js, called through `W10A.setGallery`) on first use.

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
- **Page titles (N1).** A task created here (origin local; not imported: no `importBatch` / `importId` / `ext`) whose title is
  exactly one http(s) address gets `links: [{id, title: url, url}]`; with the per-device switch on (`lpGet("lookupTitles")
  !== false`, Settings → Quick add → Web addresses) the page title replaces the task title and that link's label, only if
  both still read the address. Title: `og:title`, then `twitter:title`, then `<title>` (W10A.ogFrom), whitespace collapsed,
  200 characters. Fetch path: TrellisPlatform.http (apps, W10A.appPreview), else the sync server's
  `GET /v1/link-preview?url=` (404: previews off, fall back), else a direct `fetch` (credentials omitted, no referrer,
  5 s, 512 KB, HTML only, the final URL re-checked); none in the claude.ai artifact or the sandbox. `W10A.hostOk` refuses
  loopback, private, link-local and .local hosts before any request. A failed lookup is retried once at the next start
  (`lpGet("w13cRetry")`, at most 50 ids). `W13C.lookupLabel(url)` → Promise of the title or null (for the editor's links).
- **Outlook Tasks CSV (N6).** Settings → Data → More importers → "Microsoft To Do (Outlook)": `IOX.outlookTasksCSV(text,
  {fileName, plan, now, legacy})` (attached by js/wave13-cal-more.js; it uses `IOX.kit`, and importers.js now exports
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
  provider stays. Disconnect (Sign out) clears the device's tokens and leaves the Dropbox files. Tokens stay in device meta
  `gxDropbox`. `GXUI.dbxDeps()` hands the lazy module the fetch / auth / account.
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
  follow the setting (js/wave10-ai.js). Remove model empties the store.

## Round 10 clean-room wave A (core.js fmtDateCal, js/tasks/interact.js W13A, js/tasks/inline-rename.js W13AX; prefix w13a, strings w13a.*)
- **Undo notices** (Settings → Keyboard → "Offer Undo after each change"): per device, `lpGet("undoToasts") === false` is off
  (unset is on; never in `S.settings`). Off: `toast(msg, undo)` still runs `UNDO_WRAP` and sets `S.lastUndo`, so Ctrl/Cmd+Z, `z`
  and the Undo history work as before, but draws nothing; `toast(msg, undo, true)` (keep) draws the text without the button.
  Toasts without an undo are unchanged.
- **Calendar system** (Settings → General, beside Date format): `S.settings.calendarSystem`, an Intl calendar id (`persian`,
  `islamic-umalqura`, `islamic-civil`, `hebrew`, `buddhist`, `japanese`, `indian`, `chinese`; unset or `gregory` = Gregorian).
  Synced, settings group **appearance** (lib/sync-merge.js SYNC_KEYS / SYNC_GROUPS); older clients ignore it. Only systems the
  browser's `Intl.DateTimeFormat` accepts are offered. Display only: `fmtDateCal(ymd, intlOptions?)` (core.js) formats the
  non-relative branch of `fmtDate` / `fmtWhen` and the calendar's headers (`calLong`, month title = the calendar's months the
  Gregorian month spans); with Date format dmy / mdy / dmon the preset uses that calendar's day, month and year; `iso` stays
  Gregorian. Today / Tomorrow / weekday names win as before. Stored dates, typed dates, pickers, CSV / JSON / iCalendar /
  Markdown exports stay ISO Gregorian.
- **Installed font** (Settings → Appearance → Font family → "Installed font…"): per device `afaFont: "custom"` +
  `afaFontName` (letters, digits, space, `-`, `_`, ≤ 100 characters, quoted in CSS, the theme font behind it). With
  `window.queryLocalFonts` (or a desktop `TrellisPlatform.fontsList`, when present) the family names are listed after the user
  picks the choice; otherwise the Font name field alone. The list stays in memory on the page only.
- **Rename in the row**: task menu "Rename" (one task) and, per device `lpGet("f2Mode")` = `"row"` (default in the Mindwtr look) or
  `"ed"` (default otherwise: the editor's title, as before), the Rename key (F2). `input.w13a-rename` replaces `.row-title`;
  Enter / blur save the trimmed title through `updateTask` (empty keeps the old one; no quick-add parsing), Esc cancels. Rows
  without `.row-title` (board cards, table cells) open the editor's title instead.
- **Shift+Enter** (every preset; Vim `e`, Emacs Ctrl+E): `openTaskEdit(id)` (ui-detail.js) opens the drawer with the notes as
  an editor (whatever "Notes open in" says; Rich text stays Rich text) and the caret at the end of the title. The ? sheet lists it.
- **Task menu** gains Copy notes (only when the notes are not blank; the notes exactly as stored) and Copy details
  (`taskDetailsText`, the drawer's text).
API: `W13A = {load(), f2Row(), rename(id), font()}` (startup stub); `W13AX = {rename, font, fill, families()}` (js/tasks/inline-rename.js,
loaded on first use). Tests: test/w13-tasks.smoke.js (W13A-xx), test/w13-dates.test.js (W13D-xx).

## Round 10 follow-up hooks (js/tasks/drawer.js linkAdd / attA / attOpen / ACT "att-open"; core.js calLong; server/src/email-in.js)
- **Editor links (N1).** `#d-linkurl` Enter → `linkAdd(t, text)`: `[Title](url)` and `Title | url` store `{id, title, url}` as typed;
  a bare http(s) address stores `title: url` and, unless `lpGet("lookupTitles") === false` (then no request and no module load),
  asks `W13C.lookupLabel(url)`; the answer replaces that link's title only while it still equals the address. Other text keeps the
  old shape (title = the address without its scheme, 80 characters). New links carry an `id` (lib/crdt-fields.js "id" array).
- **Safe links (N8).** Drawer links render an `href` only when `W13D.safeHref` accepts it (scheme-less text gets `https://`;
  `host:port` counts as scheme-less); rtc-safe.js `safeUrl` (TrellisSafe.url) also refuses what `W13D.safeHref` refuses, so every
  `safeUrl` caller follows it. Rendered notes: `data:` image / audio / video / PDF links become `href="#" data-act="att-open"
  data-src=…`; other refused links lose their `href`. Attachments: `attA(a, src)` = `<a data-act="att-open" data-v=id>` with a
  real `href` only for a non-`data:` source of a viewable type; `attOpen(src, name, type)` turns a `data:` source into a `blob:`
  copy (revoked after 60 s), opens viewable types (`ATT_VIEW`: PNG, JPEG, GIF, WebP, AVIF, BMP, PDF, audio, video, text/plain;
  for `data:` the URL's own type counts) in a new tab without an opener, and downloads everything else under the file's name.
  Used by the task drawer, the project dialog (js/mindwtr-gaps.js) and the PDF fallbacks (js/views-extra.js).
- **Calendar system (A35).** `calLong(ymd, intlOptions)` (core.js; was ui-calendar.js) = `fmtDateCal(ymd, o)` or the Gregorian
  `toLocaleDateString(undefined, o)`; used by the calendar headers, Today / Upcoming / Forecast subtitles, My Day's subtitle,
  "Created" in the editor and the weekly review's "Since". `fmtExact` (hover titles) uses `fmtDateCal` (with a Date format: the
  Gregorian weekday + the preset on that calendar's numbers; ISO stays Gregorian). Group by completion: months of that calendar
  (key from the month's first day). Gregorian output unchanged.
- **Dropbox files of another device (225).** js/wave7-data.js leaves `dbx` files out of its "Large files" note and its link text
  says the file is in Dropbox (`w13c.dbxAway`); js/wave13-cal-more.js dbxDrawer shows that line when the file is neither here nor
  downloading; js/wave10-data.js `blobHandles` excludes `dbx` files and never fetches them from the sync server.
- **Mail charsets (G1).** `parseRaw(raw)` takes the message as a Buffer (bytes kept: the IMAP watcher and `message/rfc822`
  webhook bodies pass it so) or a string (taken as UTF-8 text). `decodeText(bytes, charset)` = TextDecoder(charset); none, US-ASCII
  or an unknown label → UTF-8 if valid, else windows-1252. `decodeBody(body, transferEncoding, charset)` undoes base64 /
  quoted-printable first. `decodeWords(header)` decodes RFC 2047 words by charset, joins adjacent words (whitespace between them
  dropped, also across folds; same-charset words decoded together) and reads the bytes between them like an unknown charset.
- Tests: `app/test/w13-hooks.smoke.js` (W13H-01…05), `server/test/w13-mail-charset.test.js` (W13G-00…06). Strings: `w13c.dbxAway`.

## Wave 13 E: calendar Starts toggle, review contexts, Dropbox revoke, sync-move check, safe links (js/wave13-e.js W13E; prefix w13e, strings w13e.*)
Clean-room build from the behaviour spec (no Mindwtr code read). js/wave13-e.js loads on first use: js/core/ui-base.js keeps `W13E`
(null until loaded), `lzJS(name)` (the loader W13B now shares), `w13e(fn, …)` (→ Promise of `W13E[fn](…)`) and `w13eh(fn, …)`
(its HTML, or "" and one redraw when it arrives). API: `W13E = {ctxStep(), ctxGroups(), moveGuard(to), missingFor(to), W}`.
- **Calendar "Starts" (E1, G2).** A chip beside "Completed" (`data-act="tc-starts"`, `aria-pressed`). Per device:
  `lpGet("calStarts") === false` is off (unset is on; never synced). Off: `calItems` pushes no date-only `start` items (also not
  for future repeats), so month, week, day, agenda (schedule) and the year view show due dates, planned days, timed blocks (a
  timed start stays a block) and calendar feeds only; a task whose start and due share a day shows once, for its due.
- **Contexts step (E2, G3).** `S.settings.reviewContexts` (bool, unset = off), synced: lib/sync-merge.js SYNC_KEYS and the
  optional **gtd** group (so it travels only between devices with that group on; older clients ignore it). Switch: Settings →
  Focus (beside "Include the Focus step in Daily Review") and the review overview (`review-home`). On: `STEPS.weekly` (ui-flows.js)
  inserts step id `contexts` after `waiting` and before `projects` (texts `i7.rv.weekly.contexts.*`; skipped, like other empty
  steps, when no open next action has a context). Off: the step list is the old array itself. Body `W13E.ctxStep()`: contexts in
  the Contexts page order (`allContexts()`), each with its open next actions (`status: "next"`, exact context); a context with
  none is listed (collapsed, 0) only when it is in `S.settings.contexts` and not one of core.js's six seeded defaults. Rows are
  `rowHTML` (complete, open, ⋯ menu) plus Move to… (`c:<context>` replaces the task's contexts, `p:<project id>` files it into
  an active project), Someday and Trash (`ACT.w13e`, `data-op`). "Looks good" collapses a context until the review restarts
  (memory only, keyed by `reviewState.weekly.started`).
- **Dropbox sign-out revokes (E3, G5).** `ACT["gx-signout"]` (js/integrations-extra.js) clears the device's tokens first (as
  before), then for `gxDropbox` calls `W13C.call("dbxRevoke", oldAccount, fetch)` (js/wave13-cal-more.js): `POST
  <apiBase>/2/auth/token/revoke` with `Authorization: Bearer <access token>` and no body. An access token that is missing or
  expires within 60 s, or a 401 answer, is refreshed once with the refresh token (`GX.refreshToken`; the new token is not
  stored) and the revoke repeated. Any failure (offline, error, refused refresh) shows a notice ("Signed out here. Dropbox could
  not be reached to revoke access; …"). Files in Dropbox are never touched.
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
- **Safe links (E5, N8 follow-up).** `linkHref(u)` (ui-base.js) = scheme-less text gets `https://`, then `W13D.safeHref`; used
  by the drawer links (ui-detail.js), people links (ui-flows.js `p.link`) and Plane module links (ui-plane.js): a refused link
  renders without `href`. The Files page Download (js/objects/files.js) is a button (`fo-dl`): a `data:` source becomes a `blob:` copy
  (revoked after 60 s) downloaded under the file's name; no `data:` href is put in the page.
- Start-up weight: the module, the dialog and the step body load on first use; the start-up stubs and 12 strings are paid back
  by moving js/core/store.js's header comment to "Module notes kept out of start-up files" below.
Tests: test/w13-wave-e.smoke.js (W13E-00…06; the Dropbox fake answers `/2/auth/token/revoke`, like test/w13-cal.smoke.js now).
