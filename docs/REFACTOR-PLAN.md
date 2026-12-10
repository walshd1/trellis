# Trellis architecture refactor plan (from a read-only investigation of `feat/sync-and-native` @ b99e899)

## 1. How the code is built today, with numbers

**Size and layout**
- `app/js/` has 73 classic scripts, about 52k lines (`i18n.js` alone is 6k). `app/index.html` loads 74 `<script>` tags in a fixed order (3 CDN libraries with SRI, then the `js/` scripts).
- 67 of the files are one IIFE each, exposing one global. The exceptions are `core.js` (114 top-level declarations), `ui-base.js` (86), `ui-sp.js` (72), `parity.js` (60), `ui-calendar.js` (59), `main.js`, `reminders.js`, `ui-detail.js`, `ui-views.js` and `ui-outline.js`. Together these put 405 top-level `function`s and about 298 top-level `const`/`let` into the shared global scope.
- The "wave" files are grab-bags. Each header lists 3 to 10 numbered, unrelated features. For example, `wave5-big.js` holds workspace isolation, the sandbox, Gitea/Redmine normalizers and more. So moving to "feature folders" means **splitting** files, not renaming them.
- `app/CONTRACT.md` is stale. Its "Code layout" section still points at a scratchpad path as the app root and says "no external libraries".

**Monkey-patching (three styles, not just `wrapGlobal`)**
- `wrapGlobal` is defined separately in 5 files (`wave5-big`, `wave6-ui`, `wave7-ui`, `wave10-data`, `wave11-perf`), with 41 call sites.
- The other two styles are bare reassignment, `fn = (orig => function(){…})(fn)` (marked by `eslint-disable no-global-assign`), and `window.fn = …`.
- In total, **163 override sites patch 73 distinct global functions**. The heaviest files are `wave5-big` 16, `org-extra` 13, `views-extra` 11, `ui-sp-vik` 8, `wave5-ui` 8, `ui-extra` 7, `integrations-extra` 7, `wave6-ui` 7 and `wave11-perf` 7.
- Longest chains, by number of files patching the function:

| Function | Files |
|---|---|
| `renderSide` | 13 (almost all only add DOM afterwards) |
| `renderDrawer` | 11 |
| `renderAlerts`, `notesMarkdownHTML` | 6 each |
| `counts`, `completeTask`, `saveTask`, `go` | 5 each |
| `persistSettings` | 4–5 |
| `openModal` | 4 |
| `persistTask`, `persistProject`, `persistPage`, `applySnapshot`, `syncNow`, `render`, `renderBody`, `rowHTML`, `helpModal`, `spSettingsHTML`, `activeReminderTimes`, `submitQuickAdd`, `parseQuick`, `fieldsFromParsed` | 3 each |

- Some wrappers mark themselves to avoid double-wrapping (`_w11x`, `.w10u`).
- There are **1,870 `typeof X === "function"/"undefined"` guards**. These are soft load-order dependencies, including backward ones: `ui-flows.js`, `ui-detail.js` and `ui-extra.js` reach forward to `W9P`, `W9A` and `W5B`.

**The persist chain is already acting as a change-event bus**
- `persistTask` is wrapped by `org-extra` (workspace visibility), `wave5-big` (stamps `workspaceId` while `isoApplying`), `wave10-ui` (save-failure retry) and `wave11-perf` (live upload after a local edit).
- `persistSettings` is also wrapped by `wave9-pages` (migration) and `org-extra` (`normalizeAll`). `persistPage` is also wrapped by `wave9-pages` (page memory).
- The wrappers tell local edits from sync writes with re-entrancy counters (`applying++` around `applySnapshot`/`syncNow`/`spTick` in `wave11-perf`, `scopeDepth` in `org-extra`). This is exactly what an origin-tagged store event should replace.

**How state `S` is changed** (`core.js:131`, a plain object: `tasks`, `projects`, `pages`, `settings`, plus UI fields)
- Records are mutated in place, then saved. About 647 `t.x = …` / `p.x = …` writes are followed by `saveTask(t)` (197 calls, 32 files), `saveProject` (115), `saveTaskSoon` (12, a 450 ms debounce) or `saveSettings` (239).
- `saveTask` sets `updatedAt`, does `S.tasks[id] = t`, calls `persistTask`, then `scheduleRender()`.
- Settings: 184 direct `S.settings.k = v` writes in 36 files, plus 9 nested writes, then `saveSettings()`.
- Direct collection writes: `S.tasks[id] =` 15 times, `S.projects[id] =` 8, `S.pages[id] =` 1. `delete S.…` appears 24 times.
- Whole-collection replacement happens at 31 sites: restore (`io-extra.js:1098`, `ui-flows.js:1110`, `mindwtr-gaps.js:85`), the sandbox (`wave5-big.js:366`) and load/subscribe in `core.js`.
- **`S.tasks` is temporarily swapped for a filtered "view"** while rendering, at `org-extra.js:666` and `:709` and `ui-plane.js:800` (step 1.5: `Store.withView`).
- **Workspaces hide records by making them non-enumerable inside `S.tasks`/`S.projects`/`S.pages`**, plus a custom `toJSON` (`org-extra.js:195-215`: `setVis`, `ensureToJSON`, `wsFullState`). Lists see only the active workspace; lookups by id, storage and sync see everything. This is the most CRDT-hostile piece in the codebase.
- Pages are edited in place and flushed by a JSON diff (`W9P.flush`), with block-level merge (`TrellisSync.stampPageBlocks` / `mergePageBodies`).
- UI state: 227 `S.ui.* =` writes. These are per-device and ephemeral.
- `newId` = `Date.now().toString(36)` + 5 random base-36 characters. That is weak for multi-device CRDT ids.

**Sync**
- `TrellisSync` in `sync.js` is pure, with `module.exports`. Merging is per-record last-write-wins on `max(updatedAt, deletedAt)`, with tombstones and per-key `settingsMeta`.
- `applySnapshot` (`sync.js:882`) writes `S` plus `persist*` directly and is wrapped 3 times.
- Live push and upload are in `wave10-data` and `wave11-perf`.

**Registries** (assignment/push counts)
- `ACT` 1,067 (34 action names are assigned more than once, i.e. overridden).
- `AFTER` 112, `SETTINGS_SECTIONS` 77, `BODY` 40, `ROUTES` 39, `NAV_EXTRA` 29, `DRAWER_SECTIONS` 25, `ROW_META` 21, `SETTINGS_CATEGORY_OF` 19, `COMPLETE_HOOKS` 13, `SWEEP_HOOKS` 11, `SYNC_PROVIDERS`.
- The registries are defined in `ui-base.js:4-11` and `core.js:490-491`. This is the healthy pattern to extend.
- There is no event bus: only `trellis-i18nx` and `trellis-vault-change` CustomEvents.

**How tests reach internals**
- `app/test` has 64 `*.smoke.js` and 27 `*.test.js` files, with 338 `page.evaluate` calls, all against `file://…/app/index.html`.
- Globals the smoke tests use, by count:
  - Functions: `go` 1,331, `today` 285, `all` 275, `saveSettings` 154, `openDrawer` 136, `render` 112, `completeTask` 64, `saveProject` 44, `saveTask` 40, `syncNow` 30, `renderBody` 16, `applySnapshot` 11, `quickAdd` 11, `scheduleRender` 10.
  - Objects: `S` 2,291, `AFP` 225, `TrellisStorage` 135, `GXUI` 60, `IOXUI` 52, `ACT` 46, `W9P` 42, `AFDB` 41, `W7D` 36, `TrellisSync` 36, `W10A` 35, `AFE` 35, `AFA` 33, `W11N` 26, `POMO` 26, `W5BUI` 24, `W10D` 24, `Engine` 22, plus the rest of the `W5*`–`W11*` hook objects, `ZK`, `LF`, `FDX`, `TTX`, `CAP`, `SPX`, `TSY`.
