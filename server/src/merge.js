"use strict";
const { stripProtoKeys } = require("./security");
/**
 * Trellis snapshot merge (pure, no I/O).
 *
 * When vendor/sync-merge.js (the app's pure merge, app/lib/sync-merge.js, copied by `npm run vendor`)
 * is present, `mergeSnapshots` runs the app's `TrellisSyncMerge.mergeSnapshots`, so the
 * server and every client resolve conflicts with literally the same code. This module
 * wraps it with server concerns: future-timestamp clamping (clock skew) and the
 * `{tasksAdded, tasksUpdated, ...}` stats shape. Without the vendored file it falls back
 * to `mergeSnapshotsFallback` below, which implements the same rules:
 *
 *  - Records (tasks, projects) are matched by id. Only on one side -> kept.
 *  - Both sides: the newer `updatedAt` wins. A soft delete's operation time is
 *    max(updatedAt, deletedAt, createdAt). Delete vs live edit: more than 30 s apart the newer
 *    operation wins; inside that window the live edit is kept unless it is an unchanged copy of
 *    the deleted record (or a lower `rev`), as Mindwtr documents. Exact ties are broken deterministically by content so every device
 *    converges on the same winner.
 *  - `tombstones` ({id: deletedAtMs}) record hard-purged ids. A record whose
 *    operation time is not newer than its tombstone is dropped. Tombstones older than
 *    90 days are pruned.
 *  - Settings: arrays of objects with an `id` merge per id (newest `updatedAt` wins,
 *    else the newer snapshot wins); `log` and `metrics` merge by date key taking the
 *    max; other plain objects merge key by key; scalars and primitive arrays come
 *    from the snapshot whose settings were saved last.
 *  - `updatedAt` values more than 5 minutes in the future are clamped to "now" for
 *    comparison (and counted), which is also what triggers the clock-skew warning.
 *
 * Snapshot format:
 *   {format:"trellis-sync", version:1, deviceId, deviceName, savedAt,
 *    tasks:{id:Task}, projects:{id:Project}, pages:{id:Page}, settings:{...}, tombstones:{id:ms}}
 *  Pages (wave 9, document pages) are records like tasks; the app's merge combines two edited copies of a page block by
 *  block, the fallback keeps the newer whole page.
 */

const FORMAT = "trellis-sync";
const VERSION = 1;
const TOMBSTONE_TTL_MS = 90 * 864e5;
const SKEW_MS = 5 * 60 * 1000;

const { isObj } = require("./obj");
const num = v => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : 0);

/* wave 11: prototype keys never become merged keys, and only own properties are read (docs/SECURITY-MODEL.md) */
const UNSAFE = k => k === "__proto__" || k === "constructor" || k === "prototype";
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

function emptySnapshot(now = Date.now()) {
  return { format: FORMAT, version: VERSION, deviceId: null, deviceName: null, savedAt: now, tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} };
}

/** Stable JSON (sorted keys) used for content comparison and deterministic tie-breaks. */
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (isObj(v)) return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}

/** stable(a) === stable(b), without building the strings (wave 11 perf: a no-op upload of 10,000 tasks compared every record
    as sorted JSON, ~0.5 s per request). Same rules: key order ignored, undefined compares as null, primitives as JSON. */
function sameStable(a, b, d = 0) {
  if (a === b) return true;
  if (d > 200) return stable(a) === stable(b);
  const aa = Array.isArray(a), ba = Array.isArray(b);
  if (aa || ba) { if (!aa || !ba || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameStable(a[i], b[i], d + 1)) return false; return true; }
  const oa = isObj(a), ob = isObj(b);
  if (oa || ob) {
    if (!oa || !ob) return false;
    const ka = Object.keys(a); if (ka.length !== Object.keys(b).length) return false;
    for (const k of ka) { if (!Object.prototype.hasOwnProperty.call(b, k) || !sameStable(a[k], b[k], d + 1)) return false; }
    return true;
  }
  return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
}

function makeClock(now) {
  const limit = now + SKEW_MS;
  const clamped = new Set();
  let maxSkew = 0;
  const ts = (v, id) => {
    const n = num(v);
    if (n > limit) { clamped.add(id); maxSkew = Math.max(maxSkew, n - now); return now; }
    return n;
  };
  return { ts, clamped, get maxSkew() { return maxSkew; } };
}

/* ---------- future-timestamp clamping (clock skew; wave 11, red team SRV2-01 / SRV2-02) ----------
   Every time a client can push into a merge is clamped to now when it is more than SKEW_MS ahead: record times, the
   snapshot's savedAt, tombstones (hard deletes), settings change stamps and settings tombstones. Unclamped, one far-future
   value wins every later merge (a tombstone deleted a record for good, settingsMeta pins a setting, savedAt froze the CalDAV
   sync-token). Both sides are clamped, so a value stored before this check heals at the next merge. */
const clampTime = (v, now) => (v > now + SKEW_MS ? now : v);
/** {key: ms} with values more than SKEW_MS ahead clamped to now (a copy when anything changed, else the same object). */
function clampMap(m, now) {
  if (!isObj(m)) return m;
  let copy = null;
  for (const [k, v] of Object.entries(m)) if (num(v) > now + SKEW_MS) { copy = copy || Object.assign({}, m); copy[k] = now; }
  return copy || m;
}

