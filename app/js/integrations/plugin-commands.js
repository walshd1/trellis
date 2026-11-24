/* Plug-in commands in the palette and task menu, and the plug-in catalogue in Settings (W7D; prefix w7d). */
"use strict";
(() => {
  if (!window.W7D) return;
  const W = W7D;
  const IT = LXP("w7d.");
  const { refresh, say, msgHTML, cat } = W._h;

  /* ======================================================================
     3. PLUG-IN COMMANDS EVERYWHERE (OmniFocus 60)
        trellis.command(id, label, fn, {context: "task"}) also puts the command in the task context menu (fn gets the
        task). Every running plug-in's commands — the device's own and allowed shared ones — are in the command palette
        ("Commands"), get a rebindable key action ("Plug-in: …" in Settings → Keyboard), and are listed with run buttons in
        Settings → Integrations → Plug-in commands.
     ====================================================================== */
  const OP = () => window.OrgPlugins || null;
  const cmdList = () => { const o = OP(); if (!o || !o.running) return []; const out = []; Object.keys(o.running).forEach(pid => { const r = o.running[pid]; (r.commands || []).forEach(c => out.push({ pid, id: c.id, label: c.label, context: c.context || "", name: r.name || "" })); }); return out; };
  W.cmdList = cmdList;
  function runCommand(pid, cid, data) {
    const o = OP(); const r = o && o.running && o.running[pid]; if (!r || !(r.commands || []).some(c => c.id === cid)) return false;
    try { r.frame.contentWindow.postMessage({ oxEvent: "command:" + cid, data: data == null ? null : JSON.parse(JSON.stringify(data)) }, "*"); } catch (e) { return false; }
    W.lastRun = pid + "|" + cid; return true;
  }
  W.runCommand = runCommand;
  const keyId = (pid, cid) => "plg." + pid + "." + cid;
  const curTaskData = () => { const id = S.openId || (typeof kbCurrentId === "function" ? kbCurrentId() : null); const t = id && S.tasks[id]; return t && typeof OrgX !== "undefined" ? OrgX.pluginTask(t, S.projects) : null; };
  function registerKeys() {
    if (!window.UX || typeof UX.addKeyActions !== "function") return;
    UX.addKeyActions(cmdList().map(c => [keyId(c.pid, c.id), "Plug-in: " + c.label, () => runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) ? undefined : false, () => IT("keyLabel", "Plug-in: {label}", { label: c.label })]), {});
  }
  // Keys bound to plug-in commands that this page has not seen yet (plug-ins start a moment after load): register them
  // from settings.keyMap so the key works as soon as the plug-in is running.
  function registerBoundKeys() {
    if (!window.UX || typeof UX.addKeyActions !== "function") return;
    const km = S.settings.keyMap || {};
    UX.addKeyActions(Object.keys(km).filter(k => /^plg\.[^.]+\..+/.test(k)).map(k => { const m = /^plg\.([^.]+)\.(.+)$/.exec(k); return [k, "Plug-in: " + m[2], () => { const c = cmdList().find(x => x.pid === m[1] && x.id === m[2]); return c && runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) ? undefined : false; }, () => { const c = cmdList().find(x => x.pid === m[1] && x.id === m[2]); return IT("keyLabel", "Plug-in: {label}", { label: c ? c.label : m[2] }); }]; }), {});
  }
  if (OP() && OP().API) {
    const API = OP().API;
    const cmd0 = API.command;
    API.command = function (args, r) { const res = cmd0.apply(this, arguments); setTimeout(registerKeys, 0); return res; };
    API["command.options"] = ([id, o], r) => { id = String(id).slice(0, 40); const c = (r.commands || []).find(x => x.id === id); if (!c) throw new Error("unknown command " + id); c.context = o && o.context === "task" ? "task" : ""; if (/^settings/.test(String(S.route || ""))) refresh(); return true; };
    API["view.sort"] = ([k]) => { const ok = typeof SORTS !== "undefined" ? SORTS.map(x => x[0]) : ["default", "due", "priority", "title"]; if (!ok.includes(k)) throw new Error("sort must be one of " + ok.join(", ")); const v = typeof curView === "function" ? curView() : String(S.route || ""); if (typeof lpSet === "function") lpSet("sort:" + v, k === "default" ? null : k); if (typeof renderBody === "function") renderBody(); return { view: v, sort: k }; };
    API["app.today"] = () => today();
    API["tasks.completed"] = ([q]) => {
      q = q && typeof q === "object" ? q : {}; const T = today(); const day = t => (t.completedAt ? (typeof dayOfMs === "function" ? dayOfMs(t.completedAt) : localDay(t.completedAt)) : null);
      let from = null, to = null;
      if (q.today) from = to = T;
      if (q.olderThanDays != null) { const n = Math.max(0, Math.min(36500, Math.round(+q.olderThanDays) || 0)); to = addDays(T, -n - 1); }
      if (typeof q.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q.from)) from = q.from;
      if (typeof q.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) to = q.to;
      return all().filter(t => t.status === "done" && !t.deletedAt && t.completedAt).filter(t => { const d = day(t); return d && (!from || d >= from) && (!to || d <= to); }).slice(0, 500).map(t => Object.assign(OrgX.pluginTask(t, S.projects), { completedOn: day(t) }));
    };
    API["tasks.archive"] = ([ids], r) => { const list = (Array.isArray(ids) ? ids : [ids]).slice(0, 500).map(String); let n = 0; list.forEach(id => { const t = S.tasks[id]; if (t && !t.deletedAt && t.status === "done" && typeof archiveTask === "function") { archiveTask(id); n++; } }); return n; };
  }
  function localDay(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  const BOOT7 = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="w7"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;var oc=t.command;t.command=function(id,label,fn,o){var r=oc(id,label,fn);if(o&&typeof o==="object")c("command.options",[String(id),{context:String(o.context||"")}]);return r;};
t.view={sort:function(k){return c("view.sort",[String(k)])}};t.app={today:function(){return c("app.today",[])}};
t.tasks.completed=function(q){return c("tasks.completed",[q||{}])};t.tasks.archive=function(ids){return c("tasks.archive",[ids])};})();`;
  window.OXPLG_BOOT = String(window.OXPLG_BOOT || "") + "\n" + BOOT7;
  // command palette: refresh our entries in window.PAL_EXTRA every time the palette opens
  const palEntries = () => cmdList().map(c => ({ w7d: true, group: "Commands", label: c.label, hint: IT("palHint", "Plug-in {name}", { name: c.name }), run: () => runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) }));
  function palSync() { const cur = (window.PAL_EXTRA || []).filter(x => !x.w7d); window.PAL_EXTRA = cur.concat(palEntries()); }
  W.palSync = palSync;
  const wrapPalette = () => { if (typeof window.openPalette !== "function" || window.openPalette.w7d) return; const o = window.openPalette; const f = function () { palSync(); return o.apply(this, arguments); }; f.w7d = true; window.openPalette = f; try { if (typeof openPalette !== "undefined") openPalette = f; } catch (e) {} }; // eslint-disable-line no-global-assign
  wrapPalette();
  if (ACT["palette"]) { const o = ACT["palette"]; ACT["palette"] = function () { palSync(); return o.apply(this, arguments); }; }
  // task context menu (js/tasks/interact.js → taskMenuExtrasHTML / runTaskMenuExtra, defined in js/tasks/outline.js)
  if (typeof taskMenuExtrasHTML === "function") {
    const h0 = taskMenuExtrasHTML;
    taskMenuExtrasHTML = function (t, mb) { // eslint-disable-line no-global-assign
      let h = h0.apply(this, arguments) || "";
      const cs = cmdList().filter(c => c.context === "task");
      if (cs.length && typeof mb === "function") h += "<hr>" + cs.map(c => mb("w7d-plg", esc(c.label), "bolt", `data-v="${esc(c.pid + "|" + c.id)}" title="${esc(IT("palHint", "Plug-in {name}", { name: c.name }))}"`)).join("");
      return h;
    };
  }
  if (typeof runTaskMenuExtra === "function") {
    const r0 = runTaskMenuExtra;
    runTaskMenuExtra = function (cm, v, ids) { // eslint-disable-line no-global-assign
      if (cm === "w7d-plg") { const [pid, cid] = String(v || "").split("|"); const t = S.tasks[ids && ids[0]]; runCommand(pid, cid, t ? OrgX.pluginTask(t, S.projects) : null); return true; }
      return r0.apply(this, arguments);
    };
  }
  SETTINGS_SECTIONS.push({ id: "w7d-plgcmd", title: () => IT("cmdTitle", "Plug-in commands"), html: () => {
    const list = cmdList(); const eff = id => (window.UX && UX.effKey ? UX.effKey(id) : "");
    if (!list.length) return `<p class="muted w7d-small">${esc(IT("cmdNone", "No plug-in commands yet. Commands of running plug-ins (your own and shared ones you allowed) appear here, in the command palette (Ctrl+K) and, when a plug-in asks for it, in the task menu."))}</p>`;
    return `<p class="muted w7d-small">${esc(IT("cmdHelp", "Run a command here, from the command palette (Ctrl+K) or with a key. Commands marked “task menu” also appear when you right-click a task."))}</p><div class="stack w7d-cmds">${list.map(c => { const k = eff(keyId(c.pid, c.id)); const rec = window.UX && UX.rec === keyId(c.pid, c.id); return `<div class="hstack w7d-cmd" data-cmd="${esc(c.id)}"><span class="w7d-cmd-l"><b>${esc(c.label)}</b> <span class="muted w7d-small">${esc(c.name)}${c.context === "task" ? " · " + esc(IT("cmdTaskMenu", "task menu")) : ""}</span></span><span class="sp"></span><button type="button" class="btn sm" data-act="ox-plg-run" data-id="${esc(c.pid)}" data-v="${esc(c.id)}">${esc(IT("cmdRun", "Run"))}</button><button type="button" class="btn sm" data-act="ux-rebind" data-v="${esc(keyId(c.pid, c.id))}" title="${esc(IT("cmdKeyT", "Set a keyboard shortcut"))}">${esc(rec ? IT("cmdKeyRec", "Press a key…") : k ? IT("cmdKey", "Key: {key}", { key: k }) : IT("cmdNoKey", "Add a key"))}</button></div>`; }).join("")}</div>`;
  } });
  cat("w7d-plgcmd", "integrations");
  // org-extra's ox-plg-run only finds the device's own plug-ins' frames through running[], which also holds shared ones
  ACT["ox-plg-run"] = el => { runCommand(el.dataset.id, el.dataset.v, null); };
  whenReady(() => { registerBoundKeys(); registerKeys(); wrapPalette(); });

  /* ======================================================================
     4. PLUG-IN CATALOGUE (SP-D15): example plug-ins shipped with Trellis and reviewed in this repository. Installing one
        adds it to this device's plug-ins (same sandboxed iframe and checked API as pasted code) after you read the code.
     ====================================================================== */
  const CATALOG = [
    { key: "sort-priority", v: 1, name: () => IT("catSortN", "Sort by priority"), desc: () => IT("catSortD", "A command that sorts the list you are looking at by priority (highest first). Change it back in the list's View menu."),
      code: `// Sort by priority (Trellis catalogue, v1)