- **About 188 hard-coded `js/<file>.js` paths in tests:**
  - About 45 `require()` calls of pure modules (`sync`, `recur`, `parse`, `engine`, `zip`, `importers`, `storage`, `wave5-big`, `wave10-int`, `wave11-notes`, …).
  - `ui-calendar.smoke.js:20` and `ui-flows.smoke.js:9` build their own harness from a list of module names (with `existsSync` filtering).
  - `redteam-client.smoke.js:234` reads `js/integrations/plugins-api.js`; `sw-cache.smoke.js:58` reads `js/platform/web-push.js`; `platform.smoke.js:146` checks `js/core/storage.js`.
- 7 test files seed data through the `trellis-tasks-v1` localStorage key, and 24 use `addInitScript`.

**Server vendoring**
- `server/scripts/vendor.js` copies `engine.js`, `recur.js` and `parse.js`, plus optionally `sync.js`, `integrations-extra.js`, `wave5-big.js` and `wave10-int.js`, by **file name from `app/js/`** into `server/vendor/`.
- The server code requires `../vendor/<name>.js` (`trellis.js`, `merge.js`, `integrations.js`).
- CI fails if `server/vendor` is out of date (`ci.yml`: "Vendored app modules are current").

**Build and the "no build step" constraint: confirmed as real**
- The README says "plain JavaScript, no build step". `build-web.js` says "no bundler", and the version.js comment says "the artifact has no build step".
- The claude.ai artifact and file:// both run `app/index.html` directly.
- `build-web.js` copies `app/` recursively, takes the script list from `index.html` (and the service-worker precache from that list), and anchors injections on the regexes `js/core/core.js`, `js/core/storage.js`, `js/sync/sync.js`, `js/sync/trellis-sync-http.js`, `js/sync/sync-selfhosted.js` and `js/platform/platform.js` (lines 212-226). `build-web.test.js` asserts those positions.
- The service worker does `importScripts("./js/wave10-int.js")`, so that file must stay classic.
- The CSP is `script-src 'self' 'unsafe-inline' + CDNs`.
- There is no ESLint or TypeScript config, and no `typescript` in `node_modules`. The root `devDependencies` are playwright and the 3 vendored libraries. The server must stay dependency-free; the root may add dev dependencies.

## 2. Target architecture

The app stays as classic scripts and keeps `index.html` as the ordered manifest. It is reorganised into layers, each with a single direction of dependency:

```
app/js/
  lib/        pure, Node-requireable, @ts-check (engine, recur, parse, importers, zip, lunar, query (W11Query),
              sync-merge (pure TrellisSync), pdf, org (OrgX pure), sources (GX pure), w10i (pure part), w5b-normalizers)
  core/       hooks.js (Hooks), store.js (Store, change events), core.js (domain mutations: saveTask, completeTask, …),
              storage.js (backends), persist.js (storage adapter = Store listener), render.js (scheduler + registries),
              util.js (LX/IT fallback i18n, $all, esc, a temporary single wrapGlobal), ids.js
  sync/       sync.js (runtime, applySnapshot, syncNow), providers/*.js, enc.js, live.js (W10D push + W11P upload),
              selfhosted.js, http.js
  ui/         shell (ui-base, layout, keys, interact, outline, detail drawer, views, calendar, project, flows/settings)
  features/   workspaces/, reminders/, time-tracking/ (pomo, sp, tt), calendar/, kanban-views/, notes/ (appflowy-*,
              zettel, wave11-notes, wave11-search), ai/, integrations/, import-export/, look-and-feel/, security/
              (rtc-safe, redteam-client, wave11-sec), i18n/
  compat/     test-hooks.js (legacy W5U…W11X aliases if needed), legacy-globals.js
  main.js     boot, last
```

Rules:
- Each file is one IIFE that `@provides` one namespace and declares `@requires` in its header.
- Extensions go through registries and `Hooks` only. No reassigning globals.
- All writes to synced data go through `Store`. Persistence, render, live upload, workspace scoping and (later) CRDT are `Store` listeners or interceptors with a fixed priority.
- `S` remains as a compatibility facade: `S.tasks` keeps working, but holds the store's visible view of the active workspace.
- Every legacy global used by tests stays as an alias until the very end (a frozen "public test API").

## 3. Steps (each independently mergeable, all suites green)

Run before every step: `run-tests --unit`, the suites mapped to the touched files, `node scripts/build-web.test.js` and the server tests. CI shards run the full set. Size: S ≈ under 1 day, M ≈ 1–3 days, L ≈ more than 3 days.

**Phase 0: guardrails (no behaviour change)**
- **0.1 Architecture ratchet (S).**
  - Add `scripts/arch-metrics.js`, a no-dependency Node script along the lines of the analysis above. It counts per file: override sites (all 3 styles), `wrapGlobal` calls, direct `S.tasks|projects|pages[...] =`, `S.(tasks|projects|settings|pages) =`, `typeof`-guards and `window.X =`.
  - Add `app/test/arch.test.js`, which compares against `app/test/arch-baseline.json` and fails when any count rises (it prints "lower the baseline" when one falls).
  - Add `app/test/globals.smoke.js`, which loads the app and asserts that every public test global exists with the right type (the list in section 1).
  - Risk: none.
- **0.2 Faster loop (S).** Add `--match=<regex>` to `scripts/run-tests.js`, plus a `scripts/suite-map.json` mapping files to suites (generated by grepping suite headers, which already name their files). This is needed to keep a 40-minute suite from being run on every small step.
- **0.3 Type-check scaffolding (S/M).**
  - Root dev dependency `typescript`, `app/tsconfig.check.json` (`allowJs`, `checkJs:false`, `noEmit`, `lib: dom,es2022`) and `npm run typecheck`, wired into CI's app-unit job.
  - `app/types/globals.d.ts` with `Task`, `Project`, `Page`, `Settings` and `Rule` types taken from CONTRACT.md, plus declarations for `S`, the registries and `TrellisStorage`.
  - Opt in with `// @ts-check` on `recur.js`, `zip.js`, `version.js` and `storage.js` first.
  - Risk: none at runtime.
  - Done, and taken further: `checkJs` now covers every `app/js` and `app/lib` script (no per-file opt-in), held by a
    per-file ratchet (`scripts/typecheck.js`, baseline `app/types/tsc-baseline.json`), with a strict tier
    (`app/tsconfig.strict.json`) at zero errors for the store, storage, sync and security files. docs/testing.md "Type check".
- **0.4 Docs (S).** Fix CONTRACT.md's stale "Code layout" section, add a "Module map / layering" section and a "Store contract" placeholder.

**Phase 1: Store (the CRDT unlock), in observer-first order**
- **1.1 `core/store.js` as an observer only (M).**
  - Loaded after `storage.js`, before `core.js`. It provides `Store.withOrigin`, `Store.batch`, `Store.on("change")`, `Store.intercept` and an internal `note(op)`.
  - The base (innermost) `persistTask`/`persistProject`/`persistPage`/`persistSettings` in `core.js` call `Store.note`. That means every write path (save, `applySnapshot`, migrate, restore) is seen without touching the wrappers.
  - Origins are set at: `initBackend` load/subscribe ("load"), `applySnapshot` ("remote"), `migrateIfNeeded` ("migrate"), the 3 restore sites ("restore"), the sandbox ("sandbox"), `spTick` ("timer"). The default is "local".
  - Only `window.TSTORE` (a test hook) subscribes. Unit test: `app/test/store.test.js`.
  - Add `store` to the harness lists in `ui-calendar.smoke.js` and `ui-flows.smoke.js`.
  - Risk: low (append-only calls).
- **1.2 Move persist-chain consumers onto Store events (S each, 3 PRs).**
  - `wave11-perf` live upload becomes `Store.on`, filtered to `origin==="local"` and not "timer". This deletes the `applying`/`ticking` counters and 6 wraps.
  - `wave10-ui` save-retry: 3 wraps.
  - `wave9-pages` page memory and its `persistSettings` migration hook: 2 wraps.
  - Tests stay valid because `W11P.upload`, `W10U` and `W9P` keep their APIs.
  - Risk: low to medium. Ordering is now explicit by listener priority.