/** Operation time of a record: max(updatedAt, deletedAt, createdAt) — as in the app's js/sync/sync.js. */
function opTime(r, clock) { return Math.max(clock.ts(r.updatedAt, r.id), r.deletedAt ? clock.ts(r.deletedAt, r.id) : 0, clock.ts(r.createdAt, r.id)); }

/* Delete-vs-live window (Mindwtr; same rule as the app's js/sync/sync.js): more than 30 s apart the newer operation wins;
   inside the window a higher `rev` wins when present, an unchanged live copy lets the delete win, otherwise the live
   edit is kept. A deleted copy with stale clocks (an older client trashed it) keeps the "@" of the version it was
   trashed from: a live copy not newer than that version loses, one newer than it and than the delete wins (the app's
   trashedFrom). */
const DELETE_WINDOW_MS = 30 * 1000;
const TRASH_FIELDS = ["updatedAt", "deletedAt", "focused", "activity", "trashedWith", "firedKeys", "calEvents", "rev"];
const bodyOf = r => { const o = Object.assign({}, r); TRASH_FIELDS.forEach(k => { delete o[k]; }); return stable(o); };
/* bodyOf without the clocks' "@": a merge-relabelled copy of the trashed version is no concurrent edit (the app's contentOf) */
const contentOf = r => { const c = r && r._clk; if (!isObj(c) || !("@" in c)) return bodyOf(r); const o = Object.assign({}, r, { _clk: Object.assign({}, c) }); delete o._clk["@"]; return bodyOf(o); };
function trashedFrom(del, clock) {
  const c = del && del._clk; if (!isObj(c)) return 0;
  const a = c["@"]; return typeof a === "number" && Number.isFinite(a) && a > 0 && a !== clock.ts(del.updatedAt, del.id) ? a : 0;
}
function liveSurvives(live, delAt, del, clock) {
  const lt = opTime(live, clock);
  if (Math.abs(lt - delAt) > DELETE_WINDOW_MS) return lt > delAt;
  const rl = Number(live.rev) || 0, rd = del ? Number(del.rev) || 0 : 0;
  if (del && (rl || rd) && rl !== rd) return rl > rd;
  const from = del ? trashedFrom(del, clock) : 0;
  if (from) return lt > from && (lt > delAt || contentOf(del) !== contentOf(live));
  if (del && bodyOf(del) === bodyOf(live)) return false;
  return true;
}

/** Pick the winner of two versions of one record. Returns "a" | "b". */
function pickWinner(a, b, clock) {
  if (!!a.deletedAt !== !!b.deletedAt) { const del = a.deletedAt ? a : b, live = del === a ? b : a; const keepLive = liveSurvives(live, opTime(del, clock), del, clock); return (keepLive ? live : del) === a ? "a" : "b"; }
  const ta = opTime(a, clock), tb = opTime(b, clock);
  if (ta !== tb) return ta > tb ? "a" : "b";
  // Same operation time: a delete beats a live edit; then deterministic content order.
  if (!!a.deletedAt !== !!b.deletedAt) return a.deletedAt ? "a" : "b";
  return stable(a) >= stable(b) ? "a" : "b";
}

/* Tracked time (app js/sync/sync.js withTime, CONTRACT task.tsdAt): t.tsd / t.timeSpent change on the tracking device without
   bumping updatedAt, so they merge on their own stamp t.tsdAt. The copy whose time is counted further (newer tsdAt) gives
   tsd + timeSpent + tsdAt, whichever copy wins the rest of the record. Equal or missing stamps keep the winner's time.
   Deleted copies are left alone. */
const TSD_FIELDS = ["tsd", "timeSpent", "tsdAt"];
const tsdNum = v => (Number.isFinite(+v) ? +v : 0);
function withTime(w, src) {
  if (!isObj(w) || !isObj(src) || w === src || w.deletedAt || src.deletedAt || tsdNum(src.tsdAt) <= tsdNum(w.tsdAt)) return w;
  const o = Object.assign({}, w);
  for (const k of TSD_FIELDS) { if (src[k] === undefined) delete o[k]; else o[k] = JSON.parse(JSON.stringify(src[k])); }
  return o;
}

function mergeRecords(A, B, tombstones, clock, kind, stats) {
  const out = {};
  const ids = new Set([...Object.keys(A || {}), ...Object.keys(B || {})]);
  for (const id of ids) {
    if (UNSAFE(id)) continue;
    const a = A && A[id], b = B && B[id];
    let rec;
    if (a && b) {
      const same = sameStable(a, b);
      rec = same ? a : pickWinner(a, b, clock) === "a" ? a : b;
      if (!same && kind === "tasks") rec = withTime(rec, rec === a ? b : a);
      if (!same) { stats.conflicts++; stats.conflictIds.push(id); }
    } else rec = a || b;
    if (!isObj(rec)) continue;
    const tomb = tombstones[id];
    if (tomb && (rec.deletedAt ? opTime(rec, clock) <= tomb : !liveSurvives(rec, tomb, null, clock))) continue; // hard-purged elsewhere
    out[id] = rec;
  }
  return out;
}

