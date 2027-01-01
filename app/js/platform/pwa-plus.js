/* The installed web app's extras, page side: files opened with Trellis, launches and shortcuts, shares, notification actions,
 * background refresh, persistent storage, the title bar and the Contact Picker (test hook PWAX; prefix pwa, strings pwa.*;
 * CONTRACT.md "Installed app (PWA)").
 * Lazy group "pwaplus" (no Features switch, loaded when the browser is idle), registered by js/platform/platform.js in the PWA
 * build only, after js/platform/pwa-sw.js (PWASW: the shared IndexedDB "trellis-pwa-v1"). What it does:
 *   - files opened with Trellis (manifest file_handlers, the launch queue): .md (Obsidian checklists), .txt / .taskpaper
 *     (TaskPaper), .ics (Apple Reminders / calendar to-dos), .csv (the CSV mapper), .json (settings file, backup, or another
 *     app's export) open the importers' own preview; nothing is imported until the user confirms there;
 *   - launches into the open window (launch_handler navigate-existing, or a browser that only focuses) and ?pwa=<action> shortcuts: quick-add, mind-sweep,
 *     search, new-page, quick-entry (Quick Entry with Autofill: the web-page add dialog filled from ?title=&url=&text= or the
 *     clipboard's link); hash routes (#review, #calendar) just go there;
 *   - shares the service worker kept (?shared=<id>): a review dialog first (title, notes, the files); Add makes one Inbox
 *     task with the shared files as its attachments (uploadFiles), Discard drops the share; nothing is added before that;
 *   - reminder notifications through the service worker with Done and Snooze 10 min (Hooks "notify:show"); the actions
 *     the worker queued are applied through the alert handlers (al-done, al-snooze) at start, on its message, and when the
 *     window comes back;
 *   - Periodic Background Sync (where granted): a sync round (TrellisPlatform.runSync), calendar subscriptions
 *     (VX.icsRefreshAll, and VX.icsIngest for what the worker fetched with no window open); Background Sync for changes made
 *     offline with sync on (and the online event); kv "feeds" and kv "badge" for the worker;
 *   - navigator.storage.persist() once after the first real data is saved in the installed app, with a status line
 *     (Settings → Data → Storage on this device);
 *   - the title bar in the window controls overlay (the app's name and a search box);
 *   - the Contact Picker next to the task drawer's Assigned to / Waiting on field (Android Chrome);
 *   - Float (Document Picture-in-Picture): the focus timer, a task's notes and a sticky note in an always-on-top window, edits
 *     saved through updateTask / saveSettings (a sticky gets a small ordinary window where the browser has no Picture-in-Picture);
 *   - the Windows widgets' data (kv "widget-today", "widget-labels") and the Quick add widget's captures (queued by the worker);
 *   - Settings → About → Installed app: each capability, whether this browser has it and where it works.
 * Registers: Hooks notify:show, task:saved, settings:saved, render:end; DRAWER_AFTER; AFTER; ACT form:pwa-share, pwa-share-x, pwa-persist, pwa-contact,
 * pwa-float-timer, pwa-float-notes, pwa-float-sticky.
 * Stored: trellis-pwa-persist-v1, IndexedDB trellis-pwa-v1. Tests: test/pwa-plus.smoke.js (PWA-xx). */
