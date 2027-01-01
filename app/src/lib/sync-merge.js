/* Trellis sync merge: the pure snapshot merge shared by the app and the sync server (docs/REFACTOR-PLAN.md section 5,
 * "the pure merge kept in lib/"; CONTRACT.md "Store contract"). No I/O, no globals besides its own name: a classic script
 * in the page (index.html loads it before js/sync/sync.js, which re-exports everything as TrellisSync) and a CommonJS module in
 * Node (app tests via js/sync/sync.js; the server via server/vendor/sync-merge.js, copied by `node scripts/vendor.js ../app`).
 *
 * Snapshot format, merge rules, settings groups, page block merge: see the header of js/sync/sync.js.
 *   buildSnapshotFrom(state, meta, now)   local state → {snapshot, meta} (settingsMeta stamping, settings tombstones)
 *   trackAfterApply(meta, merged)          remember what a merged snapshot applied, so it is not taken for a local edit
 *   mergeSnapshots(a, b, {now, since, gc}) → {snapshot, stats}; symmetric records, stats relative to a
 *   planApply(state, merged, {skip, base}) → what to write locally so state matches merged
 *   diffStats, pick / pickPage, pageUnits / joinUnits / stampPageBlocks / mergePageBodies, clampFuture, validSnapshot,
 *   dropProtoKeys, skippedKeys, SYNC_KEYS, SYNC_GROUPS, FORMAT, VERSION, TTL, SKEW_MS
 *   pickRecord(x, y, coll)                 one record's merge: per field when both copies carry valid clocks (_clk), else
 *                                          pick / pickPage (the whole-record rule); clkOf, cleanClk, gcClk / gcRecord (step P5), validClock,
 *                                          clampClock */
import CF from "./crdt-fields.js";
// CRDT step 2: nested arrays merged per item (lib/crdt-fields.js: a global loaded right before this file in the page, a
// CommonJS module next to it in Node and in the server's vendor/)
// @ts-ignore: neither name is known to the type check of this module
const FORMAT = "trellis-sync", VERSION = 1;
/* Personal behaviour choices (Settings → Choose how Trellis works, js/settings/choices.js) that no other group carries: they
   follow the user to their own devices (group "choices", on by default) and never into a shared space (spaces skip SYNC_KEYS).
   Not in js/projects/workspace-isolation.js PREF_KEYS: a workspace with its own settings does not override them. */
const CHOICE_KEYS = ["filterDialect", "plainDateMeans", "defaultRepeatStrategy", "defaultRepeatMode", "nextActionPrompt", "todayModel", "myDayCarryOver", "parentComplete", "defaultProjectFlow", "listOrder", "floatToTop", "staleDays", "linkStyle", "undoModel",
  "keyPreset", "confirmDelete", "plannedOverdue", "completeSubtasks", "keepTrackingOnDone", "logbookMove", "lookFeel", "autoMyDay", "toProjExpand", "starredTop", "spvAddTop", "detectDates", "cleanDates", "hideEmptySmart", "defaultView", "rowPlay", "mdTitles", "completeSound", "magicPlus", "suggestDays", "cycleAutoRollover", "spvRemOff", "includeFocusStep", "badgeCount", "defaultDueTime", "userPresets",
  "pasteLinesDirect", "shareLiteral", "searchTrash", "filterIncludeEmpty", "warnUnfinishedDay", // round 10 tool defaults (C08, C08b, C29b, C45, C72)
  "defaultRelation", "alwaysShowBucketCount", "projectLabels", // wave G: Vikunja T18 / V26, Plane 104 (C26, C47, C41)
  "dueCountdown", // deadlines as days left in any look (C78, Things 26)
  // Settings → Choose how Trellis works → Features: which optional Lazy groups load (js/core/ui-base.js Lazy; CONTRACT.md section 5 "Lazy groups")
  "featOffice", "featTaskwarrior", "featZettelkasten",
  "featActivity", "featGallery", "featReports", "featWhiteboard", "featConnectors", "featObsidian",
  "featImporters", "featCalSync", "featPlaneHome",
  "featDocsHistory", "featPublish", "featDocComments", "featDocsAI", "featTimeTracking", "featPlugins", "featAI", "featPlaces"];
const SYNC_KEYS = ["contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log", "tagHold", "tagDropped", "countdowns",
  // js/projects/workspaces.js, js/projects/tags.js, js/projects/inbox-sections.js, js/calendar/holiday-repeats.js: workspaces, label/tag details, tag order, Inbox sections, Forecast tag, holiday calendar
  "workspaces", "tagMeta", "tagOrder", "inboxSections", "forecastTag", "holidayCountry", "holidayDates",
  // js/views/karma-and-filter-colors.js: the quick-add syntax style, so the sync server parses captures (REST input, MCP, e-mail-in, webhook) the same way
  "quickAddMode",
  // js/settings/key-rebinding.js, js/settings/list-themes.js, js/tasks/editor-layout.js, js/tasks/quick-add-tokens.js: per-key shortcuts, list themes (My Day and other built-in lists), task editor layout, quick-add token switches
  "keyMap", "listThemes", "editorLayout", "qaTokens",
  // js/integrations/plugins-api.js, js/tasks/rich-notes.js: plug-ins shared on purpose (each device still has to allow them), list background photos (small JPEGs)
  "syncedPlugins", "bgPhotos",
  // js/tasks/tracking-presence.js: which device is tracking time right now (each device writes only its own entry; SP-X05)
  "trackPresence",
  // js/notes/pages.js: document pages ({id: page}); merged per page id like any settings map, purged pages travel as settings tombstones
  "pages",
  // js/notes/zettel.js: Zettelkasten mode switch, per-workspace choices, note-ID style and word limit
  "zk",
  // js/notes/search.js, js/notes/citations.js: saved searches, the citation library (CSL-JSON items by cite key) and the citation style
  "w11sSaved", "w11sBib", "w11sStyle",
  // js/taskwarrior/shortcuts.js: user shortcuts 1–9 and their scripts (their keys travel in keyMap)
  "userShortcuts",
  // js/taskwarrior/contexts.js: Taskwarrior contexts [{id, name, filter}], merged per context id; the command line's
  // `trellis context` reads and writes the same list on the sync server (server/src/trellis.js defineContext)
  "twContexts",
  // js/projects/bookmark-link.js: the messages of two desktop computers linking to each other (public text; merged per entry)
  "bookmarkLink",
  // js/io/io-look.js: the app wallpaper ({bg, dim}; a photo it names travels in bgPhotos)
  "wallpaper",
  // js/plane/dashboards.js: named dashboards and their widget grids (merged per dashboard id)
  "dashboards",
  // js/review/agendas.js: agendas (per person or meeting, with their history) and the user's agenda templates (merged per id)
  "agendas", "agendaTemplates",
  // js/spaces/spaces.js: this member's own My Day / Focus / Pin / list ranks of shared spaces' tasks (C68; per field entry)
  "memberView",
  "spaceAccounts",
  // optional settings groups (Settings → Sync → "Choose which settings sync"; off by default, see SYNC_GROUPS)
  "focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute", "projectDeleteTasks", "reviewContexts",
  "language", "priorityStyle", "dateFormat", "calendarSystem", "density", "estimateStyle", "weekStart", "showFutureRecurrence", "upcomingRepeats",
  // js/settings/choices.js: the "choices" group below
  ...CHOICE_KEYS];
/* Settings groups a device can choose to sync (Mindwtr "settings sync options"). Keys not in any group (areas, people,
   workspaces, Inbox sections, boards …) are library data and always sync. A device with a group off neither sends nor
   applies its keys (meta.syncGroups = {group: bool}); `on` is the default. */
const SYNC_GROUPS = [
  { id: "tags", on: true, keys: ["contexts", "tagColors", "tagHold", "tagDropped", "tagMeta", "tagOrder", "forecastTag"] },
  { id: "filters", on: true, keys: ["filters"] },
  { id: "stats", on: true, keys: ["log", "metrics", "counters"] },
  { id: "gtd", on: false, keys: ["focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute", "projectDeleteTasks", "reviewContexts"] },
  { id: "appearance", on: false, keys: ["language", "priorityStyle", "dateFormat", "calendarSystem", "density", "estimateStyle"] },
  { id: "calendar", on: false, keys: ["weekStart", "showFutureRecurrence", "upcomingRepeats", "holidayCountry", "holidayDates"] },
  { id: "choices", on: true, keys: CHOICE_KEYS },
];
/** Keys this device does not sync, from its group choices (meta.syncGroups). @param {any} groups */
function skippedKeys(groups) {
  const g = groups && typeof groups === "object" ? groups : {}; const out = /** @type {string[]} */ ([]);
  SYNC_GROUPS.forEach(x => { if (!(x.id in g ? !!g[x.id] : x.on)) out.push(...x.keys); });
  return out;
}
const DATE_KEYS = /** @type {Record<string, boolean>} */ ({ log: true, metrics: true });
const TTL = 90 * 864e5;
/** The record collections. */
const COLLS = ["tasks", "projects", "pages"];
/** @param {any} o @param {any} k */
const hop = (o, k) => Object.hasOwn(o, k);
/** @param {any} o */
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
/** @param {any} o */
const J0 = o => JSON.stringify(o === undefined ? null : o);
/* While mergeSnapshots runs, each record's JSON is computed once (wave 11 perf: a no-op merge of 15,000 records serialised
   every record three or four times). The memo lives for one merge only: records are not changed during it. */
let JM = /** @type {WeakMap<object, string> | null} */ (null);
/** @param {any} o */
const J = o => { if (!JM || !o || typeof o !== "object") return J0(o); let v = JM.get(o); if (v === undefined) { v = J0(o); JM.set(o, v); } return v; };
/** @param {any} v */
const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
/* ---------- future-timestamp clamp (clock skew / hostile writer; mirrors server/src/merge.js clampFuture) ----------
   With E2E or file sync no server can clamp, so the merge does: every time more than SKEW_MS ahead of now is taken as now
   (record updatedAt / deletedAt / createdAt / tsdAt, ISO strings too; tombstones; savedAt; settingsMeta; settings
   tombstones; settings item updatedAt; page block stamps). Unclamped, one far-future time won every merge for ever: a
   record edit nobody could override, a tombstone that never expired and beat every re-creation, a pinned setting. Both
   sides are clamped, so a value stored before this check heals at the next merge. */
