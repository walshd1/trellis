/* Vendored from the Trellis app (js/sync.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis sync layer — shared by the artifact and the native/PWA builds.
 *
 * Snapshot: {format:"trellis-sync", version:1, deviceId, deviceName, savedAt, tasks:{id:task}, projects:{id:project},
 *            tombstones:{id: purgedAt}, settings:{<syncable subset>}, settingsMeta:{key: changedAt}, settingsTombstones:{key:{itemId: ts}}}
 * Merge (pure, see mergeSnapshots):
 *   - tasks/projects per id: newest operation time max(updatedAt, deletedAt) wins; on a tie a soft-delete wins, then a
 *     deterministic content comparison (so every device converges on the same winner).
 *   - purged records travel as tombstones for 90 days; a tombstone removes any copy whose operation time is not newer.
 *   - settings arrays/maps merge per item id (contexts by name, tagColors by tag); a changed item comes from the side whose
 *     setting changed most recently (settingsMeta); items removed on a device travel as settingsTombstones.
 *   - log / metrics merge by date key keeping the larger counts.
 *   - plain-value settings (numbers, strings, booleans) take the side whose settingsMeta is newer; a tie keeps side a.
 *   - settings groups (SYNC_GROUPS, Settings → Sync): a device with a group off leaves its keys out of its snapshot and
 *     ignores them on apply (meta.syncGroups); records may carry workspaceId (js/org-extra.js), which merges like any field.
 * File layout (Drive / WebDAV / folder): folder "Trellis Sync" with one file per device, trellis-sync-<deviceId>.json.
 *   A sync: list → read every device's file (including our own previous one) → merge into local → write our own file.
 * Providers (registerSyncProvider) decide where snapshots live. A "files" provider uses runFileSync with a transport
 *   {list() → [{id,name,modifiedTime}], read(id) → text, write(name, text, prevId?) → newId, remove(id)}.
 *   A "server" provider (e.g. Trellis Sync Server) pulls, merges and pushes itself and resolves {merged | remoteSnapshot, stats}.
 */
