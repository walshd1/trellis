/* Vendored from the Trellis app (js/wave5-big.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis wave 5 — larger gap closers from docs/benchmarks/FULL-*.md (round 3) — js/wave5-big.js (prefix w5b)
 * Mindwtr and Vikunja are AGPL-3.0: behaviour from their user docs only, no code. Todoist, OmniFocus, Microsoft To Do,
 * Trello: public documentation / product knowledge only. Super Productivity (MIT): behaviour only, no code copied.
 *   1. Workspace isolation (Mindwtr 241): per device, a workspace can keep its own sync target, credentials and settings
 *      (meta wsConf, js/core/storage.js wsPrefix); only the open workspace syncs when isolated; the window title names it.
 *   2. Sandbox (Mindwtr A18): sample data in memory, never saved or synced, with Reset and Exit.
 *   3. Per-task time zone (Todoist 20): task.tz fixes the task's times to a zone; floating (no tz) is the default.
 *      Reminders, the calendar and the row chip convert to this device's zone.
 *   4. Comments (Todoist 85): emoji reactions, @mentions of known people, voice notes (js/fixes-data.js recorder).
 *   5. Plug-ins (OmniFocus 60): projects, tags, perspectives, alerts / prompts / forms on top of js/org-extra.js's
 *      sandboxed plug-ins; plug-ins can be shared through sync, and each device has to allow a shared plug-in itself.
 *   6. Obsidian vault watching and completion write-back (Mindwtr 247), File System Access API.
 *   7. Rich editor tables and images (Vikunja VK-T04 extras, js/ui-extra.js) and list background photos that sync (VK-P06).
 *   8. Project bookmarks for files and commands in the desktop app (SP-A08); Gitea and Redmine issue sources and worklog
 *      upload to GitHub / GitLab / Gitea comments and Redmine time entries (SP-D07).
 *   9. Trello and Microsoft To Do import by signing in (Vikunja VK-S05).
 * Pure helpers live in the W5B global (Node tests: test/wave5-big.test.js); the browser part plugs in through the
 * registries and wrapped globals. See CONTRACT.md "Wave 5 (js/wave5-big.js)". */
"use strict";
const W5B = (() => {
  /* ---------------- time zones ---------------- */
  const fmtCache = {};
  function validTz(tz) { if (!tz || typeof tz !== "string") return false; try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } }
  function parts(tz, ms) {
    const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const p = {}; f.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; }); return p;
  }
  /** Minutes the zone is ahead of UTC at instant ms. */
  function offsetMin(tz, ms) { const p = parts(tz, ms); const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second); return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000); }
  /** "YYYY-MM-DDTHH:MM" wall time in tz → epoch ms (DST gaps move forward, overlaps take the first instant). */
  function wallToMs(wall, tz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(wall || "")); if (!m) return NaN;
    const base = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let ms = base - offsetMin(tz, base) * 60000; ms = base - offsetMin(tz, ms) * 60000; return ms;
  }
  function msToWall(ms, tz) { const p = parts(tz, ms); return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, "0")}:${p.minute}`; }
  /** Wall time in zone `from` → the same instant as wall time in zone `to`. Date-only values and unknown zones pass through. */
  function convertWall(wall, from, to) {
    if (!wall || String(wall).length <= 10 || !from || !to || from === to || !validTz(from) || !validTz(to)) return wall;
    const ms = wallToMs(wall, from); return isNaN(ms) ? wall : msToWall(ms, to);
  }

  /* ---------------- Markdown tables ---------------- */
  const isSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  function cells(l) {
    let s = String(l).trim(); if (s.startsWith("|")) s = s.slice(1); if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
    const out = []; let cur = "";
    for (let i = 0; i < s.length; i++) { if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; } else if (s[i] === "|") { out.push(cur.trim()); cur = ""; } else cur += s[i]; }
    out.push(cur.trim()); return out;
  }
  /** Split Markdown into [{text}] and [{table: {head, align, rows}}] segments (pipe tables, outside code fences). */
  function splitTables(md) {
    const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n"); const segs = []; let buf = [], fence = false;
    const flush = () => { if (buf.length) { segs.push({ text: buf.join("\n") }); buf = []; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) fence = !fence;
      if (!fence && l.includes("|") && i + 1 < lines.length && isSep(lines[i + 1]) && cells(l).length >= 1 && cells(lines[i + 1]).length === cells(l).length) {
        const head = cells(l); const align = cells(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
        const rows = []; i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { const r = cells(lines[i]); rows.push(head.map((_, k) => r[k] || "")); i++; }
        i--; flush(); segs.push({ table: { head, align, rows } }); continue;
      }
      buf.push(l);
    }
    flush(); return segs;
  }
  const escCell = c => String(c == null ? "" : c).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
  /** rows[0] is the header. */
  function tableToMd(rows, align) {
    rows = (rows || []).filter(r => r && r.length); if (!rows.length) return "";
    const n = Math.max(...rows.map(r => r.length)); const fill = r => Array.from({ length: n }, (_, i) => escCell(r[i]));
    const sep = Array.from({ length: n }, (_, i) => { const a = (align || [])[i]; return a === "center" ? ":---:" : a === "right" ? "---:" : "---"; });
    return [fill(rows[0]), sep].concat(rows.slice(1).map(fill)).map(r => "| " + r.join(" | ") + " |").join("\n");
  }

  /* ---------------- Obsidian write-back (pure) ---------------- */
  const normTitle = s => String(s || "").replace(/(^|\s)#[^\s#]+/g, " ").replace(/(📅|🗓️?|⏳|🛫|✅|➕|❌)️?\s*\d{4}-\d{2}-\d{2}/gu, " ").replace(/[[(]\s*[a-zA-Z]+::[^\])]*[\])]/g, " ").replace(/🔁️?[^📅🗓⏳🛫✅➕❌🔺⏫🔼🔽⏬#\n]*/gu, " ").replace(/(🔺|⏫|🔼|🔽|⏬)/gu, " ").replace(/(🆔|⛔)️?\s*\S+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const BOX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s+)(.*)$/;
  /** Toggle one inline checkbox. hint {line (1-based), title}. Only the marker changes. → {text, line} | {error}. */
  function toggleCheckbox(text, hint, done) {
    const lines = String(text).split("\n"); const want = normTitle(hint.title);
    const matches = i => { const m = BOX.exec(lines[i] || ""); return m && normTitle(m[4]) === want ? m : null; };
    let idx = -1;
    if (hint.line && matches(hint.line - 1)) idx = hint.line - 1;
    else { const all = lines.map((_, i) => i).filter(i => matches(i)); if (all.length === 1) idx = all[0]; else return { error: all.length ? "ambiguous" : "not_found" }; }
    const m = BOX.exec(lines[idx]); const mark = done ? "x" : " ";
    if ((m[2].toLowerCase() === "x") === !!done) return { text: String(text), line: idx + 1, unchanged: true };
    lines[idx] = m[1] + mark + m[3] + m[4]; return { text: lines.join("\n"), line: idx + 1 };
  }
  /** TaskNotes file: set frontmatter status (done / open) and completedDate. → {text} | {error}. */
  function setTaskNoteStatus(text, done, date) {
    const s = String(text); const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(s); if (!m) return { error: "no_frontmatter" };
    let fm = m[1].split(/\r?\n/);
    const has = fm.some(l => /^status\s*:/.test(l)); if (!has) return { error: "no_status" };
    fm = fm.map(l => (/^status\s*:/.test(l) ? `status: ${done ? "done" : "open"}` : l)).filter(l => !/^completedDate\s*:/.test(l));
    if (done) fm.push(`completedDate: ${date}`);
    return { text: "---\n" + fm.join("\n") + "\n---" + s.slice(m[0].length) };
  }

  /* ---------------- issue sources: Gitea and Redmine ---------------- */
  const msOf = s => { const n = Date.parse(s || ""); return isNaN(n) ? 0 : n; };
  const trimNotes = s => String(s || "").slice(0, 4000);
  function normalizeGitea(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.number != null && !i.pull_request).map(i => {
      const repo = (i.repository && (i.repository.full_name || ((i.repository.owner || "") + "/" + (i.repository.name || "")))) || "";
      return { key: `${repo}#${i.number}`, title: `${i.title || "Issue"} (${repo}#${i.number})`, notes: trimNotes(i.body), url: i.html_url || "", state: i.state === "closed" ? "closed" : "open", updatedAt: msOf(i.updated_at),
        due: i.due_date ? String(i.due_date).slice(0, 10) : null, labels: (i.labels || []).map(l => (l && l.name) || "").filter(Boolean), list: repo, ref: { repo, number: i.number } };
    });
  }
  const RM_CLOSED = /closed|resolved|rejected|done|fixed|erledigt|geschlossen|ferm/i;
  function normalizeRedmine(list, base) {
    return (Array.isArray(list) ? list : []).filter(i => i && i.id != null).map(i => {
      const closed = i.status && (i.status.is_closed === true || (i.status.is_closed === undefined && RM_CLOSED.test(i.status.name || "")));
      const proj = (i.project && i.project.name) || "Redmine";
      return { key: String(i.id), title: `${i.subject || "Issue"} (#${i.id})`, notes: trimNotes(i.description), url: base ? `${base.replace(/\/+$/, "")}/issues/${i.id}` : "", state: closed ? "closed" : "open", updatedAt: msOf(i.updated_on),
        due: i.due_date || null, labels: [i.tracker && i.tracker.name].filter(Boolean), priority: i.priority && /urgent|immediate/i.test(i.priority.name || "") ? 4 : i.priority && /high/i.test(i.priority.name || "") ? 3 : 0, list: proj, ref: { id: i.id } };
    });
  }

  /* ---------------- worklog upload ---------------- */
  const durText = sec => { const m = Math.round(sec / 60); const h = Math.floor(m / 60); return h ? `${h}h${m % 60 ? " " + (m % 60) + "m" : ""}` : `${m}m`; };
  /** Days with tracked time not yet uploaded: tsd {day: seconds}, sent {day: seconds}. Only whole new minutes count. */
  function worklogDelta(tsd, sent) {
    const out = [];
    Object.keys(tsd || {}).sort().forEach(d => { const add = (tsd[d] || 0) - ((sent || {})[d] || 0); if (add >= 60) out.push({ day: d, seconds: Math.floor(add / 60) * 60 }); });
    return out;
  }
  const worklogComment = (day, seconds, title) => `Worked ${durText(seconds)} on ${day}${title ? ` (${title})` : ""}. Logged from Trellis.`;

  /* ---------------- Trello / Microsoft Graph → export shapes for js/io-extra.js ---------------- */
  /** Trello REST board (lists, cards, checklists, labels, actions) → the board export JSON shape IOX.trello reads. */
  function trelloBoardToExport(b) {
    return { id: b.id, name: b.name || "Trello board", desc: b.desc || "", lists: b.lists || [], cards: b.cards || [], checklists: b.checklists || [], labels: b.labels || [], actions: b.actions || [], members: b.members || [] };
  }
  /** Graph lists with their tasks → [{displayName, tasks: [...]}] (IOX.msTodo input). */
  const graphToTodo = lists => (lists || []).map(l => ({ id: l.id, displayName: l.displayName || "List", wellknownListName: l.wellknownListName, tasks: l.tasks || [] }));

  /* ---------------- misc ---------------- */
  function fnv(s) { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  /** "@Name" mentions of known people in a comment (longest names first, case-insensitive, whole words). */
  function mentionsIn(text, people) {
    const s = String(text || ""); const found = [];
    (people || []).slice().sort((a, b) => b.length - a.length).forEach(n => {
      const re = new RegExp("(^|[^\\w@])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "i");
      if (re.test(s) && !found.some(f => f.toLowerCase().includes(n.toLowerCase()))) found.push(n);
    });
    return found;
  }
  /** Shell-like split for command bookmarks: quotes group words; no shell features. */
  function splitCommand(s) { const out = []; String(s || "").replace(/"([^"]*)"|'([^']*)'|(\S+)/g, (m, a, b, c) => { out.push(a !== undefined ? a : b !== undefined ? b : c); return m; }); return out; }
  return { validTz, offsetMin, wallToMs, msToWall, convertWall, splitTables, tableToMd, cells, isSep, toggleCheckbox, setTaskNoteStatus, normTitle, normalizeGitea, normalizeRedmine, worklogDelta, worklogComment, durText, trelloBoardToExport, graphToTodo, fnv, mentionsIn, splitCommand };
})();
if (typeof module !== "undefined") module.exports = W5B;

