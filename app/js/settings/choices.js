/* Settings → Choose how Trellis works: one screen for the behaviours where the tools Trellis follows disagree (prefix cho;
 * global Choices; lazily loaded by the "cho" section in js/settings/settings-search.js, by the look-and-feel offer and by a
 * key preset change). CONTRACT.md "Choose how Trellis works" has the API, the keys and the sharing rules.
 *
 * The rows live in the CHOICES registry (js/core/ui-base.js): {id, area, key | lp, label(), help(), options: [{value, label(),
 * tools: [tool ids]}], def, type, min, max, shared, link, get(), apply(v)}. Each row edits an existing setting key or a new
 * one whose unset value reproduces the old behaviour; nothing here renames or moves a key, and every old control still works.
 * Choices.add(def) registers a row (other modules may push to CHOICES at start-up instead); Choices.shapes() gives
 * {key: {type, options | min/max, scope}} for a settings file allow-list.
 * Features (area "features", rows F-<group>): one switch per optional Lazy group (a group with a key and a label; CONTRACT.md
 * section 5 "Lazy groups"), with its size; the row reads Lazy.on(id), so an unset key shows the group's default.
 * ACT: cho-apply, cho-set, cho-reset, cho-tool, cho-offer, cho-link. Tests: test/choices.smoke.js, test/features.smoke.js,
 * test/r10-views.smoke.js. */