"use strict";
const TrellisSync = (() => {
  const FORMAT = "trellis-sync", VERSION = 1;
  const SYNC_KEYS = ["contexts", "tagColors", "areas", "people", "filters", "somedaySections", "cycles", "modules", "stickies", "counters", "boards", "metrics", "log", "tagHold", "tagDropped", "countdowns",
    // js/org-extra.js: workspaces, label/tag details, tag order, Inbox sections, Forecast tag, holiday calendar
    "workspaces", "tagMeta", "tagOrder", "inboxSections", "forecastTag", "holidayCountry", "holidayDates",
    // js/wave5-data.js: the quick-add syntax style, so the sync server parses captures (REST input, MCP, e-mail-in, webhook) the same way
    "quickAddMode",
    // js/ui-extra.js: per-key shortcuts, list themes (My Day and other built-in lists), task editor layout, quick-add token switches
    "keyMap", "listThemes", "editorLayout", "qaTokens",
    // js/wave5-big.js: plug-ins shared on purpose (each device still has to allow them), list background photos (small JPEGs)
    "syncedPlugins", "bgPhotos",
    // js/wave7-data.js: which device is tracking time right now (each device writes only its own entry; SP-X05)
    "trackPresence",
    // js/appflowy-pages.js: document pages ({id: page}); merged per page id like any settings map, purged pages travel as settings tombstones
    "pages",
    // js/zettel.js: Zettelkasten mode switch, per-workspace choices, note-ID style and word limit
    "zk",
    // js/wave11-search.js: saved searches, the citation library (CSL-JSON items by cite key) and the citation style
    "w11sSaved", "w11sBib", "w11sStyle",
    // optional settings groups (Settings → Sync → "Choose which settings sync"; off by default, see SYNC_GROUPS)
    "focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute",
    "language", "priorityStyle", "dateFormat", "density", "estimateStyle", "weekStart", "showFutureRecurrence", "upcomingRepeats"];
  /* Settings groups a device can choose to sync (Mindwtr "settings sync options"). Keys not in any group (areas, people,
     workspaces, Inbox sections, boards …) are library data and always sync. A device with a group off neither sends nor
     applies its keys (meta.syncGroups = {group: bool}); `on` is the default. */
  const SYNC_GROUPS = [
    { id: "tags", on: true, keys: ["contexts", "tagColors", "tagHold", "tagDropped", "tagMeta", "tagOrder", "forecastTag"] },
    { id: "filters", on: true, keys: ["filters"] },
    { id: "stats", on: true, keys: ["log", "metrics", "counters"] },
    { id: "gtd", on: false, keys: ["focusLimit", "includeStartingToday", "autoArchiveDays", "trashDays", "archiveRetentionDays", "reviewEvery", "clarifyMode", "clarifySteps", "dueSoonDays", "dailyGoal", "autoCompleteParent", "projectAutoComplete", "homeRoute"] },
    { id: "appearance", on: false, keys: ["language", "priorityStyle", "dateFormat", "density", "estimateStyle"] },
    { id: "calendar", on: false, keys: ["weekStart", "showFutureRecurrence", "upcomingRepeats", "holidayCountry", "holidayDates"] },
  ];
  /** Keys this device does not sync, from its group choices (meta.syncGroups). */
  function skippedKeys(groups) {
    const g = groups && typeof groups === "object" ? groups : {}; const out = [];
    SYNC_GROUPS.forEach(x => { if (!(x.id in g ? !!g[x.id] : x.on)) out.push(...x.keys); });
    return out;
  }
  const DATE_KEYS = { log: true, metrics: true };
  const TTL = 90 * 864e5;
  const FOLDER = "Trellis Sync", PREFIX = "trellis-sync-";
  const fileName = id => `${PREFIX}${id}.json`;
  const isSyncFile = n => typeof n === "string" && /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
  const deviceOfFile = n => (isSyncFile(n) ? n.slice(PREFIX.length, -5) : null);
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const J0 = o => JSON.stringify(o === undefined ? null : o);
  /* While mergeSnapshots runs, each record's JSON is computed once (wave 11 perf: a no-op merge of 15,000 records serialised
     every record three or four times). The memo lives for one merge only: records are not changed during it. */
  let JM = null;
  const J = o => { if (!JM || !o || typeof o !== "object") return J0(o); let v = JM.get(o); if (v === undefined) { v = J0(o); JM.set(o, v); } return v; };
  const num = v => (typeof v === "number" && isFinite(v) ? v : 0);
  /* ---------- future-timestamp clamp (clock skew / hostile writer; mirrors server/src/merge.js clampFuture) ----------
     With E2E or file sync no server can clamp, so the merge does: every time more than SKEW_MS ahead of now is taken as now
     (record updatedAt / deletedAt / createdAt / tsdAt, ISO strings too; tombstones; savedAt; settingsMeta; settings
     tombstones; settings item updatedAt; page block stamps). Unclamped, one far-future time won every merge for ever: a
     record edit nobody could override, a tombstone that never expired and beat every re-creation, a pinned setting. Both
     sides are clamped, so a value stored before this check heals at the next merge. */
  const SKEW_MS = 5 * 60 * 1000;
  const timeOf = v => (typeof v === "number" ? num(v) : typeof v === "string" && v ? (Date.parse(v) || 0) : 0);
  const clampTime = (v, now) => (num(v) > now + SKEW_MS ? now : v);
  /** Tombstone times as epoch ms: ISO strings (accepted by the server) are parsed, unreadable values dropped, so a purge is never lost to a NaN compare. */
  function tombMs(m) {
    let copy = null;
    for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && isFinite(v)) continue; const t = typeof v === "string" ? Date.parse(v) : NaN; copy = copy || Object.assign({}, m); if (isFinite(t)) copy[k] = t; else delete copy[k]; }
    return copy || m;
  }
  /** {key: ms} with values more than SKEW_MS ahead clamped to now (a copy when anything changed, else the same object). */
  function clampMap(m, now, signed) {
    if (!m || typeof m !== "object") return m; let copy = null;
    for (const k of Object.keys(m)) { const v = m[k]; if (typeof v === "number" && Math.abs(v) > now + SKEW_MS) { copy = copy || Object.assign({}, m); copy[k] = signed && v < 0 ? -now : now; } }
    return copy || m;
  }
  const REC_TIMES = ["updatedAt", "deletedAt", "createdAt", "tsdAt"];
  function clampRecord(r, now) {
    if (!r || typeof r !== "object") return r; let o = null;
    for (const k of REC_TIMES) if (timeOf(r[k]) > now + SKEW_MS) { o = o || Object.assign({}, r); o[k] = now; }
    if (r.blk && typeof r.blk === "object") { const b = clampMap(r.blk, now, true); if (b !== r.blk) { o = o || Object.assign({}, r); o.blk = b; } }
    return o || r;
  }
  function clampSetting(v, now) {
    const item = x => (x && typeof x === "object" && !Array.isArray(x) && num(x.updatedAt) > now + SKEW_MS ? Object.assign({}, x, { updatedAt: now }) : x);
    if (Array.isArray(v)) { let ch = false; const o = v.map(x => { const y = item(x); if (y !== x) ch = true; return y; }); return ch ? o : v; }
    if (v && typeof v === "object") { let o = null; for (const k of Object.keys(v)) { const y = item(v[k]); if (y !== v[k]) { o = o || Object.assign({}, v); o[k] = y; } } return o || v; }
    return v;
  }
  /** Copy of a snapshot with every time more than SKEW_MS in the future clamped to now (copy-on-write; input untouched). */
  function clampFuture(snap, now) {
    if (!snap || typeof snap !== "object") return snap;
    const out = Object.assign({}, snap);
    for (const col of ["tasks", "projects", "pages"]) {
      const c = snap[col]; if (!c || typeof c !== "object") continue; let copy = null;
      for (const id of Object.keys(c)) { const r = clampRecord(c[id], now); if (r !== c[id]) { copy = copy || Object.assign({}, c); copy[id] = r; } }
      if (copy) out[col] = copy;
    }
    if (num(snap.savedAt) > now + SKEW_MS) out.savedAt = now;
    if (snap.tombstones && typeof snap.tombstones === "object") out.tombstones = clampMap(tombMs(snap.tombstones), now);
    if (snap.settingsMeta && typeof snap.settingsMeta === "object") out.settingsMeta = clampMap(snap.settingsMeta, now);
    if (snap.settingsTombstones && typeof snap.settingsTombstones === "object") {
      let copy = null; for (const k of Object.keys(snap.settingsTombstones)) { const m = clampMap(snap.settingsTombstones[k], now); if (m !== snap.settingsTombstones[k]) { copy = copy || Object.assign({}, snap.settingsTombstones); copy[k] = m; } }
      if (copy) out.settingsTombstones = copy;
    }
    if (snap.settings && typeof snap.settings === "object") {
      let copy = null; for (const k of Object.keys(snap.settings)) { if (DATE_KEYS[k]) continue; const v = clampSetting(snap.settings[k], now); if (v !== snap.settings[k]) { copy = copy || Object.assign({}, snap.settings); copy[k] = v; } }
      if (copy) out.settings = copy;
    }
    return out;
  }

  /* ---------- settings items ---------- */
  function itemsOf(key, val) {
    const m = new Map();
    if (Array.isArray(val)) val.forEach(x => { if (typeof x === "string") m.set(x, x); else if (x && x.id != null) m.set(String(x.id), x); });
    else if (val && typeof val === "object") Object.keys(val).forEach(k => m.set(k, val[k]));
    return m;
  }
  const isMapKey = (key, val) => !Array.isArray(val) && val && typeof val === "object";
  function rebuild(key, sample, ordered) {
    if (isMapKey(key, sample)) { const o = {}; ordered.forEach(([k, v]) => { o[k] = v; }); return o; }
    return ordered.map(([, v]) => v);
  }
  function mergeMax(x, y, preferY) {
    if (typeof x === "number" && typeof y === "number") return Math.max(x, y);
    if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
      const o = {}; new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { o[k] = k in x && k in y ? mergeMax(x[k], y[k], preferY) : k in x ? clone(x[k]) : clone(y[k]); });
      return o;
    }
    if (x === undefined) return clone(y); if (y === undefined) return clone(x);
    return clone(preferY ? y : x);
  }

  /* ---------- snapshot building (pure) ---------- */
  /** state {tasks, projects, settings}; meta {deviceId, deviceName, tombstones, settingsTrack, settingsTombstones}. Returns {snapshot, meta}. */
  function buildSnapshotFrom(state, meta = {}, now = Date.now()) {
    const st = state.settings || {}; const track = Object.assign({}, meta.settingsTrack || {}); const stombs = clone(meta.settingsTombstones || {}) || {};
    const settings = {}, settingsMeta = {}; const skip = skippedKeys(meta.syncGroups);
    SYNC_KEYS.forEach(k => {
      if (st[k] === undefined || skip.includes(k)) return;
      settings[k] = clone(st[k]);
      const h = J(st[k]); const tr = track[k]; const ids = [...itemsOf(k, st[k]).keys()];
      let stamp;
      if (!tr) stamp = 1; // never synced from this device: treat as old so established data elsewhere wins conflicts
      else if (tr.hash !== h) {
        stamp = now;
        if (!DATE_KEYS[k]) { const cur = new Set(ids); (tr.ids || []).forEach(id => { if (!cur.has(id)) { stombs[k] = stombs[k] || {}; stombs[k][id] = now; } }); }
      } else stamp = tr.stamp || 1;
      if (stombs[k]) ids.forEach(id => { if (stombs[k][id] && stombs[k][id] < stamp) delete stombs[k][id]; });
      settingsMeta[k] = stamp; track[k] = { hash: h, stamp, ids };
    });
    const tombstones = {}; Object.entries(meta.tombstones || {}).forEach(([id, ts]) => { ts = clampTime(ts, now); if (now - ts <= TTL) tombstones[id] = ts; }); // far-future tombstones heal (clampFuture)
    pruneSettingsTombs(stombs, now);
    const snapshot = { format: FORMAT, version: VERSION, deviceId: meta.deviceId || "unknown", deviceName: meta.deviceName || "", savedAt: now,
      tasks: clone(state.tasks || {}), projects: clone(state.projects || {}), pages: clone(state.pages || {}), tombstones, settings, settingsMeta, settingsTombstones: stombs };
    return { snapshot, meta: Object.assign({}, meta, { settingsTrack: track, settingsTombstones: stombs, tombstones }) };
  }
  function pruneSettingsTombs(stombs, now) { Object.keys(stombs).forEach(k => { Object.keys(stombs[k] || {}).forEach(id => { if (now - stombs[k][id] > TTL) delete stombs[k][id]; }); if (!Object.keys(stombs[k] || {}).length) delete stombs[k]; }); }
  /** After applying a merged snapshot locally, remember its settings so the next build doesn't mistake them for local edits. */
  function trackAfterApply(meta, merged) {
    const track = Object.assign({}, meta.settingsTrack || {}); const skip = skippedKeys(meta.syncGroups);
    SYNC_KEYS.forEach(k => { if (merged.settings && merged.settings[k] !== undefined && !skip.includes(k)) track[k] = { hash: J(merged.settings[k]), stamp: (merged.settingsMeta || {})[k] || 1, ids: [...itemsOf(k, merged.settings[k]).keys()] }; });
    return Object.assign({}, meta, { settingsTrack: track, settingsTombstones: clone(merged.settingsTombstones || {}), tombstones: clone(merged.tombstones || {}) });
  }

  /* ---------- merge (pure) ---------- */
  const opTime = r => Math.max(num(r.updatedAt), num(r.deletedAt), num(r.createdAt));
  /* Delete-vs-live window (Mindwtr): when a delete and a live edit are more than 30 s apart the newer operation wins;
     inside the window a higher revision wins when records carry one (`rev`), otherwise the live item is kept so a
     concurrent edit on another device is not silently lost. A live copy whose body equals the deleted one (the same
     record before it was trashed, so no concurrent edit) counts as an older revision and lets the delete win. */
  const DELETE_WINDOW = 30 * 1000;
  const TRASH_FIELDS = ["updatedAt", "deletedAt", "focused", "activity", "trashedWith", "firedKeys", "calEvents", "rev"];
  const bodyOf = r => { const o = Object.assign({}, r); TRASH_FIELDS.forEach(k => { delete o[k]; }); return J(o); };
  /** true when the live record should survive a delete made at `delAt` (soft delete `del`, or a tombstone when del is null). */
  function liveSurvives(live, delAt, del) {
    const lt = opTime(live);
    if (Math.abs(lt - delAt) > DELETE_WINDOW) return lt > delAt;
    if (del && (num(del.rev) || num(live.rev)) && num(del.rev) !== num(live.rev)) return num(live.rev) > num(del.rev);
    if (del && bodyOf(del) === bodyOf(live)) return false;
    return true;
  }
  /* Tracked time (js/ui-sp.js): t.tsd {day: seconds} + t.timeSpent (minutes) change every second on the tracking device
     without bumping updatedAt, so they merge on their own stamp t.tsdAt = "the moment up to which this copy counts time".
     The copy whose time is counted further wins those fields, whichever copy wins the rest of the record; a server copy
     taken a minute ago can therefore never put the time back (SP-X06). Equal stamps (or none: older clients) keep the
     record winner's time, as before. */
  const TSD_FIELDS = ["tsd", "timeSpent", "tsdAt"];
  function withTime(w, src) {
    if (!w || !src || w === src || w.deletedAt || src.deletedAt || num(src.tsdAt) <= num(w.tsdAt)) return w;
    const o = Object.assign({}, w); TSD_FIELDS.forEach(k => { if (src[k] === undefined) delete o[k]; else o[k] = clone(src[k]); });
    return o;
  }
  function pick(x, y) {
    if (!x) return y; if (!y) return x;
    if (!!x.deletedAt !== !!y.deletedAt) { const del = x.deletedAt ? x : y, live = del === x ? y : x; return liveSurvives(live, opTime(del), del) ? live : del; }
    const ox = opTime(x), oy = opTime(y);
    if (ox !== oy) return ox > oy ? x : y;
    const dx = !!x.deletedAt, dy = !!y.deletedAt;
    if (dx !== dy) return dx ? x : y;
    return J(x) >= J(y) ? x : y;
  }
  /* ---------- document pages: block-level merge (js/wave9-pages.js) ----------
     A page body is split into merge units: a block with a trailing ` ^id` (appflowy-editor block id) is identified by that id;
     any other block (paragraph, list item, heading, table, code fence, callout, toggle, column group…) by a hash of its
     Markdown plus its occurrence number, so an edit is "remove the old block, add the new one". page.blk = {unitId: stamp}
     records when this device added (+ms) or removed (-ms) a unit (stampPageBlocks, called when a page is saved). Two live
     copies of a page merge unit by unit: units only one side has are kept unless the other side removed them later; an
     explicit-id unit edited on both sides takes the newer stamp. When both sides rewrote the same block (each removed it
     and added its own text) the newest whole page wins, as before. */
  const BID_RE = /\s\^([a-z0-9]{4,12})\s*$/;
  const LIST_LINE = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/;
  function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
  /** Body → [{id, md, sep, explicit}] (sep = the newlines before the unit). */
  function pageUnits(body) {
    const L = String(body || "").replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
    const raw = []; let cur = null; let blank = 0;
    const open = ln => { cur = { lines: [ln], sep: raw.length ? "\n".repeat(blank + 1) : "\n".repeat(blank) }; raw.push(cur); blank = 0; };
    for (let i = 0; i < L.length; i++) {
      const ln = L[i];
      if (!ln.trim()) { cur = null; blank++; continue; }
      let m, end = -1;
      if ((m = /^\s*(`{3,}|~{3,})/.exec(ln))) { const f = m[1]; const re = new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$"); for (let j = i + 1; j < L.length; j++) if (re.test(L[j])) { end = j; break; } if (end < 0) end = L.length - 1; }
      else if (/^\s*\$\$/.test(ln) && !/^\s*\$\$.+\$\$\s*$/.test(ln)) { for (let j = i + 1; j < L.length; j++) if (/\$\$/.test(L[j])) { end = j; break; } if (end < 0) end = L.length - 1; }
      else if (/^\s*<details\b/i.test(ln) && !/<\/details>\s*$/i.test(ln)) { let d = 0; for (let j = i + 1; j < L.length; j++) { if (/^\s*<details\b/i.test(L[j]) && !/<\/details>\s*$/i.test(L[j])) d++; else if (/^\s*<\/details>\s*$/i.test(L[j])) { if (d) d--; else { end = j; break; } } } if (end < 0) end = L.length - 1; }
      else if ((m = /^(:{3,})\s*[a-z]+\s*$/i.exec(ln))) { const n = m[1].length; let d = 0; for (let j = i + 1; j < L.length; j++) { const mm = /^(:{3,})\s*([a-z]*)\s*$/i.exec(L[j]); if (!mm || mm[1].length !== n) continue; if (mm[2]) d++; else if (d) d--; else { end = j; break; } } if (end < 0) end = L.length - 1; }
      if (end >= 0) { open(L.slice(i, end + 1).join("\n")); cur.done = true; cur = null; i = end; continue; }
      const isItem = LIST_LINE.test(ln), isHead = /^#{1,6}\s/.test(ln);
      if (!cur || cur.done || isItem || isHead || (cur.item && !/^\s/.test(ln))) { open(ln); cur.item = isItem; }
      else cur.lines.push(ln);
      if (isHead || BID_RE.test(ln)) cur.done = true;
    }
    const seen = {}, ids = new Set();
    return raw.map(r => {
      const md = r.lines.join("\n").replace(/[ \t]+$/gm, "");
      const last = md.split("\n").pop(); const m = BID_RE.exec(last);
      let id = m ? "b" + m[1] : null;
      if (!id || ids.has(id)) { const k = (seen[md] = (seen[md] || 0) + 1) - 1; id = "h" + fnv(md) + "." + k; }
      ids.add(id);
      return { id, md, sep: r.sep, explicit: id[0] === "b" };
    });
  }
  const joinUnits = us => us.map((u, i) => (i ? (u.sep && u.sep.length ? u.sep : "\n\n") : u.sep || "") + u.md).join("");
  /** blk after a local save: units added (+now) or removed (-now) since the previous body; stamps older than the TTL drop. */
  function stampPageBlocks(oldBody, newBody, blk, now = Date.now()) {
    const out = Object.assign({}, blk || {});
    if (String(oldBody || "") !== String(newBody || "")) {
      const o = new Map(pageUnits(oldBody).map(u => [u.id, u.md])); const n = pageUnits(newBody); const nIds = new Set(n.map(u => u.id));
      n.forEach(u => { if (!o.has(u.id) || o.get(u.id) !== u.md) out[u.id] = now; });
      o.forEach((md, id) => { if (!nIds.has(id)) out[id] = -now; });
    }
    Object.keys(out).forEach(k => { if (typeof out[k] !== "number" || !isFinite(out[k]) || now - Math.abs(out[k]) > TTL) delete out[k]; });
    return out;
  }
  function mergeBlk(a, b) { const o = Object.assign({}, a || {}); Object.entries(b || {}).forEach(([k, v]) => { if (typeof v === "number" && (!(k in o) || Math.abs(v) > Math.abs(o[k]))) o[k] = v; }); return o; }
  /** Two live copies of one page → the block-merged page, or null when only the newest whole page will do. */
  function mergePageBodies(x, y) {
    if (!x.blk && !y.blk) return null; // never edited block-aware on either side
    const w = pick(x, y), o = w === x ? y : x;
    const sw = w.blk || {}, so = o.blk || {}; const st = (m, id) => num(m[id]);
    if (String(w.body || "") === String(o.body || "")) return Object.assign(clone(w), { blk: mergeBlk(sw, so) });
    const uw = pageUnits(w.body), uo = pageUnits(o.body); const mw = new Map(uw.map(u => [u.id, u])), mo = new Map(uo.map(u => [u.id, u]));
    // the same block rewritten on both sides (each removed it at a different time and added its own units): no block merge
    const bothDel = Object.keys(sw).some(id => sw[id] < 0 && num(so[id]) < 0 && sw[id] !== so[id]);
    if (bothDel && uw.some(u => !mo.has(u.id) && st(sw, u.id) > 0) && uo.some(u => !mw.has(u.id) && st(so, u.id) > 0)) return null;
    const res = [];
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
      const ins = Object.assign({}, u); if (at === 0 && res.length && !res[0].sep) res[0] = Object.assign({}, res[0], { sep: "\n\n" });
      res.splice(at, 0, ins);
    });
    /* the merged body starts with its first unit, never with that unit's old separator: a unit that was not first on its side
       (the first block was edited, so its old copy was dropped) used to bring its "\n\n" to the top (FULL-APPFLOWY 162, w10d) */
    if (res.length) res[0] = Object.assign({}, res[0], { sep: "" });
    return Object.assign(clone(w), { body: joinUnits(res), blk: mergeBlk(sw, so), updatedAt: Math.max(num(x.updatedAt), num(y.updatedAt)) });
  }
  /** pick() for pages: two differing live copies merge block by block when they can. */
  function pickPage(x, y) {
    if (!x || !y || x.deletedAt || y.deletedAt || J(x) === J(y)) return pick(x, y);
    return mergePageBodies(x, y) || pick(x, y);
  }
  function validSnapshot(s) { return !!s && typeof s === "object" && s.format === FORMAT && typeof s.version === "number" && s.version <= VERSION && s.tasks && typeof s.tasks === "object"; }
  /* Prototype keys ("__proto__", "constructor", "prototype") from a sync file or server never reach Object.assign or a
     merged map (wave 11 security pass, docs/SECURITY-MODEL.md): dropped while parsing, and in place before a merge. */
  const UNSAFE_KEY = k => k === "__proto__" || k === "constructor" || k === "prototype";
  function dropProtoKeys(v, d = 0) { if (!v || typeof v !== "object" || d > 64) return v; if (Array.isArray(v)) { v.forEach(x => dropProtoKeys(x, d + 1)); return v; } Object.keys(v).forEach(k => { if (UNSAFE_KEY(k)) delete v[k]; else dropProtoKeys(v[k], d + 1); }); return v; }
  function parseSnapshot(text) {
    if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length); // wave 11 (CRY-03)
    let s; try { s = typeof text === "string" ? JSON.parse(text, (k, v) => (UNSAFE_KEY(k) ? undefined : v)) : dropProtoKeys(text); } catch (e) { throw { code: "bad_file", message: "Not valid JSON" }; }
    if (s && typeof s === "object" && ["tasks", "projects", "pages"].reduce((n, k) => n + (s[k] && typeof s[k] === "object" ? Object.keys(s[k]).length : 0), 0) > MAX_RECORDS) throw { code: "too_large", message: "The sync data holds too many records, so this device didn't open it." };
    if (!validSnapshot(s)) throw { code: "bad_file", message: s && s.format === FORMAT ? "Made by a newer version of Trellis" : "Not a Trellis sync file" };
    return Object.assign({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, s);
  }
  /** Merge snapshot b into a. opts {now, since}: since = last successful sync on this device (counts true conflicts). Stats are relative to a. */
  function mergeSnapshots(a, b, opts = {}) {
    const outer = JM; if (!JM) JM = new WeakMap();
    try { return mergeSnapshotsImpl(a, b, opts); } finally { JM = outer; }
  }
  function mergeSnapshotsImpl(a, b, opts) {
    const now = opts.now || Date.now(); const since = opts.since;
    dropProtoKeys(a); dropProtoKeys(b);
    a = clampFuture(a, now); b = clampFuture(b, now); // no time more than SKEW_MS ahead wins (see clampFuture)
    a = Object.assign({ tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, a || {});
    b = Object.assign({ tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, b || {});
    const out = { format: FORMAT, version: VERSION, deviceId: a.deviceId || b.deviceId, deviceName: a.deviceName || "", savedAt: Math.max(num(a.savedAt), num(b.savedAt)),
      tasks: {}, projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} };
    const stats = { added: 0, updated: 0, removed: 0, conflicts: 0, conflictIds: [] };
    [a.tombstones, b.tombstones].forEach(tb => Object.entries(tb || {}).forEach(([id, ts]) => { if (now - ts <= TTL) out.tombstones[id] = Math.max(out.tombstones[id] || 0, ts); }));
    ["tasks", "projects", "pages"].forEach(col => {
      const A = a[col] || {}, B = b[col] || {};
      new Set([...Object.keys(A), ...Object.keys(B)]).forEach(id => {
        const x = A[id], y = B[id]; const pw = col === "pages" ? pickPage(x, y) : pick(x, y);
        const w = col !== "tasks" || !x || !y ? pw : pw === x ? withTime(x, y) : withTime(y, x);
        const tomb = out.tombstones[id];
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
      const tombs = {}; [a.settingsTombstones[k], b.settingsTombstones[k]].forEach(t => Object.entries(t || {}).forEach(([id, ts]) => { tombs[id] = Math.max(tombs[id] || 0, ts); }));
      const ia = itemsOf(k, va), ib = itemsOf(k, vb); const bFirst = sb > sa;
      const order = bFirst ? [...ib.keys(), ...[...ia.keys()].filter(id => !ib.has(id))] : [...ia.keys(), ...[...ib.keys()].filter(id => !ia.has(id))];
      const res = [];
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
      const kept = new Set(res.map(r => r[0])); const tk = {};
      Object.entries(tombs).forEach(([id, ts]) => { if (!kept.has(id) && now - ts <= TTL) tk[id] = ts; });
      if (Object.keys(tk).length) out.settingsTombstones[k] = tk;
    });
    return { snapshot: out, stats };
  }
  /** Stats of what changes locally when `merged` replaces `local`. */
  function diffStats(local, merged) {
    const s = { added: 0, updated: 0, removed: 0 };
    const A = (local && local.tasks) || {}, B = (merged && merged.tasks) || {};
    Object.keys(B).forEach(id => { if (!A[id]) s.added++; else if (J(A[id]) !== J(B[id])) s.updated++; });
    Object.keys(A).forEach(id => { if (!B[id]) s.removed++; });
    return s;
  }
  /** Pure: what to write locally so `state` matches `merged`. */
  function planApply(state, merged, opts = {}) {
    const plan = { putTasks: [], delTasks: [], putProjects: [], delProjects: [], putPages: [], delPages: [], settings: {} }; const skip = opts.skip || [];
    const tb = merged.tombstones || {};
    /* opts.base = the local snapshot this sync uploaded. A record created or edited here while the sync was in flight is
       not in (or older in) the merged result: it is kept (created) or merged again with the result (edited) instead of
       being deleted or put back; the next sync uploads it. Same for a setting changed meanwhile (w10d, FULL-MINDWTR 223). */
    const base = opts.base || null;
    [["tasks", "putTasks", "delTasks"], ["projects", "putProjects", "delProjects"], ["pages", "putPages", "delPages"]].forEach(([col, put, del]) => {
      const L = state[col] || {}, M = merged[col] || {}; const B = base ? base[col] || {} : null;
      const movedOn = id => !!(B && L[id] && J(L[id]) !== J(B[id]));
      Object.keys(M).forEach(id => {
        let m = M[id];
        if (movedOn(id)) m = col === "pages" ? pickPage(L[id], m) : pick(L[id], m);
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

  /* ---------- end-to-end encryption (optional) ----------
     Envelope v2 (wave 11 security pass, docs/SECURITY-MODEL.md):
       {format:"trellis-sync-enc", v:2, kdf:{name:"PBKDF2", hash:"SHA-256", iterations}, salt, iv, data} (base64).
       AES-256-GCM with the header (format, v, kdf, salt, iv) as associated data, so none of it can change undetected. The
       plaintext is "TRELLIS-ENC2\n" + meta + "\n" + snapshot, meta = {deviceId, savedAt, ctr}: ctr is the writing device's
       monotonic counter. Meta sits inside the ciphertext (the server learns no device ids) and is authenticated with it.
     Key: PBKDF2-SHA256 over the passphrase and the envelope's salt with the envelope's iterations (an integer between
       ENC_ITER and ENC_ITER_MAX; anything else is refused) → AES-256-GCM. The passphrase is never stored or synced; a Keyring
       keeps derived keys per salt (and iteration count, "salt#iterations" when it differs from ours) in memory, and only if
       the user asks, on this device. A wrong passphrase fails AES-GCM authentication → {code:"bad_passphrase"}.
     Integrity of the sync stream (red team CRY-01, round 2 CRY-R2-01/02/03):
       - with encryption on, a plaintext snapshot from the server or a sync folder is never merged ({code:"plaintext_rejected"}),
         not even on the first sync after encryption was turned on. The data this device had before encryption is its own
         local state, which every sync uploads anyway, so nothing needs reading from the server: server sync drops a plain
         server copy and replaces it with this device's sealed copy (a visible warning unless this is the first sync after
         turning encryption on, cfg.migrate, when a plain copy is expected); file sync skips plain files and lists them.
         Other devices keep their own data and add it when they turn encryption on with the same passphrase (they read the
         sealed copy, merge their local state and write it back sealed); another device's plaintext is never merged;
       - rollback / replay: the keyring remembers the highest ctr seen per writing device, and the IV of the envelope that
         carried it, and refuses an older envelope, or a different envelope with the same counter ({code:"rollback"}); once a
         v2 envelope was seen, a v1 envelope (no counter) is refused the same way. This state survives turning encryption
         off and on again (the salt is kept), so an old sealed copy can't be replayed after re-enabling;
       - v1 envelopes (no associated data, no meta) still decrypt until then, so older data keeps opening.
     Salt (CRY-R2-03): a device writes with its own random salt until it has opened an envelope under another salt, which
       proves the salt came from a device that knows the passphrase (the server can't make one); then, if it has not written
       yet, it joins that salt so the library keeps one salt and one key. The joined salt is only saved on the device once
       a write under it succeeded (committed()); a salt the server merely names is only used to try to read.
     Size (CRY-03): sync texts over maxSyncBytes() (50 MB; TrellisSync.setMaxBytes) are refused before parsing ({code:"too_large"}). */
  const PLAIN_REJECTED = "Sync encryption is on, but this sync data was not encrypted, so it was not used: it may have been written by a device without encryption, or replaced by someone with access to the server or folder. This device writes its own encrypted copy instead. Turn encryption on with the same passphrase on every device.";
  const ENC_FORMAT = "trellis-sync-enc", ENC_ITER = 310000, ENC_ITER_MAX = 10000000, ENC_V = 2, PT2 = "TRELLIS-ENC2\n";
  let MAX_SYNC_BYTES = 50 * 1024 * 1024; const MAX_RECORDS = 200000;
  const maxSyncBytes = () => MAX_SYNC_BYTES;
  const setMaxBytes = n => { if (Number.isFinite(n) && n > 0) MAX_SYNC_BYTES = Math.floor(n); return MAX_SYNC_BYTES; };
  const tooLarge = n => ({ code: "too_large", size: n, limit: MAX_SYNC_BYTES, message: `The sync data is larger than ${Math.round(MAX_SYNC_BYTES / 1048576)} MB, so this device didn't open it.` });
  const iterOf = n => (Number.isInteger(n) && n >= ENC_ITER && n <= ENC_ITER_MAX ? n : null);
  const badKdf = () => ({ code: "bad_file", message: "The encrypted sync data uses key-derivation settings Trellis doesn't accept." });
  const subtle = () => { const c = (typeof globalThis !== "undefined" && globalThis.crypto) || null; if (!c || !c.subtle) throw { code: "no_crypto", message: "This browser can't encrypt (WebCrypto is unavailable)." }; return c.subtle; };
  const randBytes = n => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; };
  const toB64 = bytes => { let bin = ""; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64"); };
  const fromB64 = s => { const bin = typeof atob === "function" ? atob(String(s)) : Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const isEnvelope = o => !!o && typeof o === "object" && o.format === ENC_FORMAT;
  function asEnvelope(text) { if (isEnvelope(text)) return text; if (typeof text !== "string" || text.indexOf(ENC_FORMAT) < 0) return null; try { const o = JSON.parse(text); return isEnvelope(o) ? o : null; } catch (e) { return null; } }
  const newSalt = () => toB64(randBytes(16));
  async function deriveKey(passphrase, saltB64, iterations = ENC_ITER) {
    if (!passphrase) throw { code: "needs_passphrase", message: "Enter the sync passphrase." };
    const it = iterOf(iterations); if (!it) throw badKdf();
    const base = await subtle().importKey("raw", new TextEncoder().encode(String(passphrase)), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations: it }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  }
  const aadOf = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, env.kdf && env.kdf.name, env.kdf && env.kdf.hash, env.kdf && env.kdf.iterations, env.salt, env.iv]));
  async function encryptText(text, key, saltB64, iterations = ENC_ITER, meta = null) {
    const iv = randBytes(12);
    const env = { format: ENC_FORMAT, v: ENC_V, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: iterOf(iterations) || ENC_ITER }, salt: saltB64, iv: toB64(iv) };
    const pt = PT2 + JSON.stringify(meta || {}) + "\n" + text;
    env.data = toB64(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aadOf(env) }, key, new TextEncoder().encode(pt)));
    return env;
  }
  /** Decrypt an envelope → {text, meta, v}. v2 authenticates the header; v1 (wave ≤ 10) has neither header binding nor meta. */
  async function openEnvelope(env, key) {
    if (!isEnvelope(env) || (env.v !== 1 && env.v !== 2)) throw { code: "bad_file", message: "Made by a newer version of Trellis" };
    if (typeof env.iv !== "string" || typeof env.data !== "string") throw { code: "bad_file", message: "The encrypted sync data is damaged." };
    if (env.v === 2 && (!env.kdf || env.kdf.name !== "PBKDF2" || env.kdf.hash !== "SHA-256" || !iterOf(env.kdf.iterations))) throw badKdf();
    if (typeof env.data === "string" && env.data.length > MAX_SYNC_BYTES * 1.4) throw tooLarge(env.data.length);
    let pt;
    try { pt = await subtle().decrypt(env.v === 2 ? { name: "AES-GCM", iv: fromB64(env.iv), additionalData: aadOf(env) } : { name: "AES-GCM", iv: fromB64(env.iv) }, key, fromB64(env.data)); }
    catch (e) { throw { code: "bad_passphrase", salt: env.salt, message: "The sync passphrase is wrong, so the encrypted sync data couldn't be opened." }; }
    const text = new TextDecoder().decode(pt);
    if (env.v === 1) return { text, meta: null, v: 1 };
    const a = text.indexOf("\n", PT2.length);
    if (!text.startsWith(PT2) || a < 0) throw { code: "bad_file", message: "The encrypted sync data is damaged." };
    let meta = null; try { meta = JSON.parse(text.slice(PT2.length, a)); } catch (e) { meta = null; }
    return { text: text.slice(a + 1), meta: meta && typeof meta === "object" ? meta : {}, v: 2 };
  }
  async function decryptEnvelope(env, key) { return (await openEnvelope(env, key)).text; }
  const exportKey = async key => toB64(await subtle().exportKey("raw", key));
  const importKey = b64 => subtle().importKey("raw", fromB64(b64), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
  /* ---------- attachment blobs under sync encryption (red team CRY-R2-04) ----------
     With encryption on, a large attachment goes to the sync server's blob store sealed: body = "TRB1" + iv(12) + AES-256-GCM
     ciphertext (associated data "TRB1"). The keys come from the sync key of the salt in use, through HKDF-SHA256 (separate
     infos for the cipher key and the IV key), so a blob opens on every device that holds the sync key. The IV is
     HMAC-SHA256(ivKey, file)[0..12] (deterministic, SIV style): the same file under the same key gives the same blob, so the
     server still stores it once, and different files never share an IV. The blob's name is the SHA-256 of that body, so
     the server's hash check still works but tells it nothing about the file (no known-file oracle). The attachment record
     carries {blob: <sha256 of body>, blobEnc: {v: 1, salt}} inside the sealed snapshot. */
  const BLOB_MAGIC = "TRB1"; const blobKeyCache = new WeakMap();
  async function blobKeys(syncKey) {
    if (blobKeyCache.has(syncKey)) return blobKeyCache.get(syncKey);
    const raw = await subtle().exportKey("raw", syncKey);
    const base = await subtle().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    const hk = info => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode(info) });
    const out = {
      enc: await subtle().deriveKey(hk("trellis-blob-enc-v1"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
      iv: await subtle().deriveKey(hk("trellis-blob-iv-v1"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
    };
    blobKeyCache.set(syncKey, out); return out;
  }
  const blobBytes = b => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : null);
  /** Seal a file's bytes with the sync key → Uint8Array body for the blob store. */
  async function sealBlob(bytes, syncKey) {
    const pt = blobBytes(bytes); if (!pt) throw { code: "bad_file", message: "Not a file." };
    const k = await blobKeys(syncKey); const magic = new TextEncoder().encode(BLOB_MAGIC);
    const iv = new Uint8Array(await subtle().sign("HMAC", k.iv, pt)).slice(0, 12);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: magic }, k.enc, pt));
    const out = new Uint8Array(magic.length + iv.length + ct.length); out.set(magic, 0); out.set(iv, magic.length); out.set(ct, magic.length + iv.length);
    return out;
  }
  /** Open a sealed blob body → Uint8Array of the file. {code:"bad_file"} when it isn't one or doesn't authenticate. */
  async function openBlob(bytes, syncKey) {
    const b = blobBytes(bytes); const magic = new TextEncoder().encode(BLOB_MAGIC);
    if (!b || b.length < magic.length + 12 + 16 || String.fromCharCode(...b.subarray(0, magic.length)) !== BLOB_MAGIC) throw { code: "bad_file", message: "The file from the sync server isn't an encrypted Trellis file." };
    const k = await blobKeys(syncKey);
    try { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: b.slice(magic.length, magic.length + 12), additionalData: magic }, k.enc, b.subarray(magic.length + 12))); }
    catch (e) { throw { code: "bad_file", message: "The file from the sync server couldn't be decrypted: it was changed, or needs another sync passphrase." }; }
  }
  /** SHA-256 hex of bytes (the blob store's name for a body). */
  async function sha256Hex(bytes) { const h = new Uint8Array(await subtle().digest("SHA-256", blobBytes(bytes))); let o = ""; for (const x of h) o += x.toString(16).padStart(2, "0"); return o; }
  /** A codec turns sync text into what's stored (encode) and back (decode). PLAIN passes text through but refuses envelopes. */
  const PLAIN = {
    on: false,
    async encode(text) { return text; },
    async decode(text) {
      if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length);
      const env = asEnvelope(text); if (env) throw { code: "needs_passphrase", salts: [env.salt], encryptedOff: true, message: "The sync data is encrypted. Turn on sync encryption and enter the passphrase." }; return text;
    },
  };
  /** Keyring codec: cfg {on, salt, iterations, ctr, seen, seenIv, seenV2, migrate, fresh, writePlain, onState}. Keys are CryptoKeys per key
      id (salt, or "salt#iterations" for another iteration count); the passphrase only passes through unlock(). */
  function Keyring(cfg = {}) {
    const keys = new Map();
    const ownIter = () => iterOf(cfg.iterations) || ENC_ITER;
    const keyId = (salt, it) => (!it || it === ownIter() ? salt : salt + "#" + it);
    const splitId = id => { const s = String(id); const i = s.indexOf("#"); return i < 0 ? [s, null] : [s.slice(0, i), iterOf(Number(s.slice(i + 1)))]; };
    const changed = () => { try { if (typeof cfg.onState === "function") cfg.onState(kr.state()); } catch (e) { /* never fail a sync */ } };
    /* CRY-R2-03: join the salt of an envelope that opened (only a passphrase holder can make one) while nothing was written
       under ours yet; saved once a write under it succeeds (committed). */
    const joinable = (env, id) => cfg.fresh && !cfg.adopted && env.salt && env.salt !== cfg.salt && id === env.salt;
    const adopt = salt => { cfg.prevSalt = cfg.salt; cfg.salt = salt; cfg.adopted = true; };
    const rollback = (dev, v1) => ({ code: "rollback", device: dev || null, message: v1 ? "The sync data is an older, unprotected copy (or a Trellis version too old to sync with this one): it was not used. Update Trellis on every device, then sync again." : "The sync data is older than data this device has already seen, so it may have been rolled back or replayed: it was not used. Sync from a device that has your latest data." });
    const kr = {
      get on() { return !!cfg.on; }, get salt() { return cfg.salt || null; }, get iterations() { return ownIter(); },
      /** The salt to save on this device: a joined salt (CRY-R2-03) only once a write under it succeeded. */
      get savedSalt() { return (cfg.adopted ? cfg.prevSalt : cfg.salt) || null; },
      configure(c) { cfg = Object.assign({}, cfg, c); return kr; },
      hasKey(salt = cfg.salt) { return !!salt && keys.has(salt); },
      salts() { return [...keys.keys()]; },
      setKey(salt, key) { keys.set(salt, key); },
      getKey(salt) { return keys.get(salt) || null; },
      forget(salt) { if (salt) keys.delete(salt); else keys.clear(); },
      /** Replay-protection state to persist on this device: {ctr, seen: {deviceId: ctr}, seenIv: {deviceId: iv}, seenV2,
          migrate, fresh} (fresh: nothing written under the saved salt yet, so it may still join the library's salt). */
      state() { return { ctr: cfg.ctr || 0, seen: Object.assign({}, cfg.seen || {}), seenIv: Object.assign({}, cfg.seenIv || {}), seenV2: !!cfg.seenV2, migrate: !!cfg.migrate, fresh: !!(cfg.adopted || cfg.fresh) }; },
      /** Derive keys for our salt and for the other key ids the sync data names. Without a salt of our own we make a random
          one; salts named by the sync data are only read with (a salt is joined after an envelope opened with it, CRY-R2-03). */
      async unlock(passphrase, salts = []) {
        if (!cfg.salt) { cfg.salt = newSalt(); cfg.fresh = true; cfg.adopted = false; cfg.prevSalt = null; changed(); }
        const want = [...new Set([cfg.salt, ...salts])];
        for (const id of want) { const [s, it] = splitId(id); keys.set(id, await deriveKey(passphrase, s, it || ownIter())); }
        return cfg.salt;
      },
      /** The first pull after turning encryption on is over (a plain server copy was expected then; later it is warned about). */
      endMigration() { if (cfg.migrate) { cfg.migrate = false; changed(); } },
      /** The encrypted copy was written: the migration is over, and a joined salt is now this device's salt (saved). */
      committed() {
        if (!cfg.on || cfg.writePlain) return;
        let ch = false;
        if (cfg.migrate) { cfg.migrate = false; ch = true; }
        if (cfg.adopted) { if (cfg.prevSalt && cfg.prevSalt !== cfg.salt) keys.delete(cfg.prevSalt); cfg.adopted = false; cfg.prevSalt = null; ch = true; }
        if (ch) changed();
      },
      /** meta: {deviceId, savedAt} of the snapshot being written (sealed inside the envelope with a fresh counter). */
      async encode(text, meta = {}) {
        if (!cfg.on) return text;
        const key = cfg.salt && keys.get(cfg.salt);
        if (!key) throw { code: "needs_passphrase", salts: cfg.salt ? [cfg.salt] : [], message: "Enter the sync passphrase to sync." };
        if (cfg.writePlain) return text; // turning encryption off: read with the key, write plain
        cfg.fresh = false;
        const ctr = Math.max((Number(cfg.ctr) || 0) + 1, Date.now()); const dev = meta && typeof meta.deviceId === "string" ? meta.deviceId : null;
        cfg.ctr = ctr; cfg.seenV2 = true; // cfg.migrate ends in committed(), once the encrypted copy was written
        const env = await encryptText(text, key, cfg.salt, ownIter(), { deviceId: dev, savedAt: meta && meta.savedAt != null ? meta.savedAt : null, ctr });
        if (dev) { cfg.seen = Object.assign({}, cfg.seen, { [dev]: ctr }); cfg.seenIv = Object.assign({}, cfg.seenIv, { [dev]: env.iv }); }
        changed();
        return JSON.stringify(env);
      },
      async decode(text) {
        if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length);
        const env = asEnvelope(text);
        if (!env) {
          // CRY-R2-01: never merged while encryption is on, not even on the first sync after turning it on (migrating)
          if (cfg.on && !cfg.writePlain) throw { code: "plaintext_rejected", migrating: !!cfg.migrate, message: PLAIN_REJECTED };
          return text; // encryption off, or turning it off (writePlain: read with the key, write plain)
        }
        if (!cfg.on) return PLAIN.decode(text);
        const it = env.v === 1 ? (env.kdf && env.kdf.iterations != null ? iterOf(env.kdf.iterations) : ENC_ITER) : iterOf(env.kdf && env.kdf.iterations);
        if (!it) throw badKdf();
        const id = keyId(env.salt, it);
        const key = keys.get(id);
        if (!key) throw { code: "needs_passphrase", salts: [id], message: "Enter the sync passphrase to open the encrypted sync data." };
        const o = await openEnvelope(env, key);
        if (o.v === 1) { if (cfg.seenV2) throw rollback(null, true); if (joinable(env, id)) { adopt(env.salt); changed(); } return o.text; }
        const dev = typeof o.meta.deviceId === "string" ? o.meta.deviceId : ""; const c = Number(o.meta.ctr) || 0;
        const seen = cfg.seen || {}, seenIv = cfg.seenIv || {}; const prev = Number(seen[dev]) || 0;
        if (dev && prev > c) throw rollback(dev, false);
        // CRY-R2-02: the same counter on a different envelope (another IV) is a replay or a forked writer, never the copy we saw
        if (dev && c && prev === c && seenIv[dev] && seenIv[dev] !== env.iv) throw rollback(dev, false);
        let ch = false;
        if (!cfg.seenV2) { cfg.seenV2 = true; ch = true; }
        if (dev && c && (c > prev || !seenIv[dev])) { cfg.seen = Object.assign({}, seen, { [dev]: c }); cfg.seenIv = Object.assign({}, seenIv, { [dev]: env.iv }); ch = true; }
        if (joinable(env, id)) { adopt(env.salt); ch = true; }
        if (ch) changed();
        return o.text;
      },
    };
    return kr;
  }
  /** Read a fetch Response's text, refusing more than maxSyncBytes() (declared Content-Length first, then while streaming). */
  async function readCapped(res, max = MAX_SYNC_BYTES) {
    const declared = Number(res && res.headers && typeof res.headers.get === "function" ? res.headers.get("content-length") : NaN);
    if (Number.isFinite(declared) && declared > max) { try { if (res.body && res.body.cancel) res.body.cancel(); } catch (e) { /* closed */ } throw tooLarge(declared); }
    if (res && res.body && typeof res.body.getReader === "function" && typeof TextDecoder !== "undefined") {
      const rd = res.body.getReader(); const dec = new TextDecoder(); let n = 0, out = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { rd.cancel(); } catch (e) { /* closed */ } throw tooLarge(n); } out += dec.decode(value, { stream: true }); }
      return out + dec.decode();
    }
    const t = await res.text(); if (t.length > max) throw tooLarge(t.length); return t;
  }
  let warnHook = null; const setWarningHook = fn => { warnHook = typeof fn === "function" ? fn : null; };
  let activeCodec = PLAIN;
  const setCodec = c => { activeCodec = c || PLAIN; return activeCodec; };
  const getCodec = () => activeCodec;

  /* ---------- server sync with client-side merge (used when encryption is on) ----------
     client: {pull() → {snapshot, etag}, push(body, {ifMatch})}. Pull, decrypt, merge locally, encrypt, push with If-Match;
     a 412 (someone wrote in between) retries from the pull.
     A plain server copy while encryption is on (CRY-R2-01) is never merged: this device's sealed copy replaces it (If-Match
     guarded). That is expected on the first sync after turning encryption on (codec.state().migrate); any later time it
     means a device without encryption or someone with access to the server wrote it, so a warning is raised. */
  async function runServerSync({ client, local, since, now = Date.now(), codec = activeCodec, retries = 2 }) {
    codec = codec || PLAIN;
    const migrating = !!(codec.on && typeof codec.state === "function" && codec.state().migrate);
    for (let attempt = 0; ; attempt++) {
      const { snapshot: remote, etag } = (await client.pull()) || {};
      let remoteSnap = null;
      if (remote && (isEnvelope(remote) || (remote.tasks && Object.keys(remote.tasks).length) || (remote.projects && Object.keys(remote.projects).length) || (remote.pages && Object.keys(remote.pages).length) || remote.settings && Object.keys(remote.settings).length)) {
        try { remoteSnap = parseSnapshot(await codec.decode(isEnvelope(remote) ? JSON.stringify(remote) : JSON.stringify(Object.assign({ format: FORMAT, version: VERSION }, remote)))); }
        catch (e) {
          if (!(e && e.code === "plaintext_rejected")) throw e;
          remoteSnap = null; // overwritten by the sealed push below; nothing of it is merged
          if (!migrating && typeof warnHook === "function") { try { warnHook({ kind: "rejected", server: true, files: [{ name: "server", code: e.code, message: e.message }] }); } catch (x) { /* UI only */ } }
        }
      }
      if (typeof codec.endMigration === "function") codec.endMigration();
      let merged = local, conflicts = 0, conflictIds = [];
      if (remoteSnap) { const m = mergeSnapshots(local, remoteSnap, { now, since }); merged = m.snapshot; conflicts = m.stats.conflicts; conflictIds = m.stats.conflictIds; }
      merged = Object.assign({}, merged, { deviceId: local.deviceId, deviceName: local.deviceName || "", savedAt: now });
      const body = JSON.parse(await codec.encode(JSON.stringify(merged), { deviceId: merged.deviceId, savedAt: now }));
      try { await client.push(body, etag ? { ifMatch: etag } : {}); }
      catch (e) { if (e && e.status === 412 && attempt < retries) continue; throw e; }
      if (typeof codec.committed === "function") codec.committed();
      return { merged, stats: Object.assign(diffStats(local, merged), { conflicts, conflictIds }) };
    }
  }

  /* ---------- file sync over any transport ---------- */
  async function runFileSync({ transport, local, deviceId, since, now = Date.now(), codec = activeCodec }) {
    codec = codec || PLAIN;
    const listed = await transport.list();
    const files = (listed || []).filter(f => f && isSyncFile(f.name));
    const ownName = fileName(deviceId);
    const own = files.filter(f => f.name === ownName).sort((x, y) => String(y.modifiedTime || "").localeCompare(String(x.modifiedTime || "")));
    let merged = local; let conflicts = 0; const conflictIds = []; const devices = []; const skipped = []; const rejected = []; const needSalts = [];
    const migrating = !!(codec.on && typeof codec.state === "function" && codec.state().migrate); // this device's own plain file is expected then
    for (const f of files) {
      let snap;
      try { snap = parseSnapshot(await codec.decode(await transport.read(f.id))); }
      catch (e) {
        if (e && e.code === "needs_passphrase") { (e.salts || []).forEach(x => { if (!needSalts.includes(x)) needSalts.push(x); }); continue; }
        if (e && (e.code === "bad_file" || e.code === "too_large")) { skipped.push(f.name); continue; }
        // encryption on (wave 11, CRY-01): a plain file, or an envelope older than one already seen, is never merged
        if (e && (e.code === "plaintext_rejected" || e.code === "rollback")) { skipped.push(f.name); if (!(migrating && e.code === "plaintext_rejected" && f.name === ownName)) rejected.push({ name: f.name, code: e.code, message: e.message }); continue; }
        throw e;
      }
      const r = mergeSnapshots(merged, snap, { now, since });
      merged = r.snapshot; conflicts += r.stats.conflicts; conflictIds.push(...r.stats.conflictIds);
      if (snap.deviceId !== deviceId) devices.push({ deviceId: snap.deviceId, deviceName: snap.deviceName || "", savedAt: snap.savedAt != null && num(snap.savedAt) <= now + SKEW_MS ? snap.savedAt : null, modifiedTime: f.modifiedTime || null });
    }
    if (needSalts.length) throw { code: "needs_passphrase", salts: needSalts, message: "The sync files are encrypted. Enter the sync passphrase." }; // write nothing we can't merge
    if (typeof codec.endMigration === "function") codec.endMigration();
    if (rejected.length && typeof warnHook === "function") { try { warnHook({ kind: "rejected", files: rejected.slice() }); } catch (e) { /* UI only */ } } // visible warning (js/wave11-sec.js)
    merged = Object.assign({}, merged, { deviceId, deviceName: local.deviceName || "", savedAt: now });
    const fileId = await transport.write(ownName, await codec.encode(JSON.stringify(merged), { deviceId, savedAt: now }), own[0] ? own[0].id : undefined);
    if (typeof codec.committed === "function") codec.committed();
    for (const f of own.slice(1)) { if (f.id !== fileId) { try { await transport.remove(f.id); } catch (e) {} } }
    const byDev = new Map(); devices.forEach(d => { const p = byDev.get(d.deviceId); if (!p || num(d.savedAt) > num(p.savedAt)) byDev.set(d.deviceId, d); }); // far-future savedAt was dropped above: it never wins
    return { merged, stats: Object.assign(diffStats(local, merged), { conflicts, conflictIds }), devices: [...byDev.values()], skipped, rejected, fileId };
  }

  /* ---------- transports ---------- */
  function MemoryTransport(opts = {}) {
    const files = opts.files || new Map(); let n = 0; let clock = opts.clock || (() => new Date().toISOString());
    return {
      kind: "memory", files,
      async list() { return [...files.values()].filter(f => !f.trashed).map(f => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime })); },
      async read(id) { const f = files.get(id); if (!f || f.trashed) throw { code: "tool_error", message: "File not found" }; return f.text; },
      async write(name, text, prevId) {
        const id = `m${Date.now().toString(36)}${++n}${Math.random().toString(36).slice(2, 5)}`;
        files.set(id, { id, name, text, modifiedTime: clock(), trashed: false });
        if (prevId && files.has(prevId)) files.get(prevId).trashed = true;
        return id;
      },
      async remove(id) { if (files.has(id)) files.get(id).trashed = true; },
    };
  }
  /* Google Drive through the claude.ai connector. update_file can't change content, so write = create a new file, then trash the old one. */
  function b64ToText(s) {
    const clean = String(s).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length < 4) return null;
    try {
      const bin = typeof atob === "function" ? atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "=")) : Buffer.from(clean, "base64").toString("binary");
      const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) { return null; }
  }
  function decodeContent(payload) {
    const strings = [];
    const walk = (v, d) => { if (d > 5 || v == null) return; if (typeof v === "string") strings.push(v); else if (Array.isArray(v)) v.forEach(x => walk(x, d + 1)); else if (typeof v === "object") Object.values(v).forEach(x => walk(x, d + 1)); };
    walk(payload, 0); strings.sort((x, y) => y.length - x.length);
    const isJson = s => { try { const o = JSON.parse(s); return o && typeof o === "object"; } catch (e) { return false; } };
    for (const s of strings) { if (isJson(s)) return s; const dec = b64ToText(s); if (dec != null && isJson(dec)) return dec; }
    if (payload && typeof payload === "object" && payload.format === FORMAT) return JSON.stringify(payload);
    for (const s of strings) { const dec = b64ToText(s); if (dec != null) return dec; }
    return strings[0] || "";
  }
  function extractFiles(payload) {
    if (!payload || typeof payload !== "object") return [];
    const arr = Array.isArray(payload) ? payload : payload.files || payload.items || payload.results || (payload.data && (payload.data.files || payload.data.items)) || [];
    return (Array.isArray(arr) ? arr : []).map(f => ({ id: f.id || f.fileId, name: f.title || f.name || "", modifiedTime: f.modifiedTime || f.modified_time || f.updatedTime || "", parentId: f.parentId || (Array.isArray(f.parents) ? f.parents[0] : null) })).filter(f => f.id);
  }
  function extractId(payload) {
    if (!payload) return null; if (typeof payload === "string") { const m = /"?id"?\s*[:=]\s*"?([A-Za-z0-9_-]{10,})/.exec(payload); return m ? m[1] : null; }
    return payload.id || payload.fileId || (payload.file && (payload.file.id || payload.file.fileId)) || (Array.isArray(payload.files) && payload.files[0] && payload.files[0].id) || null;
  }
  function DriveConnectorTransport(opts = {}) {
    const server = opts.server || "Google Drive"; const getMcp = opts.getMcp; const state = opts.state || {};
    async function call(tool, args) {
      const m = getMcp ? await getMcp() : null; if (!m) throw { code: "no_mcp" };
      const r = await m.callTool(server, tool, args);
      return r && typeof r === "object" && "payload" in r ? r.payload : r;
    }
    async function ensureFolder() {
      if (state.folderId !== undefined) return state.folderId;
      try {
        const found = extractFiles(await call("search_files", { query: `title = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, pageSize: 5, excludeContentSnippets: true }));
        if (found.length) return (state.folderId = found[0].id);
        const id = extractId(await call("create_file", { title: FOLDER, contentMimeType: "application/vnd.google-apps.folder" }));
        return (state.folderId = id || null);
      } catch (e) {
        if (e && e.code && e.code !== "tool_error" && e.code !== "bad_request") throw e; // auth / consent problems surface to the user
        return (state.folderId = null); // folders unsupported: keep files in the Drive root, still prefixed trellis-sync-
      }
    }
    return {
      kind: "gdrive", server, state,
      async list() { return extractFiles(await call("search_files", { query: "title contains 'trellis-sync-' and trashed = false", pageSize: 100, excludeContentSnippets: true, orderBy: "modifiedTime desc" })); },
      async read(id) { return decodeContent(await call("download_file_content", { fileId: id })); },
      async write(name, text, prevId) {
        const parentId = await ensureFolder();
        const args = { title: name, textContent: text, contentMimeType: "application/json", disableConversionToGoogleType: true };
        if (parentId) args.parentId = parentId;
        const id = extractId(await call("create_file", args));
        if (!id) throw { code: "tool_error", message: "Drive didn't return the new file's id." };
        if (prevId && prevId !== id) { try { await call("trash_file", { fileId: prevId }); } catch (e) {} }
        return id;
      },
      async remove(id) { await call("trash_file", { fileId: id }); },
    };
  }
  /* WebDAV for native/PWA builds (the artifact's CSP blocks it). id = absolute file URL. */
  function WebDavTransport(opts = {}) {
    const f = opts.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    let base = String(opts.url || "").replace(/\/+$/, "") + "/" + encodeURIComponent(opts.folder || FOLDER) + "/";
    const headers = extra => Object.assign({}, opts.username || opts.password ? { Authorization: "Basic " + (typeof btoa === "function" ? btoa(unescape(encodeURIComponent(`${opts.username || ""}:${opts.password || ""}`))) : Buffer.from(`${opts.username || ""}:${opts.password || ""}`).toString("base64")) } : {}, extra || {});
    const fail = r => { throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : r.status >= 500 ? "server_unavailable" : "tool_error", message: `WebDAV ${r.status}` }; };
    let ready = false;
    async function ensure() { if (ready) return; const r = await f(base, { method: "MKCOL", headers: headers() }); if (!(r.ok || r.status === 405 || r.status === 301)) { if (r.status === 401 || r.status === 403) fail(r); } ready = true; }
    return {
      kind: "webdav",
      async list() {
        await ensure();
        const r = await f(base, { method: "PROPFIND", headers: headers({ Depth: "1", "Content-Type": "application/xml" }), body: `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/></d:prop></d:propfind>` });
        if (!r.ok && r.status !== 207) fail(r);
        const xml = await r.text(); const out = [];
        xml.split(/<(?:[a-zA-Z]+:)?response[\s>]/).slice(1).forEach(chunk => {
          const href = (/<(?:[a-zA-Z]+:)?href>([^<]+)</.exec(chunk) || [])[1]; if (!href) return;
          const name = decodeURIComponent(href.replace(/\/+$/, "").split("/").pop());
          const mod = (/<(?:[a-zA-Z]+:)?getlastmodified>([^<]+)</.exec(chunk) || [])[1];
          if (isSyncFile(name)) out.push({ id: new URL(href, base).href, name, modifiedTime: mod ? new Date(mod).toISOString() : "" });
        });
        return out;
      },
      async read(id) { const r = await f(id, { headers: headers() }); if (!r.ok) fail(r); return readCapped(r); },
      async write(name, text) { await ensure(); const url = base + encodeURIComponent(name); const r = await f(url, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: text }); if (!r.ok) fail(r); return url; },
      async remove(id) { const r = await f(id, { method: "DELETE", headers: headers() }); if (!r.ok && r.status !== 404) fail(r); },
    };
  }
  /* Local/cloud folder (Syncthing, iCloud Drive, Dropbox…) — native builds pass a bridge {list, read, write, remove}. */
  function FolderTransport(bridge) {
    const need = () => { if (!bridge) throw { code: "server_not_connected", message: "No folder bridge on this platform" }; return bridge; };
    return { kind: "folder", list: () => need().list(), read: id => need().read(id), write: (n, t, p) => need().write(n, t, p), remove: id => need().remove(id) };
  }

  /* ---------- provider registry ---------- */
  const providers = [];
  /** p: {id, label, kind?:"files"|"server", available() → bool, appsOnly?, settingsHTML?(), sync(localSnapshot, ctx) → Promise<{merged | remoteSnapshot, stats?, devices?}>} */
  function registerSyncProvider(p) {
    if (!p || !p.id || typeof p.sync !== "function") throw new Error("A sync provider needs an id and a sync() function");
    const i = providers.findIndex(x => x.id === p.id); if (i >= 0) providers[i] = p; else providers.push(p);
    return p;
  }
  /** Run one provider against a local snapshot; normalises the result to {merged, stats, devices}. */
  async function runProvider(p, local, ctx = {}) {
    const r = (await p.sync(local, ctx)) || {};
    let merged = r.merged, stats = r.stats;
    if (!merged && r.remoteSnapshot) { const m = mergeSnapshots(local, parseSnapshot(r.remoteSnapshot), { now: ctx.now, since: ctx.since }); merged = m.snapshot; stats = Object.assign(diffStats(local, merged), { conflicts: m.stats.conflicts, conflictIds: m.stats.conflictIds }, stats || {}); }
    if (!merged) throw { code: "tool_error", message: "The sync provider returned no data." };
    return { merged, stats: Object.assign({ conflicts: 0 }, diffStats(local, merged), stats || {}), devices: r.devices || [], skipped: r.skipped || [] };
  }

  return { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, skippedKeys, TTL, FOLDER, fileName, isSyncFile, deviceOfFile, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply, parseSnapshot, validSnapshot,
    pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage,
    runFileSync, runServerSync, runProvider, MemoryTransport,
    clampFuture, SKEW_MS, ENC_FORMAT, ENC_ITER, ENC_ITER_MAX, ENC_V, maxSyncBytes, setMaxBytes, readCapped, setWarningHook, openEnvelope, isEnvelope, asEnvelope, newSalt, deriveKey, encryptText, decryptEnvelope, exportKey, importKey, sealBlob, openBlob, sha256Hex, BLOB_MAGIC, Keyring, PLAIN, setCodec, getCodec, DriveConnectorTransport, WebDavTransport, FolderTransport, decodeContent, extractFiles, extractId, b64ToText,
    providers, registerSyncProvider };
})();
const SYNC_PROVIDERS = TrellisSync.providers;
const registerSyncProvider = TrellisSync.registerSyncProvider;
const mergeSnapshots = TrellisSync.mergeSnapshots;

/* ---------- browser glue: build/apply against the live state S ---------- */
/** buildSnapshot() → snapshot of the live state (also updates device meta). buildSnapshot(state, meta, now) → pure {snapshot, meta}. */
function buildSnapshot(state, meta, now) {
  if (state) return TrellisSync.buildSnapshotFrom(state, meta, now);
  if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id] && typeof saveTask === "function") saveTask(S.tasks[id]); });
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const m = TS ? TS.meta.all() : {};
  m.deviceId = TS ? TS.deviceId() : (m.deviceId || "browser"); m.deviceName = m.deviceName || defaultDeviceName();
  const r = TrellisSync.buildSnapshotFrom(syncLiveState(), m, Date.now());
  if (TS) ["settingsTrack", "settingsTombstones", "tombstones"].forEach(k => TS.meta.set(k, r.meta[k]));
  return r.snapshot;
}
function defaultDeviceName() {
  const p = typeof window !== "undefined" && window.TRELLIS_PLATFORM;
  if (p) return { desktop: "Desktop app", android: "Android", ios: "iPhone / iPad", pwa: "Installed web app" }[p] || p;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return /Android/i.test(ua) ? "Android browser" : /iPhone|iPad/i.test(ua) ? "iOS browser" : /Mac/i.test(ua) ? "Mac browser" : /Windows/i.test(ua) ? "Windows browser" : "Browser";
}
/** Write a merged snapshot into the live state and storage without bumping updatedAt. Returns the apply plan. */
/** Live state for sync: every workspace's records (js/org-extra.js keeps other workspaces' records hidden in S). */
function syncLiveState() { return typeof wsFullState === "function" ? wsFullState() : { tasks: S.tasks, projects: S.projects, pages: S.pages || {}, settings: S.settings }; }
function applySnapshot(snapshot, base) { return Store.withOrigin("remote", () => applySnapshotNow(snapshot, base)); } // writes are "remote" (js/store.js)
function applySnapshotNow(snapshot, base) {
  const TS0 = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const plan = TrellisSync.planApply(syncLiveState(), snapshot, { skip: TrellisSync.skippedKeys(TS0 ? TS0.meta.get("syncGroups", null) : null), base: base || null });
  plan.putTasks.forEach(t => { S.tasks[t.id] = t; persistTask(t); });
  plan.delTasks.forEach(([id, ts]) => { delete S.tasks[id]; persistTask({ id, deletedAt: ts }, true); });
  plan.putProjects.forEach(p => { S.projects[p.id] = p; persistProject(p); });
  plan.delProjects.forEach(([id, ts]) => { delete S.projects[id]; persistProject({ id, deletedAt: ts }, true); });
  if (typeof persistPage === "function") { // document pages (js/wave9-pages.js)
    if (!S.pages) S.pages = {};
    plan.putPages.forEach(g => { S.pages[g.id] = g; persistPage(g); });
    plan.delPages.forEach(([id, ts]) => { delete S.pages[id]; persistPage({ id, deletedAt: ts }, true); });
  }
  if (Object.keys(plan.settings).length) { Object.assign(S.settings, plan.settings); persistSettings(); }
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  if (TS) { const m = TrellisSync.trackAfterApply(TS.meta.all(), snapshot); ["settingsTrack", "settingsTombstones", "tombstones"].forEach(k => TS.meta.set(k, m[k])); }
  if (typeof migrateIfNeeded === "function") migrateIfNeeded();
  if (typeof scheduleRender === "function") { headKey = null; scheduleRender(); }
  return plan;
}

/* ---------- built-in providers ---------- */
const SyncEnv = { mcp: null, mcpP: null };
function syncGetMcp() {
  if (!SyncEnv.mcpP) SyncEnv.mcpP = (typeof window !== "undefined" && window.claude && typeof window.claude.use === "function") ? Promise.resolve(window.claude.use("mcp")).then(m => (SyncEnv.mcp = m || null), () => null) : Promise.resolve(null);
  return SyncEnv.mcpP;
}
registerSyncProvider({
  id: "gdrive", label: "Google Drive (claude.ai connector)", kind: "files",
  available: () => typeof window !== "undefined" && !!window.claude && typeof window.claude.use === "function" && !window.TRELLIS_PLATFORM,
  sync: (local, ctx) => {
    const st = (ctx.providerState = ctx.providerState || {});
    return TrellisSync.runFileSync({ transport: TrellisSync.DriveConnectorTransport({ getMcp: syncGetMcp, state: st }), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now });
  },
});
registerSyncProvider({
  id: "webdav", label: "WebDAV (apps only)", kind: "files", appsOnly: true,
  available: () => typeof window !== "undefined" && !!window.TRELLIS_PLATFORM,
  settingsHTML: () => { const c = (typeof TrellisStorage !== "undefined" && TrellisStorage.meta.get("webdav", {})) || {}; const e = typeof esc === "function" ? esc : String;
    return `<div class="fl-grid"><label>Server folder URL<input class="ctl" data-px-webdav="url" value="${e(c.url || "")}" placeholder="https://cloud.example.com/remote.php/dav/files/me"></label><label>User name<input class="ctl" data-px-webdav="username" value="${e(c.username || "")}" autocomplete="username"></label><label>Password or app token<input class="ctl" type="password" data-px-webdav="password" value="${e(c.password || "")}" autocomplete="current-password"></label></div><p class="muted" style="margin:0;font-size:12px">Saved on this device only. Trellis creates a “Trellis Sync” folder there.</p>`; },
  sync: (local, ctx) => { const c = TrellisStorage.meta.get("webdav", {}); if (!c.url) throw { code: "selection_required", message: "Enter the WebDAV server URL first." }; return TrellisSync.runFileSync({ transport: TrellisSync.WebDavTransport(c), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }); },
});
registerSyncProvider({
  id: "folder", label: "Folder on this device (apps only)", kind: "files", appsOnly: true,
  available: () => typeof window !== "undefined" && !!(window.TrellisNative && window.TrellisNative.folder),
  sync: (local, ctx) => TrellisSync.runFileSync({ transport: TrellisSync.FolderTransport(window.TrellisNative && window.TrellisNative.folder), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
});

/* ---------- sync encryption state on this device ----------
   Device meta "syncEnc" {on, salt, iterations, remember} (no secrets); "syncEncKeys" {salt: raw key, base64} only when the
   user chose "Remember on this device". The passphrase itself is never stored: it lives in local variables while keys are derived. */
const SyncEnc = (() => {
  const M = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : null);
  const saved = () => (M() && M().get("syncEnc", null)) || {};
  // replay-protection state (ctr, seen, seenIv, seenV2, migrate, fresh: wave 11 + red team round 2) is kept with the rest and
  // saved whenever it changes. The salt saved is ring.savedSalt: a salt joined from the sync data only once a write under it
  // succeeded (CRY-R2-03). Turning encryption off keeps the salt and the replay state (CRY-R2-01).
  const ring = TrellisSync.Keyring({ on: !!saved().on, salt: saved().salt || null, iterations: saved().iterations || TrellisSync.ENC_ITER, ctr: saved().ctr || 0, seen: saved().seen || {}, seenIv: saved().seenIv || {}, seenV2: !!saved().seenV2, migrate: !!saved().migrate, fresh: !!saved().fresh, onState: () => persist() });
  TrellisSync.setCodec(ring);
  let remember = !!saved().remember; let pending = [];
  const loaded = (async () => {
    if (typeof TrellisVault !== "undefined" && TrellisVault.ready) { try { await TrellisVault.ready; } catch (e) { /* none */ } } // rtc (WEB-03): remembered keys live in the vault (js/rtc-safe.js)
    const keys = M() && M().get("syncEncKeys", null);
    if (keys && typeof keys === "object") for (const [salt, raw] of Object.entries(keys)) { try { ring.setKey(salt, await TrellisSync.importKey(raw)); } catch (e) {} }
  })();
  function persist() { if (M()) M().set("syncEnc", Object.assign({ on: ring.on, salt: ring.savedSalt, iterations: ring.iterations, remember }, ring.state())); if (remember) storeKeys(); }
  async function storeKeys() {
    if (!M()) return; const out = {};
    for (const s of ring.salts()) { try { out[s] = await TrellisSync.exportKey(ring.getKey(s)); } catch (e) {} }
    M().set("syncEncKeys", out);
  }
  function setRemember(on) { remember = !!on; if (remember) storeKeys(); else if (M()) M().set("syncEncKeys", null); persist(); }
  /** Run fn (a sync). If the data needs keys for salts we don't hold, derive them from `passphrase` once and retry.
      A wrong passphrase drops the keys derived here, so the next attempt asks again. */
  async function withPassphrase(passphrase, fn) {
    const before = new Set(ring.salts());
    const dropNew = () => ring.salts().forEach(s => { if (!before.has(s)) ring.forget(s); });
    try {
      if (passphrase) await ring.unlock(passphrase, pending);
      try { const r = await fn(); pending = []; return r; }
      catch (e) {
        if (!(e && e.code === "needs_passphrase" && passphrase && (e.salts || []).some(s => !ring.hasKey(s)))) throw e;
        await ring.unlock(passphrase, e.salts || []);
        const r = await fn(); pending = []; return r;
      }
    } catch (e) {
      if (e && e.code === "bad_passphrase") dropNew();
      if (e && e.code === "needs_passphrase") pending = [...new Set([...pending, ...(e.salts || [])])];
      throw e;
    } finally { persist(); }
  }
  return {
    ring, loaded, persist, setRemember, withPassphrase,
    state: () => ({ on: ring.on, unlocked: ring.on && ring.hasKey(), remember, pending: pending.slice(), salt: ring.salt }),
    /** Turn encryption on (keys derived now; the next sync writes encrypted data). */
    async enable(passphrase, opts = {}) {
      if (!passphrase || String(passphrase).length < 8) throw { code: "weak_passphrase", message: "Use a passphrase of at least 8 characters." };
      // turning it on (not re-entering it): the next sync uploads this device's data sealed and replaces a plain server copy
      // without a warning; plain data from the server is never read (CRY-R2-01)
      ring.configure({ on: true, writePlain: false, migrate: !ring.on || !!ring.state().migrate }); remember = !!opts.remember;
      if (opts.derive !== false) await ring.unlock(passphrase, pending);
      persist(); return true;
    },
    /** Unlock an encrypted sync location on this device. */
    async unlock(passphrase, opts = {}) { if (opts.remember !== undefined) remember = !!opts.remember; if (opts.derive !== false) await ring.unlock(passphrase, pending); persist(); },
    /** Turn encryption off. With `rewrite` (a function running one sync) the data is read with the key and written back plain first. */
    async disable(rewrite) {
      if (rewrite && ring.on) { ring.configure({ writePlain: true }); try { await rewrite(); } finally { ring.configure({ writePlain: false }); } }
      // the salt and the replay state stay (CRY-R2-01): turning encryption on again with the same passphrase gives the same
      // key, and an old sealed copy from before can't be replayed then; only the keys are dropped
      ring.configure({ on: false, salt: ring.savedSalt, adopted: false, prevSalt: null, migrate: false }); ring.forget(); remember = false; pending = [];
      if (M()) M().set("syncEncKeys", null); persist();
    },
    lock() { ring.forget(); if (M()) M().set("syncEncKeys", null); remember = false; persist(); },
    /** Key rotation (wave 11): a new salt and a key from the new passphrase; the next sync writes with it. Keys for older
        salts stay (in memory, or remembered) so data not yet rewritten still opens; other devices are asked for the new
        passphrase once they meet the new salt. */
    async rotate(newPassphrase) {
      if (!ring.on || !ring.hasKey()) throw { code: "needs_passphrase", message: "Unlock sync encryption first." };
      if (!newPassphrase || String(newPassphrase).length < 8) throw { code: "weak_passphrase", message: "Use a passphrase of at least 8 characters." };
      const salt = TrellisSync.newSalt();
      ring.setKey(salt, await TrellisSync.deriveKey(newPassphrase, salt, ring.iterations));
      ring.configure({ salt, fresh: false, adopted: false, prevSalt: null }); persist(); return salt;
    },
  };
})();

/** Sync now with a provider id (default: the one chosen in device meta). Resolves {merged, stats, devices}; rejects with {code}. */
let _syncInFlight = null;
/** Run a sync; concurrent callers (manual button, web auto-sync, native auto-sync) share one in-flight run.
    A caller that arrives while a run is in flight and finds local data changed since that run took its snapshot gets one
    follow-up run after it (shared by every such caller), so its changes are not left out. Without this the first sync of a
    new device raced the apps' start-up sync (js/platform.js, 1.5 s after load): a task created and synced by hand while
    that run was in flight was missing from the uploaded file (FULL-MINDWTR 223 note; app/test/wave10-data.smoke.js W10D-05). */
let _syncMark = null, _syncQueued = null;
function _syncLocalMark() {
  try {
    const st = syncLiveState(); const n = v => (typeof v === "number" && isFinite(v) ? v : 0); let out = "";
    ["tasks", "projects", "pages"].forEach(k => { const c = st[k] || {}; let cnt = 0, mx = 0; for (const id in c) { const r = c[id]; if (!r) continue; cnt++; mx = Math.max(mx, n(r.updatedAt), n(r.deletedAt), n(r.tsdAt)); } out += k + cnt + ":" + mx + ";"; });
    return out + JSON.stringify(st.settings || {});
  } catch (e) { return String(Math.random()); }
}
function _syncStart(providerId) {
  const p = _syncNowImpl(providerId).finally(() => { if (_syncInFlight === p) _syncInFlight = null; });
  _syncInFlight = p; return p;
}
function syncNow(providerId) {
  if (!_syncInFlight) return _syncStart(providerId);
  if (_syncQueued) return _syncQueued;
  if (_syncMark !== null && _syncLocalMark() === _syncMark) return _syncInFlight;
  const prev = _syncInFlight;
  _syncQueued = prev.then(() => {}, () => {}).then(() => { _syncQueued = null; return _syncStart(providerId); });
  _syncInFlight = _syncQueued; // callers polling _syncInFlight wait for the follow-up too
  return _syncQueued;
}
async function _syncNowImpl(providerId) {
  const TS = TrellisStorage; const cfg = TS.meta.get("sync", {});
  const id = providerId || cfg.provider; const p = SYNC_PROVIDERS.find(x => x.id === id);
  if (!p) throw { code: "selection_required", message: "Choose where to sync first." };
  const local = buildSnapshot(); const now = Date.now(); _syncMark = _syncLocalMark();
  const ctx = { deviceId: local.deviceId, deviceName: local.deviceName, since: cfg.lastSyncAt || null, now, providerState: (SyncEnv[id] = SyncEnv[id] || {}) };
  let r;
  try { r = await TrellisSync.runProvider(p, local, ctx); }
  catch (e) {
    if (e && e.status === 409 && e.body && e.body.encrypted) throw { code: "needs_passphrase", encryptedOff: !SyncEnc.state().on, message: "The sync server holds encrypted data. Turn on sync encryption and enter the passphrase." };
    throw e;
  }
  SyncEnc.persist();
  // local = what this run uploaded: changes made meanwhile survive (planApply opts.base). The origin covers the wrappers of
  // applySnapshot too (js/org-extra.js, js/wave5-big.js tidy up after it): none of it is a local edit.
  Store.withOrigin("remote", () => applySnapshot(r.merged, local));
  const seen = Object.assign({}, cfg.devices || {}); r.devices.forEach(d => { seen[d.deviceId] = d; });
  TS.meta.patch("sync", { lastSyncAt: now, lastStats: r.stats, devices: seen, lastError: null, lastProvider: id });
  return r;
}
if (typeof module !== "undefined") module.exports = Object.assign({}, TrellisSync, { TrellisSync, buildSnapshot: TrellisSync.buildSnapshotFrom });