/* ======================================================================================================================
   Browser part
   ====================================================================================================================== */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w5b." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const J = o => JSON.stringify(o === undefined ? null : o);
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const META = () => (TS() ? TS().meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  const route = () => String(S.route || "");
  const apps = () => !!window.TRELLIS_PLATFORM;
  const PF = () => (typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null);
  const tauri = () => { if (window.W5BUI && W5BUI.test.tauri && window.__TAURI__) return true; try { return !!(PF() && PF().env && PF().env().tauri && window.__TAURI__); } catch (e) { return false; } };
  /** fetch for other hosts: native HTTP in the apps, the browser's fetch elsewhere (the claude.ai page blocks other hosts). */
  const net = () => { const G = window.GXUI; if (G && G.fetch) return G.fetch; const P = PF(); if (P && P.env && P.env().app && P.nativeFetch) return P.nativeFetch; return typeof fetch === "function" ? fetch.bind(window) : null; };
  const directNet = () => apps() || !(window.claude && window.claude.use);
  const everyTask = () => (typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks));
  const W = window.W5BUI = { sandbox: false, obs: {}, tz: {}, msg: {}, imports: {}, test: {} };
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w5b-msg" role="status" data-w5b-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const wrapGlobal = (name, make) => { try { const o = window[name]; if (typeof o === "function") window[name] = make(o); } catch (e) {} };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "w5b-ws": "data", "w5b-sandbox": "data", "w5b-wssync": "sync", "w5b-plg": "integrations", "w5b-obs": "integrations", "w5b-wl": "integrations", "w5b-imp": "data", "w5b-bg": "appearance" });

  /* ======================================================================
     1. Workspace isolation (Mindwtr 241)
     Device meta wsConf {[workspaceId]: {sync: "shared"|"own", settings: "shared"|"own", values: {key: value}}}.
     sync "own": js/core/storage.js redirects the sync keys of device meta (provider, WebDAV, encryption, bookkeeping) to
     "ws:<id>:…" and js/platform/platform.js keeps its own config and secrets; this workspace syncs only while it is open, as a
     plain library (records without workspaceId), and nothing of it goes to the shared target. settings "own": the
     preference keys below are this workspace's own while it is open (values kept in wsConf; storage and the shared sync
     keep the shared values). Switching to or from an isolated workspace saves and reloads, like Mindwtr's restart.
     ====================================================================== */
  const DEF = "default";
  const wsOf = r => (r && r.workspaceId) || DEF;
  const hasWs = () => typeof OrgWs !== "undefined";
  const activeWs = () => (hasWs() ? OrgWs.active() : DEF);
  const wsExists = id => id === DEF || (hasWs() && OrgWs.list().some(w => w.id === id));
  const confAll = () => (TS() ? TS().meta.get("wsConf", {}) || {} : {});
  const confOf = id => confAll()[id] || {};
  function setConf(id, patch) { if (!TS()) return; const all = Object.assign({}, confAll()); all[id] = Object.assign({}, all[id] || {}, patch); TS().meta.set("wsConf", all); }
  const isIso = id => !!id && id !== DEF && confOf(id).sync === "own" && wsExists(id);
  const isoIds = () => new Set(Object.keys(confAll()).filter(isIso));
  const PREF_KEYS = (() => {
    const g = typeof TrellisSync !== "undefined" ? TrellisSync.SYNC_GROUPS || [] : [];
    const keys = g.filter(x => ["gtd", "appearance", "calendar"].includes(x.id)).flatMap(x => x.keys);
    return [...new Set(keys.concat(["timeZone", "quickAddMode", "keyMap", "listThemes", "editorLayout", "qaTokens", "weekStartAuto", "remindAtStart", "remindAtDue"]))];
  })();
  W.PREF_KEYS = PREF_KEYS;
  const pickPrefs = o => { const r = {}; PREF_KEYS.forEach(k => { if (o && o[k] !== undefined) r[k] = clone(o[k]); }); return r; };
  /* OWN.on: the open workspace's own values are applied to the current settings object. A replaced settings object (load,
     live update, restore: the Store's replace op) carries the shared values, so OWN.on drops and the next settings write
     re-enters them; nothing compares settings objects. OWN.token marks the object the own values were applied to. */
  const OWN = { id: null, on: false, token: null, shared: null };
  Store.intercept(op => { if (op.kind === "replace" && op.coll === "settings" && op.rec !== S.settings) OWN.on = false; }, Store.PRIO.INTERCEPT - 1);
  function captureOwn() {
    if (!OWN.id || !OWN.shared) return; const values = {};
    PREF_KEYS.forEach(k => { if (S.settings[k] !== undefined && J(S.settings[k]) !== J(OWN.shared[k])) values[k] = clone(S.settings[k]); });
    if (J(values) !== J(confOf(OWN.id).values || {})) setConf(OWN.id, { values });
  }
  function enterOwn(id) {
    const token = {}; OWN.id = id; OWN.on = true; OWN.token = token; OWN.shared = pickPrefs(S.settings);
    Object.assign(S.settings, clone(confOf(id).values || {}));
    // storage and the shared sync keep the shared values of the own keys
    const sharedJSON = function () { const o = Object.assign({}, this); if (OWN.shared && OWN.on && OWN.token === token) PREF_KEYS.forEach(k => { if (k in OWN.shared) o[k] = OWN.shared[k]; else delete o[k]; }); return o; };
    Object.defineProperty(S.settings, "toJSON", { value: sharedJSON, writable: true, configurable: true, enumerable: false });
  }
  function leaveOwn() {
    if (!OWN.id) return; if (OWN.on) { captureOwn(); PREF_KEYS.forEach(k => { if (k in OWN.shared) S.settings[k] = OWN.shared[k]; else delete S.settings[k]; }); try { delete S.settings.toJSON; } catch (e) {} }
    OWN.id = null; OWN.on = false; OWN.token = null; OWN.shared = null;
  }
  /** The settings object was replaced (load, live update, restore): it carries the shared values; put the own ones back. */
  function ensureOwnObj() { if (OWN.id && S.settings && !OWN.on) { const id = OWN.id; OWN.id = null; enterOwn(id); } }
  const sharedPrefsNow = () => (OWN.id && OWN.on ? OWN.shared : null);
  let lastWs = null, reloading = false;
  async function saveAndReload() {
    if (reloading) return; reloading = true;
    try { toast(IT("wsReload", "Opening the workspace…")); } catch (e) {}
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id]) saveTask(S.tasks[id]); }); } catch (e) {}
    try { const c = TS() && TS().current; if (c && c.flush) await c.flush(); } catch (e) {}
    W.reloads = (W.reloads || 0) + 1;
    if (W.test.noReload) { reloading = false; return; }
    setTimeout(() => location.reload(), 60);
  }
  function wsWatch() {
    if (W.sandbox || !hasWs() || !S.ready || !S.settings) return;
    const cur = activeWs();
    if (lastWs === null) { lastWs = cur; if (confOf(cur).settings === "own" && cur !== DEF) enterOwn(cur); return; }
    if (cur === lastWs) { ensureOwnObj(); return; }
    const cross = isIso(lastWs) || isIso(cur);
    leaveOwn(); lastWs = cur;
    if (cross) { saveAndReload(); return; }
    if (confOf(cur).settings === "own" && cur !== DEF) enterOwn(cur);
  }
  W.wsWatch = wsWatch;
  const stripWs = r => { const c = clone(r); delete c.workspaceId; return c; };
  // Sync snapshot: the isolated workspace alone (as a plain library), or the shared workspaces without the isolated ones.
  Store.snapshotHook("shape", full => {
    const iso = isIso(activeWs()) ? activeWs() : null; const own = isoIds(); const sp = sharedPrefsNow();
    if (!iso && !own.size && !sp) return full;
    const pick = (coll, keep) => { const o = {}; Object.keys(coll || {}).forEach(k => { const r = coll[k]; if (r && keep(r)) o[k] = iso ? stripWs(r) : r; }); return o; };
    if (iso) {
      const keep = r => wsOf(r) === iso;
      const settings = { areas: (full.settings.areas || []).filter(keep).map(stripWs) };
      if (confOf(iso).settings === "own") Object.assign(settings, pickPrefs(S.settings));
      return { tasks: pick(full.tasks, keep), projects: pick(full.projects, keep), pages: pick(full.pages, keep), settings }; // document pages travel like tasks (wave 9)
    }
    const keep = r => !own.has(wsOf(r));
    const settings = Object.assign({}, full.settings, { areas: (full.settings.areas || []).filter(keep) });
    if (sp) PREF_KEYS.forEach(k => { if (k in sp) settings[k] = sp[k]; else delete settings[k]; });
    return { tasks: pick(full.tasks, keep), projects: pick(full.projects, keep), pages: pick(full.pages, keep), settings };
  }, 10); // after js/org-extra.js's settings copy
  let isoApplying = null;
  // records written while an isolated workspace's snapshot is applied belong to it (js/core/store.js interceptor, every put)
  Store.intercept(op => { const r = op.rec; if (isoApplying && r && op.kind === "put" && op.coll !== "settings" && r.workspaceId !== isoApplying) r.workspaceId = isoApplying; }, Store.PRIO.INTERCEPT);
  wrapGlobal("applySnapshot", orig => function (snap) {
    const iso = isIso(activeWs()) ? activeWs() : null; const own = isoIds(); const sp = sharedPrefsNow();
    if (W.sandbox) return { putTasks: [], delTasks: [], putProjects: [], delProjects: [], putPages: [], delPages: [], settings: {} };
    if ((!iso && !own.size && !sp) || !snap) return orig.apply(this, arguments);
    const allAreas = () => (typeof allWorkspacesData === "function" ? allWorkspacesData().areas : S.settings.areas || []);
    if (iso) {
      const allowed = ["areas"].concat(confOf(iso).settings === "own" ? PREF_KEYS : []);
      const st = {}; Object.keys(snap.settings || {}).forEach(k => { if (allowed.includes(k)) st[k] = snap.settings[k]; });
      const areas = st.areas; delete st.areas;
      const s2 = Object.assign({}, snap, { tasks: snap.tasks || {}, projects: snap.projects || {}, pages: snap.pages || {}, settings: st });
      let r; isoApplying = iso; try { r = orig.call(this, s2); } finally { isoApplying = null; }
      if (Array.isArray(areas)) {
        const mine = areas.map(a => Object.assign(clone(a), { workspaceId: iso }));
        const run = () => { const others = Array.from(S.settings.areas || []).filter(a => wsOf(a) !== iso); S.settings.areas = others.concat(mine); };
        if (typeof inAllWorkspaces === "function") inAllWorkspaces(run); else run();
        persistSettings(); scheduleRender();
      }
      if (OWN.id === iso) captureOwn();
      return r;
    }
    const keep = r => !own.has(wsOf(r));
    const filt = coll => { const o = {}; Object.keys(coll || {}).forEach(k => { if (keep(coll[k])) o[k] = coll[k]; }); return o; };
    const st = Object.assign({}, snap.settings || {});
    if (own.size && Array.isArray(st.areas)) st.areas = st.areas.filter(keep).concat(allAreas().filter(a => !keep(a)));
    const before = sp ? pickPrefs(S.settings) : null;
    const r = orig.call(this, Object.assign({}, snap, { tasks: filt(snap.tasks), projects: filt(snap.projects), pages: filt(snap.pages), settings: st }));
    if (sp && OWN.shared) { const vals = confOf(OWN.id).values || {}; PREF_KEYS.forEach(k => { if (J(S.settings[k]) !== J(before[k])) { OWN.shared[k] = clone(S.settings[k]); if (k in vals) S.settings[k] = clone(vals[k]); } }); }
    return r;
  });
  // settings writes (js/core/store.js): re-enter the workspace's own settings when S.settings was replaced (interceptor, before
  // js/org-extra.js normalises), and keep its own values after storage (listener, before js/wave9-pages.js's migration)
  Store.intercept(op => { if (op.coll === "settings" && op.kind !== "replace") ensureOwnObj(); }, Store.PRIO.INTERCEPT - 1);
  Store.on("change", cs => { if (cs.ops.some(op => op.coll === "settings" && !op.stored) && OWN.id && OWN.on) captureOwn(); }, Store.PRIO.OBSERVE);
  // Only the open workspace reminds when isolation is in use (Mindwtr: only the open workspace syncs and sends reminders).
  wrapGlobal("activeReminderTimes", orig => function (t) {
    if (W.sandbox) return [];
    if (t && hasWs()) { const own = isoIds(); if (own.size) { const a = activeWs(); const w = wsOf(t); if (isIso(a) ? w !== a : own.has(w)) return []; } }
    return orig.apply(this, arguments);
  });
  // The desktop sync folder is one per device: an isolated workspace uses WebDAV, a server, Dropbox or OneDrive instead.
  const guardFolder = () => { (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : []).forEach(p => { if (p.id === "folder" && !p.w5b) { const a = p.available; p.available = () => !isIso(activeWs()) && (a ? a() : true); p.w5b = true; } }); };
  guardFolder(); setTimeout(guardFolder, 0);
  // Window title names the open workspace (and the sandbox).
  let lastSuffix = "";
  function fixTitle() {
    let suffix = "";
    if (W.sandbox) suffix = IT("sbTitle", "Sandbox");
    else if (hasWs() && OrgWs.multi()) suffix = OrgWs.name(activeWs());
    let base = document.title; const tail = " — " + lastSuffix;
    if (lastSuffix && base.endsWith(tail)) base = base.slice(0, -tail.length);
    lastSuffix = suffix;
    const want = suffix ? `${base} — ${suffix}` : base;
    if (document.title !== want) document.title = want;
  }
  W.fixTitle = fixTitle;
  try { const tEl = document.querySelector("title") || document.head.appendChild(document.createElement("title")); new MutationObserver(() => fixTitle()).observe(tEl, { childList: true, characterData: true, subtree: true }); } catch (e) {}
  ACT["w5b-ws-sync"] = el => {
    const id = el.dataset.v; const v = el.value === "own" ? "own" : "shared"; const was = confOf(id).sync === "own";
    setConf(id, { sync: v });
    if (id === activeWs() && was !== (v === "own")) { saveAndReload(); return; }
    toast(v === "own" ? IT("wsIsoOn", "{name} now keeps its own sync target. Set it up in Settings → Sync while it is open.", { name: OrgWs.name(id) }) : IT("wsIsoOff", "{name} syncs with the shared target again.", { name: OrgWs.name(id) }));
    refresh();
  };
  ACT["w5b-ws-settings"] = el => {
    const id = el.dataset.v; const v = el.value === "own" ? "own" : "shared";
    if (id === activeWs()) { if (v === "own" && !OWN.id) { setConf(id, { settings: "own", values: confOf(id).values || {} }); enterOwn(id); } else if (v === "shared" && OWN.id === id) { leaveOwn(); setConf(id, { settings: "shared", values: {} }); persistSettings(); } else setConf(id, { settings: v }); }
    else setConf(id, v === "shared" ? { settings: v, values: {} } : { settings: v });
    scheduleRender(); refresh();
  };
  function wsIsoHTML() {
    if (!hasWs() || !OrgWs.multi()) return `<p class="muted w5b-small">${esc(IT("wsIsoNone", "Add a second workspace above to give it its own sync target and settings."))}</p>`;
    const rows = OrgWs.list().filter(w => w.id !== DEF).map(w => {
      const c = confOf(w.id);
      return `<div class="w5b-wsrow"><b>${esc(w.name)}</b>${w.id === activeWs() ? `<span class="chip on">${esc(IT("wsOpen", "open"))}</span>` : ""}
        <label class="lbl">${esc(IT("wsSyncLbl", "Sync"))}<select class="ctl sm" data-act-change="w5b-ws-sync" data-v="${esc(w.id)}"><option value="shared" ${c.sync !== "own" ? "selected" : ""}>${esc(IT("wsSyncShared", "With the shared sync target"))}</option><option value="own" ${c.sync === "own" ? "selected" : ""}>${esc(IT("wsSyncOwn", "Its own sync target and credentials"))}</option></select></label>
        <label class="lbl">${esc(IT("wsSetLbl", "Settings"))}<select class="ctl sm" data-act-change="w5b-ws-settings" data-v="${esc(w.id)}"><option value="shared" ${c.settings !== "own" ? "selected" : ""}>${esc(IT("wsSetShared", "Shared settings"))}</option><option value="own" ${c.settings === "own" ? "selected" : ""}>${esc(IT("wsSetOwn", "Its own settings"))}</option></select></label></div>`;
    }).join("");
    return `<p class="muted w5b-small">${esc(IT("wsIsoHelp", "Like Mindwtr, a workspace can keep its own sync server, credentials and settings, so nothing from it reaches the other workspaces' server. An isolated workspace syncs only while it is open, and only it sends reminders then; switching to or from it saves and reloads Trellis. Its own settings cover display, dates, review and editor preferences; tags, contexts and saved filters stay shared. These choices belong to this device: set them on each device."))}</p>${rows}
      <p class="muted w5b-small">${esc(IT("wsIsoNote", "Copies already on the shared target stay there until you delete them. The desktop sync folder is one per device, so an isolated workspace uses WebDAV, a sync server, Dropbox or OneDrive."))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "w5b-ws", title: () => IT("wsIsoTitle", "Workspace sync and settings"), html: wsIsoHTML });
  SETTINGS_SECTIONS.push({ id: "w5b-wssync", title: () => IT("wsSyncTitle", "Workspace"), html: () => {
    if (!hasWs() || !OrgWs.multi()) return `<p class="muted w5b-small">${esc(IT("wsSyncOne", "Every workspace uses the sync target above."))}</p>`;
    const a = activeWs();
    return isIso(a) ? `<p class="callout w5b-iso">${esc(IT("wsSyncIso", "{name} has its own sync target: the choices above apply to it only, and only its tasks sync while it is open.", { name: OrgWs.name(a) }))}</p>`
      : `<p class="muted w5b-small">${esc(IT("wsSyncShared2", "The open workspace ({name}) syncs with the shared target above, together with every workspace that is not isolated.", { name: OrgWs.name(a) }))}${isoIds().size ? " " + esc(IT("wsSyncSkip", "Isolated workspaces ({names}) are left out.", { names: [...isoIds()].map(id => OrgWs.name(id)).join(", ") })) : ""}</p>`;
  } });

  /* ======================================================================
     2. Sandbox (Mindwtr A18): sample data in memory; nothing is saved or synced; Reset and Exit (Exit reloads).
     ====================================================================== */
  const NOOP_STORE = { kind: "sandbox", putTask() {}, deleteTask() {}, putProject() {}, deleteProject() {}, putSettings() {}, flush() {} };
  function sandboxSettings() {
    const real = clone(S.settings) || {}; const base = typeof defaultSettings === "function" ? defaultSettings() : {};
    const keep = pickPrefs(real); ["tagColors", "language", "timeZone", "quickAddMode", "priorityStyle", "dateFormat", "weekStart"].forEach(k => { if (real[k] !== undefined) keep[k] = real[k]; });
    return Object.assign(base, keep, { areas: [], people: [], filters: [], workspaces: [], inboxSections: [], syncedPlugins: [], bgPhotos: real.bgPhotos || [] });
  }
  function fillSandbox() { Store.withOrigin("sandbox", fillSandboxNow); } // js/core/store.js origin
  function fillSandboxNow() {
    Store.replaceAll({ tasks: {}, projects: {}, pages: {}, settings: sandboxSettings() }); // wave 9: document pages are a record collection too
    try { if (typeof ACT.examples === "function") ACT.examples(); } catch (e) { console.error(e); }
    const extra = [["Sketch the garden plan", "next", ["home"]], ["Reply to the venue about dates", "waiting", []], ["Renew the passport", "next", ["errands"]]];
    extra.forEach(([title, status, contexts]) => createTask({ title, status, contexts, tags: ["example"], assignee: status === "waiting" ? "Priya" : "" }));
    try { if (typeof window.W6U_SB_FILL === "function") window.W6U_SB_FILL(); } catch (e) { console.error(e); } // wave 6: localised samples with checklists (js/wave6-ui.js)
  }
  function enterSandbox() {
    if (W.sandbox) return;
    if (typeof _syncInFlight !== "undefined" && _syncInFlight) { toast(IT("sbWait", "A sync is running. Try again in a moment.")); return; }
    leaveOwn();
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id]) saveTask(S.tasks[id]); }); } catch (e) {}
    try { const c = TS() && TS().current; if (c && c.flush) c.flush(); } catch (e) {}
    W.sandbox = true; window.W5B_SANDBOX = true;
    W.realStore = store; store = NOOP_STORE; // eslint-disable-line no-global-assign
    try { if (W.realStore && W.realStore.subscribe) W.realStore.subscribe(() => {}); } catch (e) {}
    if (typeof closeDrawer === "function" && S.openId) closeDrawer();
    S.sel.clear(); S.ui.areaFilter = {};
    fillSandbox();
    document.body.classList.add("w5b-sb-on"); banner(); fixTitle();
    if (typeof closeModal === "function") closeModal();
    go("inbox"); toast(IT("sbOn", "Sandbox open. Edits here are temporary and never sync."));
  }
  function banner() {
    let b = $1("#w5bSandbox");
    if (!W.sandbox) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("div"); b.id = "w5bSandbox"; b.setAttribute("role", "status"); document.body.insertBefore(b, document.body.firstChild); }
    b.innerHTML = `<b>${esc(IT("sbTitle", "Sandbox"))}</b><span class="w5b-sb-t">${esc(IT("sbBanner", "Sample data. Changes are temporary, and nothing syncs or reaches your library."))}</span><button type="button" class="btn sm" data-act="w5b-sb-reset">${esc(IT("sbReset", "Reset"))}</button><button type="button" class="btn sm primary" data-act="w5b-sb-exit">${esc(IT("sbExit", "Exit"))}</button>`;
  }
  ACT["w5b-sb-open"] = () => openModal(`<h2>${esc(IT("sbAskTitle", "Open the sandbox?"))}</h2><p class="sub">${esc(IT("sbAsk", "The sandbox shows fictional tasks, projects, areas, repeats, checklists, people and dates for screenshots, recordings or trying things out. You can edit them; nothing is saved, synced, reminded or exported, and your own library stays as it is. Reset brings the samples back; Exit (or reloading) returns to your library."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w5b-sb-go">${esc(IT("sbGo", "Open sandbox"))}</button></div>`);
  ACT["w5b-sb-go"] = () => enterSandbox();
  ACT["w5b-sb-reset"] = () => { if (!W.sandbox) return; if (S.openId && typeof closeDrawer === "function") closeDrawer(); fillSandbox(); scheduleRender(); toast(IT("sbResetDone", "Sample data reset")); };
  ACT["w5b-sb-exit"] = () => { if (!W.sandbox) return; W.sandboxExit = true; if (W.test.noReload) return; location.reload(); };
  W.enterSandbox = enterSandbox;
  wrapGlobal("syncNow", orig => function () { if (W.sandbox) return Promise.reject({ code: "sandbox", message: IT("sbNoSync", "Sync is off in the sandbox.") }); return orig.apply(this, arguments); });
  wrapGlobal("recoverySnapshot", orig => function () { if (W.sandbox) return null; return orig.apply(this, arguments); });
  wrapGlobal("checkReminders", orig => function () { if (W.sandbox) return; return orig.apply(this, arguments); });
  SETTINGS_SECTIONS.push({ id: "w5b-sandbox", title: () => IT("sbSection", "Sandbox (sample data)"), html: () => `<p class="muted w5b-small">${esc(IT("sbHelp", "Try Trellis, record a video or take screenshots with fictional sample data. Your library stays separate: nothing you do in the sandbox is saved or synced."))}</p>
    <div class="fl-inline">${W.sandbox ? `<button type="button" class="btn" data-act="w5b-sb-reset">${esc(IT("sbReset", "Reset"))}</button><button type="button" class="btn primary" data-act="w5b-sb-exit">${esc(IT("sbExit", "Exit"))}</button>` : `<button type="button" class="btn" data-act="w5b-sb-open">${esc(IT("sbOpen", "Open sandbox…"))}</button>`}</div>` });
  // Integrations that would reach outside stay off in the sandbox.
  const sbGuard = fn => function () { if (W.sandbox) return Promise.reject({ code: "sandbox", message: IT("sbNoSync", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); };
  if (typeof GX !== "undefined") {
    if (GX.cal && typeof GX.cal.run === "function") GX.cal.run = sbGuard(GX.cal.run);
    Object.values(GX.SOURCES || {}).forEach(d => ["fetch", "close", "reopen"].forEach(k => { if (typeof d[k] === "function" && !d["w5b" + k]) { d[k] = sbGuard(d[k]); d["w5b" + k] = true; } }));
  }

  /* ======================================================================
     3. Per-task time zone (Todoist 20)
     task.tz: IANA zone or absent. Absent = floating: times follow the time zone this device uses (Settings → Time zone).
     With tz, the task's stored times are wall-clock times in that zone; reminders, the calendar and the row chip show
     them in this device's zone.
     ====================================================================== */
  const devZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } };
  const appZone = () => (typeof I18nX !== "undefined" && I18nX.zone && I18nX.zone()) || devZone();
  const taskTz = t => (t && t.tz && W5B.validTz(t.tz) ? t.tz : null);
  const toHere = (t, s) => { const z = taskTz(t); return z && s && s.length > 10 ? W5B.convertWall(s, z, appZone()) : s; };
  W.tz = { toHere, appZone };
  wrapGlobal("activeReminderTimes", orig => function (t) {
    const out = orig.apply(this, arguments); const z = taskTz(t);
    if (!z || !Array.isArray(out) || z === appZone()) return out;
    return out.map(x => Object.assign({}, x, { at: W5B.convertWall(x.at, z, appZone()) })).sort((a, b) => a.at.localeCompare(b.at));
  });
  wrapGlobal("calItems", orig => function () {
    const items = orig.apply(this, arguments);
    return (items || []).filter(i => !(i.cont && taskTz(i.t))).map(i => {
      const z = taskTz(i.t); if (!z || i.min == null || z === appZone()) return i;
      const hh = String(Math.floor(i.min / 60)).padStart(2, "0"), mm = String(i.min % 60).padStart(2, "0");
      const w = W5B.convertWall(`${i.day}T${hh}:${mm}`, z, appZone());
      return Object.assign({}, i, { day: w.slice(0, 10), min: +w.slice(11, 13) * 60 + +w.slice(14, 16), tz: z });
    });
  });
  const zoneList = () => { let l = []; try { l = Intl.supportedValuesOf("timeZone"); } catch (e) { l = []; } if (!l.length) l = ["UTC", "Europe/London", "Europe/Berlin", "Europe/Paris", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney"]; return l; };
  const tzShort = z => String(z).split("/").pop().replace(/_/g, " ");
  const hm = s => (typeof fmtTime === "function" ? fmtTime(s.slice(11, 16)) : s.slice(11, 16));
  DRAWER_SECTIONS.push(t => {
    if (!t || (!taskTz(t) && ![t.due, t.start, t.end, t.planned].some(x => x && x.length > 10))) return ""; /* w6d: planned (Todoist date) too */
    const z = taskTz(t); const here = appZone();
    const opts = [`<option value="">${esc(IT("tzFloat", "Floating: follows your time zone ({zone})", { zone: tzShort(here) }))}</option>`].concat(zoneList().map(x => `<option value="${esc(x)}" ${x === z ? "selected" : ""}>${esc(x.replace(/_/g, " "))}</option>`));
    const lines = z ? ["due", "planned", "start", "end"].filter(k => t[k] && t[k].length > 10).map(k => { const loc = toHere(t, t[k]); return `<div class="w5b-tzline">${esc(IT("tzLine", "{what}: {time} in {zone} = {here} your time", { what: k === "planned" ? (typeof LX === "function" ? LX("w6d.tzPlanned", "Date") : "Date") : IT("tzF." + k, { due: "Due", start: "Start", end: "End" }[k]), time: hm(t[k]), zone: tzShort(z), here: (loc.slice(0, 10) !== t[k].slice(0, 10) ? fmtDate(loc.slice(0, 10)) + " " : "") + hm(loc) }))}</div>`; }).join("") : "";
    return `<div class="w5b-tz"><div class="section-t">${esc(IT("tzTitle", "Time zone"))}</div><select class="ctl sm" data-act-change="w5b-tz" aria-label="${esc(IT("tzTitle", "Time zone"))}">${opts.join("")}</select>${lines}<p class="muted w5b-small">${esc(IT("tzHelp", "A fixed zone keeps the task at that clock time in that place (a call at 9:00 in New York); floating tasks stay at the same clock time wherever you are."))}</p></div>`;
  });
  ACT["w5b-tz"] = el => { const t = S.tasks[S.openId]; if (!t) return; const v = el.value && W5B.validTz(el.value) ? el.value : null; if (v) t.tz = v; else delete t.tz; saveTask(t); if (typeof remindersChanged === "function") remindersChanged(t); renderDrawer(); };
  ROW_META.push(t => {
    const z = taskTz(t); const d = t && t.due && t.due.length > 10 ? t.due : t && t.planned && t.planned.length > 10 ? t.planned : null; /* w6d: planned too */
    if (!z || !d || z === appZone()) return "";
    const loc = toHere(t, d);
    return `<span class="w5b-tzchip" title="${esc(IT("tzChip", "{time} in {zone}", { time: hm(d), zone: z }))}">🌐 ${esc(IT("tzHere", "{time} here", { time: (loc.slice(0, 10) !== d.slice(0, 10) ? fmtDate(loc.slice(0, 10)) + " " : "") + hm(loc) }))}</span>`;
  });

  /* ======================================================================
     4. Comments: reactions, @mentions, voice notes (Todoist 85)
     comment.reactions {emoji: ["you"]}, comment.mentions [names], comment.voice = attachment id (audio)
     ====================================================================== */
  const EMOJI = ["👍", "❤️", "🎉", "😄", "👀", "✅"];
  const people = () => { const s = new Set(); (S.settings.people || []).forEach(p => p && p.name && s.add(p.name)); everyTask().forEach(t => { if (t.assignee) s.add(String(t.assignee)); }); return [...s].filter(Boolean).sort((a, b) => a.localeCompare(b)); };
  W.people = people;
  const pend = { mention: null, voice: null };
  function mentionHTML(text, names) {
    let h = mdFallback(text); if (!names || !names.length) return h; // comments render as Markdown (Plane gap 6)
    names.slice().sort((a, b) => b.length - a.length).forEach(n => { const re = new RegExp("(^|[^\\w@&])@(" + esc(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?![\\w])", "gi"); h = h.replace(re, (m, a, b) => `${a}<span class="w5b-mention">@${b}</span>`); });
    return h;
  }
  wrapGlobal("saveTask", orig => function (t) {
    try {
      if (t && pend.mention && (t.comments || []).length) { const c = t.comments[t.comments.length - 1]; if (c && c.text === pend.mention.text && !c.mentions) { c.mentions = pend.mention.names; pend.mention = null; } }
      if (t && pend.voice && t.id === pend.voice.taskId) {
        const a = (t.attachments || []).find(x => !pend.voice.before.has(x.id) && /^audio\//.test(x.type || ""));
        if (a) { a.commentVoice = true; t.comments = (t.comments || []).concat([{ id: newId(), text: "", at: Date.now(), voice: a.id }]); pend.voice = null; }
      }
    } catch (e) {}
    return orig.apply(this, arguments);
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || !e.target || e.target.id !== "d-cmt") return;
    const text = e.target.value.trim(); if (!text) return;
    const names = W5B.mentionsIn(text, people()); pend.mention = { text, names };
  }, true);
  function decorateComments() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t) return;
    $all(".cmt", dr).forEach(el => {
      if (el.dataset.w5b) return; el.dataset.w5b = "1";
      const del = el.querySelector('[data-act="cmt-del"]'); const c = del && (t.comments || []).find(x => x.id === del.dataset.v); if (!c) return;
      const sp = [...el.children].find(x => x.tagName === "SPAN" && !x.classList.contains("when"));
      if (sp && c.text) sp.innerHTML = mentionHTML(c.text, c.mentions || W5B.mentionsIn(c.text, people()));
      if (c.voice) { const a = (t.attachments || []).find(x => x.id === c.voice); const src = a && (typeof attSrc === "function" ? attSrc(a) : ""); el.insertAdjacentHTML("beforeend", a ? `<div class="w5b-voice">${pxMicIcon()}<audio controls preload="none" src="${esc(src)}" aria-label="${esc(IT("voiceNote", "Voice note"))}"></audio></div>` : `<div class="muted w5b-small">${esc(IT("voiceGone", "The voice note's file was removed."))}</div>`); }
      const r = c.reactions || {}; const chips = Object.keys(r).filter(k => (r[k] || []).length).map(k => `<button type="button" class="chip btnchip w5b-react ${(r[k] || []).includes("you") ? "on" : ""}" data-act="w5b-react" data-id="${esc(c.id)}" data-v="${esc(k)}" aria-pressed="${(r[k] || []).includes("you")}" aria-label="${esc(IT("reactAria", "Reaction {emoji}", { emoji: k }))}">${esc(k)} ${(r[k] || []).length}</button>`).join("");
      el.insertAdjacentHTML("beforeend", `<div class="w5b-reacts">${chips}<button type="button" class="icon-btn sm w5b-react-add" data-act="w5b-react-pick" data-id="${esc(c.id)}" aria-label="${esc(IT("reactAdd", "Add a reaction"))}" title="${esc(IT("reactAdd", "Add a reaction"))}">☺+</button>${S.ui.w5bPick === c.id ? `<span class="w5b-emojis" role="group" aria-label="${esc(IT("reactAdd", "Add a reaction"))}">${EMOJI.map(x => `<button type="button" class="icon-btn sm" data-act="w5b-react" data-id="${esc(c.id)}" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</span>` : ""}</div>`);
    });
    const ta = $1("#d-cmt", dr);
    if (ta && !dr.querySelector(".w5b-cmt-tools")) {
      const rec = window.fdRecorder; const on = rec && rec.state() !== "idle" && pend.voice;
      ta.insertAdjacentHTML("afterend", `<div class="w5b-cmt-tools"><div class="w5b-msug" id="w5bMsug" role="listbox" hidden></div>${rec && rec.supported() ? `<button type="button" class="btn sm ${on ? "on" : ""}" data-act="w5b-cmt-voice" aria-pressed="${!!on}">${pxMicIcon()}${esc(on ? IT("voiceStop", "Stop and post voice note") : IT("voiceRec", "Voice note"))}</button>` : ""}<span class="muted w5b-small">${esc(IT("cmtHint", "Type @ to mention someone. Ctrl+Enter posts."))}</span></div>`);
    }
  }
  const pxMicIcon = () => (typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : "🎙");
  ACT["w5b-react-pick"] = (el, e, c) => { S.ui.w5bPick = S.ui.w5bPick === c.id ? null : c.id; renderDrawer(); };
  ACT["w5b-react"] = (el, e, c) => {
    const t = S.tasks[S.openId]; if (!t) return; const cm = (t.comments || []).find(x => x.id === c.id); if (!cm) return;
    const r = Object.assign({}, cm.reactions || {}); const l = (r[c.v] || []).slice(); const i = l.indexOf("you");
    if (i >= 0) l.splice(i, 1); else l.push("you"); if (l.length) r[c.v] = l; else delete r[c.v];
    cm.reactions = r; S.ui.w5bPick = null; saveTask(t); renderDrawer();
  };
  ACT["w5b-cmt-voice"] = () => {
    const rec = window.fdRecorder; const t = S.tasks[S.openId]; if (!rec || !t) return;
    if (rec.state() !== "idle") { rec.stop(); setTimeout(() => { if (S.openId === t.id) renderDrawer(); }, 300); return; }
    pend.voice = { taskId: t.id, before: new Set((t.attachments || []).map(a => a.id)) };
    Promise.resolve(rec.start({ kind: "task", id: t.id })).then(() => renderDrawer());
  };
  if (ACT["cmt-del"]) { const o = ACT["cmt-del"]; ACT["cmt-del"] = function (el, e, c) { const t = S.tasks[S.openId]; const cm = t && (t.comments || []).find(x => x.id === c.v); const r = o.apply(this, arguments); if (cm && cm.voice && S.tasks[t.id]) { const tt = S.tasks[t.id]; tt.attachments = (tt.attachments || []).filter(a => a.id !== cm.voice); saveTask(tt); renderDrawer(); } return r; }; }
  // @mention suggestions while typing in the comment box.
  document.addEventListener("input", e => {
    const ta = e.target; if (!ta || ta.id !== "d-cmt") return; const box = $1("#w5bMsug"); if (!box) return;
    const before = ta.value.slice(0, ta.selectionStart); const m = /(^|\s)@([^\s@]{0,30})$/.exec(before);
    if (!m) { box.hidden = true; return; }
    const q = m[2].toLowerCase(); const list = people().filter(n => n.toLowerCase().startsWith(q) || n.toLowerCase().includes(" " + q)).slice(0, 6);
    if (!list.length) { box.hidden = true; return; }
    box.innerHTML = list.map(n => `<button type="button" role="option" class="w5b-msug-o" data-act="w5b-mention" data-v="${esc(n)}">@${esc(n)}</button>`).join(""); box.hidden = false;
  });
  ACT["w5b-mention"] = el => {
    const ta = $1("#d-cmt"); if (!ta) return; const pos = ta.selectionStart; const before = ta.value.slice(0, pos).replace(/@([^\s@]{0,30})$/, "@" + el.dataset.v + " ");
    ta.value = before + ta.value.slice(pos); ta.focus(); ta.selectionStart = ta.selectionEnd = before.length; const box = $1("#w5bMsug"); if (box) box.hidden = true;
  };

  /* ======================================================================
     5. Plug-ins (OmniFocus 60): wider API and shared plug-ins (js/org-extra.js runs and checks them)
     Shared plug-ins live in settings.syncedPlugins [{id, name, code, hash, by, updatedAt}]; a device runs one only after
     someone allows it there; changed code needs a new approval.
     Red-team fix (WEB-01 / SUP-01, js/security/secrets-and-allowlists.js, test/redteam-client.smoke.js RTC-01): the approval is the SHA-256 of
     the exact code this device showed when the user allowed it (localStorage w5b-plg-ok-v2 {id: {sha, code, at}}), checked
     against the SHA-256 of the code about to run, computed here. The synced `hash` is never trusted (the sync server
     controls it). Approvals from before (w5b-plg-ok-v1, a 32-bit FNV hash that can be forged by collision) no longer
     count: those plug-ins stop until they are reviewed and allowed again, and Settings says why.
     ====================================================================== */
  const PLG_OK = "w5b-plg-ok-v1", PLG_OK2 = "w5b-plg-ok-v2";
  const okMap = () => { try { return JSON.parse(localStorage.getItem(PLG_OK) || "{}") || {}; } catch (e) { return {}; } }; // legacy (FNV): read only, to explain
  const okSave = m => { try { if (Object.keys(m).length) localStorage.setItem(PLG_OK, JSON.stringify(m)); else localStorage.removeItem(PLG_OK); } catch (e) {} };
  const ok2Map = () => { try { const m = JSON.parse(localStorage.getItem(PLG_OK2) || "{}") || {}; return m && typeof m === "object" ? m : {}; } catch (e) { return {}; } };
  const ok2Save = m => { try { localStorage.setItem(PLG_OK2, JSON.stringify(m)); } catch (e) {} };
  const shaMem = new Map(); // code → SHA-256 hex (computed on this device)
  const PLG_MAX_REVIEW = 200000;
  /** SHA-256 of plug-in code, from the cache; null while it is being computed (then the plug-ins are re-checked). */
  const shaOf = code => {
    code = String(code == null ? "" : code);
    if (shaMem.has(code)) return shaMem.get(code) || null;
    shaMem.set(code, ""); if (shaMem.size > 64) shaMem.delete(shaMem.keys().next().value);
    const H = window.TrellisSafe && TrellisSafe.sha256Hex;
    if (H) H(code).then(h => { if (!h) return; shaMem.set(code, h); plgSig = null; plgWatch(); refresh(); }, () => {});
    return null;
  };
  const shaNow = async code => { const H = window.TrellisSafe && TrellisSafe.sha256Hex; const h = H ? await H(String(code)) : ""; if (h) shaMem.set(String(code), h); return h; };
  const approvedHere = (p, ok2) => { const a = (ok2 || ok2Map())[p.id]; const h = shaOf(p.code); return !!(a && a.sha && h && a.sha === h); };
  const localPlugins = () => { try { return (JSON.parse(localStorage.getItem("trellis-plugins-v1") || "null") || { list: [] }).list || []; } catch (e) { return []; } };
  const shared = () => (Array.isArray(S.settings.syncedPlugins) ? S.settings.syncedPlugins : []).filter(p => p && p.id && !p.deleted && typeof p.code === "string");
  window.OXPLG_EXTRA = () => { if (W.sandbox) return []; const mine = new Set(localPlugins().map(p => p.id)); const ok2 = ok2Map(); return shared().filter(p => !mine.has(p.id) && approvedHere(p, ok2)).map(p => ({ id: p.id, name: p.name, code: p.code, on: true, shared: true })); };
  /** Line diff (LCS; large inputs fall back to "all removed / all added") → [[" "|"-"|"+", line]]. */
  function lineDiff(a, b) {
    const A = String(a || "").split("\n"), B = String(b || "").split("\n");
    if (A.length * B.length > 4e6) return A.map(x => ["-", x]).concat(B.map(x => ["+", x]));
    const n = A.length, m = B.length; const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { out.push([" ", A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(["-", A[i++]]); else out.push(["+", B[j++]]); }
    while (i < n) out.push(["-", A[i++]]); while (j < m) out.push(["+", B[j++]]);
    return out;
  }
  W.lineDiff = lineDiff; W.shaOf = shaOf;
  const RT = (k, fb, v) => (window.TrellisSafe && TrellisSafe.t ? TrellisSafe.t(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  /* a once-per-session note when approvals from before the SHA-256 check exist for plug-ins that are still shared */
  setTimeout(() => { try { const legacy = okMap(); const ok2 = ok2Map(); const stale = shared().filter(p => legacy[p.id] && !ok2[p.id]); if (stale.length && !W.plgLegacyToast && typeof toast === "function") { W.plgLegacyToast = true; toast(RT("plgReapprove", "Shared plug-ins now need one new approval on this device (a stronger code check). Settings → Integrations → Plug-in sharing: {names}", { names: stale.map(p => p.name).join(", ").slice(0, 120) })); } } catch (e) {} }, 2500);
  const BOOTX = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="x"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;t.projects.add=function(f){return c("projects.add",[f])};t.projects.update=function(id,f){return c("projects.update",[id,f])};t.projects.complete=function(id){return c("projects.complete",[id])};
t.tags={list:function(){return c("tags.list",[])},rename:function(a,b){return c("tags.rename",[a,b])}};
t.perspectives={list:function(){return c("perspectives.list",[])},add:function(f){return c("perspectives.add",[f])},open:function(id){return c("perspectives.open",[id])},tasks:function(id){return c("perspectives.tasks",[id])}};
t.ui={alert:function(a,b){return c("ui.alert",[a,b])},confirm:function(a,b){return c("ui.confirm",[a,b])},prompt:function(a,b,d){return c("ui.prompt",[a,b,d])},form:function(s){return c("ui.form",[s])}};})();`;
  window.OXPLG_BOOT = BOOTX;
  const ui = () => (S.ui.w5b = S.ui.w5b || {});
  const PSTAT = ["active", "waiting", "someday", "archived"];
  const colorOk = c => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c);
  const dlg = { cur: null, queue: [] };
  function showDialog(r, kind, spec) {
    return new Promise(res => { dlg.queue.push({ r, kind, spec, res }); if (!dlg.cur) nextDialog(); });
  }
  function nextDialog() {
    if (dlg.cur) return; const d = dlg.queue.shift(); if (!d) return; dlg.cur = d;
    const s = d.spec; const head = `<p class="muted w5b-small w5b-plg-from">${ic("lock")}${esc(IT("plgFrom", "From the plug-in “{name}”", { name: d.r.name }))}</p>`;
    let body = "";
    if (d.kind === "form") body = `<form class="stack" data-form="w5b-plg-form">${s.fields.map(f => { const id = "w5bf-" + f.key; const lab = `<span>${esc(f.label)}</span>`;
      if (f.type === "checkbox") return `<label class="switch"><input type="checkbox" name="${esc(f.key)}" ${f.value ? "checked" : ""}>${lab}</label>`;
      if (f.type === "select") return `<label class="lbl" for="${esc(id)}">${lab}<select class="ctl" id="${esc(id)}" name="${esc(f.key)}">${f.options.map(o => `<option value="${esc(o)}" ${o === f.value ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
      if (f.type === "textarea") return `<label class="lbl" for="${esc(id)}">${lab}<textarea class="ctl" id="${esc(id)}" name="${esc(f.key)}" rows="3">${esc(f.value || "")}</textarea></label>`;
      return `<label class="lbl" for="${esc(id)}">${lab}<input class="ctl" id="${esc(id)}" name="${esc(f.key)}" type="${f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}" value="${esc(f.value == null ? "" : f.value)}" ${f.required ? "required" : ""}></label>`; }).join("")}
      <div class="row-btns"><button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(s.submit || IT("ok", "OK"))}</button></div></form>`;
    else body = `${s.message ? `<p>${esc(s.message)}</p>` : ""}${d.kind === "prompt" ? `<form data-form="w5b-plg-form"><label class="lbl">${esc(s.label || "")}<input class="ctl" name="value" value="${esc(s.value || "")}"></label><div class="row-btns"><button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("ok", "OK"))}</button></div></form>`
      : `<div class="row-btns">${d.kind === "confirm" ? `<button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${esc(IT("cancel", "Cancel"))}</button>` : ""}<button type="button" class="btn primary" data-act="w5b-plg-dlg" data-v="ok">${esc(IT("ok", "OK"))}</button></div>`}`;
    openModal(`<div class="w5b-plg-dlg"><h2>${esc(s.title || d.r.name)}</h2>${head}${body}</div>`);
  }
  function endDialog(val) { const d = dlg.cur; if (!d) return; dlg.cur = null; if (typeof closeModal === "function") closeModal(); d.res(val); setTimeout(nextDialog, 0); }
  ACT["w5b-plg-dlg"] = el => { const d = dlg.cur; if (!d) return; endDialog(el.dataset.v === "ok" ? true : d.kind === "alert" ? true : d.kind === "confirm" ? false : null); };
  ACT["form:w5b-plg-form"] = f => {
    const d = dlg.cur; if (!d) return;
    if (d.kind === "prompt") return endDialog(String(f.value.value).slice(0, 2000));
    const out = {}; d.spec.fields.forEach(x => { const el = f.elements[x.key]; if (!el) return; out[x.key] = x.type === "checkbox" ? !!el.checked : x.type === "number" ? (el.value === "" ? null : +el.value) : String(el.value).slice(0, 5000); });
    endDialog(out);
  };
  const txt = (v, n) => String(v == null ? "" : v).slice(0, n);
  function formSpec(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.fields) || !s.fields.length) throw new Error("form needs fields");
    const fields = s.fields.slice(0, 12).map((f, i) => {
      const type = ["text", "textarea", "number", "date", "select", "checkbox"].includes(f && f.type) ? f.type : "text";
      const key = txt(f && f.key, 40).replace(/[^\w-]/g, "") || "f" + i;
      const o = { key, type, label: txt(f && f.label, 120) || key, value: f && f.value != null ? (type === "checkbox" ? !!f.value : txt(f.value, 2000)) : "", required: !!(f && f.required) };
      if (type === "select") { o.options = (Array.isArray(f.options) ? f.options : []).slice(0, 50).map(x => txt(x, 120)); if (!o.options.length) throw new Error("select needs options"); }
      return o;
    });
    return { title: txt(s.title, 120), submit: txt(s.submit, 40), fields };
  }
  const tagCounts = () => { const m = {}; all().forEach(t => (t.tags || []).forEach(x => { m[x] = (m[x] || 0) + 1; })); return m; };
  const API_X = {
    "projects.add": ([f], r) => { if (!f || typeof f.name !== "string" || !f.name.trim()) throw new Error("name is required"); if (++r.adds > 100) throw new Error("too many new items from one plug-in"); const fields = { name: f.name.trim().slice(0, 200), notes: txt(f.notes, 20000) }; if (colorOk(f.color)) fields.color = f.color; if (PSTAT.includes(f.status)) fields.status = f.status; const p = createProject(fields); return { id: p.id, name: p.name, status: p.status }; },
    "projects.update": ([id, f]) => { const p = S.projects[id]; if (!p || p.deletedAt) throw new Error("project not found"); f = f || {}; if (f.name !== undefined) { if (typeof f.name !== "string" || !f.name.trim()) throw new Error("name must be text"); p.name = f.name.trim().slice(0, 200); } if (f.notes !== undefined) p.notes = txt(f.notes, 20000); if (f.status !== undefined) { if (!PSTAT.includes(f.status)) throw new Error("unknown status"); p.status = f.status; } if (f.color !== undefined) { if (!colorOk(f.color)) throw new Error("color must be #rrggbb"); p.color = f.color; } if (f.reviewAt !== undefined) { if (f.reviewAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f.reviewAt)) throw new Error("reviewAt must be YYYY-MM-DD"); p.reviewAt = f.reviewAt; } saveProject(p); return { id: p.id, name: p.name, status: p.status }; },
    "projects.complete": ([id]) => { const p = S.projects[id]; if (!p || p.deletedAt) throw new Error("project not found"); completeProject(id); return { id, status: S.projects[id].status }; },
    "tags.list": () => { const c = tagCounts(); const hold = S.settings.tagHold || {}, drop = S.settings.tagDropped || {}; return allTags().map(x => ({ name: x, count: c[x] || 0, color: (S.settings.tagColors || {})[x] || null, onHold: !!hold[x], dropped: !!drop[x] })); },
    "tags.rename": ([a, b], r) => { const from = txt(a, 80).replace(/^#/, "").toLowerCase(), to = txt(b, 80).replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, "-"); if (!from || !to) throw new Error("both names are required"); let n = 0; all().filter(t => (t.tags || []).includes(from)).slice(0, 1000).forEach(t => { updateTask(t.id, { tags: [...new Set(t.tags.map(x => (x === from ? to : x)))] }, { by: "plug-in " + r.name }); n++; }); const tc = Object.assign({}, S.settings.tagColors || {}); if (tc[from]) { tc[to] = tc[to] || tc[from]; delete tc[from]; S.settings.tagColors = tc; saveSettings(); } return { renamed: n }; },
    "perspectives.list": () => (S.settings.filters || []).map(f => ({ id: f.id, name: f.name, query: f.query || "" })),
    "perspectives.add": ([f]) => { if (!f || !txt(f.name, 80).trim()) throw new Error("name is required"); const q = txt(f.query, 1000); try { compileFilter(q); } catch (e) { throw new Error("the query is not valid"); } const x = { id: newId(), name: txt(f.name, 80).trim(), query: q }; S.settings.filters = (S.settings.filters || []).concat([x]); saveSettings(); return x; },
    "perspectives.open": ([id]) => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); go("filter-" + f.id); return true; },
    "perspectives.tasks": ([id]) => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); const c = compileFilter(f.query || ""); return all().filter(c.test).slice(0, 500).map(t => OrgX.pluginTask(t, S.projects)); },
    "ui.alert": ([title, msg], r) => showDialog(r, "alert", { title: txt(title, 120), message: txt(msg, 2000) }),
    "ui.confirm": ([title, msg], r) => showDialog(r, "confirm", { title: txt(title, 120), message: txt(msg, 2000) }),
    "ui.prompt": ([title, label, def], r) => showDialog(r, "prompt", { title: txt(title, 120), label: txt(label, 200), value: txt(def, 2000) }),
    "ui.form": ([spec], r) => showDialog(r, "form", formSpec(spec)),
  };
  if (window.OrgPlugins && window.OrgPlugins.API) Object.assign(window.OrgPlugins.API, API_X);
  W.API_X = API_X;
  let plgSig = null;
  const plgWatch = () => { const sig = J(shared().map(p => [p.id, p.code])); /* rtc: the code itself, not the synced hash */ if (sig !== plgSig) { plgSig = sig; if (window.OrgPlugins && window.OrgPlugins.sync) try { window.OrgPlugins.sync(); } catch (e) {} } };
  ACT["w5b-plg-share"] = async el => {
    const p = localPlugins().find(x => x.id === el.dataset.v); if (!p) return;
    if (ui().plgShare !== p.id) { ui().plgShare = p.id; refresh(); return; }
    ui().plgShare = null;
    const h = await shaNow(p.code); if (!h) { toast(RT("plgNoCrypto", "This browser can't fingerprint plug-in code (Web Crypto is missing), so shared plug-ins are off here.")); return; }
    const list = shared().filter(x => x.id !== p.id).concat([{ id: p.id, name: p.name, code: p.code, hash: "sha256:" + h, by: META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : ""), updatedAt: Date.now() }]);
    S.settings.syncedPlugins = list; saveSettings(); refresh(); toast(IT("plgShared", "{name} is shared. Each of your devices asks before running it.", { name: p.name }));
  };
  ACT["w5b-plg-unshare"] = el => { S.settings.syncedPlugins = shared().filter(x => x.id !== el.dataset.v); saveSettings(); plgWatch(); refresh(); };
  /* The allow button carries the SHA-256 of the code shown next to it (data-sha): if sync replaced the code in between,
     the click is refused and the new code is shown instead. */
  ACT["w5b-plg-allow"] = async el => {
    const p = shared().find(x => x.id === el.dataset.v); if (!p) return;
    if (ui().plgAllow !== p.id) { ui().plgAllow = p.id; refresh(); return; }
    ui().plgAllow = null;
    const h = await shaNow(p.code);
    if (!h) { toast(RT("plgNoCrypto", "This browser can't fingerprint plug-in code (Web Crypto is missing), so shared plug-ins are off here.")); refresh(); return; }
    if (p.code.length > PLG_MAX_REVIEW || (el.dataset.sha && el.dataset.sha !== h)) { toast(RT("plgMoved", "The code of {name} changed while you were reading it. Review the new code.", { name: p.name })); refresh(); return; }
    const m = ok2Map(); m[p.id] = { sha: h, code: p.code.length <= PLG_MAX_REVIEW ? p.code : "", at: Date.now() }; ok2Save(m);
    const legacy = okMap(); if (p.id in legacy) { delete legacy[p.id]; okSave(legacy); }
    plgSig = null; plgWatch(); refresh(); toast(IT("plgAllowed", "{name} allowed on this device", { name: p.name }));
  };
  ACT["w5b-plg-block"] = el => { const m = ok2Map(); delete m[el.dataset.v]; ok2Save(m); const legacy = okMap(); delete legacy[el.dataset.v]; okSave(legacy); plgSig = null; plgWatch(); refresh(); };
  SETTINGS_SECTIONS.push({ id: "w5b-plg", title: () => IT("plgTitle", "Plug-in sharing and API"), html: () => {
    const mine = localPlugins(); const sh = shared(); const ok = okMap(); const ok2 = ok2Map(); const u = ui(); const mineIds = new Set(mine.map(p => p.id));
    const incoming = sh.filter(p => !mineIds.has(p.id));
    return `<p class="muted w5b-small">${esc(IT("plgShareHelp", "Share a plug-in to send its code to your other devices through sync. Nothing runs there until someone allows it on that device after reading the code, and changed code needs a new approval. Plug-ins still need “Allow plugins on this device”."))}</p>
      ${mine.length ? `<div class="stack w5b-plg-mine">${mine.map(p => { const s = sh.find(x => x.id === p.id); const hs = shaOf(p.code); const stale = s && (!hs || s.hash !== "sha256:" + hs || s.code !== p.code); return `<div class="hstack w5b-plg-row"><b>${esc(p.name)}</b><span class="sp"></span>${s ? `<span class="chip on">${esc(stale ? IT("plgStale", "shared (older copy)") : IT("plgIsShared", "shared"))}</span>${stale ? `<button type="button" class="btn sm" data-act="w5b-plg-share" data-v="${esc(p.id)}">${esc(u.plgShare === p.id ? IT("plgShareConfirm", "Confirm: send this code to my devices") : IT("plgUpdate", "Share the new code"))}</button>` : ""}<button type="button" class="btn sm" data-act="w5b-plg-unshare" data-v="${esc(p.id)}">${esc(IT("plgUnshare", "Stop sharing"))}</button>` : `<button type="button" class="btn sm ${u.plgShare === p.id ? "danger" : ""}" data-act="w5b-plg-share" data-v="${esc(p.id)}">${esc(u.plgShare === p.id ? IT("plgShareConfirm", "Confirm: send this code to my devices") : IT("plgShare", "Share with my devices"))}</button>`}</div>`; }).join("")}</div>` : ""}
      ${incoming.length ? `<div class="lbl">${esc(IT("plgIncoming", "Shared from your other devices"))}</div>${incoming.map(p => {
        const h = shaOf(p.code); const a = ok2[p.id]; const allowed = approvedHere(p, ok2); const changed = !!(a && h && a.sha !== h); const legacy = !a && !!ok[p.id]; const big = p.code.length > PLG_MAX_REVIEW;
        const why = !h ? `<p class="muted w5b-small rtc-plg-why">${esc(RT("plgChecking", "Checking the code…"))}</p>`
          : changed ? `<p class="px-msg err w5b-small rtc-plg-why" role="status" data-rtc-plg="changed">${esc(RT("plgChanged", "The code changed since you allowed it on this device, so it is stopped. Review what changed below."))}</p>`
          : legacy ? `<p class="px-msg w5b-small rtc-plg-why" role="status" data-rtc-plg="legacy">${esc(RT("plgLegacy", "Trellis now checks shared plug-ins with a stronger fingerprint (SHA-256). Your earlier approval doesn't count any more: review the code and allow it once more."))}</p>` : "";
        const diff = changed && a.code ? `<details open class="rtc-plg-diff"><summary>${esc(RT("plgDiff", "What changed"))}</summary><pre class="code w5b-code rtc-diff">${lineDiff(a.code, p.code).filter((d, i, all) => d[0] !== " " || (all[i - 1] && all[i - 1][0] !== " ") || (all[i + 1] && all[i + 1][0] !== " ")).slice(0, 400).map(d => `<span class="rtc-d${d[0] === "+" ? "a" : d[0] === "-" ? "r" : "c"}">${esc(d[0] + " " + d[1])}</span>`).join("\n")}</pre></details>` : "";
        const btn = allowed ? `<span class="chip on">${esc(IT("plgOk", "allowed here"))}</span><button type="button" class="btn sm" data-act="w5b-plg-block" data-v="${esc(p.id)}">${esc(IT("plgBlock", "Stop on this device"))}</button>`
          : `<button type="button" class="btn sm ${u.plgAllow === p.id ? "danger" : ""}" data-act="w5b-plg-allow" data-v="${esc(p.id)}" data-sha="${esc(h || "")}" ${!h || big ? "disabled" : ""}>${esc(u.plgAllow === p.id ? IT("plgAllowConfirm", "I read the code: allow it here") : changed || legacy ? IT("plgReallow", "Code changed: review and allow") : IT("plgAllow", "Review and allow"))}</button>`;
        return `<div class="w5b-plg-in card"><div class="hstack"><b>${esc(p.name)}</b><span class="muted w5b-small">${esc(IT("plgBy", "from {device}", { device: p.by || "?" }))}</span><span class="sp"></span>${btn}</div>${allowed ? "" : why}${diff}${u.plgAllow === p.id || !allowed ? `<details ${u.plgAllow === p.id ? "open" : ""}><summary>${esc(IT("plgCode", "Code ({size})", { size: fmtSize(p.code.length) }))}</summary>${big ? `<p class="px-msg err w5b-small">${esc(RT("plgTooBig", "This plug-in is too large to review here, so it can't be allowed."))}</p>` : ""}<pre class="code w5b-code">${esc(p.code.slice(0, PLG_MAX_REVIEW))}</pre>${h ? `<p class="muted w5b-small rtc-sha">SHA-256 <code class="mono">${esc(h)}</code></p>` : ""}</details>` : ""}</div>`; }).join("")}` : ""}
      <details class="w5b-small"><summary>${esc(IT("plgApiMore", "More plug-in API"))}</summary><pre class="code">trellis.projects.add({name, notes, color, status}) · trellis.projects.update(id, {name, notes, status, color, reviewAt}) · trellis.projects.complete(id)
trellis.tags.list() → [{name, count, color, onHold, dropped}] · trellis.tags.rename(from, to)
trellis.perspectives.list() · .add({name, query}) · .open(id) · .tasks(id)
await trellis.ui.alert(title, message) · await trellis.ui.confirm(title, message) → true/false
await trellis.ui.prompt(title, label, value) → text or null
await trellis.ui.form({title, submit, fields: [{key, label, type: text|textarea|number|date|select|checkbox, options, value, required}]}) → values or null</pre></details>`;
  } });

  /* ======================================================================
     6. Obsidian vault: watch and write completions back (Mindwtr 247). Chromium / installed app: File System Access API.
     Settings in localStorage w5b-obs-v1 {group, requiredTag, writeBack, vault}; the folder handle in IndexedDB.
     ====================================================================== */
  const OBS_KEY = "w5b-obs-v1";
  const obsCfg = () => { try { return Object.assign({ group: "note", requiredTag: "", writeBack: true }, JSON.parse(localStorage.getItem(OBS_KEY) || "null") || {}); } catch (e) { return { group: "note", requiredTag: "", writeBack: true }; } };
  const obsSave = c => { try { localStorage.setItem(OBS_KEY, JSON.stringify(c)); } catch (e) {} };
  const fsOK = () => typeof window.showDirectoryPicker === "function";
  const O = W.obs = { handle: null, perm: "none", sigs: null, paths: null, timer: null, busy: false, last: 0, scans: 0, writes: 0, files: 0, observer: null };
  const kv = (mode, fn) => new Promise((res, rej) => { try { const rq = indexedDB.open("w5b-obs", 1); rq.onupgradeneeded = () => rq.result.createObjectStore("kv"); rq.onsuccess = () => { const tx = rq.result.transaction("kv", mode); const r = fn(tx.objectStore("kv")); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  async function permOf(h, ask) { try { const o = { mode: obsCfg().writeBack ? "readwrite" : "read" }; let p = h.queryPermission ? await h.queryPermission(o) : "granted"; if (p !== "granted" && ask && h.requestPermission) p = await h.requestPermission(o); return p; } catch (e) { return "denied"; } }
  async function walk(dir, prefix, out, depth) {
    for await (const [name, h] of dir.entries()) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const path = prefix ? prefix + "/" + name : name;
      if (h.kind === "directory") { if (depth < 12) await walk(h, path, out, depth + 1); }
      else if (/\.md$/i.test(name)) { const f = await h.getFile(); if (f.size <= 2e6) out.push({ path, handle: h, file: f, sig: f.lastModified + ":" + f.size }); }
    }
    return out;
  }
  async function obsScan(force) {
    if (!O.handle || O.busy || W.sandbox) return null; if (O.perm !== "granted") return null;
    O.busy = true;
    try {
      const files = await walk(O.handle, "", [], 0); O.files = files.length; const cfg = obsCfg(); const vault = O.handle.name || cfg.vault || "Vault";
      const prev = O.sigs || {}; const now = {}; files.forEach(f => { now[f.path] = f.sig; });
      const changed = files.filter(f => force || prev[f.path] !== f.sig);
      const gone = O.sigs ? Object.keys(prev).filter(p => !(p in now)) : [];
      O.sigs = now; O.last = Date.now(); O.scans++;
      let res = { created: 0, updated: 0, removed: 0 };
      if (changed.length && typeof IOX !== "undefined" && window.IOXUI && window.IOXUI.applyPlan) {
        const texts = []; for (const f of changed) texts.push({ path: f.path, name: f.path.split("/").pop(), text: await f.file.text() });
        const plan = IOX.obsidian(texts, { vault, group: cfg.group, requiredTag: cfg.requiredTag, now: new Date(), keepTags: true }); /* w6d: tags stay in titles (Mindwtr) */
        if (!plan.error) { const rec = window.IOXUI.applyPlan(plan, { update: true, src: "Obsidian", batch: "obs-watch" }); res.created = rec.tasks.length; res.updated = rec.updated.length; rec.tasks.forEach(id => { const t = S.tasks[id]; if (t) { t.obsVault = vault; saveTask(t); } }); }
      }
      if (gone.length) everyTask().filter(t => !t.deletedAt && t.ext && t.ext.system === "obsidian" && t.obsVault === vault && (typeof TrellisSpaces !== "object" || TrellisSpaces.ownRec(t)) && gone.includes(String(t.ext.id).split("#")[0])).forEach(t => { trashTask(t.id, { silent: true }); res.removed++; });
      O.lastRes = res; if (route().startsWith("settings")) refresh();
      return res;
    } catch (e) { O.err = String((e && e.message) || e); return null; } finally { O.busy = false; }
  }
  function obsStart() {
    clearInterval(O.timer); O.timer = null; try { if (O.observer) O.observer.disconnect(); } catch (e) {} O.observer = null;
    if (!O.handle || O.perm !== "granted") return;
    if (typeof window.FileSystemObserver === "function") { try { O.observer = new window.FileSystemObserver(() => { clearTimeout(O.deb); O.deb = setTimeout(() => obsScan(false), 800); }); const pr = O.observer.observe(O.handle, { recursive: true }); if (pr && pr.catch) pr.catch(() => { try { O.observer.disconnect(); } catch (x) {} O.observer = null; }); } catch (e) { O.observer = null; } }
    O.timer = setInterval(() => { if (!document.hidden) obsScan(false); }, O.observer ? 60000 : 5000);
  }
  async function obsConnect(h, ask) {
    O.handle = h; O.sigs = null; O.perm = await permOf(h, ask);
    const c = obsCfg(); c.vault = h.name; obsSave(c);
    if (O.perm === "granted") { await obsScan(true); obsStart(); }
    refresh(); return O.perm;
  }
  W.obsConnect = obsConnect; W.obsScan = obsScan;
  ACT["w5b-obs-pick"] = async () => {
    if (!fsOK()) return;
    let h; try { h = await window.showDirectoryPicker({ id: "trellis-obsidian", mode: obsCfg().writeBack ? "readwrite" : "read" }); } catch (e) { return; }
    try { await kv("readwrite", s => s.put(h, "handle")); } catch (e) {}
    await obsConnect(h, true); toast(IT("obsOn", "Watching {name}. Changes in the vault show up here.", { name: h.name }));
  };
  ACT["w5b-obs-again"] = async () => { if (O.handle) await obsConnect(O.handle, true); };
  ACT["w5b-obs-scan"] = async () => { const r = await obsScan(true); if (r) toast(IT("obsScanned", "Vault scanned: {created} new, {updated} updated, {removed} removed", r)); };
  ACT["w5b-obs-off"] = async () => { clearInterval(O.timer); O.handle = null; O.sigs = null; O.perm = "none"; try { await kv("readwrite", s => s.delete("handle")); } catch (e) {} refresh(); };
  ACT["w5b-obs-opt"] = el => { const c = obsCfg(); c[el.dataset.k] = el.type === "checkbox" ? !!el.checked : el.value.trim(); obsSave(c); if (el.dataset.k !== "writeBack" && O.handle) obsScan(true); };
  if (fsOK()) kv("readonly", s => s.get("handle")).then(async h => { if (h && !O.handle) { O.handle = h; O.perm = await permOf(h, false); if (O.perm === "granted") { await obsScan(false); obsStart(); } } }).catch(() => {});
  async function fileAt(path) { let dir = O.handle; const segs = path.split("/"); for (const s of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(s); return dir.getFileHandle(segs[segs.length - 1]); }
  async function writeBack(t, done) {
    const cfg = obsCfg(); if (!cfg.writeBack || !O.handle || O.perm !== "granted" || W.sandbox || !t || !t.ext || t.ext.system !== "obsidian") return null;
    if (t.obsVault && O.handle.name && t.obsVault !== O.handle.name) return null;
    const id = String(t.ext.id); const path = id.split("#")[0];
    try {
      const fh = await fileAt(path); const text = await (await fh.getFile()).text();
      const tn = !id.includes("#");
      const lm = /\(line (\d+)\)/.exec(t.notes || "");
      const r = tn ? W5B.setTaskNoteStatus(text, done, today()) : W5B.toggleCheckbox(text, { line: lm ? +lm[1] : 0, title: t.title }, done);
      if (r.error) { toast(IT("obsWbFail", "Couldn't update “{title}” in {file}: the line wasn't found exactly once. Nothing was changed.", { title: t.title.slice(0, 40), file: path })); return r; }
      if (r.unchanged) return r;
      const w = await fh.createWritable(); await w.write(r.text); await w.close(); O.writes++;
      const f2 = await fh.getFile(); if (O.sigs) O.sigs[path] = f2.lastModified + ":" + f2.size;
      return r;
    } catch (e) { toast(IT("obsWbErr", "Couldn't write to the vault: {msg}", { msg: String((e && e.message) || e).slice(0, 120) })); return { error: "io" }; }
  }
  W.writeBack = writeBack;
  COMPLETE_HOOKS.push(t => { if (t && t.ext && t.ext.system === "obsidian") W.lastWb = writeBack(t, true); });
  wrapGlobal("reopenTask", orig => function (id) { const r = orig.apply(this, arguments); const t = S.tasks[id]; if (t && t.ext && t.ext.system === "obsidian") W.lastWb = writeBack(t, false); return r; });
  SETTINGS_SECTIONS.push({ id: "w5b-obs", title: () => IT("obsTitle", "Obsidian vault (watch and write back)"), html: () => {
    const c = obsCfg();
    if (!fsOK()) return `<p class="muted w5b-small">${esc(IT("obsNoFs", "Watching a vault needs a browser that can open folders (Chrome or Edge, or the installed Trellis app built on them). Here, use Settings → Data → Import → Obsidian to import the vault again when it changes."))}</p><button type="button" class="btn" disabled>${esc(IT("obsPick", "Choose vault folder…"))}</button>`;
    const st = !O.handle ? IT("obsNone", "No vault connected.") : O.perm !== "granted" ? IT("obsPerm", "Trellis needs your permission again to read {name}.", { name: O.handle.name }) : IT("obsState", "Watching {name}: {files} notes, last checked {when}.", { name: O.handle.name, files: O.files, when: O.last ? new Date(O.last).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "—" });
    return `<p class="muted w5b-small">${esc(IT("obsHelp", "Connect your Obsidian vault folder: Trellis imports its checkboxes and TaskNotes files, re-reads notes that change (deleted notes remove their tasks), and when you complete or reopen one of those tasks here it changes only that checkbox (or the TaskNotes status) in the note. If the line can't be found exactly once, nothing is written."))}</p>
      <p class="w5b-small" role="status">${esc(st)}${O.lastRes ? " " + esc(IT("obsLast", "Last change: {created} new, {updated} updated, {removed} removed.", O.lastRes)) : ""}</p>
      <div class="fl-grid"><label>${esc(IT("obsGroup", "Put tasks in"))}<select class="ctl" data-act-change="w5b-obs-opt" data-k="group">${[["note", IT("obsGNote", "A project per note")], ["folder", IT("obsGFolder", "A project per folder")], ["inbox", IT("obsGInbox", "The Inbox")]].map(([v, l]) => `<option value="${v}" ${c.group === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label>${esc(IT("obsReq", "Only checkboxes tagged"))}<input class="ctl" data-act-change="w5b-obs-opt" data-k="requiredTag" value="${esc(c.requiredTag || "")}" placeholder="#task"></label></div>
      <label class="switch"><input type="checkbox" data-act-change="w5b-obs-opt" data-k="writeBack" ${c.writeBack ? "checked" : ""}><span>${esc(IT("obsWb", "Write completions back to the vault"))}</span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="w5b-obs-pick">${esc(O.handle ? IT("obsRepick", "Choose another folder…") : IT("obsPick", "Choose vault folder…"))}</button>${O.handle && O.perm !== "granted" ? `<button type="button" class="btn primary" data-act="w5b-obs-again">${esc(IT("obsAllow", "Allow access"))}</button>` : ""}${O.handle && O.perm === "granted" ? `<button type="button" class="btn sm" data-act="w5b-obs-scan">${esc(IT("obsRescan", "Rescan vault"))}</button>` : ""}${O.handle ? `<button type="button" class="btn sm" data-act="w5b-obs-off">${esc(IT("obsOff", "Disconnect"))}</button>` : ""}</div>`;
  } });

  /* ======================================================================
     7. Rich editor: tables and images (hooks used by js/ui-extra.js), and list background photos that sync
     ====================================================================== */
  const attOf = id => { const t = S.tasks[S.openId]; let a = t && (t.attachments || []).find(x => x.id === id); if (!a) { for (const x of everyTask()) { a = (x.attachments || []).find(y => y.id === id); if (a) break; } } if (!a && window.AFP && AFP.pages) { for (const p of AFP.pages({ all: true })) { a = (p.attachments || []).find(y => y.id === id); if (a) break; } } return a || null; }; // pages too: large files of an imported vault (w12n)
  const attData = id => { const a = attOf(id); return a ? (typeof attSrc === "function" ? attSrc(a) : a.data || "") : ""; };
  let rtRange = null;
  function rtCmd(v, ed) {
    if (v === "table") {
      const sel = getSelection(); let n = sel && sel.anchorNode; while (n && n !== ed && n.nodeName !== "TABLE") n = n.parentNode;
      if (n && n.nodeName === "TABLE") { const last = n.rows[n.rows.length - 1]; const row = last.cloneNode(true); [...row.cells].forEach(c => { c.innerHTML = "<br>"; }); (n.tBodies[0] || n).appendChild(row); }
      else document.execCommand("insertHTML", false, `<table class="ux-table"><thead><tr><th>${esc(IT("col", "Column {n}", { n: 1 }))}</th><th>${esc(IT("col", "Column {n}", { n: 2 }))}</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>`);
      if (window.UX && UX.saveRich) UX.saveRich(ed); return;
    }
    if (v === "image") {
      const s = getSelection(); rtRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
      ui().imgPick = !ui().imgPick; renderPicker();
    }
  }
  function renderPicker() {
    const bar = $1("#drawer .ux-rt-bar"); if (!bar) return; let box = $1("#drawer .w5b-imgpick");
    if (!ui().imgPick) { if (box) box.remove(); return; }
    const t = S.tasks[S.openId]; const imgs = (t && t.attachments || []).filter(a => /^image\//.test(a.type || ""));
    const html = `<div class="w5b-imgpick" role="group" aria-label="${esc(IT("imgPick", "Insert an image"))}">${imgs.map(a => `<button type="button" class="w5b-imgo" data-act="w5b-rt-img" data-v="${esc(a.id)}" title="${esc(a.name)}"><img src="${esc(typeof attSrc === "function" ? attSrc(a) : a.data || "")}" alt="${esc(a.name)}"></button>`).join("") || `<span class="muted w5b-small">${esc(IT("imgNone", "No images attached yet."))}</span>`}<label class="btn sm">${esc(IT("imgUpload", "Attach an image…"))}<input type="file" accept="image/*" hidden data-act-change="w5b-rt-up"></label></div>`;
    if (box) box.outerHTML = html; else bar.insertAdjacentHTML("afterend", html);
  }
  function insertImg(a) {
    const ed = $1("#ux-rich"); if (!ed || !a) return; ed.focus(); const s = getSelection(); if (rtRange) { s.removeAllRanges(); s.addRange(rtRange); }
    document.execCommand("insertHTML", false, `<img src="${esc(typeof attSrc === "function" ? attSrc(a) : a.data || "")}" alt="${esc(String(a.name || "").replace(/[[\]]/g, ""))}" data-att="${esc(a.id)}">&#8203;`);
    ui().imgPick = false; renderPicker(); if (window.UX && UX.saveRich) UX.saveRich(ed);
  }
  ACT["w5b-rt-img"] = (el, e, c) => insertImg(attOf(c.v));
  /** Wave 6: a saved range is live and collapses when the drawer re-renders during an upload, so keep its position as
   *  child-index paths from the editor root and rebuild it in the new editor (same innerHTML). */
  function snapRange(r) {
    if (!r) return null; const isEd = n => n && n.id === "ux-rich";
    const path = n => { const p = []; while (n && !isEd(n)) { const par = n.parentNode; if (!par) return null; p.unshift([...par.childNodes].indexOf(n)); n = par; } return isEd(n) ? p : null; };
    const sp = path(r.startContainer), ep = path(r.endContainer); return sp && ep ? { sp, so: r.startOffset, ep, eo: r.endOffset } : null;
  }
  function restoreRange(snap, to) {
    if (!snap || !to) return null; const walk = p => { let n = to; for (const i of p) { n = n && n.childNodes[i]; } return n || null; };
    try {
      const s = walk(snap.sp), e = walk(snap.ep); if (!s || !e) return null; const len = n => (n.nodeType === 3 ? n.length : n.childNodes.length);
      const nr = document.createRange(); nr.setStart(s, Math.min(snap.so, len(s))); nr.setEnd(e, Math.min(snap.eo, len(e))); return nr;
    } catch (e) { return null; }
  }
  ACT["w5b-rt-up"] = async el => {
    const t = S.tasks[S.openId]; const f = el.files && el.files[0]; if (!t || !f) return; const before = new Set((t.attachments || []).map(a => a.id));
    const keep = rtRange; const snap = snapRange(rtRange); const ed0 = $1("#ux-rich"); const html0 = ed0 ? ed0.innerHTML : null;
    await uploadFiles(t, [f]);
    const a = (S.tasks[t.id].attachments || []).find(x => !before.has(x.id)); if (!a) return;
    rtRange = keep; const ed = $1("#ux-rich"); if (ed && html0 != null && ed !== ed0) { ed.innerHTML = html0; rtRange = restoreRange(snap, ed); } // wave 6: keep the cursor position across the re-render
    insertImg(a);
  };
  document.addEventListener("keydown", e => {
    if (e.key !== "Tab" || !e.target || e.target.id !== "ux-rich") return;
    const s = getSelection(); let n = s && s.anchorNode; while (n && n !== e.target && !/^(TD|TH)$/.test(n.nodeName)) n = n.parentNode;
    if (!n || n === e.target) return; e.preventDefault();
    const cellsL = [...n.closest("table").querySelectorAll("th,td")]; const nx = cellsL[cellsL.indexOf(n) + (e.shiftKey ? -1 : 1)];
    if (nx) { const r = document.createRange(); r.selectNodeContents(nx); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  }, true);
  window.W5BRich = { cmd: rtCmd, attData, splitTables: W5B.splitTables, tableToMd: W5B.tableToMd };
  // Markdown preview: attachment: images resolve to the attached file.
  wrapGlobal("notesMarkdownHTML", orig => function (src) { if (typeof src === "string" && src.includes("](attachment:")) src = src.replace(/\]\(attachment:([A-Za-z0-9_-]+)\)/g, (m, id) => { const d = attData(id); return d ? "](" + d + ")" : m; }); return orig.call(this, src); });

  /* Background photos that sync (VK-P06): uploaded photos are re-encoded small (≤ 1600 px, ≤ 400 KB JPEG) and kept in
     settings.bgPhotos [{id, name, type, size, data, addedAt, updatedAt}] (synced; at most 6 photos, 1.6 MB in all), so a
     list or project background shows on every device. Bigger photos stay on this device as before. */
  const BG_MAX = 400 * 1024, BG_TOTAL = 1.6 * 1024 * 1024, BG_COUNT = 6;
  const bgList = () => (Array.isArray(S.settings.bgPhotos) ? S.settings.bgPhotos : []).filter(p => p && p.id && p.data);
  const bgSyncOn = () => (typeof lpGet === "function" ? lpGet("w5bBgSync", true) !== false : true);
  async function encodeSmall(blob) {
    if (typeof createImageBitmap !== "function") return null;
    const bm = await createImageBitmap(blob);
    for (const [px, q] of [[1600, 0.82], [1600, 0.7], [1280, 0.7], [1024, 0.65], [800, 0.6]]) {
      const k = Math.min(1, px / Math.max(bm.width, bm.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", q); const size = Math.round((url.length - 23) * 0.75);
      if (size <= BG_MAX) return { data: url, size };
    }
    return null;
  }
  async function bgShare(id) {
    const UXo = window.UX; if (!UXo || !UXo.imgs) return false; const m = (UXo.imgMeta || []).find(x => x.id === id); const url = UXo.imgs.get(id); if (!m || !url) return false;
    if (bgList().some(p => p.id === id)) return true;
    try {
      const blob = await (await fetch(url)).blob(); const enc = await encodeSmall(blob);
      if (!enc) { toast(IT("bgBig", "This photo stays on this device: it can't be made small enough to sync.")); return false; }
      const list = bgList(); const total = list.reduce((n, p) => n + (p.size || 0), 0) + enc.size;
      if (list.length >= BG_COUNT || total > BG_TOTAL) { toast(IT("bgFull", "This photo stays on this device: synced photos are full (6 photos, 1.6 MB). Delete one in Settings → Appearance.")); return false; }
      S.settings.bgPhotos = list.concat([{ id, name: m.name || "photo", type: "image/jpeg", size: enc.size, data: enc.data, addedAt: m.addedAt || Date.now(), updatedAt: Date.now() }]); saveSettings();
      W.bgShared = (W.bgShared || 0) + 1; return true;
    } catch (e) { return false; }
  }
  W.bgShare = bgShare;
  let bgSig = null;
  function bgAdopt() {
    const UXo = window.UX; if (!UXo || !UXo.imgs) return; const list = bgList(); const sig = J(list.map(p => [p.id, p.updatedAt]));
    if (sig === bgSig) return; bgSig = sig; let changed = false;
    list.forEach(p => { if (!UXo.imgs.has(p.id)) { UXo.imgs.set(p.id, p.data); UXo.imgMeta = (UXo.imgMeta || []).filter(x => x.id !== p.id).concat([{ id: p.id, name: p.name, size: p.size, addedAt: p.addedAt, synced: true }]); changed = true; } });
    if (changed && UXo.applyTheme) UXo.applyTheme();
  }
  if (window.UX && window.UX.ready) window.UX.ready.then(() => bgAdopt());
  const bgNote = () => { const s = $1("#modalWrap .ux-theme-modal .sub"); if (s) s.textContent = bgSyncOn() ? IT("bgSub", "The choice syncs with your lists. Uploaded photos sync too, made smaller (up to 400 KB); a photo that can't be made that small stays on this device.") : IT("bgSubOff", "The choice syncs with your lists. Photos you upload stay on this device (photo sync is off in Settings → Appearance)."); };
  ["ux-theme", "ux-bg-set"].forEach(k => { if (ACT[k]) { const o = ACT[k]; ACT[k] = function () { const r = o.apply(this, arguments); bgNote(); return r; }; } });
  if (ACT["ux-bg-upload"]) { const o = ACT["ux-bg-upload"]; ACT["ux-bg-upload"] = async function () { const before = new Set(((window.UX || {}).imgMeta || []).map(m => m.id)); const r = await o.apply(this, arguments); const add = ((window.UX || {}).imgMeta || []).find(m => !before.has(m.id)); if (add && bgSyncOn()) { await bgShare(add.id); bgSig = null; } bgNote(); return r; }; }
  if (ACT["ux-img-del"]) { const o = ACT["ux-img-del"]; ACT["ux-img-del"] = function (el) { const confirming = !!(el && el.dataset.confirm); const r = o.apply(this, arguments); if (confirming && bgList().some(p => p.id === el.dataset.v)) { S.settings.bgPhotos = bgList().filter(p => p.id !== el.dataset.v); saveSettings(); bgSig = null; } return r; }; }
  ACT["w5b-bg-sync"] = el => { if (typeof lpSet === "function") lpSet("w5bBgSync", !!el.checked); refresh(); };
  ACT["w5b-bg-share"] = async el => { if (await bgShare(el.dataset.v)) { bgSig = null; refresh(); } };
  SETTINGS_SECTIONS.push({ id: "w5b-bg", title: () => IT("bgTitle", "Background photo sync"), html: () => {
    const UXo = window.UX || {}; const synced = new Set(bgList().map(p => p.id)); const local = (UXo.imgMeta || []).filter(m => !synced.has(m.id));
    const used = bgList().reduce((n, p) => n + (p.size || 0), 0);
    return `<label class="switch"><input type="checkbox" data-act-change="w5b-bg-sync" ${bgSyncOn() ? "checked" : ""}><span>${esc(IT("bgSyncLbl", "Sync photos I upload as backgrounds"))}<div class="sub">${esc(IT("bgSyncSub", "Photos are made smaller (up to 400 KB each, 6 photos and 1.6 MB in all) and travel with your settings, so backgrounds show on your other devices."))}</div></span></label>
      <p class="muted w5b-small">${esc(IT("bgUsed", "Synced: {n} photos, {size}.", { n: synced.size, size: fmtSize(used) }))}</p>
      ${local.length ? `<div class="stack">${local.map(m => `<div class="hstack"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</span><span class="muted w5b-small">${esc(IT("bgLocal", "this device only"))}</span><button type="button" class="btn sm" data-act="w5b-bg-share" data-v="${esc(m.id)}">${esc(IT("bgShare", "Sync this photo"))}</button></div>`).join("")}</div>` : ""}`;
  } });

  /* ======================================================================
     8. Project bookmarks: files and commands (desktop app), Gitea / Redmine sources, worklog upload (SP-A08, SP-D07)
     bookmark {id, title, kind: "file"|"command", target}: the desktop app opens / runs it only after this device
     confirmed that exact bookmark (localStorage w5b-bm-ok-v1 {id: hash of kind+target}) and the native dialog the
     desktop shell shows each time. Other builds show these bookmarks disabled, with the reason.
     ====================================================================== */
  const BM_OK = "w5b-bm-ok-v1";
  const bmOk = () => { try { return JSON.parse(localStorage.getItem(BM_OK) || "{}") || {}; } catch (e) { return {}; } };
  const bmHash = async b => { const H = window.TrellisSafe && TrellisSafe.sha256Hex; const h = H ? await H(b.kind + "\n" + b.target) : ""; return h ? "sha256:" + h : null; }; // rtc (WEB-01): SHA-256, not the forgeable 32-bit FNV; older FNV confirmations ask once more
  window.w5bBookmarkHTML = (p, b) => {
    const icon = b.kind === "command" ? "⌘" : "📄"; const can = tauri();
    const tip = can ? (b.kind === "command" ? IT("bmRunTip", "Run: {cmd}", { cmd: b.target }) : IT("bmOpenTip", "Open: {path}", { path: b.target })) : IT("bmWebTip", "Files and commands open only in the Trellis desktop app.");
    return `<button type="button" class="w5b-bm ${can ? "" : "w5b-bm-off"}" data-act="w5b-bm-run" data-id="${esc(p.id)}" data-v="${esc(b.id)}" title="${esc(tip)}" aria-label="${esc(b.title + " — " + tip)}" ${can ? "" : 'aria-disabled="true"'}>${icon} ${esc(b.title)}</button>`;
  };
  ACT["w5b-bm-run"] = async el => {
    const p = S.projects[el.dataset.id]; const b = p && (p.bookmarks || []).find(x => x.id === el.dataset.v); if (!b) return;
    if (!tauri()) { toast(IT("bmWeb", "“{name}” is a {kind} bookmark. Files and commands open only in the Trellis desktop app; a web page can't reach them.", { name: b.title, kind: b.kind === "command" ? IT("bmKCmd", "command") : IT("bmKFile", "file") })); return; }
    const bh = await bmHash(b); if (bh && bmOk()[b.id] === bh) return runBookmark(b);
    openModal(`<h2>${esc(b.kind === "command" ? IT("bmAskRun", "Run this command?") : IT("bmAskOpen", "Open this file?"))}</h2><p class="sub">${esc(IT("bmAskSub", "This bookmark may have been added on another device. Trellis runs it only if you confirm the exact target below, and asks again if it changes."))}</p><pre class="code w5b-code">${esc(b.target)}</pre><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w5b-bm-confirm" data-id="${esc(p.id)}" data-v="${esc(b.id)}">${esc(b.kind === "command" ? IT("bmRun", "Run") : IT("bmOpen", "Open"))}</button></div>`);
  };
  ACT["w5b-bm-confirm"] = async el => { const p = S.projects[el.dataset.id]; const b = p && (p.bookmarks || []).find(x => x.id === el.dataset.v); if (!b) return; const m = bmOk(); const bh = await bmHash(b); if (bh) m[b.id] = bh; try { localStorage.setItem(BM_OK, JSON.stringify(m)); } catch (e) {} closeModal(); runBookmark(b); };
  async function runBookmark(b) {
    try {
      const inv = (c, a) => window.__TAURI__.core.invoke(c, a);
      const ok = b.kind === "command" ? (() => { const parts = W5B.splitCommand(b.target); return inv("bookmark_run", { program: parts[0], args: parts.slice(1) }); })() : inv("bookmark_open_path", { path: b.target });
      const r = await ok; if (r === false) return; W.bmRuns = (W.bmRuns || 0) + 1;
    } catch (e) { toast(IT("bmFail", "Couldn't open the bookmark: {msg}", { msg: String((e && e.message) || e).slice(0, 160) })); }
  }
  ACT["form:w5b-bm-add"] = f => {
    const p = S.projects[f.dataset.id]; const target = f.target.value.trim(); const kind = f.kind.value === "command" ? "command" : "file"; if (!p || !target) return;
    if (kind === "file" && !/^(\/|[A-Za-z]:[\\/]|\\\\|~\/)/.test(target)) { toast(IT("bmPath", "Use a full path, like /Users/me/Plan.pdf or C:\\Docs\\Plan.pdf")); return; }
    const title = f.title.value.trim() || (kind === "file" ? target.split(/[\\/]/).pop() : W5B.splitCommand(target)[0]) || target;
    p.bookmarks = (p.bookmarks || []).concat([{ id: newId(), title: title.slice(0, 120), kind, target: target.slice(0, 2000) }]); saveProject(p); f.reset();
    { const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur(); } renderBody(); // wave 6: show the new bookmark right away
  };
  AFTER.push(() => {
    const form = $1("#viewBody form.ox-bmform"); if (!form || $1("#viewBody .w5b-bmform")) return;
    const pid = form.dataset.id; const can = tauri();
    form.insertAdjacentHTML("afterend", `<form class="fl-inline w5b-bmform" data-form="w5b-bm-add" data-id="${esc(pid)}" autocomplete="off"><select class="ctl sm" name="kind" aria-label="${esc(IT("bmKind", "Bookmark type"))}" ${can ? "" : "disabled"}><option value="file">${esc(IT("bmFile", "File or folder"))}</option><option value="command">${esc(IT("bmCmd", "Command"))}</option></select><input class="ctl sm" name="target" placeholder="${esc(IT("bmTargetPh", "/path/to/file · or a command"))}" aria-label="${esc(IT("bmTarget", "Path or command"))}" ${can ? "" : "disabled"}><input class="ctl sm" name="title" placeholder="${esc(IT("bmTitlePh", "Title (optional)"))}" aria-label="${esc(IT("bmTitleL", "Bookmark title"))}" ${can ? "" : "disabled"}><button class="btn sm" ${can ? "" : "disabled"}>${esc(IT("bmAddFile", "Add file or command"))}</button>${can ? "" : `<span class="muted w5b-small">${esc(IT("bmWebOnly", "Files and commands work in the desktop app only."))}</span>`}</form>`);
  });

  /* Gitea and Redmine issue sources: same contract as GitHub / GitLab in js/integrations-extra.js (GX.SOURCES). */
  if (typeof GX !== "undefined" && GX.SOURCES && GX.http) {
    const base = p => String(p.baseUrl || "").replace(/\/+$/, "");
    const gtH = tok => ({ Accept: "application/json", Authorization: "token " + tok });
    const rmH = tok => ({ Accept: "application/json", "X-Redmine-API-Key": tok });
    const json = (h, extra) => Object.assign({ "Content-Type": "application/json" }, h, extra || {});
    GX.SOURCES.gitea = {
      label: "Gitea issues", system: "gitea", needsToken: true, needsBase: true,
      async fetch(p, o) { if (!base(p)) throw { code: "tool_error", message: "Enter the Gitea address" }; const out = []; for (let page = 1; page <= 10; page++) { const r = await GX.http(o.fetch, `${base(p)}/api/v1/repos/issues/search?type=issues&assigned=true&state=all&limit=50&page=${page}`, { headers: gtH(p.token) }); const l = Array.isArray(r.json) ? r.json : []; out.push(...l); if (l.length < 50) break; } return W5B.normalizeGitea(out); },
      async close(p, item, o) { await GX.http(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: json(gtH(p.token)), body: JSON.stringify({ state: "closed" }) }); },
      async reopen(p, item, o) { await GX.http(o.fetch, `${base(p)}/api/v1/repos/${item.ref.repo}/issues/${item.ref.number}`, { method: "PATCH", headers: json(gtH(p.token)), body: JSON.stringify({ state: "open" }) }); },
      async comment(p, ref, body, o) { await GX.http(o.fetch, `${base(p)}/api/v1/repos/${ref.repo}/issues/${ref.number}/comments`, { method: "POST", headers: json(gtH(p.token)), body: JSON.stringify({ body }) }); },
    };
    const rmStatuses = async (p, o) => { const r = await GX.http(o.fetch, `${base(p)}/issue_statuses.json`, { headers: rmH(p.token) }); return (r.json && r.json.issue_statuses) || []; };
    GX.SOURCES.redmine = {
      label: "Redmine issues", system: "redmine", needsToken: true, needsBase: true,
      async fetch(p, o) { if (!base(p)) throw { code: "tool_error", message: "Enter the Redmine address" }; const out = []; for (let off = 0; off < 1000; off += 100) { const r = await GX.http(o.fetch, `${base(p)}/issues.json?assigned_to_id=me&status_id=*&limit=100&offset=${off}&sort=updated_on:desc`, { headers: rmH(p.token) }); const l = (r.json && r.json.issues) || []; out.push(...l); if (l.length < 100 || out.length >= ((r.json && r.json.total_count) || 0)) break; } return W5B.normalizeRedmine(out, base(p)); },
      async close(p, item, o) { const st = (await rmStatuses(p, o)).find(s => s.is_closed); if (!st) throw { code: "tool_error", message: "Redmine has no closed status" }; await GX.http(o.fetch, `${base(p)}/issues/${item.ref.id}.json`, { method: "PUT", headers: json(rmH(p.token)), body: JSON.stringify({ issue: { status_id: st.id } }) }); },
      async reopen(p, item, o) { const st = (await rmStatuses(p, o)).find(s => !s.is_closed); if (!st) throw { code: "tool_error", message: "Redmine has no open status" }; await GX.http(o.fetch, `${base(p)}/issues/${item.ref.id}.json`, { method: "PUT", headers: json(rmH(p.token)), body: JSON.stringify({ issue: { status_id: st.id } }) }); },
      async timeEntry(p, ref, day, seconds, comment, o) { await GX.http(o.fetch, `${base(p)}/time_entries.json`, { method: "POST", headers: json(rmH(p.token)), body: JSON.stringify({ time_entry: { issue_id: ref.id, spent_on: day, hours: Math.round(seconds / 36) / 100, comments: String(comment || "").slice(0, 255) } }) }); },
    };
    const ghBase = p => (p.baseUrl || "https://api.github.com").replace(/\/+$/, "");
    const glBase = p => (p.baseUrl || "https://gitlab.com").replace(/\/+$/, "").replace(/\/api\/v4$/, "");
    if (GX.SOURCES.github && !GX.SOURCES.github.comment) GX.SOURCES.github.comment = async (p, ref, body, o) => { await GX.http(o.fetch, `${ghBase(p)}/repos/${ref.repo}/issues/${ref.number}/comments`, { method: "POST", headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + p.token, "Content-Type": "application/json" }, body: JSON.stringify({ body }) }); };
    if (GX.SOURCES.gitlab && !GX.SOURCES.gitlab.comment) GX.SOURCES.gitlab.comment = async (p, ref, body, o) => { await GX.http(o.fetch, `${glBase(p)}/api/v4/projects/${encodeURIComponent(ref.projectId)}/issues/${ref.iid}/notes`, { method: "POST", headers: { "PRIVATE-TOKEN": p.token, "Content-Type": "application/json" }, body: JSON.stringify({ body }) }); };
    if (sbGuard) ["gitea", "redmine"].forEach(k => { const d = GX.SOURCES[k]; ["fetch", "close", "reopen"].forEach(m => { d[m] = sbGuard(d[m]); }); });
  }
  window.GX_SRC_LABELS = () => ({ gitea: IT("srcGitea", "Gitea issues assigned to me"), redmine: IT("srcRedmine", "Redmine issues assigned to me") });

  /* Worklog upload: tracked time per day (task.tsd, js/tasks/time-tracking.js) on tasks linked to an issue goes up once:
     GitHub / GitLab / Gitea as a comment, Redmine as a time entry. Sent amounts live on the task (task.wlSent {day: seconds}). */
  const srcList = () => META().get("gxSources", []) || [];
  const WL_SYS = ["github", "gitlab", "gitea", "redmine", "jira"]; // w10i: Jira worklogs (GX.SOURCES.jira.timeEntry, js/wave10-int.js)
  const srcFor = t => { const l = srcList(); return l.find(s => s.id === (t.ext && t.ext.source)) || l.find(s => GX.SOURCES[s.type] && GX.SOURCES[s.type].system === (t.ext && t.ext.system)); };
  const wlTasks = () => everyTask().filter(t => !t.deletedAt && t.ext && WL_SYS.includes(t.ext.system) && t.ext.ref && t.tsd && W5B.worklogDelta(t.tsd, t.wlSent).length);
  async function uploadWorklog(ids) {
    if (W.wlBusy) return null; W.wlBusy = true; const res = { posted: 0, tasks: 0, errors: [] };
    try {
      for (const t0 of wlTasks().filter(t => !ids || ids.includes(t.id))) {
        const src = srcFor(t0); const def = src && GX.SOURCES[src.type]; if (!def) { res.errors.push(IT("wlNoSrc", "{title}: its issue source was removed", { title: t0.title.slice(0, 40) })); continue; }
        const o = { fetch: net() }; const delta = W5B.worklogDelta(t0.tsd, t0.wlSent); let did = 0;
        for (const d of delta) {
          try {
            if (def.timeEntry) await def.timeEntry(src, t0.ext.ref, d.day, d.seconds, IT("wlRmComment", "Logged from Trellis"), o);
            else if (def.comment) await def.comment(src, t0.ext.ref, W5B.worklogComment(d.day, d.seconds, ""), o);
            else break;
            const t = S.tasks[t0.id] || t0; t.wlSent = Object.assign({}, t.wlSent || {}, { [d.day]: ((t.wlSent || {})[d.day] || 0) + d.seconds }); saveTask(t); res.posted++; did++;
          } catch (e) { res.errors.push(`${t0.title.slice(0, 40)}: ${(e && (e.message || e.code)) || "error"}`); break; }
        }
        if (did) res.tasks++;
      }
    } finally { W.wlBusy = false; }
    say("wl", res.errors.length ? IT("wlErr", "Uploaded {posted} entries; problems: {errors}", { posted: res.posted, errors: res.errors.slice(0, 3).join("; ") }) : IT("wlOk", "Uploaded {posted} worklog entries for {tasks} tasks.", res), res.errors.length ? "err" : "ok");
    return res;
  }
  W.uploadWorklog = uploadWorklog;
  ACT["w5b-wl-up"] = () => uploadWorklog(null);
  ACT["w5b-wl-task"] = () => { if (S.openId) uploadWorklog([S.openId]).then(() => renderDrawer()); };
  SETTINGS_SECTIONS.push({ id: "w5b-wl", title: () => IT("wlTitle", "Worklog upload to issues"), html: () => {
    const n = wlTasks().length; const can = directNet();
    return `<p class="muted w5b-small">${esc(IT("wlHelp", "Time you track on tasks that came from GitHub, GitLab or Gitea issues goes up as a comment on the issue (“Worked 1h 30m on 2026-11-16”); on Redmine it becomes a time entry. Each day's time is uploaded once; more time later uploads only the difference. Gitea and Redmine sources are added above under Issues, with their server address."))}</p>
      <div class="fl-inline"><button type="button" class="btn" data-act="w5b-wl-up" ${n && can && !W.wlBusy ? "" : "disabled"}>${esc(IT("wlBtn", "Upload tracked time ({n} tasks)", { n }))}</button></div>${can ? "" : `<p class="muted w5b-small">${esc(IT("wlPage", "This page can't reach issue trackers. Use the Trellis apps or the installed web app."))}</p>`}${msgHTML("wl")}`;
  } });
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.ext || !WL_SYS.includes(t.ext.system) || !t.tsd) return "";
    const d = W5B.worklogDelta(t.tsd, t.wlSent); const sent = Object.values(t.wlSent || {}).reduce((a, b) => a + b, 0);
    return `<div class="w5b-wl"><div class="section-t">${esc(IT("wlDrawer", "Worklog on the issue"))}</div><p class="muted w5b-small">${esc(IT("wlState", "Uploaded {sent}; waiting: {wait}.", { sent: W5B.durText(sent), wait: W5B.durText(d.reduce((a, x) => a + x.seconds, 0)) }))}</p>${d.length ? `<button type="button" class="btn sm" data-act="w5b-wl-task" ${directNet() ? "" : "disabled"}>${esc(IT("wlTaskBtn", "Upload tracked time"))}</button>` : ""}</div>`;
  });

  /* ======================================================================
     9. Trello and Microsoft To Do import by signing in (VK-S05). Apps and the installed web app reach the services
     directly; the claude.ai page can't (it keeps the export-file importers).
     ====================================================================== */
  const TR_KEY = "w5bTrello";
  const trCfg = () => META().get(TR_KEY, {}) || {};
  const trSet = p => META().set(TR_KEY, Object.assign(trCfg(), p));
  const trAuthUrl = key => { const ret = /^https?:/.test(location.protocol) ? `&callback_method=fragment&return_url=${encodeURIComponent(location.origin + location.pathname)}` : ""; return `https://trello.com/1/authorize?expiration=30days&name=Trellis&scope=read&response_type=token&key=${encodeURIComponent(key)}${ret}`; };
  (function trReturn() { const m = /(?:^#|&)token=([A-Za-z0-9]{32,256})(?=&|$)/.exec(location.hash || ""); /* w6d: current Trello tokens start with "ATTA" (not hex only) */ /* w7d (VK-S05): the installed web app opens Trello in a new tab (noopener: no sessionStorage copy), so the pending marker also lives in localStorage (15 min) and the token is handed back to the original tab (js/wave7-data.js) */ let lsAt = 0; try { lsAt = +localStorage.getItem("w5bTrelloPendingAt") || 0; } catch (e) {} const same = !!sessionStorage.getItem("w5bTrelloPending"); if (m && (same || (lsAt && Math.abs(Date.now() - lsAt) < 15 * 60000))) { sessionStorage.removeItem("w5bTrelloPending"); try { localStorage.removeItem("w5bTrelloPendingAt"); localStorage.setItem("w5bTrelloHandoff", JSON.stringify({ at: Date.now() })); /* rtc (SUP-05): a signal only; the token itself goes to the encrypted vault (trSet below) and over BroadcastChannel */ } catch (e) {} try { const bc = new BroadcastChannel("trellis-trello"); bc.postMessage({ type: "token", token: m[1] }); bc.close(); } catch (e) {} window.__w7dTrelloReturned = !same; trSet({ token: m[1] }); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} } })();
  const trApi = async (path, q) => { const c = trCfg(); const sep = path.includes("?") ? "&" : "?"; const r = await GX.http(net(), `https://api.trello.com/1${path}${sep}${q ? q + "&" : ""}key=${encodeURIComponent(c.key || "")}&token=${encodeURIComponent(c.token || "")}`, { headers: { Accept: "application/json" } }); return r.json; };
  ACT["form:w5b-tr-key"] = f => { trSet({ key: f.key.value.trim(), token: f.token.value.trim() || trCfg().token || "" }); W.imports.trBoards = null; say("imp", IT("trSaved", "Saved. Press Load boards."), "ok"); };
  ACT["w5b-tr-signin"] = () => { const c = trCfg(); if (!c.key) { say("imp", IT("trNeedKey", "Enter your Trello API key first (trello.com/power-ups/admin → your Power-Up → API key)."), "err"); return; } try { sessionStorage.setItem("w5bTrelloPending", "1"); localStorage.setItem("w5bTrelloPendingAt", String(Date.now())); } catch (e) {} const url = trAuthUrl(c.key); W.imports.lastAuth = url; if (W.test.noRedirect) return; if (/^https?:/.test(location.protocol) && !apps()) location.assign(url); else window.open(url, "_blank", "noopener"); };
  ACT["w5b-tr-boards"] = async () => {
    say("imp", IT("trLoading", "Reading your Trello boards…"));
    try { const l = await trApi("/members/me/boards", "filter=open&fields=name,id,closed"); W.imports.trBoards = (Array.isArray(l) ? l : []).map(b => ({ id: b.id, name: b.name })); say("imp", IT("trBoardsN", "{n} boards found.", { n: W.imports.trBoards.length }), "ok"); }
    catch (e) { say("imp", impErr(e, "Trello"), "err"); }
  };
  ACT["w5b-tr-import"] = async el => {
    const id = el.dataset.v || ($1('#viewBody select[name="w5b-tr-board"]') || {}).value; if (!id) return;
    say("imp", IT("trReading", "Reading the board…"));
    try {
      const b = await trApi(`/boards/${encodeURIComponent(id)}`, "lists=all&cards=all&card_fields=all&checklists=all&labels=all&members=all&actions=commentCard&actions_limit=1000&fields=name,desc,url");
      openImport("trello", b.name || "Trello", IOX.trello(W5B.trelloBoardToExport(b), { now: new Date() })); say("imp", "");
    } catch (e) { say("imp", impErr(e, "Trello"), "err"); }
  };
  const msAcct = () => META().get("gxMs", {}) || {};
  ACT["w5b-ms-signin"] = () => { if (!msAcct().clientId) { say("imp", IT("msNeedId", "Enter the Microsoft application (client) ID in Settings → Integrations → Microsoft account first, then sign in there."), "err"); return; } if (ACT["gx-signin"]) ACT["gx-signin"]({ dataset: { v: "gxMs:microsoft" } }); };
  ACT["w5b-ms-import"] = async () => {
    const a = msAcct(); if (!a.accessToken && !a.refreshToken) { say("imp", IT("msNeed", "Sign in to Microsoft first."), "err"); return; }
    say("imp", IT("msLoading", "Reading your Microsoft To Do lists…"));
    try {
      const f = net(); const base = (a.graphBase || "https://graph.microsoft.com/v1.0").replace(/\/+$/, "");
      const auth = GX.makeAuth(a, { fetch: f, provider: "microsoft", onUpdate: c => META().set("gxMs", Object.assign(msAcct(), c)) });
      const lists = await auth.with(async tok => {
        const H = { Authorization: "Bearer " + tok, Accept: "application/json" }; const get = async u => { const out = []; let url = u, n = 0; while (url && n++ < 20) { const r = await GX.http(f, url, { headers: H }); out.push(...((r.json && r.json.value) || [])); url = r.json && r.json["@odata.nextLink"]; } return out; };
        const ls = await get(`${base}/me/todo/lists`);
        for (const l of ls) l.tasks = await get(`${base}/me/todo/lists/${encodeURIComponent(l.id)}/tasks?$top=100&$expand=checklistItems`);
        return ls;
      });
      openImport("mstodo", "Microsoft To Do", IOX.msTodo(W5B.graphToTodo(lists), { now: new Date() })); say("imp", "");
    } catch (e) { say("imp", impErr(e, "Microsoft To Do"), "err"); }
  };
  function impErr(e, svc) {
    const c = e && e.code;
    if (c === "no_network") return directNet() ? IT("impNet", "Couldn't reach {svc}. Check the connection and try again.", { svc }) : IT("impPage", "This page can't reach {svc}. Use the Trellis apps or the installed web app, or import an export file.", { svc });
    if (c === "needs_reauth") return IT("impAuth", "{svc} refused the sign-in. Sign in again.", { svc });
    return IT("impOther", "{svc} reported a problem: {msg}", { svc, msg: String((e && e.message) || c || "unknown").slice(0, 160) });
  }
  function openImport(kind, name, plan) {
    const U = window.IOXUI; if (!U) return; U.pending = { kind, name, files: [], opts: {}, update: false, plan };
    if (typeof U.preview === "function") U.preview(); else toast(IT("impNoPreview", "Import preview isn't available."));
  }
  SETTINGS_SECTIONS.push({ id: "w5b-imp", title: () => IT("impTitle", "Import by signing in: Trello and Microsoft To Do"), html: () => {
    const c = trCfg(); const can = directNet(); const ms = msAcct(); const boards = W.imports.trBoards;
    return `<p class="muted w5b-small">${esc(IT("impHelp", "Instead of an export file, sign in and pick what to import. You see the same preview as for files, and can undo the import. Tokens stay on this device."))}${can ? "" : " " + esc(IT("impPageNote", "On this page other sites can't be reached: use the Trellis apps or the installed web app."))}</p>
      <div class="w5b-imp card"><b>Trello</b><form class="fl-grid" data-form="w5b-tr-key" autocomplete="off"><label>${esc(IT("trKey", "API key"))}<input class="ctl" name="key" value="${esc(c.key || "")}" spellcheck="false"></label><label>${esc(IT("trToken", "Token (filled in by signing in, or paste it)"))}<input class="ctl" type="password" name="token" placeholder="${c.token ? esc(IT("trTokenSaved", "Saved — paste to replace")) : ""}"></label><div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button></div></form>
        <div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-tr-signin" ${can ? "" : "disabled"}>${esc(IT("trSignin", "Sign in with Trello"))}</button><button type="button" class="btn sm" data-act="w5b-tr-boards" ${can && c.key && c.token ? "" : "disabled"}>${esc(IT("trBoards", "Load boards"))}</button>${c.token ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div>
        ${boards && boards.length ? `<div class="fl-inline"><select class="ctl" name="w5b-tr-board" aria-label="${esc(IT("trBoard", "Board"))}">${boards.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select><button type="button" class="btn primary sm" data-act="w5b-tr-import">${esc(IT("trImport", "Preview import"))}</button></div>` : ""}</div>
      <div class="w5b-imp card"><b>Microsoft To Do</b><p class="muted w5b-small">${esc(IT("msHelp", "Uses the Microsoft account from Settings → Integrations (the same sign-in as the Microsoft To Do task source)."))}</p><div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-ms-signin" ${can ? "" : "disabled"}>${esc(IT("msSignin", "Sign in with Microsoft"))}</button><button type="button" class="btn sm primary" data-act="w5b-ms-import" ${can && (ms.accessToken || ms.refreshToken) ? "" : "disabled"}>${esc(IT("msImport", "Preview import of my lists"))}</button>${ms.accessToken || ms.refreshToken ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div></div>${msgHTML("imp")}`;
  } });

  /* ---------------- shared render hook and styles ---------------- */
  const tick = () => { try { wsWatch(); } catch (e) { console.error(e); } try { plgWatch(); bgAdopt(); } catch (e) {} if (W.sandbox) banner(); fixTitle(); };
  wrapGlobal("render", orig => function () { const r = orig.apply(this, arguments); tick(); return r; });
  wrapGlobal("renderDrawer", orig => function () { const r = orig.apply(this, arguments); try { decorateComments(); if (ui().imgPick) renderPicker(); } catch (e) { console.error(e); } return r; });
  if (S.ready) tick();
  addStyle(`
    .w5b-small{font-size:12px}
    .w5b-wsrow{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)}
    .w5b-wsrow .lbl{min-width:0;flex:1 1 200px}
    #w5bSandbox{position:sticky;top:0;z-index:60;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 12px;background:var(--warn);color:#1a1a1a;font-size:13px}
    #w5bSandbox .w5b-sb-t{flex:1 1 200px;min-width:0}
    .w5b-tz select{max-width:100%}.w5b-tzline{font-size:12px;margin-top:4px}
    .w5b-tzchip{color:var(--muted)}
    .w5b-mention{color:var(--accent);font-weight:600}
    .w5b-reacts{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:4px}
    .w5b-react{font-size:12px;padding:1px 6px}.w5b-emojis{display:inline-flex;gap:2px;flex-wrap:wrap}
    .w5b-voice{display:flex;gap:6px;align-items:center;margin-top:4px}.w5b-voice audio{max-width:100%;height:32px}
    .w5b-cmt-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;position:relative}
    .w5b-msug{display:flex;flex-direction:column;position:absolute;bottom:100%;left:0;z-index:20;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);min-width:160px}
    .w5b-msug-o{text-align:left;padding:6px 10px;background:none;border:0;color:var(--fg);cursor:pointer}.w5b-msug-o:hover,.w5b-msug-o:focus{background:var(--accent-soft)}
    .w5b-code{max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word}
    .w5b-plg-in{padding:8px;margin:6px 0}.w5b-plg-row{flex-wrap:wrap}
    .w5b-plg-from{display:flex;gap:6px;align-items:center}
    .w5b-imgpick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 0}
    .w5b-imgo{padding:0;border:1px solid var(--line);border-radius:6px;background:none;cursor:pointer}.w5b-imgo img{width:56px;height:56px;object-fit:cover;border-radius:6px;display:block}
    .ux-rich img,.md-notes img{max-width:100%;height:auto;border-radius:6px}
    .ux-rich table,.md-notes table,.ux-table{border-collapse:collapse;margin:6px 0;max-width:100%;display:block;overflow-x:auto}
    .ux-rich th,.ux-rich td,.md-notes th,.md-notes td{border:1px solid var(--line);padding:4px 8px;min-width:48px;text-align:left}
    .ux-rich th,.md-notes th{background:var(--surface-2)}
    .w5b-bm{border:0;background:none;color:var(--accent);cursor:pointer;padding:0 2px;font:inherit}.w5b-bm-off{color:var(--muted);cursor:not-allowed}
    .w5b-bmform{margin-top:6px}.w5b-bmform .ctl{min-width:0;flex:1 1 140px}
    .w5b-imp{padding:10px;margin:8px 0}
  `);
})();
