/* Settings file (prefix sf; strings sf.*; CONTRACT.md "Settings file", docs/settings-file.md): Settings → Data → Export
 * settings / Import settings. Loaded on demand (lzJS("io/settings-file")) by the two buttons js/io/import-ui.js registers;
 * the registry other modules add keys to, SettingsFile.allow(key, shape, {device, label}), is defined at start-up in
 * js/core/ui-base.js, and this file adds the rest to the same object.
 *
 * The file: {"format": "trellis-settings", "version": 1, "exportedAt": ISO, "app": TRELLIS_VERSION, "settings": {…},
 * "device": {…}}, pretty-printed with keys sorted at every level. Only the keys of KEYS (S.settings preferences) and
 * DEVICE (this device's lpGet look and layout prefs), plus the ones registered with SettingsFile.allow, are written and read:
 * never library data (tasks, projects, pages, areas, people, workspaces, boards, logs, stats) and never secrets (tokens, API
 * keys, sync and server settings, app lock, keys, recovery phrase, vault, webhooks, push subscriptions). Each key's shape is
 * a SafeJSON.check shape (lib/sync-merge.js), which doubles as the import schema; `test` adds a check of its own.
 *
 * Import: SafeJSON.parse (1 MiB, depth 16, an object) → wrong format / version refused with a message; a newer version's file
 * is read with its unknown keys ignored; each known key checked (out of range or not allowed: skipped and listed), unknown
 * keys listed; a preview lists what changes (Settings label where one exists, current → new) and nothing is written until
 * Apply. Apply writes S.settings through saveSettings() (sync and the "settings:saved" hook run) and device prefs through
 * lpSet, then offers one Undo (toast and Ctrl+Z) that puts every changed key back. Missing keys keep their current values.
 * Tests: test/settings-schemas.test.js (KEYS / DEVICE agree with js/settings/presets.js on the keys both name). */