trellis.command("sort-priority", "Sort this list by priority", async () => {
  await trellis.view.sort("priority");
  trellis.toast("Sorted by priority");
});` },
    { key: "archive-old", v: 1, name: () => IT("catArchN", "Archive done older than N days"), desc: () => IT("catArchD", "Asks for a number of days and archives the tasks you completed before then."),
      code: `// Archive done tasks older than N days (Trellis catalogue, v1)
trellis.command("archive-old", "Archive done tasks older than N days", async () => {
  const v = await trellis.ui.prompt("Archive old done tasks", "Archive tasks completed more than this many days ago:", "30");
  if (v == null) return;
  const days = Math.round(Number(v));
  if (!(days >= 0)) { await trellis.ui.alert("Archive old done tasks", "Enter a number of days, e.g. 30."); return; }
  const old = await trellis.tasks.completed({ olderThanDays: days });
  const n = old.length ? await trellis.tasks.archive(old.map(t => t.id)) : 0;
  trellis.toast("Archived " + n + (n === 1 ? " task" : " tasks"));
});` },
    { key: "daily-summary", v: 1, name: () => IT("catSumN", "Daily summary"), desc: () => IT("catSumD", "Shows what you finished today and what is still due or planned for today."),
      code: `// Daily summary (Trellis catalogue, v1)
