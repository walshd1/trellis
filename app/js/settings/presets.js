/* Settings → Choose how Trellis works → Presets (prefix pst; global Presets; strings pst.*; CONTRACT.md "Presets"). Loaded on
 * first use by the "pst" section of js/settings/settings-search.js (after js/settings/choices.js, whose rows it checks
 * against; a preset file import also loads js/io/settings-file.js for its library deny-list) and by Export / Import settings (js/io/import-ui.js sfLoad), which then carries the
 * user's own presets (settings key userPresets, sync group "choices") with a strict shape.
 *
 * A preset is data: {id, name, about(), choices: {rowId: value}, settings: {key: value}, device: {key: value}, lookFeel?,
 * keyPreset?, quickAddMode?, inbox?}. A built-in tool preset starts from the options its tool is tagged with in the CHOICES
 * registry and adds its own values; every value is checked against its key's shape (the CHOICES row, the settings file's
 * shape, or SHAPES below) and a value that fails is never written. Applying writes only what the preset lists, through
 * Choices.set, LF.setMode / LF.setNotesLook, saveSettings and lpSet, and offers one Undo for everything it changed.
 * Never: library data, secrets, accounts or sync settings (none of those keys can be named; see resolve()). The Inbox mode is
 * a workspace record, so a preset only says which way its tool works and links to the control.
 * ACT: pst-preview, pst-apply, form:pst-save, pst-ren, form:pst-ren, pst-del, pst-export, pst-import. Tests: test/presets.smoke.js,
 * test/bench-features.smoke.js, test/fixes-data.smoke.js, test/wave12-ui.smoke.js, test/settings-schemas.test.js (SHAPES agrees
 * with js/io/settings-file.js KEYS). */
