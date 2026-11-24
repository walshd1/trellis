# Trellis v2 — UI module contract

Read `CONTRACT.md` first (data model, Rule, Reminder, AGPL clean-room rule). Then read these existing files fully before writing code — they define everything you build on:
- `js/core/engine.js` — pure GTD rules (`Engine.*`)
- `js/core/core.js` — helpers, icons (`ic(name)`, see ICONS keys), state `S`, persistence, ALL mutations (createTask, updateTask, completeTask, reopenTask, toggleDone, trashTask, restoreTask, purgeTask, duplicateTaskAction, skipOccurrence, cancelSeries, relateTasks, unrelateTasks, createProject, completeProject, cancelProject, reactivateProject, archiveProject, duplicateProject, trashProject, restoreProject, purgeProject, ensureContext, ensureTag, ensurePerson, saveTask/saveProject/saveSettings, placeInBuckets, defaultViews, toast)
- `js/core/ui-base.js` — registries and shared renderers: `ROUTES`, `BODY`, `ACT`, `AFTER`, `NAV_EXTRA`, `addStyle(css)`, `scheduleRender()`, `renderBody()`, `rowHTML(t, opts)`, `listHTML`, `groupHTML`, `doneToggle`, `emptyHTML`, `routeMeta`, `quickAdd(text, defaults)`, `parseQuick`, `previewChips`, `fieldsFromParsed`, `compileFilter(q)`, `groupBy`, `byDefault`, `areaFiltered`, `onboarding`.
- `js/core/recur.js` (`Recur`), `js/core/parse.js` (`QuickAdd`, `Filter` — may still be in progress; read it if present, else code against the API in its agent brief summarized in CONTRACT/your brief), `js/io/importers.js` (`Importers`).

## Provided by other UI files (call them; don't redefine)
- `openModal(html)` / `closeModal()` — modal dialog (`#modalWrap`); content is your HTML. Use `.modal h2`, `.sub`, `.stack`, `.row-btns`, `.choice-grid`/`.choice` classes.
- `openDrawer(taskId)` / `closeDrawer()` / `renderDrawer()` — task detail panel.
- `go(route)` — navigate (sets `S.route`, hash, re-renders).
- `remindersChanged(task)`, `activeReminderTimes(task)` → `[{key, at}]`, `renderAlerts()`, `renderBulkBar()`, `chime()`, `sysNotify(title, body)`.
- `nextActionPrompt(project, sectionId)` — defined in js/review/flows.js (Mindwtr prompt after the last next action completes).
- `projectViewHTML(owner, view, tasks)` — defined in js/projects/project-pages.js; renders one view (list/kanban/table/gantt) for a project OR a saved filter (`owner.kind` = "project" | "filter").

