/* Trellis i18n: tiny message catalogue with {name} interpolation and ICU-style plurals.
 *
 *   I18n.t("toast.completed", { title: "Buy milk" })        → "Completed “Buy milk”"
 *   I18n.t("sync.devices", { count: 2 })                    → "2 devices"   (catalogue: "{count, plural, one {# device} other {# devices}}")
 *
 * Catalogues are plain JSON (locales/<lang>.json). The artifact cannot fetch files, so English is also embedded below
 * (locales/en.json is generated from / checked against this object by test/parity.smoke.js — edit both together).
 * Missing keys fall back to English, then to the key itself.
 *
 * HOW OTHER FILES MIGRATE (one file at a time, no big-bang):
 *   1. Pick a stable dotted key: "<area>.<what>", e.g. "drawer.addToMyDay", "flows.clarify.twoMinQ".
 *   2. Add it to EN below AND to locales/en.json with the current English text (use {var} for values, never string concat,
 *      and {count, plural, one {…} other {…}} for counts; "#" inside a plural branch prints the number).
 *   3. Replace the literal with I18n.t("key", { var }). Most code uses `t` as a task variable, so call I18n.t, not a bare t().
 *   4. Files that may load without i18n.js (test harnesses) should guard: typeof I18n !== "undefined" ? I18n.t(k) : "fallback".
 *   5. Escape the result with esc() when inserting into HTML, exactly as for any other string.
 */
