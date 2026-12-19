/* Fixture for app/test/html-tag.smoke.js (HT-67): js/taskwarrior/shortcuts.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Taskwarrior audit row 194: user shortcuts that run custom scripts (taskwarrior-tui's shortcut keys 1–9). Loaded on first
 * use by js/taskwarrior/virtual-tags-and-timers.js (a bound key, the settings section); prefix tw4u, strings tw4.u.*.
 * Clean-room from taskwarrior-tui's documented behaviour (keys 1–9 run a user script on the selected task); no code read.
 *   - S.settings.userShortcuts = {slots: [{n, name, target}], scripts: [{id, name, modify, run}]} (synced, like keyMap).
 *   - A slot n (1–9) is the key action "usc.<n>" of the keyboard system (js/settings/key-rebinding.js UX.addKeyActions): its key is in
 *     settings.keyMap, Alt+<n> when that key is free (UX.conflicts), else none until the user records one; Settings →
 *     Keyboard → Customise shortcuts lists it with the usual conflict warnings, and recording a key there or here is the
 *     same thing.
 *   - target: "key:<action id>" (any rebindable key action: complete, star, My Day …), "plg:<plug-in>|<command>" (a plug-in
 *     command, js/integrations/plugin-commands.js; it gets the selected task when it asked for the task menu), "cmd:<label>" (a command
 *     palette entry by its label; for the entries that need an open task the selected task is opened first) or
 *     "script:<id>".
 *   - A script is built from what Trellis already has: `modify` is quick-add text (the user's quick-add syntax: tags,
 *     contexts, project, priority, dates, status words …; "-#tag" / "-@context" remove one), applied to the selected
 *     task, or to every selected task (through the bulk gate TW2.confirmBulk); then `run`, an optional target (a script may
 *     run another, at most 5 deep). No code: nothing runs outside the plug-in sandbox.
 * API: TW4U = {runSlot(n), run(target, opts), targets(), html(), act(el, e), form(f, e)}. Tests: test/taskwarrior-r4.smoke.js. */