/** Arrays of {id,...} objects merge per id; primitive arrays come from the newer side. */
function mergeArray(a, b, aNewer) {
  const objs = arr => Array.isArray(arr) && arr.length > 0 && arr.every(x => isObj(x) && typeof x.id === "string" && x.id);
  if (!objs(a) && !objs(b)) return aNewer ? a : b;
  if (!Array.isArray(a) || !a.length) return b;
  if (!Array.isArray(b) || !b.length) return a;
  if (!objs(a) || !objs(b)) return aNewer ? a : b;
  const order = [];
  const byId = new Map();
  const put = (x, fromA) => {
    const prev = byId.get(x.id);
    if (!prev) { order.push(x.id); byId.set(x.id, { x, fromA }); return; }
    const tp = num(prev.x.updatedAt), tx = num(x.updatedAt);
    const xWins = tx !== tp ? tx > tp : (fromA ? aNewer : !aNewer);
    if (xWins) byId.set(x.id, { x, fromA });
  };
  // Keep the newer side's ordering first, then anything only the other side has.
  (aNewer ? a : b).forEach(x => put(x, aNewer));
  (aNewer ? b : a).forEach(x => put(x, !aNewer));
  return order.map(id => byId.get(id).x);
}

function maxByDate(a, b) {
  const out = Object.assign({}, isObj(a) ? a : {});
  for (const [k, v] of Object.entries(isObj(b) ? b : {})) {
    if (UNSAFE(k)) continue;
    const cur = out[k];
    if (typeof v === "number" && typeof cur === "number") out[k] = Math.max(cur, v);
    else if (cur === undefined) out[k] = v;
    else if (typeof v === "number" && typeof cur !== "number") out[k] = v;
  }
  return out;
}

/** metrics: {date: {field: number | array | ...}} — numbers take the max, arrays the longer one. */
function mergeMetrics(a, b) {
  const out = Object.assign({}, isObj(a) ? a : {});
  for (const [day, mb] of Object.entries(isObj(b) ? b : {})) {
    if (UNSAFE(day)) continue;
    const ma = out[day];
    if (!isObj(ma) || !isObj(mb)) { out[day] = ma === undefined ? mb : typeof ma === "number" && typeof mb === "number" ? Math.max(ma, mb) : ma; continue; }
    const m = Object.assign({}, ma);
    for (const [k, v] of Object.entries(mb)) {
      if (UNSAFE(k)) continue;
      const cur = m[k];
      if (typeof v === "number" && typeof cur === "number") m[k] = Math.max(cur, v);
      else if (Array.isArray(v) && Array.isArray(cur)) m[k] = v.length > cur.length ? v : cur;
      else if (cur === undefined) m[k] = v;
    }
    out[day] = m;
  }
  return out;
}

function mergeSettingsValue(a, b, aNewer, depth) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (Array.isArray(a) || Array.isArray(b)) return mergeArray(a, b, aNewer);
  if (isObj(a) && isObj(b) && depth < 4) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!UNSAFE(k)) out[k] = mergeSettingsValue(own(a, k), own(b, k), aNewer, depth + 1);
    return out;
  }
  return aNewer ? a : b;
}

function mergeSettings(sa, sb, aNewer) {
  sa = isObj(sa) ? sa : {}; sb = isObj(sb) ? sb : {};
  const out = {};
  for (const k of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
    if (UNSAFE(k)) continue;
    if (k === "log") out.log = maxByDate(sa.log, sb.log);
    else if (k === "metrics") out.metrics = mergeMetrics(sa.metrics, sb.metrics);
    else out[k] = mergeSettingsValue(own(sa, k), own(sb, k), aNewer, 1);
  }
  return out;
}

/* wave 11 (red team SRV2-02): a tombstone more than SKEW_MS in the future is clamped to now. Unclamped, a tombstone dated
   years ahead never expired and beat every re-creation of the record (a permanent targeted delete); clamping the stored side
   too heals one already on disk at the next merge. */
function mergeTombstones(ta, tb, now) {
  const out = {};
  for (const src of [ta, tb]) for (const [id, v] of Object.entries(isObj(src) ? src : {})) {
    if (UNSAFE(id)) continue;
    const t = clampTime(num(v), now);
    if (!t || now - t > TOMBSTONE_TTL_MS) continue;
    out[id] = Math.max(out[id] || 0, t);
  }
  return out;
}

function settingsTime(s) {
  const st = s && s.settings;
  return num((st && (st.updatedAt || st._updatedAt)) || 0) || num(s && s.savedAt);
}

function diffStats(base, merged, kind, stats) {
  const B = base || {};
  for (const [id, r] of Object.entries(merged)) {
    const prev = B[id];
    if (!prev) { if (!r.deletedAt) stats[kind + "Added"]++; continue; }
    if (sameStable(prev, r)) continue;
    if (r.deletedAt && !prev.deletedAt) stats[kind + "Deleted"]++;
    else stats[kind + "Updated"]++;
  }
  for (const id of Object.keys(B)) if (!merged[id] && !B[id].deletedAt) stats[kind + "Deleted"]++;
}