"use strict";
const PWAX = { launched: [], shared: [], applied: [], notified: [], ran: [], persist: null, periodic: null, est: null, badgeSaved: null, flushQueued: false };
(function () {
  const IT = LXP("pwa.");
  const P = PWASW, G = window, nav = navigator, W = PWAX;
  const ready = () => new Promise(r => whenReady(r));
  /** js/platform/platform.js (a top-level const in the shared script scope, never on window: round 11). */
  const TP = () => (typeof TrellisPlatform === "object" ? TrellisPlatform : null);
  const has = (o, k) => { try { return !!o && k in o; } catch (e) { return false; } };
  const swOn = () => !!(nav.serviceWorker && nav.serviceWorker.controller);
  const swReg = () => (swOn() ? nav.serviceWorker.ready : Promise.resolve(null));
  /** Whether Trellis runs as an installed app (its own window, the title-bar window, or the iOS home screen). */
  const installed = () => { try { return ["standalone", "window-controls-overlay", "minimal-ui"].some(m => G.matchMedia(`(display-mode: ${m})`).matches) || nav.standalone === true; } catch (e) { return false; } };

  /* ---------- files opened with Trellis ---------- */
  const KIND = [[/\.(md|markdown)$/i, "md"], [/\.taskpaper$/i, "taskpaper"], [/\.txt$/i, "txt"], [/\.ics$/i, "ics"], [/\.csv$/i, "csv"], [/\.json$/i, "json"]];
  const kindOf = name => (KIND.find(k => k[0].test(name || "")) || [0, null])[1];
  const fileEl = (files, d) => ({ files, value: "", dataset: Object.assign({}, d || {}) }); // what the importers' file inputs pass
  /** Which importer reads a JSON file: the settings file, another app's export (ImportFormats.detectJSON), a Trellis backup, else the
   *  Trello reader (whose preview explains what it can't read). */
  async function jsonKind(f) {
    let d = null; try { const r = SafeJSON.parse(await TrellisInbound.fileText("launch.file", f)); if (r.ok) d = r.value; } catch (e) { /* refused or not JSON: the importer says why */ }
    if (d && d.format === "trellis-settings") return "settings";
    await Lazy.load("importers").catch(() => {});
    let det = null; try { det = d ? ImportFormats.detectJSON(d) : null; } catch (e) { /* the importers did not load */ }
    if (det) return det;
    return d && !Array.isArray(d) && (d.tasks || d.projects) ? "backup" : "trello";
  }
  /** Show the import preview for opened files of one kind (the importers' own previews: nothing is imported until the user
   *  confirms). Files of other kinds are left for another open. → the importer used, or null */
  async function openFiles(files) {
    const list = files.filter(f => kindOf(f.name));
    if (!list.length) { toast(IT("fileNo", "Trellis can't open that kind of file.")); return null; }
    const kind = kindOf(list[0].name), same = list.filter(f => kindOf(f.name) === kind);
    if (same.length < files.length) toast(IT("fileSome", "Opened {name}. Open files of other kinds one kind at a time.", { name: same[0].name }));
    let src = { md: "obsidian", taskpaper: "taskpaper", txt: "taskpaper", ics: "reminders", csv: "csv" }[kind];
    if (kind === "json") src = await jsonKind(same[0]);
    if (src === "settings") await ACT["sf-import"](fileEl([same[0]]));
    else if (src === "backup") await ACT.fl(fileEl([same[0]], { do: "restore-file" }));
    else if (src === "csv") await ACT.fl(fileEl([same[0]], { do: "imp-generic" }));
    else await ACT["io-import-" + src](fileEl(same));
    return src;
  }

  /* ---------- launches, shortcuts and shares ---------- */
  const ACTIONS = {
    "quick-add": () => (G.openCapture ? openCapture() : $("#qa") && $("#qa").focus()),
    "mind-sweep": () => ACT.mindsweep && ACT.mindsweep(),
    search: () => ACT["search-open"] && ACT["search-open"](),
    "new-page": () => { if (G.AFP && AFP.create) { const p = AFP.create({ title: "" }); go("page-" + p.id); } },
    "quick-entry": q => quickEntry(q || {}),
  };
  /** Quick Entry with Autofill (Things): the add dialog of a web page (js/tasks/bookmarklet.js spvOpenBookmark), filled
   *  from the launch's title / url / text (the manifest shortcut, a share or a bookmarklet), else from a link or text on the
   *  clipboard (where the browser lets the page read it). → what it was filled from: "params", "clipboard" or "" */
  async function quickEntry(q) {
    let v = { title: String(q.title || "").slice(0, 500), url: String(q.url || "").slice(0, 2000), description: String(q.text || "").slice(0, 4000) }, from = "params";
    if (!v.title && !v.url && !v.description) {
      from = ""; let c = ""; try { c = nav.clipboard && nav.clipboard.readText ? String(await nav.clipboard.readText()).trim() : ""; } catch (e) { c = ""; } // refused or not focused: an empty dialog
      if (c) { from = "clipboard"; if (/^https?:\/\/\S+$/i.test(c) && c.length <= 2000) v = { title: "", url: c, description: "" }; else v = { title: c.split(/\r?\n/)[0].slice(0, 500), url: "", description: c.split(/\r?\n/).slice(1).join("\n").trim().slice(0, 4000) }; }
    }
    if (v.url && !/^https?:\/\//i.test(v.url)) { v.description = [v.url, v.description].filter(Boolean).join("\n"); v.url = ""; }
    if (G.spvOpenBookmark instanceof Function) G.spvOpenBookmark(v); else if (G.openCapture) openCapture([v.title, v.url].filter(Boolean).join(" "));
    W.entries = (W.entries || []).concat([from]); return from;
  }
  /** Launch parameters from the start-up address (js/platform/platform.js) or a later launch: ?shared=<id>, ?share-error,
   *  ?pwa=<action>. → what was done */
  async function params(q) {
    await ready();
    if (q.shared) return takeShare(q.shared);
    if (q["share-error"]) { toast(IT("shareFail", "The shared items could not be saved. Share them again.")); return "share-error"; }
    const f = ACTIONS[q.pwa]; if (!f) return null;
    await f(q); return q.pwa;
  }
  // the inbound boundary (lib/inbound.js): the launch's parameters with the same limits as the start-up address
  // (js/platform/platform.js handleLaunchParams LP); a refused parameter reads as absent
  const LAUNCH_MAX = { pwa: 64, shared: 128, "share-error": 64, title: 2000, url: 4096, text: 65536, link: 300000, "share-target": 16 };
  /** A launch into this window (a browser that focuses the window instead of navigating it): its address's parameters, deep link, shared text or route.
   *  The start-up address itself was handled at start-up and is skipped once. → what was done */
  function launchURL(href) {
    let u; try { u = new URL(href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    if (G.TRELLIS_PWA_BOOT_URL === u.href) { G.TRELLIS_PWA_BOOT_URL = null; return "boot"; }
    const q = u.searchParams, g = k => { const v = q.get(k); return v == null || !LAUNCH_MAX[k] ? null : TrellisInbound.text(v, { max: LAUNCH_MAX[k], multiline: k === "text" }); };
    if (g("pwa") || g("shared") || g("share-error")) return params({ pwa: g("pwa"), shared: g("shared"), "share-error": g("share-error"), title: g("title"), url: g("url"), text: g("text") });
    if (g("link") && TP()) { TrellisPlatform.handleDeepLink(g("link")); return "link"; }
    if (g("share-target") != null) { const text = [...new Set([g("title"), g("text"), g("url")].filter(Boolean))].join(" "); if (text && G.openCapture) openCapture(text.slice(0, 2000)); return "share"; } // any page can link here: fill the capture sheet, never add
    const r = TrellisInbound.route(u.hash.slice(1)); if (r) { let d = null; try { d = TrellisInbound.text(decodeURIComponent(r), { max: 512 }); } catch (e) { d = null; } if (d) { go(d); return "route"; } }
    return null;
  }
  /** The launch queue's params (set up at start-up by js/platform/platform.js): files opened with Trellis, else the launch's
   *  address. → what was done */
  async function launch(p) {
    await ready();
    const handles = (p && p.files) || [];
    W.launched.push({ url: (p && p.targetURL) || "", files: handles.length });
    const files = [];
    for (const h of handles) { try { if (h && h.kind !== "directory" && h.getFile) files.push(await h.getFile()); } catch (e) { /* permission refused or file gone */ } }
    if (files.length) return openFiles(files);
    if (handles.length) { toast(IT("fileNo", "Trellis can't open that kind of file.")); return null; }
    return p && p.targetURL ? launchURL(p.targetURL) : null;
  }
  /** A share the service worker kept (?shared=<id>): shown for review first. Nothing is added or uploaded until the user
   *  presses Add (any web page can submit a form to the share target, so the share itself is never taken as consent):
   *  the first line of the shared title, text and link is the title, the rest the notes, the files its attachments.
   *  → the share id shown, or null */
  async function takeShare(id) {
    let s = null; try { s = await P.shares.get(G, id); } catch (e) { /* IndexedDB unavailable */ }
    if (!s) return null;
    const files = (s.files || []).map(f => (f instanceof File ? f : new File([f], (f && f.name) || "shared", { type: (f && f.type) || "" })));
    const lines = [...new Set([s.title, s.text, s.url].map(x => String(x || "").trim()).filter(Boolean))].join("\n").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const title = (lines[0] || (files[0] && files[0].name) || IT("sharedTitle", "Shared item")).slice(0, 500), notes = lines.slice(1).join("\n").slice(0, 20000);
    W.review = { id, files, skipped: s.skipped || 0 };
    openModal(`<form class="stack pwa-share" data-form="pwa-share" data-pwa-share="${esc(id)}" autocomplete="off"><h2>${esc(LX("w9a.rbAdd", "Add to Inbox"))}</h2>
      <label class="lbl">${esc(LX("sort.title", "Title"))}<input class="ctl" name="t" maxlength="500" value="${esc(title)}" required></label>
      <label class="lbl">${esc(LX("vx.notes", "Notes"))}<textarea class="ctl" name="n" rows="4">${esc(notes)}</textarea></label>
      ${files.length ? `<ul class="pwa-share-files">${files.map(f => `<li>📎 ${esc(String(f.name || "").slice(0, 200))}</li>`).join("")}</ul>` : ""}${s.skipped ? `<p class="muted">${esc(IT("sharedSkipped", "{count, plural, one {# file was} other {# files were}} left out (type or size).", { count: s.skipped }))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="pwa-share-x">${esc(LX("afa.discard", "Discard"))}</button><button class="btn primary">${esc(LX("capture.add", "Add"))}</button></div></form>`);
    return id;
  }
  /** Add (the review dialog): one Inbox task with the files as its attachments; the kept share is dropped. → the task */
  ACT["form:pwa-share"] = async f => {
    const R = W.review; if (!R || f.dataset.pwaShare !== R.id) return null;
    W.review = null; closeModal(); await P.shares.del(G, R.id).catch(() => {});
    const title = String(f.elements.t.value || "").trim() || IT("sharedTitle", "Shared item"), notes = String(f.elements.n.value || "").trim();
    const t = quickAdd(title.slice(0, 500), Object.assign({ status: "inbox" }, notes ? { notes } : {}), { silent: true, shared: true }); if (!t) return null;
    if (R.files.length) await uploadFiles(t, R.files);
    W.shared.push({ id: t.id, files: R.files.length, skipped: R.skipped });
    const msg = R.files.length ? IT("sharedFiles", "Added to Inbox with {count, plural, one {# attachment} other {# attachments}}", { count: R.files.length }) : IT("shared", "Added to Inbox");
    toast(R.skipped ? msg + " " + IT("sharedSkipped", "{count, plural, one {# file was} other {# files were}} left out (type or size).", { count: R.skipped }) : msg, () => purgeTask(t.id));
    return t;
  };
  /** Discard (the review dialog): the kept share is dropped, nothing is added. */
  ACT["pwa-share-x"] = () => { const R = W.review; W.review = null; closeModal(); if (R) P.shares.del(G, R.id).catch(() => {}); };

  /* ---------- reminder notifications with Done / Snooze ---------- */
  /** Hooks "notify:show" (sysNotify): show a task reminder through the service worker with Done and Snooze 10 min. → false
   *  when it is shown here (a failure falls back to a plain notification), true to leave it to sysNotify */
  function showReminder(c) {
    if (!c || !c.taskId || !swOn() || !G.Notification || Notification.permission !== "granted") return true;
    const opts = { body: String(c.body || ""), tag: "trellis-rem-" + c.taskId, renotify: true, icon: "assets/icons/icon-192.png", data: { local: true, taskId: c.taskId },
      actions: [{ action: "complete", title: IT("actDone", "Done") }, { action: "snooze", title: IT("actSnooze", "Snooze 10 min") }] }; // the Web Push reminders' actions (js/platform/web-push.js)
    nav.serviceWorker.ready.then(r => r.showNotification(String(c.title || "Trellis"), opts)).then(() => { W.notified.push(c.taskId); }, () => { try { new Notification(String(c.title || "Trellis"), { body: opts.body }); } catch (e) { /* */ } });
    return false;
  }
  Hooks.on("notify:show", showReminder);
  /** Apply what the service worker queued, oldest first: notification actions (Complete, Snooze 10 min) through the reminder
   *  alerts' own handlers (an action for a task that is closed or not here is dropped) and Quick add widget captures
   *  (quickAdd to the Inbox). → how many were applied */
  async function drain() {
    if (W.draining) return 0;
    W.draining = true; let n = 0;
    try {
      await ready();
      for (const [k, a] of await P.queue.all(G)) {
        const t = a && S.tasks[a.taskId];
        if (a && a.kind === "capture" && a.text) { const c = quickAdd(String(a.text).slice(0, 2000), { status: "inbox" }); if (c) { n++; W.applied.push({ action: "capture", id: c.id }); } }
        else if (t && isOpen(t) && (a.action === "complete" || a.action === "done" || a.action === "snooze")) {
          if (a.action !== "snooze") ACT["al-done"](null, null, { id: t.id });
          else ACT["al-snooze"](null, null, { id: t.id, task: t, v: String(a.min || 10) });
          n++; W.applied.push({ action: a.action, id: t.id });
        }
        await P.queue.del(G, k);
      }
    } catch (e) { /* IndexedDB unavailable */ } finally { W.draining = false; }
    return n;
  }

  /* ---------- background refresh, offline changes, badge ---------- */
  /** Register the periodic refresh where the browser allows it (installed, permission granted), at most every 12 hours.
   *  → "on" | "denied" | "unsupported" (PWAX.periodic) */
  async function setupPeriodic() {
    const r = await swReg().catch(() => null);
    if (!r || !r.periodicSync) return (W.periodic = "unsupported");
    try {
      const st = await nav.permissions.query({ name: "periodic-background-sync" });
      if (st.state !== "granted") return (W.periodic = "denied");
      await r.periodicSync.register(P.PERIODIC, { minInterval: 12 * 3600e3 }); return (W.periodic = "on");
    } catch (e) { return (W.periodic = "denied"); }
  }
  /** List the subscribed calendars (https and webcal addresses) for the service worker's refresh with no window open (kv
   * "feeds"); none while this device's data is encrypted: the worker has no key, so what it fetched would lie there plain. */
  const saveFeeds = () => P.kv.put(G, "feeds", (TrellisStorage.atRest() ? [] : S.settings.vxIcs || []).filter(f => f && /^(https|webcal):\/\//i.test(f.url || "")).map(f => ({ id: f.id, url: String(f.url).replace(/^webcal:/i, "https:") }))).catch(() => false);
  /** Use the calendars the service worker fetched while no window was open (kv "ics:<id>"), then drop them. → how many were used */
  async function ingest() {
    let n = 0; if (!G.VX || !VX.icsIngest) return 0;
    for (const [k, v] of await P.kv.list(G, "ics:").catch(() => [])) { if (v && VX.icsIngest(String(k).slice(4), v.text, v.at)) n++; await P.kv.del(G, k).catch(() => {}); }
    return n;
  }
  const runSync = why => { try { return TP() && TrellisPlatform.runSync ? TrellisPlatform.runSync(why) : null; } catch (e) { return null; } };
  /** A periodic refresh with this window open: a sync round, the calendar subscriptions, what the worker fetched, the badge. */
  async function periodic() {
    await ready(); W.ran.push("periodic"); runSync("periodic");
    if (G.VX && VX.icsRefreshAll) VX.icsRefreshAll(false);
    await ingest(); saveBadge(true); return "done";
  }
  /** Back online (the online event or Background Sync "trellis-flush"): send the queued changes with a sync round. */
  const flush = () => { W.ran.push("flush"); W.flushQueued = false; return runSync("online"); };
  const hasSync = () => { try { return !!(TP() && TrellisPlatform.syncConfig && TrellisPlatform.syncConfig().provider); } catch (e) { return false; } };
  /** A change made offline with sync on: ask for Background Sync so it goes out once the connection is back, even if this
   *  window is in the background by then. → true when registered */
  async function queueFlush() {
    if (nav.onLine !== false || W.flushQueued || !hasSync()) return false;
    const r = await swReg().catch(() => null); if (!r || !r.sync) return false;
    try { await r.sync.register(P.FLUSH); W.flushQueued = true; return true; } catch (e) { return false; }
  }
  G.addEventListener("online", () => { flush(); });
  /** Keep kv "badge" ({n, at, mode}) at the count Settings → App icon badge chose (VX.badge, js/views/logbook-and-badge.js),
   *  so the service worker can set it after a periodic refresh with no window open. */
  function saveBadge(force) {
    const b = G.VX && VX.badge, n = b && b.length ? b[b.length - 1] : null;
    if (n == null || (!force && n === W.badgeSaved)) return; W.badgeSaved = n;
    P.kv.put(G, "badge", { n, at: Date.now(), mode: S.settings.badgeCount || "today" }).catch(() => {});
  }
  /** Keep kv "widget-today" at the Today list (open tasks due or planned today or earlier, at most 8; nothing while App Lock
   *  is on) and Quick add's labels, and ask the worker to refresh the Windows widgets when it changed. */
  function saveWidgets(force) {
    const locked = document.documentElement.hasAttribute("data-lk") || (() => { try { return !!localStorage.getItem("trellis-lock-v1"); } catch (e) { return false; } })();
    const T = today(), on = d => d && dateOf(d) <= T;
    const items = locked ? [] : heldOut(all().filter(t => isOpen(t) && (on(t.due) || on(t.planned)))).sort((a, b) => String(a.due || a.planned).localeCompare(String(b.due || b.planned))).slice(0, 8).map(t => ({ title: t.title, when: fmtWhen(t.due || t.planned) }));
    const data = { title: IT("wToday", "Today"), empty: locked ? IT("wLocked", "Trellis is locked") : IT("wEmpty", "Nothing due today"), locked, items };
    const key = JSON.stringify(data); if (!force && key === W.widgetSaved) return; W.widgetSaved = key;
    P.kv.put(G, "widget-today", data).then(() => P.kv.put(G, "widget-labels", { placeholder: IT("wPh", "Call Ana tomorrow @phone"), add: IT("wAdd", "Add to Inbox") })).then(() => {
      if (swOn()) nav.serviceWorker.controller.postMessage({ type: P.MSG, what: "widgets" });
    }).catch(() => {});
  }
  let badgeT = null; Hooks.on("render:end", () => { clearTimeout(badgeT); badgeT = setTimeout(() => { saveBadge(false); saveWidgets(false); }, 1500); });

  /* ---------- persistent storage ---------- */
  const PKEY = "trellis-pwa-persist-v1";
  const asked = () => { try { return !!localStorage.getItem(PKEY); } catch (e) { return false; } };
  /** Ask the browser to keep Trellis's data (navigator.storage.persist): once, after the first real data is saved in the
   *  installed app (not the sample sandbox); force (the Settings button) asks now. → PWAX.persist: granted | denied |
   *  not-asked | unsupported */
  async function maybePersist(force) {
    const st = nav.storage; if (!st || !st.persist) return (W.persist = "unsupported");
    try { if (await st.persisted()) return (W.persist = "granted"); } catch (e) { /* ask below */ }
    if (!force && (!installed() || Sandbox.active || !Object.keys(S.tasks || {}).length)) return (W.persist = "not-asked");
    if (!force && asked()) return (W.persist = "denied");
    try { localStorage.setItem(PKEY, String(Date.now())); } catch (e) { /* asked again next time */ }
    let ok = false; try { ok = await st.persist(); } catch (e) { ok = false; }
    return (W.persist = ok ? "granted" : "denied");
  }
  Hooks.on("task:saved", () => { if (W.persist !== "granted" && W.persist !== "denied") maybePersist(false); queueFlush(); });
  const mb = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + " MB";
  /** The storage status line: kept or may be cleared, and how much is used. */
  function storeText() {
    const p = W.persist, e = W.est;
    const s = p === "granted" ? IT("persistOn", "This device keeps Trellis's data until you remove it.") : p === "unsupported" ? IT("persistNa", "This browser doesn't say whether it keeps Trellis's data. Export a backup now and then.") : IT("persistOff", "The browser may clear Trellis's data when the device runs low on space. Install Trellis and keep it, or export a backup now and then.");
    return e && e.quota ? s + " " + IT("used", "{used} of {quota} used.", { used: mb(e.usage || 0), quota: mb(e.quota) }) : s;
  }
  /** Refresh the persisted state and the usage estimate, then the status line if it is on screen. */
  async function refreshStore() {
    const st = nav.storage; if (!st) { W.persist = "unsupported"; return; }
    try { const kept = st.persisted ? await st.persisted() : false; W.persist = kept ? "granted" : !st.persist ? "unsupported" : asked() ? "denied" : "not-asked"; } catch (e) { /* */ }
    try { if (st.estimate) W.est = await st.estimate(); } catch (e) { /* */ }
    const el = document.getElementById("pwaStore"); if (el) el.textContent = storeText();
  }
  /** Settings → Data → Storage on this device. */
  const storageHTML = () => { refreshStore(); return `<p class="muted pwa-note" id="pwaStore" role="status">${esc(storeText())}</p>${W.persist !== "granted" && nav.storage && nav.storage.persist ? `<div><button type="button" class="btn sm" data-act="pwa-persist">${esc(IT("persistBtn", "Ask to keep Trellis's data"))}</button></div>` : ""}`; };
  ACT["pwa-persist"] = () => maybePersist(true).then(() => { toast(W.persist === "granted" ? IT("persistOn", "This device keeps Trellis's data until you remove it.") : IT("persistNo", "The browser said no. It may agree once Trellis is installed or used more often.")); if (G.refreshSettings) refreshSettings(); });

  /* ---------- title bar in the window controls overlay ---------- */
  /** The draggable title bar shown in the window controls overlay: the app's name and a search box that searches like the
   *  header's (#search). */
  function titlebar() {
    const wco = nav.windowControlsOverlay; if (!wco || document.getElementById("pwaTitlebar")) return false;
    const label = esc(IT("search", "Search"));
    document.body.insertAdjacentHTML("afterbegin", `<div id="pwaTitlebar" class="pwa-tb"><span class="pwa-tb-t">Trellis</span><input type="search" id="pwaTbQ" class="pwa-tb-q" placeholder="${label}" aria-label="${label}" autocomplete="off"></div>`);
    const q = document.getElementById("pwaTbQ");
    q.addEventListener("input", () => { const s = document.getElementById("search"); if (!s) return; s.value = q.value; s.dispatchEvent(new Event("input", { bubbles: true })); });
    q.addEventListener("keydown", e => { if (e.key === "Escape") { q.value = ""; q.dispatchEvent(new Event("input")); q.blur(); } });
    const upd = () => document.documentElement.classList.toggle("pwa-wco", !!wco.visible);
    wco.addEventListener("geometrychange", upd); upd(); return true;
  }

  /* ---------- Contact Picker for Assigned to / Waiting on ---------- */
  const contactsOk = () => has(nav, "contacts") && has(G, "ContactsManager") && !!nav.contacts.select;
  DRAWER_AFTER.push((t, d) => {
    if (!t || !d || !contactsOk()) return;
    const lab = d.querySelector('label[for="d-assignee"]'); if (!lab || lab.querySelector(".pwa-contact")) return;
    const l = esc(IT("contact", "Pick from contacts"));
    lab.insertAdjacentHTML("beforeend", ` <button type="button" class="icon-btn sm pwa-contact" data-act="pwa-contact" data-id="${esc(t.id)}" title="${l}" aria-label="${l}">${ic("person")}</button>`);
  });
  ACT["pwa-contact"] = async (el, e, c) => {
    const t = c && S.tasks[c.id]; if (!t || !contactsOk()) return;
    let got = null; try { got = await nav.contacts.select(["name", "email"], { multiple: false }); } catch (x) { return; }
    const p = got && got[0], name = p && ((p.name || [])[0] || (p.email || [])[0]); if (!name) return;
    updateTask(t.id, { assignee: ensurePerson(String(name).trim().slice(0, 120)) });
    if (G.renderDrawer) renderDrawer();
  };

  /* ---------- floating focus timer and notes (Document Picture-in-Picture, Chrome and Edge on desktop) ---------- */
  const pipOk = () => has(G, "documentPictureInPicture") && !!G.documentPictureInPicture.requestWindow;
  /** Open an always-on-top window (one at a time) with the page's styles and theme; fill(win) draws into it and returns a
   *  clean-up run when it closes. → the window, or null where the browser has no Document Picture-in-Picture */
  async function float(w, h, fill, o) {
    const popup = !pipOk() && !!(o && o.popup); if (!pipOk() && !popup) return null;
    if (W.pip) { try { W.pip.close(); } catch (e) { /* already closed */ } }
    // no Document Picture-in-Picture (Firefox, Safari): a small ordinary window where the caller allows it (not kept on top)
    const win = popup ? G.open("", "trellis-float", `popup,width=${w},height=${h}`) : await G.documentPictureInPicture.requestWindow({ width: w, height: h });
    if (!win) return null;
    if (popup) { win.document.title = (o && o.title) || "Trellis"; win.document.head.replaceChildren(); win.document.body.replaceChildren(); }
    W.pip = win; NoCode.install(win); // the same rule for text that becomes HTML there
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => win.document.head.appendChild(n.cloneNode(true)));
    win.document.documentElement.className = document.documentElement.className;
    [...document.documentElement.attributes].filter(a => a.name.startsWith("data-")).forEach(a => win.document.documentElement.setAttribute(a.name, a.value));
    win.document.body.className = "pwa-pip";
    const done = fill(win);
    win.addEventListener("pagehide", () => { if (done) done(); if (W.pip === win) W.pip = null; });
    if (popup) G.addEventListener("pagehide", () => { try { win.close(); } catch (e) { /* gone */ } }, { once: true });
    return win;
  }
  /** Float the focus timer: its phase, time and Start / Pause, kept in step with the timer (the buttons run its own handlers). */
  const floatTimer = () => float(240, 150, win => {
    const d = win.document;
    d.body.innerHTML = `<div class="pwa-pip-timer"><div class="section-t" id="pipPhase"></div><div class="timer" id="pipTime"></div><div class="pwa-pip-t muted" id="pipTask"></div><button type="button" class="btn primary sm" id="pipGo"></button></div>`;
    const draw = () => { const t = S.tasks[S.ui.focusTask]; d.getElementById("pipTime").textContent = pomoDisplay(); d.getElementById("pipPhase").textContent = POMO.mode === "work" ? IT("fFocus", "Focus") : IT("fBreak", "Break"); d.getElementById("pipTask").textContent = t ? t.title : ""; d.getElementById("pipGo").textContent = POMO.running ? IT("fPause", "Pause") : IT("fStart", "Start"); };
    d.getElementById("pipGo").addEventListener("click", () => { ACT["pomo-toggle"](); draw(); });
    draw(); const iv = setInterval(draw, 500); return () => clearInterval(iv);
  });
  /** Float a task's notes: a text box that saves through updateTask as you type, and follows changes made elsewhere. */
  const floatNotes = id => float(340, 300, win => {
    const d = win.document, t = S.tasks[id]; if (!t) return null;
    d.body.innerHTML = `<div class="pwa-pip-notes"><div class="section-t" id="pipTitle"></div><textarea class="ctl" id="pipNotes" aria-label="${esc(IT("fNotes", "Notes"))}"></textarea></div>`;
    const ta = d.getElementById("pipNotes"); d.getElementById("pipTitle").textContent = t.title; ta.value = t.notes || "";
    let tm = null; ta.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => { if (S.tasks[id]) updateTask(id, { notes: ta.value }); }, 400); });
    const off = Store.on("change", () => { const x = S.tasks[id]; if (x && d.activeElement !== ta && (x.notes || "") !== ta.value) ta.value = x.notes || ""; });
    return () => { clearTimeout(tm); if (S.tasks[id] && ta.value !== (S.tasks[id].notes || "")) updateTask(id, { notes: ta.value }); off(); };
  });
  const stickyOf = id => (S.settings.stickies || []).find(x => x && x.id === id) || null;
  /** Float a sticky note (TickTick's floating sticky notes; the Stickies page, S.settings.stickies): its title and text in a
   *  small window on top, in the sticky's colour, saved as you type and following edits made elsewhere. Browsers without
   *  Document Picture-in-Picture get a small ordinary window instead. */
  const floatSticky = id => float(300, 260, win => {
    const d = win.document, st = stickyOf(id); if (!st) return null;
    d.body.innerHTML = `<div class="pwa-pip-notes pwa-pip-sticky"><input class="ctl" id="pipStTitle" maxlength="100" aria-label="${esc(IT("fStTitle", "Sticky title"))}"><textarea class="ctl" id="pipStBody" aria-label="${esc(IT("fStBody", "Sticky note"))}"></textarea></div>`;
    d.body.style.background = st.color || "#F5C443"; d.body.style.color = "#17201B";
    const ti = d.getElementById("pipStTitle"), ta = d.getElementById("pipStBody"); ti.value = st.title || ""; ta.value = st.body || "";
    let tm = null; const save = () => { const x = stickyOf(id); if (!x || (x.title === ti.value.slice(0, 100) && x.body === ta.value)) return; x.title = ti.value.slice(0, 100); x.body = ta.value; saveSettings(); };
    const later = () => { clearTimeout(tm); tm = setTimeout(save, 400); };
    ti.addEventListener("input", later); ta.addEventListener("input", later);
    const follow = () => { const x = stickyOf(id); if (!x) { try { win.close(); } catch (e) { /* gone */ } return; } if (d.activeElement !== ti && ti.value !== (x.title || "")) ti.value = x.title || ""; if (d.activeElement !== ta && ta.value !== (x.body || "")) ta.value = x.body || ""; d.body.style.background = x.color || "#F5C443"; };
    const off = Hooks.on("settings:saved", follow);
    return () => { clearTimeout(tm); save(); if (typeof off === "function") off(); };
  }, { popup: true, title: (stickyOf(id) || {}).title || IT("fStTitle", "Sticky title") });
  /** The Float button (an icon button running act, for task id when given). */
  const floatBtn = (act, id, label) => `<button type="button" class="icon-btn sm pwa-float" data-act="${act}"${id ? ` data-id="${esc(id)}"` : ""} title="${esc(label)}" aria-label="${esc(label)}">${ic("arrowr")}</button>`;
  AFTER.push(() => { // a Float button on the focus timer card
    if (!pipOk()) return;
    document.querySelectorAll("#viewBody .card.pomo").forEach(c => { if (!c.querySelector(".pwa-float")) c.insertAdjacentHTML("beforeend", floatBtn("pwa-float-timer", null, IT("fTimer", "Float the timer in a small window on top"))); });
  });
  DRAWER_AFTER.push((t, d) => { // and on the drawer's notes
    if (!t || !d || !pipOk()) return;
    const h = [...d.querySelectorAll(".section-t > span:first-child")].find(x => x.textContent.trim() === "Notes");
    if (h && !h.parentNode.querySelector(".pwa-float")) h.insertAdjacentHTML("afterend", floatBtn("pwa-float-notes", t.id, IT("fNotesBtn", "Float these notes in a small window on top")));
  });
  AFTER.push(m => { // and on each sticky (Stickies page): kept on top where the browser can, a small window elsewhere
    if (!m || m.kind !== "pl-stickies" || !G.open) return;
    document.querySelectorAll("#viewBody .pl-sticky[data-sticky] .pl-st-foot .hstack").forEach(h => { if (!h.querySelector(".pwa-float")) h.insertAdjacentHTML("afterbegin", floatBtn("pwa-float-sticky", h.closest(".pl-sticky").dataset.sticky, IT("fStickyBtn", "Float this sticky in a small window on top"))); });
  });
  ACT["pwa-float-sticky"] = (el, e, c) => floatSticky(c.id).then(w => { if (!w) toast(IT("fFail", "The floating window could not open.")); }, () => toast(IT("fFail", "The floating window could not open.")));
  ACT["pwa-float-timer"] = () => floatTimer().catch(() => toast(IT("fFail", "The floating window could not open.")));
  ACT["pwa-float-notes"] = (el, e, c) => floatNotes(c.id).catch(() => toast(IT("fFail", "The floating window could not open.")));

  /* ---------- Settings → About → Installed app ---------- */
  /** The capabilities the installed app uses: [id, label, available here, where it works]. */
  function caps() {
    const SWR = G.ServiceWorkerRegistration && G.ServiceWorkerRegistration.prototype, inst = installed();
    const dsk = IT("bDesktop", "Chrome and Edge on desktop"), all = IT("bAll", "All current browsers");
    return [
      ["installed", IT("cInstalled", "Installed as an app"), inst, IT("bInstalled", "Chrome, Edge and Samsung Internet; Safari with Add to Dock or Add to Home Screen")],
      ["offline", IT("cOffline", "Works offline"), swOn(), all],
      ["share", IT("cShare", "Share text, links, images, PDFs and text files to Trellis"), inst && swOn(), IT("bShare", "Chrome and Edge on Android, ChromeOS and Windows; Samsung Internet")],
      ["files", IT("cFiles", "Open .md, .txt, .ics, .csv, .json and .taskpaper files with Trellis"), has(G, "launchQueue") && has(G.LaunchParams && G.LaunchParams.prototype, "files"), dsk],
      ["launch", IT("cLaunch", "Links and shortcuts open in the window that is already open"), has(G, "launchQueue"), dsk],
      ["shortcuts", IT("cShortcuts", "App icon shortcuts: quick add, mind sweep, weekly review, calendar, search, new page"), inst, IT("bShortcuts", "Chrome and Edge (right-click the icon); Android (touch and hold it)")],
      ["actions", IT("cActions", "Done and Snooze on reminder notifications"), !!G.Notification && (Notification.maxActions || 0) > 0, IT("bActions", "Chrome and Edge")],
      ["periodic", IT("cPeriodic", "Calendars and sync refreshed in the background"), has(SWR, "periodicSync") && W.periodic === "on", IT("bPeriodic", "Chrome and Edge, installed and used often")],
      ["bgsync", IT("cBgSync", "Changes made offline sent when the connection is back"), has(SWR, "sync"), IT("bChromium", "Chrome and Edge")],
      ["persist", IT("cPersist", "Data kept when the device runs low on space"), W.persist === "granted", all],
      ["wco", IT("cWco", "Title bar with search (window controls overlay)"), has(nav, "windowControlsOverlay"), dsk],
      ["badge", IT("cBadge", "Count on the app icon"), has(nav, "setAppBadge"), IT("bBadge", "Chrome and Edge on Windows and macOS; Safari on macOS and iOS 16.4 or later")],
      ["folder", IT("cFolder", "Backups and Obsidian vaults in a folder you choose"), has(G, "showDirectoryPicker"), dsk],
      ["contacts", IT("cContacts", "People from your contacts for Waiting on"), contactsOk(), IT("bContacts", "Chrome on Android")],
      ["push", IT("cPush", "Reminders with Trellis closed (Web Push, needs a sync server)"), has(G, "PushManager"), IT("bPush", "Chrome, Edge and Firefox; Safari 16.4 or later")],
      ["wake", IT("cWake", "Screen kept on during focus sessions"), has(nav, "wakeLock"), all],
      ["shareOut", IT("cShareOut", "Share from Trellis to other apps"), has(nav, "share"), IT("bShareOut", "Safari; Chrome and Edge on Android, ChromeOS, Windows and macOS")],
      ["scan", IT("cScan", "Scan pairing codes with the camera"), has(G, "BarcodeDetector"), IT("bScan", "Chrome on Android, ChromeOS and macOS")],
      ["pip", IT("cPip", "Floating focus timer and notes, always on top"), pipOk(), dsk],
      ["widgets", IT("cWidgets", "Widgets: Today and Quick add"), inst && /Windows/.test(nav.userAgent || "") && /Edg\//.test(nav.userAgent || ""), IT("bWidgets", "Edge on Windows 11 (Widgets board, experimental)")],
    ];
  }
  /** Settings → About → Installed app: whether Trellis is installed, the badge it shows, and the capability table. */
  function sectionHTML() {
    const inst = installed(), b = G.VX && VX.badge && VX.badge.length ? VX.badge[VX.badge.length - 1] : null;
    const state = (id, ok) => (ok ? (id === "periodic" || id === "persist" || id === "installed" ? IT("sOn", "On") : IT("sYes", "Available")) : !inst && (id === "share" || id === "shortcuts" || id === "periodic") ? IT("sAfter", "After you install Trellis") : id === "persist" && W.persist !== "unsupported" ? IT("sNotYet", "Not yet") : IT("sNo", "Not in this browser"));
    const rows = caps().map(([id, label, ok, where]) => `<tr data-cap="${id}" class="${ok ? "on" : ""}"><td>${esc(label)}<div class="muted pwa-b">${esc(where)}</div></td><td class="pwa-s">${esc(state(id, ok))}</td></tr>`).join("");
    return `<p class="muted pwa-note">${esc(inst ? IT("subIn", "Trellis runs as an installed app here. These are the device features it uses, and whether this browser has them.") : IT("subOut", "Install Trellis from the browser's menu (Install, Add to Dock or Add to Home Screen) to use more of these."))}</p>`
      + (b != null && has(nav, "setAppBadge") ? `<p class="muted pwa-note" data-pwa-badge="${b}">${esc(IT("badgeNow", "The app icon badge shows {count} now (Settings → App icon badge).", { count: b }))}</p>` : "")
      + `<div class="pwa-scroll"><table class="pwa-caps"><thead><tr><th>${esc(IT("hCap", "Feature"))}</th><th>${esc(IT("hHere", "Here"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  /** A message from the service worker ({type: "trellis-pwa", what}): queued actions, a periodic refresh or a flush. */
  function onMessage(d) {
    const what = d && d.what;
    return what === "queue" ? drain() : what === "periodic" ? periodic() : what === "flush" ? flush() : null;
  }
  addStyle(`.pwa-note{font-size:12.5px;margin:0}.pwa-scroll{overflow-x:auto}.pwa-caps{width:100%;border-collapse:collapse;font-size:13px}
  .pwa-caps th,.pwa-caps td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}.pwa-caps .pwa-b{font-size:11.5px}
  .pwa-caps .pwa-s{white-space:nowrap;color:var(--muted)}.pwa-caps tr.on .pwa-s{color:var(--ok)}.pwa-tb{display:none}
  @media (display-mode: window-controls-overlay){.pwa-tb{display:flex;position:fixed;left:env(titlebar-area-x,0);top:env(titlebar-area-y,0);width:env(titlebar-area-width,100%);height:env(titlebar-area-height,33px);align-items:center;gap:10px;padding:0 10px;box-sizing:border-box;background:var(--surface-2);border-bottom:1px solid var(--line);z-index:50;-webkit-app-region:drag;app-region:drag;user-select:none;-webkit-user-select:none}
  .pwa-pip{margin:0;padding:10px;background:var(--bg);color:var(--fg);font-family:var(--f-body)}.pwa-pip-timer{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}.pwa-pip-timer .timer{font-size:34px}.pwa-pip-t{font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pwa-pip-notes{display:flex;flex-direction:column;gap:6px;height:calc(100vh - 20px)}.pwa-pip-notes textarea{flex:1;resize:none;width:100%;box-sizing:border-box}.card.pomo .pwa-float{margin-left:4px}
  .pwa-tb-t{font:600 13px var(--f-display);color:var(--fg)}.pwa-tb-q{-webkit-app-region:no-drag;app-region:no-drag;flex:0 1 320px;min-width:0;margin-left:auto;font:inherit;font-size:12.5px;color:var(--fg);background:var(--surface);border:1px solid var(--line);border-radius:7px;padding:3px 9px}}`);

  whenReady(() => { drain(); ingest(); saveFeeds(); setupPeriodic(); maybePersist(false); titlebar(); saveBadge(true); saveWidgets(true); refreshStore(); });
  Hooks.on("settings:saved", () => { saveFeeds(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) drain(); });
  Object.assign(W, { quickEntry, floatSticky, launch, launchURL, params, openFiles, takeShare, drain, onMessage, sectionHTML, storageHTML, caps, installed, showReminder, maybePersist, saveBadge, saveWidgets, saveFeeds, ingest, periodic, flush, queueFlush, setupPeriodic, titlebar, kindOf, floatTimer, floatNotes });
})();