"use strict";
globalThis.TW4U = (() => {
  const T = LXP("tw4.u.");
  const cfg = () => { const c = S.settings.userShortcuts; return { slots: Array.isArray(c && c.slots) ? c.slots : [], scripts: Array.isArray(c && c.scripts) ? c.scripts : [] }; };
  const save = c => { setSetting("userShortcuts", { slots: c.slots, scripts: c.scripts }); register(); };
  const keyId = n => "usc." + n;
  const U = () => globalThis.UX || null;
  const W7 = () => globalThis.W7D || null;
  const P = () => Plane; // js/plane/plane.js (a top-level const)
  const refresh = () => { if (globalThis.refreshSettings) globalThis.refreshSettings(); };
  const slotName = s => s.name || labelOf(s.target) || T("unset", "Not set");

  /* ---------- what a shortcut can run ---------- */
  const palItems = () => { try { const w = W7(); if (w && w.palSync) w.palSync(); const p = P(); return p && p.palAll ? p.palAll() : []; } catch (e) { return []; } };
  const PAL_GROUPS = ["Commands", "Create", "Navigate", "Help", "Contextual"];
  /** [{group, value, label}] for the pickers. */
  function targets() {
    const out = [];
    const u = U(); (u && u.actions ? u.actions(/^(usc|plg)\./) : []).forEach(([id, l]) => out.push({ group: "key", value: "key:" + id, label: l }));
    const w = W7(); (w && w.cmdList ? w.cmdList() : []).forEach(c => out.push({ group: "plg", value: "plg:" + c.pid + "|" + c.id, label: c.label + (c.name ? " · " + c.name : "") }));
    const seen = new Set();
    palItems().filter(it => PAL_GROUPS.includes(it.group) && !it.w7d && !it.setting).forEach(it => { const l = String(it.label || ""); if (!l || seen.has(l)) return; seen.add(l); out.push({ group: "cmd", value: "cmd:" + l, label: l }); });
    cfg().scripts.forEach(s => out.push({ group: "script", value: "script:" + s.id, label: s.name || T("untitled", "Untitled script") }));
    return out;
  }
  function labelOf(target) {
    const t = String(target || ""); if (!t) return "";
    if (t.startsWith("cmd:")) return t.slice(4);
    if (t.startsWith("script:")) { const s = cfg().scripts.find(x => x.id === t.slice(7)); return s ? s.name || T("untitled", "Untitled script") : ""; }
    const hit = targets().find(x => x.value === t); return hit ? hit.label : t.replace(/^(key|plg):/, "");
  }

  /* ---------- running ---------- */
  const curTask = () => { const t = kbTask() || (S.openId ? S.tasks[S.openId] : null); return t && !t.deletedAt ? t : null; };
  const selIds = () => { const ids = S.sel && S.sel.size ? [...S.sel].filter(id => S.tasks[id] && !S.tasks[id].deletedAt) : []; if (ids.length) return ids; const t = curTask(); return t ? [t.id] : []; };
  const missing = name => { toast(T("missing", "“{name}” isn't available on this device.", { name })); return false; };
  /** Quick-add text → the changes it means for task t (tags and contexts are added; "-#x" / "-@x" remove one). */
  function changesFor(t, text) {
    const rm = { tags: [], contexts: [] };
    const rest = String(text || "").replace(/(^|\s)-([#@])([^\s#@]+)/g, (m, sp, sig, name) => { rm[sig === "#" ? "tags" : "contexts"].push(name.toLowerCase()); return sp; });
    const p = parseQuick(" " + rest.trim() + " ");
    const f = fieldsFromParsed(p, { tags: (t.tags || []).slice(), contexts: (t.contexts || []).slice() });
    delete f.title; delete f.notes;
    f.tags = (f.tags || t.tags || []).filter(x => !rm.tags.includes(String(x).toLowerCase()));
    f.contexts = (f.contexts || t.contexts || []).filter(x => !rm.contexts.includes(String(x).toLowerCase().replace(/^@/, "")));
    ["tags", "contexts"].forEach(k => { if (JSON.stringify(f[k]) === JSON.stringify(t[k] || [])) delete f[k]; });
    Object.keys(f).forEach(k => { if (f[k] === undefined) delete f[k]; });
    return f;
  }
  /** Apply the quick-add text to the tasks, then after(); several tasks go through the bulk gate (it may ask first). */
  function modify(ids, text, after) {
    const go = () => { ids.forEach(id => { const t = S.tasks[id]; if (!t) return; const f = changesFor(t, text); const done = f.status === "done"; if (done) delete f.status; if (Object.keys(f).length) updateTask(id, f); if (done && t.status !== "done") completeTask(id); }); after(); };
    if (ids.length > 1 && globalThis.TW2 && TW2.confirmBulk) TW2.confirmBulk(ids.length, go); else go();
  }
  /** Run a target. o: {depth} (scripts running scripts). Returns false when nothing ran. */
  function run(target, o = {}) {
    const t = String(target || ""); const depth = o.depth || 0;
    if (!t) return missing(T("unset", "Not set"));
    if (t.startsWith("key:")) {
      const u = U(); const a = u && u.runAction ? u.runAction(t.slice(4)) : null;
      return a === null ? missing(t.slice(4)) : a !== false;
    }
    if (t.startsWith("plg:")) {
      const [pid, cid] = t.slice(4).split("|"); const w = W7(); const c = w && w.cmdList ? w.cmdList().find(x => x.pid === pid && x.id === cid) : null;
      if (!c) return missing(cid || pid);
      const task = curTask(); return w.runCommand(pid, cid, c.context === "task" && task ? OrgX.pluginTask(task, S.projects) : null);
    }
    if (t.startsWith("cmd:")) {
      const label = t.slice(4); let it = palItems().find(x => x.label === label);
      const task = curTask();
      if (!it && task && S.openId !== task.id) { openDrawer(task.id); it = palItems().find(x => x.label === label); } // "Set status: …" and other entries for the open task
      if (!it) return missing(label);
      try { it.run(); } catch (e) { console.error(e); toast(T("failed", "“{name}” didn't work.", { name: label })); return false; }
      return true;
    }
    if (t.startsWith("script:")) {
      const s = cfg().scripts.find(x => x.id === t.slice(7)); if (!s) return missing(t.slice(7));
      if (depth >= 5) { toast(T("deep", "Scripts can run other scripts at most 5 deep.")); return false; }
      if (String(s.modify || "").trim()) {
        const ids = selIds(); if (!ids.length) { toast(T("noTask", "Select or open a task first.")); return false; }
        modify(ids, s.modify, () => { if (s.run) run(s.run, { depth: depth + 1 }); }); // a confirmed bulk change runs the command after it
        return true;
      }
      return s.run ? run(s.run, { depth: depth + 1 }) : false;
    }
    return missing(t);
  }
  function runSlot(n) { const s = cfg().slots.find(x => +x.n === +n); if (!s) return false; return run(s.target); }

  /* ---------- keys: one key action per slot (js/settings/key-rebinding.js) ---------- */
  function register() {
    const u = U(); if (!u || !u.addKeyActions) return;
    u.addKeyActions(cfg().slots.map(s => [keyId(s.n), "User shortcut " + s.n, () => { runSlot(s.n); }, () => T("keyLabel", "User shortcut {n}: {name}", { n: s.n, name: slotName(cfg().slots.find(x => +x.n === +s.n) || s) })]), {});
  }
  /** Give slot n Alt+n when no other action uses it (the keyboard system's own conflict check); else leave it without a key. */
  function defaultKey(n) {
    const u = U(); if (!u || !u.effKey) return "";
    const km = Object.assign({}, S.settings.keyMap || {}); const want = "Alt+" + n;
    km[keyId(n)] = want; const before = S.settings.keyMap; S.settings.keyMap = km;
    const clash = (u.conflicts()[keyId(n)] || []);
    if (clash.length) { S.settings.keyMap = before; return ""; }
    saveSettings(); return want;
  }

  /* ---------- settings ---------- */
  const GROUP_L = () => ({ key: T("gKeys", "Keyboard actions"), plg: LX("w7d.cmdTitle", "Plug-in commands"), cmd: T("gCmds", "Command palette"), script: T("scripts", "Scripts") });
  function picker(name, value, extra) {
    const all = targets(); const G = GROUP_L(); const known = all.some(x => x.value === value);
    const groups = ["script", "key", "plg", "cmd"].map(g => { const l = all.filter(x => x.group === g); return l.length ? `<optgroup label="${esc(G[g])}">${l.map(x => `<option value="${esc(x.value)}" ${x.value === value ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</optgroup>` : ""; }).join("");
    return `<select class="ctl sm tw4u-pick" name="${name}" ${extra || ""}><option value="">${esc(T("unset", "Not set"))}</option>${value && !known ? `<option value="${esc(value)}" selected>${esc(labelOf(value))}</option>` : ""}${groups}</select>`;
  }
  function html() {
    register();
    const c = cfg(); const u = U(); const cf = u && u.conflicts ? u.conflicts() : {}; const acts = u && u.actions ? u.actions() : [];
    const keyL = id => { const k = u && u.effKey ? u.effKey(id) : ""; return k ? k.replace(/\+(.)$/, (m, ch) => "+" + ch.toUpperCase()) : LX("ux.noKey", "No key"); };
    const rows = c.slots.slice().sort((a, b) => a.n - b.n).map(s => {
      const id = keyId(s.n); const rec = u && u.rec === id;
      const warn = cf[id] ? `<span class="chip warnchip">${esc(LX("ux.sameKey", "Same key as {others}", { others: cf[id].map(x => (acts.find(a => a[0] === x) || [x, x])[1]).join(", ") }))}</span>` : "";
      return `<div class="tw4u-row" data-n="${s.n}"><span class="kbd">${s.n}</span><input class="ctl sm tw4u-name" data-act-change="tw4u" data-op="name" data-n="${s.n}" value="${esc(s.name || "")}" placeholder="${esc(slotName(s))}" aria-label="${esc(T("name", "Name"))}" maxlength="60">
        ${picker("target", s.target, `data-act-change="tw4u" data-op="target" data-n="${s.n}" aria-label="${esc(T("runs", "Runs"))}"`)}
        <button type="button" class="btn sm" data-act="ux-rebind" data-v="${id}">${esc(rec ? LX("ux.pressKey", "Press a key…") : keyL(id))}</button>
        <button type="button" class="btn sm" data-act="tw4u" data-op="del" data-n="${s.n}">${esc(LX("ux.clearKey", "Remove"))}</button>${warn}</div>`;
    }).join("");
    const scripts = c.scripts.map(s => `<div class="tw4u-row tw4u-script" data-id="${esc(s.id)}"><input class="ctl sm tw4u-name" data-act-change="tw4u" data-op="sname" data-id="${esc(s.id)}" value="${esc(s.name || "")}" placeholder="${esc(T("untitled", "Untitled script"))}" aria-label="${esc(T("name", "Name"))}" maxlength="60">
        <input class="ctl sm tw4u-mod" data-act-change="tw4u" data-op="smod" data-id="${esc(s.id)}" value="${esc(s.modify || "")}" placeholder="+waiting @phone tomorrow -#next" aria-label="${esc(T("modify", "Change the task with"))}" maxlength="300" spellcheck="false">
        ${picker("run", s.run || "", `data-act-change="tw4u" data-op="srun" data-id="${esc(s.id)}" aria-label="${esc(T("thenRun", "Then run"))}"`)}
        <button type="button" class="btn sm" data-act="tw4u" data-op="sdel" data-id="${esc(s.id)}">${esc(LX("ux.clearKey", "Remove"))}</button></div>`).join("");
    return `<p class="muted tw4u-small">${esc(T("help", "Bind Alt+1 … Alt+9, or any key you record, to a command, a plug-in command or a script. A shortcut acts on the selected or open task when its command works on a task."))}</p>
      <div class="stack tw4u-list">${rows || `<p class="muted tw4u-small">${esc(T("none", "Nothing bound yet."))}</p>`}</div>
      <div><button type="button" class="btn sm" data-act="tw4u" data-op="add" ${c.slots.length >= 9 ? "disabled" : ""}>${esc(T("add", "Add a shortcut"))}</button></div>
      <div class="lbl">${esc(T("scripts", "Scripts"))}</div><p class="muted tw4u-small">${esc(T("scriptsHelp", "A script changes the selected tasks with quick-add words in your quick-add style (for example @phone tomorrow; -#tag or -@context removes one), then runs a command."))}</p>
      <div class="stack tw4u-list">${scripts}</div><div><button type="button" class="btn sm" data-act="tw4u" data-op="sadd">${esc(T("newScript", "New script"))}</button></div>`;
  }
  function act(el) {
    const op = el.dataset.op; const c = cfg(); const n = +el.dataset.n; const sid = el.dataset.id;
    const slots = c.slots.map(x => Object.assign({}, x)), scripts = c.scripts.map(x => Object.assign({}, x));
    const slot = slots.find(x => +x.n === n), scr = scripts.find(x => x.id === sid);
    if (op === "add") { const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(k => !slots.some(x => +x.n === k)); if (!free) return; slots.push({ n: free, name: "", target: "" }); save({ slots, scripts }); const k = defaultKey(free); register(); if (!k) toast(T("noFree", "Alt+{n} is already in use; record another key for shortcut {n}.", { n: free })); }
    else if (op === "del" && slot) { const km = Object.assign({}, S.settings.keyMap || {}); delete km[keyId(n)]; S.settings.keyMap = km; save({ slots: slots.filter(x => x !== slot), scripts }); }
    else if (op === "name" && slot) { slot.name = String(el.value || "").trim().slice(0, 60); save({ slots, scripts }); }
    else if (op === "target" && slot) { slot.target = String(el.value || ""); save({ slots, scripts }); }
    else if (op === "sadd") { scripts.push({ id: "us" + newId(), name: "", modify: "", run: "" }); save({ slots, scripts }); }
    else if (op === "sdel" && scr) save({ slots: slots.map(x => (x.target === "script:" + sid ? Object.assign(x, { target: "" }) : x)), scripts: scripts.filter(x => x !== scr) });
    else if (op === "sname" && scr) { scr.name = String(el.value || "").trim().slice(0, 60); save({ slots, scripts }); }
    else if (op === "smod" && scr) { scr.modify = String(el.value || "").slice(0, 300); save({ slots, scripts }); }
    else if (op === "srun" && scr) { scr.run = String(el.value || "") === "script:" + sid ? "" : String(el.value || ""); save({ slots, scripts }); }
    else return;
    refresh();
  }
  addStyle(`.tw4u-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.tw4u-name{width:160px;max-width:100%}.tw4u-mod{flex:1 1 220px;min-width:0}.tw4u-pick{max-width:260px}.tw4u-small{font-size:12px}`);
  register(); AFTER.push(register); // slots that arrive by sync get their key action too
  return { runSlot, run, targets, html, act, register, changesFor };
})();
