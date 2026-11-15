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
    "capture.title": "Capture", "capture.add": "Add", "capture.placeholder": "What's on your mind? Quick-add syntax works, e.g. Call Sam fri @phone",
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