/**
 * Merge two snapshots. `a` is conventionally the stored/base copy and `b` the incoming
 * one; the result is symmetric except for the stats, which describe what changed
 * relative to `a`.
 * @returns {{snapshot: object, stats: object}}
 */
function mergeSnapshotsFallback(a, b, opts = {}) {
  tooDeep(a, MAX_DEPTH, true); tooDeep(b, MAX_DEPTH, true); // R4-01: prune before anything recurses (folder files skip validateSnapshot)
  stripProtoKeys(a); stripProtoKeys(b); // wave 11: in place, before any Object.assign
  const now = opts.now != null ? num(opts.now) : Date.now();
  a = isObj(a) ? a : emptySnapshot(0);
  b = isObj(b) ? b : emptySnapshot(0);
  const orig = a, info = { ids: new Set(), maxSkew: 0 };
  a = clampFuture(a, now, info); b = clampFuture(b, now, info); // stored copies keep no far-future time (SRV2-01 / 02)
  const clock = makeClock(now);
  const stats = {
    tasksAdded: 0, tasksUpdated: 0, tasksDeleted: 0,
    projectsAdded: 0, projectsUpdated: 0, projectsDeleted: 0, pagesAdded: 0, pagesUpdated: 0, pagesDeleted: 0,
    conflicts: 0, conflictIds: [], futureTimestampClamps: 0, maxClockSkewMs: 0,
  };
  const tombstones = mergeTombstones(a.tombstones, b.tombstones, now);
  const tasks = mergeRecords(a.tasks, b.tasks, tombstones, clock, "tasks", stats);
  const projects = mergeRecords(a.projects, b.projects, tombstones, clock, "projects", stats);
  const pages = mergeRecords(a.pages, b.pages, tombstones, clock, "pages", stats);
  const aNewer = settingsTime(a) >= settingsTime(b);
  const settings = mergeSettings(a.settings, b.settings, aNewer);
  diffStats(orig.tasks, tasks, "tasks", stats);
  diffStats(orig.projects, projects, "projects", stats);
  diffStats(orig.pages, pages, "pages", stats);
  stats.futureTimestampClamps = new Set([...clock.clamped, ...info.ids]).size;
  stats.maxClockSkewMs = Math.max(clock.maxSkew, info.maxSkew);
  stats.conflictIds = stats.conflictIds.slice(0, 50);
  const newer = aNewer ? a : b;
  const snapshot = {
    format: FORMAT, version: VERSION,
    deviceId: newer.deviceId ?? null, deviceName: newer.deviceName ?? null,
    savedAt: clampTime(Math.max(num(a.savedAt), num(b.savedAt)), now) || now,
    tasks, projects, pages, settings, tombstones,
  };
  // Pass through the app's settings bookkeeping (per-key change times, removed-item tombstones).
  if (isObj(a.settingsMeta) || isObj(b.settingsMeta)) snapshot.settingsMeta = clampMap(maxByDate(a.settingsMeta, b.settingsMeta), now);
  if (isObj(a.settingsTombstones) || isObj(b.settingsTombstones)) {
    snapshot.settingsTombstones = {};
    for (const src of [a.settingsTombstones, b.settingsTombstones]) for (const [k, m] of Object.entries(isObj(src) ? src : {})) if (!UNSAFE(k)) snapshot.settingsTombstones[k] = clampMap(maxByDate(snapshot.settingsTombstones[k], m), now);
  }
  return { snapshot, stats };
}

/* ---------- preferred path: the app's own merge ---------- */
let AppSync = null;
try {
  const m = require("../vendor/sync-merge.js"); // app/lib/sync-merge.js (the same code js/sync/sync.js runs in the app)
  if (m && typeof m.mergeSnapshots === "function") AppSync = m;
} catch { AppSync = null; }
/* Edgeless whiteboards (vendor/edgeless-model.js = app/lib/edgeless-model.js): page.mode, page.edgelessTheme and the
   elements of page.edgeless are validated with the app's own schema (type allow-list, finite bounded numbers, text and
   stroke-point caps, at most 2,000 elements). Without the vendored file only the array cap is checked. */
let Edgeless = null;
try { const m = require("../vendor/edgeless-model.js"); if (m && typeof m.validatePage === "function") Edgeless = m; } catch { Edgeless = null; }

/** Copy of a snapshot with every time more than SKEW_MS in the future clamped to now: record times (counted in info.ids
    for the clock-skew warning), savedAt, tombstones, settingsMeta and settingsTombstones. See clampTime above. */
