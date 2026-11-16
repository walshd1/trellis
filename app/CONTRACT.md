# Trellis v2 — shared module contract

Trellis is a single-page task manager published as a claude.ai Artifact. It reimplements, clean-room, the user-facing behaviour of Mindwtr (GTD app) and Vikunja (task manager), plus Microsoft To Do and Todoist features. **Mindwtr and Vikunja are AGPL-3.0: never copy their source code. Work from their documentation only (behaviour), in your own words and code.** Their English docs are cloned read-only at:
- Mindwtr: `/tmp/claude-0/-home-user/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/ref/src/mindwtr-web/docs/` (skip localized dirs like `zh-Hans/`)
- Vikunja: `/tmp/claude-0/-home-user/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/ref/src/website/src/content/` (`help/*.mdx`, `docs/integrations/filters.mdx`)

## Code layout
App root: `/tmp/claude-0/-home-user/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/trellis/`
- `js/*.js` — classic browser scripts (no bundler, no ES modules, no imports). Each pure module is ONE IIFE exposing ONE global const, and also exports for Node tests:
  ```js
  const Recur = (() => { /* ... */ return { next, ... }; })();
  if (typeof module !== "undefined") module.exports = Recur;
  ```
- `test/*.test.js` — run with plain `node test/x.test.js` (use `node:assert`, no npm packages). Tests must pin "now" via parameters; never depend on the real clock.
- Plain modern JS (ES2020). No external libraries.

## Date/time representation (everywhere)
- Local wall-clock strings, no timezone: date-only `"YYYY-MM-DD"` or timed `"YYYY-MM-DDTHH:MM"`.
- A date-only value must stay date-only after any transformation; a timed value stays timed.
- Functions that need "now" take it as a `Date` argument (local time).
- **Time zone** (Settings → Appearance → Language and region, `settings.timeZone`, js/i18n-extra.js; `""` = this device's
  zone, the default). Stored date/time strings stay floating wall-clock values: they are read as wall-clock time in the
  chosen zone, and changing the zone never rewrites them (a task due at 09:00 stays due at 09:00 in the new zone).
  "Now" in UI code is `wallNow()` (core.js): a `Date` whose *local* fields carry the current date and time in that zone
  (`tzWallNow()` → `I18nX.wallNowTz()`), so `today()`, `nowStr()`, `ctx()`, quick-add (`qaOpts().now`), filter compilation,
  sidebar counts and reminders (`checkReminders`, snooze, nag, missed) all follow it. Code that needs "now" must use
  `wallNow()` / `today()` / `nowStr()`, never `new Date()`, for anything compared with stored dates. Epoch timestamps
  (`createdAt`, `completedAt`, comments, sync stamps) stay real UTC instants and are displayed in the device's zone.
  Not synced (per device/account settings).
- **Language** (`settings.language`: `"auto"`/unset = the browser's language, or `en|es|de|fr|pt-BR|ar`). UI strings go
  through `I18n.t` (catalogues: locales/<code>.json, embedded in js/i18n-extra.js); `toLocale*String()` calls without a
  locale use the chosen language's locale (Automatic keeps the browser's); `<html lang dir>` follow it (`ar` is RTL).
  `settings.weekStartAuto: true` derives `weekStart` from the locale (Intl week info); otherwise `weekStart` is explicit.
  Quick add passes the UI language as `opts.lang`, so js/parse.js also reads that language's date words.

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
                                                // on the highlighted/open task (js/ui-plan.js)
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

## Planning views (js/ui-plan.js)
Routes `anytime` (Things Anytime: Engine.isAnytime), `forecast` (14-day strip + Past due, counts of due/planned/defer/repeats/events),
`outline` (areas → projects → sections → action groups → actions, Engine.availabilityFilter). Hooks used by ui-base.js:
`eveningList()` (Today), `upcomingRepeats(ts, from, to, upDay)` (Upcoming ghost rows, Recur.occurrences), `focusScoped(list)`.

## Reminder
```
{ id, type: "abs", at: "YYYY-MM-DDTHH:MM" }
{ id, type: "rel", anchor: "due"|"start"|"end", offsetMin: number }   // negative = before anchor; inactive if anchor empty or date-only
```

## Global modules (owner → file)
- `Recur` → `js/recur.js`
- `QuickAdd` and `Filter` → `js/parse.js` (two globals in one file is fine here: `const QuickAdd = ...; const Filter = ...; module.exports = {QuickAdd, Filter}`)
- `Importers` → `js/importers.js` (may call `Recur.fromRRule` / `Recur.toRRule`; in Node tests `require("../js/recur.js")` if it exists, otherwise stub)