"use strict";
(() => {
  const SJ = SafeJSON;
  const T = (k, v) => L("sf." + k, v);
  const FORMAT = "trellis-settings", VERSION = 1, FILE = "trellis-settings.json";
  const B = { type: "boolean" };
  const STR = (max, test) => ({ type: "string", max, test });
  const INT = (min, max, o) => Object.assign({ type: "integer", min, max }, o || {});
  const ONE = (...list) => ({ type: list.every(x => typeof x === "number") ? "integer" : "string", enum: list });
  const HHMM = v => v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const TIME = { type: "string", max: 5, nullable: true, test: v => v === null || HHMM(v) };
  const WORD = v => /^[\w.:/-]*$/.test(v);
  /** S.settings preferences: key → shape (where each is written: js/review/flows.js unless noted). */
  const KEYS = {
    quickAddMode: ONE("mindwtr", "trellis", "vikunja", "todoist", "ticktick", "superprod"), priorityStyle: ONE("todoist", "mindwtr", "vikunja"),
    priorities: B, estimates: B, minPriorityBadge: INT(1, 4), cleanDates: B, detectDates: B, defaultDueTime: TIME,
    defaultScheduleTime: TIME, // js/views/view-options.js
    weekStart: ONE(1, 0, 6), focusLimit: INT(1, 20), includeStartingToday: B, includeFocusStep: B, reviewContexts: B,
    autoArchiveDays: { type: "integer", nullable: true, enum: [1, 3, 7, 14, 30] }, trashDays: INT(1, 365),
    archiveRetentionDays: { type: "integer", nullable: true, enum: [30, 90, 180, 365] },
    clarifyMode: ONE("guided", "quick"), clarifySteps: { type: "object", keys: { twoMin: B, projectEarly: B, contexts: B, schedule: B, reference: B } },
    remindAtStart: B, remindAtDue: B, remindAtPlanned: B, sound: B,
    digests: { type: "object", keys: { morning: STR(5, HHMM), evening: STR(5, HHMM), weeklyDay: { type: ["string", "integer"], enum: ["", 0, 1, 2, 3, 4, 5, 6, "0", "1", "2", "3", "4", "5", "6"] }, weeklyTime: STR(5, HHMM) } },
    dailyGoal: INT(1, 100),
    pomo: { type: "object", keys: { enabled: B, link: B, alert: B, work: INT(1, 180), brk: INT(1, 60), preset: ONE("15/3", "25/5", "50/10", "custom"), custom: { type: "object", keys: { work: INT(5, 180), brk: INT(1, 60) } } } },
    showFutureRecurrence: B, alwaysShowBucketCount: B, homeRoute: STR(120, WORD), keyPreset: STR(40, v => /^[\w-]+$/.test(v)),
    estimateStyle: ONE("presets", "exact"), timeline: B, wipWarn: B,
    autoCompleteParent: B, reviewEvery: { type: "object", nullable: true, keys: { n: INT(1, 365), unit: STR(10, v => /^[a-z]+$/.test(v)) } }, // js/tasks/outline.js
    timeZone: STR(64, v => /^[\w+\-/]*$/.test(v)), language: STR(16, v => /^(auto|[a-z]{2,3}(-[A-Za-z]{2,4})?)$/.test(v)), // js/i18n/languages.js
    confirmDelete: B, rowPlay: ONE("track", "pomodoro"), dueSoonDays: INT(0, 30), // delete-confirm-setting.js, play-button.js, due-soon.js
    pasteLinesDirect: B, shareLiteral: B, searchTrash: B, filterIncludeEmpty: B, warnUnfinishedDay: B, dueCountdown: B, // Settings → Choose how Trellis works C08, C08b, C29b, C45, C72, C78
    defaultRelation: STR(40, v => /^[a-z_]+$/.test(v)), projectLabels: B, // C26 (a relation kind, Plane adds some), C41 (wave G)
    density: ONE("comfortable", "compact", "condensed", "spacious"), // js/tasks/markdown-notes.js, js/core/ui-layout.js
    dateFormat: { type: "string", nullable: true, enum: ["iso", "dmy", "mdy", "dmon"] }, // js/views/view-options.js
    calWeekNumbers: STR(16, WORD), // js/calendar/week-numbers.js
    calendarSystem: { type: "string", nullable: true, enum: ["persian", "islamic-umalqura", "islamic-civil", "hebrew", "buddhist", "japanese", "indian", "chinese"] }, // js/tasks/interact.js
    projectDeleteTasks: ONE("ask", "keep", "trash"), // js/projects/project-tools.js
    badgeSoonDays: { type: "integer", nullable: true, min: 0, max: 30 }, // js/tasks/badge-due-soon.js
    notesLook: ONE("obsidian", "zettlr", "archive"), lfNotesSerif: B, // js/settings/look-and-feel.js
    keepTrackingOnDone: B, cycleAutoRollover: B, dictSmart: B, aiSuggest: B, qaHighlight: B,
    keyMap: { type: "object", max: 500, values: STR(40) }, // js/settings/key-rebinding.js: action → key
    qaTokens: { type: "object", values: B }, // js/tasks/quick-add-tokens.js
    holidayCountry: STR(8, v => /^[A-Za-z-]*$/.test(v)), // js/calendar/holiday-repeats.js
  };
  /** This device's look and layout prefs (lpGet / lpSet, trellis-layout-v1): key → shape, with def = the value when unset. */
  const DEVICE = {
    theme: Object.assign(ONE("system", "light", "dark"), { def: "system" }), // js/core/ui-layout.js
    accent: Object.assign(STR(20, v => /^[a-z]+$/.test(v)), { def: "green" }), listTint: Object.assign({ type: "boolean" }, { def: false }), // js/tasks/cross-tool-extras.js
    cardStyle: STR(20, WORD), undoToasts: { type: "boolean", def: true }, f2Mode: ONE("row", "ed"), // reflection-card.js, interact.js
    hideDoneSub: { type: "boolean", def: false }, tabSlot: Object.assign(STR(40, WORD), { def: "review" }), // outline.js, flows.js
    navHidden: { type: "array", max: 200, items: STR(40, WORD), def: [] }, smartNav: { type: "array", max: 200, items: STR(40, WORD) },
    areaSwitcher: ONE("buttons", "switcher"), pomoSlim: { type: "boolean", def: false }, calStarts: { type: "boolean", def: true },
  };
  /* Never in the file, whoever asks (the same test as SettingsFile.allow): secrets, and the library data the settings object carries. */
  const LIBRARY = new Set(["contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log", "tagHold", "tagDropped", "countdowns", "workspaces", "tagMeta", "tagOrder", "inboxSections", "forecastTag", "holidayDates", "syncedPlugins", "bgPhotos", "trackPresence", "pages", "zk", "w11sSaved", "w11sBib", "reviewState", "reviewNotes", "lastReview", "lastDailyReview", "dashboards", "agendas", "agendaTemplates", "drafts", "initiatives", "docViews", "edgTemplates", "homeWidgets", "focusFilters", "colorRules", "customCss", "sync", "ai", "jira", "openproject", "emailCapture", "gxCal", "gxFeeds", "digestFired", "schema", "defaultsRev", "myName"]);
  const refused = k => LIBRARY.has(k) || SF_DENY.test(k);
  /* Of the keys a backup carries, the ones that reach the network, inject CSS or run plug-in code when restored. A
     settings file refuses the whole of LIBRARY; a backup restore keeps library content but still keeps this device's
     own value for these active keys rather than taking them from the file. Secrets (SF_DENY) are refused everywhere.
     Tests: ../../test/restore-settings.test.js. */
  const ACTIVE_KEYS = new Set(["sync", "ai", "customCss", "syncedPlugins", "jira", "openproject", "emailCapture", "gxCal", "gxFeeds"]);
  const unsafeFromFile = k => ACTIVE_KEYS.has(k) || SF_DENY.test(k);
  /** A backup's settings object made safe to restore: the unsafe-from-file keys are dropped and this device's current
   *  value kept instead (so a restore neither takes those keys from the file nor wipes the device's own config);
   *  library content and preferences pass through. @param {any} src the backup's settings @param {any} current S.settings */
  const restoreSafe = (src, current) => {
    const out = {}, cur = current || {};
    for (const k of Object.keys(src || {})) if (!unsafeFromFile(k)) out[k] = src[k];
    for (const k of Object.keys(cur)) if (unsafeFromFile(k)) out[k] = cur[k];
    return out;
  };
  /** The settings keys a file carries (device keys when device), with the keys features add (SettingsFile.extra) and refused keys left out. */
  const keysOf = device => {
    const out = Object.assign({}, device ? DEVICE : KEYS);
    SettingsFile.extra.forEach(x => { if (!!x.device === !!device && !refused(x.key)) out[x.key] = x.shape; });
    Object.keys(out).forEach(k => { if (refused(k)) delete out[k]; });
    return out;
  };
  const J = v => JSON.stringify(v);
  /** v with object keys sorted at every level (a stable, diff-friendly file). */
  const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => { o[k] = sorted(v[k]); return o; }, {}) : v);
  /** value checked against shape → value, or undefined (with the reason in why[0]). */
  function fit(v, shape, why) {
    const r = SJ.check(v, shape);
    if (r.value === undefined) { why && why.push((r.issues[0] && r.issues[0].code) || "type"); return undefined; }
    if (shape.test && r.value !== null && !shape.test(r.value)) { why && why.push("value"); return undefined; }
    if (shape.items && shape.items.test && Array.isArray(r.value)) r.value = r.value.filter(shape.items.test);
    if (shape.values && shape.values.test && r.value) Object.keys(r.value).forEach(k => { if (!shape.values.test(r.value[k])) delete r.value[k]; });
    if (shape.keys && r.value) Object.keys(shape.keys).forEach(k => { const s = shape.keys[k]; if (s.test && r.value[k] !== undefined && !s.test(r.value[k])) delete r.value[k]; });
    return r.value;
  }
  const curSetting = k => S.settings[k];
  const curDevice = (k, s) => { const v = lpGet(k); return v === undefined || v === null ? s.def : v; };

  /** The settings file for the current settings and this device → object. */
  function build(now) {
    const pick = (keys, cur) => { const o = {}; Object.keys(keys).forEach(k => { const v = cur(k, keys[k]); if (v === undefined) return; const f = fit(v, keys[k]); if (f !== undefined) o[k] = f; }); return sorted(o); };
    return { format: FORMAT, version: VERSION, exportedAt: new Date(now || Date.now()).toISOString(), app: String(TRELLIS_VERSION), settings: pick(keysOf(false), curSetting), device: pick(keysOf(true), curDevice) };
  }
  const text = now => JSON.stringify(build(now), null, 2) + "\n";
  function exportFile() { ImportUI.deliver(FILE, text(), "application/json"); }

  /** File text → {ok: false, error} or {ok: true, meta, changes: [{scope, key, from, to}], skipped: [{scope, key, why}], unknown: [{scope, key}], newer}. */
  function plan(src) {
    const r = SJ.parse(src, { maxBytes: 1048576, maxDepth: 16, want: "object" });
    if (!r.ok) return { ok: false, error: r.error.code === "schema" || r.error.code === "syntax" ? LX("sf.badJson", "This file couldn't be read as JSON.") : r.error.code === "size" ? LX("sf.tooBig", "This file is too large for a settings file.") : LX("sf.badJson", "This file couldn't be read as JSON.") };
    const f = r.value;
    if (f.format !== FORMAT) return { ok: false, error: LX("sf.badFile", "This isn't a Trellis settings file.") };
    if (!Number.isInteger(f.version) || f.version < 1) return { ok: false, error: LX("sf.badVersion", "This settings file's version isn't supported.") };
    const out = { ok: true, meta: { exportedAt: typeof f.exportedAt === "string" ? f.exportedAt.slice(0, 40) : "", app: typeof f.app === "string" ? f.app.slice(0, 20) : "" }, changes: [], skipped: [], unknown: [], newer: f.version > VERSION };
    [["settings", false, curSetting], ["device", true, curDevice]].forEach(([scope, device, cur]) => {
      const part = f[scope]; if (part === undefined || part === null) return;
      if (typeof part !== "object" || Array.isArray(part)) { out.skipped.push({ scope, key: scope, why: "type" }); return; }
      const keys = keysOf(device);
      Object.keys(part).forEach(k => {
        if (!hasOwn(keys, k)) { out.unknown.push({ scope, key: k }); return; }
        const why = []; const v = fit(part[k], keys[k], why);
        if (v === undefined) { out.skipped.push({ scope, key: k, why: why[0] || "type" }); return; }
        const was = cur(k, keys[k]); const to = keys[k].keys && v && was && typeof was === "object" ? Object.assign({}, was, v) : v;
        if (J(sorted(was === undefined ? null : was)) !== J(sorted(to))) out.changes.push({ scope, key: k, from: was, to });
      });
    });
    return out;
  }

  /** Apply a plan's changes → the undo function (puts every changed key back). */
  function apply(p) {
    const before = p.changes.map(c => ({ c, had: c.scope === "settings" ? hasOwn(S.settings, c.key) : lpGet(c.key) !== undefined, v: c.scope === "settings" ? S.settings[c.key] : lpGet(c.key) }));
    const put = (scope, k, v, keep) => {
      if (scope === "settings") { if (keep === false) delete S.settings[k]; else S.settings[k] = v === undefined ? v : structuredClone(v); return; }
      const def = keysOf(true)[k] ? keysOf(true)[k].def : undefined;
      lpSet(k, keep === false || J(v) === J(def) ? null : v);
    };
    const after = () => {
      if (p.changes.some(c => c.key === "quickAddMode")) S.settings.quickAddModeChosen = true; // an explicit choice is never migrated (core.js)
      if (p.changes.some(c => c.key === "trashDays")) S.settings.trashDaysSet = true;
      saveSettings(); sweep();
      applyTheme(); applyAccent();
      invalidateHeader(); render();
    };
    p.changes.forEach(c => put(c.scope, c.key, c.to));
    after();
    return () => { before.forEach(b => put(b.c.scope, b.c.key, b.v, b.had)); after(); toast(LX("sf.undone", "Settings put back as they were")); };
  }

  /* ---------- preview ---------- */
  let LABELS = null;
  /** key → the label of its control in Settings (rendered off-screen once, in the current language), for the preview. */
  function labels() {
    const key = I18n.lang + "|" + SettingsFile.extra.length + "|" + SETTINGS_SECTIONS.length;
    if (LABELS && LABELS.key === key) return LABELS.map;
    const map = {}; const box = document.createElement("div"); const r0 = S.route, q0 = S.search;
    withoutRender(() => {
      try {
        S.search = "";
        ["general", "appearance", "quickadd", "focus", "reminders", "time", "calendar", "keyboard", "data"].forEach(cat => {
          S.route = "settings/" + cat; box.innerHTML = BODY.settings({ kind: "settings" });
          box.querySelectorAll("[data-k]").forEach(el => {
            const k = el.dataset.k.split(".")[0]; if (map[k] || !KEYS[k] || (el.dataset.do !== "set" && !/set-sel/.test(el.dataset.actChange || ""))) return;
            const lab = el.closest("label"); if (!lab) return;
            const c = lab.cloneNode(true); c.querySelectorAll(".sub,select,option,input").forEach(x => x.remove());
            const t = c.textContent.replace(/\s+/g, " ").trim().replace(/[:：]$/, "");
            const h = el.dataset.k.includes(".") && el.closest("[data-sec]") && el.closest("[data-sec]").querySelector("h3"); // a nested key: its section
            if (t) map[k] = h ? h.textContent.replace(/\s+/g, " ").trim() : t;
          });
        });
      } catch (e) { console.error(e); } finally { S.route = r0; S.search = q0; }
    });
    const dev = { theme: "settings.themeLabel", undoToasts: "w13a.undo" };
    Object.keys(dev).forEach(k => { map["device." + k] = L(dev[k]); });
    SettingsFile.extra.forEach(x => { if (x.label) { try { map[(x.device ? "device." : "") + x.key] = String(x.label()); } catch (e) { /* the key itself */ } } });
    LABELS = { key, map };
    return map;
  }
  /** A setting's value shortened for the preview table ("unset" when empty). */
  const short = v => { if (v === undefined || v === null || v === "") return LX("sf.unset", "(not set)"); const s = typeof v === "string" ? v : J(sorted(v)); return s.length > 60 ? s.slice(0, 57) + "…" : s; };
  /** A preview row's key cell: its label and the key. */
  const keyCell = (c, map) => { const lab = map[(c.scope === "device" ? "device." : "") + c.key]; return `${lab ? `${esc(lab)}<br>` : ""}<code class="sf-k">${esc((c.scope === "device" ? "device." : "") + c.key)}</code>`; };
  let PLAN = null, FILE_NAME = "";
  /** The import preview: what each key changes from and to, what is skipped and why. */
  function previewHTML(p) {
    const map = labels();
    const sub = LX("sf.from", "{file} · exported {date} by Trellis {app}", { file: FILE_NAME || FILE, date: (p.meta.exportedAt || "").slice(0, 10) || "?", app: p.meta.app || "?" });
    const obj = v => !!v && typeof v === "object" && !Array.isArray(v);
    const only = (v, ks) => ks.reduce((o, k) => { o[k] = v[k]; return o; }, {}); // an object's changed fields only
    const rows = p.changes.map(c => { let f = c.from, t = c.to; if (obj(f) && obj(t)) { const ks = Object.keys(Object.assign({}, f, t)).filter(k => J(sorted(f[k])) !== J(sorted(t[k]))).sort(); f = only(f, ks); t = only(t, ks); }
      return `<tr><th scope="row">${keyCell(c, map)}</th><td>${esc(short(f))}</td><td class="sf-ar" aria-hidden="true">→</td><td>${esc(short(t))}</td></tr>`; }).join("");
    const list = (title, items, why) => (items.length ? `<details class="sf-more"><summary>${esc(title)} (${items.length})</summary><ul>${items.map(x => `<li>${keyCell(x, map)}${why ? ` <span class="muted">${esc(T("why." + (["enum", "range", "type", "value"].includes(x.why) ? x.why : "type")))}</span>` : ""}</li>`).join("")}</ul></details>` : "");
    return `<h2 id="sfTitle">${esc(LX("sf.previewTitle", "Import settings"))}</h2><p class="sub">${esc(sub)}</p>
      ${p.newer ? `<p class="fl-warn">${esc(LX("sf.newer", "This file comes from a newer version of Trellis. Settings this version doesn't know are ignored."))}</p>` : ""}
      ${p.changes.length ? `<p>${esc(LX("sf.count", "Settings that change: {n}", { n: p.changes.length }))}</p><div class="sf-scroll"><table class="sf-tab" aria-labelledby="sfTitle"><thead><tr><th scope="col" class="sf-c1">${esc(LX("sf.colSetting", "Setting"))}</th><th scope="col">${esc(T("colNow"))}</th><th class="sf-ar" aria-hidden="true"></th><th scope="col">${esc(LX("sf.colNew", "After import"))}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p>${esc(LX("sf.none", "Nothing to change: these settings already match yours."))}</p>`}
      ${list(T("skipped"), p.skipped, true)}${list(LX("sf.unknown", "Ignored (not a setting Trellis imports)"), p.unknown, false)}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button>${p.changes.length ? `<button type="button" class="btn primary" data-act="sf-apply">${esc(T("apply"))}</button>` : ""}</div>`;
  }
  const CSS = ".sf-scroll{max-height:50vh;overflow:auto}.sf-tab{border-collapse:collapse;width:100%;font-size:13px;table-layout:fixed}.sf-tab .sf-c1{width:36%}.sf-tab .sf-ar{width:1.4em;padding:4px 0}.sf-tab th,.sf-tab td{text-align:start;vertical-align:top;padding:4px 6px;border-bottom:1px solid var(--line,#ddd4);overflow-wrap:anywhere}.sf-tab th{overflow-wrap:break-word}.sf-tab thead th{font-weight:600}.sf-k{font-size:12px;opacity:.75}.sf-more{margin:6px 0}.sf-more ul{margin:4px 0;padding-inline-start:18px;font-size:13px}";
  /** Add the settings-file styles once. */
  function styles() { if (document.getElementById("sfCss")) return; const s = document.createElement("style"); s.id = "sfCss"; s.textContent = CSS; document.head.appendChild(s); }
  /** Read a picked settings file (at most 1 MB) and show its preview. */
  async function importFile(f) {
    styles(); FILE_NAME = String(f.name || "").slice(0, 120);
    if (f.size > 1048576) { PLAN = null; openModal(`<h2>${esc(LX("sf.previewTitle", "Import settings"))}</h2><p class="fl-err">${esc(LX("sf.tooBig", "This file is too large for a settings file."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.close"))}</button></div>`); return null; }
    let text; try { text = await TrellisInbound.fileText("import.settings", f, { max: 1048576 }); } catch (e) { text = "\u0000"; } // inbound boundary (lib/inbound.js); plan() refuses what is left
    return importText(text);
  }
  /** Plan a settings file's text and show its preview (or the error). */
  function importText(src) {
    styles(); const p = plan(src);
    if (!p.ok) { PLAN = null; openModal(`<h2>${esc(LX("sf.previewTitle", "Import settings"))}</h2><p class="fl-err" role="alert">${esc(p.error)}</p><p class="sub">${esc(LX("sf.unchanged", "Your settings haven't changed."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.close"))}</button></div>`); return p; }
    PLAN = p; openModal(previewHTML(p)); return p;
  }
  ACT["sf-apply"] = () => {
    const p = PLAN; PLAN = null; if (!p) return;
    closeModal(); const undo = apply(p);
    toast(LX("sf.applied", "Settings imported ({n} changed)", { n: p.changes.length }), undo, true);
  };

  Object.assign(SettingsFile, { FORMAT, VERSION, KEYS, DEVICE, refused, unsafeFromFile, restoreSafe, keysOf, build, text, plan, apply, exportFile, importFile, importText, labels });
})();
