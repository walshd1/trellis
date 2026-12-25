/* The Settings page (prefix fl, part of Flows): the category list and the open category's sections (SETTINGS_SECTIONS filed
   by SETTINGS_CATEGORY_OF), the built-in sections (home, theme, keys, about, quick add, priorities, focus, clarify, lifecycle,
   reminders, focus timer, calendar, manage, goal, data, import, sidebar), its targeted redraws (Hooks "body:draw") and redraw
   guards, window.refreshSettings, and the data-do handlers set, set-btn, pomo and gcal-sync.
   Lazy (CONTRACT.md section 5 "Lazy groups"): the "settingspage" group that js/review/flows.js registers (the BODY stub of the
   settings route, settings search, Export / Import settings and those data-do names load it first; prefetched when the
   browser is idle). Moved out of js/review/flows.js to keep Settings-only code out of start-up; it uses the Flows internals.
   Globals: Flows.refreshSettings (what window.refreshSettings runs once this has loaded), Flows.redraws. ACT handlers:
   tab-slot, nav-hide, about-update.
   Registers: BODY settings, Hooks: body:draw, body:guard ×3, AFTER_LAST ×2.
   Stored: layout navHidden, layout tabSlot (layout theme is read).
   Tests: settings-redraw.smoke.js, wave7-ui.smoke.js, g-notes.smoke.js, key-derivation.smoke.js, wave5-data.smoke.js, lazy.smoke.js,
   html-tag.smoke.js (HT-94: the page's markup before and after the html tag). */