function clampFuture(s, now, info = { ids: new Set(), maxSkew: 0 }) {
  if (!isObj(s)) return s;
  const out = Object.assign({}, s);
  for (const col of ["tasks", "projects", "pages"]) {
    if (!isObj(s[col])) continue;
    let copy = null;
    for (const [id, r] of Object.entries(s[col])) {
      if (!isObj(r)) continue;
      const fix = {};
      for (const k of ["updatedAt", "deletedAt", "createdAt"]) {
        const v = r[k];
        // ISO strings too (validateSnapshot accepts them): a string date years ahead would otherwise pass unclamped
        const n = typeof v === "number" ? v : typeof v === "string" && v ? num(v) : 0;
        if (n > now + SKEW_MS) { fix[k] = now; info.maxSkew = Math.max(info.maxSkew, n - now); }
      }
      if (Object.keys(fix).length) { copy = copy || Object.assign({}, s[col]); copy[id] = Object.assign({}, r, fix); info.ids.add(id); }
    }
    if (copy) out[col] = copy;
  }
  if (num(s.savedAt) > now + SKEW_MS) out.savedAt = now;
  if (isObj(s.tombstones)) out.tombstones = clampMap(s.tombstones, now);
  if (isObj(s.settingsMeta)) out.settingsMeta = clampMap(s.settingsMeta, now);
  if (isObj(s.settingsTombstones)) {
    let copy = null;
    for (const [k, m] of Object.entries(s.settingsTombstones)) { const c = clampMap(m, now); if (c !== m) { copy = copy || Object.assign({}, s.settingsTombstones); copy[k] = c; } }
    if (copy) out.settingsTombstones = copy;
  }
  return out;
}

/**
 * Merge two snapshots. `a` is the stored/base copy, `b` the incoming one. The merged
 * records do not depend on argument order; `stats` describe changes relative to `a`.
 * @returns {{snapshot: object, stats: object, engine: string}}
 */
function mergeSnapshots(a, b, opts = {}) {
  if (!AppSync || opts.engine === "fallback") return Object.assign(mergeSnapshotsFallback(a, b, opts), { engine: "fallback" });
  tooDeep(a, MAX_DEPTH, true); tooDeep(b, MAX_DEPTH, true); // R4-01: prune before anything recurses (folder files skip validateSnapshot)
  stripProtoKeys(a); stripProtoKeys(b); // wave 11: in place, before any Object.assign
  const now = opts.now != null ? num(opts.now) : Date.now();
  a = isObj(a) ? a : emptySnapshot(0);
  b = isObj(b) ? b : emptySnapshot(0);
  const info = { ids: new Set(), maxSkew: 0 };
  const ca = clampFuture(a, now, info), cb = clampFuture(b, now, info);
  const r = AppSync.mergeSnapshots(ca, cb, { now });
  const snapshot = r.snapshot;
  const newer = num(cb.savedAt) > num(ca.savedAt) ? b : a; // clamped savedAt: a far-future one does not pick the device name
  snapshot.deviceId = newer.deviceId ?? snapshot.deviceId ?? null;
  snapshot.deviceName = newer.deviceName ?? snapshot.deviceName ?? null;
  snapshot.savedAt = clampTime(num(snapshot.savedAt), now) || now;
  const stats = {
    tasksAdded: 0, tasksUpdated: 0, tasksDeleted: 0, projectsAdded: 0, projectsUpdated: 0, projectsDeleted: 0, pagesAdded: 0, pagesUpdated: 0, pagesDeleted: 0,
    conflicts: 0, conflictIds: [], futureTimestampClamps: info.ids.size, maxClockSkewMs: info.maxSkew,
  };
  // parent cycles the app merge broke and records it moved to the trash for a device away past the tombstone TTL
  // (app/CONTRACT.md "Parent cycles" and "Devices away longer than the tombstone TTL")
  for (const k of ["cycleIds", "staleIds"]) stats[k] = (r.stats && Array.isArray(r.stats[k]) ? r.stats[k] : []).slice(0, 50);
  for (const col of ["tasks", "projects", "pages"]) {
    const A = isObj(a[col]) ? a[col] : {}, B = isObj(b[col]) ? b[col] : {};
    for (const id of Object.keys(A)) if (B[id] && !sameStable(A[id], B[id])) { stats.conflicts++; if (stats.conflictIds.length < 50) stats.conflictIds.push(id); }
  }
  diffStats(a.tasks, snapshot.tasks || {}, "tasks", stats);
  diffStats(a.projects, snapshot.projects || {}, "projects", stats);
  diffStats(a.pages, snapshot.pages || {}, "pages", stats);
  // upToDate: the merged copy holds exactly the uploaded data, so the uploader needs nothing back (wave 11 perf: it can skip
  // downloading the whole snapshot again after a no-op or local-only sync)
  const upToDate = ["tasks", "projects", "pages", "tombstones", "settings", "settingsMeta", "settingsTombstones"].every(k => sameStable(isObj(snapshot[k]) ? snapshot[k] : {}, isObj(b[k]) ? b[k] : {}));
  return { snapshot, stats, engine: "trellis-app", upToDate };
}

/* Per-field clocks (app CRDT step 1, app/CONTRACT.md "Per-field clocks"): rec._clk = {field: hlc string, "@": updatedAt}.
   An upload whose _clk is not of that shape, or larger than any record needs, is refused; the shared merge
   (vendor/sync-merge.js cleanClk) then drops malformed entries and clamps clocks more than SKEW_MS ahead. */