## How to plug in
- Routes: `ROUTES.push(route => route === "calendar" ? {kind: "calendar", title: "Calendar", wide: true, defaults: {...}, placeholder: "..."} : null)`. Meta fields: `kind`, `title`, `sub`, `actions` (HTML for header buttons; may be a getter), `defaults` (fields for quick add; may be a getter), `placeholder`, `wide`, `noQuickAdd`, `noHead`, `customHead`, `headKey` (change it to force the header to re-render).
- Bodies: `BODY[kind] = meta => htmlString`. Bodies are re-rendered on every state change (not while the user is typing inside `#viewBody`). Keep per-view UI state in `S.ui.<yourKey>`.
- Actions: one delegated click handler calls `ACT[el.dataset.act](el, event, {id: el.dataset.id, v: el.dataset.v, task: S.tasks[el.dataset.id]})` for the closest `[data-act]` element. `<select data-act-change="name">` / `<input data-act-change="name">` call `ACT[name](el, event, ...)` on `change`. Forms with `data-form="name"` call `ACT["form:" + name](formEl, event)` on submit (default prevented). Built-in act names already used (don't reuse): nav, menu, open, toggle, star, focus, pick, twist, show-done, qa-help, nf, ctx-cycle, no-ctx, ctx-mode, next-group, up-days, up-flag, area-cycle, new-area, new-project, new-filter, examples, myday-add, del-sdsec, save-search, close-modal, close-drawer, mindsweep, braindump, process.
- After-render hooks: `AFTER.push(meta => { if (meta.kind !== "x") return; /* bind drag & drop etc. */ })`.
- CSS: `addStyle(\`...\`)` once at load. Use only these tokens: `--bg --surface --surface-2 --line --fg --muted --accent --accent-ink --accent-soft --p1 --p2 --p3 --p4 --warn --ok --shadow --f-display --f-body --f-mono`. Existing classes you can reuse: `.btn .btn.primary .btn.sm .btn.danger .icon-btn .chip .btnchip .on .warnchip .ctl .seg .group .group-h .list .row .row-meta .empty .card .callout .filters .lbl .tabs .tab .muted .mono .code .stack .switch .hstack .banner`. Layout must work at 400px width (no horizontal page scroll; wide content inside its own `overflow-x:auto`), in light and dark themes.
- Never use `alert/confirm/prompt` (blocked). Build confirmations into the UI (e.g. a second click "Confirm delete").
- Use `esc()` for every user string inserted into HTML.
- Copy for users: plain, specific, active voice; no exclamation marks.
- Test: write `test/<yourfile>.smoke.js` using Playwright (`require('playwright')`, `chromium.launch()`), loading `file://.../trellis/index.html` (exists once the shell is assembled; if it doesn't exist yet, build a throwaway harness html in `test/` that loads `js/core/engine.js, js/core/recur.js, js/core/parse.js, js/io/importers.js, js/core/core.js, js/core/ui-base.js, js/<yours>.js` and minimal stubs for the functions listed under "Provided by other UI files"). Fail on page errors. Do not install Playwright.

## Extension hooks (added later)
- `DRAWER_SECTIONS.push(t => html)` — extra sections in the task drawer (after Relations). Use data-act buttons + ACT handlers; drawer inputs with `data-f` are handled by js/tasks/drawer.js, so use your own attribute names (e.g. data-x) and bind via ACT / data-act-change.
- `ROW_META.push(t => html|"")` — extra chips in task rows' meta line.
- `SWEEP_HOOKS.push(() => {})` — runs hourly and after load (automations).
- `COMPLETE_HOOKS.push((task, next) => {})` — after completeTask.
- `logActivity(task, field, from, to, by)` — append to task.activity (Plane-style history). `updateTask(id, patch, {by: "automation"})` records the actor.
- Command palette: define a global `openPalette()`; Ctrl/Cmd+K calls it if defined.
- Engine.RELATIONS is a plain object: you may add kinds `{inverse, label}` at load.
- Nested subtasks (js/tasks/outline.js): `listHTML` renders through `nestedRowsHTML(tasks, opts)` (Engine.nestTasks), so every list nests children under parents. `rowHTML` options `depth`, `twisty`, `crumb` are set by it. Render your own rows with `nestedRowsHTML` to get nesting.
- `heldOut(list)` (ui-base.js) drops tasks paused by an on-hold/someday project or an on-hold tag; use it in any "what can I do now" list.
- Row context menu extras: js/tasks/interact.js calls `taskMenuExtrasHTML(task, mb)` and `runTaskMenuExtra(cm, v, ids)` (js/tasks/outline.js); add items with `TASK_MENU.push({html(task, mb), run(cm, v, ids)})` (CONTRACT.md section 5).
- `trashTask` calls `trashSubtasksPrompt(t)`, `duplicateTaskAction` calls `duplicateWithSubtasks(id)` when present.
- `DRAWER_AFTER.push((task, drawerEl) => …)` (js/tasks/drawer.js) — runs after every drawer render, in push order, also when `renderDrawer` found no task and closed the drawer; `DRAWER_BEFORE.push(task => …)` runs before it draws (last pushed first). Opening and closing: `Hooks.on("drawer:open", id => …, prio)`, `Hooks.on("drawer:close", openId => …)` (before), `Hooks.on("drawer:closed", () => …)` (after). Do not reassign renderDrawer / openDrawer / closeDrawer.
- Quick add (CONTRACT.md section 5): `QA_LAYERS.push((text, inner) => parsed)` wraps the parser (first pushed innermost), `Pipes.add("quickadd:fields", (fields, parsed, defaults) => fields)` changes the task fields, `Hooks.on("quickadd:submit", () => false)` keeps the box's text from being added, `Hooks.on("quickadd:submitted", ids => …)` runs after it, `Hooks.on("capture:open" | "capture:opened", text => …)` around the capture sheet; dictation targets: `DICTATION_TARGETS.push({target, append(text)})`; search dialects: `SEARCH_DIALECTS.push((q, core) => compiled | null)`. Do not reassign parseQuick / fieldsFromParsed / previewChips / submitQuickAdd / openCapture / pxDictAppend / compileSearchQuery.
- `UX.drawerHooks.push(fn)` (js/settings/list-themes.js, wave 12) — runs after every task-editor render (after the layout decoration, before the in-row placement); js/settings/look-presets.js uses it for the Things-look compact card.