"use strict";
const I18n = (() => {
  const EN = {
    "lang.en": "English",
    "lang.more": "More languages coming",
    "nav.inbox": "Inbox", "nav.focus": "Focus", "nav.myday": "My Day", "nav.today": "Today", "nav.upcoming": "Upcoming", "nav.calendar": "Calendar", "nav.important": "Important",
    "nav.gtd": "Getting things done", "nav.next": "Next Actions", "nav.waiting": "Waiting For", "nav.someday": "Someday / Maybe", "nav.reference": "Reference",
    "nav.weeklyReview": "Weekly Review", "nav.dailyReview": "Daily Review", "nav.reviewDue": "due",
    "nav.projects": "Projects", "nav.favourites": "Favourites", "nav.noArea": "No area", "nav.noProjects": "No projects yet", "nav.newArea": "New area", "nav.newProject": "New project",
    "nav.filters": "Filters", "nav.newFilter": "New filter", "nav.more": "More",
    "nav.contexts": "Contexts & Tags", "nav.people": "People", "nav.board": "Board", "nav.history": "History", "nav.progress": "Progress", "nav.trash": "Trash",
    "route.inbox.title": "Inbox", "route.inbox.sub": "Capture everything here, then clarify it one item at a time.",
    "route.focus.title": "Focus", "route.focus.sub": "Today's Focus, what's due, and every action you can do right now.",
    "route.myday.title": "My Day",
    "route.today.title": "Today", "route.today.sub": "Everything due today, plus anything overdue.",
    "route.upcoming.title": "Upcoming", "route.upcoming.sub": "Tasks due in the chosen range.",
    "route.important.title": "Important", "route.important.sub": "Starred tasks from every list.",
    "route.next.title": "Next Actions", "route.next.sub": "Every action you can do now, by where you can do it.",
    "route.waiting.title": "Waiting For", "route.waiting.sub": "Things you've delegated or are expecting from others.",
    "route.someday.title": "Someday / Maybe", "route.someday.sub": "Ideas you're not committing to yet.",
    "route.reference.title": "Reference", "route.reference.sub": "Information worth keeping that needs no action.",
    "route.history.title": "History", "route.trash.title": "Trash", "route.progress.title": "Progress", "route.contexts.title": "Contexts & Tags", "route.people.title": "People",
    "route.board.title": "Board", "route.board.sub": "Every open task by status. Drag cards between columns.", "route.search.title": "Search",
    "shell.synced": "Synced to your account", "shell.openingLists": "Opening your lists…", "shell.local": "Saved in this browser", "shell.device": "Saved on this device", "shell.opening": "Opening…",
    "shell.localBanner": "You're not signed in here, so tasks are saved in this browser only. Open this page signed in to keep them in your account.",
    "toast.undo": "Undo",
    "toast.subtasksMoved": "{count, plural, one {Moved # subtask with it} other {Moved # subtasks with it}}",
    "toast.saveQuota": "Storage is full. Empty the trash or delete old tasks to keep saving.",
    "toast.saveFailed": "Couldn't save a change. Check your connection; it retries on your next edit.",
    "toast.doneNextDue": "Done. Next one is due {when}.", "toast.doneNextStarts": "Done. Next one starts {when}.", "toast.doneNextReady": "Done. Next one is ready.",
    "toast.doneLast": "Done. That was the last one in the series.", "toast.completed": "Completed “{title}”",
    "toast.cancelled": "Task cancelled", "toast.trashed": "Moved to Trash", "toast.restoreProjectFirst": "Restore its project first. Tasks of a trashed project come back with it.",
    "toast.duplicated": "Task duplicated", "toast.skipFixedOnly": "Skipping only works for fixed schedules. Change the repeat to a fixed schedule first.",
    "toast.skippedNextDue": "Skipped. Next one is due {when}.", "toast.skippedNext": "Skipped. Next one is scheduled.", "toast.skippedLast": "Skipped. That was the last one in the series.",
    "toast.seriesCancelled": "Series cancelled. No more repeats will be created.",
    "toast.projectCompleted": "Completed project “{name}”", "toast.projectCancelled": "Cancelled project “{name}”", "toast.unarchiveParent": "Unarchive the parent project first.",
    "toast.projectDuplicated": "Duplicated as “{name}”", "toast.projectTrashed": "Moved “{name}” to Trash", "toast.restoreParent": "Restore its parent project first.",
    "settings.title": "Settings", "settings.sub": "Changes save as you make them.",
    "settings.qa": "Quick add", "settings.prio": "Priorities", "settings.focus": "Focus", "settings.clarify": "Clarify (process inbox)", "settings.life": "Lifecycle",
    "settings.rem": "Reminders", "settings.pomo": "Pomodoro", "settings.cal": "Calendar", "settings.manage": "Contexts, tags and people", "settings.goal": "Daily goal",
    "settings.data": "Data", "settings.import": "Import and export", "settings.integrations": "Integrations (Jira, OpenProject, Omni apps)", "settings.sp": "Time tracking",
    "settings.sync": "Sync", "settings.appearance": "Appearance and language", "settings.ai": "AI assistant", "settings.email": "Email capture", "settings.gcal": "Google Calendar",
    "nav.review": "Review", "nav.close": "Close lists", "nav.addTask": "Add task", "nav.lists": "Lists", "nav.organize": "Organize", "nav.extras": "Extras", "nav.settings": "Settings",
    "tab.capture": "Capture", "tab.more": "More",
    "common.close": "Close", "common.cancel": "Cancel",
    "shell.hideBanner": "Hide this notice",
    "capture.title": "Capture", "capture.add": "Add", "capture.placeholder": "What's on your mind? Quick-add syntax works, e.g. Call Sam @phone #errands +Groceries /due:friday",
    "capture.goesTo": "Goes to: {where}", "capture.newProject": "new project {name}", "capture.many": "{count, plural, one {# task will be added} other {# tasks will be added}}", "capture.syntax": "Quick-add syntax",
    "filters.button": "Filters", "filters.clear": "Clear filters", "filters.triHint": "Click: include, then exclude, then off",
    "filters.contexts": "Contexts", "filters.noContext": "No context", "filters.tags": "Tags", "filters.energy": "Energy I have", "filters.time": "Time I have",
    "filters.project": "Project", "filters.area": "Area", "filters.any": "Any", "filters.noProject": "No project", "filters.noArea": "No area",
    "ltb.view": "View", "ltb.sort": "Sort", "ltb.group": "Group", "ltb.details": "Details", "ltb.density": "Density",
    "sort.default": "Default order", "sort.due": "Due date", "sort.start": "Start date", "sort.review": "Review date", "sort.priority": "Priority", "sort.estimate": "Time estimate", "sort.title": "Title", "sort.created": "Newest first", "sort.completed": "Completion date",
    "group.default": "Default grouping", "group.none": "No groups", "group.context": "By context", "group.area": "By area", "group.project": "By project", "group.tag": "By tag", "group.energy": "By energy", "group.priority": "By priority", "group.completed": "By completion date",
    "focus.only": "Focus only", "focus.timer": "Timer", "focus.timerBusy": "Stop or reset the timer before hiding it.", "focus.dates": "Dates",
    "focus.saved": "Saved filters", "focus.savedAll": "All", "focus.savedName": "Name for the current filters", "focus.savedSave": "Save", "focus.savedNeedName": "Type a name for the filter first.",
    "focus.savedDone": "Saved the filter “{name}”", "focus.savedDelete": "Delete the saved filter {name}", "focus.savedConfirm": "Click again to delete", "focus.savedDeleted": "Deleted the filter “{name}”",
    "focus.habits": "Habits {count}",
    "board.search": "Search the board", "board.filtered": "{count, plural, one {# open task matches} other {# open tasks match}}",
    "alerts.count": "{count, plural, one {# reminder} other {# reminders}}", "alerts.show": "Show", "alerts.hide": "Hide",
    "review.title": "Review", "review.sub": "Get current every day, get clear every week.", "review.daily": "Daily review", "review.weekly": "Weekly review",
    "review.dailyDesc": "Today and calendar, new captures, waiting items, then today's focus.", "review.weeklyDesc": "Inbox, stale items, calendar, waiting, projects and someday, one step at a time.",
    "review.lastDone": "Last done {when}", "review.today": "Done today", "review.never": "Not done yet", "review.due": "Due",
    "review.start": "Start", "review.continue": "Continue", "review.filters": "Status", "review.noNext": "Projects without a next action", "review.stale": "Stale",
    "review.openList": "Open list", "review.needsNext": "Needs a next action", "review.noActivity": "No recent activity", "review.more": "and {count} more", "review.empty": "Nothing here right now.",
    "review.stepOf": "Step {n} of {total}", "review.progress": "Review progress",
    "settings.cats": "Settings categories", "settings.allSettings": "All settings", "settings.empty": "Nothing to set here on this device.",
    "settings.cat.general": "General", "settings.cat.appearance": "Appearance", "settings.cat.quickadd": "Quick add", "settings.cat.focus": "Focus & review", "settings.cat.reminders": "Reminders",
    "settings.cat.time": "Time tracking", "settings.cat.calendar": "Calendar", "settings.cat.sync": "Sync", "settings.cat.integrations": "Integrations", "settings.cat.ai": "AI",
    "settings.cat.data": "Data", "settings.cat.keyboard": "Keyboard", "settings.cat.about": "About",
    "settings.home": "Start page", "settings.homeRoute": "Open this view when Trellis starts",
    "settings.theme": "Theme", "settings.themeLabel": "Colour theme", "settings.themeSystem": "System", "settings.themeLight": "Light", "settings.themeDark": "Dark", "settings.themeSub": "System follows your device. Saved on this device only.",
    "settings.sidebar": "Show in sidebar", "settings.sidebarSub": "Hide views you don't use. Inbox and Projects always stay. Saved on this device only; hidden views still open from search and links.",
    "settings.keys": "Keyboard shortcuts", "settings.keyPreset": "Shortcut preset", "settings.keyStandard": "Standard", "settings.keyVim": "Vim", "settings.keyShow": "Show all shortcuts",
    "settings.about": "About Trellis", "settings.aboutApp": "App", "settings.aboutStorage": "Your tasks", "settings.aboutTasks": "Open and done tasks",
    "settings.aboutText": "A GTD task manager: capture, clarify, organise, review and do. Export a backup any time from Data.", "settings.aboutBackup": "Back up your data",
    "density.condensed": "Condensed",
    "sync.devices": "{count, plural, one {# device} other {# devices}}",
    "sync.conflicts": "{count, plural, =0 {No conflicts} one {# conflict resolved} other {# conflicts resolved}}",
    "sync.result": "Synced: {added} added, {updated} updated, {removed} removed",
    "sync.never": "Not synced yet on this device",
    "density.comfortable": "Comfortable", "density.compact": "Compact", "density.spacious": "Spacious", "density.toast": "List density: {name}",
    "email.imported": "{count, plural, =0 {No new labelled emails} one {Imported # email to the Inbox} other {Imported # emails to the Inbox}}",
    "gcal.events": "{count, plural, one {# event} other {# events}}",
    /* parity pass 2: sync encryption, Trash selection, bulk dates, swipe/row actions, keyboard presets, settings */
    "enc.title": "Encryption", "enc.stateOn": "On", "enc.stateOff": "Off",
    "enc.stateLocked": "Locked", "enc.intro": "Encrypt everything Trellis writes to the sync location with a passphrase only you know. Tasks are encrypted on this device before upload (AES-256-GCM, key derived from the passphrase), so the storage provider can't read them.", "enc.serverNote": "A sync server can't read encrypted data: it stores it as-is, each device merges, and the server's task API, capture, calendar feed and connector search stop working until encryption is off.",
    "enc.passphrase": "Passphrase", "enc.confirm": "Repeat passphrase", "enc.remember": "Remember on this device",
    "enc.rememberWarn": "Keeps the derived key in this browser's storage so you don't have to unlock after reopening. Anyone who can open this browser profile can then read your synced tasks.", "enc.lostWarn": "Write the passphrase down. It can't be recovered: without it the synced copy can't be read again (your tasks on each device stay readable). Use the same passphrase on every device.", "enc.turnOn": "Turn on encryption",
    "enc.lockedText": "Sync data is encrypted. Enter the passphrase to sync on this device. Automatic sync is paused until you do.", "enc.unlock": "Unlock and sync", "enc.onText": "Sync data is encrypted on this device before it leaves. The passphrase isn't stored; only the derived key is kept while this page is open.",
    "enc.lock": "Forget key on this device", "enc.turnOff": "Turn off encryption", "enc.offConfirm": "Confirm: write plain data",
    "enc.ready": "Encryption is on and sync is unlocked.", "enc.locked": "Key forgotten. Enter the passphrase to sync again.", "enc.off": "Encryption is off. The next sync writes plain data.",
    "enc.short": "Use a passphrase of at least 8 characters.", "enc.mismatch": "The two passphrases don't match.", "enc.errNeeds": "The sync data is encrypted. Enter the passphrase under Settings → Sync → Encryption.",
    "enc.errOff": "The sync data is encrypted. Turn on encryption under Settings → Sync and enter the passphrase used on your other devices.", "enc.errWrong": "That passphrase didn't open the sync data. Check it and try again. Nothing was changed.", "enc.errCrypto": "This browser can't encrypt sync data (WebCrypto is unavailable).",
    "bulk.selected": "{count} selected", "bulk.clear": "Clear selection", "bulk.somedaySection": "Someday: {name}",
    "bulk.dates": "Dates", "bulk.due": "Due", "bulk.start": "Start",
    "bulk.review": "Review", "bulk.pickDate": "Pick a date…", "bulk.clearDate": "Clear",
    "bulk.datesSet": "{field} set to {date} on {count, plural, one {# task} other {# tasks}}", "bulk.datesCleared": "{field} cleared on {count, plural, one {# task} other {# tasks}}", "bulk.pickTitle": "Set a date on {count, plural, one {# task} other {# tasks}}",
    "bulk.apply": "Apply", "date.today": "Today", "date.tomorrow": "Tomorrow",
    "date.nextWeek": "In a week", "trash.select": "Select {name}", "trash.selAll": "Select all",
    "trash.selNone": "Clear selection", "trash.restoreSel": "Restore", "trash.deleteSel": "Delete for good",
    "trash.deleteSelConfirm": "Confirm: delete {count} for good", "trash.restoredN": "{count, plural, one {Restored # item} other {Restored # items}}", "trash.deletedN": "{count, plural, one {Deleted # item for good} other {Deleted # items for good}}",
    "keys.statusSet": "Moved to {status}", "keys.noSync": "Choose where to sync in Settings → Sync first.", "row.actions": "Actions for {title}",
    "row.actionsShort": "Actions", "lists.somedayProjects": "Someday projects", "lists.waitingProjects": "Waiting projects",
    "lists.toggleGroup": "Toggle group", "ref.includeArchived": "Include archived projects ({count})", "pomo.expand": "Expand the timer",
    "pomo.collapse": "Collapse the timer to one line", "pomo.linkSetting": "Link the timer to a task", "pomo.linkSettingSub": "Shows the task picker and Mark task done in the timer.",
    "pomo.alertSetting": "Alert when a session ends", "pomo.alertSettingSub": "A chime and a system notification at the end of each session.", "settings.keyEmacs": "Emacs",
    "settings.estimates": "Time estimates", "settings.estimatesSub": "Estimate field, row chips and the estimate quick-add token. Off hides them and ignores the token.", "settings.manageAreas": "Areas and projects",
    "settings.manageSomeday": "Someday sections", "settings.tabSlot": "Fourth tab on phones", "settings.tabSlotSub": "The tab between Capture and More in the phone tab bar. Review is the default.",
    "diag.copy": "Copy diagnostics", "diag.sub": "Copies app version, storage, sync status and recent sync results (no task content) for a bug report.", "diag.copied": "Diagnostics copied",
    "diag.failed": "Couldn't copy the diagnostics.", "sync.history": "Sync history ({count})", "sync.failed": "Failed ({code})",
    "sync.auto": "automatic", "links.restore": "Restore",
    // cross-tool features (js/bench.js, js/templates.js, js/keys.js) and the outline/planned/review/repeat work (js/ui-outline.js)
    "sub.count": "Subtasks: {done} of {total} done", "sub.expand": "Show subtasks", "sub.collapse": "Hide subtasks",
    "sub.untitled": "Untitled", "sub.hideDoneHint": "Hide completed subtasks under their parents (this device)", "sub.hideDone": "Hide done subtasks",
    "sub.cycle": "A task can't be nested under its own subtask.", "sub.indented": "Now a subtask of {title}", "sub.notHere": "Open a list that shows this task to indent it.",
    "sub.noPrev": "There's no task above at the same level to nest it under.", "sub.top": "This task is already at the top level.", "sub.outdentedTo": "Moved up a level, under {title}",
    "sub.outdented": "Now a top-level task", "sub.duplicated": "Duplicated with {count} subtasks", "sub.trashedKept": "Moved to Trash. Its {count} subtasks were kept.",
    "sub.trashKids": "Trash subtasks too", "sub.trashedAll": "Moved the task and {count} subtasks to Trash", "sub.completedKids": "Completed {count} subtasks",
    "sub.openLeft": "{count} subtasks are still open.", "sub.completeKids": "Complete them", "hold.off": "{label} is active again",
    "hold.on": "{label} is on hold. Its tasks leave Next, Focus and Today.", "hold.resumeHint": "On hold: its tasks are hidden from Next, Focus and Today. Click to make it active.", "hold.hint": "Put on hold: hide its tasks from Next, Focus and Today",
    "hold.onLabel": "On hold", "hold.label": "Hold", "planned.hint": "Planned: the day you intend to work on it",
    "planned.chip": "Planned {when}", "review.every1": "every {unit}", "review.everyN": "every {n} {unit}",
    "review.everyField": "Review every", "review.everyN.aria": "Review interval", "review.unit": "Unit",
    "review.default": "Default ({every})", "review.chipHint": "Next review, {every}", "review.next": "Review {when}",
    "review.mark": "Mark reviewed", "review.marked": "Reviewed {name}. Next review {when}.", "review.projectsTitle": "Projects to review",
    "review.projectsSub": "Each project comes back on its own review interval.", "review.projectsNav": "Project review", "review.dueSince": "Due {when}",
    "review.onHold": "On hold", "review.someday": "Someday", "review.open": "{count} open",
    "review.none": "No projects due for review", "review.noneText": "Projects come back here on their review interval. Set it in each project's settings.", "review.comingUp": "Coming up",
    "review.dueCount": "{count} of these projects are due for review.", "repeat.paused": "Repeat paused. Completing this task won't add the next one.", "repeat.resumed": "Repeat resumed",
    "repeat.resumedEnded": "Repeat resumed, but the series has ended.", "repeat.resumedNext": "Repeat resumed. Next one {when}.", "repeat.detachedNext": "Now a one-off task. The series continues {when}.",
    "repeat.detached": "Now a one-off task. The series continues.", "repeat.detachedLast": "Now a one-off task. That was the last occurrence.", "repeat.resume": "Resume repeat",
    "repeat.pausedChip": "Paused", "repeat.pause": "Pause repeat", "repeat.detachHint": "Keep this one as a normal task and move the series to its next date",
    "repeat.detach": "Detach this occurrence", "repeat.pausedHint": "Repeat paused", "sub.indent": "Make subtask of previous",
    "sub.outdent": "Outdent", "repeat.skip": "Skip this occurrence", "settings.outline": "Subtasks & reviews",
    "settings.autoParent": "Complete a parent task when its last open subtask is completed", "settings.hideDoneSub": "Hide done subtasks in lists (this device)", "settings.reviewEvery": "Default project review interval",
    "toast.donePaused": "Completed. The repeat is paused, so no next occurrence was added.", "today.planned": "Planned for today", "drawer.q.label": "Quick dates",
    "drawer.sum.due": "Due {when}", "drawer.sum.planned": "Planned {when}", "drawer.sum.start": "Starts {when}",
    "drawer.sum.review": "Review {when}", "drawer.sum.repeats": "Repeats", "drawer.sum.notes": "Notes",
    "drawer.sum.files": "{count} links/files", "drawer.sum.comments": "{count} comments", "drawer.copyTitle": "Copy title",
    "drawer.copyDetails": "Copy details", "drawer.copyLink": "Copy link", "drawer.editCompleted": "Change when this was completed",
    "drawer.completedAt": "Completed at", "drawer.save": "Save", "drawer.cancel": "Cancel",
    "drawer.archivedCancelled": "Cancelled and archived. It's read-only here.", "drawer.archivedRo": "Archived. It's read-only here.", "drawer.restoreInbox": "Restore to Inbox",
    "drawer.planned": "Planned", "drawer.plannedHint": "The day you plan to work on it. It stays visible and shows in Today; the due date stays the deadline.", "drawer.sec.basic": "Basic",
    "drawer.sec.scheduling": "Scheduling", "drawer.sec.organization": "Organization", "drawer.sec.details": "Details",
    "drawer.doneAt": "Done {when}", "drawer.copied": "Copied", "drawer.copyFailed": "Couldn't copy. Your browser blocked the clipboard.",
    "drawer.md.project": "Project", "drawer.md.start": "Start", "drawer.md.due": "Due",
    "drawer.copiedTitle": "Title copied", "drawer.copiedDetails": "Task details copied", "drawer.copiedLink": "Link copied",
    "drawer.completedChanged": "Completion time changed to {when}", "bench.allDay": "All day", "bench.continues": "Continues",
    "bench.showEvents": "Show calendar events", "bench.calendar": "Calendar", "bench.noEvents": "No events today.",
    "bench.from": "From", "bench.rangeFrom": "Range start", "bench.to": "to",
    "bench.rangeTo": "Range end", "bench.clearRange": "Clear range", "bench.emailNoServer": "Set up a self-hosted Trellis Sync Server first.",
    "bench.emailHow": "Connect a mail service", "bench.emailMailgun": "add a route with the action forward(\"<your URL>\").", "bench.emailPostmark": "paste the URL as the inbound webhook of your inbound stream.",
    "bench.emailCloudflare": "route an address to a worker that POSTs message.raw to the URL with Content-Type message/rfc822.", "bench.emailSendgrid": "use the URL as the destination.", "bench.emailMap": "Each email becomes an Inbox task: the subject is the title, the text body goes into the notes, and the sender is added as a “From:” line. Forwarded and reply prefixes (Fwd:, Re:) are removed. Attachments are ignored.",
    "bench.emailNeeds": "Email to Trellis needs a self-hosted Trellis Sync Server. In the Trellis apps, add it in Settings → Sync (Trellis Sync Server). Without the apps, create the address on the server with POST /v1/email-in (see the server README).", "bench.emailIntro": "Forward emails to your own address and they land in the Inbox. Your server {host} gives you a secret capture URL; an inbound-mail service posts each email to it.", "bench.emailBusy": "Working…",
    "bench.emailCopy": "Copy my capture URL", "bench.emailRevoke": "Turn off", "bench.emailUrl": "Your capture URL (shown once; creating a new one turns the old one off)",
    "bench.emailUrlAria": "Capture URL", "bench.emailCopied": "Copied. Paste it into your mail service.", "bench.emailShown": "Copy the URL from the field below.",
    "bench.emailFail": "Couldn't create the capture URL: {msg}", "bench.emailRevokeConfirm": "Confirm: turn off the address", "bench.emailOff": "The capture URL is off. Emails sent to it are refused.",
    "bench.emailTitle": "Email to Trellis", "bench.accent": "Accent colour", "bench.accentSub": "Saved on this device only.",
    "bench.tint": "Tint the list background", "bench.tintSub": "A light wash of the accent colour behind lists (this device).", "bench.themeTitle": "Colours",
    "bench.iconTitle": "Icon for “{name}”", "bench.iconSub": "Shown in the sidebar and on the page. Pick one or type any emoji.", "bench.iconType": "Type an emoji",
    "bench.iconUse": "Use", "bench.iconRemove": "Remove icon", "bench.iconSet": "Set icon",
    "bench.weekly": "Weekly goal", "bench.thisWeek": "This week", "bench.weekStreak": "Weekly streak",
    "bench.today": "Today", "bench.dayOff": "Day off", "bench.workday": "Counting",
    "bench.weeklyLabel": "Tasks per week", "bench.daysOff": "Days off", "bench.vacMode": "Vacation mode",
    "bench.vacModeSub": "While on, each day counts as a day off, so your streaks are kept.", "bench.vacFrom": "Vacation from", "bench.offNote": "Days off and vacation days pause the daily and weekly streaks: they neither break nor extend them.",
    "bench.blNeedsProject": "Only tasks in a project can go to its backlog.", "bench.blIn": "Moved to the project backlog", "bench.blOut": "Moved out of the backlog",
    "bench.backlog": "Backlog", "bench.blOutBtn": "Move out of backlog", "bench.blInBtn": "Move to backlog",
    "bench.blShow": "Show or hide the backlog", "bench.defProject": "Default project for new tasks", "bench.defNone": "None (Inbox)",
    "bench.defView": "Projects open in", "bench.defLast": "The last view used", "bench.defSub": "Quick add files tasks without a #project in the default project. A project typed in the text still wins.",
    "bench.defTitle": "Defaults", "tpl.span": "dates span {n} days", "tpl.saveTitle": "Save as template",
    "tpl.name": "Template name", "tpl.saveNote": "Dates keep their spacing: when you use the template you pick the day they start from.", "tpl.save": "Save template",
    "tpl.saveTaskSub": "The task with its checklist, subtasks, tags, contexts, estimate, notes and repeat.", "tpl.saveProjectSub": "The project with its sections, tasks, subtasks and dates.", "tpl.saved": "Saved template “{name}”",
    "tpl.saveBtn": "Save as template", "tpl.noProject": "No project (Inbox rules apply)", "tpl.applyTitle": "Use “{name}”",
    "tpl.projectName": "Project name", "tpl.taskTitle": "Task title", "tpl.project": "Project",
    "tpl.anchorDate": "Schedule from", "tpl.anchorDateOpt": "Date (optional)", "tpl.anchorIs": "This date is",
    "tpl.anchorStart": "the first date (start)", "tpl.anchorPlanned": "the planned date", "tpl.anchorDue": "the last deadline (due)",
    "tpl.anchorDueOnly": "the due date", "tpl.anchorNote": "Every date moves by the same number of days, so the gaps between them stay as saved.", "tpl.createProject": "Create project",
    "tpl.createTask": "Create task", "tpl.applied": "Created {what} from “{name}”", "tpl.none": "No template named “{name}”. Open Templates to see yours.",
    "tpl.pageTitle": "Templates", "tpl.pageSub": "Reusable tasks and projects. Save one from a task's details or a project's menu.", "tpl.emptyTitle": "No templates yet",
    "tpl.emptyText": "Open a task and choose Save as template, or use Save as template in a project's menu. Then add copies here, with /template:Name in quick add, or from New project.", "tpl.saveName": "Save", "tpl.kindProject": "Project",
    "tpl.kindTask": "Task", "tpl.use": "Use", "tpl.rename": "Rename",
    "tpl.delete": "Delete", "tpl.confirmDel": "Confirm delete", "tpl.deleted": "Deleted template “{name}”",
    "tpl.pickTitle": "From template", "tpl.noneProject": "No project templates yet. Use Save as template in a project's menu.", "tpl.noneAny": "No templates yet. Open a task and choose Save as template.",
    "tpl.manage": "Manage templates", "tpl.from": "From template…", "settings.keyTodoist": "Todoist",
    "settings.keyThings": "Things", "settings.keySuperprod": "Super Productivity", "settings.keyVikunja": "Vikunja",
  };
  const LOCALES = { en: EN };
  let lang = "en";

  /** Split "a {x, plural, one {..} other {..}} b" into top-level tokens, respecting nested braces. */
  function findClose(s, i) { let depth = 0; for (let j = i; j < s.length; j++) { if (s[j] === "{") depth++; else if (s[j] === "}") { depth--; if (!depth) return j; } } return -1; }
  function pluralBranch(body, n) {
    // body: " one {…} other {…}" possibly with =0 {…}
    const branches = {}; let i = 0;
    while (i < body.length) {
      const m = /\s*(=\d+|zero|one|two|few|many|other)\s*\{/y; m.lastIndex = i; const r = m.exec(body); if (!r) break;
      const open = m.lastIndex - 1; const close = findClose(body, open); if (close < 0) break;
      branches[r[1]] = body.slice(open + 1, close); i = close + 1;
    }
    let cat = "other"; try { cat = new Intl.PluralRules(lang).select(n); } catch (e) { cat = n === 1 ? "one" : "other"; }
    return branches["=" + n] ?? branches[cat] ?? branches.other ?? "";
  }
  function format(str, vars = {}) {
    let out = "", i = 0;
    while (i < str.length) {
      const open = str.indexOf("{", i);
      if (open < 0) { out += str.slice(i); break; }
      out += str.slice(i, open);
      const close = findClose(str, open); if (close < 0) { out += str.slice(open); break; }
      const inner = str.slice(open + 1, close);
      const pm = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
      if (pm) { const n = Number(vars[pm[1]]) || 0; out += format(pluralBranch(pm[2], n), vars).replace(/#/g, String(n)); }
      else { const k = inner.trim(); out += vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : "{" + inner + "}"; }
      i = close + 1;
    }
    return out;
  }
  function t(key, vars) {
    const cat = LOCALES[lang] || EN;
    const s = cat[key] !== undefined ? cat[key] : EN[key] !== undefined ? EN[key] : key;
    return format(s, vars || {});
  }
  function setLanguage(l) { if (LOCALES[l]) lang = l; return lang; }
  function register(l, catalogue) { LOCALES[l] = Object.assign({}, LOCALES[l] || {}, catalogue); }
  const languages = () => Object.keys(LOCALES).map(code => ({ code, name: t("lang." + code) }));
  return { t, format, setLanguage, register, languages, get lang() { return lang; }, EN };
})();
if (typeof module !== "undefined") module.exports = I18n;