const SKEW_MS = 5 * 60 * 1000;
/** @param {any} v */
const timeOf = v => (typeof v === "number" ? num(v) : typeof v === "string" && v ? (Date.parse(v) || 0) : 0);
/** @param {any} v @param {number} now */
const clampTime = (v, now) => (num(v) > now + SKEW_MS ? now : v);
/** Tombstone times as epoch ms: ISO strings (accepted by the server) are parsed, unreadable values dropped, so a purge is never lost to a NaN compare. @param {Record<string, any>} m */
function tombMs(m) {
  let copy = null;
  for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && isFinite(v)) continue; const t = typeof v === "string" ? Date.parse(v) : NaN; copy = copy || { ...m }; if (isFinite(t)) copy[k] = t; else delete copy[k]; }
  return copy || m;
}
/** {key: ms} with values more than SKEW_MS ahead clamped to now (a copy when anything changed, else the same object). @param {any} m @param {number} now @param {boolean} [signed] */
function clampMap(m, now, signed) {
  if (!m || typeof m !== "object") return m; let copy = null;
  for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && Math.abs(v) > now + SKEW_MS) { copy = copy || { ...m }; copy[k] = signed && v < 0 ? -now : now; } }
  return copy || m;
}
const REC_TIMES = ["updatedAt", "deletedAt", "createdAt", "tsdAt"];
/** @param {any} r @param {number} now @param {string} coll @param {any} gc */
function clampRecord(r, now, coll, gc) {
  if (!r || typeof r !== "object") return r; let o = null;
  for (const k of REC_TIMES) if (timeOf(r[k]) > now + SKEW_MS) { o = o || { ...r }; o[k] = now; }
  if (r.blk && typeof r.blk === "object") { const b = clampMap(r.blk, now, true); if (b !== r.blk) { o = o || { ...r }; o.blk = b; } }
  if (r._clk !== undefined) { const c = cleanClk(r._clk, now, coll, o || r, gc); if (c !== r._clk) { o = o || { ...r }; if (c === undefined) delete o._clk; else o._clk = c; } }
  return o || r;
}

/* ---------- per-field clocks (CRDT step 1; CONTRACT.md "Per-field clocks") ----------
   A record written by a client with per-field clocks carries _clk = {field: hlc, "@": updatedAt}: hlc is the hybrid
   logical clock (lib/hlc.js: 9 base-36 characters of milliseconds, 4 of counter, 1-16 of node id; string order = time
   order) of the last local edit of that field; "@" is the record's updatedAt when the clocks were last written. A copy
   whose "@" differs from its updatedAt was edited afterwards by something that does not write clocks (an older client,
   the sync server's REST API): its clocks are stale, and it counts as a copy without clocks (clkOf → null).
   Untrusted input (cleanClk, run by clampFuture on both sides of every merge): _clk that is not a plain object or has more
   than MAX_CLK_KEYS keys is dropped (the record merges by the whole-record rule); an entry whose key is not a plain field
   name (prototype keys, longer than MAX_CLK_KEY_LEN) or whose value is not an HLC is dropped; an HLC more than SKEW_MS
   ahead of now is clamped to now (counter 0, same node), like every other time (clampFuture); "@" must be a finite
   number >= 0 and is clamped like updatedAt, so a clamped record keeps a matching "@".
   CRDT step 2 (lib/crdt-fields.js): keys with ".", "#", "$" or "^" are family entries of a nested array ("steps.<id>",
   "steps^", "steps$"); they must match CF's strict pattern and value grammar (CF.cleanEntry), else they are dropped; at
   most CF.MAX_TOMBS tombstones per field are kept (CF.capTombs, newest first) and a field with more than
   CF.MAX_FIELD_ENTRIES entries loses them all (it merges as one value); a tombstone for an item the record's value holds is
   dropped (CF.reconcile, R5-01). */
const CLK_RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
const MAX_CLK_KEYS = CF.MAX_CLK_KEYS, MAX_CLK_KEY_LEN = 64;
/** @param {any} h */
const validClock = h => typeof h === "string" && h.length <= 29 && CLK_RE.test(h);
/** An HLC more than SKEW_MS ahead of now as now (counter 0, same node; lib/hlc.js clamp). @param {string} h @param {number} now */
function clampClock(h, now) {
  return !validClock(h) || parseInt(h.slice(0, 9), 36) <= now + SKEW_MS ? h : msHlc(now) + h.slice(13);
}
/** The first 13 characters of an HLC at time t (ms), counter 0; the node follows. @param {number} t */
const msHlc = t => { const s = Math.max(0, Math.floor(t)).toString(36); return (s.length >= 9 ? s.slice(-9) : "0".repeat(9 - s.length) + s) + "0000"; };
/** Sanitised _clk (see above): the same object when nothing changed, a cleaned copy, or undefined (drop it). With coll and
    rec (the record it belongs to, its times already clamped; clampFuture), entries that contradict the value go too
    (CF.reconcile: a tombstone for an item the value holds, R5-01), but only while the clocks are current ("@" = the
    record's updatedAt). Stale clocks are not used by the merge (clkOf), and an older client that edited the value after
    them keeps them as they are: had the merge rewritten them, that client's copy and the rewritten one would differ
    only in _clk with the same updatedAt, the older client's whole-record rule could keep its own copy by the content
    order while every newer device rewrote it again, and the group never settled (crdt-converge CC-08). @param {any} c @param {number} now @param {string} coll @param {any} rec @param {any} gc */
function cleanClk(c, now, coll, rec, gc) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return undefined;
  const ks = Object.keys(c); if (ks.length > CF.clkCap(coll) + 1) return undefined; // pages hold more (edgeless boards: CF.CLK_CAPS)
  let o = null;
  for (const k of ks) {
    const v = c[k]; let nv;
    if (k === "@") nv = typeof v === "number" && isFinite(v) && v >= 0 ? clampTime(v, now) : undefined;
    else {
      const p = CF.parseKey(k); // a family entry of a nested array (lib/crdt-fields.js), a malformed one (false), or a field
      if (p === false) nv = undefined;
      else if (p) nv = CF.cleanEntry(p, v, (/** @type {string} */ h) => clampClock(h, now));
      else nv = UNSAFE_KEY(k) || k.length > MAX_CLK_KEY_LEN || !validClock(v) ? undefined : clampClock(v, now);
    }
    if (nv !== v) { o = o || { ...c }; if (nv === undefined) delete o[k]; else o[k] = nv; }
  }
  const t = CF.capTombs(o || c, coll);
  // R5-01: no tombstone for an item the record's value holds (current clocks only, see above)
  const cur = !!(coll && rec && t && t["@"] === timeOf(rec.updatedAt));
  const r = cur ? CF.reconcile(coll, rec, t) : t;
  return cur && gc ? gcClk(r, gc, coll + "\0" + rec.id) : r;
}
/* Step P5 (CONTRACT.md "Tombstone watermark"): gc = {below: Map(node → ms)} drops an item / block tombstone whose removal
   (node n, time t) has t < below(n) − SKEW_MS: every device counted applied it. Current clocks only. */