const MAX_CLK_KEYS = 1025; // 1024 entries + "@" (vendor/crdt-fields.js MAX_CLK_KEYS); pages: CF.clkCap("pages") + 1 (whiteboards)
const clkKeyCap = coll => (AppSync && AppSync.CF && AppSync.CF.clkCap ? AppSync.CF.clkCap(coll) + 1 : coll === "pages" ? 4097 : MAX_CLK_KEYS);
/* CRDT step 2 (vendor/crdt-fields.js, app/CONTRACT.md "Nested arrays and block text"): nested arrays and text keep
   per-item / per-block entries in the same map, with strict keys and values:
     "<field>.<itemId>"   an item clock "<hlc>" / "<hlc>+<evidence hlc>", or a tombstone "~<hlc>" / "~<hlc>~<hlc>"
     "<field>#<blockId>"  a block "<hlc|0>:<hash>", or a tombstone
     "<field>^"           order clock (an hlc);  "<field>$"  digest ([0-9a-z]{1,40}; "a"/"t" + 32 hex since R5-04)
   field: [A-Za-z][A-Za-z0-9_]{0,39} (no prototype key), id: [A-Za-z0-9_-]{1,40}. At most MAX_FIELD_ENTRIES entries and
   MAX_TOMBS tombstones per field (an honest client never writes more; the shared merge trims anything it lets through).
   page.edgeless may hold more: CF.fieldEntryCap("pages", "edgeless") = 2,102. */