trellis.command("daily-summary", "Daily summary", async () => {
  const today = await trellis.app.today();
  const done = await trellis.tasks.completed({ today: true });
  const open = (await trellis.tasks.list("")).filter(t => !t.done && ((t.due && t.due.slice(0, 10) <= today) || (t.planned && t.planned.slice(0, 10) <= today)));
  const lines = ["Done today: " + done.length].concat(done.slice(0, 10).map(t => "✓ " + t.title), ["", "Still due or planned: " + open.length], open.slice(0, 10).map(t => "• " + t.title));
  await trellis.ui.alert("Daily summary " + today, lines.join("\\n"));
});` },
    { key: "snooze-week", v: 1, name: () => IT("catSnoozeN", "Snooze a week"), desc: () => IT("catSnoozeD", "Adds “Snooze a week” to the task menu (right-click a task): the task starts again in 7 days."),
      code: `// Snooze a week (Trellis catalogue, v1): a task-menu command
trellis.command("snooze-week", "Snooze a week", async t => {
  if (!t) { trellis.toast("Right-click a task and choose Snooze a week."); return; }
  const today = await trellis.app.today();
  const base = t.start && t.start.slice(0, 10) > today ? t.start.slice(0, 10) : today;
  const d = new Date(base + "T12:00:00"); d.setDate(d.getDate() + 7);
  const s = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  await trellis.tasks.update(t.id, { start: s });
  trellis.toast("Snoozed until " + s);
}, { context: "task" });` },
  ];
  W.CATALOG = CATALOG;
  const PKEY = "trellis-plugins-v1";
  const pstate = () => { try { return JSON.parse(localStorage.getItem(PKEY) || "null") || { enabled: false, list: [] }; } catch (e) { return { enabled: false, list: [] }; } };
  const psave = s => { try { localStorage.setItem(PKEY, JSON.stringify(s)); return true; } catch (e) { return false; } };
  const ui = () => (S.ui.w7d = S.ui.w7d || {});
  ACT["w7d-cat-install"] = el => {
    const c = CATALOG.find(x => x.key === el.dataset.v); if (!c) return;
    if (ui().catConfirm !== c.key) { ui().catConfirm = c.key; refresh(); return; }
    ui().catConfirm = null;
    const s = pstate(); const id = "cat-" + c.key; const ex = s.list.find(p => p.id === id);
    if (ex) Object.assign(ex, { code: c.code, name: c.name(), catalog: c.key, v: c.v }); else s.list.push({ id, name: c.name(), code: c.code, on: true, catalog: c.key, v: c.v });
    if (!psave(s)) { say("cat", IT("catSaveFail", "Couldn't save the plug-in on this device."), "err"); return; }
    if (OP() && OP().sync) OP().sync();
    say("cat", s.enabled ? IT("catInstalled", "{name} is installed and running.", { name: c.name() }) : IT("catInstalledOff", "{name} is installed. Turn on “Allow plugins on this device” above to run it.", { name: c.name() }), "ok");
  };
  ACT["w7d-cat-remove"] = el => { const s = pstate(); s.list = s.list.filter(p => p.id !== "cat-" + el.dataset.v); psave(s); if (OP() && OP().sync) OP().sync(); refresh(); };
  SETTINGS_SECTIONS.push({ id: "w7d-catalog", title: () => IT("catTitle", "Plug-in catalogue"), html: () => {
    const s = pstate(); const u = ui();
    return `<p class="muted w7d-small">${esc(IT("catHelp", "Example plug-ins that come with Trellis. Each one runs like a plug-in you paste: in a sandbox, with only the task API, and only after you read the code and install it on this device."))}</p>
      <div class="stack w7d-cat">${CATALOG.map(c => { const inst = s.list.find(p => p.id === "cat-" + c.key); const old = inst && (inst.v || 0) < c.v; const conf = u.catConfirm === c.key;
        return `<div class="card w7d-cat-item" data-cat="${esc(c.key)}"><div class="hstack"><b>${esc(c.name())}</b><span class="sp"></span>${inst ? `<span class="chip on">${esc(old ? IT("catOld", "update available") : IT("catIsInst", "installed"))}</span>` : ""}${!inst || old || conf ? `<button type="button" class="btn sm ${conf ? "primary" : ""}" data-act="w7d-cat-install" data-v="${esc(c.key)}">${esc(conf ? IT("catConfirm", "I read the code: install") : old ? IT("catUpdate", "Review update") : IT("catInstall", "Review and install"))}</button>` : ""}${inst ? `<button type="button" class="btn sm" data-act="w7d-cat-remove" data-v="${esc(c.key)}">${esc(IT("catRemove", "Remove"))}</button>` : ""}</div>
          <p class="muted w7d-small">${esc(c.desc())}</p><details ${conf ? "open" : ""}><summary>${esc(IT("catCode", "Code"))}</summary><pre class="code w7d-code">${esc(c.code)}</pre></details></div>`; }).join("")}</div>${msgHTML("cat")}`;
  } });
  cat("w7d-catalog", "integrations");

  addStyle(`
  .w7d-cmd{flex-wrap:wrap;gap:6px}.w7d-cmd .sp{flex:1}.w7d-cmd-l{min-width:0;overflow-wrap:anywhere}
  .w7d-cat-item{padding:8px}.w7d-cat-item .sp{flex:1}.w7d-cat-item .hstack{flex-wrap:wrap;gap:6px}.w7d-code{max-height:260px;overflow:auto;white-space:pre-wrap;font-size:12px}
  `);
})();