/** @param {string} k @param {any} v @param {any} gc */
function gcTomb(k, v, gc) {
  if (typeof v !== "string" || v[0] !== "~" || !/[.#]/.test(k)) return false;
  const i = v.indexOf("~", 1); const del = i < 0 ? v.slice(1) : v.slice(1, i);
  if (!validClock(del)) return false;
  const w = gc.below.get(del.slice(13));
  return typeof w === "number" && parseInt(del.slice(0, 9), 36) < w - SKEW_MS;
}
/** gc.only (red team R16-06): "coll|id|key|value" (NUL-separated) of the tombstones the other side of a merge holds too;
    a tombstone the merge delivers (new to this device) is never collected in the merge that brings it.
    @param {any} c @param {any} gc @param {string} [tag] */
function gcClk(c, gc, tag) {
  if (!c || typeof c !== "object" || !gc || !(gc.below instanceof Map) || !gc.below.size) return c; let o = null;
  for (const k of Object.keys(c)) if (gcTomb(k, c[k], gc) && !(gc.only && !gc.only.has(tag + "\0" + k + "\0" + c[k]))) { o = o || { ...c }; delete o[k]; }
  return o || c;
}
/** The item and block tombstones a snapshot's records hold, as gc.only keys. @param {any} s */
function tombsOf(s) {
  const out = new Set();
  for (const col of COLLS) {
    const c = s && s[col]; if (!c || typeof c !== "object") continue;
    for (const id of Object.keys(c)) { const k = c[id] && c[id]._clk; if (!k || typeof k !== "object") continue; for (const f of Object.keys(k)) { const v = k[f]; if (typeof v === "string" && v[0] === "~" && /[.#]/.test(f)) out.add(col + "\0" + c[id].id + "\0" + f + "\0" + v); } }
  }
  return out;
}
/** @param {any} rec @param {any} gc */
function gcRecord(rec, gc) {
  const c = clkOf(rec); if (!c || !gc) return rec;
  const g = gcClk(c, gc); return g === c ? rec : Object.assign({}, rec, { _clk: g });
}
/** The record's clocks when they are current ("@" = updatedAt), else null (no clocks, or stale: see above). @param {any} r */
function clkOf(r) {
  const c = r && r._clk;
  if (!c || typeof c !== "object" || Array.isArray(c) || typeof c["@"] !== "number") return null;
  return c["@"] === timeOf(r.updatedAt) ? c : null;
}
/* Fields that never merge by their own clock: id, the clocks themselves, updatedAt (the merged copy takes the newer),
   deletedAt (a copy with it merges by the whole-record rule), and tracked time (tsd / timeSpent / tsdAt merge on their
   own stamp tsdAt, withTime). Page bodies (and their block stamps blk) keep the block merge where it applies. */
const CLOCK_SKIP = /** @type {Record<string, number>} */ ({ id: 1, _clk: 1, updatedAt: 1, deletedAt: 1, tsd: 1, timeSpent: 1, tsdAt: 1 });
const ABSENT = "\u0000";
/**
 * Merge two copies of one record (coll "tasks" | "projects" | "pages"). Per field when both are live and both carry
 * current clocks (clkOf): each field comes from the copy whose clock for it is higher; a field neither copy stamped
 * differently (equal clocks, both missing) comes from the copy with the newer operation time, then the larger JSON, so
 * every device picks the same; a page body keeps the block merge (mergePageBodies) when it applies, else follows its
 * clock like any field. A result equal to the copy with the newer operation time (fields and clocks) is that copy;
 * otherwise its updatedAt is 1 ms past both copies' operation times (see below), its clocks the per-field maximum and
 * "@" its updatedAt.
 * Otherwise (a deleted copy, a copy without clocks or with stale ones, one copy only) exactly the whole-record rule:
 * pick, or pickPage for pages.
 @param {any} x @param {any} y @param {string} coll */
function pickRecord(x, y, coll) {
  const base = coll === "pages" ? pickPage(x, y) : pick(x, y);
  if (!x || !y || x.deletedAt || y.deletedAt) return base;
  const cx = clkOf(x), cy = clkOf(y);
  if (!cx || !cy || J(x) === J(y)) return base;
  const ox = opTime(x), oy = opTime(y);
  /** @param {any} r @param {string} k */
  const val = (r, k) => (hop(r, k) ? J(r[k]) : ABSENT);
  const out = { ...base }; // values shared with the inputs (mergeSnapshots and planApply copy the result)
  const blockMerged = coll === "pages" && base !== x && base !== y;
  // CRDT step 2: nested arrays merge per item (CF.mergeField); fam = the result's family entries ("steps.<id>", …)
  const gx = CF.groups(cx), gy = CF.groups(cy);
  const X = { rec: x, clocks: cx, groups: gx }, Y = { rec: y, clocks: cy, groups: gy };
  // the result's clocks: the per-field maximum of the plain field clocks, then (below) the family entries
  /** @type {Record<string, any>} */ const clk = {};
  new Set([...Object.keys(cx), ...Object.keys(cy)]).forEach(k => { if (k === "@" || CF.isFamilyKey(k)) return; const a = validClock(cx[k]) ? cx[k] : "", b = validClock(cy[k]) ? cy[k] : ""; const m = a >= b ? a : b; if (m) clk[k] = m; });
  const fam = clk;
  const side = (/** @type {string} */ a, /** @type {string} */ b) => (ox !== oy ? (ox > oy ? "x" : "y") : a >= b ? "x" : "y");
  const keys = new Set(Object.keys(x)); Object.keys(y).forEach(k => keys.add(k));
  keys.forEach(k => {
    if (CLOCK_SKIP[k] || UNSAFE_KEY(k) || (coll === "pages" && k === "blk")) return;
    const kind = CF.kindOf(coll, k);
    if (kind) { const r = CF.mergeField(coll, k, x, y, gx, gy, side); if (r) { if (r.value === undefined) delete out[k]; else out[k] = r.value; Object.assign(fam, r.entries); return; } }
    if (coll === "pages" && k === "body" && blockMerged) return; // the block-merged body of pickPage
    const a = typeof cx[k] === "string" ? cx[k] : "", b = typeof cy[k] === "string" ? cy[k] : "";
    const vx = val(x, k), vy = val(y, k); let src = null;
    if (a !== b) src = a > b ? x : y;
    else if (vx !== vy) src = ox !== oy ? (ox > oy ? x : y) : vx >= vy ? x : y;
    // a family field merged as one value: its entries follow the value (equal values: the copy they describe)
    if (kind) Object.assign(fam, familyOf(coll, k, src ? (src === x ? X : Y) : familySide(coll, k, X, Y, side)));
    if (!src) return; // the same value (base has it)
    if (!hop(src, k)) delete out[k]; else out[k] = src[k];
  });
  if (coll === "pages" && (x.blk || y.blk)) out.blk = mergeBlk(x.blk, y.blk);
  CF.fit(clk, coll);
  /* Older clients pick whole records by operation time (pick), so the merged copy must be what they pick too, or a
     group with an older client never settles (it keeps an input; with encrypted sync it even writes it back):
     - the result is the copy whose operation time is strictly newer (same fields apart from updatedAt and tracked time,
       same clocks): that copy, unchanged;
     - it is both copies (they differ only in updatedAt or tracked time): the whole-record winner, as before;
     - otherwise (a real merge, or the result is the copy with the older operation time: a device with a slow clock
       edited it): the result with updatedAt 1 ms past both copies' operation times.
     Merging the result again with either copy then returns it unchanged. */
  const ex = sameSig(out, clk, x, cx), ey = sameSig(out, clk, y, cy);
  if (ex && ey) return base;
  if (ex && ox > oy) return x;
  if (ey && oy > ox) return y;
  out.updatedAt = Math.max(ox, oy) + 1;
  clk["@"] = out.updatedAt; out._clk = clk;
  return out;
}
/** Whether record o with clocks oc equals record r with clocks rc apart from updatedAt, tracked time and "@" (the same fields
    with the same JSON, undefined ones ignored; the same valid clock entries). Fields are compared by reference first: the
    merged copy shares its unchanged values with its inputs (red team R5-02: no whole-record serialisation). @param {any} o @param {any} oc @param {any} r @param {any} rc */
function sameSig(o, oc, r, rc) {
  /** @param {any} rec */
  const fk = rec => Object.keys(rec).filter(k => (!CLOCK_SKIP[k] || k === "deletedAt") && rec[k] !== undefined);
  const ka = fk(o); if (ka.length !== fk(r).length) return false;
  for (const k of ka) {
    const a = o[k], b = r[k]; if (a === b) continue;
    if (b === undefined || (typeof a === "string" && typeof b === "string") || !hop(r, k) || J(a) !== J(b)) return false;
  }
  /** @param {any} c */
  const ck = c => Object.keys(c).filter(k => k !== "@" && typeof c[k] === "string" && (CF.parseKey(k) || validClock(c[k])));
  const ca = ck(oc); if (ca.length !== ck(rc).length) return false;
  for (const k of ca) if (rc[k] !== oc[k]) return false;
  return true;
}
/** One of the two copies being merged: the record, its clocks and the family entries in them (CF.groups).
    @typedef {{rec: any, clocks: any, groups: any}} Copy */
/** Field k's family entries in the clocks of a copy, without a tombstone for an item its value holds (R5-01,
    CF.reconcileFamily), so the whole-value fallback never hands on a contradiction. @param {string} coll @param {string} k @param {Copy} copy */
function familyOf(coll, k, { rec, clocks, groups }) {
  const g = groups.get(k); const o = /** @type {Record<string, string>} */ ({});
  if (g) g.keys.forEach((/** @type {string} */ e) => { if (typeof clocks[e] === "string") o[e] = clocks[e]; });
  return g ? CF.reconcileFamily(coll, k, rec[k], o) : o;
}
/** Equal values and field clocks: the copy whose family entries describe the value, else the tie rule on the entries. @param {string} coll @param {string} k @param {Copy} X @param {Copy} Y @param {(a: string, b: string) => string} side */
function familySide(coll, k, X, Y, side) {
  const dx = CF.described(X.groups.get(k), X.rec[k]), dy = CF.described(Y.groups.get(k), Y.rec[k]);
  if (dx !== dy) return dx ? X : Y;
  return side(J0(familyOf(coll, k, X)), J0(familyOf(coll, k, Y))) === "x" ? X : Y;
}
/** @param {any} v @param {number} now */
function clampSetting(v, now) {
  /** @param {any} x */
  const item = x => (x && typeof x === "object" && !Array.isArray(x) && num(x.updatedAt) > now + SKEW_MS ? Object.assign({}, x, { updatedAt: now }) : x);
  if (Array.isArray(v)) { let ch = false; const o = v.map(x => { const y = item(x); if (y !== x) ch = true; return y; }); return ch ? o : v; }
  if (v && typeof v === "object") { let o = null; for (const k of Object.keys(v)) { const y = item(v[k]); if (y !== v[k]) { o = o || { ...v }; o[k] = y; } } return o || v; }
  return v;
}
/** Copy of a snapshot with every time more than SKEW_MS in the future clamped to now (copy-on-write; input untouched). @param {any} snap @param {number} now @param {any} gc */
function clampFuture(snap, now, gc) {
  if (!snap || typeof snap !== "object") return snap;
  const out = { ...snap };
  for (const col of COLLS) {
    const c = snap[col]; if (!c || typeof c !== "object") continue; let copy = null;
    for (const id of Object.keys(c)) { const r = clampRecord(c[id], now, col, gc); if (r !== c[id]) { copy = copy || { ...c }; copy[id] = r; } }
    if (copy) out[col] = copy;
  }
  if (num(snap.savedAt) > now + SKEW_MS) out.savedAt = now;
  if (snap.tombstones && typeof snap.tombstones === "object") out.tombstones = clampMap(tombMs(snap.tombstones), now);
  if (snap.settingsMeta && typeof snap.settingsMeta === "object") out.settingsMeta = clampMap(snap.settingsMeta, now);
  if (snap.settingsTombstones && typeof snap.settingsTombstones === "object") {
    let copy = null; for (const k of Object.keys(snap.settingsTombstones)) { const m = clampMap(snap.settingsTombstones[k], now); if (m !== snap.settingsTombstones[k]) { copy = copy || { ...snap.settingsTombstones }; copy[k] = m; } }
    if (copy) out.settingsTombstones = copy;
  }
  if (snap.settings && typeof snap.settings === "object") {
    let copy = null; for (const k of Object.keys(snap.settings)) { if (DATE_KEYS[k]) continue; const v = clampSetting(snap.settings[k], now); if (v !== snap.settings[k]) { copy = copy || { ...snap.settings }; copy[k] = v; } }
    if (copy) out.settings = copy;
  }
  return out;
}

/* ---------- settings items ---------- */
/** @param {string} key @param {any} val */
function itemsOf(key, val) {
  const m = new Map();
  if (Array.isArray(val)) val.forEach(x => { if (typeof x === "string") m.set(x, x); else if (x && x.id != null) m.set(String(x.id), x); });
  else if (val && typeof val === "object") Object.keys(val).forEach(k => m.set(k, val[k]));
  return m;
}
/** @param {string} key @param {any} val */
const isMapKey = (key, val) => !Array.isArray(val) && val && typeof val === "object";
/** @param {string} key @param {any} sample @param {[string, any][]} ordered */
function rebuild(key, sample, ordered) {
  if (isMapKey(key, sample)) { const o = /** @type {Record<string, any>} */ ({}); ordered.forEach(([k, v]) => { o[k] = v; }); return o; }
  return ordered.map(([, v]) => v);
}
/** @param {any} x @param {any} y @param {boolean} preferY */
function mergeMax(x, y, preferY) {
  if (typeof x === "number" && typeof y === "number") return Math.max(x, y);
  if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
    const o = /** @type {Record<string, any>} */ ({}); new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { o[k] = k in x && k in y ? mergeMax(x[k], y[k], preferY) : k in x ? clone(x[k]) : clone(y[k]); });
    return o;
  }
  if (x === undefined) return clone(y); if (y === undefined) return clone(x);
  return clone(preferY ? y : x);
}

/* ---------- snapshot building (pure) ---------- */
/** state {tasks, projects, settings}; meta {deviceId, deviceName, tombstones, settingsTrack, settingsTombstones,
 *  settingsEdits}. Returns {snapshot, meta}.
 *  settingsMeta[k] (refactor step 1.6): a key changed since the last build (its hash differs from settingsTrack) is
 *  stamped with the time it was edited, meta.settingsEdits[k] (js/sync/sync.js records it from the Store's settings events),
 *  when that time is known and newer than the key's previous stamp; otherwise (a write without a save, a client that
 *  records no edit times) with the time of this build, as before. Items removed from a list key take the same stamp as
 *  their settings tombstone. The snapshot format is unchanged: settingsMeta is {key: ms} either way and merges the same
 *  (the newer stamp wins), so older clients and the server read it as before. The keys this build handled leave
 *  meta.settingsEdits. @param {any} state @param {any} meta @param {number} now */
function buildSnapshotFrom(state, meta = {}, now = Date.now()) {
  ["tasks", "projects", "pages", "settings"].forEach(k => pruneDeep(state[k], MAX_DEPTH - 2)); // R4-01: the live state, from any path
  const st = state.settings || {}; const track = { ...meta.settingsTrack || {} }; const stombs = clone(meta.settingsTombstones || {}) || {};
  const settings = /** @type {Record<string, any>} */ ({}), settingsMeta = /** @type {Record<string, number>} */ ({}); const skip = skippedKeys(meta.syncGroups);
  const edits = meta.settingsEdits && typeof meta.settingsEdits === "object" ? meta.settingsEdits : {}; const leftEdits = { ...edits };
  SYNC_KEYS.forEach(k => {
    if (st[k] === undefined || skip.includes(k)) return;
    settings[k] = clone(st[k]);
    const h = J(st[k]); const tr = track[k]; const ids = [...itemsOf(k, st[k]).keys()];
    const edited = num(edits[k]); delete leftEdits[k];
    /** @type {number} */
    let stamp;
    if (!tr) stamp = 1; // never synced from this device: treat as old so established data elsewhere wins conflicts
    else if (tr.hash !== h) {
      stamp = edited > num(tr.stamp) && edited <= now ? edited : now; // the edit's time; unknown: this build's
      if (!DATE_KEYS[k]) { const cur = new Set(ids); (tr.ids || []).forEach((/** @type {string} */ id) => { if (!cur.has(id)) { stombs[k] = stombs[k] || {}; stombs[k][id] = stamp; } }); }
    } else stamp = tr.stamp || 1;
    if (stombs[k]) ids.forEach(id => { if (stombs[k][id] && stombs[k][id] < stamp) delete stombs[k][id]; });
    settingsMeta[k] = stamp; track[k] = { hash: h, stamp, ids };
  });
  const tombstones = /** @type {Record<string, any>} */ ({}); Object.entries(meta.tombstones || {}).forEach(([id, ts]) => { ts = clampTime(ts, now); if (now - ts <= TTL) tombstones[id] = ts; }); // far-future tombstones heal (clampFuture)
  pruneSettingsTombs(stombs, now);
  const snapshot = { format: FORMAT, version: VERSION, deviceId: meta.deviceId || "unknown", deviceName: meta.deviceName || "", savedAt: now, syncedAt: num((meta.sync || {}).lastSyncAt),
    tasks: clone(state.tasks || {}), projects: clone(state.projects || {}), pages: clone(state.pages || {}), tombstones, settings, settingsMeta, settingsTombstones: stombs };
  return { snapshot, meta: Object.assign({}, meta, { settingsTrack: track, settingsTombstones: stombs, tombstones, settingsEdits: leftEdits }) };
}
/** @param {any} stombs @param {number} now */
function pruneSettingsTombs(stombs, now) { Object.keys(stombs).forEach(k => { Object.keys(stombs[k] || {}).forEach(id => { if (now - stombs[k][id] > TTL) delete stombs[k][id]; }); if (!Object.keys(stombs[k] || {}).length) delete stombs[k]; }); }
/** After applying a merged snapshot locally, remember its settings so the next build doesn't mistake them for local edits. @param {any} meta @param {any} merged */
function trackAfterApply(meta, merged) {
  const track = { ...meta.settingsTrack || {} }; const skip = skippedKeys(meta.syncGroups);
  SYNC_KEYS.forEach(k => { if (merged.settings && merged.settings[k] !== undefined && !skip.includes(k)) track[k] = { hash: J(merged.settings[k]), stamp: (merged.settingsMeta || {})[k] || 1, ids: [...itemsOf(k, merged.settings[k]).keys()] }; });
  return Object.assign({}, meta, { settingsTrack: track, settingsTombstones: clone(merged.settingsTombstones || {}), tombstones: clone(merged.tombstones || {}) });
}

/* ---------- merge (pure) ---------- */
/** @param {any} r */
const opTime = r => Math.max(num(r.updatedAt), num(r.deletedAt), num(r.createdAt));
/* Delete-vs-live window (Mindwtr): when a delete and a live edit are more than 30 s apart the newer operation wins;
   inside the window a higher revision wins when records carry one (`rev`), otherwise the live item is kept so a
   concurrent edit on another device is not silently lost. A live copy whose body equals the deleted one (the same
   record before it was trashed, so no concurrent edit) counts as an older revision and lets the delete win.
   A deleted copy an older client trashed from a copy with clocks still carries those clocks, stale: their "@" is the
   updatedAt of the version that was trashed (trashedFrom). Inside the window that settles what the body comparison
   can only guess: a live copy not newer than that version is it or an older one, so the delete wins; a live copy newer
   than both that version and the delete (a restore) wins. Without it the rule is cyclic among three copies and a group
   never settles, each device winning with its own copy against the server's (crdt-converge CC-07, CC-09):
     - an edit at 10 s survives a trash at 20 s (a concurrent edit), a restore at 30 s beats the edit (newer), and the
       trash beats the restore (an unchanged copy);
     - an edit at 1 s on an older client survives a trash at 0 s, a version written at 6 s by a device with a fast clock
       beats that edit (newer), and the trash (made from the 6 s version by a device with a slow clock) beats it.
   Copies without clocks keep the rule as it was, so older clients, which merge them themselves, agree with it.
   A device with clocks trashes the same way (js/sync/crdt.js: a write to a deleted record that changes nothing but
   TRASH_FIELDS stamps nothing and leaves "@" alone), so its deleted copy says which version it trashed too. Before, the
   trash refreshed "@" (and stamped activity / focused / trashedWith), the deleted copy's _clk never equalled the live
   copy's, the body comparison took the very copy the delete was made from for a concurrent edit, and every delete made
   within 30 s of the record's last edit was undone by the next sync (test/resurrect-sync.smoke.js, the "resurrect" bug). */
const DELETE_WINDOW = 30 * 1000;
const TRASH_FIELDS = ["updatedAt", "deletedAt", "focused", "activity", "trashedWith", "firedKeys", "calEvents", "rev"];
/** @param {any} r */
const bodyOf = r => { const o = { ...r }; TRASH_FIELDS.forEach(k => { delete o[k]; }); return J(o); };
/* bodyOf without the clocks' "@" (the record's updatedAt again): what a deleted copy with stale clocks is compared with.
   A per-field merge whose result equals neither input moves updatedAt and "@" 1 ms on (mergeRecords), so two devices
   that merged the same writes in different orders can hold the version a delete was trashed from relabelled, newer than
   trashedFrom and equal to it in every field and field clock. That copy is no concurrent edit; compared with "@" it
   passed for one and undid a delete made after every write (sync-model SMC-01 at the large bound, sync-props SPR-R5).
   overruled keeps bodyOf: it predicts older clients, whose comparison includes "@". */
/** @param {any} r */
const contentOf = r => { const c = r && r._clk; if (!c || typeof c !== "object" || Array.isArray(c) || !("@" in c)) return bodyOf(r); const o = Object.assign({}, r, { _clk: Object.assign({}, c) }); delete o._clk["@"]; return bodyOf(o); };
/** The updatedAt of the version a deleted copy was trashed from, when its clocks are stale ones that say so (see above), else 0. @param {any} del */
function trashedFrom(del) {
  const c = del && del._clk; if (!c || typeof c !== "object" || Array.isArray(c)) return 0;
  const a = c["@"]; return typeof a === "number" && isFinite(a) && a > 0 && a !== timeOf(del.updatedAt) ? a : 0;
}
/** true when the live record should survive a delete made at `delAt` (soft delete `del`, or a tombstone when del is null). @param {any} live @param {number} delAt @param {any} del */
function liveSurvives(live, delAt, del) {
  const lt = opTime(live);
  if (Math.abs(lt - delAt) > DELETE_WINDOW) return lt > delAt;
  if (del && (num(del.rev) || num(live.rev)) && num(del.rev) !== num(live.rev)) return num(live.rev) > num(del.rev);
  const from = del ? trashedFrom(del) : 0;
  if (from) return lt > from && (lt > delAt || contentOf(del) !== contentOf(live));
  if (del && bodyOf(del) === bodyOf(live)) return false;
  return true;
}
/* Tracked time (js/tasks/time-tracking.js): t.tsd {day: seconds} + t.timeSpent (minutes) change every second on the tracking device
   without bumping updatedAt, so they merge on their own stamp t.tsdAt = "the moment up to which this copy counts time".
   The copy whose time is counted further wins those fields, whichever copy wins the rest of the record; a server copy
   taken a minute ago can therefore never put the time back (SP-X06). Equal stamps (or none: older clients) keep the
   record winner's time, as before. */
const TSD_FIELDS = ["tsd", "timeSpent", "tsdAt"];
/** @param {any} w @param {any} src */
function withTime(w, src) {
  if (!w || !src || w === src || w.deletedAt || src.deletedAt || num(src.tsdAt) <= num(w.tsdAt)) return w;
  const o = { ...w }; TSD_FIELDS.forEach(k => { if (src[k] === undefined) delete o[k]; else o[k] = clone(src[k]); });
  return o;
}
/* A delete-window decision can go against time: a concurrent edit beats a later delete, a delete beats a later unchanged
   copy (or one not newer than the version it trashed). The winner then comes out as the newest operation of the two
   (updatedAt 1 ms past the loser's operation time), like a per-field merge result: kept with its older time, it lost by
   time to a third copy that the loser beats, and three copies went round in a circle (crdt-converge CC-11: a page
   created at +30 s by a fast clock, an edit at -77 s whose operation time is that createdAt, a trash at +59 s: the
   created copy beat the edit by content, the edit beat the trash, the trash beat the created copy). Older clients
   prefer the result too: it wins the window against the loser as before and is newer than every other version. */
/** Copy of r whose operation time is t (updatedAt = t; current clocks keep "@" = updatedAt, stale ones stay stale). @param {any} r @param {number} t */
function newest(r, t) {
  const o = { ...r }; const c = clkOf(r);
  if (!c && r._clk && typeof r._clk === "object" && r._clk["@"] === t) t++; // stale clocks never turn current by chance
  o.updatedAt = t; if (c) o._clk = { ...c, "@": t };
  return o;
}
/* A delete that wins by its stale clocks (trashedFrom: the live copy is not newer than the version it trashed) against a
   live copy whose body differs inside the window: older clients, which know no trashedFrom, keep that live copy (to them
   an older version is a concurrent edit), and since a device with clocks trashes without stamping (the "resurrect" fix)
   this is the usual case of an older client that had not yet synced the version the delete was made from. The deleted
   copy then comes out 1 ms past the window after the live copy's operation time, so older clients pick it too and the
   group settles (crdt-converge RES-C1). A concurrent edit the delete did not see is newer than the trashed version, so it
   is still inside the window of the moved delete and still survives it. */
/** Whether the pre-clock rule (no trashedFrom) would keep live where del wins. @param {any} live @param {any} del */
function overruled(live, del) {
  if (Math.abs(opTime(live) - opTime(del)) > DELETE_WINDOW) return false;
  if ((num(del.rev) || num(live.rev)) && num(del.rev) !== num(live.rev)) return false;
  return bodyOf(del) !== bodyOf(live);
}
/** @param {any} x @param {any} y */
function pick(x, y) {
  if (!x) return y; if (!y) return x;
  if (!!x.deletedAt !== !!y.deletedAt) {
    const del = x.deletedAt ? x : y, live = del === x ? y : x;
    const w = liveSurvives(live, opTime(del), del) ? live : del, l = w === live ? del : live;
    if (w === del && overruled(live, del)) return newest(del, opTime(live) + DELETE_WINDOW + 1);
    return opTime(w) > opTime(l) ? w : newest(w, opTime(l) + 1);
  }
  const ox = opTime(x), oy = opTime(y);
  if (ox !== oy) return ox > oy ? x : y;
  const dx = !!x.deletedAt, dy = !!y.deletedAt;
  if (dx !== dy) return dx ? x : y;
  return J(x) >= J(y) ? x : y;
}
/* ---------- document pages: block-level merge (js/notes/pages-store.js) ----------
   A page body is split into merge units: a block with a trailing ` ^id` (appflowy-editor block id) is identified by that id;
   any other block (paragraph, list item, heading, table, code fence, callout, toggle, column group…) by a hash of its
   Markdown plus its occurrence number, so an edit is "remove the old block, add the new one". page.blk = {unitId: stamp}
   records when this device added (+ms) or removed (-ms) a unit (stampPageBlocks, called when a page is saved). Two live
   copies of a page merge unit by unit: units only one side has are kept unless the other side removed them later; an
   explicit-id unit edited on both sides takes the newer stamp. When both sides rewrote the same block (each removed it
   and added its own text) the newest whole page wins, as before. */
const BID_RE = /\s\^([a-z0-9]{4,12})\s*$/;
const LIST_LINE = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/;
/** FNV-1a hash of a string, base 36 (block ids here; js/io/importers-more.js uses it for imported record ids). @param {string} s @returns {string} */
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
/** s without the trailing characters in chars, by a scan (sync-props SPR-15: the regular expressions /\n+$/ and /[ \t]+$/gm
    did this before, and a run of 40,000 newlines or spaces before the last character cost them seconds, on every device
    and the server: they retry the run from each of its positions). @param {string} s @param {string} chars */
function trimEnd(s, chars) { let e = s.length; while (e > 0 && chars.indexOf(s[e - 1]) >= 0) e--; return e === s.length ? s : s.slice(0, e); }
/** Body → [{id, md, sep, explicit}] (sep = the newlines before the unit). noIds (lib/crdt-fields.js, which keys other blocks
    itself): a block without its own " ^id" gets id "" (no hash work).  @param {any} body @param {boolean} [noIds] */
function pageUnits(body, noIds) {
  const L = trimEnd(String(body || "").replace(/\r\n?/g, "\n"), "\n").split("\n");
  /** @typedef {{lines: string[], sep: string, done?: boolean, item?: boolean}} RawUnit */
  /** @type {RawUnit[]} */ const raw = []; let cur = /** @type {RawUnit | null} */ (null); let blank = 0;
  /** @param {string} ln @returns {RawUnit} */ const open = ln => { const u = { lines: [ln], sep: raw.length ? "\n".repeat(blank + 1) : "\n".repeat(blank) }; raw.push(u); blank = 0; return u; };
  for (let i = 0; i < L.length; i++) {
    const ln = L[i]; const tr = ln.trim();
    if (!tr) { cur = null; blank++; continue; }
    // c0: the first non-blank character; each block-opening test below needs a particular one (red team R5-02: most lines
    // then cost no regular expression at all)
    let m, end = -1; const c0 = tr[0];
    if ((c0 === "`" || c0 === "~") && (m = /^\s*(`{3,}|~{3,})/.exec(ln))) { const f = m[1]; const re = new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$"); for (let j = i + 1; j < L.length; j++) if (re.test(L[j])) { end = j; break; } if (end < 0) end = L.length - 1; }
    else if (c0 === "$" && /^\s*\$\$/.test(ln) && !/^\s*\$\$.+\$\$\s*$/.test(ln)) { for (let j = i + 1; j < L.length; j++) if (/\$\$/.test(L[j])) { end = j; break; } if (end < 0) end = L.length - 1; }
    else if (c0 === "<" && /^\s*<details\b/i.test(ln) && !/<\/details>\s*$/i.test(ln)) { let d = 0; for (let j = i + 1; j < L.length; j++) { if (/^\s*<details\b/i.test(L[j]) && !/<\/details>\s*$/i.test(L[j])) d++; else if (/^\s*<\/details>\s*$/i.test(L[j])) { if (d) d--; else { end = j; break; } } } if (end < 0) end = L.length - 1; }
    else if (ln[0] === ":" && (m = /^(:{3,})\s*[a-z]+\s*$/i.exec(ln))) { const n = m[1].length; let d = 0; for (let j = i + 1; j < L.length; j++) { const mm = /^(:{3,})\s*(?!\s)([a-z]*)\s*$/i.exec(L[j]); if (!mm || mm[1].length !== n) continue; if (mm[2]) d++; else if (d) d--; else { end = j; break; } } if (end < 0) end = L.length - 1; }
    if (end >= 0) { cur = open(L.slice(i, end + 1).join("\n")); cur.done = true; cur = null; i = end; continue; }
    const isItem = (c0 === "-" || c0 === "*" || c0 === "+" || (c0 >= "0" && c0 <= "9")) && LIST_LINE.test(ln), isHead = ln[0] === "#" && /^#{1,6}\s/.test(ln);
    if (!cur || cur.done || isItem || isHead || (cur.item && !/^\s/.test(ln))) { cur = open(ln); cur.item = isItem; }
    else cur.lines.push(ln);
    if (isHead || (ln.indexOf("^") >= 0 && BID_RE.test(ln))) cur.done = true;
  }
  const seen = /** @type {Record<string, number>} */ ({}), ids = new Set();
  return raw.map(r => {
    let md = r.lines.length === 1 ? r.lines[0] : r.lines.join("\n");
    if (md.indexOf(" \n") >= 0 || md.indexOf("\t") >= 0 || md[md.length - 1] === " ") md = md.split("\n").map(l => trimEnd(l, " \t")).join("\n");
    const m = md.indexOf("^") >= 0 ? BID_RE.exec(md.slice(md.lastIndexOf("\n") + 1)) : null;
    let id = m ? "b" + m[1] : null;
    if (noIds) { if (id && ids.has(id)) id = null; if (id) ids.add(id); return { id: id || "", md, sep: r.sep, explicit: !!id }; }
    if (!id || ids.has(id)) { const k = (seen[md] = (seen[md] || 0) + 1) - 1; id = "h" + fnv(md) + "." + k; }
    ids.add(id);
    return { id, md, sep: r.sep, explicit: id[0] === "b" };
  });
}
/** @param {{sep?: string, md: string}[]} us */
const joinUnits = us => us.map((/** @type {{sep?: string, md: string}} */ u, /** @type {number} */ i) => (i ? (u.sep && u.sep.length ? u.sep : "\n\n") : u.sep || "") + u.md).join("");
/** blk after a local save: units added (+now) or removed (-now) since the previous body; stamps older than the TTL drop. @param {any} oldBody @param {any} newBody @param {any} blk @param {number} now */
function stampPageBlocks(oldBody, newBody, blk, now = Date.now()) {
  const out = { ...blk || {} };
  if (String(oldBody || "") !== String(newBody || "")) {
    const o = new Map(pageUnits(oldBody).map(u => [u.id, u.md])); const n = pageUnits(newBody); const nIds = new Set(n.map(u => u.id));
    n.forEach(u => { if (!o.has(u.id) || o.get(u.id) !== u.md) out[u.id] = now; });
    o.forEach((md, id) => { if (!nIds.has(id)) out[id] = -now; });
  }
  Object.keys(out).forEach(k => { if (typeof out[k] !== "number" || !isFinite(out[k]) || now - Math.abs(out[k]) > TTL) delete out[k]; });
  return sortedBlk(out);
}
/** blk with its keys in sorted order: records are compared as JSON, so two copies holding the same stamps must hold them in
    the same order (a device and the server merging in opposite argument order otherwise disagree for ever, each pushing
    the page back whole). @param {Record<string, number>} m */
const sortedBlk = m => { const o = /** @type {Record<string, number>} */ ({}); Object.keys(m).sort().forEach(k => { if (k !== "__proto__") o[k] = m[k]; }); return o; };
/** @param {any} a @param {any} b */
function mergeBlk(a, b) { const o = { ...a || {} }; Object.entries(b || {}).forEach(([k, v]) => { if (typeof v === "number" && (!(k in o) || Math.abs(v) > Math.abs(o[k]))) o[k] = v; }); return sortedBlk(o); }
/** Two live copies of one page → the block-merged page, or null when only the newest whole page will do. @param {any} x @param {any} y */
function mergePageBodies(x, y) {
  if (!x.blk && !y.blk) return null; // never edited block-aware on either side
  const w = pick(x, y), o = w === x ? y : x;
  const sw = w.blk || {}, so = o.blk || {}; const st = (/** @type {Record<string, number>} */ m, /** @type {string} */ id) => num(m[id]);
  if (String(w.body || "") === String(o.body || "")) return Object.assign(clone(w), { blk: mergeBlk(sw, so) });
  const uw = pageUnits(w.body), uo = pageUnits(o.body); const mw = new Map(uw.map(u => [u.id, u])), mo = new Map(uo.map(u => [u.id, u]));
  // the same block rewritten on both sides (each removed it at a different time and added its own units): no block merge
  const bothDel = Object.keys(sw).some(id => sw[id] < 0 && num(so[id]) < 0 && sw[id] !== so[id]);
  if (bothDel && uw.some(u => !mo.has(u.id) && st(sw, u.id) > 0) && uo.some(u => !mw.has(u.id) && st(so, u.id) > 0)) return null;
  const res = /** @type {any[]} */ ([]);
  uw.forEach(u => {
    const v = mo.get(u.id);
    if (v) { res.push(u.explicit && v.md !== u.md && Math.abs(st(so, u.id)) > Math.abs(st(sw, u.id)) ? Object.assign({}, v, { sep: u.sep }) : u); return; }
    if (st(so, u.id) < 0 && -st(so, u.id) > st(sw, u.id)) return; // removed on the other side after it was added here
    res.push(u);
  });
  uo.forEach((u, i) => {
    if (mw.has(u.id)) return;
    if (st(sw, u.id) < 0 && -st(sw, u.id) >= st(so, u.id)) return; // removed here after the other side added it
    let at = 0; for (let k = i - 1; k >= 0; k--) { const j = res.findIndex(r => r.id === uo[k].id); if (j >= 0) { at = j + 1; break; } }
    const ins = { ...u }; if (at === 0 && res.length && !res[0].sep) res[0] = Object.assign({}, res[0], { sep: "\n\n" });
    res.splice(at, 0, ins);
  });
  /* the merged body starts with its first unit, never with that unit's old separator: a unit that was not first on its side
     (the first block was edited, so its old copy was dropped) used to bring its "\n\n" to the top (FULL-APPFLOWY 162, w10d) */
  if (res.length) res[0] = Object.assign({}, res[0], { sep: "" });
  return Object.assign(clone(w), { body: joinUnits(res), blk: mergeBlk(sw, so), updatedAt: Math.max(num(x.updatedAt), num(y.updatedAt)) });
}
/** pick() for pages: two differing live copies merge block by block when they can. @param {any} x @param {any} y */
function pickPage(x, y) {
  if (!x || !y || x.deletedAt || y.deletedAt || J(x) === J(y)) return pick(x, y);
  return mergePageBodies(x, y) || pick(x, y);
}
/** @param {any} s */
function validSnapshot(s) { return !!s && typeof s === "object" && s.format === FORMAT && typeof s.version === "number" && s.version <= VERSION && s.tasks && typeof s.tasks === "object"; }
/* Prototype keys ("__proto__", "constructor", "prototype") from a sync file or server never reach Object.assign or a
   merged map (wave 11 security pass, docs/SECURITY-MODEL.md): dropped while parsing, and in place before a merge. */
/** @param {string} k */
const UNSAFE_KEY = k => k === "__proto__" || k === "constructor" || k === "prototype";
/** R4-01 (red team round 4): untrusted snapshots, imports and restores can nest objects thousands of levels deep, and the
 *  recursive clone / JSON.stringify / mergeMax calls below then overflow the stack on every device and on the server.
 *  pruneDeep walks iteratively and replaces anything nested deeper than max levels below root with null (deterministic, so
 *  every device prunes the same way and they still converge). check:true only counts, without changing anything.
 *  Real Trellis data is under 15 levels deep. Returns the number of values pruned (or found). */
const MAX_DEPTH = 64;
/** @param {any} root @param {number} max @param {boolean} check */
function pruneDeep(root, max = MAX_DEPTH, check = false) {
  if (!root || typeof root !== "object") return 0;
  let n = 0; const stack = /** @type {[any, number][]} */ ([[root, 0]]);
  while (stack.length) {
    const [o, d] = /** @type {[any, number]} */ (stack.pop());
    const keys = Array.isArray(o) ? o.map((_, i) => i) : Object.keys(o);
    for (const k of keys) {
      const v = o[k];
      if (!v || typeof v !== "object") continue;
      if (d + 1 >= max) { n++; if (check) return n; o[k] = null; } else stack.push([v, d + 1]);
    }
  }
  return n;
}
/** In place, before a merge: a collection that is not a map becomes {}, a record that is not an object goes, and so does a
 *  tombstone that is not a finite time. Fuzzing: {"tasks": {"x": 0}} on one side made pick() answer undefined on the other
 *  (a TypeError in the merge, and merge(a, b) ≠ merge(b, a)); a sync file, peer or server can send any shape. */
function dropBadRecords(/** @type {any} */ s) {
  const ok = (/** @type {any} */ v) => !!isMapKey("", v);
  if (!ok(s)) return;
  for (const col of COLLS) {
    const c = s[col]; if (c == null) continue;
    if (!ok(c)) { s[col] = {}; continue; }
    for (const k of Object.keys(c)) if (!ok(c[k])) delete c[k];
  }
  if (s.tombstones != null) s.tombstones = ok(s.tombstones) ? tombMs(s.tombstones) : {}; // ISO strings become ms (tombMs), not dropped: a dropped purge brought the record back (SYNC-03)
}
/** @param {any} v @param {number} d */
function dropProtoKeys(v, d = 0) { if (!v || typeof v !== "object" || d > 64) return v; if (Array.isArray(v)) { v.forEach(x => dropProtoKeys(x, d + 1)); return v; } Object.keys(v).forEach(k => { if (UNSAFE_KEY(k)) delete v[k]; else dropProtoKeys(v[k], d + 1); }); return v; }
/* Safe JSON (CONTRACT.md "Safe JSON"): the one parser for JSON text from outside (files, paste, network, peers, URL
   parameters, plug-ins, localStorage another tab or version wrote). parse(text, opts) never throws and never evals:
   → {ok: true, value, error: null, issues, dropped} or {ok: false, value: undefined, error: {code, message}} (dropped: the
   prototype key names removed); codes "type" (not a
   string), "size" (over maxBytes UTF-16 units, checked first), "depth" / "nodes" (one pass over the text before
   JSON.parse, no recursion), "syntax", "schema". A leading BOM is dropped; UNSAFE_KEY keys go at every depth (reviver);
   duplicate keys: the last wins (JSON.parse). opts {maxBytes, maxDepth, maxNodes, want: "object" | "array", schema}.
   or(text, fallback, opts) → value or fallback. check(value, shape) → {value, issues}: the light schema (see shapeOk). */
const SJ_DEF = { maxBytes: 64 * 1048576, maxDepth: 256, maxNodes: 8e6 };
/** @param {string} code @param {string} message */
const sjFail = (code, message) => ({ ok: false, value: undefined, error: { code, message }, issues: [], dropped: [] });
/** @param {any} text @param {any} [opts] @returns {{ok: boolean, value: any, error: any, issues: any[], dropped: string[]}} */
function sjParse(text, opts) {
  const o = Object.assign({}, SJ_DEF, opts || {});
  if (typeof text !== "string") return sjFail("type", "Not JSON text.");
  if (text.length > o.maxBytes) return sjFail("size", "The JSON text is too large.");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let d = 0, n = 0, str = false, esc = false, u = false, big = false, run = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (str) { if (esc) { esc = false; if (c === 117) u = true; } else if (c === 92) esc = true; else if (c === 34) str = false; continue; }
    if (c >= 48 && c <= 57) { if (++run > 300) big = true; continue; } // a number that may overflow (fuzzing: "1e309" parsed as Infinity)
    if ((c === 101 || c === 69) && run) big = true; // an exponent (not the e of true / false)
    run = 0;
    if (c === 34) str = true;
    else if (c === 123 || c === 91) { if (++d > o.maxDepth) return sjFail("depth", "The JSON text is nested too deeply."); if (++n > o.maxNodes) return sjFail("nodes", "The JSON text has too many values."); }
    else if (c === 125 || c === 93) d--;
    else if ((c === 44 || c === 58) && ++n > o.maxNodes) return sjFail("nodes", "The JSON text has too many values.");
  }
  const risky = u || text.indexOf("__proto__") >= 0 || text.indexOf("constructor") >= 0 || text.indexOf("prototype") >= 0;
  /** @type {string[]} */
  const dropped = [];
  let inf = false;
  let v; try { v = risky || big ? JSON.parse(text, (k, x) => { if (typeof x === "number" && !isFinite(x)) inf = true; if (!UNSAFE_KEY(k)) return x; if (dropped.indexOf(k) < 0) dropped.push(k); return undefined; }) : JSON.parse(text); } catch (e) { return sjFail("syntax", "The text is not valid JSON."); }
  if (inf) return sjFail("number", "The JSON has a number too large to read."); // JSON.stringify never writes one: a crafted file
  const plainObj = !!v && typeof v === "object" && !Array.isArray(v);
  if ((o.want === "object" && !plainObj) || (o.want === "array" && !Array.isArray(v))) return sjFail("schema", "The JSON is not " + (o.want === "object" ? "an object." : "a list."));
  if (!o.schema) return { ok: true, value: v, error: null, issues: [], dropped };
  const r = sjCheck(v, o.schema);
  return r.value === undefined ? sjFail("schema", (r.issues[0] && r.issues[0].message) || "The JSON has the wrong shape.") : { ok: true, value: r.value, error: null, issues: r.issues, dropped };
}
/** Light schema. shape {type: "string" | "number" | "integer" | "boolean" | "object" | "array" | "any" (or a list of them),
 *  nullable, enum, min, max (numbers; string and list lengths), keys {k: shape} (other keys dropped and reported unless
 *  values or extra: "keep"), values (shape of every value of a map), items (shape of every list item; bad items dropped)}.
 *  @param {any} v @param {any} shape @param {string} [path] @returns {{value: any, issues: {path: string, code: string, message: string}[]}} */
function sjCheck(v, shape, path = "") {
  /** @type {{path: string, code: string, message: string}[]} */
  const issues = [];
  const bad = (/** @type {string} */ p, /** @type {string} */ code, /** @type {string} */ m) => { issues.push({ path: p, code, message: m }); return undefined; };
  /** @param {any} x @param {any} s @param {string} p @param {number} depth @returns {any} */
  const walk = (x, s, p, depth) => {
    if (!s || s.type === "any") return x;
    if (depth > 64) return bad(p, "depth", "Nested too deeply.");
    if (x === null && s.nullable) return null;
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const kind = x === null ? "null" : Array.isArray(x) ? "array" : typeof x === "number" ? (Number.isFinite(x) ? (Number.isInteger(x) ? "integer" : "number") : "nan") : typeof x;
    const t = types.find((/** @type {string} */ y) => y === kind || (y === "number" && kind === "integer"));
    if (!t) return bad(p, "type", `Expected ${types.join(" or ")}.`);
    if (s.enum && !s.enum.includes(x)) return bad(p, "enum", "Not one of the allowed values.");
    const size = typeof x === "number" ? x : typeof x === "string" || Array.isArray(x) ? x.length : null;
    if (size !== null && ((s.min !== undefined && size < s.min) || (s.max !== undefined && size > s.max))) return bad(p, "range", "Out of range.");
    if (t === "array") { const out = []; for (let i = 0; i < x.length; i++) { const y = walk(x[i], s.items, p + "[" + i + "]", depth + 1); if (y !== undefined) out.push(y); } return out; }
    if (t !== "object") return x;
    /** @type {any} */
    const out = {};
    for (const k of Object.keys(x)) {
      if (UNSAFE_KEY(k)) continue;
      const ks = s.keys && hop(s.keys, k) ? s.keys[k] : s.values || (s.extra === "keep" || !s.keys ? { type: "any" } : null);
      if (!ks) { bad(p ? p + "." + k : k, "unknown", "Unknown key."); continue; }
      const y = walk(x[k], ks, p ? p + "." + k : k, depth + 1);
      if (y !== undefined) out[k] = y;
    }
    return out;
  };
  return { value: walk(v, shape, path, 0), issues };
}
// list / text: one field of untrusted JSON read as an array ([] for anything else) or as text (numbers and booleans as text,
// anything else ""): the importers' readers (fuzzing: a string or object where a list belongs crashed them)
const safeJSON = Object.freeze({ parse: sjParse, check: sjCheck, list: (/** @type {any} */ v) => (Array.isArray(v) ? v : []),
  text: (/** @type {any} */ v) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : ""), or: (/** @type {any} */ text, /** @type {any} */ fallback, /** @type {any} */ opts) => { const r = sjParse(text, opts); return r.ok ? r.value : fallback; }, LIMITS: Object.freeze({ ...SJ_DEF }) });
/* ---------- parent cycles (app/CONTRACT.md "Parent cycles") ----------
   Two devices that move concurrently, one A under B and the other B under A, both win their own field (a project's or
   page's parentId, a task's "parenttask" relation, merged per item), and the merged library holds a cycle with no root:
   none of its members shows at the top of any list. After every merge (the last step of mergeSnapshotsImpl), the repair finds each cycle among the live records
   of a collection (ids in sorted order, so the walk does not depend on argument order) and breaks it at the member whose
   parent change is newest: the highest field clock (time, counter, node id; a record without current clocks counts at its
   operation time), then the highest record id. That member loses that parent (a task also leaves the parent's subtask
   list) as a new write: clock H = 1 ms past the edge's clock with the edge's node, updatedAt 1 ms past the record's
   operation time, "@" = updatedAt when the clocks are current. Every input is merged data, so every device and the
   server cut the same edge with the same stamps; merging the repaired copy with an unrepaired one keeps the repair
   (H beats the edge's clock; a removed relation item stays removed), and a genuine later move (a higher clock) still wins.
   The repaired ids are in the merge stats (cycleIds). Records only (mergeSnapshotsImpl's last step): a delta exchange,
   which merges one record at a time, repairs a cycle at the next snapshot merge that holds all its members. */
/** Merge snapshot b into a. opts {now, since, gc?}: since = last successful sync on this device (counts true conflicts);
    gc = step P5's watermark (gcClk: tombstones below it go from both sides first). Stats are relative to a. @param {any} a @param {any} b @param {any} opts */
function mergeSnapshots(a, b, opts = {}) {
  const outer = JM; if (!JM) JM = new WeakMap();
  try { return mergeSnapshotsImpl(a, b, opts); } finally { JM = outer; }
}
/** @param {any} a @param {any} b @param {any} opts */
function mergeSnapshotsImpl(a, b, opts) {
  const now = opts.now || Date.now(); const since = opts.since;
  pruneDeep(a); pruneDeep(b); // R4-01: before anything below recurses into the data
  dropProtoKeys(a); dropProtoKeys(b);
  dropBadRecords(a); dropBadRecords(b);
  // no time more than SKEW_MS ahead wins (see clampFuture); opts.gc: step P5 (gcClk), b's own tombstones kept (R16-06)
  const gb = opts.gc && opts.gc.below instanceof Map && opts.gc.below.size ? { below: opts.gc.below, only: tombsOf(a) } : opts.gc;
  a = clampFuture(a, now, opts.gc); b = clampFuture(b, now, gb);
  const blank = () => ({ tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
  a = Object.assign(blank(), a || {}); b = Object.assign(blank(), b || {});
  const out = /** @type {Record<string, any>} */ ({ format: FORMAT, version: VERSION, deviceId: a.deviceId || b.deviceId, deviceName: a.deviceName || "", savedAt: Math.max(num(a.savedAt), num(b.savedAt)),
    tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
  const stats = { added: 0, updated: 0, removed: 0, conflicts: 0, conflictIds: /** @type {string[]} */ ([]), cycleIds: /** @type {string[]} */ ([]), staleIds: /** @type {string[]} */ ([]) };
  // own(): a record id such as "toString" must not read Object.prototype's (fuzzing: a function picked as the record)
  const own = (/** @type {any} */ o, /** @type {string} */ k) => (hop(o, k) ? o[k] : undefined);
  [a.tombstones, b.tombstones].forEach(tb => Object.entries(tb || {}).forEach(([id, ts]) => { if (now - ts <= TTL) out.tombstones[id] = Math.max(own(out.tombstones, id) || 0, ts); }));
  /* Stale sides (app/CONTRACT.md "Devices away longer than the tombstone TTL"): a side's horizon is the last successful sync of
     the device it comes from (opts.since for a, else its syncedAt, which buildSnapshotFrom writes). A side without one (a
     sync file, the server's copy, an older app or an API upload) has no horizon and is never stale: an old copy nobody
     wrote to missed nothing. When a horizon is more than TTL older than the other side's savedAt, the other side's own
     horizon is not older (none counts as newest) and the other side holds records, a live record only the stale side has,
     unchanged since its horizon and with no tombstone left, was removed on the other side so long ago that the tombstone
     expired: it comes out in the trash (deletedAt = updatedAt = now; restorable there) instead of live again (staleIds). */
  const hz = /** @param {any} s @param {any} [t] */ (s, t) => (t != null ? num(t) : "syncedAt" in s ? num(s.syncedAt) : 1 / 0), ha = hz(a, since), hb = hz(b);
  const old = (/** @type {number} */ h, /** @type {number} */ g, /** @type {any} */ o) => h < num(o.savedAt) - TTL && g >= h && COLLS.some(c => Object.keys(o[c] || {}).length) && h, oa = old(ha, hb, b), ob = old(hb, ha, a);
  COLLS.forEach(col => {
    const A = a[col] || {}, B = b[col] || {};
    new Set([...Object.keys(A), ...Object.keys(B)]).forEach(id => {
      const x = own(A, id), y = own(B, id); const pw = pickRecord(x, y, col);
      // tracked time merges on its own stamp (withTime); a per-field merge took it from the whole-record winner
      let w = col !== "tasks" || !x || !y ? pw : pw === x ? withTime(x, y) : pw === y ? withTime(y, x) : withTime(withTime(pw, x), y);
      const tomb = own(out.tombstones, id), h = x ? !y && oa : ob;
      if (h && !tomb && !w.deletedAt && opTime(w) <= h) { w = Object.assign({}, w, { deletedAt: now, updatedAt: now }); stats.staleIds.push(id); }
      const keep = !tomb || (w.deletedAt ? opTime(w) > tomb : liveSurvives(w, tomb, null));
      if (x && y && since != null && (pw === x || pw === y) && num(x.updatedAt) > since && num(y.updatedAt) > since && J(x) !== J(y)) { stats.conflicts++; stats.conflictIds.push(id); }
      if (keep) {
        out[col][id] = JSON.parse(J(w)); // = clone(w), reusing the memoised JSON
        if (col === "tasks") { if (!x) stats.added++; else if (w !== x && J(x) !== J(w)) stats.updated++; }
      } else if (x && col === "tasks") stats.removed++;
    });
  });
  // settings
  const keys = new Set([...Object.keys(a.settings || {}), ...Object.keys(b.settings || {})].filter(k => SYNC_KEYS.includes(k)));
  keys.forEach(k => {
    const va = a.settings[k], vb = b.settings[k]; const sa = num(a.settingsMeta[k]), sb = num(b.settingsMeta[k]);
    out.settingsMeta[k] = Math.max(sa, sb);
    if (va === undefined) { out.settings[k] = clone(vb); return; }
    if (vb === undefined) { out.settings[k] = clone(va); return; }
    if (DATE_KEYS[k]) { out.settings[k] = mergeMax(va, vb, sb > sa); return; }
    // plain values (numbers, strings, booleans, null): the side whose setting changed last wins; on a tie, a's value
    if (va === null || vb === null || typeof va !== "object" || typeof vb !== "object") { out.settings[k] = clone(sb > sa ? vb : va); return; }
    const tombs = Object.create(null); [a.settingsTombstones[k], b.settingsTombstones[k]].forEach(t => Object.entries(t || {}).forEach(([id, ts]) => { tombs[id] = Math.max(tombs[id] || 0, ts); }));
    const ia = itemsOf(k, va), ib = itemsOf(k, vb); const bFirst = sb > sa;
    const order = bFirst ? [...ib.keys(), ...[...ia.keys()].filter(id => !ib.has(id))] : [...ia.keys(), ...[...ib.keys()].filter(id => !ia.has(id))];
    const res = /** @type {[string, any][]} */ ([]);
    order.forEach(id => {
      const x = ia.get(id), y = ib.get(id); let w, ts;
      if (ia.has(id) && ib.has(id)) {
        const ux = x && typeof x === "object" ? num(x.updatedAt) : 0, uy = y && typeof y === "object" ? num(y.updatedAt) : 0;
        if (J(x) === J(y)) { w = x; ts = Math.max(ux || sa, uy || sb); }
        else if (ux || uy) { w = ux >= uy ? x : y; ts = Math.max(ux, uy); }
        else { w = bFirst ? y : x; ts = Math.max(sa, sb); }
      } else if (ia.has(id)) { w = x; ts = (x && typeof x === "object" && num(x.updatedAt)) || sa; }
      else { w = y; ts = (y && typeof y === "object" && num(y.updatedAt)) || sb; }
      if (tombs[id] && tombs[id] >= ts) return;
      res.push([id, clone(w)]);
    });
    out.settings[k] = rebuild(k, va, res);
    const kept = new Set(res.map(r => r[0])); const tk = /** @type {Record<string, number>} */ ({});
    Object.entries(tombs).forEach(([id, ts]) => { if (!kept.has(id) && now - ts <= TTL) tk[id] = ts; });
    if (Object.keys(tk).length) out.settingsTombstones[k] = tk;
  });
  // parent cycles (see above): per collection, find a cycle walking parents from each id in sorted order, cut it, repeat.
  // up(m): the parent a list shows (js/core/engine.js parentOf: a task's first live "parenttask" relation) → [m, parent, item]
  COLLS.forEach(col => {
    const C = out[col], T = col === "tasks", ok = (/** @type {any} */ p) => (p = own(C, p)) && !p.deletedAt;
    const up = (/** @type {string} */ m) => { const r = C[m], it = T && (r.relations || []).find?.((/** @type {any} */ x) => x && x.kind === "parenttask" && ok(x.taskId)), p = T ? it && it.taskId : r.parentId; return !r.deletedAt && ok(p) && [m, p, it]; };
    for (let cyc; ; stats.cycleIds.push(cyc[1][0])) {
      const seen = new Map(); cyc = null;
      for (const s of Object.keys(C).sort()) { const path = []; let x = s, e; while (!seen.has(x) && (e = up(x))) { seen.set(x, s); path.push(e); x = e[1]; } if (seen.get(x) === s) { cyc = path.slice(path.findIndex(q => q[0] === x)); break; } }
      if (!cyc) break;
      // the edge to cut: the highest clock, then id (a field without a current clock: the record's operation time)
      cyc = cyc.map(q => { const c = clkOf(C[q[0]]); return [((c && c[q[2] ? "relations." + CF.keyOf("set", q[2]) : "parentId"]) || "").split("+")[0] || msHlc(opTime(C[q[0]])) + "0", q]; }).sort((u, v) => (u[0] + "\0" + u[1][0] > v[0] + "\0" + v[1][0] ? -1 : 1))[0];
      const [m, p] = cyc[1], H = msHlc(parseInt(cyc[0].slice(0, 9), 36) + 1) + cyc[0].slice(13);
      const fix = (/** @type {string} */ id, /** @type {string} */ kind, /** @type {string} */ o) => { const r = C[id], c = clkOf(r), n = { ...r }, z = c && { ...c }, rs = r.relations || [];
        if (!T) { n.parentId = null; if (z) z.parentId = H; } else if ((n.relations = rs.filter((/** @type {any} */ x) => !(x && x.kind === kind && x.taskId === o))).length === rs.length) return; else if (z) CF.stamp(col, "relations", rs, n, z, H, { now: 0, newId: String }); // now 0: no tombstone ages out here
        n.updatedAt = opTime(r) + 1; if (z) { z["@"] = n.updatedAt; n._clk = z; } C[id] = n; };
      fix(m, "parenttask", p); if (T) fix(p, "subtask", m);
    }
  });
  return { snapshot: out, stats };
}
/** Stats of what changes locally when `merged` replaces `local`. @param {any} local @param {any} merged */
function diffStats(local, merged) {
  const s = { added: 0, updated: 0, removed: 0 };
  const A = (local && local.tasks) || {}, B = (merged && merged.tasks) || {};
  Object.keys(B).forEach(id => { if (!A[id]) s.added++; else if (J(A[id]) !== J(B[id])) s.updated++; });
  Object.keys(A).forEach(id => { if (!B[id]) s.removed++; });
  return s;
}
/** Pure: what to write locally so `state` matches `merged`. @param {any} state @param {any} merged @param {any} opts */
function planApply(state, merged, opts = {}) {
  const plan = /** @type {Record<string, any>} */ ({ putTasks: [], delTasks: [], putProjects: [], delProjects: [], putPages: [], delPages: [], settings: {} }); const skip = opts.skip || [];
  const tb = merged.tombstones || {};
  /* opts.base = the local snapshot this sync uploaded. A record created or edited here while the sync was in flight is
     not in (or older in) the merged result: it is kept (created) or merged again with the result (edited) instead of
     being deleted or put back; the next sync uploads it. Same for a setting changed meanwhile (w10d, FULL-MINDWTR 223). */
  const base = opts.base || null;
  [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([col, put, del]) => {
    const L = state[col] || {}, M = merged[col] || {}; const B = base ? base[col] || {} : null;
    /** @param {string} id */
    const movedOn = id => !!(B && L[id] && J(L[id]) !== J(B[id]));
    Object.keys(M).forEach(id => {
      let m = M[id];
      if (movedOn(id)) m = pickRecord(L[id], m, col);
      // a task whose time kept counting here while the sync was in flight keeps that newer time (see withTime)
      if (col === "tasks") m = withTime(m, L[id]);
      if (J(L[id]) !== J(m)) plan[put].push(clone(m));
    });
    Object.keys(L).forEach(id => {
      if (M[id]) return;
      if (B && !B[id] && L[id] && !(num(tb[id]) && liveSurvives(L[id], num(tb[id]), null) === false)) return; // created here during the sync
      plan[del].push([id, tb[id] || Date.now()]);
    });
  });
  const bs = base && base.settings;
  SYNC_KEYS.forEach(k => {
    if (!merged.settings || merged.settings[k] === undefined || skip.includes(k) || J((state.settings || {})[k]) === J(merged.settings[k])) return;
    if (bs && J((state.settings || {})[k]) !== J(bs[k])) return; // changed here during the sync: the next sync carries it
    plan.settings[k] = clone(merged.settings[k]);
  });
  return plan;
}

CF.bind({ pageUnits: (/** @type {any} */ s) => pageUnits(s, true), joinUnits }); // CRDT step 2: text fields merge per block with the same splitter as pages
export { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, DATE_KEYS, skippedKeys, TTL, SKEW_MS, MAX_DEPTH, pruneDeep, clone, num, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply, validSnapshot, UNSAFE_KEY, dropProtoKeys, safeJSON, clampFuture, opTime, liveSurvives, pick, withTime, pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage, pickRecord, clkOf, cleanClk, gcClk, gcRecord, validClock, clampClock, CLOCK_SKIP, TRASH_FIELDS, MAX_CLK_KEYS, MAX_CLK_KEY_LEN, CF, fnv };
export default { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, DATE_KEYS, skippedKeys, TTL, SKEW_MS, MAX_DEPTH, pruneDeep, clone, num, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply,
  validSnapshot, UNSAFE_KEY, dropProtoKeys, safeJSON, clampFuture, opTime, liveSurvives, pick, withTime, pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage,
  pickRecord, clkOf, cleanClk, gcClk, gcRecord, validClock, clampClock, CLOCK_SKIP, TRASH_FIELDS, MAX_CLK_KEYS, MAX_CLK_KEY_LEN, CF, fnv };
