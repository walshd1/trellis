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
    "sync.devices": "{count, plural, one {# device} other {# devices}}",
    "sync.conflicts": "{count, plural, =0 {No conflicts} one {# conflict resolved} other {# conflicts resolved}}",
    "sync.result": "Synced: {added} added, {updated} updated, {removed} removed",
    "sync.never": "Not synced yet on this device",
    "density.comfortable": "Comfortable", "density.compact": "Compact", "density.spacious": "Spacious", "density.toast": "List density: {name}",
    "email.imported": "{count, plural, =0 {No new labelled emails} one {Imported # email to the Inbox} other {Imported # emails to the Inbox}}",
    "gcal.events": "{count, plural, one {# event} other {# events}}",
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
