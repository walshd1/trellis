/* Keyboard: per-key rebinding and the Microsoft To Do key preset; UX's shared AFTER hook (prefix ux, strings ux.*). Part of the
 * UX hook created by js/settings/list-themes.js (does nothing without it); loads at start-up (index.html, after list-themes.js).
 * S.settings.keyMap {actionId: key} overrides a preset's default keys (KDEF); window.uxKeyHook, called first by
 * js/settings/key-presets.js for every keydown, records a new key or runs a rebound action. Exposes on UX: effKey, conflicts,
 * defKey, keyLabel, keyReserved, actions, runAction, addKeyActions (js/tasks/super-productivity-extras.js), dynKeys.
 * Adds KP.P.mstodo. ACT: ux-rebind, ux-keymap-clear, ux-keymap-reset, ux-keymap-reset-all. Registers: SETTINGS_SECTIONS ux-keys,
 * HELP_SECTIONS, AFTER (list theme, theme controls, in-row editor, highlights), a focusin listener. Tests: test/ui-extra.smoke.js. */
"use strict";
(function () {
  if (!window.UX) return;
  const W = UX;
  const { $1, EL, FIELDS, PRESETS, RT_BTNS, SECTIONS, TOKEN_KINDS, UT, applyTheme, hlAll, injectThemeControls, placeEditor, refresh, renderHL, typingEl } = W._h;
  /* ======================================================================
     5. KEYBOARD: PER-KEY REBINDING AND A MICROSOFT TO DO PRESET
     ====================================================================== */
  const withTask = fn => () => { const t = curTask(); if (!t) return false; fn(t); };
  const focusQA = () => { const q = $1("#qa"); if (q) q.focus(); else if (typeof openCapture === "function") openCapture(); };
  /** Add the task to My Day (moving an Inbox task to Next) or take it out again when it is already in today's My Day,
   * with a toast. */
  const myDayToggle = t => { const on = VS(t, "myDay") === today(); updateTask(t.id, on ? { myDay: null } : Object.assign({ myDay: today() }, t.status === "inbox" ? { status: "next" } : {})); toast(on ? UT("mydayOff", "Removed from My Day") : UT("mydayOn", "Added to My Day")); };
  const undo = () => { if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; } };
  const sync = () => { if (typeof manualSync === "function") manualSync(); };
  const searchF = () => { const s = $1("#search"); if (s) s.focus(); };
  const newList = () => (ACT["new-project"] ? ACT["new-project"](null) : false);
  /* [id, English label, run] — run returns false to let the key fall through. */
  const ACTIONS = [
    ["add", "Add a task", focusQA], ["search", "Search", searchF], ["palette", "Command palette", () => (typeof openPalette === "function" ? openPalette() : searchF())], ["help", "Keyboard shortcuts help", () => helpModal()],
    ["down", "Next task", () => kbMove(1)], ["up", "Previous task", () => kbMove(-1)], ["open", "Open the task", withTask(t => openDrawer(t.id))],
    ["complete", "Complete or reopen", withTask(t => toggleDone(t.id))], ["select", "Select for bulk actions", withTask(t => togglePick(t.id))],
    ["focusStar", "Today's Focus star", withTask(t => toggleFocus(t.id))], ["star", "Important", withTask(t => updateTask(t.id, { starred: !t.starred }))],
    ["addMyDay", "Add to or remove from My Day", withTask(myDayToggle)], ["duplicate", "Duplicate", withTask(t => duplicateTaskAction(t.id))],
    ["delete", "Delete", withTask(t => trashTask(t.id))], ["rename", "Rename", withTask(t => { openDrawer(t.id); setTimeout(() => { const x = $1("#d-title"); if (x) x.focus(); }, 0); })],
    ["quickMove", "Quick Move to a list or project", () => (typeof quickMove === "function" ? quickMove() : false)], ["undo", "Undo", undo], ["sync", "Sync now", sync],
    ["zen", "Focus mode (hide the sidebar)", () => document.body.classList.toggle("zen")], ["density", "Change list density", () => (typeof cycleDensity === "function" ? cycleDensity() : false)],
    ["newProject", "New project (list)", newList],
    ["goInbox", "Go to Inbox", () => go("inbox")], ["goMyDay", "Go to My Day", () => go("myday")], ["goToday", "Go to Today", () => go("today")], ["goUpcoming", "Go to Upcoming", () => go("upcoming")],
    ["goNext", "Go to Next actions", () => go("next")], ["goFocus", "Go to Focus", () => go("focus")], ["goImportant", "Go to Important", () => go("important")], ["goCalendar", "Go to Calendar", () => go("calendar")], ["goSettings", "Go to Settings", () => go("settings")],
  ];
  const ACT_BY = Object.fromEntries(ACTIONS.map(a => [a[0], a]));
  const actLabel = id => { const a = ACT_BY[id]; return a && typeof a[3] === "function" ? a[3]() : UT("k." + id, (a || [id, id])[1]); };
  /** More rebindable actions from later modules: [id, English label, run, label()] plus default keys per preset (js/tasks/super-productivity-extras.js). */
  W.addKeyActions = (list, defs) => { (list || []).forEach(a => { if (!ACT_BY[a[0]]) { ACTIONS.push(a); ACT_BY[a[0]] = a; } }); Object.keys(defs || {}).forEach(p => { KDEF[p] = Object.assign(KDEF[p] || {}, defs[p]); }); };
  /* Default keys per preset (the keys each preset's code handles; presets fall through to Standard for the rest). */
  const KDEF = {
    standard: { search: "/", help: "?", add: "a", down: "j", up: "k", open: "Enter", complete: "e", select: "x", focusStar: "S", delete: "#", undo: "z", rename: "F2", quickMove: "m", palette: "Ctrl+k", sync: "Ctrl+Alt+s", zen: "Ctrl+\\", density: "Ctrl+Shift+c" },
    vim: { complete: "x", select: "", delete: "" },
    emacs: { down: "Alt+n", up: "Alt+p", complete: "Ctrl+d", delete: "Ctrl+k", focusStar: "Alt+s", add: "Alt+a", search: "Ctrl+s", palette: "Alt+x", undo: "Ctrl+/" },
    todoist: { add: "q", delete: "Delete" },
    things: { add: " ", down: "ArrowDown", up: "ArrowUp", complete: "Ctrl+k", duplicate: "Ctrl+d", delete: "Delete", addMyDay: "Alt+t", quickMove: "Alt+Shift+m", select: "", undo: "Ctrl+z", goInbox: "Alt+1", goToday: "Alt+2", goUpcoming: "Alt+3", goNext: "Alt+4" },
    superprod: { add: "A", complete: "d", delete: "Backspace", addMyDay: "T", duplicate: "Ctrl+d", sync: "Ctrl+s", search: "F", goFocus: "f", newProject: "P" },
    vikunja: { complete: "t", star: "s", delete: "Delete" },
    mstodo: { add: "Alt+n", addMyDay: "Alt+t", complete: "Ctrl+d", sync: "F5", search: "Ctrl+f", newProject: "Alt+l", star: "Ctrl+i", delete: "Delete", down: "ArrowDown", up: "ArrowUp", goMyDay: "Alt+1", goImportant: "Alt+2", goUpcoming: "Alt+3", goNext: "Alt+4", goInbox: "Alt+5", help: "Ctrl+/" },
  };
  const preset = () => S.settings.keyPreset || "standard";
  const defKey = (id, pre = preset()) => { const p = KDEF[pre] || {}; return id in p ? p[id] : (KDEF.standard[id] || ""); };
  const keyMap = () => S.settings.keyMap || {};
  const effKey = id => { const km = keyMap(); return id in km ? km[id] : defKey(id); };
  const RESERVED = /^Ctrl\+(?:Shift\+)?(?:n|t|w|Tab|PageUp|PageDown)$|^Ctrl\+[1-9]$/;
  /** A key name as shown to the user: "No key", Space, arrows as symbols and the last letter upper-cased. */
  const keyLabel = k => (!k ? UT("noKey", "No key") : k === " " ? "Space" : k.replace(/\bArrow(Up|Down|Left|Right)\b/g, (m, d) => ({ Up: "↑", Down: "↓", Left: "←", Right: "→" }[d])).replace(/\+(.)$/, (m, c) => "+" + (c.length === 1 ? c.toUpperCase() : c)).replace(/^([a-z])$/, (m, c) => c.toUpperCase()).replace(/^([A-Z])$/, (m, c) => (/^[A-Z]$/.test(k) && k === c && k !== k.toLowerCase() ? "Shift+" + c : c)));
  /** Actions that share their effective key with another action: {actionId: [other action ids]}. */
  function conflicts() {
    const by = {}; ACTIONS.forEach(([id]) => { const k = effKey(id); if (k) (by[k] = by[k] || []).push(id); });
    const out = {}; Object.values(by).forEach(ids => { if (ids.length > 1) ids.forEach(id => { out[id] = ids.filter(x => x !== id); }); });
    return out;
  }
  W.effKey = effKey; W.conflicts = conflicts; W.defKey = defKey; W.keyLabel = keyLabel; W.keyReserved = k => RESERVED.test(k); // js/io/io-look.js
   W.actions = skip => ACTIONS.filter(a => !(skip && skip.test(a[0]))).map(a => [a[0], actLabel(a[0])]); W.runAction = id => (ACT_BY[id] ? ACT_BY[id][2]() : null); // js/taskwarrior/shortcuts.js
  const keyNameOf = e => (typeof KP !== "undefined" && KP.keyName ? KP.keyName(e) : e.key);
  /** Handle the keydown while an action is waiting for its new key (UX.rec): modifiers alone are ignored, Tab passes,
   * Escape cancels; any other key becomes the action's key (removed from S.settings.keyMap when it equals the preset's
   * default), is saved and toasted with any clash. Returns true when the key was used. */
  function recordKey(e) {
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return true;
    if (e.key === "Tab") return false;
    const id = W.rec; W.rec = null;
    if (e.key === "Escape") { refresh(); return true; }
    const name = keyNameOf(e); const km = Object.assign({}, keyMap());
    if (name === defKey(id)) delete km[id]; else km[id] = name;
    S.settings.keyMap = km; saveSettings();
    const other = (conflicts()[id] || []).map(actLabel);
    toast(other.length ? UT("keySetConflict", "{key} now runs “{action}”. It is also the key for {others}; your choice wins.", { key: keyLabel(name), action: actLabel(id), others: other.join(", ") }) : UT("keySet", "{key} now runs “{action}”.", { key: keyLabel(name), action: actLabel(id) }));
    refresh(); setTimeout(() => { const b = $1(`#viewBody [data-act="ux-rebind"][data-v="${id}"]`); if (b) b.focus(); }, 30);
    return true;
  }
  /** Called first by js/settings/key-presets.js for every keydown (window, capture). Returns true when the key was used. */
  window.uxKeyHook = e => {
    if (W.rec) return recordKey(e);
    if (e.isComposing || /^(Shift|Control|Alt|Meta)$/.test(e.key)) return false;
    const km = keyMap(); if (!Object.keys(km).length) return false;
    const mod = e.ctrlKey || e.metaKey || e.altKey; const typing = typingEl(e.target);
    if (typing && !mod) return false;
    if (!$1("#modalWrap").hidden || document.querySelector(".cap-wrap:not([hidden])")) return false;
    if ((e.key === "Enter" || e.key === " ") && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName || "")) return false;
    const name = keyNameOf(e);
    const id = Object.keys(km).find(a => km[a] && km[a] === name && ACT_BY[a]);
    if (id) { if (typing && !["add", "sync", "search", "palette", "help", "goInbox", "goMyDay", "goToday", "goUpcoming", "goNext", "goFocus", "goImportant", "goCalendar", "goSettings"].includes(id)) return false; return ACT_BY[id][2]() !== false; }
    if (typing) return false;
    // a default key the user moved to another action (or removed): it no longer runs its old action
    return Object.keys(km).some(a => ACT_BY[a] && defKey(a) === name && km[a] !== name);
  };
  ACT["ux-rebind"] = (el, e, c) => { W.rec = c.v; refresh(); setTimeout(() => { const b = $1(`#viewBody [data-act="ux-rebind"][data-v="${c.v}"]`); if (b) b.focus(); }, 30); };
  ACT["ux-keymap-clear"] = (el, e, c) => { const km = Object.assign({}, keyMap(), { [c.v]: "" }); if (!defKey(c.v)) delete km[c.v]; S.settings.keyMap = km; saveSettings(); refresh(); };
  ACT["ux-keymap-reset"] = (el, e, c) => { const km = Object.assign({}, keyMap()); delete km[c.v]; S.settings.keyMap = km; saveSettings(); refresh(); };
  ACT["ux-keymap-reset-all"] = el => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = UT("resetAllConfirm", "Confirm: reset every key"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.textContent = UT("resetAll", "Reset all keys"); } }, 3000); return; }
    S.settings.keyMap = {}; saveSettings(); refresh(); toast(UT("resetDone", "All keys are back to the {preset} preset.", { preset: (typeof KEY_PRESET_LABELS !== "undefined" && KEY_PRESET_LABELS[preset()]) || preset() }));
  };
  /** Settings → Keyboard → Customise shortcuts: one row per rebindable action with its effective key, Record / Clear /
   * Reset buttons and warnings for clashing or browser-reserved keys, plus Reset all. */
  function keysSettingsHTML() {
    const km = keyMap(); const cf = conflicts(); const pre = preset();
    const rows = ACTIONS.map(([id]) => {
      const k = effKey(id); const custom = id in km; const rec = W.rec === id;
      const warn = [cf[id] ? `<span class="chip warnchip">${esc(UT("sameKey", "Same key as {others}", { others: cf[id].map(actLabel).join(", ") }))}</span>` : "", k && RESERVED.test(k) ? `<span class="chip warnchip">${esc(UT("reserved", "Browsers keep this key; it works in the desktop app"))}</span>` : ""].join("");
      return `<div class="ux-krow ${custom ? "custom" : ""} ${rec ? "rec" : ""}" data-kact="${id}" role="listitem"><span class="ux-kname">${esc(actLabel(id))}</span><span class="kbd ux-kkey">${esc(rec ? UT("pressKey", "Press a key…") : keyLabel(k))}</span>
        <span class="hstack ux-kbtns"><button type="button" class="btn sm" data-act="ux-rebind" data-v="${id}" aria-label="${esc((rec ? UT("recording", "Listening… Esc cancels") : UT("record", "Change")) + ": " + UT("recordFor", "Record a key for {action}", { action: actLabel(id) }))}">${esc(rec ? UT("recording", "Listening… Esc cancels") : UT("record", "Change"))}</button>${k ? `<button type="button" class="btn sm" data-act="ux-keymap-clear" data-v="${id}">${esc(UT("clearKey", "Remove"))}</button>` : ""}${custom ? `<button type="button" class="btn sm" data-act="ux-keymap-reset" data-v="${id}">${esc(UT("resetKey", "Reset"))}</button>` : ""}</span>${warn ? `<span class="ux-kwarn">${warn}</span>` : ""}</div>`;
    }).join("");
    return `<p class="muted ux-small">${esc(UT("keysSub", "Change any single key on top of the {preset} preset. Your keys sync to your other devices. Two-key sequences (g i, s n …) stay as they are.", { preset: (typeof KEY_PRESET_LABELS !== "undefined" && KEY_PRESET_LABELS[pre]) || pre }))}</p>
      <div class="ux-keys" role="list">${rows}</div>
      <div><button type="button" class="btn sm" data-act="ux-keymap-reset-all" ${Object.keys(km).length ? "" : "disabled"}>${esc(UT("resetAll", "Reset all keys"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-keys", title: () => UT("keysTitle", "Customise shortcuts"), html: keysSettingsHTML });
  /* Help sheet: list the custom keys too. */
  HELP_SECTIONS.push(() => {
    const km = keyMap(); const ids = Object.keys(km).filter(id => ACT_BY[id]);
    const box = $1("#modalWrap .modal") || $1("#modalWrap"); const btns = box && box.querySelector(".row-btns");
    if (ids.length && btns && !box.querySelector(".ux-khelp")) btns.insertAdjacentHTML("beforebegin", `<h3 class="help-h ux-khelp">${esc(UT("yourKeys", "Your keys"))}</h3><div class="help-grid ux-khelp">${ids.map(id => `<div><span class="kbd">${esc(keyLabel(km[id]))}</span> ${esc(actLabel(id))}</div>`).join("")}</div>`);
  });
  /* Microsoft To Do preset (Windows shortcuts). Browsers keep Ctrl+N, Ctrl+T and Ctrl+1…9 for themselves, so Alt
     versions are added; the Ctrl keys work in the desktop app. */
  if (typeof KP !== "undefined" && KP.P && !KP.P.mstodo) {
    const go2 = r => () => go(r);
    KP.P.mstodo = {
      chords: null,
      keys: {
        "Ctrl+n": focusQA, "Alt+n": focusQA, "Ctrl+t": withTask(myDayToggle), "Alt+t": withTask(myDayToggle), "Ctrl+d": withTask(t => toggleDone(t.id)),
        "Ctrl+r": sync, F5: sync, "Ctrl+f": searchF, "Ctrl+l": newList, "Alt+l": newList, "Ctrl+i": withTask(t => updateTask(t.id, { starred: !t.starred })),
        Delete: withTask(t => trashTask(t.id)), ArrowDown: () => kbMove(1), ArrowUp: () => kbMove(-1),
        "Ctrl+1": go2("myday"), "Ctrl+2": go2("important"), "Ctrl+3": go2("upcoming"), "Ctrl+4": go2("next"), "Ctrl+5": go2("inbox"),
        "Alt+1": go2("myday"), "Alt+2": go2("important"), "Alt+3": go2("upcoming"), "Alt+4": go2("next"), "Alt+5": go2("inbox"),
        "Ctrl+/": () => helpModal(), "Ctrl+Shift+?": () => helpModal(), "Ctrl+Shift+/": () => helpModal(),
      },
      help: [["Ctrl+N or Alt+N", UT("ms.add", "Add a task (browsers keep Ctrl+N; it works in the desktop app)")], ["Ctrl+T or Alt+T", UT("ms.myday", "Add to or remove from My Day (browsers keep Ctrl+T)")], ["Ctrl+D", UT("ms.done", "Complete")], ["Ctrl+I", UT("ms.star", "Important")],
        ["Ctrl+R or F5", UT("ms.sync", "Sync now")], ["Ctrl+F", UT("ms.search", "Search")], ["Ctrl+L or Alt+L", UT("ms.list", "New list (project)")], ["Alt+1 … Alt+5", UT("ms.go", "My Day, Important, Planned (Upcoming), Next actions, Inbox (Ctrl+1…5 in the desktop app)")],
        ["↑ / ↓, Enter", UT("ms.move", "Move, open")], ["Delete", UT("ms.del", "Delete")], ["Ctrl+/ or Ctrl+Shift+?", UT("ms.help", "This help")]],
    };
    if (typeof KEY_PRESET_IDS !== "undefined" && !KEY_PRESET_IDS.includes("mstodo")) KEY_PRESET_IDS.push("mstodo");
    if (typeof KEY_PRESET_LABELS !== "undefined") KEY_PRESET_LABELS.mstodo = "Microsoft To Do";
  }

  /** i18n keys built at run time (for the EN catalogue; see test/ui-extra.smoke.js). */
  W.dynKeys = () => [].concat(PRESETS.map(p => ["bg." + p[0], p[1]]), RT_BTNS.map(b => ["rt." + b[0], b[2]]), FIELDS.map(f => ["f." + f[0], f[1]]), SECTIONS.map(x => ["sec." + x[0], x[1]]), TOKEN_KINDS.map(x => ["tok." + x[0], x[1]]), ACTIONS.filter(a => typeof a[3] !== "function").map(a => ["k." + a[0], a[1]]));

  /* ======================================================================
     6. HOOKS AND STYLES
     ====================================================================== */
  AFTER.push(() => {
    try { applyTheme(); injectThemeControls(); } catch (e) { console.error(e); }
    try { if (!/^settings/.test(String(S.route || ""))) W.rec = null; } catch (e) {}
    try { if (EL().mode === "inrow") placeEditor(); } catch (e) { console.error(e); }
    requestAnimationFrame(hlAll);
  });
  document.addEventListener("focusin", e => { if (e.target && e.target.id === "capText") requestAnimationFrame(() => renderHL(e.target)); });

  addStyle(`
  .ux-keys{display:flex;flex-direction:column}
  .ux-krow{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"n k" "b b" "w w";gap:4px 10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
  @media (min-width:760px){.ux-krow{grid-template-columns:minmax(0,1fr) 150px auto;grid-template-areas:"n k b" "w w w"}}
  .ux-kname{grid-area:n;min-width:0} .ux-kkey{grid-area:k;justify-self:start} .ux-kbtns{grid-area:b;gap:6px;flex-wrap:wrap} .ux-kwarn{grid-area:w;display:flex;gap:6px;flex-wrap:wrap}
  .ux-krow.custom .ux-kkey{border-color:var(--accent);color:var(--accent)} .ux-krow.rec .ux-kkey{background:var(--accent-soft)}
  `);
})();
