/* Workspace isolation: a workspace's own sync target, credentials and settings (meta wsConf); window title (W5BUI: merged test
 * hook; W5B: the pure helpers, which each w5b file adds to; prefix w5b). */
"use strict";
const W5B = (() => {
  /** FNV-1a hash of a string, in base 36 (pure; Node tests use it through W5B). */
  function fnv(s) { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  return { fnv }; // the other W5B helpers: each w5b file after this one adds its own
})();
if (typeof module !== "undefined") module.exports = W5B;

(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = LXP("w5b.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const J = o => JSON.stringify(o === undefined ? null : o);
  const clone = cloneOpt;
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const META = () => (TS() ? TS().meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
  const refresh = () => refreshSettings();
  const route = () => String(S.route || "");
  const apps = () => !!window.TRELLIS_PLATFORM;
  const PF = () => (typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null);
  /** Whether this runs in the desktop app with its native bridge (or the test switch W5BUI.test.tauri says so). */
  const tauri = () => { if (window.W5BUI && W5BUI.test.tauri && window.__TAURI__) return true; try { return !!(PF() && PF().env && PF().env().tauri && window.__TAURI__); } catch (e) { return false; } };
  /** fetch for other hosts: native HTTP in the apps, the browser's fetch elsewhere (the claude.ai page blocks other hosts). */
  const net = () => { const G = window.SourcesUI; if (G && G.fetch) return G.fetch; const P = PF(); if (P && P.env && P.env().app && P.nativeFetch) return P.nativeFetch; return typeof fetch === "function" ? fetch.bind(window) : null; };
  const directNet = () => apps() || !(window.claude && window.claude.use);
  const everyTask = () => (typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks));
  /** @type {any} open namespace: other code adds members (window.W5BUI is any in app/types/globals.d.ts) */ const W = window.W5BUI = { get sandbox() { return Sandbox.active; }, set sandbox(v) { Sandbox.active = v; }, obs: {}, tz: {}, msg: {}, imports: {}, test: {} }; // sandbox: js/core/core.js Sandbox.active
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w5b-msg" role="status" data-w5b-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "w5b-ws": "data", "w5b-sandbox": "data", "w5b-wssync": "sync", "w5b-plg": "integrations", "w5b-obs": "integrations", "w5b-wl": "integrations", "w5b-imp": "data", "w5b-bg": "appearance" });
  /* 1. Workspace isolation (Mindwtr 241)
     Device meta wsConf {[workspaceId]: {sync: "shared"|"own", settings: "shared"|"own", values: {key: value}}}.
     sync "own": js/core/storage.js redirects the sync keys of device meta (provider, WebDAV, encryption, bookkeeping) to
     "ws:<id>:…" and js/platform/platform.js keeps its own config and secrets; this workspace syncs only while it is open, as a
     plain library (records without workspaceId), and nothing of it goes to the shared target. settings "own": the
     preference keys below are this workspace's own while it is open (values kept in wsConf; storage and the shared sync
     keep the shared values). Switching to or from an isolated workspace saves and reloads, like Mindwtr's restart. */
  const DEF = "default";
  const wsOf = r => (r && r.workspaceId) || DEF;
  const hasWs = () => typeof OrgWs !== "undefined";
  const activeWs = () => (hasWs() ? OrgWs.active() : DEF);
  const wsExists = id => id === DEF || (hasWs() && OrgWs.list().some(w => w.id === id));
  const confAll = () => (TS() ? TS().meta.get("wsConf", {}) || {} : {});
  const confOf = id => confAll()[id] || {};
  /** Merge patch into workspace id's isolation settings (device meta "wsConf"); nothing without storage. */
  function setConf(id, patch) { if (!TS()) return; const all = Object.assign({}, confAll()); all[id] = Object.assign({}, all[id] || {}, patch); TS().meta.set("wsConf", all); }
  const isIso = id => !!id && id !== DEF && confOf(id).sync === "own" && wsExists(id);
  const isoIds = () => new Set(Object.keys(confAll()).filter(isIso));
  const PREF_KEYS = (() => {
    const g = typeof TrellisSync !== "undefined" ? TrellisSync.SYNC_GROUPS || [] : [];
    const keys = g.filter(x => ["gtd", "appearance", "calendar"].includes(x.id)).flatMap(x => x.keys);
    return [...new Set(keys.concat(["timeZone", "quickAddMode", "keyMap", "listThemes", "editorLayout", "qaTokens", "weekStartAuto", "remindAtStart", "remindAtDue", "remindAtPlanned"]))];
  })();
  W.PREF_KEYS = PREF_KEYS;
  const pickPrefs = o => { const r = {}; PREF_KEYS.forEach(k => { if (o && o[k] !== undefined) r[k] = clone(o[k]); }); return r; };
  /* OWN.on: the open workspace's own values are applied to the current settings object. A replaced settings object (load,
     live update, restore: the Store's replace op) carries the shared values, so OWN.on drops and the next settings write
     re-enters them; nothing compares settings objects. OWN.token marks the object the own values were applied to. */
  const OWN = { id: null, on: false, token: null, shared: null };
  Store.intercept(op => { if (op.kind === "replace" && op.coll === "settings" && op.rec !== S.settings) OWN.on = false; }, Store.PRIO.INTERCEPT - 1);
  /** Remember the workspace's own values of the per-workspace preference keys (those that differ from the shared ones) in its settings. */
  function captureOwn() {
    if (!OWN.id || !OWN.shared) return; const values = {};
    PREF_KEYS.forEach(k => { if (S.settings[k] !== undefined && J(S.settings[k]) !== J(OWN.shared[k])) values[k] = clone(S.settings[k]); });
    if (J(values) !== J(confOf(OWN.id).values || {})) setConf(OWN.id, { values });
  }
  /** Switch S.settings to workspace id's own preferences, keeping the shared values in storage and sync (a toJSON that writes the shared ones while this workspace is active). */
  function enterOwn(id) {
    const token = {}; OWN.id = id; OWN.on = true; OWN.token = token; OWN.shared = pickPrefs(S.settings);
    Object.assign(S.settings, clone(confOf(id).values || {}));
    // storage and the shared sync keep the shared values of the own keys
    const sharedJSON = function () { const o = Object.assign({}, this); if (OWN.shared && OWN.on && OWN.token === token) PREF_KEYS.forEach(k => { if (k in OWN.shared) o[k] = OWN.shared[k]; else delete o[k]; }); return o; };
    Object.defineProperty(S.settings, "toJSON", { value: sharedJSON, writable: true, configurable: true, enumerable: false });
  }
  /** Leave the active workspace's own preferences: capture them, restore the shared values and drop the toJSON override. */
  function leaveOwn() {
    if (!OWN.id) return; if (OWN.on) { captureOwn(); PREF_KEYS.forEach(k => { if (k in OWN.shared) S.settings[k] = OWN.shared[k]; else delete S.settings[k]; }); try { delete S.settings.toJSON; } catch (e) {} }
    OWN.id = null; OWN.on = false; OWN.token = null; OWN.shared = null;
  }
  /** The settings object was replaced (load, live update, restore): it carries the shared values; put the own ones back. */
  function ensureOwnObj() { if (OWN.id && S.settings && !OWN.on) { const id = OWN.id; OWN.id = null; enterOwn(id); } }
  const sharedPrefsNow = () => (OWN.id && OWN.on ? OWN.shared : null);
  let lastWs = null, reloading = false;
  /** Flush pending task saves and storage, then reload the page (once) to open a workspace that syncs to its own target. */
  async function saveAndReload() {
    if (reloading) return; reloading = true;
    try { toast(IT("wsReload", "Opening the workspace…")); } catch (e) {}
    let bad = 0; // a failed save: reported (banner) and no reload, so the edits stay in this window
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id]) saveTask(S.tasks[id]); }); } catch (e) { bad = 1; reportSaveError(e, "workspace"); }
    try { const c = TS() && TS().current; if (c && c.flush) await c.flush(); } catch (e) { bad = 1; reportSaveError(e, "workspace"); }
    if (bad) { reloading = false; return; }
    W.reloads = (W.reloads || 0) + 1;
    if (W.test.noReload) { reloading = false; return; }
    setTimeout(() => location.reload(), 60);
  }
  /** On every render: notice a workspace switch and apply its own preferences, reloading when the switch crosses into or out of an isolated workspace. */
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
  }, 10); // after js/projects/workspaces.js's settings copy
  let isoApplying = null;
  // records written while an isolated workspace's snapshot is applied belong to it (js/core/store.js interceptor, every put)
  Store.intercept(op => { const r = op.rec; if (isoApplying && r && op.kind === "put" && op.coll !== "settings" && r.workspaceId !== isoApplying) r.workspaceId = isoApplying; }, Store.PRIO.INTERCEPT);
  // applySnapshot (js/sync/sync.js): the sandbox applies nothing; an isolated workspace takes only its own part, written into it
  // (the merge base is dropped, as before); the shared workspaces leave the isolated ones' records alone. The part after the
  // apply runs in c.after, once js/projects/workspaces.js's normalisation ("snapshot:applied") is done, and only if it went through.
  // a throw here leaves applySnapshot with nothing applied (c.error), as when this was the outermost wrapper
  Hooks.on("snapshot:apply", c => { try { return isoSnapshot(c); } catch (e) { c.error = e; return false; } });
  /** Layer on the sync snapshot: an isolated workspace syncs only its own records (and the others stay out of the shared sync); in the sandbox nothing syncs. */
  function isoSnapshot(c) {
    const snap = c.snapshot;
    const iso = isIso(activeWs()) ? activeWs() : null; const own = isoIds(); const sp = sharedPrefsNow();
    if (W.sandbox) { c.result = { putTasks: [], delTasks: [], putProjects: [], delProjects: [], putPages: [], delPages: [], settings: {} }; return false; }
    if ((!iso && !own.size && !sp) || !snap) return;
    const allAreas = () => (typeof allWorkspacesData === "function" ? allWorkspacesData().areas : S.settings.areas || []);
    if (iso) {
      const allowed = ["areas"].concat(confOf(iso).settings === "own" ? PREF_KEYS : []);
      const st = {}; Object.keys(snap.settings || {}).forEach(k => { if (allowed.includes(k)) st[k] = snap.settings[k]; });
      const areas = st.areas; delete st.areas;
      c.snapshot = Object.assign({}, snap, { tasks: snap.tasks || {}, projects: snap.projects || {}, pages: snap.pages || {}, settings: st }); c.base = undefined;
      isoApplying = iso;
      c.after.push(x => {
        isoApplying = null; if (!x.ok) return;
        if (Array.isArray(areas)) {
          const mine = areas.map(a => Object.assign(clone(a), { workspaceId: iso }));
          const run = () => { const others = Array.from(S.settings.areas || []).filter(a => wsOf(a) !== iso); S.settings.areas = others.concat(mine); };
          if (typeof inAllWorkspaces === "function") inAllWorkspaces(run); else run();
          persistSettings(); scheduleRender();
        }
        if (OWN.id === iso) captureOwn();
      });
      return;
    }
    const keep = r => !own.has(wsOf(r));
    const filt = coll => { const o = {}; Object.keys(coll || {}).forEach(k => { if (keep(coll[k])) o[k] = coll[k]; }); return o; };
    const st = Object.assign({}, snap.settings || {});
    if (own.size && Array.isArray(st.areas)) st.areas = st.areas.filter(keep).concat(allAreas().filter(a => !keep(a)));
    const before = sp ? pickPrefs(S.settings) : null;
    c.snapshot = Object.assign({}, snap, { tasks: filt(snap.tasks), projects: filt(snap.projects), pages: filt(snap.pages), settings: st }); c.base = undefined;
    c.after.push(x => { if (x.ok && sp && OWN.shared) { const vals = confOf(OWN.id).values || {}; PREF_KEYS.forEach(k => { if (J(S.settings[k]) !== J(before[k])) { OWN.shared[k] = clone(S.settings[k]); if (k in vals) S.settings[k] = clone(vals[k]); } }); } });

  }
  // settings writes (js/core/store.js): re-enter the workspace's own settings when S.settings was replaced (interceptor, before
  // js/projects/workspaces.js normalises), and keep its own values after storage (listener, before js/notes/pages-store.js's migration)
  Store.intercept(op => { if (op.coll === "settings" && op.kind !== "replace") ensureOwnObj(); }, Store.PRIO.INTERCEPT - 1);
  Store.on("change", cs => { if (cs.ops.some(op => op.coll === "settings" && !op.stored) && OWN.id && OWN.on) captureOwn(); }, Store.PRIO.OBSERVE);
  // Only the open workspace reminds when isolation is in use (Mindwtr: only the open workspace syncs and sends reminders).
  Pipes.add("reminders:claim", (claimed, t) => {
    if (claimed) return claimed;
    if (W.sandbox) return [];
    if (t && hasWs()) { const own = isoIds(); if (own.size) { const a = activeWs(); const w = wsOf(t); if (isIso(a) ? w !== a : own.has(w)) return []; } }
    return null;
  }, -20); // the first claim (the outermost guard)
  // The desktop sync folder is one per device: an isolated workspace uses WebDAV, a server, Dropbox or OneDrive instead.
  const guardFolder = () => { (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : []).forEach(p => { if (p.id === "folder" && !p.w5b) { const a = p.available; p.available = () => !isIso(activeWs()) && (a ? a() : true); p.w5b = true; } }); };
  guardFolder(); setTimeout(guardFolder, 0);
  // Window title names the open workspace (and the sandbox).
  let lastSuffix = "";
  /** Keep " — <workspace>" (or " — Sandbox") at the end of the window title, replacing the previous suffix. */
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
  /** The Settings rows for workspace isolation: per workspace, shared or own sync target and shared or own settings, with the active one marked. */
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
  const ui = () => (S.ui.w5b = S.ui.w5b || {}); // the w5b files' view state (rich-notes.js, sign-in-import.js, plugins-api.js)
  W._h = { $1, IT, TS, clone, fixTitle, leaveOwn, pickPrefs, $all, everyTask, J, META, refresh, route, tauri, directNet, msgHTML, net, say, apps, wsWatch, ui };

  addStyle(`
    .w5b-small{font-size:12px}
    .w5b-code{max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word}
    .w5b-wsrow{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)}
    .w5b-wsrow .lbl{min-width:0;flex:1 1 200px}
  `);
})();
