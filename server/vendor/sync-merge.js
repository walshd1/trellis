/* Vendored from the Trellis app (lib/sync-merge.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/sync-merge.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisSyncMerge = (() => {
const CF = typeof TrellisCrdtFields !== "undefined" ? TrellisCrdtFields : typeof require === "function" ? require("./crdt-fields.js") : undefined;
const FORMAT = "trellis-sync", VERSION = 1;
const CHOICE_KEYS = ["filterDialect", "plainDateMeans", "defaultRepeatStrategy", "defaultRepeatMode", "nextActionPrompt", "todayModel", "myDayCarryOver", "parentComplete", "defaultProjectFlow", "listOrder", "floatToTop", "staleDays", "linkStyle", "undoModel",
  "keyPreset", "confirmDelete", "plannedOverdue", "completeSubtasks", "keepTrackingOnDone", "logbookMove", "lookFeel", "autoMyDay", "toProjExpand", "starredTop", "spvAddTop", "detectDates", "cleanDates", "hideEmptySmart", "defaultView", "rowPlay", "mdTitles", "completeSound", "magicPlus", "suggestDays", "cycleAutoRollover", "spvRemOff", "includeFocusStep", "badgeCount", "defaultDueTime", "userPresets",
  "pasteLinesDirect", "shareLiteral", "searchTrash", "filterIncludeEmpty", "warnUnfinishedDay",
  "defaultRelation", "alwaysShowBucketCount", "projectLabels",
  "dueCountdown",
  "featOffice", "featTaskwarrior", "featZettelkasten",
  "featActivity", "featGallery", "featReports", "featWhiteboard", "featConnectors", "featObsidian",
  "featImporters", "featCalSync", "featPlaneHome",
  "featDocsHistory", "featPublish", "featDocComments", "featDocsAI", "featTimeTracking", "featPlugins", "featAI", "featPlaces"];
const SYNC_KEYS = ["contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log", "tagHold", "tagDropped", "countdowns",
  "workspaces", "tagMeta", "tagOrder", "inboxSections", "forecastTag", "holidayCountry", "holidayDates",
  "quickAddMode",
  "keyMap", "listThemes", "editorLayout", "qaTokens",
  "syncedPlugins", "bgPhotos",
  "trackPresence",
  "pages",
  "zk",
  "w11sSaved", "w11sBib", "w11sStyle",
  "userShortcuts",
  "twContexts",
  "bookmarkLink",
  "wallpaper",
  "dashboards",
  "agendas", "agendaTemplates",
  "memberView",
  "spaceAccounts",
  "focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute", "projectDeleteTasks", "reviewContexts",
  "language", "priorityStyle", "dateFormat", "calendarSystem", "density", "estimateStyle", "weekStart", "showFutureRecurrence", "upcomingRepeats",
  ...CHOICE_KEYS];
const SYNC_GROUPS = [
  { id: "tags", on: true, keys: ["contexts", "tagColors", "tagHold", "tagDropped", "tagMeta", "tagOrder", "forecastTag"] },
  { id: "filters", on: true, keys: ["filters"] },
  { id: "stats", on: true, keys: ["log", "metrics", "counters"] },
  { id: "gtd", on: false, keys: ["focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute", "projectDeleteTasks", "reviewContexts"] },
  { id: "appearance", on: false, keys: ["language", "priorityStyle", "dateFormat", "calendarSystem", "density", "estimateStyle"] },
  { id: "calendar", on: false, keys: ["weekStart", "showFutureRecurrence", "upcomingRepeats", "holidayCountry", "holidayDates"] },
  { id: "choices", on: true, keys: CHOICE_KEYS },
];
function skippedKeys(groups) {
  const g = groups && typeof groups === "object" ? groups : {}; const out = ([]);
  SYNC_GROUPS.forEach(x => { if (!(x.id in g ? !!g[x.id] : x.on)) out.push(...x.keys); });
  return out;
}
const DATE_KEYS = ({ log: true, metrics: true });
const TTL = 90 * 864e5;
const COLLS = ["tasks", "projects", "pages"];
const hop = (o, k) => Object.hasOwn(o, k);
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const J0 = o => JSON.stringify(o === undefined ? null : o);
let JM = (null);
const J = o => { if (!JM || !o || typeof o !== "object") return J0(o); let v = JM.get(o); if (v === undefined) { v = J0(o); JM.set(o, v); } return v; };
const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
const SKEW_MS = 5 * 60 * 1000;
const timeOf = v => (typeof v === "number" ? num(v) : typeof v === "string" && v ? (Date.parse(v) || 0) : 0);
const clampTime = (v, now) => (num(v) > now + SKEW_MS ? now : v);
function tombMs(m) {
  let copy = null;
  for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && isFinite(v)) continue; const t = typeof v === "string" ? Date.parse(v) : NaN; copy = copy || { ...m }; if (isFinite(t)) copy[k] = t; else delete copy[k]; }
  return copy || m;
}
function clampMap(m, now, signed) {
  if (!m || typeof m !== "object") return m; let copy = null;
  for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && Math.abs(v) > now + SKEW_MS) { copy = copy || { ...m }; copy[k] = signed && v < 0 ? -now : now; } }
  return copy || m;
}
const REC_TIMES = ["updatedAt", "deletedAt", "createdAt", "tsdAt"];
function clampRecord(r, now, coll, gc) {
  if (!r || typeof r !== "object") return r; let o = null;
  for (const k of REC_TIMES) if (timeOf(r[k]) > now + SKEW_MS) { o = o || { ...r }; o[k] = now; }
  if (r.blk && typeof r.blk === "object") { const b = clampMap(r.blk, now, true); if (b !== r.blk) { o = o || { ...r }; o.blk = b; } }
  if (r._clk !== undefined) { const c = cleanClk(r._clk, now, coll, o || r, gc); if (c !== r._clk) { o = o || { ...r }; if (c === undefined) delete o._clk; else o._clk = c; } }
  return o || r;
}

const CLK_RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
const MAX_CLK_KEYS = CF.MAX_CLK_KEYS, MAX_CLK_KEY_LEN = 64;
const validClock = h => typeof h === "string" && h.length <= 29 && CLK_RE.test(h);
function clampClock(h, now) {
  return !validClock(h) || parseInt(h.slice(0, 9), 36) <= now + SKEW_MS ? h : msHlc(now) + h.slice(13);
}
const msHlc = t => { const s = Math.max(0, Math.floor(t)).toString(36); return (s.length >= 9 ? s.slice(-9) : "0".repeat(9 - s.length) + s) + "0000"; };
function cleanClk(c, now, coll, rec, gc) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return undefined;
  const ks = Object.keys(c); if (ks.length > CF.clkCap(coll) + 1) return undefined;
  let o = null;
  for (const k of ks) {
    const v = c[k]; let nv;
    if (k === "@") nv = typeof v === "number" && isFinite(v) && v >= 0 ? clampTime(v, now) : undefined;
    else {
      const p = CF.parseKey(k);
      if (p === false) nv = undefined;
      else if (p) nv = CF.cleanEntry(p, v, ( h) => clampClock(h, now));
      else nv = UNSAFE_KEY(k) || k.length > MAX_CLK_KEY_LEN || !validClock(v) ? undefined : clampClock(v, now);
    }
    if (nv !== v) { o = o || { ...c }; if (nv === undefined) delete o[k]; else o[k] = nv; }
  }
  const t = CF.capTombs(o || c, coll);
  const cur = !!(coll && rec && t && t["@"] === timeOf(rec.updatedAt));
  const r = cur ? CF.reconcile(coll, rec, t) : t;
  return cur && gc ? gcClk(r, gc, coll + "\0" + rec.id) : r;
}
function gcTomb(k, v, gc) {
  if (typeof v !== "string" || v[0] !== "~" || !/[.#]/.test(k)) return false;
  const i = v.indexOf("~", 1); const del = i < 0 ? v.slice(1) : v.slice(1, i);
  if (!validClock(del)) return false;
  const w = gc.below.get(del.slice(13));
  return typeof w === "number" && parseInt(del.slice(0, 9), 36) < w - SKEW_MS;
}
function gcClk(c, gc, tag) {
  if (!c || typeof c !== "object" || !gc || !(gc.below instanceof Map) || !gc.below.size) return c; let o = null;
  for (const k of Object.keys(c)) if (gcTomb(k, c[k], gc) && !(gc.only && !gc.only.has(tag + "\0" + k + "\0" + c[k]))) { o = o || { ...c }; delete o[k]; }
  return o || c;
}
function tombsOf(s) {
  const out = new Set();
  for (const col of COLLS) {
    const c = s && s[col]; if (!c || typeof c !== "object") continue;
    for (const id of Object.keys(c)) { const k = c[id] && c[id]._clk; if (!k || typeof k !== "object") continue; for (const f of Object.keys(k)) { const v = k[f]; if (typeof v === "string" && v[0] === "~" && /[.#]/.test(f)) out.add(col + "\0" + c[id].id + "\0" + f + "\0" + v); } }
  }
  return out;
}
function gcRecord(rec, gc) {
  const c = clkOf(rec); if (!c || !gc) return rec;
  const g = gcClk(c, gc); return g === c ? rec : Object.assign({}, rec, { _clk: g });
}
function clkOf(r) {
  const c = r && r._clk;
  if (!c || typeof c !== "object" || Array.isArray(c) || typeof c["@"] !== "number") return null;
  return c["@"] === timeOf(r.updatedAt) ? c : null;
}
const CLOCK_SKIP = ({ id: 1, _clk: 1, updatedAt: 1, deletedAt: 1, tsd: 1, timeSpent: 1, tsdAt: 1 });
const ABSENT = "\u0000";
function pickRecord(x, y, coll) {
  const base = coll === "pages" ? pickPage(x, y) : pick(x, y);
  if (!x || !y || x.deletedAt || y.deletedAt) return base;
  const cx = clkOf(x), cy = clkOf(y);
  if (!cx || !cy || J(x) === J(y)) return base;
  const ox = opTime(x), oy = opTime(y);
  const val = (r, k) => (hop(r, k) ? J(r[k]) : ABSENT);
  const out = { ...base };
  const blockMerged = coll === "pages" && base !== x && base !== y;
  const gx = CF.groups(cx), gy = CF.groups(cy);
  const X = { rec: x, clocks: cx, groups: gx }, Y = { rec: y, clocks: cy, groups: gy };
 const clk = {};
  new Set([...Object.keys(cx), ...Object.keys(cy)]).forEach(k => { if (k === "@" || CF.isFamilyKey(k)) return; const a = validClock(cx[k]) ? cx[k] : "", b = validClock(cy[k]) ? cy[k] : ""; const m = a >= b ? a : b; if (m) clk[k] = m; });
  const fam = clk;
  const side = ( a, b) => (ox !== oy ? (ox > oy ? "x" : "y") : a >= b ? "x" : "y");
  const keys = new Set(Object.keys(x)); Object.keys(y).forEach(k => keys.add(k));
  keys.forEach(k => {
    if (CLOCK_SKIP[k] || UNSAFE_KEY(k) || (coll === "pages" && k === "blk")) return;
    const kind = CF.kindOf(coll, k);
    if (kind) { const r = CF.mergeField(coll, k, x, y, gx, gy, side); if (r) { if (r.value === undefined) delete out[k]; else out[k] = r.value; Object.assign(fam, r.entries); return; } }
    if (coll === "pages" && k === "body" && blockMerged) return;
    const a = typeof cx[k] === "string" ? cx[k] : "", b = typeof cy[k] === "string" ? cy[k] : "";
    const vx = val(x, k), vy = val(y, k); let src = null;
    if (a !== b) src = a > b ? x : y;
    else if (vx !== vy) src = ox !== oy ? (ox > oy ? x : y) : vx >= vy ? x : y;
    if (kind) Object.assign(fam, familyOf(coll, k, src ? (src === x ? X : Y) : familySide(coll, k, X, Y, side)));
    if (!src) return;
    if (!hop(src, k)) delete out[k]; else out[k] = src[k];
  });
  if (coll === "pages" && (x.blk || y.blk)) out.blk = mergeBlk(x.blk, y.blk);
  CF.fit(clk, coll);
  const ex = sameSig(out, clk, x, cx), ey = sameSig(out, clk, y, cy);
  if (ex && ey) return base;
  if (ex && ox > oy) return x;
  if (ey && oy > ox) return y;
  out.updatedAt = Math.max(ox, oy) + 1;
  clk["@"] = out.updatedAt; out._clk = clk;
  return out;
}
function sameSig(o, oc, r, rc) {
  const fk = rec => Object.keys(rec).filter(k => (!CLOCK_SKIP[k] || k === "deletedAt") && rec[k] !== undefined);
  const ka = fk(o); if (ka.length !== fk(r).length) return false;
  for (const k of ka) {
    const a = o[k], b = r[k]; if (a === b) continue;
    if (b === undefined || (typeof a === "string" && typeof b === "string") || !hop(r, k) || J(a) !== J(b)) return false;
  }
  const ck = c => Object.keys(c).filter(k => k !== "@" && typeof c[k] === "string" && (CF.parseKey(k) || validClock(c[k])));
  const ca = ck(oc); if (ca.length !== ck(rc).length) return false;
  for (const k of ca) if (rc[k] !== oc[k]) return false;
  return true;
}
function familyOf(coll, k, { rec, clocks, groups }) {
  const g = groups.get(k); const o = ({});
  if (g) g.keys.forEach(( e) => { if (typeof clocks[e] === "string") o[e] = clocks[e]; });
  return g ? CF.reconcileFamily(coll, k, rec[k], o) : o;
}
function familySide(coll, k, X, Y, side) {
  const dx = CF.described(X.groups.get(k), X.rec[k]), dy = CF.described(Y.groups.get(k), Y.rec[k]);
  if (dx !== dy) return dx ? X : Y;
  return side(J0(familyOf(coll, k, X)), J0(familyOf(coll, k, Y))) === "x" ? X : Y;
}
function clampSetting(v, now) {
  const item = x => (x && typeof x === "object" && !Array.isArray(x) && num(x.updatedAt) > now + SKEW_MS ? Object.assign({}, x, { updatedAt: now }) : x);
  if (Array.isArray(v)) { let ch = false; const o = v.map(x => { const y = item(x); if (y !== x) ch = true; return y; }); return ch ? o : v; }
  if (v && typeof v === "object") { let o = null; for (const k of Object.keys(v)) { const y = item(v[k]); if (y !== v[k]) { o = o || { ...v }; o[k] = y; } } return o || v; }
  return v;
}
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

function itemsOf(key, val) {
  const m = new Map();
  if (Array.isArray(val)) val.forEach(x => { if (typeof x === "string") m.set(x, x); else if (x && x.id != null) m.set(String(x.id), x); });
  else if (val && typeof val === "object") Object.keys(val).forEach(k => m.set(k, val[k]));
  return m;
}
const isMapKey = (key, val) => !Array.isArray(val) && val && typeof val === "object";
function rebuild(key, sample, ordered) {
  if (isMapKey(key, sample)) { const o = ({}); ordered.forEach(([k, v]) => { o[k] = v; }); return o; }
  return ordered.map(([, v]) => v);
}
function mergeMax(x, y, preferY) {
  if (typeof x === "number" && typeof y === "number") return Math.max(x, y);
  if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
    const o = ({}); new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { o[k] = k in x && k in y ? mergeMax(x[k], y[k], preferY) : k in x ? clone(x[k]) : clone(y[k]); });
    return o;
  }
  if (x === undefined) return clone(y); if (y === undefined) return clone(x);
  return clone(preferY ? y : x);
}

function buildSnapshotFrom(state, meta = {}, now = Date.now()) {
  ["tasks", "projects", "pages", "settings"].forEach(k => pruneDeep(state[k], MAX_DEPTH - 2));
  const st = state.settings || {}; const track = { ...meta.settingsTrack || {} }; const stombs = clone(meta.settingsTombstones || {}) || {};
  const settings = ({}), settingsMeta = ({}); const skip = skippedKeys(meta.syncGroups);
  const edits = meta.settingsEdits && typeof meta.settingsEdits === "object" ? meta.settingsEdits : {}; const leftEdits = { ...edits };
  SYNC_KEYS.forEach(k => {
    if (st[k] === undefined || skip.includes(k)) return;
    settings[k] = clone(st[k]);
    const h = J(st[k]); const tr = track[k]; const ids = [...itemsOf(k, st[k]).keys()];
    const edited = num(edits[k]); delete leftEdits[k];
    let stamp;
    if (!tr) stamp = 1;
    else if (tr.hash !== h) {
      stamp = edited > num(tr.stamp) && edited <= now ? edited : now;
      if (!DATE_KEYS[k]) { const cur = new Set(ids); (tr.ids || []).forEach(( id) => { if (!cur.has(id)) { stombs[k] = stombs[k] || {}; stombs[k][id] = stamp; } }); }
    } else stamp = tr.stamp || 1;
    if (stombs[k]) ids.forEach(id => { if (stombs[k][id] && stombs[k][id] < stamp) delete stombs[k][id]; });
    settingsMeta[k] = stamp; track[k] = { hash: h, stamp, ids };
  });
  const tombstones = ({}); Object.entries(meta.tombstones || {}).forEach(([id, ts]) => { ts = clampTime(ts, now); if (now - ts <= TTL) tombstones[id] = ts; });
  pruneSettingsTombs(stombs, now);
  const snapshot = { format: FORMAT, version: VERSION, deviceId: meta.deviceId || "unknown", deviceName: meta.deviceName || "", savedAt: now, syncedAt: num((meta.sync || {}).lastSyncAt),
    tasks: clone(state.tasks || {}), projects: clone(state.projects || {}), pages: clone(state.pages || {}), tombstones, settings, settingsMeta, settingsTombstones: stombs };
  return { snapshot, meta: Object.assign({}, meta, { settingsTrack: track, settingsTombstones: stombs, tombstones, settingsEdits: leftEdits }) };
}
function pruneSettingsTombs(stombs, now) { Object.keys(stombs).forEach(k => { Object.keys(stombs[k] || {}).forEach(id => { if (now - stombs[k][id] > TTL) delete stombs[k][id]; }); if (!Object.keys(stombs[k] || {}).length) delete stombs[k]; }); }
function trackAfterApply(meta, merged) {
  const track = { ...meta.settingsTrack || {} }; const skip = skippedKeys(meta.syncGroups);
  SYNC_KEYS.forEach(k => { if (merged.settings && merged.settings[k] !== undefined && !skip.includes(k)) track[k] = { hash: J(merged.settings[k]), stamp: (merged.settingsMeta || {})[k] || 1, ids: [...itemsOf(k, merged.settings[k]).keys()] }; });
  return Object.assign({}, meta, { settingsTrack: track, settingsTombstones: clone(merged.settingsTombstones || {}), tombstones: clone(merged.tombstones || {}) });
}

const opTime = r => Math.max(num(r.updatedAt), num(r.deletedAt), num(r.createdAt));
const DELETE_WINDOW = 30 * 1000;
const TRASH_FIELDS = ["updatedAt", "deletedAt", "focused", "activity", "trashedWith", "firedKeys", "calEvents", "rev"];
const bodyOf = r => { const o = { ...r }; TRASH_FIELDS.forEach(k => { delete o[k]; }); return J(o); };
const contentOf = r => { const c = r && r._clk; if (!c || typeof c !== "object" || Array.isArray(c) || !("@" in c)) return bodyOf(r); const o = Object.assign({}, r, { _clk: Object.assign({}, c) }); delete o._clk["@"]; return bodyOf(o); };
function trashedFrom(del) {
  const c = del && del._clk; if (!c || typeof c !== "object" || Array.isArray(c)) return 0;
  const a = c["@"]; return typeof a === "number" && isFinite(a) && a > 0 && a !== timeOf(del.updatedAt) ? a : 0;
}
function liveSurvives(live, delAt, del) {
  const lt = opTime(live);
  if (Math.abs(lt - delAt) > DELETE_WINDOW) return lt > delAt;
  if (del && (num(del.rev) || num(live.rev)) && num(del.rev) !== num(live.rev)) return num(live.rev) > num(del.rev);
  const from = del ? trashedFrom(del) : 0;
  if (from) return lt > from && (lt > delAt || contentOf(del) !== contentOf(live));
  if (del && bodyOf(del) === bodyOf(live)) return false;
  return true;
}
const TSD_FIELDS = ["tsd", "timeSpent", "tsdAt"];
function withTime(w, src) {
  if (!w || !src || w === src || w.deletedAt || src.deletedAt || num(src.tsdAt) <= num(w.tsdAt)) return w;
  const o = { ...w }; TSD_FIELDS.forEach(k => { if (src[k] === undefined) delete o[k]; else o[k] = clone(src[k]); });
  return o;
}
function newest(r, t) {
  const o = { ...r }; const c = clkOf(r);
  if (!c && r._clk && typeof r._clk === "object" && r._clk["@"] === t) t++;
  o.updatedAt = t; if (c) o._clk = { ...c, "@": t };
  return o;
}
function overruled(live, del) {
  if (Math.abs(opTime(live) - opTime(del)) > DELETE_WINDOW) return false;
  if ((num(del.rev) || num(live.rev)) && num(del.rev) !== num(live.rev)) return false;
  return bodyOf(del) !== bodyOf(live);
}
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
const BID_RE = /\s\^([a-z0-9]{4,12})\s*$/;
const LIST_LINE = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/;
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
function trimEnd(s, chars) { let e = s.length; while (e > 0 && chars.indexOf(s[e - 1]) >= 0) e--; return e === s.length ? s : s.slice(0, e); }
function pageUnits(body, noIds) {
  const L = trimEnd(String(body || "").replace(/\r\n?/g, "\n"), "\n").split("\n");
 const raw = []; let cur = (null); let blank = 0;
 const open = ln => { const u = { lines: [ln], sep: raw.length ? "\n".repeat(blank + 1) : "\n".repeat(blank) }; raw.push(u); blank = 0; return u; };
  for (let i = 0; i < L.length; i++) {
    const ln = L[i]; const tr = ln.trim();
    if (!tr) { cur = null; blank++; continue; }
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
  const seen = ({}), ids = new Set();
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
const joinUnits = us => us.map(( u, i) => (i ? (u.sep && u.sep.length ? u.sep : "\n\n") : u.sep || "") + u.md).join("");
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
const sortedBlk = m => { const o = ({}); Object.keys(m).sort().forEach(k => { if (k !== "__proto__") o[k] = m[k]; }); return o; };
function mergeBlk(a, b) { const o = { ...a || {} }; Object.entries(b || {}).forEach(([k, v]) => { if (typeof v === "number" && (!(k in o) || Math.abs(v) > Math.abs(o[k]))) o[k] = v; }); return sortedBlk(o); }
function mergePageBodies(x, y) {
  if (!x.blk && !y.blk) return null;
  const w = pick(x, y), o = w === x ? y : x;
  const sw = w.blk || {}, so = o.blk || {}; const st = ( m, id) => num(m[id]);
  if (String(w.body || "") === String(o.body || "")) return Object.assign(clone(w), { blk: mergeBlk(sw, so) });
  const uw = pageUnits(w.body), uo = pageUnits(o.body); const mw = new Map(uw.map(u => [u.id, u])), mo = new Map(uo.map(u => [u.id, u]));
  const bothDel = Object.keys(sw).some(id => sw[id] < 0 && num(so[id]) < 0 && sw[id] !== so[id]);
  if (bothDel && uw.some(u => !mo.has(u.id) && st(sw, u.id) > 0) && uo.some(u => !mw.has(u.id) && st(so, u.id) > 0)) return null;
  const res = ([]);
  uw.forEach(u => {
    const v = mo.get(u.id);
    if (v) { res.push(u.explicit && v.md !== u.md && Math.abs(st(so, u.id)) > Math.abs(st(sw, u.id)) ? Object.assign({}, v, { sep: u.sep }) : u); return; }
    if (st(so, u.id) < 0 && -st(so, u.id) > st(sw, u.id)) return;
    res.push(u);
  });
  uo.forEach((u, i) => {
    if (mw.has(u.id)) return;
    if (st(sw, u.id) < 0 && -st(sw, u.id) >= st(so, u.id)) return;
    let at = 0; for (let k = i - 1; k >= 0; k--) { const j = res.findIndex(r => r.id === uo[k].id); if (j >= 0) { at = j + 1; break; } }
    const ins = { ...u }; if (at === 0 && res.length && !res[0].sep) res[0] = Object.assign({}, res[0], { sep: "\n\n" });
    res.splice(at, 0, ins);
  });
  if (res.length) res[0] = Object.assign({}, res[0], { sep: "" });
  return Object.assign(clone(w), { body: joinUnits(res), blk: mergeBlk(sw, so), updatedAt: Math.max(num(x.updatedAt), num(y.updatedAt)) });
}
function pickPage(x, y) {
  if (!x || !y || x.deletedAt || y.deletedAt || J(x) === J(y)) return pick(x, y);
  return mergePageBodies(x, y) || pick(x, y);
}
function validSnapshot(s) { return !!s && typeof s === "object" && s.format === FORMAT && typeof s.version === "number" && s.version <= VERSION && s.tasks && typeof s.tasks === "object"; }
const UNSAFE_KEY = k => k === "__proto__" || k === "constructor" || k === "prototype";
const MAX_DEPTH = 64;
function pruneDeep(root, max = MAX_DEPTH, check = false) {
  if (!root || typeof root !== "object") return 0;
  let n = 0; const stack = ([[root, 0]]);
  while (stack.length) {
    const [o, d] = (stack.pop());
    const keys = Array.isArray(o) ? o.map((_, i) => i) : Object.keys(o);
    for (const k of keys) {
      const v = o[k];
      if (!v || typeof v !== "object") continue;
      if (d + 1 >= max) { n++; if (check) return n; o[k] = null; } else stack.push([v, d + 1]);
    }
  }
  return n;
}
function dropBadRecords( s) {
  const ok = ( v) => !!isMapKey("", v);
  if (!ok(s)) return;
  for (const col of COLLS) {
    const c = s[col]; if (c == null) continue;
    if (!ok(c)) { s[col] = {}; continue; }
    for (const k of Object.keys(c)) if (!ok(c[k])) delete c[k];
  }
  if (s.tombstones != null) s.tombstones = ok(s.tombstones) ? tombMs(s.tombstones) : {};
}
function dropProtoKeys(v, d = 0) { if (!v || typeof v !== "object" || d > 64) return v; if (Array.isArray(v)) { v.forEach(x => dropProtoKeys(x, d + 1)); return v; } Object.keys(v).forEach(k => { if (UNSAFE_KEY(k)) delete v[k]; else dropProtoKeys(v[k], d + 1); }); return v; }
const SJ_DEF = { maxBytes: 64 * 1048576, maxDepth: 256, maxNodes: 8e6 };
const sjFail = (code, message) => ({ ok: false, value: undefined, error: { code, message }, issues: [], dropped: [] });
function sjParse(text, opts) {
  const o = Object.assign({}, SJ_DEF, opts || {});
  if (typeof text !== "string") return sjFail("type", "Not JSON text.");
  if (text.length > o.maxBytes) return sjFail("size", "The JSON text is too large.");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let d = 0, n = 0, str = false, esc = false, u = false, big = false, run = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (str) { if (esc) { esc = false; if (c === 117) u = true; } else if (c === 92) esc = true; else if (c === 34) str = false; continue; }
    if (c >= 48 && c <= 57) { if (++run > 300) big = true; continue; }
    if ((c === 101 || c === 69) && run) big = true;
    run = 0;
    if (c === 34) str = true;
    else if (c === 123 || c === 91) { if (++d > o.maxDepth) return sjFail("depth", "The JSON text is nested too deeply."); if (++n > o.maxNodes) return sjFail("nodes", "The JSON text has too many values."); }
    else if (c === 125 || c === 93) d--;
    else if ((c === 44 || c === 58) && ++n > o.maxNodes) return sjFail("nodes", "The JSON text has too many values.");
  }
  const risky = u || text.indexOf("__proto__") >= 0 || text.indexOf("constructor") >= 0 || text.indexOf("prototype") >= 0;
  const dropped = [];
  let inf = false;
  let v; try { v = risky || big ? JSON.parse(text, (k, x) => { if (typeof x === "number" && !isFinite(x)) inf = true; if (!UNSAFE_KEY(k)) return x; if (dropped.indexOf(k) < 0) dropped.push(k); return undefined; }) : JSON.parse(text); } catch (e) { return sjFail("syntax", "The text is not valid JSON."); }
  if (inf) return sjFail("number", "The JSON has a number too large to read.");
  const plainObj = !!v && typeof v === "object" && !Array.isArray(v);
  if ((o.want === "object" && !plainObj) || (o.want === "array" && !Array.isArray(v))) return sjFail("schema", "The JSON is not " + (o.want === "object" ? "an object." : "a list."));
  if (!o.schema) return { ok: true, value: v, error: null, issues: [], dropped };
  const r = sjCheck(v, o.schema);
  return r.value === undefined ? sjFail("schema", (r.issues[0] && r.issues[0].message) || "The JSON has the wrong shape.") : { ok: true, value: r.value, error: null, issues: r.issues, dropped };
}
function sjCheck(v, shape, path = "") {
  const issues = [];
  const bad = ( p, code, m) => { issues.push({ path: p, code, message: m }); return undefined; };
  const walk = (x, s, p, depth) => {
    if (!s || s.type === "any") return x;
    if (depth > 64) return bad(p, "depth", "Nested too deeply.");
    if (x === null && s.nullable) return null;
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const kind = x === null ? "null" : Array.isArray(x) ? "array" : typeof x === "number" ? (Number.isFinite(x) ? (Number.isInteger(x) ? "integer" : "number") : "nan") : typeof x;
    const t = types.find(( y) => y === kind || (y === "number" && kind === "integer"));
    if (!t) return bad(p, "type", `Expected ${types.join(" or ")}.`);
    if (s.enum && !s.enum.includes(x)) return bad(p, "enum", "Not one of the allowed values.");
    const size = typeof x === "number" ? x : typeof x === "string" || Array.isArray(x) ? x.length : null;
    if (size !== null && ((s.min !== undefined && size < s.min) || (s.max !== undefined && size > s.max))) return bad(p, "range", "Out of range.");
    if (t === "array") { const out = []; for (let i = 0; i < x.length; i++) { const y = walk(x[i], s.items, p + "[" + i + "]", depth + 1); if (y !== undefined) out.push(y); } return out; }
    if (t !== "object") return x;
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
const safeJSON = Object.freeze({ parse: sjParse, check: sjCheck, list: ( v) => (Array.isArray(v) ? v : []),
  text: ( v) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : ""), or: ( text, fallback, opts) => { const r = sjParse(text, opts); return r.ok ? r.value : fallback; }, LIMITS: Object.freeze({ ...SJ_DEF }) });
function mergeSnapshots(a, b, opts = {}) {
  const outer = JM; if (!JM) JM = new WeakMap();
  try { return mergeSnapshotsImpl(a, b, opts); } finally { JM = outer; }
}
function mergeSnapshotsImpl(a, b, opts) {
  const now = opts.now || Date.now(); const since = opts.since;
  pruneDeep(a); pruneDeep(b);
  dropProtoKeys(a); dropProtoKeys(b);
  dropBadRecords(a); dropBadRecords(b);
  const gb = opts.gc && opts.gc.below instanceof Map && opts.gc.below.size ? { below: opts.gc.below, only: tombsOf(a) } : opts.gc;
  a = clampFuture(a, now, opts.gc); b = clampFuture(b, now, gb);
  const blank = () => ({ tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
  a = Object.assign(blank(), a || {}); b = Object.assign(blank(), b || {});
  const out = ({ format: FORMAT, version: VERSION, deviceId: a.deviceId || b.deviceId, deviceName: a.deviceName || "", savedAt: Math.max(num(a.savedAt), num(b.savedAt)),
    tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} });
  const stats = { added: 0, updated: 0, removed: 0, conflicts: 0, conflictIds: ([]), cycleIds: ([]), staleIds: ([]) };
  const own = ( o, k) => (hop(o, k) ? o[k] : undefined);
  [a.tombstones, b.tombstones].forEach(tb => Object.entries(tb || {}).forEach(([id, ts]) => { if (now - ts <= TTL) out.tombstones[id] = Math.max(own(out.tombstones, id) || 0, ts); }));
  const hz = (s, t) => (t != null ? num(t) : "syncedAt" in s ? num(s.syncedAt) : 1 / 0), ha = hz(a, since), hb = hz(b);
  const old = ( h, g, o) => h < num(o.savedAt) - TTL && g >= h && COLLS.some(c => Object.keys(o[c] || {}).length) && h, oa = old(ha, hb, b), ob = old(hb, ha, a);
  COLLS.forEach(col => {
    const A = a[col] || {}, B = b[col] || {};
    new Set([...Object.keys(A), ...Object.keys(B)]).forEach(id => {
      const x = own(A, id), y = own(B, id); const pw = pickRecord(x, y, col);
      let w = col !== "tasks" || !x || !y ? pw : pw === x ? withTime(x, y) : pw === y ? withTime(y, x) : withTime(withTime(pw, x), y);
      const tomb = own(out.tombstones, id), h = x ? !y && oa : ob;
      if (h && !tomb && !w.deletedAt && opTime(w) <= h) { w = Object.assign({}, w, { deletedAt: now, updatedAt: now }); stats.staleIds.push(id); }
      const keep = !tomb || (w.deletedAt ? opTime(w) > tomb : liveSurvives(w, tomb, null));
      if (x && y && since != null && (pw === x || pw === y) && num(x.updatedAt) > since && num(y.updatedAt) > since && J(x) !== J(y)) { stats.conflicts++; stats.conflictIds.push(id); }
      if (keep) {
        out[col][id] = JSON.parse(J(w));
        if (col === "tasks") { if (!x) stats.added++; else if (w !== x && J(x) !== J(w)) stats.updated++; }
      } else if (x && col === "tasks") stats.removed++;
    });
  });
  const keys = new Set([...Object.keys(a.settings || {}), ...Object.keys(b.settings || {})].filter(k => SYNC_KEYS.includes(k)));
  keys.forEach(k => {
    const va = a.settings[k], vb = b.settings[k]; const sa = num(a.settingsMeta[k]), sb = num(b.settingsMeta[k]);
    out.settingsMeta[k] = Math.max(sa, sb);
    if (va === undefined) { out.settings[k] = clone(vb); return; }
    if (vb === undefined) { out.settings[k] = clone(va); return; }
    if (DATE_KEYS[k]) { out.settings[k] = mergeMax(va, vb, sb > sa); return; }
    if (va === null || vb === null || typeof va !== "object" || typeof vb !== "object") { out.settings[k] = clone(sb > sa ? vb : va); return; }
    const tombs = Object.create(null); [a.settingsTombstones[k], b.settingsTombstones[k]].forEach(t => Object.entries(t || {}).forEach(([id, ts]) => { tombs[id] = Math.max(tombs[id] || 0, ts); }));
    const ia = itemsOf(k, va), ib = itemsOf(k, vb); const bFirst = sb > sa;
    const order = bFirst ? [...ib.keys(), ...[...ia.keys()].filter(id => !ib.has(id))] : [...ia.keys(), ...[...ib.keys()].filter(id => !ia.has(id))];
    const res = ([]);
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
    const kept = new Set(res.map(r => r[0])); const tk = ({});
    Object.entries(tombs).forEach(([id, ts]) => { if (!kept.has(id) && now - ts <= TTL) tk[id] = ts; });
    if (Object.keys(tk).length) out.settingsTombstones[k] = tk;
  });
  COLLS.forEach(col => {
    const C = out[col], T = col === "tasks", ok = ( p) => (p = own(C, p)) && !p.deletedAt;
    const up = ( m) => { const r = C[m], it = T && (r.relations || []).find?.(( x) => x && x.kind === "parenttask" && ok(x.taskId)), p = T ? it && it.taskId : r.parentId; return !r.deletedAt && ok(p) && [m, p, it]; };
    for (let cyc; ; stats.cycleIds.push(cyc[1][0])) {
      const seen = new Map(); cyc = null;
      for (const s of Object.keys(C).sort()) { const path = []; let x = s, e; while (!seen.has(x) && (e = up(x))) { seen.set(x, s); path.push(e); x = e[1]; } if (seen.get(x) === s) { cyc = path.slice(path.findIndex(q => q[0] === x)); break; } }
      if (!cyc) break;
      cyc = cyc.map(q => { const c = clkOf(C[q[0]]); return [((c && c[q[2] ? "relations." + CF.keyOf("set", q[2]) : "parentId"]) || "").split("+")[0] || msHlc(opTime(C[q[0]])) + "0", q]; }).sort((u, v) => (u[0] + "\0" + u[1][0] > v[0] + "\0" + v[1][0] ? -1 : 1))[0];
      const [m, p] = cyc[1], H = msHlc(parseInt(cyc[0].slice(0, 9), 36) + 1) + cyc[0].slice(13);
      const fix = ( id, kind, o) => { const r = C[id], c = clkOf(r), n = { ...r }, z = c && { ...c }, rs = r.relations || [];
        if (!T) { n.parentId = null; if (z) z.parentId = H; } else if ((n.relations = rs.filter(( x) => !(x && x.kind === kind && x.taskId === o))).length === rs.length) return; else if (z) CF.stamp(col, "relations", rs, n, z, H, { now: 0, newId: String });
        n.updatedAt = opTime(r) + 1; if (z) { z["@"] = n.updatedAt; n._clk = z; } C[id] = n; };
      fix(m, "parenttask", p); if (T) fix(p, "subtask", m);
    }
  });
  return { snapshot: out, stats };
}
function diffStats(local, merged) {
  const s = { added: 0, updated: 0, removed: 0 };
  const A = (local && local.tasks) || {}, B = (merged && merged.tasks) || {};
  Object.keys(B).forEach(id => { if (!A[id]) s.added++; else if (J(A[id]) !== J(B[id])) s.updated++; });
  Object.keys(A).forEach(id => { if (!B[id]) s.removed++; });
  return s;
}
function planApply(state, merged, opts = {}) {
  const plan = ({ putTasks: [], delTasks: [], putProjects: [], delProjects: [], putPages: [], delPages: [], settings: {} }); const skip = opts.skip || [];
  const tb = merged.tombstones || {};
  const base = opts.base || null;
  [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([col, put, del]) => {
    const L = state[col] || {}, M = merged[col] || {}; const B = base ? base[col] || {} : null;
    const movedOn = id => !!(B && L[id] && J(L[id]) !== J(B[id]));
    Object.keys(M).forEach(id => {
      let m = M[id];
      if (movedOn(id)) m = pickRecord(L[id], m, col);
      if (col === "tasks") m = withTime(m, L[id]);
      if (J(L[id]) !== J(m)) plan[put].push(clone(m));
    });
    Object.keys(L).forEach(id => {
      if (M[id]) return;
      if (B && !B[id] && L[id] && !(num(tb[id]) && liveSurvives(L[id], num(tb[id]), null) === false)) return;
      plan[del].push([id, tb[id] || Date.now()]);
    });
  });
  const bs = base && base.settings;
  SYNC_KEYS.forEach(k => {
    if (!merged.settings || merged.settings[k] === undefined || skip.includes(k) || J((state.settings || {})[k]) === J(merged.settings[k])) return;
    if (bs && J((state.settings || {})[k]) !== J(bs[k])) return;
    plan.settings[k] = clone(merged.settings[k]);
  });
  return plan;
}

CF.bind({ pageUnits: ( s) => pageUnits(s, true), joinUnits });

return { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, DATE_KEYS, skippedKeys, TTL, SKEW_MS, MAX_DEPTH, pruneDeep, clone, num, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply,
  validSnapshot, UNSAFE_KEY, dropProtoKeys, safeJSON, clampFuture, opTime, liveSurvives, pick, withTime, pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage,
  pickRecord, clkOf, cleanClk, gcClk, gcRecord, validClock, clampClock, CLOCK_SKIP, TRASH_FIELDS, MAX_CLK_KEYS, MAX_CLK_KEY_LEN, CF, fnv };
})();
const SafeJSON = TrellisSyncMerge.safeJSON;
if (typeof module === "object" && module) module.exports = TrellisSyncMerge;
