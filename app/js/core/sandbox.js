/* Sandbox: sample data in memory, never saved or synced, with Reset and Exit (W5BUI.enterSandbox; Sandbox.active; prefix w5b).
 * Loaded by a classic script tag in index.html. While open, the Store writes to a no-op backend (Sandbox.useStore), so
 * nothing reaches the library or sync; backups, live upload / push and page storage check Sandbox.active.
 * ACT: w5b-sb-open, w5b-sb-go, w5b-sb-reset, w5b-sb-exit. Settings: the "Sandbox (sample data)"
 * section. Tests: test/wave5-big.smoke.js. */
"use strict";
(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { $1, IT, TS, clone, fixTitle, leaveOwn, pickPrefs } = W._h;
  /* 2. Sandbox (Mindwtr A18): sample data in memory; nothing is saved or synced; Reset and Exit (Exit reloads). */
  const NOOP_STORE = { kind: "sandbox", putTask() {}, deleteTask() {}, putProject() {}, deleteProject() {}, putSettings() {}, flush() {} };
  /** The sandbox's settings: the defaults with the user's GTD, appearance, calendar, language, quick-add and priority
   * preferences kept, and no areas, people, filters or workspaces. */
  function sandboxSettings() {
    const real = clone(S.settings) || {}; const base = typeof defaultSettings === "function" ? defaultSettings() : {};
    const keep = pickPrefs(real); ["tagColors", "language", "timeZone", "quickAddMode", "priorityStyle", "dateFormat", "weekStart"].forEach(k => { if (real[k] !== undefined) keep[k] = real[k]; });
    return Object.assign(base, keep, { areas: [], people: [], filters: [], workspaces: [], inboxSections: [], syncedPlugins: [], bgPhotos: real.bgPhotos || [] });
  }
  function fillSandbox() { Store.withOrigin("sandbox", fillSandboxNow); } // js/core/store.js origin
  /** Fill the in-memory store with the sample library (ACT.examples), three extra tasks and the localised checklists
   * (W6U_SB_FILL). */
  function fillSandboxNow() {
    Store.replaceAll({ tasks: {}, projects: {}, pages: {}, settings: sandboxSettings() }); // wave 9: document pages are a record collection too
    try { if (typeof ACT.examples === "function") ACT.examples(); } catch (e) { console.error(e); }
    const extra = [["Sketch the garden plan", "next", ["home"]], ["Reply to the venue about dates", "waiting", []], ["Renew the passport", "next", ["errands"]]];
    extra.forEach(([title, status, contexts]) => createTask({ title, status, contexts, tags: ["example"], assignee: status === "waiting" ? "Priya" : "" }));
    try { if (typeof window.W6U_SB_FILL === "function") window.W6U_SB_FILL(); } catch (e) { console.error(e); } // wave 6: localised samples with checklists (js/core/sandbox-samples.js)
  }
  /** Open the sandbox (refused while a sync runs): save pending edits, flush the real store, switch to a no-op store,
   * clear the selection and filters, fill the samples, show the banner and go to the Inbox. */
  function enterSandbox() {
    if (W.sandbox) return;
    if (typeof _syncInFlight !== "undefined" && _syncInFlight) { toast(IT("sbWait", "A sync is running. Try again in a moment.")); return; }
    leaveOwn();
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { if (S.tasks[id]) saveTask(S.tasks[id]); }); } catch (e) {}
    try { const c = TS() && TS().current; if (c && c.flush) c.flush(); } catch (e) {}
    W.sandbox = true; // Sandbox.active (js/core/core-persist.js): what the stores, sync and backups check
    W.realStore = Sandbox.useStore(NOOP_STORE);
    try { if (W.realStore && W.realStore.subscribe) W.realStore.subscribe(() => {}); } catch (e) {}
    if (typeof closeDrawer === "function" && S.openId) closeDrawer();
    S.sel.clear(); S.ui.areaFilter = {};
    fillSandbox();
    document.body.classList.add("w5b-sb-on"); banner(); fixTitle();
    if (typeof closeModal === "function") closeModal();
    go("inbox"); toast(IT("sbOn", "Sandbox open. Edits here are temporary and never sync."));
  }
  /** Show (or, outside the sandbox, remove) the sandbox banner with Reset and Exit. */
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
  // no sync in the sandbox (Sandbox.active also stops recovery snapshots and reminders: js/io/recovery-snapshots.js, js/tasks/reminders.js)
  Hooks.on("sync:before", c => {
    if (!Sandbox.active) return;
    try { c.result = Promise.reject({ code: "sandbox", message: IT("sbNoSync", "Sync is off in the sandbox.") }); } catch (e) { console.error(e); c.result = Promise.reject(e); }
    return false;
  });
  SETTINGS_SECTIONS.push({ id: "w5b-sandbox", title: () => IT("sbSection", "Sandbox (sample data)"), html: () => `<p class="muted w5b-small">${esc(IT("sbHelp", "Try Trellis, record a video or take screenshots with fictional sample data. Your library stays separate: nothing you do in the sandbox is saved or synced."))}</p>
    <div class="fl-inline">${W.sandbox ? `<button type="button" class="btn" data-act="w5b-sb-reset">${esc(IT("sbReset", "Reset"))}</button><button type="button" class="btn primary" data-act="w5b-sb-exit">${esc(IT("sbExit", "Exit"))}</button>` : `<button type="button" class="btn" data-act="w5b-sb-open">${esc(IT("sbOpen", "Open sandbox…"))}</button>`}</div>` });
  // Integrations that would reach outside stay off in the sandbox.
  const sbGuard = fn => function () { if (W.sandbox) return Promise.reject({ code: "sandbox", message: IT("sbNoSync", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); };
  if (typeof Sources !== "undefined") {
    if (Sources.cal && typeof Sources.cal.run === "function") Sources.cal.run = sbGuard(Sources.cal.run);
    Object.values(Sources.SOURCES || {}).forEach(d => ["fetch", "close", "reopen"].forEach(k => { if (typeof d[k] === "function" && !d["w5b" + k]) { d[k] = sbGuard(d[k]); d["w5b" + k] = true; } }));
  }
  Object.assign(W._h, { sbGuard, banner });

  addStyle(`
    #w5bSandbox{position:sticky;top:0;z-index:60;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 12px;background:var(--warn);color:#1a1a1a;font-size:13px}
    #w5bSandbox .w5b-sb-t{flex:1 1 200px;min-width:0}
  `);
})();