"use strict";
const Choices = (() => {
  const T = (k, fb, v) => LX("cho." + k, fb, v);
  const E = s => I7s(s); // an English label another part of the app already shows (its translation is found by its text)
  const TOOLS = { mindwtr: "Mindwtr", todoist: "Todoist", things: "Things", mstodo: "Microsoft To Do", ticktick: "TickTick", superprod: "Super Productivity", vikunja: "Vikunja", omnifocus: "OmniFocus", taskwarrior: "Taskwarrior", plane: "Plane", obsidian: "Obsidian", affine: "AFFiNE", anytype: "Anytype", zettlr: "Zettlr" };
  const AREAS = [["features", () => LX("lzf.area", "Features")], ["capture", () => L("settings.cat.quickadd")], ["today", () => T("aToday", "Inbox and today")], ["tasks", () => T("aTasks", "Tasks and dates")], ["repeats", () => E("Repeats")],
    ["projects", () => L("nav.projects")], ["views", () => T("aViews", "Lists and sorting")], ["review", () => L("nav.review")], ["notes", () => E("Notes")], ["keys", () => L("settings.cat.keyboard")], ["time", () => T("aTime", "Time and reminders")]];
  const ON = () => E("On"), OFF = () => E("Off"), AUTO = () => T("auto", "Automatic (follows the quick-add style)");
  const o = (value, label, tools) => ({ value, label: label instanceof Function ? label : () => label, tools: tools || [] });
  const yes = (tOn, tOff) => [o(true, ON, tOn), o(false, OFF, tOff)];
  const sweepNow = () => sweep();
  const KEY_TOOL = { standard: "mindwtr", todoist: "todoist", things: "things", superprod: "superprod", vikunja: "vikunja", plane: "plane", mstodo: "mstodo" };

  /* ---------- the built-in rows (ids: the conflict catalogue C01–C78, CONTRACT.md "Choose how Trellis works") ---------- */
  const BUILT = [
    // Capture
    { id: "C01", area: "capture", key: "quickAddMode", def: "mindwtr", label: () => E("Quick-add syntax"),
      options: [o("mindwtr", "Mindwtr", ["mindwtr"]), o("trellis", "Trellis", ["omnifocus"]), o("vikunja", "Vikunja", ["vikunja"]), o("todoist", "Todoist", ["todoist"]), o("ticktick", "TickTick", ["ticktick"]), o("superprod", "Super Productivity", ["superprod"])],
      apply: () => { S.settings.quickAddModeChosen = true; } }, // never migrated (js/core/core.js migrateQuickAddMode)
    { id: "C02", area: "capture", key: "filterDialect", def: "", label: () => T("fd", "Search and filter syntax"),
      options: [o("", () => T("fdSame", "Same as quick add")), o("mindwtr", "Mindwtr: #tag @context +project", ["mindwtr", "superprod"]), o("trellis", "Trellis: #project +tag @context", ["omnifocus"]), o("todoist", "Todoist: #project @label", ["todoist"]), o("ticktick", "TickTick: #tag ~list", ["ticktick"])] },
    { id: "C03", area: "capture", key: "plainDateMeans", def: "", label: () => T("pd", "A plain date in quick add sets"), help: () => T("pdH", "Also voice capture, “Type a date” and Suggested days."),
      options: [o("", AUTO), o("due", () => L("sort.due"), ["mindwtr", "vikunja", "ticktick"]), o("planned", () => L("tt.nlPlanned"), ["todoist", "things", "superprod"])] },
    { id: "C06", area: "capture", key: "detectDates", def: true, label: () => E("Detect natural dates"), help: () => E("Words like “tomorrow” or “next fri 3pm” set the date."), options: yes(["todoist", "ticktick", "things"], ["taskwarrior"]) },
    { id: "C06b", area: "capture", key: "cleanDates", def: true, label: () => E("Clean up date text"), help: () => E("Remove recognised date words from the title."), options: yes(["todoist", "things"], ["ticktick", "mindwtr"]) },
    { id: "C07", area: "capture", key: "spvAddTop", def: false, label: () => L("spv.setTop"), options: yes(["ticktick"], ["todoist", "mindwtr", "things"]) },
    { id: "C08", area: "capture", key: "pasteLinesDirect", def: false, label: () => LX("r10p.pasteDirect", "Pasting several lines adds them at once"), help: () => LX("r10p.pasteDirectH", "One task per line, without asking first."), options: yes(["vikunja"], ["things", "ticktick"]) },
    { id: "C08b", area: "capture", key: "shareLiteral", def: false, label: () => LX("r10p.shareLit", "Store shared text literally"), help: () => LX("r10p.shareLitH", "Text shared from other apps or trellis:// links becomes the title as it is; quick-add words such as dates and #tags stay in it."), options: yes(["superprod"], []) },
    { id: "C09", area: "capture", key: "defaultDueTime", def: null, type: "time", label: () => E("Default due time (leave empty for date-only)") },
    // Inbox and today
    { id: "C10", area: "today", link: "ibx-mode", shared: true, label: () => T("ibx", "The Inbox: a status or a list") },
    { id: "C11", area: "today", key: "clarifyMode", def: "guided", label: () => LX("settings.clarify", "Clarify (process inbox)"), help: () => E("Guided walks through each GTD question; Quick shows one compact screen."), options: [o("guided", () => E("Guided"), ["mindwtr"]), o("quick", () => E("Quick"), ["todoist", "things"])] },
    { id: "C12", area: "today", key: "nextActionPrompt", def: "", label: () => T("nap", "When a project runs out of next actions"),
      options: [o("", () => T("napAsk", "Ask for the next one"), ["mindwtr"]), o("toast", () => T("napToast", "Show a notice"), ["omnifocus"]), o("off", OFF, ["todoist", "things", "ticktick"])] },
    { id: "C13", area: "today", key: "todayModel", def: "", label: () => T("tm", "Today lists in the sidebar"),
      options: [o("", () => T("tmAll", "All three")), o("focus", () => L("nav.focus"), ["mindwtr"]), o("myday", () => L("nav.myday"), ["mstodo"]), o("today", () => L("nav.today"), ["todoist", "things", "ticktick"])] },
    { id: "C14", area: "today", key: "myDayCarryOver", def: false, own: true, label: () => T("carry", "Unfinished My Day tasks stay for the next day"), options: yes(["superprod", "things"], ["mstodo"]) },
    { id: "C15", area: "today", key: "autoMyDay", def: false, own: true, label: () => L("tt.setAutoMyDay"), help: () => L("tt.setAutoMyDaySub"), options: yes(["ticktick", "superprod"], ["mstodo"]) },
    { id: "C18", area: "today", key: "includeStartingToday", def: true, label: () => E("Include tasks starting today in Today"), options: yes(["mindwtr"], ["omnifocus"]) },
    // Tasks and dates
    { id: "C16", area: "tasks", key: "priorityStyle", def: "todoist", label: () => LX("settings.prio", "Priorities"), options: [o("todoist", () => E("Todoist (P1–P4)"), ["todoist"]), o("mindwtr", () => E("Mindwtr (Low–Urgent)"), ["mindwtr"]), o("vikunja", () => E("Vikunja (1–5)"), ["vikunja"])] },
    { id: "C17", area: "tasks", key: "plannedOverdue", def: "", label: () => L("fd.pOverSet"), options: [o("", AUTO), o(true, ON, ["todoist"]), o(false, OFF, ["things", "omnifocus"])] },
    { id: "C20", area: "tasks", key: "dueSoonDays", def: 2, type: "int", min: 0, max: 14, label: () => L("fd.soonSet") },
    { id: "C22", area: "tasks", key: "weekStart", def: 1, label: () => E("Week starts on"), options: [o(1, () => E("Monday"), ["todoist"]), o(0, () => E("Sunday"), ["things"]), o(6, () => E("Saturday"))],
      apply: () => { S.settings.weekStartAuto = false; } }, // an explicit choice stops following the language (js/i18n/languages.js)
    { id: "C24", area: "tasks", key: "parentComplete", def: "ask", label: () => T("pc", "Completing a task with open subtasks"), get: () => parentCompleteMode(),
      options: [o("ask", () => T("pcAsk", "Offer to complete them"), ["mindwtr", "things"]), o("complete", () => T("pcDo", "Complete them too"), ["todoist", "omnifocus"]), o("leave", () => T("pcLeave", "Leave them open"), ["taskwarrior"])],
      apply: v => { if (v === "complete") S.settings.completeSubtasks = true; else delete S.settings.completeSubtasks; } }, // the Complete subtasks switch says the same
    { id: "C25", area: "tasks", key: "autoCompleteParent", def: false, label: () => L("settings.autoParent"), options: yes(["omnifocus"], ["todoist", "mindwtr"]) },
    { id: "C26", area: "tasks", key: "defaultRelation", def: "related", label: () => LX("gco.relDef", "Default relation type"), help: () => LX("gco.relDefH", "Preselected when you add a related task."), // Vikunja T18 (js/tasks/drawer.js)
      options: Object.keys(Engine.RELATIONS).map(k => o(k, () => E(Engine.RELATIONS[k].label), k === "related" ? ["vikunja", "plane"] : [])) },
    { id: "C27", area: "tasks", key: "toProjExpand", def: "", label: () => L("w5u.setToProj"), options: [o("", () => L("w5u.tpAuto")), o("on", () => L("w5u.tpOn"), ["things"]), o("off", () => L("w5u.tpOff"), ["mindwtr"])] },
    { id: "C28", area: "tasks", key: "confirmDelete", def: false, label: () => L("fd.confirmDel"), help: () => L("fd.confirmDelSub"), options: yes(["mstodo"], ["things", "mindwtr", "todoist"]) },
    { id: "C29", area: "tasks", key: "trashDays", def: 90, type: "int", min: 1, max: 365, label: () => E("Keep trash for (days)"), apply: () => { S.settings.trashDaysSet = true; sweepNow(); } },
    { id: "C29b", area: "tasks", key: "searchTrash", def: false, label: () => LX("r10p.searchTrash", "Show deleted tasks in search"), help: () => LX("r10p.searchTrashH", "Matches from the Trash appear below the results, each with Restore."), options: yes(["superprod"], []) },
    { id: "C30", area: "tasks", key: "projectDeleteTasks", def: "ask", label: () => LX("w13b.setDel", "When a project is deleted"), options: [o("ask", () => LX("w13b.setAsk", "Ask what to do with its tasks"), ["mindwtr"]), o("keep", () => LX("w13b.setKeep", "Keep its tasks, without a project"), ["things"]), o("trash", () => LX("w13b.setTrash", "Move its tasks to Trash too"), ["todoist"])] },
    { id: "C31", area: "tasks", key: "editorLayout.mode", def: "panel", label: () => L("ux.elMode"), options: [o("panel", () => L("ux.modePanel"), ["mstodo", "ticktick"]), o("popup", () => L("ux.modePopup"), ["todoist", "vikunja"]), o("inrow", () => L("ux.modeInrow"), ["mindwtr", "things"])],
      apply: v => ACT["ux-el-mode"](null, null, { v }) }, // js/tasks/editor-layout.js moves an open editor
    { id: "C32", area: "tasks", lp: "f2Mode", def: "", label: () => L("tpl.rename"), options: [o("", () => E("Automatic")), o("row", () => L("w13a.f2Row"), ["mindwtr"]), o("ed", () => L("w13a.f2Ed"), ["todoist", "things"])] },
    { id: "C33", area: "tasks", key: "editorLayout.notes", def: "preview", label: () => L("ux.elNotes"), apply: v => ACT["ux-el-notes"](null, null, { v }),
      options: [o("preview", () => L("ux.notesPreview"), ["todoist", "obsidian"]), o("edit", () => L("ux.markdown"), ["mindwtr", "taskwarrior"]), o("rich", () => L("ux.rich"), ["things", "mstodo"])] },
    { id: "C34", area: "tasks", key: "mdTitles", def: true, label: () => L("w6u.mdOn"), options: yes(["todoist"], ["taskwarrior", "mindwtr"]) },
    // Repeats
    { id: "C38", area: "repeats", key: "defaultRepeatStrategy", def: "", shared: true, label: () => T("rs", "New repeats count from"),
      options: [o("", AUTO), o("strict", () => E("Fixed schedule (skip missed)"), ["mindwtr", "todoist", "things"]), o("exact", () => E("Add interval to current dates"), ["vikunja"]), o("fluid", () => E("Repeat after completion"), ["ticktick"]), o("defer", () => E("Defer another (start counted from completion)"), ["omnifocus"])] },
    { id: "C39", area: "repeats", key: "defaultRepeatMode", def: "", shared: true, label: () => L("w9d.modeTitle"),
      options: [o("", () => L("w9d.modeCopy"), ["mindwtr", "things"]), o("inPlace", () => L("w9d.modeInPlace"), ["todoist", "vikunja"]), o("byDate", () => L("w9d.modeByDate"), ["superprod"])] },
    { id: "C40", area: "repeats", key: "showFutureRecurrence", def: true, label: () => E("Show future occurrences of repeating tasks"), options: yes(["todoist", "ticktick"], ["mindwtr", "things"]) },
    // Projects
    { id: "C42", area: "projects", key: "projectAutoComplete", def: false, shared: true, label: () => L("fd.projSet"), options: yes(["omnifocus"], ["mindwtr", "todoist"]) },
    { id: "C43", area: "projects", key: "defaultProjectFlow", def: "parallel", shared: true, label: () => T("fl", "New projects are"), options: [o("parallel", () => E("Parallel"), ["todoist", "things"]), o("seq-all", () => E("Sequential"), ["omnifocus", "mindwtr"])] },
    { id: "C44", area: "projects", key: "defaultView", def: "", label: () => L("bench.defView"), options: [o("", () => L("bench.defLast"), ["mindwtr"]), o("list", "List", ["todoist", "things"]), o("kanban", "Kanban", ["vikunja", "plane"]), o("table", "Table"), o("gantt", "Gantt")] },
    { id: "C45", area: "projects", key: "filterIncludeEmpty", def: false, label: () => LX("r10p.nulls", "New saved filters include tasks without a value"), help: () => LX("plx.nullsHint", "When on, priority >= 3 also matches tasks with no priority, and a date condition also matches tasks without that date."), options: yes(["vikunja"], ["plane"]) },
    { id: "C41", area: "projects", key: "projectLabels", def: false, label: () => LX("gco.pjLabels", "Labels belong to a project"), help: () => LX("gco.pjLabelsH", "A task's label picker shows its project's labels, managed in the project's settings. Off: every label is shared by all projects."), options: yes(["plane"], ["todoist", "vikunja", "things"]) }, // Plane 104 (js/plane/plane.js)
    { id: "C47", area: "projects", key: "alwaysShowBucketCount", def: false, label: () => LX("gco.bucketCount", "Always show the task count on kanban columns"), help: () => LX("gco.bucketCountH", "Off: a column shows its count only when it has a limit."), options: yes(["plane"], ["vikunja"]) }, // Vikunja V26 (js/projects/project-pages.js)
    { id: "C46", area: "projects", key: "cycleAutoRollover", def: false, label: () => E("Move unfinished tasks to the next cycle automatically"), options: yes(["plane"], []) },
    // Lists and sorting
    { id: "C48", area: "views", key: "listOrder", def: "", own: true, label: () => T("lo", "Default list order"),
      options: [o("", () => T("loAuto", "Each list's order, then yours by hand"), ["things", "todoist"]), o("smart", () => T("loSmart", "Priority, then due date"), ["mindwtr", "vikunja"]), o("due", () => L("sort.due")), o("priority", () => L("sort.priority")), o("urgency", () => E("Urgency"), ["taskwarrior"])] },
    { id: "C48b", area: "views", key: "floatToTop", def: "pinned", own: true, label: () => T("ft", "Float to the top"), get: () => (S.settings.starredTop ? "both" : S.settings.floatToTop === "none" ? "none" : "pinned"),
      options: [o("pinned", () => E("Pinned"), ["ticktick"]), o("both", () => T("ftBoth", "Pinned and starred"), ["mstodo"]), o("none", () => E("Nothing"), ["mindwtr"])],
      apply: v => { if (v === "both") S.settings.starredTop = true; else delete S.settings.starredTop; } }, // the Starred tasks switch says the same
    { id: "C51", area: "views", key: "logbookMove", def: "immediately", label: () => L("vx.lbMove"), options: [o("immediately", () => L("vx.lbNow"), ["todoist", "mindwtr"]), o("daily", () => L("vx.lbDaily"), ["things"]), o("manual", () => L("vx.lbManual"))] },
    { id: "C52", area: "views", key: "autoArchiveDays", def: 7, label: () => E("Archive done tasks after"), options: [o(null, () => E("Never"), ["things"]), o(1, () => E("1 day")), o(3, () => E("3 days")), o(7, () => E("7 days"), ["mindwtr"]), o(14, () => E("14 days")), o(30, () => E("30 days"))], apply: sweepNow },
    { id: "C52b", area: "views", key: "archiveRetentionDays", def: null, label: () => E("Delete archived tasks after"), options: [o(null, () => E("Never"), ["things", "mindwtr"]), o(30, () => E("30 days")), o(90, () => E("90 days")), o(180, () => E("180 days")), o(365, () => E("1 year"))], apply: sweepNow },
    { id: "C53", area: "views", lp: "hideDoneSub", def: false, label: () => L("settings.hideDoneSub"), options: yes(["things"], ["todoist", "mindwtr"]) },
    { id: "C54", area: "views", key: "hideEmptySmart", def: false, label: () => L("tt.setHideEmpty"), options: yes(["mstodo"], ["todoist", "things"]) },
    { id: "C78", area: "views", key: "dueCountdown", def: false, label: () => LX("ws1.dueCd", "Show deadlines as days left"), help: () => LX("ws1.dueCdH", "A due date on a row also says “4 days left” or “2 days ago”. Unset, it follows the Things look."),
      get: () => !!(S.settings.dueCountdown ?? S.settings.lookFeel === "things"), options: yes(["things"], ["todoist", "mindwtr", "ticktick"]) }, // Things 26 in every look (G2; js/core/ui-base.js dueCountdown)
    { id: "C55", area: "views", key: "homeRoute", def: "focus", label: () => LX("settings.homeRoute", "Open this view when Trellis starts"), options: [o("focus", () => L("nav.focus"), ["mindwtr"]), o("inbox", () => L("nav.inbox"), ["things"]), o("next", () => L("nav.next")), o("myday", () => L("nav.myday"), ["mstodo"]), o("today", () => L("nav.today"), ["todoist", "ticktick"]), o("calendar", () => L("nav.calendar"))] },
    { id: "C56", area: "views", key: "badgeCount", def: "today", label: () => L("vx.badgeShow"), options: [o("today", () => L("vx.bToday"), ["things", "todoist"]), o("today-inbox", () => L("vx.bTodayInbox")), o("inbox", () => L("vx.bInbox")), o("overdue", () => L("vx.bOverdue"), ["omnifocus"]), o("off", () => L("vx.bOff"))] },
    // Review
    { id: "C57", area: "review", key: "includeFocusStep", def: true, label: () => E("Include the Focus step in Daily Review"), options: yes(["mindwtr"], ["omnifocus"]) },
    { id: "C58", area: "review", key: "staleDays", def: 14, type: "int", min: 1, max: 90, label: () => T("sd", "Weekly review: a task is stale after (days)") },
    // Notes and links
    { id: "C60", area: "notes", key: "linkStyle", def: "", label: () => T("ls", "Links the app inserts"),
      options: [o("", () => E("Automatic"), ["zettlr"]), o("id", () => T("lsId", "[[page:id|Title]]: survives renames"), ["affine", "anytype"]), o("title", "[[Title]]", ["obsidian"])] },
    { id: "C61", area: "notes", key: "zk.idStyle", def: "time", label: () => L("zk.setIds"), options: [o("time", () => L("zk.idTime"), ["zettlr"]), o("luhmann", () => L("zk.idLuhmann"))] },
    // Keyboard
    { id: "C64", area: "keys", key: "keyPreset", def: "standard", label: () => LX("settings.keyPreset", "Shortcut preset"), apply: v => { setTimeout(() => offerKeys(v), 0); }, // To Do and Things offer their behaviours (C65)
      options: KEY_PRESET_IDS.map(k => o(k, () => ({ standard: L("settings.keyStandard"), vim: LX("settings.keyVim", "Vim"), emacs: LX("settings.keyEmacs", "Emacs") })[k] || KEY_PRESET_LABELS[k] || k, KEY_TOOL[k] ? [KEY_TOOL[k]] : [])) },
    { id: "C66", area: "keys", key: "undoModel", def: "", label: () => T("un", "Ctrl+Z undoes"), options: [o("", () => T("unHist", "Step by step (last 100 changes)"), ["taskwarrior"]), o("last", () => T("unLast", "Only the last action"), ["todoist", "things"])] },
    // Time and reminders
    { id: "C73", area: "time", key: "keepTrackingOnDone", def: false, label: () => L("w9d.trackTitle"), help: () => L("w9d.trackKeep"), options: yes(["superprod"], ["ticktick"]) },
    { id: "C74", area: "time", key: "rowPlay", def: "track", label: () => L("fd.rowPlay"), options: [o("track", () => L("fd.rowPlayTrack"), ["superprod"]), o("pomodoro", () => L("fd.rowPlayPomo"), ["ticktick", "mindwtr"])] },
    { id: "C74b", area: "time", key: "pomo.enabled", def: true, label: () => E("Enable the focus timer"), help: () => LX("r10v.pomoH", "The Pomodoro panel behind the Timer button. Mindwtr keeps it off until you turn it on."), options: yes(["ticktick", "superprod"], ["mindwtr"]) },
    { id: "C75", area: "time", key: "remindAtStart", def: true, label: () => E("Remind at a timed start"), options: yes(["mindwtr"], ["todoist"]) },
    { id: "C75b", area: "time", key: "remindAtDue", def: true, label: () => E("Remind at a timed due date"), options: yes(["mindwtr", "todoist"], []) },
    { id: "C75d", area: "time", key: "remindAtPlanned", def: false, label: () => E("Remind at a timed planned date"), help: () => T("rapH", "Todoist's dated tasks and OmniFocus' planned dates notify at their time."), options: yes(["omnifocus", "todoist"], ["mindwtr", "things"]) },
    { id: "C75c", area: "time", key: "spvRemOff", def: false, label: () => L("spv.remOff"), options: yes(["superprod"], []) },
    { id: "C72", area: "time", key: "warnUnfinishedDay", def: false, label: () => LX("r10p.warnDay", "Warn before closing with the day unfinished"), help: () => LX("r10p.warnDayH", "When time was tracked today and Finish day wasn't saved, closing or leaving the page asks first."), options: yes(["superprod"], []) },
    { id: "C76", area: "time", key: "completeSound", def: false, label: () => L("tt.setSound"), options: yes(["things", "ticktick", "mstodo"], ["mindwtr"]) },
    { id: "C77", area: "time", key: "magicPlus", def: true, label: () => L("w5u.setMagic"), options: yes(["things"], []) },
    { id: "C77b", area: "time", key: "suggestDays", def: true, label: () => L("w5u.setSugg"), options: yes(["todoist"], []) },
  ];
  /* What a key preset used to switch on by itself: offered with a confirm step instead (C65) */
  const KEY_IMPLIES = { mstodo: ["C28", "C76"], things: ["C03", "C27"] }; // To Do asks before deleting and plays its completion sound by default

  /* ---------- registry ---------- */
  const byId = id => CHOICES.find(c => c.id === id) || null;
  /** Register a row (or replace the row with the same id) in CHOICES. Needs an id and a key, lp or link; the type
   * defaults to "link", "bool" (all option values boolean) or "enum". Returns the stored row. */
  function add(def) {
    if (!def || !def.id || (!def.key && !def.lp && !def.link)) throw new Error("Choices.add: id and key (or lp / link) are required");
    const c = Object.assign({ options: [], type: def.link ? "link" : def.type || (def.options && def.options.length && def.options.every(x => typeof x.value === "boolean") ? "bool" : "enum") }, def);
    const i = CHOICES.findIndex(x => x.id === c.id); if (i >= 0) CHOICES[i] = c; else CHOICES.push(c);
    return c;
  }
  const path = k => String(k).split(".");
  const readKey = k => path(k).reduce((x, p) => (x == null ? undefined : x[p]), S.settings);
  /** Write a dotted settings key ("zk.idStyle") into S.settings, copying each nested object on the way so the old
   * objects are not mutated; undefined deletes the key. Does not save. */
  function writeKey(k, v) {
    const ps = path(k); let x = S.settings;
    for (let i = 0; i < ps.length - 1; i++) { x[ps[i]] = Object.assign({}, x[ps[i]] || {}); x = x[ps[i]]; }
    if (v === undefined) delete x[ps[ps.length - 1]]; else x[ps[ps.length - 1]] = v;
  }
  const raw = c => (c.lp ? lpGet(c.lp, undefined) : readKey(c.key));
  /** The effective value of a row (row object or id): its own get(), else the stored value, falling back to the row's
   * def when nothing is stored or the stored value is not one of the row's options (null counts as a value when an
   * option or the def is null, or for time rows). Link rows give undefined. */
  function get(id) {
    const c = typeof id === "object" ? id : byId(id); if (!c || c.link) return undefined;
    if (c.get) return c.get();
    const v = raw(c); if (v === undefined || (v === null && c.def !== null && c.type !== "time" && !c.options.some(x => x.value === null))) return c.def; // null "Never" is a value
    if (c.type === "enum" && c.options.length && !c.options.some(x => x.value === v)) return c.def; // a value this screen doesn't know: the code's default applies
    return v;
  }
  const J = v => JSON.stringify(v === undefined ? null : v);
  const isDefault = id => { const c = byId(id); return !c || c.link || J(get(c)) === J(c.def); };
  /** Write a choice. The default of an "automatic" choice ("" or undefined) is stored as no key, so the code's old rule applies. */
  function set(id, v) {
    const c = byId(id); if (!c || c.link) return false;
    if (c.type === "int") { v = Math.round(Number(v)); if (!Number.isFinite(v)) return false; v = Math.min(c.max, Math.max(c.min, v)); }
    if (c.type === "time") v = /^\d{2}:\d{2}$/.test(String(v || "")) ? v : null;
    if (c.options.length && !c.options.some(x => J(x.value) === J(v))) return false;
    if (c.key === "archiveRetentionDays" && window.confirmRetention && confirmRetention(v)) return false; // asks first (js/io/recovery-snapshots.js)
    const store = v === "" || (v === c.def && c.def === "") ? undefined : v;
    if (c.lp) lpSet(c.lp, store === undefined || store === false && c.def === false ? null : store);
    else writeKey(c.key, store);
    try { if (c.apply) c.apply(v); } catch (e) { console.error(e); }
    saveSettings(); renderSide(); scheduleRender();
    return true;
  }
  const reset = id => { const c = byId(id); return !!c && set(id, c.def); };
  /** The value shapes of every non-link row for a settings file allow-list: {key or "lp:<key>": {type, scope "user" |
   * "device", options (enum) | min/max (int)}}. */
  function shapes() {
    const out = {};
    CHOICES.forEach(c => {
      if (c.link) return;
      const s = { type: c.type === "enum" ? "enum" : c.type, scope: c.lp ? "device" : "user" };
      if (c.type === "enum") s.options = c.options.map(x => x.value);
      if (c.type === "int") { s.min = c.min; s.max = c.max; }
      out[c.lp ? "lp:" + c.lp : c.key] = s;
    });
    return out;
  }
  const toolsOf = c => [...new Set(c.options.flatMap(x => x.tools))];
  const presets = () => Object.keys(TOOLS).filter(t => CHOICES.some(c => c.options.some(x => x.tools.includes(t))));
  /** The changes "work like <tool>" would make: [{id, from, to}] for rows with an option that tool uses (only: row ids). */
  function plan(tool, only) {
    const out = [];
    CHOICES.forEach(c => {
      if (c.link || (only && !only.includes(c.id))) return;
      const opt = c.options.find(x => x.tools.includes(tool)); if (!opt) return;
      if (J(get(c)) !== J(opt.value)) out.push({ id: c.id, from: get(c), to: opt.value });
    });
    return out;
  }
  const optLabel = (c, v) => { const x = c.options.find(y => J(y.value) === J(v)); return x ? x.label() : v == null || v === "" ? "—" : String(v); };

  /* ---------- the "apply these choices" step (presets: Start from a tool, look and feel, key presets) ---------- */
  function offer(tool, only) {
    const t = tool;
    const ch = plan(t, only);
    const name = TOOLS[t] || t;
    const rows = ch.map(x => { const c = byId(x.id); return `<label class="switch cho-pl"><input type="checkbox" checked data-cho-pick="${esc(x.id)}" data-v="${esc(J(x.to))}"><span>${esc(c.label())}<div class="sub">${esc(optLabel(c, x.from))} → <b>${esc(optLabel(c, x.to))}</b></div></span></label>`; }).join("");
    openModal(`<div class="cho-offer"><h2>${esc(T("ofTitle", "Work like {tool}", { tool: name }))}</h2>${ch.length ? `<p class="muted">${esc(T("ofSub", "Untick what you want to keep."))}</p><div class="stack">${rows}</div>` : `<p class="muted">${esc(T("ofNone", "You already work this way."))}</p>`}
      <div class="row-btns">${ch.length ? `<button type="button" class="btn primary" data-act="cho-apply">${esc(T("apply", "Apply these choices"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(ch.length ? L("common.cancel") : L("common.close"))}</button></div></div>`);
    return ch;
  }
  /** A key preset's behaviours: a notice (it doesn't take the keyboard) whose button opens the confirm step */
  function offerKeys(preset) {
    const ids = KEY_IMPLIES[preset], t = KEY_TOOL[preset], ch = ids ? plan(t, ids) : [];
    if (ch.length) toastActions(T("ofTitle", "Work like {tool}", { tool: TOOLS[t] }) + ": " + ch.map(x => byId(x.id).label()).join(", "), [{ label: T("preShow", "Show what would change"), fn: () => offer(t, ids) }]);
    return ch;
  }
  ACT["cho-apply"] = () => {
    const picks = [...document.querySelectorAll("#modalWrap [data-cho-pick]:checked")].map(el => [el.dataset.choPick, SafeJSON.or(el.dataset.v, undefined, { maxBytes: 4096, maxDepth: 4 })]);
    closeModal(); let n = 0; picks.forEach(([id, v]) => { if (set(id, v)) n++; });
    toast(T("applied", "{count, plural, one {Changed # choice} other {Changed # choices}}", { count: n }));
    window.refreshSettings();
  };

  /* ---------- the screen ---------- */
  const U = () => (S.ui.cho = S.ui.cho || { q: "", tool: "" });
  /** The small notes under a row: shared per task/project, this device only, yours alone, a workspace can override it,
   * and for a Features row the group's size and that turning it off applies after a restart. */
  const noteOf = c => {
    const n = [];
    if (c.shared) n.push(T("shared", "Kept on each task or project and shared in a space; this is the default for new ones."));
    if (c.lp) n.push(T("device", "This device only"));
    if (c.own) n.push(T("own", "Yours alone, also on shared tasks: other members of a space don't see your My Day, Focus, pins or order."));
    const pk = (window.W5BUI && W5BUI.PREF_KEYS) || []; if (c.key && pk.includes(c.key.split(".")[0])) n.push(T("ws", "A workspace's own settings can change it."));
    if (c.lazy) { const g = Lazy.list().find(x => x.id === c.lazy); if (g && g.kb) n.push(LX("lzf.size", "About {kb} KB", { kb: g.kb })); n.push(LX("lzf.later", "Turning a feature off takes effect the next time Trellis starts.")); }
    return n;
  };
  /** The HTML control for a row by its type: an Open button (link), a checkbox (bool), a number or time field, or a
   * select of the options; changes go to ACT cho-set. */
  function control(c) {
    const id = "cho-" + c.id, v = get(c);
    if (c.link) return `<button type="button" class="btn sm" id="${id}" data-act="cho-link" data-v="${esc(c.link)}">${esc(E("Open"))}</button>`;
    if (c.type === "bool") return `<input type="checkbox" class="cho-sw" id="${id}" data-act-change="cho-set" data-v="${esc(c.id)}" ${v ? "checked" : ""}>`;
    if (c.type === "int") return `<input class="ctl cho-num" type="number" id="${id}" min="${c.min}" max="${c.max}" value="${esc(v)}" data-act-change="cho-set" data-v="${esc(c.id)}">`;
    if (c.type === "time") return `<input class="ctl cho-num" type="time" id="${id}" value="${esc(v || "")}" data-act-change="cho-set" data-v="${esc(c.id)}">`;
    return `<select class="ctl" id="${id}" data-act-change="cho-set" data-v="${esc(c.id)}">${c.options.map(x => `<option value="${esc(J(x.value))}" ${J(x.value) === J(v) ? "selected" : ""}>${esc(x.label())}</option>`).join("")}</select>`;
  }
  /** One row of the screen: label and help, the control, the tools that use each option, the notes and a Reset link
   * when the value is not the default. data-words holds the lower-cased text the filter box searches. */
  function rowHTML(c) {
    const opts = c.options;
    const tools = opts.filter(x => x.tools.length).map(x => `<li><span>${esc(x.label())}</span>: ${esc(x.tools.map(t => TOOLS[t] || t).join(", "))}</li>`).join("");
    const words = [c.label(), c.help ? c.help() : "", opts.map(x => x.label() + " " + x.tools.map(t => TOOLS[t]).join(" ")).join(" "), c.id].join(" ");
    const def = c.link || isDefault(c.id);
    return `<div class="cho-row" data-cho="${esc(c.id)}" data-words="${esc(words.toLowerCase())}"><div class="cho-top"><label class="cho-l" for="cho-${esc(c.id)}">${esc(c.label())}${c.help ? `<div class="sub">${esc(c.help())}</div>` : ""}</label><div class="cho-ctl">${control(c)}</div></div>
      ${tools ? `<ul class="cho-tools">${tools}</ul>` : ""}<div class="cho-foot">${noteOf(c).map(n => `<span class="muted">${esc(n)}</span>`).join("")}${def ? "" : `<button type="button" class="linkish cho-reset" data-act="cho-reset" data-v="${esc(c.id)}">${esc(T("reset", "Reset to default"))}</button>`}</div></div>`;
  }
  /** The whole Choices screen: intro, the "Start from a tool" picker, the filter box and the rows grouped by area
   * (unknown areas under General). Re-applies the filter after it is drawn. */
  function html() {
    const u = U();
    const groups = AREAS.map(([a, lab]) => { const rs = CHOICES.filter(c => c.area === a); return rs.length ? `<div class="cho-area" data-cho-area="${a}"><h4>${esc(lab())}</h4>${rs.map(rowHTML).join("")}</div>` : ""; }).join("")
      + (() => { const rs = CHOICES.filter(c => !AREAS.some(([a]) => a === c.area)); return rs.length ? `<div class="cho-area"><h4>${esc(L("settings.cat.general"))}</h4>${rs.map(rowHTML).join("")}</div>` : ""; })();
    const tools = presets();
    const pre = `<div class="cho-pre"><label class="lbl" for="cho-tool">${esc(T("pre", "Start from a tool"))}<select class="ctl" id="cho-tool" data-act-change="cho-tool">${["", ...tools].map(t => `<option value="${esc(t)}" ${u.tool === t ? "selected" : ""}>${esc(t ? TOOLS[t] : "—")}</option>`).join("")}</select></label><button type="button" class="btn sm" data-act="cho-offer" ${u.tool ? "" : "disabled"}>${esc(T("preShow", "Show what would change"))}</button><button type="button" class="btn sm" data-act="pst-open">${esc(L("pst.sec"))}</button></div>`; // the full presets (look, keys, your own): js/settings/presets.js
    setTimeout(filterRows, 0);
    return `<p class="muted cho-intro">${esc(T("intro", "Where the tools disagree, pick your way. These settings are yours: they follow you to your devices, never into a shared space."))}</p>${pre}
      <input class="ctl cho-q" id="cho-q" type="search" value="${esc(u.q)}" placeholder="${esc(T("filter", "Filter choices"))}" aria-label="${esc(T("filter", "Filter choices"))}" autocomplete="off">
      <p class="muted cho-none" hidden>${esc(T("none", "No choice matches."))}</p>${groups}`;
  }
  /** Hide the rows (and empty areas) whose search words do not contain every word typed in the filter box (S.ui.cho.q),
   * and show "No choice matches" when nothing is left. */
  function filterRows() {
    const q = String(U().q || "").trim().toLowerCase(); const words = q.split(/\s+/).filter(Boolean); let any = false;
    document.querySelectorAll(".cho-area").forEach(a => {
      let vis = 0; a.querySelectorAll(".cho-row").forEach(r => { const hit = words.every(w => r.dataset.words.includes(w)); r.hidden = !hit; if (hit) vis++; });
      a.hidden = !vis; if (vis) any = true;
    });
    const n = document.querySelector(".cho-none"); if (n) n.hidden = any;
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "cho-q") { U().q = e.target.value; filterRows(); } });
  /** The value of a changed control: checked for a checkbox, the raw text for number and time fields, else the option's
   * JSON (parsed with SafeJSON limits). */
  const val = el => (el.type === "checkbox" ? el.checked : el.type === "number" || el.type === "time" ? el.value : SafeJSON.or(el.value, undefined, { maxBytes: 4096, maxDepth: 4 }));
  ACT["cho-set"] = el => {
    const id = el.dataset.v; const c = byId(id); if (!c) return;
    set(id, val(el)); window.refreshSettings();
  };
  ACT["cho-reset"] = el => { const id = el.dataset.v; reset(id); window.refreshSettings(); setTimeout(() => { const x = document.getElementById("cho-" + id); if (x) x.focus(); }, 30); };
  ACT["cho-tool"] = el => { U().tool = el.value; window.refreshSettings(); };
  ACT["cho-offer"] = () => { if (U().tool) offer(U().tool); };
  ACT["cho-link"] = el => openSettingsAt(el.dataset.v);
  BUILT.forEach(add);
  /* Features: the optional Lazy groups (a key and a label), each on unless its key says otherwise (or its def() for an unset key) */
  Lazy.list().filter(g => g.key && g.label).forEach(g => add({ id: "F-" + g.id, area: "features", key: g.key, lazy: g.id, label: g.label, help: g.help, get: () => Lazy.on(g.id),
    def: g.def ? !!g.def(S.settings) : true, options: yes(g.tools || [], g.toolsOff || []) }));
  addStyle(`.cho-intro{margin:0 0 8px}.cho-pre{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:0 0 10px}.cho-pre .lbl{flex:1;min-width:180px}
.cho-q{width:100%;max-width:420px;margin:0 0 6px}.cho-area h4{margin:16px 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.cho-row{border-bottom:1px solid var(--line);padding:10px 0;display:flex;flex-direction:column;gap:4px}.cho-row[hidden],.cho-area[hidden]{display:none}
.cho-top{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-start;justify-content:space-between}.cho-l{flex:1 1 240px;min-width:0;font-weight:500}.cho-l .sub{font-weight:400}
.cho-ctl{flex:0 1 auto;max-width:100%}.cho-ctl select{max-width:min(320px,100%)}.cho-num{max-width:140px}.cho-sw{width:20px;height:20px}
.cho-tools{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:2px 14px;font-size:12px;color:var(--muted)}.cho-tools span{color:var(--text)}
.cho-foot{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;align-items:center}.cho-reset{font-size:12px;padding:0;background:none;border:0;color:var(--accent);text-decoration:underline;cursor:pointer}
.cho-offer .stack{max-height:55vh;overflow:auto}.cho-pl .sub b{color:var(--text)}`);
  return Object.freeze({ add, list: () => CHOICES.slice(), get, set, reset, isDefault, shapes, presets, plan, offer, offerKeys, html, tools: () => Object.assign({}, TOOLS), toolsOf: id => toolsOf(byId(id)) });
})();