"use strict";
(() => {
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  const { DO, U, b, getK, setK, catOf, SETTINGS_CATS, isSettingsRoute, refreshPage, liveTasks, plural, steps, rvCtxSw } = Flows;
  /** The settings keys DO set / set-btn may write: the keys of the controls this page draws (each helper below declares
   * its key) and of the few drawn elsewhere (Quick add syntax, Clarify, js/settings/date-display.js, the review overview switch). A control naming any
   * other key changes nothing. */
  const KEYS = new Set(["quickAddMode", "clarifyMode", "timeFormat", "showTaskAge", "reviewContexts", ...["twoMin", "projectEarly", "contexts", "schedule", "reference"].map(k => "clarifySteps." + k)]);
  const decl = f => (k, ...a) => { KEYS.add(k); return f(k, ...a); };
  const swc = decl(Flows.swc);
  /** A Settings select for dotted key k, its options [[value, label]], typed str / num / bool. */
  const selc = decl((k, label, opts, type = "str", def) => { const cur = getK(k, def); return String(html`<label>${raw(I7h(label))}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="${type}">${opts.map(([v, l]) => html`<option value="${v}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${I7s(l)}</option>`)}</select></label>`); });
  /** A Settings number field for dotted key k, between min and max. */
  const numc = decl((k, label, min, max, def) => String(html`<label>${raw(I7h(label))}<input class="ctl" type="number" min="${min}" max="${max}" value="${getK(k, def) ?? ""}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="max-width:140px"></label>`));
  /** A Settings time field for dotted key k (empty means none). */
  const timec = decl((k, label) => String(html`<label>${raw(I7h(label))}<input class="ctl" type="time" value="${getK(k, "") || ""}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="strnull" style="max-width:160px"></label>`));
  /** A Settings section: its id, its title (text) and its body (markup). */
  const secBox = (id, title, body) => String(html`<section class="fl-sec st-sec" data-sec="${id}"><h3>${title}</h3><div class="stack">${raw(body)}</div></section>`);
  const CAT_ALIAS = { import: "data", export: "data", backup: "data" }; // #settings/import etc. (js/io/import-ui.js) open Data
  /** The Settings category the route names (#settings/<cat>, with the import / export / backup aliases), or null for the
   * category list. */
  const routeCat = () => { const c0 = String(S.route || "").split("/")[1]; const c = CAT_ALIAS[c0] || c0; return SETTINGS_CATS.some(x => x[0] === c) ? c : null; };
  const QA_EX = {
    trellis: "Call Ana fri 3pm @phone +work #Launch p2",
    mindwtr: "Call Ana @phone #work +Launch /due:friday /priority:high",
    vikunja: "Call Ana friday at 15:00 *work +Launch !3",
    todoist: "Call Ana friday 3pm @work #Launch p2",
    ticktick: "Call Ana friday 3pm-4pm #work ~Launch !high", // js/tasks/quick-add-hints.js
    superprod: "Call Ana @friday 15:00 #work +Launch p2 30m",
  };
  const qaEx = m => (typeof W9A !== "undefined" && W9A.qaExample ? W9A.qaExample(QA_EX[m]) : QA_EX[m]); // localised example title (js/i18n/leftovers.js)
  /** A file picker button that runs data-do=doName on change (accept, multiple). */
  const fileBtn = (doName, label, accept, multi) => `<label class="btn" style="cursor:pointer">${ic("note")}${label}<input type="file" hidden accept="${accept}" ${multi ? "multiple" : ""} data-act-change="fl-change" data-do="${doName}"></label>`;
  /** HTML of the settings sections in one category (all categories when `only` is empty), in display order. */
  function settingsSections(only) {
    const st = S.settings; const o = () => false; const want = id => !only || catOf(id) === only;
    const parts = secParts = []; // each section drawn, [id, html] in order (the targeted redraw compares them)
    const sec = (id, title, body) => { if (!want(id)) return ""; const x = secBox(id, title, body); parts.push([id, x]); return x; };
    let h = "";
    const mode = st.quickAddMode || "mindwtr";
    const exChips = m => { if (typeof QuickAdd === "undefined") return ""; try { const p = QuickAdd.parse(qaEx(m), Object.assign(qaOpts(), { mode: m })); return `<span class="qa-preview" style="display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:6px">${previewChips(p)}</span>`; } catch (e) { return ""; } };
    const pomo = st.pomo || {}; const preset = pomo.preset || `${pomo.work || 25}/${pomo.brk || 5}`;
    const examples = liveTasks().filter(t => (t.tags || []).includes("example")).length;
    const homeOpts = [["focus", L("nav.focus")], ["inbox", L("nav.inbox")], ["next", L("nav.next")], ["myday", L("nav.myday")], ["today", L("nav.today")], ["calendar", L("nav.calendar")]];
    if (want("home")) h += sec("home", LX("settings.home", "Start page"), `<div class="fl-grid">${selc("homeRoute", LX("settings.homeRoute", "Open this view when Trellis starts"), homeOpts.concat(homeOpts.some(x => x[0] === st.homeRoute) || !st.homeRoute ? [] : [[st.homeRoute, (routeMeta(st.homeRoute) || {}).title || st.homeRoute]]), "str", "focus")}</div>`);
    if (want("look")) h += sec("look", LX("settings.theme", "Theme"), themeHTML());
    if (want("keys")) h += sec("keys", L("settings.keys"), html`<div class="fl-grid">${raw(selc("keyPreset", LX("settings.keyPreset", "Shortcut preset"), [["standard", L("settings.keyStandard")], ["vim", LX("settings.keyVim", "Vim")], ["emacs", LX("settings.keyEmacs", "Emacs")]].concat(typeof KEY_PRESET_LABELS !== "undefined" ? KEY_PRESET_IDS.filter(k => !["standard", "vim", "emacs"].includes(k)).map(k => [k, KEY_PRESET_LABELS[k] || k]) : []), "str", "standard"))}</div><div><button type="button" class="btn" data-act="help">${icH("list")}${LX("settings.keyShow", "Show all shortcuts")}</button></div>`);
    if (want("about")) h += sec("about", LX("settings.about", "About Trellis"), aboutHTML());
    h += sec("qa", LX("settings.qa", "Quick add"), html`<div class="fl-field">Syntax style${["mindwtr", "trellis", "vikunja", "todoist", "ticktick", "superprod"].map(m => html`<label class="switch" style="margin-top:4px"><input type="radio" name="flQaMode" value="${m}" ${mode === m ? "checked" : ""} data-act-change="fl-change" data-do="set" data-k="quickAddMode" data-type="str"><span>${m === "superprod" ? "Super Productivity" : m[0].toUpperCase() + m.slice(1)}<div class="fl-ex">${qaEx(m)}</div>${mode === m ? raw(exChips(m)) : ""}</span></label>`)}</div>
      ${raw(swc("detectDates", "Detect natural dates", "Words like “tomorrow” or “next fri 3pm” set the date.", true))}
      ${raw(swc("cleanDates", "Clean up date text", "Remove recognised date words from the title.", true))}
      ${raw(timec("defaultDueTime", "Default due time (leave empty for date-only)"))}`, o("qa"));
    h += sec("prio", LX("settings.prio", "Priorities"), `${swc("priorities", "Show priorities", "Priority flags on tasks and in sorting.", true)}${swc("estimates", esc(LX("settings.estimates", "Time estimates")), esc(LX("settings.estimatesSub", "Estimate field, row chips and the estimate quick-add token. Off hides them and ignores the token.")), true)}
      <div class="fl-grid">${selc("priorityStyle", "Style", [["todoist", "Todoist (P1–P4)"], ["mindwtr", "Mindwtr (Low–Urgent)"], ["vikunja", "Vikunja (1–5)"], ["custom", LX("settings.prioCustom", "Your own levels")]])}
      ${selc("minPriorityBadge", "Show the badge from", [[1, "Low and up"], [2, "Medium and up"], [3, "High and up"], [4, "Urgent and up"]], "num", 1)}</div>${st.priorityStyle === "custom" ? prioNamesHTML() : ""}`, o("prio"));
    h += sec("focus", L("settings.focus"), `<div class="fl-grid">${numc("focusLimit", "Today's Focus limit", 1, 20, 5)}</div>
      ${swc("includeStartingToday", "Include tasks starting today in Today", "", true)}
      ${swc("includeFocusStep", "Include the Focus step in Daily Review", "", true)}${rvCtxSw()}`, o("focus"));
    const cs = steps();
    h += sec("clarify", LX("settings.clarify", "Clarify (process inbox)"), `<div class="fl-field">Mode<span class="seg">${[["guided", "Guided"], ["quick", "Quick"]].map(([v, l]) => `<button type="button" class="${(st.clarifyMode || "guided") === v ? "on" : ""}" data-act="fl" data-do="set-btn" data-k="clarifyMode" data-v="${v}">${l}</button>`).join("")}</span><div class="sub" style="margin-top:4px">Guided walks through each GTD question; Quick shows one compact screen.</div></div>
      ${[["twoMin", "Show the 2-minute question"], ["projectEarly", "Ask “More than one step?” early"], ["contexts", "Pick contexts and tags"], ["schedule", "Offer scheduling (start later, due dates)"], ["reference", "Offer Reference"]].map(([k, l]) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="clarifySteps.${k}" data-type="bool" ${cs[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}`, o("clarify"));
    h += sec("life", LX("settings.life", "Lifecycle"), `<div class="fl-grid">${selc("autoArchiveDays", "Archive done tasks after", [["", "Never"], [1, "1 day"], [3, "3 days"], [7, "7 days"], [14, "14 days"], [30, "30 days"]], "numnull", 7)}
      ${numc("trashDays", "Keep trash for (days)", 1, 365, 90)}
      ${selc("archiveRetentionDays", "Delete archived tasks after", [["", "Never"], [30, "30 days"], [90, "90 days"], [180, "180 days"], [365, "1 year"]], "numnull", null)}</div>`, o("life"));
    const dg = st.digests || {};
    h += sec("rem", LX("settings.rem", "Reminders"), `${swc("remindAtStart", "Remind at a timed start", "", true)}${swc("remindAtDue", "Remind at a timed due date", "", true)}${swc("remindAtPlanned", "Remind at a timed planned date", "", false)}${swc("sound", "Play a chime", "", true)}
      ${swc("gcal", "Add reminders to Google Calendar", "New and changed reminders create calendar events.", false)}
      ${st.gcal && typeof gcalSyncAll === "function" ? `<div>${b("gcal-sync", "Sync existing reminders", { cls: "sm", icon: "cal" })}</div>` : ""}
      <div class="fl-grid">${timec("digests.morning", "Morning briefing")}${timec("digests.evening", "Evening review")}
      ${selc("digests.weeklyDay", "Weekly review reminder", [["", "Off"], [0, "Sunday"], [1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"]], "str", dg.weeklyDay ?? "")}
      ${dg.weeklyDay !== "" && dg.weeklyDay != null ? timec("digests.weeklyTime", "Weekly reminder time") : ""}</div>`, o("rem"));
    h += sec("pomo", LX("settings.pomo", "Pomodoro"), `${swc("pomo.enabled", "Enable the focus timer", "", true)}${swc("pomo.link", LX("pomo.linkSetting", "Link the timer to a task"), LX("pomo.linkSettingSub", "Shows the task picker and Mark task done in the timer."), true)}${swc("pomo.alert", LX("pomo.alertSetting", "Alert when a session ends"), LX("pomo.alertSettingSub", "A chime and a system notification at the end of each session."), true)}
      <div class="fl-field">Work / break minutes<span class="seg">${["15/3", "25/5", "50/10", "custom"].map(v => `<button type="button" class="${preset === v ? "on" : ""}" data-act="fl" data-do="pomo" data-v="${v}">${v === "custom" ? "Custom" : v.replace("/", " / ")}</button>`).join("")}</span></div>
      ${preset === "custom" ? `<div class="fl-grid">${numc("pomo.custom.work", "Work minutes", 5, 180, 45)}${numc("pomo.custom.brk", "Break minutes", 1, 60, 10)}</div>` : ""}`, o("pomo"));
    h += sec("cal", L("settings.cal"), `${swc("showFutureRecurrence", "Show future occurrences of repeating tasks", "", true)}
      <div class="fl-grid">${selc("weekStart", "Week starts on", [[1, "Monday"], [0, "Sunday"], [6, "Saturday"]], "num", 1)}</div>`, o("cal"));
    h += sec("manage", LX("settings.manage", "Contexts, tags and people"), html`<p class="muted" style="margin:0">Rename, merge, colour and delete them on their own pages.</p><div class="fl-inline"><button type="button" class="btn" data-act="nav" data-route="contexts">${icH("at")}Contexts &amp; tags</button><button type="button" class="btn" data-act="nav" data-route="people">${icH("people")}People</button><button type="button" class="btn" data-act="nav" data-route="projects">${icH("area")}${LX("settings.manageAreas", "Areas and projects")}</button><button type="button" class="btn" data-act="nav" data-route="someday">${icH("someday")}${LX("settings.manageSomeday", "Someday sections")}</button></div>`, o("manage"));
    h += sec("goal", LX("settings.goal", "Daily goal"), `<div class="fl-grid">${numc("dailyGoal", "Tasks completed per day", 1, 100, 5)}</div>`, o("goal"));
    h += sec("data", LX("settings.data", "Data"), `<div class="fl-inline">${b("export-json", "Export backup (JSON)", { icon: "archive" })}${fileBtn("restore-file", "Restore from backup", ".json,application/json")}</div>
      <p class="muted" style="margin:0;font-size:12px">Restore checks the file first, then lets you replace your data or merge it in. You can undo right after.</p>
      ${examples ? `<div>${U().confirm === "rm-examples" ? b("rm-examples", `Confirm: remove ${plural(examples, "example task")}`, { cls: "danger", icon: "trash" }) : b("rm-examples", "Remove example tasks", { icon: "trash" })}</div>` : `<div>${b("load-examples", "Load example tasks", { icon: "plus" })}</div>`}`, o("data"));
    h += sec("import", LX("settings.import", "Import and export"), `<p class="muted" style="margin:0;font-size:12px">Every import shows a preview with counts and warnings first, and can be undone afterwards.</p>
      <div class="fl-inline">${fileBtn("imp-todoist", "Todoist CSV or ZIP", ".csv,.zip,text/csv,application/zip", true)}${fileBtn("imp-ticktick", "TickTick CSV or ZIP", ".csv,.zip,text/csv,application/zip")}${fileBtn("imp-mindwtr", "Mindwtr CSV", ".csv,text/csv")}${fileBtn("imp-generic", "Other CSV…", ".csv,.tsv,.txt,text/csv")}${fileBtn("imp-dgt", "DGT GTD (JSON or ZIP)", ".json,.zip,application/json,application/zip")}</div>
      <p class="muted" style="margin:0;font-size:12px">Todoist: choose a backup ZIP, or one or more “Export as CSV” files (one per project). ZIP backups from TickTick and DGT GTD work too; they are unpacked on this device.</p>
      <div>${b("export-mwcsv", "Export Mindwtr CSV", { icon: "table" })}</div>`, o("import"));
    if (typeof Integrations !== "undefined" && Integrations.settingsHTML) h += sec("integrations", LX("settings.integrations", "Integrations (Jira, OpenProject, Omni apps)"), Integrations.settingsHTML(), o("integrations"));
    if (typeof spSettingsHTML === "function") h += sec("sp", L("settings.sp"), spSettingsHTML(), o("sp"));
    if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.forEach(x => { if (!want(x.id)) return; try { if (!lazyShown(x)) return; } catch (e) { return; } /* its group's start-up script has not run yet: shown on the next draw */ try { h += sec(x.id, x.title(), x.html()); } catch (e) { console.error(e); } });
    if (want("sidebar")) h += sec("sidebar", LX("settings.sidebar", "Show in sidebar"), sidebarHTML());
    return h;
  }
  /** Settings → Theme (System / Light / Dark) as a radio group. */
  function themeHTML() {
    const cur = lpGet("theme", "system");
    return String(html`<div class="fl-field">${L("settings.themeLabel")}<span class="seg theme-seg" role="radiogroup" aria-label="${L("settings.themeLabel")}">${[["system", L("settings.themeSystem")], ["light", L("settings.themeLight")], ["dark", L("settings.themeDark")]].map(([v, l]) => html`<button type="button" role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-act="set-theme" data-v="${v}">${l}</button>`)}</span><div class="sub" style="margin-top:4px">${LX("settings.themeSub", "System follows your device. Saved on this device only.")}</div></div><div class="fl-field">${LX("wkx.icons", "Icon weight")}<span class="seg" role="radiogroup" aria-label="${LX("wkx.icons", "Icon weight")}">${[["1.3", LX("wkx.iconThin", "Thin")], ["", LX("wkx.iconRegular", "Regular")], ["2.4", LX("wkx.iconThick", "Thick")]].map(([v, l]) => html`<button type="button" role="radio" aria-checked="${lpGet("isw", "") === v}" class="${lpGet("isw", "") === v ? "on" : ""}" data-act="set-icons" data-v="${v}">${l}</button>`)}</span></div>${raw(typeof paletteHTML === "function" ? paletteHTML() : "")}`);
  }
  // icon weight (docs/benchmarks/GAPS-XWIKI.md row 28): the stroke width of every icon, kept on this device; applyTheme
  // (js/core/ui-layout.js) sets it at start. Tests: test/wiki-tools.smoke.js WKT-25
  ACT["set-icons"] = el => { const v = ["1.3", "2.4"].includes(el.dataset.v) ? el.dataset.v : null; lpSet("isw", v); applyTheme(); refreshSettings(); };
  /** Settings → Sidebar: a switch per sidebar entry to show or hide it (navCatalog / navHidden). */
  function sidebarHTML() {
    if (typeof navCatalog !== "function") return "";
    const cat = navCatalog(); const hid = navHidden();
    const keys = [...cat.groups.top, ...cat.groups.lists, ...(cat.groups.smart || []), ...cat.groups.organize, ...(cat.groups.work || []), ...cat.groups.extras].filter(k => cat.items[k] && !cat.items[k].fixed);
    const slot = lpGet("tabSlot", "review");
    const slotKeys = Object.keys(cat.items).filter(k => !["inbox", "focus"].includes(k));
    const slotHTML = html`<label class="fl-field">${LX("settings.tabSlot", "Fourth tab on phones")}<select class="ctl" data-act-change="tab-slot" style="max-width:240px">${slotKeys.map(k => html`<option value="${k}" ${slot === k ? "selected" : ""}>${cat.items[k].label}</option>`)}</select><span class="sub">${LX("settings.tabSlotSub", "The tab between Capture and More in the phone tab bar. Review is the default.")}</span></label>`;
    return String(html`${slotHTML}<p class="muted" style="margin:0;font-size:12px">${LX("settings.sidebarSub", "Hide views you don't use. Inbox and Projects always stay. Saved on this device only; hidden views still open from search and links.")}</p><div class="st-check">${keys.map(k => html`<label class="switch"><input type="checkbox" data-act-change="nav-hide" data-v="${k}" ${hid.includes(k) ? "" : "checked"}><span>${cat.items[k].label}</span></label>`)}</div>${raw(typeof smartNavSettingsHTML === "function" ? smartNavSettingsHTML(cat) : "")}`);
  }
  /** The editor of the "custom" priority style: how many levels (2 to 5) and each level's name (settings.prioNames, read by core.js prioNames). */
  const prioNamesHTML = () => { const n = prioNames(); return String(html`<div class="fl-grid fl-prio-names"><label>${LX("settings.prioLevels", "Number of levels")}<select class="ctl" data-act-change="prio-levels">${[2, 3, 4, 5].map(k => html`<option value="${k}" ${n.length - 1 === k ? "selected" : ""}>${k}</option>`)}</select></label>
    ${n.slice(1).map((l, i) => html`<label>${LX("settings.prioLevel", "Level {n} (lowest first)", { n: i + 1 })}<input class="ctl" data-act-change="prio-name" data-v="${i + 1}" value="${l}" maxlength="24"></label>`)}</div>`); };
  const savePrioNames = n => { setSetting("prioNames", n); refreshSettings(); renderBody(); };
  ACT["prio-levels"] = el => { const k = Math.min(5, Math.max(2, +el.value || 5)), n = prioNames(); savePrioNames(PRIO_NAMES.slice(0, k + 1).map((d, i) => (i && n[i]) || d)); };
  ACT["prio-name"] = el => { const i = +el.dataset.v, n = prioNames().slice(), v = el.value.trim().slice(0, 24); if (i > 0 && i < n.length && v) { n[i] = v; savePrioNames(n); } };
  ACT["tab-slot"] = el => { lpSet("tabSlot", el.value === "review" ? null : el.value); if (typeof renderTabbar === "function") renderTabbar(); };
  /** Settings → Sidebar: show or hide one sidebar entry (layout pref navHidden) and redraw the sidebar. */
  ACT["nav-hide"] = el => { const k = el.dataset.v; const hid = navHidden().filter(x => x !== k); if (!el.checked) hid.push(k); lpSet("navHidden", hid.length ? hid : null); renderSide(); };
  /** Settings → About: the version (and a check for a newer release), where the data is kept, the task count, keyboard shortcuts, diagnostics to copy, backup and report links. */
  function aboutHTML() {
    const b = window.TRELLIS_BUILD || {};
    const store = S.mode === "db" ? L("shell.synced") : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
    const ver = b.version || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "");
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; const native = !!(P && P.env && P.env().app);
    const up = U().update;
    const upd = native ? html`<button type="button" class="btn" data-act="about-update" ${up === "busy" ? "disabled" : ""}>${icH("review")}${LX("settings.aboutCheck", "Check for updates")}</button>`
      : html`<a class="btn" href="${RELEASES_URL}" target="_blank" rel="noopener">${icH("review")}${LX("settings.aboutReleases", "Releases and updates")}</a>`;
    const upMsg = up && up !== "busy" ? html`<p class="muted about-upd" role="status" style="margin:0;font-size:13px">${up.error ? LX("settings.aboutCheckFail", "Couldn't check for updates: {msg}", { msg: up.error }) : up.newer ? html`${LX("settings.aboutNewer", "Version {v} is available.", { v: up.latest })} <a href="${up.url || RELEASES_URL}" target="_blank" rel="noopener">${LX("settings.aboutGet", "Get it")}</a>` : LX("settings.aboutLatest", "You have the latest version ({v}).", { v: ver })}</p>` : "";
    return String(html`<div class="px-kv"><span>${LX("settings.aboutApp", "App")}</span><b>Trellis Tasks</b><span>${LX("settings.aboutVersion", "Version")}</span><b class="mono about-ver">${ver || "unknown"}</b><span>${LX("settings.aboutStorage", "Your tasks")}</span><b>${store}</b><span>${LX("settings.aboutTasks", "Open and done tasks")}</span><b>${all().length}</b></div>
      <p class="muted" style="margin:0;font-size:13px">${LX("settings.aboutText", "A GTD task manager: capture, clarify, organise, review and do. Export a backup any time from Data.")}</p><div class="fl-inline"><button type="button" class="btn" data-act="help">${icH("list")}${LX("settings.keyShow", "Show all shortcuts")}</button>${ACT["px-diag"] ? html`<button type="button" class="btn" data-act="px-diag" title="${LX("dgr.btnSub", "Shows a report for a bug report first: app version, settings, sync status, storage and recent errors, without task text, names or secrets. Nothing is sent.")}">${icH("copy")}${LX("dgr.copy", "Copy diagnostic report")}</button><button type="button" class="btn" data-act="px-diag-save">${icH("archive")}${LX("dgr.save", "Save as file")}</button>` : ""}<button type="button" class="btn" data-act="nav" data-route="settings/data">${icH("archive")}${LX("settings.aboutBackup", "Back up your data")}</button></div>
      <div class="fl-inline"><a class="btn about-issue" href="${ISSUES_URL}" target="_blank" rel="noopener">${icH("note")}${LX("settings.aboutReport", "Report a problem")}</a>${upd}</div>${upMsg}`);
  }
  const ISSUES_URL = "https://github.com/walshd1/trellis/issues", RELEASES_URL = "https://github.com/walshd1/trellis/releases";
  /** Settings → About's Check for updates (desktop and mobile apps): shows busy, then the result or the error. */
  ACT["about-update"] = async () => {
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; if (!P || !P.checkForUpdates) return;
    U().update = "busy"; refreshPage();
    try { U().update = await P.checkForUpdates(); } catch (e) { U().update = { error: (e && e.message) || String(e) }; }
    refreshPage();
  };
  /** The Settings page: the category list and the open category's sections (SETTINGS_SECTIONS filed under it by SETTINGS_CATEGORY_OF). */
  function settingsPage() {
    const cat = routeCat(); const shown = cat || "general";
    const label = c => L("settings.cat." + c);
    const nav = SETTINGS_CATS.filter(([c]) => c !== "ai" || aiOn()).map(([c, icon]) => /* AI: hidden while Features → AI is off */ html`<button type="button" class="nav ${cat ? (c === cat ? "on" : "") : (c === "general" ? "on desk-on" : "")}" data-act="nav" data-route="settings/${c}" ${c === shown ? html`aria-current="page"` : ""}>${icH(icon)}<span class="t">${label(c)}</span></button>`);
    const secs = settingsSections(shown), parts = secParts;
    const frame = x => String(html`<div class="st-page ${cat ? "has-cat" : ""}"><nav class="st-cats" aria-label="${LX("settings.cats", "Settings categories")}">${nav}</nav>
      <div class="st-pane" data-cat="${shown}" ${shown === "sync" ? html`data-flm="settings"` : ""}><button type="button" class="btn sm st-back" data-act="nav" data-route="settings">${icH("back")}${LX("settings.allSettings", "All settings")}</button><h2>${label(shown)}</h2>${x ? raw(x) : html`<p class="muted">${LX("settings.empty", "Nothing to set here on this device.")}</p>`}</div></div>`);
    const page = frame(secs);
    // the page without its sections: two draws with the same frame and section ids differ only in their sections' HTML
    built = { page, frame: parts.length && parts.map(x => x[1]).join("") === secs ? frame("\u0001") : null, parts };
    return page;
  }
  BODY.settings = () => settingsPage();
  /* Targeted redraws (CONTRACT.md section 5, window.refreshSettings): a redraw of the Settings page it already shows replaces
     only the sections whose HTML changed since they were drawn, and leaves the others' nodes alone, so their focus, caret,
     typed text, open pickers and file inputs survive for free. Lazy sections arriving and server answers used to redraw the
     whole page each time (about ten full redraws of Settings → Sync on opening it). The whole page is drawn again when the
     route, the frame (category list, heading, the banner before it) or the list of section ids changes, or when the page on
     screen is no longer the one drawn last (another page was shown, or something replaced it). */
  let secParts = [], built = null, onScreen = null, holdSec = null; // built: the last settingsPage(); onScreen: what #viewBody shows
  const redraws = { full: 0, sections: 0, kept: 0 }; // counted for tests and measurements (Flows.redraws)
  /** The section nodes of the drawn page, in order (null if they do not match the parts drawn). */
  const secNodes = (root, n) => { const pane = root && root.querySelector(".st-pane"); const l = pane ? [...pane.children].filter(el => el.matches("section[data-sec]")) : []; return l.length === n ? l : null; };
  /** Whether control c shows something other than what its HTML drew (a value, tick or choice the user changed). A file
      input never counts (a kept one is the point, restoreFileInputs below). */
  const changed = c => {
    if (c.tagName === "SELECT") { const o = [...c.options]; if (c.multiple) return o.some(x => x.selected !== x.defaultSelected); const d = o.findIndex(x => x.defaultSelected); return c.selectedIndex !== (d < 0 ? (o.length ? 0 : -1) : d); }
    if (c.type === "checkbox" || c.type === "radio") return c.checked !== c.defaultChecked;
    return c.type !== "file" && c.value !== c.defaultValue;
  };
  /** Whether a section has a control the user changed that is not in the form being typed into: a full redraw put such a
      control back to its drawn state (a choice its handler refused, like Settings → Sync's destination after Cancel,
      w13-wave-e W13E-05), so the section is drawn again even when its HTML is the same. */
  const dirtyIn = sec => [...sec.querySelectorAll("input, select, textarea")].some(c => c !== typedIn && !(typedIn && typedIn.form && c.form === typedIn.form) && changed(c));
  Hooks.on("body:draw", d => {
    const was = onScreen; onScreen = null;
    const b = built; if (!d.meta || d.meta.kind !== "settings" || !b || !b.frame || !d.html.endsWith(b.page)) return;
    const vb = d.vb, now = { route: S.route, head: d.html.slice(0, d.html.length - b.page.length), frame: b.frame, ids: b.parts.map(x => x[0]).join("\n"), html: b.parts.map(x => x[1]) };
    const same = was && was.route === now.route && was.head === now.head && was.frame === now.frame && was.ids === now.ids && was.root.parentNode === vb && was.nodes.every(el => el.parentNode && el.parentNode.parentNode === was.root);
    if (!same) {
      if (holdSec) { onScreen = was; bodyDeferred = true; return false; } // a full redraw would replace the field being typed into: wait
      vb.innerHTML = d.html; redraws.full++;
      const root = vb.querySelector(":scope > .st-page"), nodes = secNodes(root, now.html.length);
      if (nodes) onScreen = Object.assign(now, { root, nodes });
      return false;
    }
    now.root = was.root; now.nodes = was.nodes.slice();
    now.html.forEach((h, i) => {
      const old = was.nodes[i];
      if (h === was.html[i] && !dirtyIn(old)) { redraws.kept++; return; }
      // the section being typed into keeps its old HTML (and is drawn by the next render, bodyDeferred)
      if (holdSec && old.contains(holdSec)) { now.html[i] = was.html[i]; bodyDeferred = true; return; }
      const t = document.createElement("template"); t.innerHTML = h; const el = t.content.firstElementChild;
      if (!el || t.content.childNodes.length !== 1) { now.html[i] = null; return; } // never expected (secBox draws one element); a later draw replaces it
      old.replaceWith(el); now.nodes[i] = el; redraws.sections++;
    });
    onScreen = now;
    return false;
  });
  /* Async redraws of Settings wait while a field is being typed into, a choice in a form is not submitted yet, or a file
     picker is open (CONTRACT.md section 5, window.refreshSettings). */
  let typedIn = null, picked = null, picking = null, heldOn = "";
  const pickable = t => t && t.closest && t.closest("#viewBody") && (t.tagName === "SELECT" || /^(checkbox|radio|file)$/.test(t.type));
  const onCap = (n, f) => document.addEventListener(n, f, true);
  onCap("input", e => { const t = e.target; typedIn = t && t.closest && t.closest("#viewBody") ? t : null; });
  // a text field of an unsubmitted form keeps the mark when focus leaves it (its change event): a redraw between the
  // e-mail field and the passphrase field wiped the address typed first (test/settings-redraw.smoke.js RD-13; test/accounts.smoke.js PAS-07 on WebKit)
  onCap("change", e => { const t = e.target; typedIn = t && t.form && t.form.dataset.form && isText(t) && t.closest("#viewBody") ? t : null; if (t === picking) picking = null; if (pickable(t) && !t.dataset.actChange && t.closest("form[data-form]")) { picked = t.closest("form"); heldOn = S.route; } });
  ["submit", "reset"].forEach(n => onCap(n, e => { if (n === "submit") typedIn = null; if (e.target === picked) picked = null; }));
  onCap("click", e => { const t = e.target; if (pickable(t) && t.type === "file") { picking = t; heldOn = S.route; } });
  onCap("cancel", e => { if (e.target === picking) picking = null; });
  /** Whether the user is still typing into a Settings field (input since its last change, focus in it or its form): refreshSettings waits then. */
  const midEdit = () => { const ae = document.activeElement; return !!(typedIn && ae && typedIn.isConnected && (ae === typedIn || (ae.form && ae.form === typedIn.form)) && typingIn($("#viewBody"))); };
  /** Whether the event being handled now is the user's own (a click, key, input …), not a script's load. */
  // eventPhase NONE: the event has finished; WebKit still reports it as window.event to a promise callback that runs after it
  // (a keystroke's, or a script's load), which is not the user's own action (l-crypto LCS-02: a half-typed passphrase was lost)
  const byUser = () => { const e = window.event; return !!(e && e.eventPhase !== 0 && /^(click|dbl|submit|reset|input|change|key|pointer|mouse|touch|drop|paste|cut|hash|pop)/.test(e.type)); }; // not a script's load
  const held = () => !byUser() && isSettingsRoute() && S.route === heldOn && ((picked && picked.isConnected) || (picking && picking.isConnected));
  Hooks.on("body:guard", () => { if (!held()) return; bodyDeferred = true; return false; });
  /* A redraw keeps the Settings page's empty file inputs (FULL-MINDWTR round-11 observation 5; test/g-notes.smoke.js GN-01):
     lazy sections redraw the page as they arrive, and a file given to an input that a redraw had replaced (a picker opened
     before it, a dropped file) went nowhere. The old node takes the place of the new one with the same key, with the new
     attributes, so the pick still reaches its change handler (main.js data-act-change). */
  let keepFiles = null;
  const fileKey = el => ["data-act-change", "data-do", "data-v", "id", "name"].map(n => el.getAttribute(n) || "").join("|");
  Hooks.on("body:guard", () => { const vb = $("#viewBody"); keepFiles = isSettingsRoute() && vb ? { route: S.route, list: [...vb.querySelectorAll("input[type=file]")].filter(el => !el.files || !el.files.length) } : null; });
  /** After a Settings redraw: put the kept file inputs back in place of their new twins (see keepFiles above). */
  function restoreFileInputs() {
    const k = keepFiles; keepFiles = null; if (!k || !k.list.length || k.route !== S.route || !isSettingsRoute()) return;
    const byKey = new Map(); k.list.forEach(el => { const key = fileKey(el); byKey.set(key, (byKey.get(key) || []).concat([el])); });
    $("#viewBody").querySelectorAll("input[type=file]").forEach(nu => {
      const old = (byKey.get(fileKey(nu)) || []).shift(); if (!old || old.isConnected) return;
      [...old.attributes].forEach(a => { if (!nu.hasAttribute(a.name)) old.removeAttribute(a.name); }); [...nu.attributes].forEach(a => old.setAttribute(a.name, a.value));
      nu.replaceWith(old);
    });
  }
  // after every AFTER fn: a lazy file's fn can add a file input (the Jira / Linear / Asana import, js/plane/importers.js), and
  // this one ran before it, so its new input never got the kept one back (plane-b PLB-93 in WebKit, which redraws more often)
  AFTER_LAST.push(restoreFileInputs);
  /* A redraw keeps what is being typed (l-crypto LCS-02): whatever started it (a lazy section, a server answer), the text
     fields of the form the user is typing into (input since its last change or submit) keep their typed values, caret and
     focus in their new twins (same form and key), and the "typing" mark moves to the twin so later redraws keep waiting.
     After a submit nothing is kept, so a form still clears when its handler redraws it. */
  let keepText = null;
  const isText = el => el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|file|button|submit|reset|hidden|image|range|color)$/.test(el.type));
  const textKey = el => ((el.form && el.form.dataset.form) || "") + "|" + fileKey(el);
  Hooks.on("body:guard", () => {
    const f = isSettingsRoute() && typedIn && typedIn.isConnected && typedIn.form; const ae = document.activeElement;
    keepText = f ? { route: S.route, typed: textKey(typedIn), focus: ae && f.contains(ae) ? textKey(ae) : "", list: [...f.elements].filter(el => isText(el) && el.value !== el.defaultValue).map(el => [textKey(el), el.value, el.selectionStart, el.selectionEnd]) } : null;
  });
  /** After a Settings redraw: put the kept typed values back into the new twins (see keepText above). */
  function restoreTyped() {
    const k = keepText; keepText = null; if (!k || k.route !== S.route || !isSettingsRoute()) return;
    const fields = [...$("#viewBody").querySelectorAll("input, textarea")].filter(isText); const find = key => fields.find(el => textKey(el) === key);
    k.list.forEach(([key, v, a, b]) => {
      const nu = find(key); if (!nu || nu.value !== nu.defaultValue) return; nu.value = v;
      if (nu.matches("[data-pw]") && globalThis.PassUI) PassUI.meter(nu); // its strength meter was redrawn empty (js/security/pass-ui.js)
      if (key === k.focus) { nu.focus({ preventScroll: true }); try { nu.setSelectionRange(a, b); } catch (e) { /* a type without a caret */ } }
    });
    const t = find(k.typed); if (t) typedIn = t;
  }
  AFTER_LAST.push(restoreTyped);
  /** The control that has keyboard focus in the Settings page, as a selector that finds it again after a redraw (id, else
      its data-k / name / data-act / data-act-change / data-v attributes), or null when focus is elsewhere. */
  const focusSel = () => {
    const a = document.activeElement, vb = $("#viewBody");
    if (!a || !vb || a === vb || !vb.contains(a)) return null;
    if (a.id) return "#" + CSS.escape(a.id);
    const at = ["data-k", "name", "data-act", "data-act-change", "data-v"].filter(n => a.hasAttribute(n)).map(n => `[${n}="${CSS.escape(a.getAttribute(n))}"]`).join("");
    return at ? a.tagName.toLowerCase() + at : null;
  };
  /** Redraw Settings now, keeping keyboard focus on the same control: lazy sections arriving after the page is shown
      (Choices, user shortcuts, the bookmarklet …) used to drop the focus a keyboard user or "Change the default" had just
      put on a control (wave7-ui W7U-11). Waits while a field is being typed into, unless the user's own event asked. */
  function redrawSettings() {
    // only the user's own event (a click, a key …) redraws over a field being typed into: a script's load or a stream message
    // does not (WebKit still reports a script's load event to the code its promise resumes, which wiped a half-typed passphrase)
    // With targeted redraws the other sections still update; the one being typed into waits (holdSec, body:draw above).
    const hold = !byUser() && isSettingsRoute() && midEdit();
    const sel = focusSel();
    holdSec = hold ? typedIn : null;
    try { refreshPage(); } finally { holdSec = null; }
    if (hold) return;
    if (!sel || document.activeElement !== document.body && $("#viewBody").contains(document.activeElement)) return;
    const again = $("#viewBody").querySelectorAll(sel); if (again.length === 1 && !again[0].disabled) again[0].focus({ preventScroll: true });
  }
  /* Async redraws are batched: opening Settings → Sync redrew the whole page about 80 times in a second as its lazy files and
     server answers arrived. Those now make one redraw in the next frame (or after 100 ms where frames are paused, as in a
     hidden tab); the user's own click or key still redraws at once, so a handler sees its result straight away. */
  let rsFrame = 0, rsTimer = 0;
  /** Drop the batched redraw → whether one was due. */
  const rsCancel = () => { const due = !!rsFrame; cancelAnimationFrame(rsFrame); clearTimeout(rsTimer); rsFrame = rsTimer = 0; return due; };
  const rsFlush = () => { if (rsCancel()) redrawSettings(); };
  /** Redraw Settings in place after async work (CONTRACT.md section 5): at once for the user's own event, else batched.
      window.refreshSettings (js/review/flows.js) calls this once the page has loaded. */
  Flows.refreshSettings = () => {
    if (renderOff) return;
    if (byUser()) { rsCancel(); redrawSettings(); return; }
    if (!rsFrame) { rsFrame = requestAnimationFrame(rsFlush); rsTimer = setTimeout(rsFlush, 100); }
  };
  /** Save one Settings field (data-k, typed by data-type bool / num / numnull / strnull / str), asking first where a change
   * would delete archived items, then redraw. */
  DO["set"] = (el) => {
    const k = el.dataset.k, ty = el.dataset.type; let v; if (!KEYS.has(k)) return;
    if (ty === "bool") v = el.checked;
    else if (ty === "num") { v = Number(el.value); if (!Number.isFinite(v) || el.value === "") v = Number(el.dataset.min || 0) || getK(k, 0); if (el.dataset.min) v = Math.max(+el.dataset.min, v); if (el.dataset.max) v = Math.min(+el.dataset.max, v); }
    else if (ty === "numnull") v = el.value === "" ? null : Number(el.value);
    else if (ty === "strnull") v = el.value || null;
    else v = el.value;
    // Mindwtr: turning on (or shortening) archive retention asks first, listing what would be deleted (js/io/recovery-snapshots.js).
    if (k === "archiveRetentionDays" && typeof confirmRetention === "function" && confirmRetention(v)) { refreshPage(); return; }
    setK(k, v);
    if (k === "quickAddMode") S.settings.quickAddModeChosen = true; // an explicit choice is never migrated (core.js migrateQuickAddMode)
    if (k === "trashDays") S.settings.trashDaysSet = true; // an explicit choice is never migrated to a new default
    if (k === "pomo.custom.work" || k === "pomo.custom.brk") { const p = S.settings.pomo; if (p.preset === "custom") { p.work = p.custom.work; p.brk = p.custom.brk; } }
    saveSettings();
    if (/^(autoArchiveDays|trashDays|archiveRetentionDays)$/.test(k) && typeof sweep === "function") sweep();
    invalidateHeader();
    refreshPage();
  };
  DO["set-btn"] = (el) => { if (!KEYS.has(el.dataset.k)) return; setK(el.dataset.k, el.dataset.v); saveSettings(); refreshPage(); };
  /** Pick a focus-timer preset (25/5, 50/10 … or custom): work and break minutes; saves and redraws. */
  DO["pomo"] = (el) => {
    const v = el.dataset.v; const p = Object.assign({ enabled: true, work: 25, brk: 5, custom: { work: 45, brk: 10 } }, S.settings.pomo || {});
    p.preset = v;
    if (v === "custom") { p.work = (p.custom || {}).work || 45; p.brk = (p.custom || {}).brk || 10; } else { const [w, r] = v.split("/").map(Number); p.work = w; p.brk = r; }
    setSetting("pomo", p); refreshPage();
  };
  DO["gcal-sync"] = (el) => { if (typeof gcalSyncAll === "function") gcalSyncAll(el); };
  Flows.redraws = redraws;
})();
