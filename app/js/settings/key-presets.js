/* Trellis keyboard presets modelled on other apps: Todoist, Things, Super Productivity and Vikunja.
   Standard, Vim and Emacs live in main.js. This file installs one window-level capture listener so a preset's keys win
   over the standard map (and over ui-plane / ui-sp chords); keys a preset doesn't define fall through to the standard
   map, so j/k, Enter, ?, / and the s-chords keep working everywhere. Key choices come from the products' published
   shortcut lists (see docs/BENCH-CLOSED.md, docs/BENCH-SUPERPROD.md, docs/BENCH-VIKUNJA.md); browser-reserved keys
   (Ctrl+N/T/W/1–9) are replaced by Alt variants and noted in the help sheet.
 * Loads at start-up (index.html); defines the globals KEY_PRESET_IDS, KEY_PRESET_LABELS, KP {P, handle, keyName} and presetHelp
 * (the Help sheet of these presets, called by js/core/main.js helpModal). The capture listener first runs the edit key and
 * window.uxKeyHook (js/settings/key-rebinding.js). ACT: form:kp-subtask. Node: requiring it gives {KEY_PRESET_IDS}.
 * Tests: test/bench-features.smoke.js, test/fixes-data.smoke.js. */
"use strict";
const KEY_PRESET_IDS = ["standard", "vim", "emacs", "todoist", "things", "superprod", "vikunja", "plane"];
const KEY_PRESET_LABELS = { standard: "Standard (Mindwtr)", vim: "Vim", emacs: "Emacs", todoist: "Todoist", things: "Things", superprod: "Super Productivity", vikunja: "Vikunja", plane: "Plane" };
const KP = (() => {
  const typing = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable || !!(el.closest && el.closest("[data-keys-own]"))); // [data-keys-own]: a widget with its own keys (js/whiteboard/edgeless.js)
  const cur = curTask; // js/core/core.js
  const qa = () => { const q = $("#qa"); if (q) q.focus(); else if (typeof openCapture === "function") openCapture(); };
  /** Open the task in the drawer and focus a field (selector list: first match wins). */
  function field(t, ...sels) {
    if (!t) return;
    if (S.openId !== t.id) openDrawer(t.id);
    const find = () => { for (const sel of sels) { const el = typeof sel === "function" ? sel() : $(sel); if (el) return el; } return null; };
    setTimeout(() => {
      let el = find();
      // The drawer folds sections (Scheduling, Organization, Details): open closed ones one at a time until the field appears.
      for (const key of ["scheduling", "organization", "details", "basic"]) {
        if (el) break;
        const h = $(`#drawer .dsec[data-dsec="${key}"]:not(.open) .dsec-h`); if (h) { h.click(); el = find(); }
      }
      if (el && el.type === "file") { const lab = el.closest("label") || el; lab.scrollIntoView({ block: "center" }); el.click(); return; } // Vikunja f: the file picker (VK-T13)
      if (el) { el.scrollIntoView({ block: "center" }); el.focus(); }
    }, 40);
  }
  const prio = () => $('#drawer [data-act="d-prio"].on') || $('#drawer [data-act="d-prio"]');
  const notes = () => { if (!$("#d-notes")) { const b = $('#drawer [data-act="d-notes-mode"]'); if (b) b.click(); } return $("#d-notes"); };
  /** Copy text to the clipboard and toast msg, or a "Couldn't copy" message when the clipboard refuses or is missing. */
  const copy = (txt, msg) => { try { Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(txt)).then(() => toast(msg), () => toast(L("keys.copyFail") !== "keys.copyFail" ? L("keys.copyFail") : "Couldn't copy.")); } catch (e) { toast("Couldn't copy."); } };
  const taskUrl = t => location.href.split("#")[0] + "#task-" + t.id;
  const ident = t => { const p = S.projects[t.projectId]; return p && p.identifier && t.num ? `${p.identifier}-${t.num}` : t.num ? `#${t.num}` : t.id; };
  const star = t => t && updateTask(t.id, { starred: !t.starred });
  const del = t => t && trashTask(t.id);
  const done = t => t && toggleDone(t.id);
  /** Switch the current project or saved filter page to its first view of the given kind (list, table, kanban, gantt)
   * and save it; toasts when the page has no such view. */
  const viewKind = kind => {
    const r = String(S.route || ""); let o = null, save = null;
    if (r.startsWith("project-")) { o = S.projects[r.slice(8)]; save = () => saveProject(o); }
    else if (r.startsWith("filter-")) { o = (S.settings.filters || []).find(f => f.id === r.slice(7)); save = saveSettings; }
    const v = o && (o.views || []).find(x => x.kind === kind);
    if (v) { o.viewId = v.id; save(); } else toast("This page has no such view.");
  };
  const toggleMenu = () => { if (typeof isPhone === "function" && isPhone()) setNavOpen(!$("#side").classList.contains("open")); else document.body.classList.toggle("zen"); };
  /** Clear a task's due, start, planned and My Day dates, with an Undo toast that puts them back. */
  const unschedule = t => {
    if (!t) return; const prev = { due: t.due, start: t.start, planned: t.planned || null, myDay: VS(t, "myDay") };
    updateTask(t.id, { due: null, start: null, planned: null, myDay: null });
    toast("Unscheduled", () => updateTask(t.id, prev));
  };
  /** Open the "Add a subtask" modal for a task; the form (ACT form:kp-subtask) creates the subtask in the parent's
   * project and section. */
  const addSubtask = t => {
    if (!t) return;
    openModal(`<h2>Add a subtask</h2><p class="sub">Under “${esc(t.title.slice(0, 80))}”.</p><form class="stack" data-form="kp-subtask" data-id="${esc(t.id)}"><input class="ctl" name="title" required placeholder="Subtask" aria-label="Subtask title" autocomplete="off"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">Add</button></div></form>`);
  };
  ACT["form:kp-subtask"] = f => {
    const parent = S.tasks[f.dataset.id]; const v = f.title.value.trim(); if (!parent || !v) return;
    const p = parseQuick(v); if (!p.title) p.title = v;
    const c = createTask(fieldsFromParsed(p, { status: "next", projectId: parent.projectId || null, sectionId: parent.sectionId || null }), { implicitStatus: !p.status });
    relateTasks(parent.id, c.id, "subtask"); closeModal(); toast("Subtask added");
  };
  actLayers("form:kp-subtask");
  const rowMenu = t => { if (!t) return; const b = $(`#viewBody .row[data-id="${CSS.escape(String(t.id))}"] .row-acts`); if (b) b.click(); else openDrawer(t.id); };
  /** Things' type travel: open the command palette with the typed key already in its search box. Returns false when
   * there is no palette, so the key falls through. */
  const typeTravel = k => { if (typeof openPalette !== "function") return false; openPalette(); const q = $("#pl-pal-q"); if (q) { q.value = k; q.dispatchEvent(new Event("input", { bubbles: true })); } return true; };
  const todayIt = t => t && updateTask(t.id, { myDay: today(), planned: today(), ...(t.status === "inbox" ? { status: "next" } : {}) });
  let dots = 0, dotT = 0;
  /** Vikunja / Plane "." key: pressed once copies the task's identifier, twice within 700 ms the identifier and title,
   * three times also its link. */
  const dotCopy = t => {
    if (!t) return; const now = Date.now(); dots = now - dotT < 700 ? dots + 1 : 1; dotT = now;
    const txt = dots === 1 ? ident(t) : dots === 2 ? `${ident(t)} ${t.title}` : `${ident(t)} ${t.title} ${taskUrl(t)}`;
    copy(txt, dots === 1 ? "Identifier copied" : dots === 2 ? "Identifier and title copied" : "Identifier, title and link copied");
  };

  /* Each preset: chords (after "g"), keys (single key name, with modifiers spelled "Ctrl+", "Alt+", "Shift+" in that order),
     help rows [keys, description]. A handler returning false lets the key fall through. */
  const P = {
    todoist: {
      chords: { h: () => go(S.settings.homeRoute || "focus"), i: () => go("inbox"), t: () => go("today"), u: () => go("upcoming"), p: () => go("projects"), f: () => go("contexts"), a: () => go("history"), s: () => go("settings"), n: () => go("next") },
      keys: {
        q: qa, a: qa, e: () => done(cur()), t: () => field(cur(), "#d-planned", "#d-due"), y: () => field(cur(), prio), l: () => field(cur(), "#d-newtag"), v: () => field(cur(), "#d-proj"), c: () => field(cur(), "#d-cmt"),
        "1": () => cur() && updateTask(cur().id, { priority: 4 }), "2": () => cur() && updateTask(cur().id, { priority: 3 }), "3": () => cur() && updateTask(cur().id, { priority: 2 }), "4": () => cur() && updateTask(cur().id, { priority: 0 }),
        Delete: () => del(cur()), "Shift+Delete": () => del(cur()),
      },
      help: [["q or a", "Add a task"], ["/", "Search"], ["g h / g i / g t / g u", "Go to Home / Inbox / Today / Upcoming"], ["g p / g f / g a / g s", "Projects / Filters & labels / Activity / Settings"], ["j / k, Enter", "Move, open"], ["e", "Complete"], ["t", "Schedule (planned date)"], ["y", "Priority"], ["1 / 2 / 3 / 4", "Priority p1 – p4"], ["l", "Labels"], ["v", "Move to project"], ["c", "Comment"], ["x", "Select for bulk actions"], ["Delete", "Delete"], ["z or Ctrl+Z", "Undo"]],
    },
    things: {
      chords: null,
      keys: {
        " ": qa, "Ctrl+k": () => { const t = cur(); if (!t) return false; done(t); }, "Ctrl+d": () => { const t = cur(); if (!t) return false; duplicateTaskAction(t.id); },
        "Alt+1": () => go("inbox"), "Alt+2": () => go("today"), "Alt+3": () => go("upcoming"), "Alt+4": () => go("next"), "Alt+5": () => go("someday"), "Alt+6": () => go("history"),
        "Alt+t": () => todayIt(cur()), "Alt+r": () => cur() && updateTask(cur().id, { status: "next" }), "Alt+o": () => cur() && updateTask(cur().id, { status: "someday" }),
        "Alt+s": () => field(cur(), "#d-planned", "#d-due"), "Alt+Shift+d": () => field(cur(), "#d-due"), "Alt+Shift+t": () => field(cur(), "#d-newtag"), "Alt+Shift+m": () => field(cur(), "#d-proj"), "Alt+Shift+c": () => field(cur(), "#d-newstep"),
        ArrowDown: () => kbMove(1), ArrowUp: () => kbMove(-1), Delete: () => del(cur()), Backspace: () => del(cur()),
      },
      letters: typeTravel,
      help: [["Space", "New to-do"], ["↑ / ↓, Enter", "Move, open"], ["Ctrl/Cmd+K", "Complete (with a highlighted task; otherwise the command palette)"], ["Ctrl/Cmd+D", "Duplicate"], ["Alt+1 … Alt+6", "Inbox, Today, Upcoming, Anytime, Someday, Logbook (Things uses Cmd+1…6; browsers keep those)"], ["Alt+T", "When: Today"], ["Alt+R / Alt+O", "Anytime / Someday"], ["Alt+S", "When (planned date)"], ["Alt+Shift+D / T / M / C", "Deadline / Tags / Move / Checklist"], ["Type any letter", "Type Travel: jump to a list or to-do"], ["Delete", "Delete"]],
    },
    superprod: {
      chords: null,
      keys: {
        A: qa, P: () => ACT["new-project"] && ACT["new-project"](null), F: () => $("#search").focus(), D: () => { const n = $("#side .nav"); if (n) n.focus(); },
        b: () => (typeof toggleBacklogView === "function" ? toggleBacklogView() : false), w: () => { go(S.settings.homeRoute || "focus"); setTimeout(() => kbMove(1), 60); }, f: () => go("focus"),
        T: () => { const t = cur(); if (t) { todayIt(t); toast("Added to My Day"); } else go("myday"); },
        S: () => { const t = cur(); if (t) field(t, "#d-due"); else go("calendar"); }, L: () => go("calendar"),
        "Ctrl+s": () => (typeof manualSync === "function" ? manualSync() : false),
        i: () => { const t = cur(); if (!t) return false; if (S.openId === t.id) closeDrawer(); else openDrawer(t.id); }, n: () => field(cur(), notes),
        s: () => field(cur(), "#d-planned", "#d-due"), d: () => done(cur()), a: () => addSubtask(cur()), "Ctrl+d": () => { const t = cur(); if (!t) return false; duplicateTaskAction(t.id); },
        l: () => field(cur(), "#d-linkurl"), Enter: () => field(cur(), "#d-title"), Backspace: () => del(cur()), Delete: () => del(cur()), e: () => field(cur(), "#d-proj"), q: () => rowMenu(cur()),
        // C: the current list's sort/group/filter menu (list toolbar, filter popover or a project's Sort menu).
        c: () => { const b = $('#viewBody [data-act="ltb-more"], #viewHead [data-act="ltb-more"], #viewBody [data-act="fpop"], #viewHead [data-act="fpop"], #viewBody [data-act="pj-pop"][data-v="sort"]'); if (!b) return false; b.click(); },
        u: () => unschedule(cur()), B: () => { const t = cur(); if (!t) return false; if (typeof toggleBacklog === "function") toggleBacklog(t.id); },
      },
      help: [["Shift+A", "Open the add bar"], ["Shift+P", "New project"], ["Shift+F or /", "Search"], ["Shift+D", "Focus the sidebar"], ["C", "Sort, group and filter menu"], ["B", "Show/hide the project backlog"], ["W", "Work view (first task)"], ["F", "Focus"], ["Shift+T", "Task: add to My Day · no task: go to My Day"], ["Shift+S", "Task: deadline · no task: Calendar"], ["Shift+L", "Planner (Calendar)"], ["Ctrl+S", "Sync now"],
        ["J / K", "Next / previous task"], ["I", "Show/hide task details"], ["N", "Notes"], ["T", "Estimate and time spent"], ["S", "Schedule (planned date)"], ["D", "Toggle done"], ["A", "Add a subtask"], ["Ctrl+D", "Duplicate"], ["L", "Attach a link"], ["Enter", "Edit the title"], ["Backspace", "Delete"], ["E", "Move to project"], ["Q", "Task menu"], ["U", "Unschedule"], ["Shift+B", "Move to / from the backlog"], ["Y", "Start/stop time tracking"], ["X", "Select for bulk actions"]],
    },
    vikunja: {
      chords: { o: () => go(S.settings.homeRoute || "focus"), u: () => go("upcoming"), p: () => go("projects"), a: () => go("contexts"), l: () => viewKind("list"), t: () => viewKind("table"), k: () => viewKind("kanban"), g: () => viewKind("gantt") },
      keys: {
        "Ctrl+e": toggleMenu, t: () => done(cur()), T: () => { const t = cur(); if (!t) return false; done(t); closeDrawer(); }, a: () => field(cur(), "#d-assignee"), l: () => field(cur(), "#d-newtag"), d: () => field(cur(), "#d-due"),
        "Alt+r": () => field(cur(), "#d-rem-custom"), R: () => field(cur(), "#d-rem-custom"), e: () => field(cur(), notes), p: () => field(cur(), prio), c: () => field(cur(), '#drawer [data-act="d-color"]'), f: () => field(cur(), "#d-file", "#d-linkurl"),
        r: () => field(cur(), "#d-relq"), m: () => field(cur(), "#d-proj"), s: () => star(cur()), u: () => { const t = cur(); if (t && t.projectId) go("project-" + t.projectId); else return false; },
        Delete: () => del(cur()), Backspace: () => del(cur()), ".": () => dotCopy(cur()), "Ctrl+.": () => { const t = cur(); if (t) copy(taskUrl(t), "Task link copied"); },
      },
      help: [["Ctrl+K", "Search and quick actions"], ["Ctrl+E", "Toggle the menu"], ["g o / g u / g p / g a", "Overview / Upcoming / Projects / Labels"], ["g l / g t / g k / g g", "Project view: List / Table / Kanban / Gantt"], ["j / k, Enter", "Move, open"], ["t", "Done / undone"], ["Shift+T", "Done and close the task"], ["a", "Assign"], ["l", "Labels"], ["d", "Due date"], ["Alt+R or Shift+R", "Reminders"], ["e", "Description"], ["p", "Priority"], ["c", "Colour"], ["f", "Attachment or link"], ["r", "Related tasks"], ["m", "Move to project"], ["s", "Favourite"], ["u", "Open the task's project"], [". / . . / . . .", "Copy identifier / + title / + link"], ["Ctrl+.", "Copy the task link"], ["Delete / Backspace", "Delete"]],
    },
  };
    // Plane: single-key property pickers on the highlighted item (S state, P priority, A assignees, L labels, D due, M module, Y cycle, E estimate); C creates
  P.plane = {
      chords: { i: () => go("inbox"), n: () => go("next"), c: () => go("cycles"), m: () => go("modules"), a: () => go("analytics"), h: () => go(S.settings.homeRoute || "focus") },
      keys: {
        c: qa, s: () => field(cur(), "#pl-d-state"), p: () => field(cur(), prio), a: () => field(cur(), "#plx-asg-add", "#d-assignee"), l: () => field(cur(), "#d-newtag"), d: () => field(cur(), "#d-due"),
        m: () => field(cur(), "#pl-d-mod"), y: () => field(cur(), "#pl-d-cycle"), e: () => field(cur(), "#pl-d-pts"), x: () => { const t = cur(); if (!t) return false; togglePick(t.id); },
        Delete: () => del(cur()), Backspace: () => del(cur()), ".": () => dotCopy(cur()),
      },
      help: [["C", "Create a work item"], ["Ctrl/Cmd+K", "Command palette"], ["Ctrl/Cmd+/", "This list"], ["j / k, Enter", "Move, open"], ["S", "State of the highlighted item"], ["P", "Priority"], ["A", "Assignees"], ["L", "Labels"], ["D", "Due date"], ["M / Y / E", "Module / cycle / estimate"], ["X", "Select"], ["g c / g m / g a", "Cycles / Modules / Analytics"], ["Delete", "Delete"]],
  };
  ["todoist", "vikunja"].forEach(id => Object.assign(P[id].chords, Object.assign({ i: () => go("inbox"), n: () => go("next") }, id === "vikunja" ? { f: () => go("focus") } : {}), P[id].chords));
  let gAt = 0;
  /** "Ctrl+k", "Alt+Shift+d", "Shift+Delete", "T" (shifted letters stay upper-case), "?" … */
  const keyName = e => {
    const mod = e.ctrlKey || e.metaKey || e.altKey; let k = e.key;
    if (mod) { const c = e.code || ""; if (/^Key[A-Z]$/.test(c)) k = c.slice(3).toLowerCase(); else if (/^Digit\d$/.test(c)) k = c.slice(5); else if (k.length === 1) k = k.toLowerCase(); }
    return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey && (mod || k.length > 1) ? "Shift+" : "") + k;
  };
  /** Shift+Enter (Vim e, Emacs Ctrl+E): open the selected task for editing. The Rename key (F2): in-row rename (W13A). */
  function editKey(e) {
    if (e.isComposing || typing(e.target) || !$("#modalWrap").hidden || document.querySelector(".cap-wrap:not([hidden])") || (window.UX && UX.rec) || /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName || "")) return false;
    const n = keyName(e), pre = S.settings.keyPreset, t = cur(); if (!t) return false;
    if (n === "Shift+Enter" || (pre === "vim" && n === "e") || (pre === "emacs" && n === "Ctrl+e")) return openTaskEdit(t.id), true;
    return n === (window.UX && UX.effKey ? UX.effKey("rename") : "F2") && W13A.f2Row() && W13A.rename(t.id);
  }
  /** Handle a key for the active preset; returns true when it was used. */
  function handle(e) {
    if (editKey(e)) return true;
    if (typeof window.uxKeyHook === "function" && window.uxKeyHook(e)) return true; // per-key rebinding (js/settings/key-rebinding.js) runs before every preset
    const p = P[S.settings.keyPreset]; if (!p) return false;
    if (e.isComposing || e.key === "Escape" || e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") return false;
    if (typing(e.target) || !$("#modalWrap").hidden || (typeof closeSheets === "function" && document.querySelector(".cap-wrap:not([hidden])"))) return false;
    if ((e.key === "Enter" || e.key === " ") && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName || "")) return false;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (p.chords && plain) {
      if (gAt && Date.now() - gAt < 1000) { gAt = 0; const f = p.chords[e.key]; if (f) { f(); return true; } return false; }
      if (e.key === "g") { gAt = Date.now(); return true; }
    }
    const name = keyName(e); const f = p.keys[name];
    if (f) return f() !== false;
    if (p.letters && plain && !e.shiftKey && /^[a-z]$/.test(e.key)) return p.letters(e.key) !== false;
    return false;
  }
  window.addEventListener("keydown", e => { if (handle(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  return { P, handle, keyName };
})();
/** Help sheet for the four extra presets; returns true when it rendered one (main.js helpModal). */
function presetHelp(preset) {
  queueMicrotask(() => { // every preset's sheet lists the edit key after Enter
    const g = $("#modalWrap .help-grid"), r = g && [...g.children].find(x => /Enter/.test(x.textContent)); if (!g || g.querySelector(".kp-edit")) return;
    (r || g).insertAdjacentHTML(r ? "afterend" : "beforeend", `<div class="kp-edit"><span class="kbd">${{ vim: "e, ", emacs: "C-e, " }[preset] || ""}Shift+Enter</span> ${esc(L("w13a.editKey"))}</div>`);
  });
  const p = KP.P[preset]; if (!p) return false;
  openModal(`<h2>Keyboard shortcuts</h2><p class="sub">${esc(KEY_PRESET_LABELS[preset])} preset. Keys it doesn't define work as in the Standard preset. Change it in Settings → Keyboard.</p><div class="help-grid kp-help" data-preset="${esc(preset)}">${p.help.map(([k, d]) => `<div><span class="kbd">${esc(k)}</span> ${esc(d)}</div>`).join("")}<div><span class="kbd">?</span> This help</div><div><span class="kbd">Esc</span> Close / clear</div></div>${typeof qaHelpTable === "function" ? qaHelpTable() : ""}<div class="row-btns"><button class="btn primary" data-act="close-modal">Close</button></div>`);
  return true;
}
if (typeof module !== "undefined") module.exports = { KEY_PRESET_IDS };