"use strict";
const Presets = (() => {
  const T = (k, fb, v) => LX("pst." + k, fb, v);
  const E = s => I7s(s);
  const J = v => JSON.stringify(v === undefined ? null : v);
  const clone = v => (v === undefined ? undefined : structuredClone(v));
  const FORMAT = "trellis-preset", VERSION = 1, MAX_USER = 50, MAX_FILE = 65536;
  const KEY = "userPresets";

  /* ---------- the keys a preset may set (besides every CHOICES row) ---------- */
  const B = { type: "boolean" };
  const SHAPES = { // key → [shape (as in the settings file, js/io/settings-file.js KEYS), default, area]
    priorities: [B, true, "tasks"], estimates: [B, true, "tasks"], urgencyBadge: [B, false, "tasks"], minPriorityBadge: [{ type: "integer", min: 1, max: 4 }, 1, "tasks"],
    density: [{ type: "string", enum: ["comfortable", "compact", "spacious"] }, "comfortable", "look"],
    dateFormat: [{ type: "string", nullable: true, enum: ["iso", "dmy", "mdy", "dmon"] }, null, "look"], focusLimit: [{ type: "integer", min: 1, max: 20 }, 5, "review"], reviewContexts: [B, false, "review"],
    reviewEvery: [{ type: "object", nullable: true, keys: { n: { type: "integer", min: 1, max: 365 }, unit: { type: "string", enum: ["day", "week", "month"] } } }, { n: 1, unit: "week" }, "review"],
  };
  const DEVICE = { navHidden: [{ type: "array", max: 60, items: { type: "string", max: 40 } }, [], "look"] };
  /* keys with their own setter */
  const SPECIAL = {
    lookFeel: { ok: v => typeof v === "string" && Object.prototype.hasOwnProperty.call(LF.MODES, v), cur: () => LF.mode(), def: "trellis", area: "look", put: v => LF.setMode(v, { force: true }) },
    notesLook: { ok: v => typeof v === "string" && Object.prototype.hasOwnProperty.call(LF.NOTES, v), cur: () => LF.notesLook(), def: "", area: "notes", put: v => LF.setNotesLook(v) },
    keyPreset: { ok: v => typeof v === "string" && KEY_PRESET_IDS.includes(v), cur: () => S.settings.keyPreset || "standard", def: "standard", area: "keys", put: v => { if (v === "standard") delete S.settings.keyPreset; else S.settings.keyPreset = v; } },
  };
  const FIRST = ["lookFeel", "notesLook"]; // the look sets the detail pane: an explicit one (C31) is written after it
  const SIDE = ["quickAddModeChosen", "completeSubtasks", "starredTop", "weekStartAuto", "trashDaysSet", "lookFeel", "lookFeelPrev", "editorLayout", "keyPreset"];

  /* ---------- built-in presets ---------- */
  const P = (id, about, o = {}) => Object.assign({ id, get name() { return Choices.tools()[id] || { appflowy: "AppFlowy" }[id] || id; }, about: () => T("about." + id, about), tool: id }, o);
  const BUILT = [
    P("mindwtr", "GTD statuses and contexts, a guided Clarify, editing in the row.",
      { lookFeel: "mindwtr", keyPreset: "standard", quickAddMode: "mindwtr", inbox: "status", settings: { density: "comfortable", priorities: true, estimates: true, reviewEvery: { n: 1, unit: "week" }, reviewContexts: true, priorityStyle: "mindwtr" } }),
    P("todoist", "Projects and labels, a Today list, p1–p4, tasks open in a window.",
      { lookFeel: "todoist", keyPreset: "todoist", quickAddMode: "todoist", inbox: "project", settings: { density: "comfortable", priorities: true, estimates: true } }),
    P("things", "Today, Upcoming and Anytime, no priorities, to-dos open in place.",
      { lookFeel: "things", keyPreset: "things", inbox: "project", settings: { density: "compact", priorities: false, estimates: false }, device: { navHidden: ["waiting", "reference", "board", "progress"] } }),
    P("mstodo", "My Day and simple lists, Important stars, details beside the list.",
      { lookFeel: "mstodo", keyPreset: "mstodo", inbox: "project", settings: { density: "spacious", priorities: false, estimates: false }, device: { navHidden: ["next", "waiting", "someday", "reference", "contexts", "board", "progress"] } }),
    P("ticktick", "Smart lists, ~list and #tag syntax, Pomodoro on the play button.",
      { lookFeel: "ticktick", quickAddMode: "ticktick", inbox: "project", settings: { density: "compact", priorities: true, estimates: true, priorityStyle: "mindwtr" } }),
    P("superprod", "Time tracking first: estimates, a Today list and a detail panel.",
      { lookFeel: "superprod", keyPreset: "superprod", quickAddMode: "superprod", inbox: "project", settings: { density: "compact", estimates: true, homeRoute: "today" } }),
    P("vikunja", "Projects as boards, *labels, priorities 1–5, tasks in a window.",
      { lookFeel: "vikunja", keyPreset: "vikunja", quickAddMode: "vikunja", inbox: "project", choices: { C29: 30 }, settings: { density: "comfortable", priorities: true, minPriorityBadge: 3 } }), // Vikunja empties its trash after 30 days and labels priorities from High up (round 11, Vikunja bug 3)
    P("omnifocus", "Sequential projects, deferred repeats, reviews and an inspector.",
      { lookFeel: "omnifocus", quickAddMode: "trellis", inbox: "status", settings: { density: "comfortable", priorities: false, reviewEvery: { n: 1, unit: "week" } } }),
    P("taskwarrior", "Keyboard first: vim keys, urgency order and attribute filters.",
      { keyPreset: "vim", quickAddMode: "trellis", inbox: "status", choices: { C28: true, C38: "strict" }, settings: { density: "compact", filterDialect: "mindwtr", priorityStyle: "mindwtr", urgencyBadge: true, estimates: false, dateFormat: "iso", homeRoute: "next" } }),
    P("plane", "Work items on boards, cycles that roll over, the details peek.",
      { lookFeel: "plane", keyPreset: "plane", quickAddMode: "trellis", choices: { C24: "leave", C28: true }, settings: { density: "compact", priorities: true, estimates: true, priorityStyle: "mindwtr" } }),
    P("obsidian", "Notes first: [[Title]] links and the Obsidian notes look.", { notesLook: "obsidian" }),
    P("affine", "Docs and databases: rich notes, links by id, table views.", { choices: { C33: "rich", C31: "popup", C44: "table" } }),
    P("anytype", "Objects and sets: rich notes, links by id, table views.", { choices: { C33: "rich", C31: "popup", C44: "table" } }),
    P("zettlr", "A slip box with time-stamp IDs and the Zettlr notes look.", { notesLook: "zettlr" }),
    P("appflowy", "Pages and databases first: rich notes and table views.", { lookFeel: "appflowy", choices: { C33: "rich", C31: "popup", C44: "table", C60: "id" } }),
  ];
  /** "Reset everything to Trellis defaults": every row's default and the defaults of the keys above. */
  const RESET = { id: "trellis", name: "Trellis", about: () => T("resetAbout", "Reset everything to Trellis defaults."), label: () => T("reset", "Trellis defaults"), reset: true };
  /** The CHOICES values a tool is tagged with: {rowId: value of the first option that names the tool}. */
  const tagged = tool => { const o = {}; if (!tool) return o; CHOICES.forEach(c => { if (c.link) return; const x = c.options.find(y => y.tools.includes(tool)); if (x) o[c.id] = x.value; }); return o; };

  /* ---------- keys: where each lives, its shape, how to read and write it ---------- */
  const byId = id => CHOICES.find(c => c.id === id && !c.link) || null;
  const rowOfKey = (scope, key) => CHOICES.find(c => !c.link && (scope === "device" ? c.lp === key : !c.lp && c.key === key)) || null;
  const unsafe = k => typeof k !== "string" || !/^[A-Za-z][\w.-]{0,63}$/.test(k) || SF_DENY.test(k) || /(^|\.)(__proto__|constructor|prototype)(\.|$)/.test(k);
  const library = k => !!(SettingsFile.refused && SettingsFile.refused(String(k).split(".")[0]));
  /** {scope, key} → {row?, special?, shape?, def, area} or null (not a key a preset may set). A CHOICES row may name one
   *  field of a library object (C61 zk.idStyle); nothing else under a library or secret key can be named. */
  function resolve(scope, key) {
    if (unsafe(key)) return null;
    if (scope === "settings" && SPECIAL[key]) return { special: SPECIAL[key], def: SPECIAL[key].def, area: SPECIAL[key].area };
    const row = rowOfKey(scope, key); if (row) return { row, def: row.def, area: row.area };
    if (library(key)) return null;
    const t = (scope === "device" ? DEVICE : SHAPES)[key]; if (!t) return null;
    return { shape: t[0], def: t[1], area: t[2] };
  }
  /** Whether v is a valid value for a CHOICES row: an integer in range, an HH:MM time or null, or one of its options. */
  const rowOk = (c, v) => (c.type === "int" ? Number.isInteger(v) && v >= c.min && v <= c.max : c.type === "time" ? v === null || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) : c.options.some(o => J(o.value) === J(v)));
  /** Whether v passes a settings shape unchanged (SafeJSON.check gives the same value with no issues) and the shape's
   * own test, if any. */
  function shapeOk(shape, v) {
    const r = SafeJSON.check(v, shape); if (r.value === undefined || r.issues.length || J(r.value) !== J(v)) return false;
    return !shape.test || v === null || !!shape.test(v);
  }
  /** Is v a valid value for this key? (the test PRE-01 runs over every built-in preset) */
  const valid = (scope, key, v) => { const r = resolve(scope, key); return !!r && v !== undefined && (r.special ? r.special.ok(v) : r.row ? rowOk(r.row, v) : shapeOk(r.shape, v)); };
  /** The current value of a resolved preset entry e: a special entry's own reader, the CHOICES row's value, or the
   * device / user setting (its default when unset). */
  function cur(e) {
    if (e.r.special) return e.r.special.cur();
    if (e.r.row) return Choices.get(e.r.row.id);
    const v = e.scope === "device" ? lpGet(e.key, undefined) : S.settings[e.key];
    return v === undefined || (v === null && e.r.def !== null) ? clone(e.r.def) : v;
  }
  /** Write a resolved preset entry e: through its special writer, Choices.set (the key preset row C64 bypasses the
   * "work like" notice), lpSet for device keys (the default clears it), or S.settings (null deletes). Does not save. */
  function put(e) {
    const v = clone(e.value);
    if (e.r.special) return e.r.special.put(v);
    if (e.r.row) { if (e.r.row.id === "C64") return SPECIAL.keyPreset.put(v); return Choices.set(e.r.row.id, v); } // C64: no "work like" notice on top of the preset
    if (e.scope === "device") return lpSet(e.key, v === null || J(v) === J(e.r.def) ? null : v);
    if (v === null) delete S.settings[e.key]; else S.settings[e.key] = v;
  }

  /* ---------- presets → entries ---------- */
  const ROW_KEY = c => (c.lp ? ["device", c.lp] : ["settings", c.key]);
  /** A preset (built-in, user or file) → [{id: "scope:key", scope, key, value, r}] with every invalid value dropped (and
   *  listed in out.bad), later sources winning: tagged rows, choices, settings / device, then lookFeel / keyPreset / quickAddMode. */
  function entries(p, bad) {
    const m = new Map();
    const add = (scope, key, value) => { if (!valid(scope, key, value)) { if (bad) bad.push(scope + ":" + key); return; } m.set(scope + ":" + key, { id: scope + ":" + key, scope, key, value: clone(value), r: resolve(scope, key) }); };
    if (p.reset) {
      CHOICES.forEach(c => { if (!c.link) { const [s, k] = ROW_KEY(c); add(s, k, c.def); } });
      Object.keys(SPECIAL).forEach(k => add("settings", k, SPECIAL[k].def));
      Object.keys(SHAPES).forEach(k => add("settings", k, SHAPES[k][1]));
      Object.keys(DEVICE).forEach(k => add("device", k, DEVICE[k][1]));
    }
    const ch = Object.assign(tagged(p.tool), p.choices || {});
    Object.keys(ch).forEach(id => { const c = byId(id); if (!c) { if (bad) bad.push("choices:" + id); return; } const [s, k] = ROW_KEY(c); add(s, k, ch[id]); });
    ["settings", "device"].forEach(s => Object.keys(p[s] || {}).forEach(k => add(s, k, p[s][k])));
    ["lookFeel", "keyPreset", "quickAddMode", "notesLook"].forEach(k => { if (p[k] !== undefined) add("settings", k, p[k]); });
    const out = [...m.values()];
    return out.sort((a, b) => FIRST.indexOf(b.key) - FIRST.indexOf(a.key));
  }
  /** What applying would change: [{id, scope, key, area, from, to}] (only: entry ids). */
  function plan(p, only) {
    p = pick(p); if (!p) return [];
    return entries(p).filter(e => (!only || only.includes(e.id)) && J(cur(e)) !== J(e.value)).map(e => ({ id: e.id, scope: e.scope, key: e.key, area: e.r.area, from: cur(e), to: e.value, e }));
  }
  /** How many of a preset's settings already match: {n, total}. */
  function matches(p) { p = pick(p); const es = p ? entries(p) : []; return { n: es.filter(e => J(cur(e)) === J(e.value)).length, total: es.length }; }
  /** The built-in tool preset the current settings are closest to: {id, name, n, total}. */
  function closest() {
    let best = null;
    BUILT.forEach(p => { const m = matches(p); const s = m.total ? m.n / m.total : 0; if (!best || s > best.s || (s === best.s && m.total > best.total)) best = Object.assign({ id: p.id, name: p.name, s }, m); });
    return best;
  }

  /** Apply (only: entry ids) → the undo function, or null when nothing changed. */
  function apply(p, only) {
    const ch = plan(p, only); if (!ch.length) return null;
    const top = new Set(SIDE.concat(ch.filter(c => c.scope === "settings").map(c => c.key.split(".")[0])));
    const before = [...top].map(k => [k, Object.prototype.hasOwnProperty.call(S.settings, k), clone(S.settings[k])]);
    const lp = ch.filter(c => c.scope === "device").map(c => [c.key, clone(lpGet(c.key, undefined))]);
    ch.forEach(c => { try { put(c.e); } catch (x) { console.error(x); } });
    after();
    return () => {
      before.forEach(([k, had, v]) => { if (had) S.settings[k] = v; else delete S.settings[k]; });
      lp.forEach(([k, v]) => lpSet(k, v === undefined ? null : v));
      after(); toast(LX("sf.undone", "Settings put back as they were"));
    };
  }
  /** After a preset is applied or undone: save the settings, re-apply the look classes, re-place the editor and redraw
   * the sidebar, the view and Settings. */
  function after() {
    saveSettings(); LF.applyClasses();
    try { if (window.placeEditor) window.placeEditor(); } catch (x) { console.error(x); }
    S.ui.lfOffer = null; renderSide(); scheduleRender(); if (window.refreshSettings) window.refreshSettings();
  }

  /* ---------- the user's own presets (settings.userPresets: {id: {name, updatedAt, settings, device}}, synced) ---------- */
  const cleanName = s => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  /** A stored or imported preset → its valid part {name, updatedAt, settings, device} (strict: null if anything is off). */
  function cleanEntry(x, strict, bad) {
    if (!x || typeof x !== "object" || Array.isArray(x)) return null;
    const name = cleanName(x.name); if (!name) return null;
    const out = { name, updatedAt: Number.isFinite(x.updatedAt) && x.updatedAt > 0 ? Math.floor(x.updatedAt) : 0, settings: {}, device: {} };
    const extra = Object.keys(x).filter(k => !["name", "updatedAt", "settings", "device"].includes(k)); if (strict && extra.length) return null;
    for (const s of ["settings", "device"]) {
      const part = x[s]; if (part === undefined) continue;
      if (!part || typeof part !== "object" || Array.isArray(part)) { if (strict) return null; continue; }
      for (const k of Object.keys(part)) { if (valid(s, k, part[k])) out[s][k] = clone(part[k]); else if (strict) return null; else if (bad) bad.push(s + ":" + k); }
    }
    return out;
  }
  const userMap = () => { const m = S.settings[KEY]; return m && typeof m === "object" && !Array.isArray(m) ? m : {}; };
  /** The user's own presets from settings (ids u…), each checked by cleanEntry, sorted by name. */
  const userList = () => Object.keys(userMap()).filter(id => /^u[\w-]{1,40}$/.test(id)).map(id => { const x = cleanEntry(userMap()[id], false); return x && Object.assign(x, { id, user: true, about: () => "" }); }).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
  const all = () => BUILT.concat([RESET], userList());
  const get = id => all().find(p => p.id === id) || null;
  const pick = p => (typeof p === "string" ? get(p) : p);
  /** The current value of every key a preset can set → {settings, device} (what "Save current settings" keeps). */
  function snapshot() {
    const out = { settings: {}, device: {} };
    entries(RESET).forEach(e => { out[e.scope][e.key] = clone(cur(e)); });
    return out;
  }
  /** Store (or with x empty, delete) the user preset id in S.settings.userPresets with an updatedAt stamp, removing the
   * key when no preset is left; saves and redraws Settings. */
  function writeUser(id, x) {
    const m = Object.assign({}, userMap()); if (x) m[id] = Object.assign({}, x, { updatedAt: Date.now() }); else delete m[id];
    if (Object.keys(m).length) S.settings[KEY] = m; else delete S.settings[KEY];
    saveSettings(); if (window.refreshSettings) window.refreshSettings();
  }
  /** Save a new user preset named name from data (default: a snapshot of the current settings). Refuses an empty name
   * or more than MAX_USER presets. Returns the new id or null. */
  function save(name, data) {
    name = cleanName(name); if (!name) return null;
    if (Object.keys(userMap()).length >= MAX_USER) { toast(T("full", "You have {n} presets, the most Trellis keeps. Delete one first.", { n: MAX_USER })); return null; }
    const id = "u" + newId().replace(/[^\w-]/g, "").slice(0, 30);
    writeUser(id, Object.assign({ name }, data || snapshot()));
    return id;
  }
  /** Rename a user preset. Returns false when the preset is missing or the name is empty. */
  function rename(id, name) { const x = userMap()[id]; name = cleanName(name); if (!x || !name) return false; writeUser(id, Object.assign({}, x, { name })); return true; }
  function remove(id) { const x = userMap()[id]; if (!x) return null; writeUser(id, null); return () => writeUser(id, x); }

  /* ---------- preset files: {format: "trellis-preset", version: 1, name, exportedAt, app, settings, device} ---------- */
  function fileText(id) {
    const p = get(id); if (!p) return null;
    const sorted = o => Object.keys(o).sort().reduce((r, k) => { r[k] = o[k]; return r; }, {});
    let data; if (p.user) data = { settings: p.settings, device: p.device };
    else { data = { settings: {}, device: {} }; entries(p).forEach(e => { data[e.scope][e.key] = e.value; }); }
    return JSON.stringify({ format: FORMAT, version: VERSION, name: nameOf(p), exportedAt: new Date().toISOString(), app: String(TRELLIS_VERSION), settings: sorted(data.settings), device: sorted(data.device) }, null, 2) + "\n";
  }
  const TOP = ["format", "version", "name", "exportedAt", "app", "settings", "device", "choices"];
  /** Preset file text → {ok: false, error} | {ok: true, preset: {name, settings, device}, skipped: [keys], newer}. Refuses a
   *  file that names a secret or library data anywhere (nothing is imported); unknown keys and values that fail their shape
   *  are skipped and listed. */
  function readFile(src) {
    if (typeof src !== "string" || src.length > MAX_FILE) return { ok: false, error: LX("sf.tooBig", "This file is too large for a settings file.") };
    const r = SafeJSON.parse(src, { maxBytes: MAX_FILE, maxDepth: 8, maxNodes: 5000, want: "object" });
    if (!r.ok) return { ok: false, error: LX("sf.badJson", "This file couldn't be read as JSON.") };
    const f = r.value;
    if (f.format !== FORMAT) return { ok: false, error: T("badFile", "This isn't a Trellis preset file.") };
    if (!Number.isInteger(f.version) || f.version < 1) return { ok: false, error: LX("sf.badVersion", "This settings file's version isn't supported.") };
    const lib = k => SF_DENY.test(k) || (library(k) && !rowOfKey("settings", k)) || ["tasks", "projects", "pages", "tombstones", "settingsMeta"].includes(k);
    const hostile = Object.keys(f).some(lib) || ["settings", "device", "choices"].some(s => f[s] && typeof f[s] === "object" && Object.keys(f[s]).some(lib));
    if (hostile || r.dropped.length) return { ok: false, error: T("refused", "This file holds things a preset can't carry (passwords, keys or library data), so nothing was imported.") };
    const skipped = Object.keys(f).filter(k => !TOP.includes(k));
    const x = { name: cleanName(f.name) || T("untitled", "Imported preset"), settings: {}, device: {} };
    if (f.choices && typeof f.choices === "object" && !Array.isArray(f.choices)) Object.keys(f.choices).forEach(id => { const c = byId(id); if (!c) { skipped.push("choices:" + id); return; } const [s, k] = ROW_KEY(c); if (valid(s, k, f.choices[id])) x[s][k] = clone(f.choices[id]); else skipped.push("choices:" + id); });
    ["settings", "device"].forEach(s => { const part = f[s]; if (part === undefined || part === null) return; if (typeof part !== "object" || Array.isArray(part)) { skipped.push(s); return; }
      Object.keys(part).forEach(k => { if (valid(s, k, part[k])) x[s][k] = clone(part[k]); else skipped.push(s + ":" + k); }); });
    return { ok: true, preset: x, skipped, newer: f.version > VERSION };
  }
  /** Show an import error in a modal; returns the read result unchanged. */
  const fail = r => { openModal(`<h2>${esc(T("import", "Import a preset"))}</h2><p class="fl-err" role="alert">${esc(r.error)}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.close"))}</button></div>`); return r; };
  /** Import a preset file's text: read and check it (readFile), save its valid settings as a new user preset and toast
   * what was imported and skipped. Returns the read result with the new id (null when nothing was saved). */
  function importText(src) {
    const r = readFile(src); if (!r.ok) return fail(r);
    const n = Object.keys(r.preset.settings).length + Object.keys(r.preset.device).length;
    if (!n) { toast(LX("sf.none", "Nothing to change: these settings already match yours.")); return Object.assign(r, { id: null }); }
    const id = save(r.preset.name, { settings: r.preset.settings, device: r.preset.device });
    if (id) toast(T("imported", "Imported “{name}”: {n} settings ({skipped} skipped)", { name: r.preset.name, n, skipped: r.skipped.length }));
    return Object.assign(r, { id });
  }

  /* ---------- labels ---------- */
  const AREAS = [["capture", () => L("settings.cat.quickadd")], ["today", () => LX("cho.aToday", "Inbox and today")], ["tasks", () => LX("cho.aTasks", "Tasks and dates")], ["repeats", () => E("Repeats")], ["projects", () => L("nav.projects")],
    ["views", () => LX("cho.aViews", "Lists and sorting")], ["review", () => L("nav.review")], ["notes", () => E("Notes")], ["keys", () => L("settings.cat.keyboard")], ["time", () => LX("cho.aTime", "Time and reminders")], ["look", () => L("lf.title")]];
  const KEY_LABEL = { lookFeel: () => L("lf.title"), notesLook: () => L("lf.notesTitle"), keyPreset: () => LX("settings.keyPreset", "Shortcut preset"), density: () => E("Density"), dateFormat: () => L("mg.dateFmt"),
    priorities: () => E("Show priorities"), estimates: () => LX("settings.estimates", "Time estimates"), urgencyBadge: () => L("twb.u.badge"), focusLimit: () => E("Today's Focus limit"), reviewEvery: () => L("settings.reviewEvery"),
    reviewContexts: () => L("w13e.rvCtx"), navHidden: () => E("Sidebar") };
  const labelOf = c => { const r = c.e ? c.e.r : resolve(c.scope, c.key); return r && r.row ? r.row.label() : KEY_LABEL[c.key] ? KEY_LABEL[c.key]() : c.key; };
  const DATES = { iso: "2026-12-31", dmy: "31/12/2026", mdy: "12/31/2026", dmon: "31 Dec 2026" };
  /** A preset value as text for the preview list: the row option's label, On / Off, the mode, notes look, key preset or
   * density names, the date format and the review interval, else the raw value. */
  function valueOf(c, v) {
    const r = c.e ? c.e.r : resolve(c.scope, c.key);
    if (r && r.row) { const x = r.row.options.find(o => J(o.value) === J(v)); return x ? x.label() : v == null || v === "" ? "—" : String(v); }
    if (typeof v === "boolean") return E(v ? "On" : "Off");
    if (c.key === "lookFeel") return LF.MODES[v] ? LF.MODES[v].label() : String(v);
    if (c.key === "notesLook") return LF.NOTES[v] ? LF.NOTES[v].label() : String(v);
    if (c.key === "keyPreset") return ({ standard: L("settings.keyStandard"), vim: LX("settings.keyVim", "Vim"), emacs: LX("settings.keyEmacs", "Emacs") })[v] || KEY_PRESET_LABELS[v] || String(v);
    if (c.key === "density") return L("density." + v);
    if (c.key === "dateFormat") return v ? DATES[v] || String(v) : E("Automatic");
    if (c.key === "reviewEvery") return !v || (v.n === 1 && v.unit === "week") ? E("Every week") : `${v.n} × ${v.unit}`;
    if (c.key === "navHidden") { const cat = navCatalog(); return Array.isArray(v) && v.length ? v.map(k => (cat.items[k] ? cat.items[k].label : k)).join(", ") : "—"; }
    return v == null || v === "" ? "—" : typeof v === "object" ? J(v) : String(v);
  }
  const nameOf = p => (p.reset ? p.label() : p.name);

  /* ---------- the confirm step ---------- */
  let PREVIEW = null;
  /** For a preset that names an Inbox mode different from the active workspace's: a note with a link to the Inbox mode
   * control (the mode is a workspace record, so the preset does not change it). */
  function inboxNote(p) {
    if (!p.inbox) return "";
    let now = null; try { now = Engine.liveInbox(Store.all("projects"), wsActive()) ? "project" : "status"; } catch (x) { return ""; }
    return now === p.inbox ? "" : `<p class="pst-ibx muted">${esc(L("ibx.as"))} ${esc(L("ibx." + p.inbox))} (${esc(p.name)}) <button type="button" class="btn sm" data-act="cho-link" data-v="ibx-mode">${esc(E("Open"))}</button></p>`;
  }
  /** Open the confirm step: every change grouped by area, current → new, a box each. → the plan */
  function preview(id) {
    const p = pick(id); if (!p) return [];
    const ch = plan(p); PREVIEW = { id: p.id, ids: ch.map(c => c.id) };
    const title = p.user || p.reset ? nameOf(p) : LX("cho.ofTitle", "Work like {tool}", { tool: p.name });
    const groups = AREAS.map(([a, lab]) => { const rs = ch.filter(c => c.area === a); return rs.length ? `<fieldset class="pst-area"><legend>${esc(lab())}</legend>${rs.map(c => `<label class="switch pst-pl"><input type="checkbox" checked data-pst-pick="${esc(c.id)}"><span>${esc(labelOf(c))}<div class="sub">${esc(valueOf(c, c.from))} → <b>${esc(valueOf(c, c.to))}</b></div></span></label>`).join("")}</fieldset>` : ""; }).join("");
    openModal(`<div class="pst-offer cho-offer"><h2 id="pstT">${esc(title)}</h2>${ch.length ? `<p class="muted">${esc(LX("cho.ofSub", "Untick what you want to keep."))} ${esc(T("changes", "{count, plural, one {Changes # setting} other {Changes # settings}}", { count: ch.length }))}</p><div class="stack pst-list" role="group" aria-labelledby="pstT">${groups}</div>` : `<p class="muted">${esc(LX("cho.ofNone", "You already work this way."))}</p>`}${inboxNote(p)}
      <div class="row-btns">${ch.length ? `<button type="button" class="btn primary" data-act="pst-apply">${esc(L("sf.apply"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(ch.length ? L("common.cancel") : L("common.close"))}</button></div></div>`);
    return ch;
  }
  ACT["pst-preview"] = el => preview(el.dataset.v);
  ACT["pst-apply"] = () => {
    const pv = PREVIEW; PREVIEW = null; if (!pv) return;
    const ids = [...document.querySelectorAll("#modalWrap [data-pst-pick]:checked")].map(el => el.dataset.pstPick).filter(id => pv.ids.includes(id));
    closeModal(); if (!ids.length) return;
    const n = plan(pv.id, ids).length; const undo = apply(pv.id, ids);
    if (undo) toast(T("applied", "{count, plural, one {Changed # setting} other {Changed # settings}}", { count: n }), undo, true);
    askInbox(get(pv.id));
  };
  /** After applying a tool preset whose Inbox works the other way (Super Productivity, Vikunja: a project), offer the switch
   *  (js/projects/inbox-project.js asks with the counts; Cancel keeps the Inbox as it is). */
  function askInbox(p) {
    if (!p || !p.inbox) return;
    try { if ((Engine.liveInbox(Store.all("projects"), wsActive()) ? "project" : "status") === p.inbox) return; } catch (x) { return; }
    lzJS("projects/inbox-project").then(() => TrellisInbox.ask(p.inbox), () => {});
  }
  ACT["form:pst-save"] = f => { const id = save(f.name.value); if (id) toast(T("saved", "Saved “{name}”", { name: cleanName(f.name.value) })); };
  ACT["pst-ren"] = el => { const p = get(el.dataset.v); if (!p) return;
    openModal(`<h2>${esc(E("Rename"))}</h2><form class="stack" data-form="pst-ren" data-id="${esc(p.id)}"><label class="lbl">${esc(E("Name"))}<input class="ctl" name="name" maxlength="60" required value="${esc(p.name)}" autocomplete="off"></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button class="btn primary">${esc(E("Save"))}</button></div></form>`); };
  ACT["form:pst-ren"] = f => { rename(f.dataset.id, f.name.value); closeModal(); };
  ACT["pst-del"] = el => { const p = get(el.dataset.v); const undo = p && remove(p.id); if (undo) toast(T("deleted", "Deleted “{name}”", { name: p.name }), undo); };
  ACT["pst-export"] = el => { const t = fileText(el.dataset.v); if (t) IOXUI.deliver("trellis-preset-" + (get(el.dataset.v).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset") + ".json", t, "application/json"); };
  ACT["pst-import"] = el => { const f = el.files && el.files[0]; el.value = ""; if (!f) return; if (f.size > MAX_FILE) { fail({ ok: false, error: LX("sf.tooBig", "This file is too large for a settings file.") }); return; } lzJS("io/settings-file").then(() => f.text()).then(importText); }; // its library deny-list

  /* ---------- the page (Settings → Choose how Trellis works → Presets) ---------- */
  function card(p) {
    const n = plan(p).length, m = matches(p);
    return `<div class="pst-card" data-pst="${esc(p.id)}"><b class="pst-nm">${esc(nameOf(p))}</b>${p.about() ? `<span class="sub">${esc(p.about())}</span>` : ""}
      <span class="pst-n muted">${esc(n ? T("changes", "{count, plural, one {Changes # setting} other {Changes # settings}}", { count: n }) : LX("cho.ofNone", "You already work this way."))} · ${esc(T("of", "{n} of {total} match", { n: m.n, total: m.total }))}</span>
      <span class="pst-btns"><button type="button" class="btn sm" data-act="pst-preview" data-v="${esc(p.id)}" aria-label="${esc(E("Preview") + ": " + nameOf(p))}">${esc(E("Preview"))}</button>${p.user ? `<button type="button" class="btn sm" data-act="pst-ren" data-v="${esc(p.id)}" aria-label="${esc(E("Rename") + ": " + p.name)}">${esc(E("Rename"))}</button><button type="button" class="btn sm" data-act="pst-export" data-v="${esc(p.id)}" aria-label="${esc(E("Export") + ": " + p.name)}">${esc(E("Export"))}</button><button type="button" class="btn sm" data-act="pst-del" data-v="${esc(p.id)}" aria-label="${esc(E("Delete") + ": " + p.name)}">${esc(E("Delete"))}</button>` : ""}</span></div>`;
  }
  /** The Presets screen: intro, the closest matching preset, cards for the built-in presets and Reset, the user's own
   * presets, and the save and import controls. */
  function html() {
    const c = closest(); const mine = userList();
    return `<p class="muted pst-intro">${esc(T("intro", "Work like another app in one step, or keep your own settings as a preset."))}</p>
      ${c ? `<p class="pst-close" role="status">${esc(T("match", "Matches {name}: {n} of {total} settings", { name: c.name, n: c.n, total: c.total }))}</p>` : ""}
      <div class="pst-grid">${BUILT.concat([RESET]).map(card).join("")}</div>
      <h4 class="pst-h">${esc(T("yours", "Your presets"))}</h4>
      ${mine.length ? `<div class="pst-grid">${mine.map(card).join("")}</div>` : ""}
      <form class="pst-save" data-form="pst-save"><label class="lbl">${esc(E("Name"))}<input class="ctl" name="name" id="pst-name" maxlength="60" required autocomplete="off"></label><button class="btn sm">${esc(T("save", "Save current settings as a preset"))}</button>
      <label class="btn sm pst-imp">${esc(T("import", "Import a preset"))}<input type="file" hidden accept=".json,application/json" data-act-change="pst-import" aria-label="${esc(T("import", "Import a preset"))}"></label></form>`;
  }
  addStyle(`.pst-intro{margin:0 0 6px}.pst-close{margin:0 0 10px;font-weight:600}.pst-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:8px}
.pst-card{border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:4px;background:var(--surface);color:var(--text);min-width:0}.pst-card .sub,.pst-n{font-size:12px;overflow-wrap:anywhere}
.pst-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:4px}.pst-h{margin:16px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.pst-save{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:8px}.pst-save .lbl{flex:1 1 180px;min-width:0}.pst-imp{cursor:pointer}
.pst-list{max-height:55vh;overflow:auto}.pst-area{border:0;padding:0;margin:0 0 8px;min-width:0}.pst-area legend{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:0;margin:4px 0}.pst-pl .sub b{color:var(--text)}.pst-ibx{display:flex;flex-wrap:wrap;gap:6px;align-items:center}`);

  /* the settings file carries the user's presets, each checked as strictly as on import */
  SettingsFile.allow(KEY, { type: "object", values: { type: "object", test: x => !!cleanEntry(x, true) }, test: m => Object.keys(m).length <= MAX_USER && Object.keys(m).every(k => /^u[\w-]{1,40}$/.test(k)) }, { label: () => T("yours", "Your presets") });

  return Object.freeze({ FORMAT, VERSION, KEY, builtins: () => BUILT.concat([RESET]), list: all, get, entries, valid, resolve, plan, apply, matches, closest, preview, html,
    user: Object.freeze({ list: userList, save, rename, remove, snapshot, clean: cleanEntry }), fileText, readFile, importText });
})();