- **1.3 Storage becomes a Store listener (M).**
  - `core/persist.js` subscribes at priority PERSIST and calls `store.putTask` and the others.
  - `persistTask` and friends remain as compat shims that call `Store.put`, so the 10–20 external callers and any remaining wrappers keep working.
  - `saveTask`/`saveProject`/`saveSettings` call `Store.put`. Render scheduling becomes a RENDER-priority listener.
  - Risk: medium. Watch `saveTaskSoon` / `keepLocal` and `ClaudeDbStorage` echo suppression.
- **1.4 Workspace stamping becomes `Store.intercept` (M).** Covers `wave5-big` `isoApplying` (3 wraps) and `org-extra` `stampNew` on `saveTask`/`saveProject` (2 wraps).
- **1.5 Workspaces as store views (L, highest risk).**
  - The canonical map lives in `Store`. `S.tasks`/`S.projects`/`S.pages` become plain derived "visible" objects, rebuilt on workspace switch and updated incrementally from change events.
  - Delete `setVis`, `ensureToJSON` and the `toJSON` hack. `wsFullState()` and `syncLiveState()` become `Store.snapshot()`.
  - Replace the three temporary `S.tasks` swaps with `Store.withView(filter, fn)` or explicit task lists.
  - Do it with a feature flag for one PR, then remove the flag.
  - Suites: `org-extra`, `wave5-big`, `wave5-data`, sync suites, `ui-plane`, and server `workspaces.test.js`.
  - **Status and what steps 1.3-1.4 taught (read before starting 1.5).**
    - Done: `Store.put` / `Store.delete` are the write funnel (interceptors → place in `S` for saves → listeners by
      priority); core.js's storage adapter is the PERSIST listener and `scheduleRender` after saves the RENDER listener;
      `persist*` are compat shims; every persist-chain wrapper and the workspace stamping (`stampNew`, `isoApplying`) are
      Store hooks. Placing a saved record goes through one function, `Store.bind(() => S)` → `getState()[coll][id] = rec`:
      in 1.5 point it at the canonical map and let a listener update the visible view.
    - Writes that still bypass the funnel and must go through it before views can be derived (do 1.7 first, or as part
      of 1.5): `saveTaskSoon` places the task in `S.tasks` at once and saves 450 ms later (the claude.ai db's live
      snapshots keep that local copy via `keepLocal`; a view must show the unsaved copy too); 22 direct
      `S.tasks|projects|pages[id] =` writes (applySnapshot, migrateIfNeeded and the restores place records, then call
      `persist*`); 31 whole-collection replacements (`initBackend` load and `store.subscribe` live snapshots, the three
      restores, the sandbox), which today org-extra only notices by object identity (`adoptColl` / `seen[name]`) on the
      next `normalizeAll` (render, renderBody, settings write, applySnapshot). They need `Store.replaceAll(state, {origin})`.
    - Visibility today is maintained from five places: the Store change listener (a written record), the settings
      interceptor (`normalizeAll` before a settings write), the `render` / `renderBody` / `applySnapshot` wrappers
      (`normalizeAll`), `switchWs`, and `wsAllScope` (which also defers renders). A view maintained from change events
      replaces the first three only once every write and replacement is an event.
    - The three temporary `S.tasks` swaps (org-extra.js `view` around the inbox/sectioned renderers, ui-plane.js inbox)
      also capture saves: a `saveTask` during such a render places the record in the temporary object (unchanged from
      before 1.3). Bind placing to the canonical map before removing the swaps.
    - `settings.areas` is the same problem in miniature (managed array + `toJSON` + `hiddenAreas`, `normAreas`); the
      wave5-big own-settings object (`OWN.obj`, `sharedSettingsJSON` toJSON) is a second settings view that depends on
      `S.settings` identity. Both are settings, not records: keep them out of the first 1.5 PR.
    - Interceptor order matters where several touch settings: redteam clean (INTERCEPT − 5) → wave5-big `ensureOwnObj`
      (− 1) → org-extra `normalizeAll` (INTERCEPT), the order the old wrappers ran in (outermost = last loaded ran first).
      OBSERVE listeners run in load order, so wave5-big's own-settings capture precedes wave9-pages' migration.
    - Listeners run synchronously inside the put, nested writes from a listener dispatch nested change sets (W9P's
      migration writes pages and settings from a settings listener), and nothing batches yet. A derived view updated
      from events must cope with nested change sets and with `Store.batch` placing records before it stores them.
    - (Folded in the prerequisites' step 6, below.) The sync snapshot (`syncLiveState` → `wsFullState`) is still wrapped by wave9-pages (flush pages first) and
      wave5-big (isolated workspaces); `Store.snapshot({allWorkspaces})` has to keep both behaviours.
  - **Done (after 1.7).** js/core/store.js holds the canonical maps of every workspace's tasks, projects and pages;
    `S.tasks` / `S.projects` / `S.pages` are accessors (`Store.expose(S)`) for `Store.view(coll)`. Without a filter the
    view *is* the canonical map (one workspace: no copy, no cost). With `Store.setView(filter)` (org-extra: the open
    workspace, set again on a switch and after any settings write or replaced settings object) the view is an object
    whose own enumerable properties are exactly the visible records and whose **prototype is the canonical map**. That
    is the one deviation from "plain derived objects": `S.tasks[id]` / `id in S.tasks` still find a record of any
    workspace (868 `S.tasks|projects|pages[...]` sites; reminders, timers, deep links, `copiedFrom`, sync and
    platform merges, `revealTask` rely on it), with no non-enumerable properties and no `toJSON`. The Store keeps the
    views current on every write: placing (saves, `place`), a put of a record already in the state (persist*: its
    workspace may have changed), deletes (`Store.delete` now drops the record from the state), `replaceAll`.
    - Deleted: `setVis`, `fullJSON` / `ensureToJSON`, `adoptColl` / `normColl` / `everHidden`, the visibility listener
      and the per-render visibility pass (`normalizeAll` now does areas plus an O(1) filter check).
    - `adoptColl` became a replace interceptor (a replaced collection holding only the open workspace's records keeps the
      other workspaces' ones); `stampNew` asks `Store.has` (the canonical map) instead of `own(S.tasks, id)`.
    - `wsFullState()` = `Store.snapshot()` + every workspace's areas; `syncLiveState()` falls back to `Store.snapshot()`.
      The wave9-pages flush-first and wave5-big isolated-workspace wrappers on `syncLiveState` are unchanged (both
      behaviours kept; they remain override sites for phase 2).
    - Storage backends read `Store.state()` (`getState` / `current`): the localStorage blob, IndexedDB moves and the
      claude.ai db's `keepLocal` / echo checks see every workspace without `toJSON`. Recovery snapshots, the import undo
      snapshot and platform.js's fallback snapshot copy `Store.snapshot()` / `Store.all()`.
    - Patterns that relied on hidden records being *own* properties were moved to the canonical map: core.js
      `ownRecords` (any view → `Store.collOf` → canonical), `migrateIfNeeded`, js/notes/pages.js and js/notes/pages-store.js
      (pages are edited in `Store.all("pages")` and flushed; `put` places through `Store.place`), org-extra `wsCounts` /
      `moveToWs` / workspace delete / `wsCarryOver`. `propertyIsEnumerable(S.projects, id)` (appflowy-pages) keeps its
      meaning (visible). Tests that read every workspace through `JSON.stringify(S.tasks)` now use `Store.snapshot()` /
      `Store.state()` (org-extra, workspaces-scope, wave9-pages smoke).
    - The three temporary swaps are `Store.withView({tasks: rec => kept}, fn)`: the narrowed view is a plain object (a
      lookup outside it misses, exactly as the old swaps), saves inside land in the state; `wsAllScope` is
      `Store.withView(null, fn)` (the canonical maps) plus the areas list.
    - No feature flag: the view code is small and the first commit is already behaviour-neutral in the suites.
    - Ratchet: `collReplace` 6 → 0 (and `recordWrites` stays 0). Performance (`npm run perf:quick`, 10,000 tasks, one
      workspace): within noise of the run before 1.7 on every metric. With the same 10,000 tasks split over two
      workspaces (a probe, not in the suite): switching ~110 ms either way, a full render ~90 → ~83 ms (no per-render
      visibility pass), `inAllWorkspaces` ~11 → ~3 ms.
    - Still out of scope (done with step 1.6, below): `settings.areas` (managed array + `toJSON` + `hiddenAreas`) and wave5-big's own-settings
      object (`OWN.obj`, `sharedSettingsJSON`).
- **1.6 Settings key-level events (M).** `saveSettings` diffs top-level keys against the last committed copy and emits `{coll:"settings", keys}`. Sync's `settingsTrack`/`settingsMeta` is fed from the events instead of recomputed in `buildSnapshot`.
  - **Not started; why it is not a behaviour-neutral step** (found while doing 1.3/1.4). `buildSnapshotFrom` stamps a
    changed key with the time of the *sync* (`now`, when its hash differs from `settingsTrack`), and also records
    settings tombstones for removed list items at that moment. Feeding `settingsMeta` from change events would stamp
    the time of the *edit*, which changes which side wins a conflict, and it would miss the direct `S.settings.k = v`
    writes that are never followed by `saveSettings` (the hash comparison catches them today). `buildSnapshotFrom` is
    also vendored to the server. So: (a) first add `op.keys` to settings ops (the diff against the last committed
    per-key JSON; settings can be large, e.g. `log`, so compute it lazily or only while a listener asks for it), with
    no consumer; (b) ratchet the direct settings writes (1.7); (c) then switch `settingsMeta` to event times as a
    deliberate sync-format decision with its own tests (track-sync, sync.test.js, server merge tests).
  - **(a) done.** Settings ops carry a lazy `keys` getter (the top-level keys whose JSON differs from the committed
    per-key JSON the Store keeps; the settings object's own `toJSON` applies; a replace is a new baseline). No consumer in
    this commit. Cost: one `JSON.stringify` per top-level key per settings write (storage serialises the whole object on
    every write already).
  - **(c) done: settingsMeta stamps edit times (a deliberate sync-format change).** js/sync/sync.js `recordSettingsEdits`
    (a Store listener, OBSERVE) writes the time of each settings op that changed a synced key (`op.keys`; not `remote`
    or `load` writes) to device meta `settingsEdits` (per isolated workspace like `settingsTrack`). `buildSnapshotFrom`
    (lib/sync-merge.js) stamps a key whose hash changed with that edit time when it is known, newer than the key's
    previous stamp and not ahead of the build; otherwise with the build time, exactly as before (writes without a save,
    which (b) left in place, are still caught by the hash; old clients record nothing). Removed list items are tombstoned
    with the same stamp. The snapshot format is unchanged (`settingsMeta` stays `{key: ms}`, the merge code is
    unchanged), so old and new clients and the server merge each other's snapshots as before; what changes is which side
    wins a conflict on the same key: the later *edit* between new clients, while an old client's stamp is still its
    sync time (it can win against a later edit made on a new client, as it could before). Tests:
    app/test/settings-meta.test.js (same and different settings, new+new, old+new both ways, tombstones, fallbacks,
    format) and settings-meta.smoke.js. `settingsTrack` hashes stay as the change detector: feeding them from events too
    would need every direct `S.settings.k = v` write to save first.
  - **Settings views done.** `settings.areas` holds every workspace's areas as a plain array (no managed array, `toJSON`
    or `hiddenAreas`); `visibleAreas()` (js/core/core.js, `Store.visible("areas", a)`, the records' view filter) is the open
    workspace's view and replaced the reads in 16 files (lists, pickers, `areaById`, import name reuse); org-extra keeps
    stamping new areas with the open workspace and carries other workspaces' areas into a restored one-workspace list
    (a settings replace interceptor). wave5-big's own settings no longer compare settings objects: a settings replace op
    clears `OWN.on` and the next write re-enters the own values; the shared-values `toJSON` on the settings object stays
    (it is what storage writes). Tests that read the open workspace's areas through `S.settings.areas` now use
    `visibleAreas()` (org-extra, workspaces-scope smoke).
- **1.7 Ratchet direct writes (S, then ongoing).** Route the 15+8+1 direct record writes and the 31 collection replacements through `Store.put` / `Store.replaceAll({origin})`, and lower the baseline.
  - **Done.** `recordWrites` 22 → 0, `collReplace` 31 → 6 (the six left are the three temporary `S.tasks` swaps, removed
    in 1.5). New Store calls: `Store.put(coll, rec, {touch: false, place: true})` (core.js `placeRecord`: sync apply,
    migration, platform.js's fallback merge), `Store.place(coll, rec)` (`saveTaskSoon`'s unsaved copy; undo handlers
    place their saved copy before `saveTask`, so the workspace interceptor does not take it for a new record, as before)
    and `Store.replaceAll(state, {origin}?)` (load and live snapshots, the three restores, the sandbox, the migrated
    settings object, the "no pages yet" guards). A replace writes nothing and emits one `{kind: "replace", stored: true}`
    op per collection (settings first); interceptors and listeners that mean record writes skip it (redteam clean,
    wave5-big stamping and own-settings check, org-extra normalising, W11P upload, W10U retry).
  - Direct `S.settings.k = v` writes without a following `saveSettings`: of the 67 lines that write a setting without a
    save on the same line, all but a handful save within the same handler. The rest are not safe to save at that point:
    lazy initialisers that run while rendering (`S.settings.x = S.settings.x || []`, `rvState`), a value derived from
    the language on every apply (i18n-extra `weekStart` while `weekStartAuto`), temporary swaps restored in a `finally`
    (wave5-ui counters, ui-todo-tt sections), wave5-big's own-settings bookkeeping, and writes whose caller saves
    (lookfeel `setEditorMode`, the `fl-change` wrapper). Saving them would add storage writes during renders and
    change what sync stamps, so they stay for 1.6 (b), where settings events decide how unsaved writes are caught.

**Phase 2: hooks instead of wrap chains for the UI**
- **2.1 `core/hooks.js` (S).**
  - `Hooks.after(name, fn)`, `Hooks.filter(name, fn)` (value passes through in registration order), `Hooks.around(name, fn)` (escape hatch, counted by the ratchet), error isolation, `Hooks.list()`.
  - Ordering note: "after" code of old wrappers ran inner-to-outer, which equals load order, so registration order matches. "Before" code ran in reverse load order, so convert those carefully.
- **2.2 `renderSide` (13 wraps) becomes `Hooks.after("side")` (M).** Nearly all wrappers are post-render DOM patches.
- **2.3 `renderDrawer` (11) + `renderAlerts` (6) (M).** Prefer the existing `DRAWER_SECTIONS` where the wrapper only adds HTML.
- **2.4 `notesMarkdownHTML` (6) (M).** Becomes a `Hooks.filter` chain with **sanitising as a fixed last stage** inside the base function (`TrellisSanitize.html`), not a hook. This keeps the `wave11-sec` guarantee independent of load order. Suites: `wave11-sec`, `redteam-client`, notes.
- **2.5 Remaining UI chains (M, 2 PRs):** `counts`, `rowHTML`, `render`/`renderBody`, `go`, `openModal`, `openDrawer`, `helpModal`, `spSettingsHTML`, `taskMenuExtrasHTML`/`runTaskMenuExtra`, quick-add (`parseQuick`/`fieldsFromParsed`/`submitQuickAdd`).
- **2.6 Domain chains (M):** `completeTask` (5) goes onto the existing `COMPLETE_HOOKS`; `syncNow` (3) gets `Hooks` "sync:before/after" or Store events; `activeReminderTimes` (3) becomes a filter.
- After this phase, `wrapGlobal` is deleted. Remaining overrides are a ratcheted allow-list, aiming for 0.

**Phase 3: physical reorganisation (behaviour-neutral moves)**
- **3.1 Pure libraries to `app/js/lib/` (M).**
  - Move `engine`, `recur`, `parse`, `importers`, `zip`, `wave7-lunar`, `sync`'s pure part split into `lib/sync-merge.js` (with `sync.js` keeping its runtime), and the pure parts of `wave11-search`, `wave9-pages` (PDF), `org-extra` (OrgX), `integrations-extra` (GX), `wave10-int` and `wave5-big` (W5B).
  - Update `index.html`, about 45 test `require` paths, and `server/scripts/vendor.js`, which gains a `{from:"lib/<module>.js", to:"<module>.js"}` map so **the vendor output names and the server's requires do not change**. Re-vendor in the same PR.
  - Keep the service worker's `importScripts` target as a classic file and update its template string in `build-web.js`.
- **3.2 Split wave files into feature files, one wave per PR (M each, about 20 PRs).**
  - Each numbered section moves to `features/<feature>/<name>.js`, loaded **in the same slot** in `index.html` as the original wave file, so order semantics are unchanged.
  - Shared local helpers move to `core/util.js`.
  - Hook objects are preserved by `const W = (window.W5U ||= {})` in each new file, so tests calling `W5U.x` are untouched.
  - Order: `wave5-ui`, `wave6-ui`, `wave7-ui`, `wave9-ui`, `wave10-ui` (UI fixes, least coupled), then the data waves, then `fixes-*`, `*-extra`, `mindwtr-gaps`, `parity`, `bench`.
  - Update the source-reading tests in the same PR (`redteam-client.smoke` reads `wave5-big`; `sw-cache.smoke` reads `wave10-int`).
- **3.3 Core and UI files into `core/`, `ui/`, `sync/` (M).** Last, because `build-web.js`'s anchors (`js/core/core.js`, `js/core/storage.js`, `js/sync/sync.js`, `js/sync/trellis-sync-http.js`, `js/sync/sync-selfhosted.js`, `js/platform/platform.js`), `build-web.test.js` and `platform.smoke.js` hard-code them. Change the anchors to read from a `scripts/module-paths.json`.
- **3.4 Path rewrite in docs and comments (S).** About 146 doc references and about 398 in-code comment references, done by a script with an old→new map. Also add a load-order test, `app/test/load-order.test.js`: it parses `index.html` and checks that every `@requires` is provided earlier.

**Phase 4: typing (ongoing, S per file).** `@ts-check` on `core/store.js`, `core/hooks.js`, `lib/*` and `lib/sync-merge.js` first, then the core domain functions. Use JSDoc types from `globals.d.ts`. CI requires the checked set to stay clean.

## 4. ES modules vs classic scripts

**Recommendation: stay with classic scripts and emulate modules by convention.**
- `<script type="module">` and dynamic `import()` are blocked on `file://` in Chromium and Firefox (CORS, origin `null`). All 64 smoke suites run on `file://`, and file:// is a supported way to run the app.
- The artifact loads `index.html` plus files without a build step. Module support there is unverified, and the PWA service worker uses `importScripts`.
- Node tests and the server use `require()`. ESM would force dual builds or a bundler, which is exactly the build step the project avoids.

The convention:
- One IIFE per file, one namespace global, the `if (typeof module !== "undefined") module.exports = X` footer for pure files, and `@provides`/`@requires` headers checked by `load-order.test.js`.
- `index.html` stays the manifest. `build-web.js` already derives the script list and service-worker precache from it, and copies subfolders recursively, so feature folders cost nothing at runtime.
- If a bundler is accepted later, this shape converts mechanically to ESM.
- Avoid a runtime module loader: it adds async ordering problems for no gain.

**Done for `lib/`: ES modules without a build step for the app.** The pure layer is written as ES modules in
`app/src/lib/<name>.js` (named exports plus a default export, the public object; sibling modules imported with `import`).
`scripts/esm-lib.js` generates `app/lib/<name>.js` from each: the same global, declared the same way (`const` or a global
property for the former UMD files), `module.exports` in Node, an import becoming the sibling's global or
`require("./x.js")`, comments stripped. The page, the service worker, Node tests and `server/scripts/vendor.js` keep
loading the generated classic scripts, so file:// and `importScripts` are unaffected. The generator is a text splice
over TypeScript's parse, not `ts.transpileModule` (its CommonJS emit reprints every line and adds `exports.x`
boilerplate, several KB over the start-up budget). CI: `node scripts/esm-lib.js --check` and `scripts/esm-lib.test.js`
(Node and classic-script shapes match the source). The sources pass `strict` TypeScript (`app/src/tsconfig.json`, in
`npm run typecheck`); `app/tsconfig.check.json` checks the generated lib/ only as part of the whole app (per-file
ratchet; step 0.3). `js/` stays classic scripts.

## 5. Store and change-event design for the later CRDT step

```js
/** @typedef {"local"|"remote"|"load"|"migrate"|"restore"|"import"|"sandbox"|"timer"|"system"} Origin */
/** @typedef {{coll:"tasks"|"projects"|"pages", id:string, kind:"put"|"delete"|"purge",
 *             rec?:object, prev?:string /*last committed JSON*/, fields?:string[] /*lazy*/, ts:number}} RecordOp */
/** @typedef {{coll:"settings", keys:string[], prev?:object}} SettingsOp */
/** @typedef {{seq:number, origin:Origin, at:number, ops:(RecordOp|SettingsOp)[]}} ChangeSet */
Store.put(coll, rec, {touch=true})   // touch → updatedAt (saveTask semantics); remote/load use touch:false
Store.delete(coll, id, ts)           // soft delete stays a put with deletedAt; purge emits a tombstone op
Store.patchSettings(keys|obj)        // saveSettings diffs top-level keys
Store.replaceAll(state, {origin})    // restore / import / sandbox
Store.withOrigin(origin, fn); Store.batch(fn)        // one ChangeSet per batch / microtask
Store.intercept(fn, prio)            // sync, before commit, may modify op.rec (workspace stamping, validation)
Store.on("change", fn, prio)         // after commit
Store.snapshot({allWorkspaces})      // replaces wsFullState / syncLiveState
Store.applyRemote(ops)               // = withOrigin("remote") + put/delete with touch:false
```

- **Diffing despite in-place mutation.** Callers mutate `t` and then call `saveTask(t)`, so the store keeps the last committed JSON string per record (set lazily on first commit or at load). It computes `fields` only when a listener asks: CRDT and debugging need it; persistence and render do not. This generalises `W9P.flush`'s JSON diff for pages. Watch memory and time against `test/perf-budget.json` (10k tasks): string snapshots are cheap compared with the existing per-save JSON in `LocalStorageStorage`.
  **Done.** js/core/store.js keeps one JSON string per record as last committed (put, delete, `Store.note`): set on a record's
  first commit in the session, or at load for collections that ask (`Store.commitAtLoad`; pages, whose flush needs it —
  the same strings W9P's own cache held before, so memory is unchanged; tasks and projects stay lazy). A replace keeps
  the entries of records that stayed the same object. Record ops carry `prev` (the JSON before the commit, absent on a
  first commit) and a lazy, non-enumerable `fields` getter (keys whose JSON differs; every key without `prev`; `null`
  for a delete). `Store.committed(coll, id)`, `Store.committedIds(coll)`, `Store.dirty(coll, rec)`. W9P's `last` /
  `lastBody` cache, its page-memory listener and `syncCache` are gone: `W9P.save(page)` (block stamps against the
  committed body, then `Store.put`) and `W9P.remove(id)` (`Store.delete`) are the page writes; js/notes/pages.js
  writes each page it changes (the page, trashed / restored children, re-ordered siblings, moved descendants) through
  them and purges with `W9P.remove` instead of deleting from `Store.all("pages")`; `W9P.flush()` remains as the safety
  net for pages other modules edit in place (Store.dirty). js/security/client-hardening.js's re-baseline wrapper on
  `migrateIfNeeded` went with `syncCache`. Cost: one `JSON.stringify` per committed record (storage backends already
  serialise each write).
- **Listener priorities, fixed:**
  1. INTERCEPT: workspace stamping, id/shape validation.
  2. CRDT (future): local ops become CRDT updates and are appended to an op log.
  3. PERSIST: the `TrellisStorage` adapter, plus tombstones from `recordTombstone`.
  4. OBSERVE: save-retry (`wave10-ui`), page memory (`wave9-pages`), settingsMeta tracking, live upload (`wave11-perf`, local-only, debounced; "timer" waits 60 s as today), workspace visible-view maintenance.
  5. RENDER: `scheduleRender`, with `headKey = null` on remote.
- **Where sync plugs in.**
  - Today: `applySnapshot` runs `Store.withOrigin("remote", () => Store.batch(plan → put/delete with touch:false))`. Persistence then happens via the listener, and upload is suppressed by origin instead of counters.
    **Done**: `Store.applyRemote(ops)` (origin `remote` + one batch of `put {touch: false, place: true}` / `delete` /
    settings patch); `applySnapshot` and platform.js's fallback merge write through it, and `Store.batch` now delivers one
    change set per batch (ops keep their own origin stack in `op.origins`). W11P's live upload was already suppressed by
    origin. platform.js keeps its `SY.applying` flag next to the Store listener: it also covers the tick after a sync and
    applies from other paths (a live-push sync) that an origin check would newly suppress, so dropping it is a behaviour
    change left for later.
  - With CRDT:
    - A CRDT listener at priority 2 turns `RecordOp.fields` into per-field LWW-register updates (a per-record map CRDT keyed by HLC; the store stamps `rec._clk = {field: hlc}` behind a flag, step 1.x or the first CRDT step).
    - Text fields (`notes`, page bodies) get a sequence CRDT, or the existing block-id merge as an interim.
    - Incoming CRDT updates go to `Store.applyRemote`.
    - The op log goes into a new IndexedDB store (schema v3) and claude.ai db collection.
    - `lib/sync-merge.js` stays pure and vendored, so the server merges with the same code.
- **Prerequisites the refactor delivers for CRDT:**
  - A single write funnel with origins.
  - Canonical all-workspace state, with no non-enumerable or `toJSON` tricks.
  - Settings key-level events.
  - Collision-safe ids: `core/ids.js` with 16 random characters and the old format still accepted.
    **Done** as `js/core/ids.js` (`TrellisIds`, loaded before store.js): `newId()` = 16 characters from
    `crypto.getRandomValues` (a letter, then `[0-9a-z]`); nothing parses ids, so every older format stays valid
    (app/test/ids.test.js).
  - The pure merge kept in `lib/`.
  - **Snapshot folding (done).** `Store.snapshot({allWorkspaces, sync})`: `syncLiveState()` is `Store.snapshot({sync:
    true})`, shaped by `Store.snapshotHook` hooks instead of wrappers: wave9-pages' flush is a "before" hook at priority
    −10 (still first), org-extra's normalise / settings copy are "before" / "shape" hooks (what `wsFullState` did), and
    wave5-big's isolated-workspace filtering is a "shape" hook at priority 10 (after the copy, as the outer wrapper was).
    W11P's `syncNow` wrapper is gone: `syncNow` runs its synchronous part as origin `sync` itself and calls
    `SYNC_HOOKS.start`, where W11P carries pending live-upload edits. That one is a sync.js registry rather than a Store
    listener: the carry happens when a sync is *asked for* (also when it joins a sync in flight), which no Store event
    marks. wave10-data's and wave5-big's own `syncNow` wrappers (sync statistics, sandbox refusal) are not snapshot
    concerns and stay for phase 2.6. Ratchet: overrides 182 → 179, wrapGlobal 39 → 37.
    **Done** as `app/lib/sync-merge.js` (`TrellisSyncMerge`, a classic script loaded right before js/sync/sync.js and a
    CommonJS module): `buildSnapshotFrom`, `trackAfterApply`, `mergeSnapshots`, `planApply`, `diffStats`, the record and
    page block merge and the clamps moved verbatim; js/sync/sync.js re-exports them (the `TrellisSync` API is unchanged) and
    keeps parsing, encryption, transports, providers and the runtime. The server vendors it as `vendor/sync-merge.js`
    (`server/scripts/vendor.js` takes `{from, to}` entries) instead of the whole `sync.js`; `server/src/merge.js` keeps its
    server-only wrapper (stats shape, clamp counting, `upToDate`) and the independent fallback merge, which its tests
    exercise on purpose. Builds copy `app/lib/`; `scripts/preload-sync.js` preloads `lib/` scripts too.

**Where the CRDT step starts (after the prerequisites above).**
- Ready to build on: one write funnel with origins, where a CRDT listener fits at `Store.PRIO.CRDT` (between the
  interceptors and storage); record ops with `prev` and lazy `fields` (top-level keys); settings ops with lazy `keys`;
  `Store.applyRemote(ops)` as the single entry for incoming changes (one `remote` change set per batch, `op.origins`
  per op); 16-character random ids; the pure merge in `app/lib/sync-merge.js`, vendored to the server; canonical
  all-workspace state with areas as a plain list and no `toJSON` view tricks; the sync snapshot built by
  `Store.snapshot({sync: true})` with explicit hooks; settings stamped with edit times.
- Measured: arch ratchet overrides 182 → 179, wrapGlobal 39 → 37, typeof guards 1697 → 1691 (record writes and
  collection replacements stay 0). `npm run perf:quick` (10,000 tasks) before → after: every metric within budget;
  `view.graphFirstMs` 535 (over) → 427 (warn, noise range), `data.coldStartMs` 2160 → 1928, sync round trips ~3.65 s →
  ~3.4 s, `mem.afterLoadMB` 49.4 → 58.9 (budget 75): the perf dataset is migrated on load (10,052 `migrate` puts), so
  the Store holds the committed JSON of every task (a load alone, `--only data,memory`, measures 46 MB).
- Still open: (1) ~~tasks and projects are recorded lazily~~ **Done (CRDT step 1, item 1):** core.js calls
  `Store.commitAtLoad("tasks")` and `("projects")`, so the first local edit of a loaded record has `prev` and `fields`
  lists only the changed keys (`_clk` never counts). The committed form stays the plain JSON: a per-field digest (key +
  53-bit hash, joined) was measured on the perf dataset at 4.7 MB against 7.9 MB for the JSON of 10,000 tasks, but took
  165 ms to build against 51 ms (and a naive concatenated digest held 42 MB of rope strings), so memory did not need it.
  `npm run perf:quick`: `mem.afterLoadMB` 58.8 → 58.8 (the perf dataset is migrated on load, so every task was committed
  already); a load alone (`--only data,memory`) 46.2 → 47.9 MB; `data.coldStartMs` 2175 → 2444 (budget 2500: one
  `JSON.stringify` per loaded task). (2) `ts` on ops is `Date.now()`: the HLC
  and per-field clocks (`rec._clk`) do not exist yet. **HLC done (CRDT step 1, item 2):** `app/lib/hlc.js`
  (`TrellisHLC`, pure, classic script + CommonJS, `@ts-check`): 9 base-36 characters of milliseconds + 4 of counter +
  1-16 of node id, so string order is time order; `deviceNode(meta)` keeps the node id in device meta `hlcNode`;
  `recv()` never adopts a time more than `MAX_SKEW` (= `SKEW_MS`, the clampFuture limit) ahead; app/test/hlc.test.js.
  **Per-field clocks done (CRDT step 1, item 3):** js/sync/crdt.js (`TrellisCrdt`, loaded after js/sync/sync.js and lib/hlc.js)
  stamps `rec._clk = {field: hlc, "@": updatedAt}` at `Store.PRIO.CRDT` for local record puts (never `remote` / `load` /
  `migrate` / `restore`), then `Store.recommit`; `TrellisSyncMerge.pickRecord` merges two live copies with current clocks
  per field and falls back to `pick` / `pickPage` exactly otherwise (a copy whose `"@"` ≠ `updatedAt` is stale: an older
  client edited it); deletes and tombstones keep their rules (`deletedAt` is whole-record); `cleanClk` in `clampFuture`
  drops malformed / oversized `_clk` and clamps future HLCs, the server's `validateSnapshot` refuses malformed `_clk`;
  js/security/secrets-and-allowlists.js `cleanData` skips `_clk`. Default on (device meta `crdt.clocks: false` turns stamping off). Rules and
  compatibility: CONTRACT.md "Per-field clocks". **Tests done (item 5):** app/test/crdt-converge.test.js (seeded
  property test: 3 devices + the server merge, old-format devices on the frozen pre-CRDT merge, server / client-side /
  file sync, in-flight edits, clock skew: identical state everywhere, no lost edit on records only clocked devices wrote;
  merge laws: symmetric, idempotent, absorbing) and app/test/crdt-sync.smoke.js CS-03 (two browser contexts edit different
  fields of one task offline, sync through the real server: both edits on both devices and the server). The property test
  found one convergence hole, now fixed: a per-field merge result kept the newer copy's `updatedAt`, so an older client
  picking whole records broke the tie by content (or preferred a copy from a clock running ahead) and never settled; a
  merged result now takes `updatedAt` 1 ms past both copies unless it equals the strictly newer copy. (3) `fields` is top-level: arrays such as `steps`, `reminders`,
  `relations` are single registers, and `notes` / page bodies keep the block-id merge as their interim text merge.
  (4) Direct `S.settings.k = v` writes without a save still exist (step 1.7 note), so settings stamping keeps the hash
  fallback, and settings stay one object whose list keys merge per item. (5) The op log needs its IndexedDB store
  (schema v3) and claude.ai db collection; storage.js is unchanged. **Done (CRDT step 1, item 4):** js/sync/crdt.js appends
  every stamped change set (and local purges) as `{id: hlc, at, node, ops}`; `TrellisCrdt.oplog` = `read()`, `mark()`,
  `compact(mark)`, `stats()`; `syncNow` compacts up to the mark it took after building its snapshot once the sync
  succeeded; bounded at 1,000 entries / 500,000 characters (`oplogTrunc` names the newest dropped HLC). Storage:
  IndexedDB store `oplog` at schema version 3 (the upgrade only adds missing stores), localStorage key
  `trellis-oplog-v1`, claude.ai db collection `ws/oplog`. No network protocol yet: CONTRACT.md "Op log". (6) Remaining wrappers around sync: wave10-data's and
  wave5-big's `syncNow`, platform.js's `SY.applying` flag, wave11-perf's memo drop on `persistTask` / `saveTask`.

**CRDT step 1 status (done) and what the next step needs.**
- Done: load-time baseline (item 1), `lib/hlc.js` (item 2), per-field clocks `_clk` + `pickRecord` on client and server
  (item 3), the op log (item 4), the convergence property test and the two-browser smoke test (item 5). Arch ratchet
  unchanged (overrides 179, wrapGlobal 37, typeof guards 1691, windowAssign 180). Measured with `npm run perf:quick`:
  `mem.afterLoadMB` 58.8 → 58.8, `data.coldStartMs` +~270 ms (one `JSON.stringify` per loaded task; budget holds).
- Delta protocol: the op log has the entries; it needs a server endpoint that accepts `{since: hlc, entries}` and
  returns the entries (or a snapshot) another device has not seen, per-device acknowledgement (a vector of the newest HLC
  seen per node rather than the single local `mark()`), entry validation on the server (`cleanClk`'s rules plus caps per
  entry and per request), sealing for encrypted sync (entries inside the same envelope format, counters per device), and
  a fallback to the snapshot when `oplogTrunc` says entries are missing. Applying remote entries goes through
  `Store.applyRemote` with per-field LWW against the record's `_clk`, the same rule `pickRecord` uses.
- Text CRDT for notes and pages: task `notes` is a single register today and page bodies keep the block-id merge
  (`mergePageBodies`). A sequence CRDT (RGA / Fugue-style list of characters or blocks with ids from the HLC node) would
  replace both; the block ids pages already carry (` ^id`) are the natural units for a block-level list CRDT first.
- Nested arrays (`steps`, `reminders`, `relations`, `tags`, attachments): each is one register now. They need per-item
  ids (steps and reminders mostly have them) and an add-wins set or ordered list per array, with per-item clocks inside
  `_clk` (e.g. `steps.<id>`), and a tombstone rule for removed items like the settings lists' `settingsTombstones`.
- Settings stay on settingsMeta (per key) and per-item merge for list keys; moving them to clocks needs the direct
  `S.settings.k = v` writes without a save gone first (still open (4)).
- (The two notes above on text and nested arrays are done as CRDT step 2, below: block-level, not character-level, so a
  sequence CRDT inside one block remains possible later.)

**CRDT step 2 status (done): finer-grained merge inside fields.** Snapshot sync stays the transport.
- Item 1, nested arrays per item: `app/lib/crdt-fields.js` (`TrellisCrdtFields`, pure, vendored next to sync-merge.js).
  Id arrays (task steps, reminders, attachments, comments, links; project sections, views, bookmarks, comments, links,
  attachments, fields, states; page attachments), add-wins sets keyed by value (tags, contexts, relations), task
  activity as a capped union log. Entries in `_clk`: `"<field>.<id>"` (clock or tombstone `~del~seen`), `"<field>^"`
  (order clock), `"<field>$"` (digest of the described value). A removal only removes the version it saw (add-wins /
  update-wins without vector clocks); order follows the higher order clock with the other side's own items inserted
  after their predecessor. Legacy id-less items get a deterministic id (`h` + hash of the JSON + occurrence) when they
  equal an id-less item of the previous value, so devices agree; new id-less items get `TrellisIds.newId()`.
- Item 2, block text: task / project `notes` and page `body` merge per `pageUnits` block with `"<field>#<id>"` =
  `"<clock|0>:<hash>"`; block ids live only in `_clk` (found by hash), ` ^id` blocks use their own id, so editors, undo and
  export are untouched. The step-1 page block merge (`blk`, `mergePageBodies`) stays as the fallback for stale copies.
  Same block on both sides: higher HLC wins; no conflict copy exists in the app to keep the loser in.
- Item 3, caps: `cleanClk` strict family keys and values, 1,024 entries per record, 602 per field, 100 tombstones per
  field; the server's `validateSnapshot` refuses the same; tests for prototype keys, forged / duplicate ids, huge arrays,
  tombstone floods.
- Item 4, tests: crdt-converge.test.js now drives random checklist edits (add / remove / edit / tick / move), tag-set
  toggles and block edits of notes and page bodies (add / remove / edit / move, list items, headings, ` ^id` blocks)
  across new and old-format devices and the server, with an item oracle (kept iff no removal saw the newest version,
  with that version's content); crdt-sync.smoke.js CS-04 / CS-05 run two browser contexts against the real server.
- The stale-clock rule is unchanged and extended per field: entries count only when their digest describes the value,
  so unstamped changes (older clients, REST API, migrations) fall back to the step-1 field rule.
- No load-time work: everything happens when a field is stamped or merged.

**What the delta protocol step still needs (after step 2).** (Done: see "Delta protocol (done)" below.)
- The op log entries still carry whole field values (`set: {steps: [...]}`); a delta should carry item / block ops
  (`{field, id, put | del(seen), order}`) derived from the same diff `CF.stamp` makes, so a small edit of a long page
  or checklist sends one block, not the field.
- Applying remote deltas: per item / block join against the record's entries (the same rule as `CF.mergeField`), then
  re-deriving the digest; an entry for an item the local copy does not describe (digest mismatch) needs the snapshot.
- Per-device acknowledgement (a vector of the newest HLC seen per node) so tombstones can be collected once every device
  has seen them, instead of the 90-day / 100-per-field bounds.
- Server validation of delta entries with the `cleanClk` / `validateSnapshot` rules plus caps per entry and request.
- Object maps (`firedKeys`, `calEvents`, `buckets`, `pos`) and settings are still one value each.

**Delta protocol (done): devices exchange only what changed.** Seven commits; the protocol in CONTRACT.md "Delta sync",
the endpoint and its settings in server/README.md "Delta sync", the encrypted relay in docs/SECURITY-MODEL.md section 5.
- Item 1, delta ops: op-log entries carry record patches (`lib/sync-delta.js`: fields set / removed, id-array and set items,
  one text splice per field, `_clk` entries, key order when needed; whole records when a patch would not be smaller,
  purges, settings keys), each entry with an HLC, the node id and a per-node `seq`. A patch names its base and result by
  the SHA-256 of the record's JSON and is checked byte for byte. `CF.stamp` keeps the place of the `_clk` keys it rewrites,
  so a re-stamp names only what changed. Property test (sync-delta.test.js DL-03): op streams delivered in any order with
  duplicates, rebuilt and merged, equal the snapshot merge of the same edits after every delivery round.
- Item 2, `POST /v1/delta`: entries since a per-node vector both ways; the server rebuilds each pushed record from its copy
  (`need` when it cannot), validates it like an upload (shape, `_clk`, depth R4-01, record ceiling, merge budget R5-02,
  per-entry and per-request caps), merges it with the snapshot merge and logs its own patches (a bounded change feed of
  every write: pushes, snapshot uploads, REST, MCP, CalDAV, capture). Idempotent; scopes as `/v1/data`.
- Item 3, fallbacks to the snapshot exchange (`PUT /v1/data?delta=<node>:<seq>` names the vector to continue from): new or
  reset log (epoch), truncated server log, gap, stale node, digest mismatch, 404 from an older server, 400 / 413, the
  client's own op log truncated (`oplogTrunc`), writes the op log cannot describe (`deltaSnap`). Old and new clients against
  old and new servers converge (sync-delta-client.test.js DC-04). File / WebDAV / Drive, the claude.ai connector provider
  and the claude.ai db stay on snapshots (CONTRACT.md "Delta sync", Compatibility).
- Item 4, encrypted delta: sealed batches (envelope v3, node and seq bound as associated data) stored and relayed by node
  and seq; replay, gap, reorder, splice (tampered), fork and withheld batches are refused on the device; compaction through
  a sealed snapshot that names (inside the seal) the vector it covers.
- Item 5, log bounds and garbage collection: the log by entries and bytes, the relay by batches and bytes; item and block
  tombstones collected once every known node confirmed it passed them (by the vector of its last clean round); nodes away
  for `TRELLIS_SYNC_DELTA_STALE_DAYS` (90) are dropped and come back through the snapshot exchange; collection waits while
  an older client uploads snapshots; the 90-day / 100-per-field bounds stay as the safety cap.
- Item 6, client: `syncNow` uses delta sync with the Trellis server providers; incoming entries through
  `Store.applyRemote` (origin `remote`); the op log is compacted after the server acknowledges; Settings → Sync shows what
  was saved.
- Item 7, tests: crdt-converge CC-12…15 (delta, mixed with snapshot and old-format devices, server restarts and lost logs,
  stale nodes, encrypted, with requests delivered twice, lost answers, edits in flight and shuffled batches) found five bugs
  the digest check had masked (fixed in item 6's commit), and a sixth at 200 seeds (a vector below a log floor was taken to have passed the dropped
  entries; fixed in item 7's commit); delta-sync.smoke.js (two browsers, request sizes, forced
  truncation, encrypted); server/test/delta.test.js (20 tests); perf metrics. Large run (`node app/test/crdt-converge.test.js
  200 250 60`): 15 checks passed, 206,159 edits, 79,131 syncs, 41,231 values checked; the delta scenarios at 60 seeds each took
  3,453 / 1,884 / 3,676 / 2,392 syncs by delta with 324 truncations, 283 op-log truncations, 714 stale-node and 196 + 180 + 180 + 120
  epoch fallbacks, 157 server restarts, 65 lost logs, 782 lost answers, 4 relay compactions, and no digest mismatch.
- Measured (`npm run perf:quick`, 10,000 tasks + 5,501 pages + 50 projects, one-field edit, same container, back to back):
  snapshot exchange of the edit 4.36 s round trip and a 14.6 MB upload (the base commit's `sync.oneEditRoundTripMs`:
  3.92 s on the same machine); delta 0.64 s round trip, 579 bytes sent and 202 received (`sync.deltaOneEditKB` 0.7,
  `sync.deltaOneEditRoundTripMs` 643, budgets 16 KB / 1,000 ms). `sync.noopRoundTripMs` 4.31 s → 0.28 s,
  `sync.oneEditRoundTripMs` 3.92 s → 0.52 s (now the delta path). The first sync of a library takes the snapshot exchange
  plus the log's creation: `sync.firstUploadMs` 3.52 s → 4.09 s (within budget + 20 %). A snapshot upload to a sync space
  that has a log costs a diff of every record (~0.4 s on this library) so delta devices see it. `data.coldStartMs` is over
  its budget on this container with or without the change (base commit: 3,380 ms; this branch: 3,397–3,608 ms).
- Still open: object maps (`firedKeys`, `calEvents`, `buckets`, `pos`) and settings travel whole per key; a returning node
  dropped as stale can bring back an item whose tombstone was collected while it was away (as after 90 days before); the
  encrypted relay sends whole changed records (the server cannot rebuild patches, and receivers may not hold the sender's
  base) and collects no tombstones.

## 6. Sizes and the first 3 steps

**Sizes**

| Phase | Steps |
|---|---|
| 0 | 0.1 S · 0.2 S · 0.3 S/M · 0.4 S |
| 1 | 1.1 M · 1.2 S×3 · 1.3 M · 1.4 M · 1.5 L · 1.6 M · 1.7 S+ |
| 2 | 2.1 S · 2.2 M · 2.3 M · 2.4 M · 2.5 M×2 · 2.6 M |
| 3 | 3.1 M · 3.2 M×~20 · 3.3 M · 3.4 S |
| 4 | ongoing S |

Phases 0–1 come first because they unblock CRDT. Phase 2 and Phase 3.2 can run in parallel with the CRDT work once Phase 1 has landed.

**First 3 steps to execute now**
1. **Guardrails (0.1 + 0.2 + 0.3, combined).**
   - Add `scripts/arch-metrics.js`, `app/test/arch.test.js` with `app/test/arch-baseline.json`, and `app/test/globals.smoke.js`.
   - Add `--match` to `scripts/run-tests.js`.
   - Add `typescript` as a root dev dependency, `app/tsconfig.check.json` and `app/types/globals.d.ts`, with `@ts-check` on `recur.js`, `zip.js` and `storage.js`.
   - Zero runtime change. It gives every later PR a measurable target.
2. **`core/store.js` in observer mode (1.1).**
   - Base `persist*` in `core.js` call `Store.note`.
   - Set origins in `core.js` `initBackend`, `sync.js` `applySnapshot`, `migrateIfNeeded`, `io-extra.js:1098`, `ui-flows.js:1110`, `mindwtr-gaps.js:85`, `wave5-big.js:366` and `spTick`.
   - Add the `store.test.js` unit test, and add `store` to the module lists in `ui-calendar.smoke.js` and `ui-flows.smoke.js`.
   - Behaviour-neutral.
3. **Move the persist-chain consumers onto Store events (1.2).**
   - `wave11-perf.js` live upload, by origin; this removes the `applying`/`ticking` counters and the wraps of `persistTask`/`persistProject`/`persistPage`/`persistSettings`/`applySnapshot`/`spTick`.
   - `wave10-ui.js` save-retry.
   - `wave9-pages.js` page memory.
   - That removes about 11 override sites and proves the event model on real consumers. Verify with the `perf-w11p`, `wave10-data` (live push), `wave10-ui`, `wave9-pages` and sync smoke suites, plus the server tests.

### Critical files for implementation
- /home/user/trellis/app/js/core.js
- /home/user/trellis/app/js/sync.js
- /home/user/trellis/app/js/org-extra.js
- /home/user/trellis/app/js/wave11-perf.js
- /home/user/trellis/app/index.html
- /home/user/trellis/scripts/build-web.js and /home/user/trellis/server/scripts/vendor.js (needed for the Phase 3 moves)