const MAX_TOMBS = 100, MAX_FIELD_ENTRIES = 602; // vendor/crdt-fields.js MAX_TOMBS, MAX_FIELD_ENTRIES
const fieldCap = (coll, f) => (AppSync && AppSync.CF && AppSync.CF.fieldEntryCap ? AppSync.CF.fieldEntryCap(coll, f) : coll === "pages" && f === "edgeless" ? 2102 : MAX_FIELD_ENTRIES);
const HLC_SRC = "[0-9a-z]{13}[0-9a-z]{1,16}";
const FAMILY_KEY = /^([A-Za-z][A-Za-z0-9_]{0,39})(?:([.#])([A-Za-z0-9_-]{1,40})|([$^]))$/;
const FAM_VALUE = {
  ".": new RegExp(`^(?:${HLC_SRC}(?:\\+${HLC_SRC})?|~${HLC_SRC}(?:~${HLC_SRC})?)$`),
  "#": new RegExp(`^(?:(?:${HLC_SRC}|0):[0-9a-z]{1,16}|~${HLC_SRC}(?:~${HLC_SRC})?)$`),
  "^": new RegExp(`^${HLC_SRC}$`),
  "$": /^[0-9a-z]{1,40}$/,
};
function clockError(c, rec, coll) {
  if (!isObj(c)) return "must be an object";
  const ks = Object.keys(c);
  const cap = clkKeyCap(coll);
  if (ks.length > cap) return `has more than ${cap} entries`;
  const per = new Map(), tombs = new Map();
  for (const f of ks) {
    const v = c[f];
    if (f === "@") { if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return "\"@\" must be epoch ms"; }
    else if (/[.#$^]/.test(f)) {
      const m = FAMILY_KEY.exec(f);
      if (!m || UNSAFE(m[1]) || (m[3] && UNSAFE(m[3]))) return "has a malformed item or block key";
      if (typeof v !== "string" || v.length > 64 || !FAM_VALUE[m[2] || m[4]].test(v)) return "has a malformed item or block entry";
      per.set(m[1], (per.get(m[1]) || 0) + 1); if (per.get(m[1]) > fieldCap(coll, m[1])) return `has more than ${fieldCap(coll, m[1])} entries for ${m[1]}`;
      if (v[0] === "~") { tombs.set(m[1], (tombs.get(m[1]) || 0) + 1); if (tombs.get(m[1]) > MAX_TOMBS) return `has more than ${MAX_TOMBS} tombstones for ${m[1]}`; }
    }
    else if (f.length > 200 || typeof v !== "string" || v.length > 40) return "entries must be clock strings";
  }
  // R5-01: a tombstone for an item the record's value holds, in entries that describe that value, is never written by an
  // honest client (it would delete the item at a later merge). Entries that no longer describe their value (a REST or MCP
  // edit since) may hold one: the shared merge leaves such stale clocks unused (and drops the tombstone once clocks are
  // current again: vendor/sync-merge.js cleanClk), so such data still syncs.
  if (AppSync && AppSync.CF && rec) for (const [f, b] of AppSync.CF.contradictions(coll, rec, c)) if (b.described) return `has a tombstone for an item ${f} holds`;
  return null;
}

/** R4-01: an iterative depth check (the merge and JSON.stringify recurse, so a deeply nested upload would overflow the stack). */
const MAX_DEPTH = 64;
function tooDeep(root, max, prune = false) {
  if (!root || typeof root !== "object") return false;
  let found = false; const stack = [[root, 0]];
  while (stack.length) {
    const [o, d] = stack.pop();
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (!v || typeof v !== "object") continue;
      if (d + 1 >= max) { found = true; if (!prune) return true; o[k] = null; } else stack.push([v, d + 1]);
    }
  }
  return found;
}

/* Merge budget (red team R5-02). The per-item / per-block merge (vendor/crdt-fields.js) runs for every record whose copies
   differ, on the event loop, and costs a few microseconds per item or block. mergeWork(stored, incoming) bounds that work
   before the merge: for every incoming record the stored copy also holds, each nested array or text field whose entries
   carry a digest ("<field>$", the only fields merged per item) on either side counts its items (arrays) or lines (texts,
   an upper bound of their blocks), at most 501 per side (larger values merge as one value; page.edgeless: 2,001). service.putData refuses an
   upload above config.maxMergeItems (TRELLIS_SYNC_MAX_MERGE_ITEMS) with 413. Linear in the upload's size, no parsing. */
const MERGE_CAP_PER_FIELD = 501;
function fieldWork(kind, v, cap = MERGE_CAP_PER_FIELD) {
  if (kind === "text") {
    if (typeof v !== "string" || !v) return 0;
    let n = 1; for (let i = v.indexOf("\n"); i >= 0 && n < MERGE_CAP_PER_FIELD; i = v.indexOf("\n", i + 1)) n++;
    return n;
  }
  if (kind === "map") return v && typeof v === "object" && !Array.isArray(v) ? Math.min(Object.keys(v).length, cap) : 0; // property values (cf), merged per key
  return Array.isArray(v) ? Math.min(v.length, cap) : 0;
}
function recordWork(coll, r, fields) {
  if (!isObj(r) || !isObj(r._clk)) return 0;
  let n = 0;
  const CF = AppSync && AppSync.CF;
  for (const f of Object.keys(fields)) if (fields[f] !== "log" && typeof r._clk[f + "$"] === "string") n += fieldWork(fields[f], r[f], CF && CF.itemCap ? CF.itemCap(coll, f) + 1 : MERGE_CAP_PER_FIELD);
  return n;
}
/** The per-item merge work a merge of incoming into stored can need (see above). */
function mergeWork(stored, incoming) {
  const CF = AppSync && AppSync.CF; if (!CF || !isObj(incoming)) return 0;
  let n = 0;
  for (const coll of ["tasks", "projects", "pages"]) {
    const B = incoming[coll], A = isObj(stored) ? stored[coll] : null, fields = CF.FIELDS[coll];
    if (!isObj(B) || !isObj(A) || !fields) continue;
    for (const id of Object.keys(B)) { const a = A[id]; if (a) n += recordWork(coll, a, fields) + recordWork(coll, B[id], fields); }
  }
  return n;
}

/* An upload that names few of the stored records (SRV-DATA-01). A merge of whole snapshots clones and compares every stored
   record, so its cost follows the stored library, not the upload: a few records sent against a large library would cost
   as much as a whole library. mergeInto merges such an upload against the stored records it names (by id, also through
   its tombstones) and the stored tombstones and settings, then puts the merged records back into a shallow copy of the
   stored snapshot. The records it does not name are left as they are, exactly as the whole merge leaves them (a record
   only one side holds is kept as it is, and the stored copy was merged and clamped when it was written).
   mergeCost(stored, incoming): the work estimate of a merge of incoming into stored: mergeWork (per-item merges of the
   records both hold) plus one unit for each stored record the merge goes over (all of them unless mergeInto merges the
   named ones only). */
const COLLS3 = ["tasks", "projects", "pages"];
const recCount = s => COLLS3.reduce((n, c) => n + (isObj(s) && isObj(s[c]) ? Object.keys(s[c]).length : 0), 0);
/** Merge only the named records when the upload names at most an eighth of a stored library of more than 2,000 records. */
const partialWorth = (stored, incoming) => { const n = recCount(stored); return n > 2000 && recCount(incoming) + (isObj(incoming) && isObj(incoming.tombstones) ? Object.keys(incoming.tombstones).length : 0) <= n / 8; };
function mergeCost(stored, incoming) {
  return mergeWork(stored, incoming) + (partialWorth(stored, incoming) ? recCount(incoming) : recCount(stored));
}
/** Whether an upload comes from a device whose last sync (syncedAt) is more than the tombstone TTL behind the stored copy. */
const staleUpload = (stored, incoming) => !!AppSync && typeof incoming.syncedAt === "number" && incoming.syncedAt < num(stored.savedAt) - AppSync.TTL;
/** Whether walking up the live parents from a named record (merged copy first, then the stored one) meets a record twice. */
function cycleNear(stored, merged, ids) {
  for (const c of COLLS3) {
    const S = isObj(stored[c]) ? stored[c] : {}, M = isObj(merged[c]) ? merged[c] : {};
    const get = id => { const x = Object.prototype.hasOwnProperty.call(M, id) ? M[id] : ids.has(id) || !Object.prototype.hasOwnProperty.call(S, id) ? undefined : S[id]; return isObj(x) && !x.deletedAt ? x : null; };
    const up = x => { if (c !== "tasks") return typeof x.parentId === "string" && get(x.parentId) ? x.parentId : null; const it = Array.isArray(x.relations) ? x.relations.find(v => isObj(v) && v.kind === "parenttask" && typeof v.taskId === "string" && get(v.taskId)) : null; return it ? it.taskId : null; };
    for (const id of ids) {
      const seen = new Set(); let x = get(id), k = id;
      while (x) { if (seen.has(k)) return true; seen.add(k); k = up(x); x = k == null ? null : get(k); }
    }
  }
  return false;
}
function mergeInto(stored, incoming, opts = {}) {
  if (!isObj(stored) || !isObj(incoming) || !partialWorth(stored, incoming)) return mergeSnapshots(stored, incoming, opts);
  const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
  const ids = new Set(isObj(incoming.tombstones) ? Object.keys(incoming.tombstones) : []);
  for (const c of COLLS3) if (isObj(incoming[c])) for (const id of Object.keys(incoming[c])) ids.add(id);
  const base = Object.assign({}, stored);
  for (const c of COLLS3) { const S = isObj(stored[c]) ? stored[c] : {}; const o = {}; for (const id of ids) if (own(S, id)) o[id] = S[id]; base[c] = o; }
  const r = mergeSnapshots(base, incoming, opts);
  // the whole merge also repairs parent cycles and trashes what a long-stale device brings back (app/CONTRACT.md "Parent
  // cycles", "Devices away longer than the tombstone TTL"); both can involve records the upload does not name, so such
  // uploads take the whole merge and the result stays the same as the whole merge's
  if (staleUpload(stored, incoming) || cycleNear(stored, r.snapshot, ids)) return mergeSnapshots(stored, incoming, opts);
  const out = Object.assign({}, r.snapshot); // the top-level fields as the whole merge makes them
  for (const c of COLLS3) {
    const S = isObj(stored[c]) ? stored[c] : {}, M = isObj(r.snapshot[c]) ? r.snapshot[c] : {};
    // opts.reuse: the caller's stored copy is its own working copy (src/store.js) and is not read again: changed in place
    // (copying a store working copy would read every record of it: src/lib-cache.js)
    const o = opts.reuse && isObj(stored[c]) ? S : Object.assign({}, S);
    for (const id of ids) { if (own(M, id)) o[id] = M[id]; else delete o[id]; }
    out[c] = o;
  }
  return Object.assign({}, r, { snapshot: out, upToDate: false, partial: true });
}

/** Shape validation for an uploaded snapshot. Returns an error string or null. */
function validateSnapshot(s, { maxItems = 50000 } = {}) {
  if (!isObj(s)) return "snapshot must be a JSON object";
  if (tooDeep(s, MAX_DEPTH)) return `snapshot is nested more than ${MAX_DEPTH} levels deep`; // R4-01
  if (s.format !== undefined && s.format !== FORMAT) return `format must be "${FORMAT}"`;
  if (s.version !== undefined && s.version !== VERSION) return `unsupported snapshot version ${s.version} (this server speaks ${VERSION})`;
  for (const k of ["tasks", "projects", "pages"]) {
    if (s[k] === undefined) continue;
    if (!isObj(s[k])) return `${k} must be an object keyed by id`;
    const entries = Object.entries(s[k]);
    if (entries.length > maxItems) return `${k} has more than ${maxItems} records`;
    for (const [id, r] of entries) {
      if (!isObj(r)) return `${k}.${id} must be an object`;
      if (typeof r.id !== "string" || r.id !== id) return `${k}.${id}.id must equal its key`;
      if (r.title !== undefined && typeof r.title !== "string") return `${k}.${id}.title must be a string`;
      if (r.name !== undefined && typeof r.name !== "string") return `${k}.${id}.name must be a string`;
      if (k === "pages" && r.body !== undefined && r.body !== null && typeof r.body !== "string") return `${k}.${id}.body must be a string`;
      if (r.updatedAt !== undefined && r.updatedAt !== null && typeof r.updatedAt !== "number" && typeof r.updatedAt !== "string") return `${k}.${id}.updatedAt must be epoch ms`;
      if (r._clk !== undefined) { const e = clockError(r._clk, r, k); if (e) return `${k}.${id}._clk ${e}`; }
      if (k === "pages") {
        // whiteboards (app/lib/edgeless-model.js): element allow-list and caps
        if (Edgeless) { const e = Edgeless.validatePage(r); if (e) return `${k}.${id}.${e}`; }
        else if (r.edgeless !== undefined && r.edgeless !== null && (!Array.isArray(r.edgeless) || r.edgeless.length > 2000)) return `${k}.${id}.edgeless must be an array of at most 2000 elements`;
      }
    }
  }
  if (s.settings !== undefined && !isObj(s.settings)) return "settings must be an object";
  if (s.tombstones !== undefined && !isObj(s.tombstones)) return "tombstones must be an object";
  // wave 11 (red team SRV2-01 / 02): savedAt and tombstone values are epoch ms (an ISO string is read as a date); anything
  // else is refused. Future values are not refused (a fast device clock is common) but clamped by the merge.
  const isTime = v => (typeof v === "number" && Number.isFinite(v) && v >= 0) || (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)));
  if (s.savedAt !== undefined && s.savedAt !== null && !isTime(s.savedAt)) return "savedAt must be epoch ms";
  if (isObj(s.tombstones)) for (const [id, v] of Object.entries(s.tombstones)) if (v !== null && !isTime(v)) return `tombstones.${id} must be epoch ms`;
  return null;
}

module.exports = { FORMAT, VERSION, TOMBSTONE_TTL_MS, SKEW_MS, MAX_DEPTH, tooDeep, emptySnapshot, mergeSnapshots, mergeSnapshotsFallback, validateSnapshot, mergeWork, mergeCost, mergeInto, stable, engine: AppSync ? "trellis-app" : "fallback" };
