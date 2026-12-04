/* Trellis look-and-feel modes (prefix lf) — look-and-feel.js
 *
 * Settings → Appearance → "Look and feel": presets that make Trellis look and behave like another task tool
 * (Mindwtr-style is listed first; "Trellis" changes nothing). A separate "Notes look" restyles the slip box
 * (js/notes/zettel.js routes zk, zk-inbox, zk-graph, zk-tree, zk-review, zk-tags and note pages) only while the
 * Zettelkasten mode is on.
 *
 * How it works (additive; rules scoped under body.lf-<mode> or body.lfz-<look>.lfz-scope): body class lf-<mode> +
 * data-lf, the shared CSS tokens for light and dark, scoped overrides on the shared classes (rows stay CSS-driven, also
 * virtualised); a SIDE_AFTER entry (js/core/ui-base.js renderSide) regroups the existing nav buttons into the mode's sections (moved, not re-created);
 * the detail pane uses the editor modes (S.settings.editorLayout.mode: panel / popup / inrow, js/tasks/editor-layout.js) and a docked
 * side panel; ROW_META adds Vikunja's priority label; picking a mode offers the matching quick-add syntax and key preset.
 *
 * Clean-room: measurements were taken from public documentation, screenshots and (for the open-source tools) by reading
 * their source for values only; see the SPEC-*.md notes. No CSS, icons, fonts, logos or other assets were copied; icons
 * are Trellis's own, fonts are open (Inter, Open Sans, Quicksand, Crimson Pro via Google Fonts) or system stacks.
 * Loads at start-up (index.html); global LF (MODES, NOTES, mode, setMode, setNotesLook, acceptOffer, applyClasses, regroupSide, settingsHTML …). ACT: lf-fold, lf-set, lf-more,
 * lf-offer, lf-notes, lf-serif. Registers: SETTINGS_SECTIONS lf-look (Appearance), SIDE_AFTER, ROW_META, AFTER.
 * Tests: test/lookfeel.smoke.js, test/r10-views.smoke.js. */
"use strict";
const LF = (() => {
  const W = typeof window !== "undefined" ? window : globalThis;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("lf." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const H = s => (typeof esc === "function" ? esc(s) : String(s));

  /* Each mode: label, description, detail pane ("panel" | "popup" | "inrow"), dock (side panel beside the list),
     matching quick-add syntax and keyboard preset, the measured properties tests assert (sideW, rowPad, check …),
     and the sidebar sequence: ["lf", id, label|null, routes[]] creates a section; ["g", nav-group id] places an existing one.
     Groups not listed keep their content and follow below. */
  const MODES = {
    trellis: { label: () => IT("m.trellis", "Trellis"), desc: () => IT("d.trellis", "Trellis's own look."), sw: ["#2C6A55", "#F3F5F1"] },
    mindwtr: {
      label: () => IT("m.mindwtr", "Mindwtr-style"), desc: () => IT("d.mindwtr", "Clean white sidebar in four sections, bold rows with a priority strip, editing in the row."),
      sw: ["#0B64F4", "#FFFFFF"], detail: "inrow", detailSet: true, qa: "mindwtr", keys: "standard",
      spec: { sideW: 256, rowPad: 12, check: 20, checkRadius: "50%", title: 16, navH: 36 },
      seq: [["lf", "focus", () => IT("s.focus", "Focus"), ["focus", "inbox"]], ["lf", "lists", () => IT("s.lists", "Lists"), ["projects", "someday", "waiting", "next"]],
        ["lf", "organize", () => IT("s.organize", "Organize"), ["calendar", "review-home", "contexts"]], ["lf", "more", () => IT("s.more", "More"), ["reference", "board", "history", "trash"]]],
    },
    todoist: {
      label: () => IT("m.todoist", "Todoist-style"), desc: () => IT("d.todoist", "Warm sidebar, flat rows with priority-coloured circles, the task opens in a centred window."),
      sw: ["#DC4C3E", "#FCFAF8"], detail: "popup", qa: "todoist", keys: "todoist",
      spec: { sideW: 280, rowPad: 8, check: 18, checkRadius: "50%", title: 14, navH: 34 },
      seq: [["lf", "top", null, ["inbox", "today", "upcoming", "filters"]], ["g", "projects"], ["g", "afp-pages"]],
    },
    mstodo: {
      label: () => IT("m.mstodo", "Microsoft To Do-style"), desc: () => IT("d.mstodo", "Smart lists on top, tasks as separate cards, details in a panel beside the list."),
      sw: ["#2564CF", "#FAF9F8"], detail: "panel", dock: true, qa: null, keys: "mstodo",
      spec: { sideW: 290, rowPad: 10, check: 18, checkRadius: "50%", title: 14, navH: 36, rowMinH: 52 },
      seq: [["lf", "smart", null, ["myday", "important", "planned", "assigned", "all", "inbox"]], ["g", "projects"]],
    },
    appflowy: {
      label: () => IT("m.appflowy", "AppFlowy-style"), desc: () => IT("d.appflowy", "Pages and databases first: page tree, covers and large titles, roomy editor."),
      sw: ["#00B5FF", "#F7F8FC"], detail: "popup", qa: null, keys: null,
      spec: { sideW: 250, rowPad: 6, check: 16, checkRadius: "4px", title: 14, navH: 30 },
      seq: [["g", "afp-pages"], ["lf", "tasks", () => IT("s.tasks", "Tasks"), ["inbox", "today", "upcoming"]], ["g", "projects"]],
    },
    ticktick: {
      label: () => IT("m.ticktick", "TickTick-style"), desc: () => IT("d.ticktick", "Compact rows with square priority boxes, dates on the right, details docked beside the list."),
      sw: ["#4772FA", "#F7F7F7"], detail: "panel", dock: true, qa: "ticktick", keys: null,
      spec: { sideW: 240, rowPad: 8, check: 16, checkRadius: "3px", title: 14, navH: 36 },
      seq: [["lf", "smart", null, ["today", "tomorrow", "upcoming", "inbox", "assigned"]], ["g", "projects"], ["g", "filters"], ["lf", "tags", () => IT("s.tags", "Tags"), ["contexts"]], ["lf", "end", null, ["history", "trash"]]],
    },
    things: {
      label: () => IT("m.things", "Things-style"), desc: () => IT("d.things", "Quiet lists without dividers, small square boxes, the to-do opens in place as a card."),
      sw: ["#1B6AF5", "#F3F4F6"], detail: "inrow", qa: null, keys: "things",
      spec: { sideW: 240, rowPad: 6, check: 14, checkRadius: "4px", title: 14, navH: 28 },
      seq: [["lf", "a", null, ["inbox"]], ["lf", "b", null, ["today", "upcoming", "anytime", "someday"]], ["lf", "c", null, ["history", "trash"]], ["g", "projects"]],
    },
    omnifocus: {
      label: () => IT("m.omnifocus", "OmniFocus-style"), desc: () => IT("d.omnifocus", "Perspectives with coloured tiles, outline rows with status circles, an inspector beside the list."),
      sw: ["#7A4FD0", "#F6F5F8"], detail: "panel", dock: true, qa: null, keys: null,
      spec: { sideW: 260, rowPad: 10, check: 18, checkRadius: "50%", title: 14, navH: 36, rowMinH: 44 },
      seq: [["lf", "persp", null, ["inbox", "projects", "contexts", "forecast", "important", "review-home", "history"]], ["g", "filters"], ["g", "projects"]],
    },
    superprod: {
      label: () => IT("m.superprod", "Super Productivity-style"), desc: () => IT("d.superprod", "Narrow side navigation, task cards with time tracking, a detail panel beside the list."),
      sw: ["#6495ED", "#F8F8F7"], detail: "panel", dock: true, qa: "superprod", keys: "superprod",
      spec: { sideW: 200, rowPad: 4, check: 18, checkRadius: "50%", title: 14, navH: 36, rowMinH: 40 },
      seq: [["lf", "main", null, ["today", "inbox", "planner", "boards", "calendar"]], ["g", "projects"], ["lf", "tags", () => IT("s.tags", "Tags"), ["contexts"]]],
    },
    vikunja: {
      label: () => IT("m.vikunja", "Vikunja-style"), desc: () => IT("d.vikunja", "Grey page with white cards, a wide sidebar, labels as coloured pills, tasks open in a window."),
      sw: ["#1973FF", "#F3F4F6"], detail: "popup", qa: "vikunja", keys: "vikunja",
      spec: { sideW: 300, rowPad: 6.4, check: 18, checkRadius: "4px", title: 14, navH: 38 },
      seq: [["lf", "main", null, ["focus", "upcoming", "projects", "contexts", "people"]], ["g", "projects"]],
    },
    // Plane (plane.so; js/plane-*.js): a light sidebar in Home / Your work / Workspace sections, compact 36 px rows with the
    // workflow-state icon in front, the details peek docked beside the list, Plane blue. Measured from public screenshots.
    plane: {
      label: () => IT("m.plane", "Plane-style"), desc: () => IT("d.plane", "Compact rows with workflow-state icons, a sidebar in Home, Your work and Workspace sections, and the details peek beside the list."),
      sw: ["#3F76FF", "#FFFFFF"], detail: "panel", dock: true, qa: "trellis", keys: "plane",
      spec: { sideW: 248, rowPad: 6, check: 16, checkRadius: "50%", title: 14, navH: 30 },
      seq: [["lf", "home", null, ["home", "inbox", "inbox-notifications", "drafts"]], ["lf", "work", () => IT("s.workspace", "Workspace"), ["projects", "cycles", "modules", "epics", "initiatives", "analytics"]], ["g", "projects"]],
    },
  };
  const ORDER = ["trellis", "mindwtr", "todoist", "mstodo", "appflowy", "ticktick", "things", "omnifocus", "superprod", "vikunja", "plane"];
  const NOTES = {
    "": { label: () => IT("n.none", "Same as Trellis") },
    obsidian: { label: () => IT("n.obsidian", "Obsidian-style"), desc: () => IT("nd.obsidian", "Dark first, a right sidebar with backlinks and the local graph, a dark graph view.") },
    zettlr: { label: () => IT("n.zettlr", "Zettlr-style"), desc: () => IT("nd.zettlr", "Green accent, a sidebar with outline, references and related notes; optional serif text.") },
    archive: { label: () => IT("n.archive", "The Archive-style"), desc: () => IT("nd.archive", "Minimal plain text: a search-or-create bar on top, compact note list, monospace editor.") },
  };
  const NOTES_ORDER = ["", "obsidian", "zettlr", "archive"];

  const mode = () => { const m = (typeof S !== "undefined" && S.settings && S.settings.lookFeel) || "trellis"; return MODES[m] ? m : "trellis"; };
  const notesLook = () => { const n = (typeof S !== "undefined" && S.settings && S.settings.notesLook) || ""; return NOTES[n] ? n : ""; };
  const zkOn = () => { try { return typeof ZK !== "undefined" && ZK.on && ZK.on(); } catch (e) { return false; } };
  const save = () => { if (typeof saveSettings === "function") saveSettings(); };

  /* ---------- fonts: open fonts only, loaded on demand; offline the system stacks take over ---------- */
  const FONT_URL = "https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&family=Quicksand:wght@500;700&family=Crimson+Pro:wght@400;600&display=swap";
  /** Load the web fonts stylesheet once, only when the Vikunja mode or the Zettlr notes look with serif text needs it. */
  function needFonts() {
    if (typeof document === "undefined" || document.getElementById("lf-fonts")) return;
    const want = mode() === "vikunja" || (notesLook() === "zettlr" && S.settings.lfNotesSerif); if (!want) return;
    const l = document.createElement("link"); l.id = "lf-fonts"; l.rel = "stylesheet"; l.href = FONT_URL; document.head.appendChild(l);
  }

  /* ---------- apply: body classes (cheap; runs after each render) ---------- */
  function applyClasses() {
    if (typeof document === "undefined" || !document.body) return;
    const b = document.body; const m = mode(); const want = "lf-" + m;
    if (b.dataset.lf !== m) {
      ORDER.forEach(k => b.classList.remove("lf-" + k)); b.classList.remove("lf-on", "lf-dock");
      if (m !== "trellis") { b.classList.add(want, "lf-on"); if (MODES[m].dock) b.classList.add("lf-dock"); }
      b.dataset.lf = m;
    }
    b.classList.toggle("lf-dock", (m !== "trellis" && !!MODES[m].dock) || !!(S.settings && S.settings.editorLayout && S.settings.editorLayout.dock)); // editorLayout.dock: any look (round 11, row 192)
    const n = notesLook(); NOTES_ORDER.forEach(k => { if (k) b.classList.toggle("lfz-" + k, k === n); });
    b.classList.toggle("lfz-serif", n === "zettlr" && !!(S.settings && S.settings.lfNotesSerif));
    const scope = !!n && zkOn() && (String(S.route || "").startsWith("zk") || !!document.querySelector("#viewBody .zk-head"));
    b.classList.toggle("lfz-scope", scope);
    needFonts();
  }

  /* ---------- sidebar regrouping (a SIDE_AFTER entry) ---------- */
  /* closest shapes among Trellis's own icons (no proprietary icon sets) */
  const ICON_SWAP = { things: { today: "star", someday: "archive", history: "done" }, mstodo: { important: "star", planned: "cal", all: "list" }, omnifocus: { forecast: "cal", important: "star", contexts: "tag" }, todoist: { filters: "tag" } };
  const folded = () => (typeof lpGet === "function" ? lpGet("lfFolded", {}) : {}) || {};
  /** Regroup the sidebar for the current look-and-feel mode (SIDE_AFTER): removes earlier groups, then moves the
   * existing nav buttons into the mode's foldable sections and orders the existing nav groups by the mode's sequence.
   * Trellis mode (no seq) leaves the sidebar as it is. */
  function regroupSide() {
    const side = typeof document !== "undefined" && document.getElementById("side"); if (!side) return;
    const m = mode(); const def = MODES[m];
    side.querySelectorAll(":scope > .lf-group").forEach(g => g.remove());
    side.querySelectorAll(":scope > [data-lf-order]").forEach(g => { g.style.removeProperty("order"); g.removeAttribute("data-lf-order"); g.classList.remove("lf-empty"); });
    if (!def.seq) return;
    const navOf = route => Array.from(side.querySelectorAll(`.nav[data-route="${CSS.escape(route)}"]`)).find(b => !b.closest(".pnav") && !b.closest(".side-foot"));
    const fold = folded(); const anchor = side.querySelector(":scope > .side-add") || side.querySelector(":scope > .brand");
    let last = anchor;
    def.seq.forEach((it, i) => {
      if (it[0] === "g") { const g = side.querySelector(`:scope > [data-nav-group="${it[1]}"]`); if (g) { g.style.order = String(i + 1); g.dataset.lfOrder = String(i + 1); } return; }
      const [, id, label, routes] = it;
      const btns = routes.map(navOf).filter(Boolean); if (!btns.length) return;
      const key = m + ":" + id; const isF = !!fold[key];
      const g = document.createElement("div"); g.className = "nav-group lf-group"; g.dataset.lfGroup = id; g.style.order = String(i + 1);
      const lab = typeof label === "function" ? label() : label;
      g.innerHTML = (lab ? `<div class="nav-label lf-label"><button class="nav-fold" data-act="lf-fold" data-v="${H(key)}" aria-expanded="${!isF}"><svg class="i mini fold ${isF ? "" : "open"}" viewBox="0 0 24 24" aria-hidden="true">${typeof ICONS !== "undefined" ? ICONS.arrowr : ""}</svg><span>${H(lab)}</span></button></div>` : "") + `<div class="nav-items" ${isF && lab ? "hidden" : ""}></div>`;
      const box = g.querySelector(".nav-items"); btns.forEach(b => box.appendChild(b));
      if (last && last.parentElement === side) last.after(g); else side.prepend(g);
      last = g;
    });
    const sw = ICON_SWAP[m]; if (sw && typeof ICONS !== "undefined") Object.keys(sw).forEach(route => { const b = navOf(route); const svg = b && b.querySelector("svg.i"); if (svg && ICONS[sw[route]]) svg.innerHTML = ICONS[sw[route]]; });
    side.querySelectorAll(":scope > .nav-group:not(.lf-group)").forEach(g => { if (!g.querySelector(".nav, .pnav, .area-name, [data-route]")) g.classList.add("lf-empty"); });
  }
  SIDE_AFTER.push(() => { applyClasses(); regroupSide(); });
  if (typeof ACT !== "undefined") ACT["lf-fold"] = (el, e) => { if (e) e.stopPropagation(); const f = Object.assign({}, folded()); const k = el.dataset.v; if (f[k]) delete f[k]; else f[k] = true; lpSet("lfFolded", Object.keys(f).length ? f : null); if (typeof renderSide === "function") renderSide(); };

  /* ---------- choosing a mode ---------- */
  function setEditorMode(m) {
    const el = Object.assign({}, S.settings.editorLayout || {}); el.mode = m || "panel"; S.settings.editorLayout = el;
    try { if (typeof W.placeEditor === "function") W.placeEditor(); } catch (e) { console.error(e); }
  }
  /** Switch the look to id (opts.force: even when it is current; opts.ask: a card picked, so the detail pane is offered, not
   *  set); then offer what goes with it (quick-add syntax, keys, detail pane, the tool's defaults). → false for an unknown id */
  function setMode(id, opts = {}) {
    if (!MODES[id]) return false;
    const prev = mode(); if (prev === id && !opts.force) return true;
    const st = S.settings;
    // opts.ask (a card picked): the detail pane is offered, not set
    const setDetail = !opts.ask || (!!MODES[id].detailSet && prev === "trellis"); // detailSet: picked from the Trellis look, the card switches the detail pane too (Mindwtr A37, round 10); from another look it is offered
    if (prev === "trellis" && id !== "trellis" && setDetail) st.lookFeelPrev = { editor: (st.editorLayout && st.editorLayout.mode) || "panel" };
    st.lookFeel = id === "trellis" ? undefined : id; if (id === "trellis") delete st.lookFeel;
    if (id === "trellis") { const p = st.lookFeelPrev; if (p && p.editor) setEditorMode(p.editor); delete st.lookFeelPrev; }
    else if (MODES[id].detail && setDetail) setEditorMode(MODES[id].detail);
    save(); applyClasses();
    if (typeof S.ui === "object") S.ui.lfOffer = id !== "trellis" && (offerQa(id) || offerKeys(id) || (opts.ask && offerDetail(id)) || offerBeh(id).length) ? id : null;
    if (typeof renderSide === "function") renderSide();
    if (S.openId && typeof renderDrawer === "function") { try { renderDrawer(); } catch (e) {} }
    if (typeof scheduleRender === "function") scheduleRender();
    return true;
  }
  const offerQa = id => { const q = MODES[id] && MODES[id].qa; return q && (S.settings.quickAddMode || "mindwtr") !== q ? q : null; };
  const keyOk = k => typeof KEY_PRESET_IDS === "undefined" || KEY_PRESET_IDS.includes(k);
  const offerKeys = id => { const k = MODES[id] && MODES[id].keys; return k && keyOk(k) && (S.settings.keyPreset || "standard") !== k ? k : null; };
  const offerDetail = id => { const d = MODES[id] && MODES[id].detail; return d && ((S.settings.editorLayout || {}).mode || "panel") !== d ? d : null; };
  const DETAIL = { panel: "ux.modePanel", popup: "ux.modePopup", inrow: "ux.modeInrow" };
  /* What a look's tool does by default besides its syntax, keys and detail pane (rows of Settings → Choose how Trellis works,
     applied through Choices.set), and the way its Inbox works ("inbox": asked by js/projects/inbox-project.js). Each entry:
     choice id → [settings key, the tool's value, the default when unset, short label]. */
  const RX = (k, fb) => v => IT(k, fb, v);
  const BEH = {
    mstodo: { C76: ["completeSound", true, false, RX("r10Sound", "a completion sound")], C28: ["confirmDelete", true, false, RX("r10Confirm", "confirm before deleting")] },
    superprod: { C72: ["warnUnfinishedDay", true, false, RX("r10Warn", "a warning before closing with the day unfinished")], inbox: "project" },
    vikunja: { C29: ["trashDays", 30, 90, RX("r10Trash", "trash emptied after 30 days")], C45: ["filterIncludeEmpty", true, false, RX("r10Nulls", "saved filters that include tasks without a value")], C08: ["pasteLinesDirect", true, false, RX("r10Paste", "pasted lines added at once")],
      C26: ["defaultRelation", "related", "related", () => LX("gco.bRel", "“Related” as the default relation type")], C47: ["alwaysShowBucketCount", false, false, () => LX("gco.bCountOff", "kanban counts only on columns with a limit")], inbox: "project" }, // Vikunja T18 / V26
    plane: { C41: ["projectLabels", true, false, () => LX("gco.bPjLabels", "labels per project")], C47: ["alwaysShowBucketCount", true, false, () => LX("gco.bCount", "a task count on every kanban column")] }, // Plane 104
  };
  /** Does the open workspace's Inbox work as a project? (null when that can't be read yet) */
  const inboxNow = () => { try { return Engine.liveInbox(Store.all("projects"), wsActive()) ? "project" : "status"; } catch (e) { return null; } };
  /** The look's default behaviours that differ from the current settings: [{id, value, label}] (id "inbox" for the Inbox mode). */
  function offerBeh(id) {
    const b = BEH[id]; if (!b) return [];
    const out = Object.keys(b).filter(c => c !== "inbox").filter(c => { const [k, v, def] = b[c]; const cur = S.settings[k]; return (cur === undefined || cur === null ? def : cur) !== v; }).map(c => ({ id: c, value: b[c][1], label: b[c][3]() }));
    const ib = inboxNow(); if (b.inbox && ib && ib !== b.inbox) out.push({ id: "inbox", value: b.inbox, label: RX("r10Inbox", "the Inbox as a project")() });
    return out;
  }
  /** Apply the offered default behaviours: the choice rows (Choices loads on demand), then ask about the Inbox mode. */
  function acceptBeh(list) {
    const rows = list.filter(x => x.id !== "inbox"), ib = list.find(x => x.id === "inbox");
    const chain = rows.length ? lzJS("settings/choices").then(() => rows.forEach(x => Choices.set(x.id, x.value))) : Promise.resolve();
    return chain.then(() => (ib ? lzJS("projects/inbox-project").then(() => TrellisInbox.ask(ib.value)) : null)).catch(e => console.error(e));
  }
  /** Take the look's offer: what = "both" (everything offered), "qa", "keys", "detail", "beh" (the tool's defaults) or "no". */
  function acceptOffer(what) {
    const id = S.ui.lfOffer; S.ui.lfOffer = null; if (!id || what === "no") { if (typeof scheduleRender === "function") scheduleRender(); return; }
    const q = offerQa(id), k = offerKeys(id), d = offerDetail(id), b = offerBeh(id);
    if (b.length && (what === "both" || what === "beh")) acceptBeh(b);
    if (d && (what === "both" || what === "detail")) { if (!S.settings.lookFeelPrev) S.settings.lookFeelPrev = { editor: (S.settings.editorLayout || {}).mode || "panel" }; setEditorMode(d); }
    if (q && (what === "both" || what === "qa")) { S.settings.quickAddMode = q; S.settings.quickAddModeChosen = true; }
    if (k && (what === "both" || what === "keys")) S.settings.keyPreset = k;
    save(); if (typeof toast === "function") toast(IT("applied", "Look and feel updated.")); if (typeof scheduleRender === "function") scheduleRender();
  }
  /** Set the notes look ("" removes it), save, re-apply the body classes and redraw. Returns false for an unknown look. */
  function setNotesLook(n) { if (!NOTES[n]) return false; if (n) S.settings.notesLook = n; else delete S.settings.notesLook; save(); applyClasses(); if (typeof scheduleRender === "function") scheduleRender(); return true; }
  if (typeof ACT !== "undefined") {
    ACT["lf-set"] = el => setMode(el.value || el.dataset.v, { ask: true });
    ACT["lf-more"] = el => lzJS("settings/choices").then(() => Choices.offer(el.dataset.v));
    ACT["lf-offer"] = el => acceptOffer(el.dataset.v);
    ACT["lf-notes"] = el => setNotesLook(el.value);
    ACT["lf-serif"] = el => { S.settings.lfNotesSerif = !!el.checked; save(); applyClasses(); if (typeof scheduleRender === "function") scheduleRender(); };
  }

  /* ---------- Settings → Appearance → Look and feel ---------- */
  const QA_NAMES = { mindwtr: "Mindwtr", todoist: "Todoist", ticktick: "TickTick", superprod: "Super Productivity", vikunja: "Vikunja", trellis: "Trellis", mstodo: "Microsoft To Do" };
  const keyName = k => (typeof KEY_PRESET_LABELS !== "undefined" && KEY_PRESET_LABELS[k]) || k;
  /** Settings → Appearance → Look and feel: the look cards, the offer after picking one, and the slip-box notes look. */
  function settingsHTML() {
    const cur = mode();
    const cards = ORDER.map(id => { const m = MODES[id]; return `<label class="lf-card ${cur === id ? "on" : ""}"><input type="radio" name="lfMode" value="${id}" ${cur === id ? "checked" : ""} data-act-change="lf-set"><span class="lf-swatch" style="--lf-a:${m.sw[0]};--lf-b:${m.sw[1]}" aria-hidden="true"></span><span class="lf-ct"><b>${H(m.label())}</b><span class="sub">${H(m.desc())}</span></span></label>`; }).join("");
    let offer = "";
    const oid = S.ui && S.ui.lfOffer;
    if (oid && MODES[oid]) {
      const q = offerQa(oid), k = offerKeys(oid), d = offerDetail(oid), b = offerBeh(oid);
      if (q || k || d || b.length) {
        const parts = [];
        if (q) parts.push(IT("offerQa", "the {name} quick-add syntax", { name: QA_NAMES[q] || q }));
        if (k) parts.push(IT("offerKeys", "the {name} keyboard shortcuts", { name: keyName(k) }));
        if (d) parts.push(L("cho.lfDetail", { mode: L(DETAIL[d]) }));
        if (b.length) parts.push(RX("r10Beh", "{name}'s defaults ({list})")({ name: QA_NAMES[oid] || MODES[oid].label(), list: b.map(x => x.label).join(", ") }));
        const one = parts.length === 1, bt = (v, l, p) => `<button type="button" class="btn sm ${p ? "primary" : ""}" data-act="lf-offer" data-v="${v}">${H(l)}</button>`;
        offer = `<div class="callout lf-offer" role="status"><p>${H(IT("offer", "Also switch to {what}?", { what: parts.slice(0, -1).join(", ") + (one ? "" : IT("and", " and ")) + parts[parts.length - 1] }))}</p><div class="hstack">${bt("both", q && k && !d && !b.length ? IT("offerBoth", "Switch both") : L("cho.lfAll"), 1)}${q ? bt("qa", IT("offerQaBtn", "Quick add only")) : ""}${k ? bt("keys", IT("offerKeysBtn", "Shortcuts only")) : ""}${d ? bt("detail", L("cho.lfDetailBtn")) : ""}${b.length ? bt("beh", RX("r10BehBtn", "Defaults only")()) : ""}${bt("no", IT("offerNo", "Keep my settings"))}<button type="button" class="btn sm" data-act="lf-more" data-v="${H(oid)}">${H(L("cho.lfMore", { name: MODES[oid].label() }))}</button></div></div>`;
      }
    }
    const n = notesLook();
    const notes = typeof ZK !== "undefined" ? `<div class="fl-field lf-notes"><label for="lf-notes-sel">${H(IT("notesTitle", "Notes look (slip box)"))}</label><select id="lf-notes-sel" class="ctl" data-act-change="lf-notes" style="max-width:280px">${NOTES_ORDER.map(k => `<option value="${k}" ${n === k ? "selected" : ""}>${H(NOTES[k].label())}</option>`).join("")}</select><div class="sub">${H(n ? NOTES[n].desc() : IT("notesSub", "Applies to the slip box only, while Zettelkasten mode is on."))}${!zkOn() && n ? " " + H(IT("notesOff", "Turn on Zettelkasten mode in Settings → General to see it.")) : ""}</div>${n === "zettlr" ? `<label class="switch"><input type="checkbox" data-act-change="lf-serif" ${S.settings.lfNotesSerif ? "checked" : ""}><span>${H(IT("serif", "Readable serif text"))}</span></label>` : ""}</div>` : "";
    return `<p class="muted" style="margin:0">${H(IT("sub", "Make Trellis look and work like the tool you know. Layout, spacing, colours and where details open change; your data doesn't."))}</p><div class="lf-grid" role="radiogroup" aria-label="${H(IT("title", "Look and feel"))}">${cards}</div>${offer}${notes}`;
  }
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "lf-look", title: () => IT("title", "Look and feel"), html: settingsHTML });
    if (typeof W.SETTINGS_CATEGORY_OF === "object" && W.SETTINGS_CATEGORY_OF) W.SETTINGS_CATEGORY_OF["lf-look"] = "appearance";
  }

  /* ---------- Vikunja shows a priority label only for high priorities ---------- */
  if (typeof ROW_META !== "undefined") ROW_META.push(t => {
    if (mode() !== "vikunja" || !t || (t.priority || 0) < 3) return "";
    const p = t.priority; const l = p >= 5 ? IT("vp.now", "Do now") : p === 4 ? IT("vp.urgent", "Urgent") : IT("vp.high", "High");
    return `<span class="lf-vprio">${H("! " + l)}</span>`;
  });

  if (typeof AFTER !== "undefined") AFTER.push(() => { try { applyClasses(); } catch (e) { console.error(e); } });

  /* ---------- CSS ---------- */
  const TOK = ["bg", "surface", "surface-2", "line", "fg", "muted", "accent", "accent-ink", "accent-soft", "p1", "p2", "p3", "p4", "lf-side", "lf-div"];
  const decl = vals => TOK.map((k, i) => (vals[i] ? `--${k}:${vals[i]};` : "")).join("");
  /* light / dark token sets: bg surface surface-2 line fg muted accent accent-ink accent-soft p1 p2 p3 p4 side divider */
  const THEMES = {
    mindwtr: [["#FFFFFF", "#FFFFFF", "#F1F5F9", "#D6D6DB", "#020817", "#61616B", "#0B5CE0", "#F8FAFC", "#EEF4FE", "#DC2626", "#C2410C", "#A16207", "#6B7280", "#FFFFFF", "#E8E8EC"],
      ["#1D2025", "#23272E", "#31363F", "#434956", "#E5E7EB", "#A9AFBC", "#66A0FA", "#1D2025", "#232E40", "#F87171", "#FB923C", "#FACC15", "#9CA3AF", "#23272E", "#31363F"]],
    todoist: [["#FFFFFF", "#FFFFFF", "#F5F3F1", "#E6E6E6", "#202020", "#666666", "#C3392C", "#FFFFFF", "#FFEFE5", "#D1453B", "#EB8909", "#246FE0", "#808080", "#FCFAF8", "#F0F0F0"],
      ["#1F1F1F", "#282828", "#333333", "#3D3D3D", "#E8E8E8", "#A3A3A3", "#FF7A6E", "#1F1F1F", "#3A2522", "#FF7066", "#FF9A14", "#5297FF", "#8A8A8A", "#282828", "#2E2E2E"]],
    mstodo: [["#F4F6FA", "#FFFFFF", "#F3F2F1", "#E1DFDD", "#252423", "#605E5C", "#2564CF", "#FFFFFF", "#EFF6FC", "#C4314B", "#CA5010", "#2564CF", "#8A8886", "#FAF9F8", "#EDEBE9"],
      ["#1B1A19", "#292827", "#3B3A39", "#484644", "#F3F2F1", "#C8C6C4", "#7AA7F7", "#1B1A19", "#1F2A3D", "#F1707B", "#F0A060", "#7AA7F7", "#979593", "#252423", "#323130"]],
    appflowy: [["#FFFFFF", "#FFFFFF", "#F2F3F5", "#E8E8E8", "#333333", "#626770", "#0072B5", "#FFFFFF", "#E0F8FF", "#E5484D", "#F08C00", "#0072B5", "#8F959E", "#F7F8FC", "#EDEDED"],
      ["#1A202C", "#232B38", "#2C3544", "#3A4556", "#E0E0E0", "#A0A8B8", "#33C4FF", "#0B1220", "#163246", "#FF7A80", "#FFB347", "#33C4FF", "#8A93A3", "#232B38", "#2C3544"]],
    ticktick: [["#FFFFFF", "#FFFFFF", "#F2F2F2", "#E8E8E8", "#191919", "#6B6B6B", "#3D66E8", "#FFFFFF", "#E7EDFF", "#D52B24", "#E09400", "#3D66E8", "#9B9B9B", "#F7F7F7", "#EFEFEF"],
      ["#1C1C1C", "#242424", "#2E2E2E", "#363636", "#E8E8E8", "#A0A0A0", "#7B98FF", "#141414", "#232C47", "#FF6B63", "#FFB23F", "#7B98FF", "#8A8A8A", "#202020", "#2A2A2A"]],
    things: [["#FFFFFF", "#FFFFFF", "#F3F4F6", "#E6E6E8", "#1D1D1F", "#636368", "#1660E8", "#FFFFFF", "#DCE8FD", "#E5484D", "#D97706", "#1660E8", "#8E8E93", "#F3F4F6", "#FFFFFF"],
      ["#1E1F21", "#26282B", "#303236", "#3A3C40", "#ECECED", "#ABABB0", "#5B9BFF", "#0E1830", "#233A5E", "#FF6B6E", "#F5A524", "#5B9BFF", "#8E8E93", "#26272A", "#1E1F21"]],
    omnifocus: [["#FFFFFF", "#FFFFFF", "#EFEDF3", "#E4E1EA", "#1F1D24", "#66626E", "#7046C9", "#FFFFFF", "#EFE8FB", "#C62828", "#B45309", "#7046C9", "#8C8794", "#F6F5F8", "#ECEAF0"],
      ["#1C1B20", "#26252B", "#312F37", "#3D3A44", "#ECEBEF", "#A7A3B0", "#B096F2", "#1C1B20", "#2E2640", "#FF7A7A", "#F5A524", "#B096F2", "#8C8794", "#242329", "#2A2930"]],
    superprod: [["#F8F8F7", "#FFFFFF", "#EBEBEB", "#D0D0D0", "#2C2C2C", "#636363", "#3A64C2", "#FFFFFF", "#E3EBFB", "#E11826", "#E65100", "#3A64C2", "#8A8A8A", "#F8F8F7", "#E6E6E6"],
      ["#131314", "#1E1E1F", "#2A2A2B", "#333334", "#E6E6E6", "#A6A6A6", "#8FB0F3", "#131314", "#1F2940", "#FF6B74", "#FFA040", "#8FB0F3", "#8A8A8A", "#131314", "#262627"]],
    vikunja: [["#F3F4F6", "#FFFFFF", "#E5E7EB", "#E1E4E8", "#1F2937", "#4B5563", "#0F62E6", "#FFFFFF", "#E8F0FF", "#DC2626", "#C2410C", "#0F62E6", "#6B7280", "#F3F4F6", "#EEF0F3"],
      ["#18191B", "#222427", "#2C2F33", "#393C41", "#E6E8EB", "#A3A9B3", "#5A9BFF", "#0D1626", "#1D2B45", "#F87171", "#FB923C", "#5A9BFF", "#9CA3AF", "#18191B", "#2A2D31"]],
    plane: [["#FFFFFF", "#FFFFFF", "#F5F5F5", "#E5E5E5", "#171717", "#6B6B6B", "#2D5FDB", "#FFFFFF", "#EBF1FF", "#DC2626", "#EA580C", "#2D5FDB", "#737373", "#FAFAFA", "#EEEEEE"],
      ["#141414", "#1C1C1C", "#262626", "#2E2E2E", "#E5E5E5", "#A3A3A3", "#5C8DFF", "#0F172A", "#1D2840", "#F87171", "#FB923C", "#5C8DFF", "#8A8A8A", "#181818", "#262626"]],
  };
  const NTHEMES = {
    obsidian: [["#FFFFFF", "#FFFFFF", "#F6F6F6", "#E3E3E3", "#222222", "#5C5C5C", "#6C3FE0", "#FFFFFF", "#EFE9FD", "", "", "", "", "#F6F6F6", "#ECECEC"],
      ["#1E1E1E", "#262626", "#2E2E2E", "#363636", "#DADADA", "#A3A3A3", "#A788F7", "#1E1E1E", "#2C2540", "", "", "", "", "#262626", "#2A2A2A"]],
    zettlr: [["#FFFFFF", "#FFFFFF", "#F2F2F2", "#E0E0E0", "#1E1E1E", "#5E5E5E", "#127A55", "#FFFFFF", "#DFF5EC", "", "", "", "", "#F2F2F2", "#EAEAEA"],
      ["#1D1D1D", "#262626", "#2C2C2C", "#3A3A3A", "#E2E2E2", "#A8A8A8", "#3FD39E", "#0E1F18", "#163329", "", "", "", "", "#2C2C2C", "#2A2A2A"]],
    archive: [["#FCFCFB", "#FCFCFB", "#F0F0EE", "#DDDDDA", "#1C1C1C", "#5F5F5F", "#2A62B8", "#FFFFFF", "#E2ECFA", "", "", "", "", "#F5F5F3", "#E8E8E6"],
      ["#1A1A1A", "#1E1E1E", "#262626", "#333333", "#DDDDDD", "#A0A0A0", "#7FAAF0", "#141414", "#1E2A40", "", "", "", "", "#202020", "#262626"]],
  };
  /** CSS that sets a mode's light and dark tokens t = [light, dark] on selector sel: light by default with dark under
   * the system dark preference and data-theme=dark, or (darkFirst) dark unless data-theme=light. */
  const themeCSS = (sel, t, darkFirst) => {
    const [l, d] = t;
    if (darkFirst) return `:root:not([data-theme="light"]) ${sel}{${decl(d)}color-scheme:dark}:root[data-theme="light"] ${sel}{${decl(l)}color-scheme:light}`;
    return `${sel}{${decl(l)}}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) ${sel}{${decl(d)}}}:root[data-theme="dark"] ${sel}{${decl(d)}}`;
  };
  const SYS = `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

  let css = Object.keys(THEMES).map(k => themeCSS(`body.lf-${k}`, THEMES[k])).join("\n");
  css += Object.keys(NTHEMES).map(k => themeCSS(`body.lfz-${k}.lfz-scope`, NTHEMES[k], k === "obsidian")).join("\n");
  css += `
/* ---- shared (any mode) ---- */
.lf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.lf-card{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface);cursor:pointer;min-width:0}
.lf-card.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
.lf-card input{position:absolute;opacity:0;width:1px;height:1px}
.lf-card:focus-within{outline:2px solid var(--accent);outline-offset:2px}
.lf-swatch{flex:none;width:30px;height:30px;border-radius:8px;background:linear-gradient(135deg,var(--lf-b) 0 50%,var(--lf-a) 50% 100%);border:1px solid var(--line)}
.lf-ct{display:flex;flex-direction:column;gap:2px;min-width:0}
.lf-ct b{font-weight:600}
.lf-ct .sub{font-size:12px;color:var(--muted)}
.lf-offer{margin-top:10px;display:flex;flex-direction:column;gap:8px}
.lf-offer p{margin:0}
.lf-notes{margin-top:12px;display:flex;flex-direction:column;gap:6px}
.lf-notes .sub{font-size:12px;color:var(--muted)}
.lf-vprio{color:oklch(from var(--p1) clamp(var(--ink-min),l,var(--ink-max)) c h);font-weight:700}
body.lf-on #side > *{order:50}
body.lf-on #side > .brand{order:-3}
body.lf-on #side > .side-add{order:-2}
body.lf-on #side > .side-foot{order:99;margin-top:auto}
body.lf-on #side>.w13b-asw{order:98;margin-top:auto}body.lf-on #side>.w13b-asw~.side-foot{margin-top:0}
body.lf-on #side > .lf-empty{display:none}
body.lf-on .side{background:var(--lf-side)}
body.lf-on .row{transition:background-color .12s ease,opacity .2s ease}
@media (min-width:861px){body.lf-on .app{grid-template-columns:var(--lf-side-w,256px) minmax(0,1fr)}}
/* docked side panel (To Do, TickTick, OmniFocus, Super Productivity): the list shrinks instead of being covered */
@media (min-width:1100px){
  body.lf-dock[data-ux-editor="panel"]:has(#drawer:not([hidden])) .app{margin-inline-end:var(--lf-dock-w,380px)}
  body.lf-dock[data-ux-editor="panel"] .drawer{width:var(--lf-dock-w,380px);box-shadow:none}
  body.lf-dock[data-ux-editor="panel"] #scrim{display:none!important}
}

/* ---- Mindwtr-style ---- */
body.lf-mindwtr{--lf-side-w:256px;--f-body:${SYS};--f-display:${SYS}}
body.lf-mindwtr .side{border-right:1px solid var(--line);padding:20px 12px 12px;gap:14px}
body.lf-mindwtr .brand b{font-family:var(--f-body);font-size:16px;font-weight:600;letter-spacing:-.01em}
body.lf-mindwtr .side-add{height:36px;justify-content:flex-start;border-radius:6px;border-color:color-mix(in srgb,var(--accent) 40%,transparent);background:color-mix(in srgb,var(--accent) 5%,var(--lf-side));color:var(--accent);font-weight:600}
body.lf-mindwtr .nav{height:36px;padding:0 10px;border-radius:6px;gap:10px;font-size:14px;color:var(--muted);font-weight:500}
body.lf-mindwtr .nav .i{width:16px;height:16px}
body.lf-mindwtr .nav:hover{background:color-mix(in srgb,var(--surface-2) 80%,transparent);color:var(--fg)}
body.lf-mindwtr .lf-group[data-lf-group="focus"] .nav,body.lf-mindwtr .nav[data-route="projects"]{color:var(--fg);font-weight:600}
body.lf-mindwtr .lf-group[data-lf-group="focus"] .nav .i,body.lf-mindwtr .nav[data-route="projects"] .i{color:var(--accent)}
body.lf-mindwtr .nav[data-route="history"],body.lf-mindwtr .nav[data-route="trash"]{color:var(--muted)}
body.lf-mindwtr #side .nav.on{background:color-mix(in srgb,var(--accent) 7%,var(--lf-side));color:var(--accent);box-shadow:none;font-weight:500}
body.lf-mindwtr #side .nav.on .i{color:var(--accent)}
body.lf-mindwtr .nav .n{min-width:20px;height:20px;border-radius:999px;background:var(--surface-2);color:var(--muted);font:600 11px/20px var(--f-body);text-align:center;padding:0 6px}
body.lf-mindwtr .nav.on .n{background:var(--accent);color:var(--accent-ink)}
body.lf-mindwtr .nav-label{font-size:10px;letter-spacing:.16em;font-weight:600;height:28px;padding:0 10px}
body.lf-mindwtr .view{max-width:896px;padding-top:24px}
body.lf-mindwtr .vh h1{font-family:var(--f-body);font-size:30px;font-weight:600;letter-spacing:-.025em}
body.lf-mindwtr .qa{border-radius:8px}
body.lf-mindwtr .group-h{font-family:var(--f-body);font-size:14px;font-weight:600;border-bottom:0}
body.lf-mindwtr .row{border-bottom:0;border-radius:8px;padding:12px;gap:12px;position:relative}
body.lf-mindwtr.dens-compact .row{padding:10px;gap:8px}
body.lf-mindwtr.dens-condensed .row{padding:6px 10px;gap:6px}
body.lf-mindwtr .row:hover{background:color-mix(in srgb,var(--surface-2) 60%,transparent)}
body.lf-mindwtr .row.sel{background:color-mix(in srgb,var(--accent) 6%,transparent);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--accent) 40%,transparent)}
body.lf-mindwtr .row-title{font-size:16px;font-weight:600;transition:color .12s}
body.lf-mindwtr.dens-compact .row-title,body.lf-mindwtr.dens-condensed .row-title{font-size:14px}
body.lf-mindwtr .row:hover .row-title{color:var(--accent)}
body.lf-mindwtr .check,body.lf-mindwtr .check.p1,body.lf-mindwtr .check.p2,body.lf-mindwtr .check.p3{width:20px;height:20px;border:1.5px solid var(--muted);background:transparent}
body.lf-mindwtr .is-done .check{background:#228145;border-color:#228145;color:#fff}
body.lf-mindwtr .row:has(> .check.p1)::before,body.lf-mindwtr .row:has(> .check.p2)::before,body.lf-mindwtr .row:has(> .check.p3)::before{content:"";position:absolute;inset-block:8px;inset-inline-start:2px;width:3px;border-radius:3px;pointer-events:none}
body.lf-mindwtr .row:has(> .check.p1)::before{background:#DC2626}
body.lf-mindwtr .row:has(> .check.p2)::before{background:#F97316}
body.lf-mindwtr .row:has(> .check.p3)::before{background:#CA8A04}
body.lf-mindwtr .row-meta{gap:6px}
body.lf-mindwtr .row-meta > span{background:var(--surface-2);border-radius:6px;padding:2px 8px;font-size:11px;font-weight:500;letter-spacing:.02em}
body.lf-mindwtr .chip{border-radius:6px}
body.lf-mindwtr .drawer.ux-inrow{border-radius:8px;border:1px solid var(--line)}
@media (min-width:861px) and (max-width:1023px){
  body.lf-mindwtr .app{grid-template-columns:64px minmax(0,1fr)}
  body.lf-mindwtr .side{padding:8px;overflow-x:hidden}
  body.lf-mindwtr .side .nav .t,body.lf-mindwtr .side .nav .n,body.lf-mindwtr .side .nav-label,body.lf-mindwtr .side .brand b,body.lf-mindwtr .side .area-name,body.lf-mindwtr .side .twisty{display:none}
  body.lf-mindwtr .side .nav{justify-content:center;height:40px;padding:0}
  body.lf-mindwtr .side-add{font-size:0;justify-content:center;padding:0}
}
body.lf-mindwtr #tabbar > [data-route="focus"]{order:-1}

/* ---- Todoist-style ---- */
body.lf-todoist{--lf-side-w:280px;--f-body:${SYS};--f-display:${SYS}}
body.lf-todoist .side{border-right:0;padding:12px 10px 16px;gap:10px}
body.lf-todoist .brand b{font-family:var(--f-body);font-size:15px;font-weight:600}
body.lf-todoist .side-add{border:0;background:transparent;justify-content:flex-start;color:var(--accent);font-weight:600;padding:6px 8px}
body.lf-todoist .side-add .i{background:var(--accent);color:var(--accent-ink);border-radius:50%;padding:2px;width:20px;height:20px}
body.lf-todoist .nav{height:34px;padding:0 8px;border-radius:5px;font-size:14px;gap:8px}
body.lf-todoist .nav:hover{background:color-mix(in srgb,var(--fg) 5%,transparent)}
body.lf-todoist .nav.on{background:var(--accent-soft);color:var(--accent);box-shadow:none;font-weight:500}
body.lf-todoist .nav.on .i{color:var(--accent)}
body.lf-todoist .nav .n{font-family:var(--f-body);font-size:12px}
body.lf-todoist .nav-label{text-transform:none;letter-spacing:0;font-size:13px;font-weight:600;color:var(--muted)}
body.lf-todoist .view{max-width:800px}
body.lf-todoist .vh h1{font-family:var(--f-body);font-size:26px;font-weight:700;letter-spacing:0}
body.lf-todoist .group-h{font-family:var(--f-body);font-size:14px;font-weight:700;border-bottom:1px solid var(--lf-div)}
body.lf-todoist .row{border-radius:0;border-bottom:1px solid var(--lf-div);padding:8px 0;gap:8px}
body.lf-todoist .row:hover{background:transparent}
body.lf-todoist .row.sel{background:var(--accent-soft)}
body.lf-todoist .row-title{font-size:14px;font-weight:400}
body.lf-todoist .check{width:18px;height:18px;border:1px solid var(--p4);background:transparent}
body.lf-todoist .check.p1{border:2px solid var(--p1);background:color-mix(in srgb,var(--p1) 10%,transparent)}
body.lf-todoist .check.p2{border:2px solid var(--p2);background:color-mix(in srgb,var(--p2) 10%,transparent)}
body.lf-todoist .check.p3{border:2px solid var(--p3);background:color-mix(in srgb,var(--p3) 10%,transparent)}
body.lf-todoist .row .tog,body.lf-todoist .row .row-acts{opacity:0}
body.lf-todoist .row:hover .tog,body.lf-todoist .row:focus-within .tog,body.lf-todoist .row:hover .row-acts,body.lf-todoist .row:focus-within .row-acts,body.lf-todoist .row .tog.on{opacity:1}
body.lf-todoist .m-today{color:#058527}
:root[data-theme="dark"] body.lf-todoist .m-today{color:#3BB273}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) body.lf-todoist .m-today{color:#3BB273}}
body.lf-todoist .m-label{font-weight:400}
body.lf-todoist .qa{border-color:transparent;background:transparent;padding-left:0}
body.lf-todoist .qa .plus{color:var(--accent)}
body.lf-todoist .qa:focus-within{border-color:var(--line);background:var(--surface);box-shadow:0 1px 4px rgba(0,0,0,.08);padding-left:12px}
body.lf-todoist[data-ux-editor="popup"] .drawer:not([hidden]){border-radius:10px;width:min(864px,calc(100vw - 48px))}

/* ---- Microsoft To Do-style ---- */
body.lf-mstodo{--lf-side-w:290px;--lf-dock-w:360px;--f-body:"Segoe UI Variable Text","Segoe UI",${SYS};--f-display:"Segoe UI Variable Display","Segoe UI",${SYS};--lf-depth:0 .3px .9px rgba(0,0,0,.1),0 1.6px 3.6px rgba(0,0,0,.13)}
body.lf-mstodo .side{border-right:0;padding:12px 8px;gap:4px}
body.lf-mstodo .brand b{font-family:var(--f-body);font-size:16px;font-weight:600}
body.lf-mstodo .side-add{border:0;background:transparent;justify-content:flex-start;color:var(--accent)}
body.lf-mstodo .lf-group[data-lf-group="smart"]{border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:6px}
body.lf-mstodo .nav{height:36px;padding:0 12px;border-radius:4px;font-size:14px;gap:14px}
body.lf-mstodo .nav .i{width:20px;height:20px}
body.lf-mstodo .nav:hover{background:color-mix(in srgb,var(--fg) 5%,transparent)}
body.lf-mstodo .nav.on{background:color-mix(in srgb,var(--fg) 8%,var(--lf-side));box-shadow:none;font-weight:600}
body.lf-mstodo .nav[data-route="myday"] .i{color:#7A7A7A}
body.lf-mstodo .nav[data-route="important"] .i{color:#C4314B}
body.lf-mstodo .nav[data-route="planned"] .i{color:#0F7B76}
body.lf-mstodo .nav[data-route="assigned"] .i{color:#3D8B40}
body.lf-mstodo .nav[data-route="all"] .i,body.lf-mstodo .nav[data-route="inbox"] .i{color:var(--accent)}
body.lf-mstodo .nav .n{font-family:var(--f-body)}
body.lf-mstodo .vh h1{font-family:var(--f-display);font-size:24px;font-weight:600;color:var(--accent);letter-spacing:0}
body.lf-mstodo .qa{min-height:52px;border:0;border-radius:4px;background:var(--surface);box-shadow:var(--lf-depth)}
body.lf-mstodo .qa .plus{color:var(--accent)}
body.lf-mstodo .group-h{font-family:var(--f-body);font-size:14px;font-weight:600;border-bottom:0}
body.lf-mstodo .row{background:var(--surface);border:0;border-radius:4px;min-height:52px;padding:10px 12px;margin-bottom:2px;box-shadow:var(--lf-depth);align-items:center;gap:12px}
body.lf-mstodo .row:hover{background:color-mix(in srgb,var(--fg) 4%,var(--surface))}
body.lf-mstodo .row.sel{background:var(--accent-soft)}
body.lf-mstodo .row-title{font-size:14px}
body.lf-mstodo .row-meta{margin-top:1px}
body.lf-mstodo .check,body.lf-mstodo .check.p1,body.lf-mstodo .check.p2,body.lf-mstodo .check.p3{width:18px;height:18px;border:1px solid var(--muted);background:transparent;margin-top:0}
body.lf-mstodo .is-done .check{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
body.lf-mstodo .tog.star.on{color:var(--accent)}
body.lf-mstodo .drawer{background:var(--lf-side)}
body.lf-mstodo .drawer .dsec{background:var(--surface);border-radius:4px;box-shadow:var(--lf-depth);padding:10px 12px}

/* ---- AppFlowy-style ---- */
body.lf-appflowy{--lf-side-w:250px;--f-body:"Inter",${SYS};--f-display:"Inter",${SYS}}
body.lf-appflowy .side{border-right:1px solid var(--lf-div);padding:12px 8px;gap:10px}
body.lf-appflowy .brand b{font-family:var(--f-body);font-size:15px;font-weight:600}
body.lf-appflowy .side-add{border:0;background:transparent;justify-content:flex-start;color:var(--muted);font-weight:500}
body.lf-appflowy .nav{height:30px;padding:0 8px;border-radius:6px;font-size:14px;gap:8px}
body.lf-appflowy .nav:hover{background:color-mix(in srgb,var(--fg) 6%,transparent)}
body.lf-appflowy .nav.on{background:var(--accent-soft);box-shadow:none;font-weight:500;color:var(--fg)}
body.lf-appflowy .nav-label{text-transform:none;letter-spacing:0;font-size:12px;font-weight:500}
body.lf-appflowy .vh h1{font-family:var(--f-body);font-size:36px;font-weight:700;letter-spacing:-.01em}
body.lf-appflowy .row{border-bottom:1px solid var(--lf-div);border-radius:6px;padding:6px 4px}
body.lf-appflowy .row:hover{background:color-mix(in srgb,var(--fg) 4%,transparent)}
body.lf-appflowy .check,body.lf-appflowy .check.p1,body.lf-appflowy .check.p2,body.lf-appflowy .check.p3{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--muted);background:transparent;margin-top:2px}
body.lf-appflowy .is-done .check{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
body.lf-appflowy .afp-title{font-size:40px;font-weight:700;line-height:1.2}
body.lf-appflowy .afp-body{font-size:16px;line-height:1.5}
body.lf-appflowy .afp-cover{height:230px;border-radius:0}
body.lf-appflowy .afp-icon-big{font-size:60px}
body.lf-appflowy .afe-menu{border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.14);width:300px}
body.lf-appflowy .afd-grid td,body.lf-appflowy .afd-grid th{border-color:var(--lf-div)}
body.lf-appflowy .afd-kbcol{width:256px}
body.lf-appflowy .afd-card,body.lf-appflowy .kcard{border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.08)}

/* ---- TickTick-style ---- */
body.lf-ticktick{--lf-side-w:240px;--lf-dock-w:400px;--f-body:${SYS};--f-display:${SYS}}
body.lf-ticktick .side{border-right:1px solid var(--lf-div);border-left:6px solid color-mix(in srgb,var(--fg) 6%,var(--lf-side));padding:12px 8px;gap:10px}
body.lf-ticktick .nav{height:36px;padding:0 10px;border-radius:6px;font-size:14px}
body.lf-ticktick .nav.on{background:color-mix(in srgb,var(--fg) 7%,var(--lf-side));box-shadow:none;font-weight:500}
body.lf-ticktick .nav.on .i{color:var(--accent)}
body.lf-ticktick .nav-label{text-transform:none;letter-spacing:0;font-size:12px}
body.lf-ticktick .vh h1{font-family:var(--f-body);font-size:20px;font-weight:700;letter-spacing:0}
body.lf-ticktick .qa{background:var(--surface-2);border-color:transparent;border-radius:6px}
body.lf-ticktick .qa:focus-within{background:var(--surface);border-color:var(--accent);box-shadow:none}
body.lf-ticktick .group-h{font-family:var(--f-body);font-size:13px;font-weight:600}
body.lf-ticktick .row{border-bottom:1px solid var(--lf-div);border-radius:0;padding:8px 4px;gap:10px;align-items:center}
body.lf-ticktick .row:hover{background:color-mix(in srgb,var(--fg) 3%,transparent)}
body.lf-ticktick .row-main{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 12px}
body.lf-ticktick .row-title{flex:1 1 200px;font-size:14px}
body.lf-ticktick .row-meta{margin-top:0;justify-content:flex-end}
body.lf-ticktick .check{width:16px;height:16px;border-radius:3px;border:1.5px solid var(--p4);background:transparent;margin-top:0}
body.lf-ticktick .check.p1{border-color:var(--p1);background:color-mix(in srgb,var(--p1) 8%,transparent)}
body.lf-ticktick .check.p2{border-color:var(--p2);background:color-mix(in srgb,var(--p2) 8%,transparent)}
body.lf-ticktick .check.p3{border-color:var(--p3);background:color-mix(in srgb,var(--p3) 8%,transparent)}
body.lf-ticktick .m-label{border-radius:999px;padding:0 6px;background:color-mix(in srgb,currentColor 12%,transparent)}

/* ---- Things-style ---- */
body.lf-things{--lf-side-w:240px;--f-body:${SYS};--f-display:${SYS}}
body.lf-things .side{border-right:1px solid var(--line);padding:16px 10px;gap:18px}
body.lf-things .brand b{font-family:var(--f-body);font-size:15px;font-weight:600}
body.lf-things .side-add{border:0;background:transparent;justify-content:flex-start;color:var(--muted)}
body.lf-things .nav{height:28px;padding:0 8px;border-radius:6px;font-size:14px;gap:8px}
body.lf-things .nav:hover{background:transparent}
body.lf-things .nav.on{background:color-mix(in srgb,var(--fg) 9%,var(--lf-side));box-shadow:none;font-weight:500}
body.lf-things .nav[data-route="inbox"] .i{color:#1B88F4}
body.lf-things .nav[data-route="today"] .i{color:#E8A800}
body.lf-things .nav[data-route="upcoming"] .i{color:#E5484D}
body.lf-things .nav[data-route="anytime"] .i{color:#2E9C8F}
body.lf-things .nav[data-route="someday"] .i{color:#B8925A}
body.lf-things .nav[data-route="history"] .i{color:#3E9B4F}
body.lf-things .nav-label{text-transform:none;letter-spacing:0;font-size:13px;font-weight:700;color:var(--fg)}
@media (min-width:1100px){body.lf-things .view{padding-inline:60px}}
body.lf-things .vh h1{font-family:var(--f-body);font-size:28px;font-weight:700;letter-spacing:0}
body.lf-things .group-h{font-family:var(--f-body);font-size:14px;font-weight:700;color:var(--accent);border-bottom:1px solid var(--line)}
body.lf-things .row{border-bottom:0;border-radius:6px;padding:6px 8px;gap:10px}
body.lf-things .row:hover{background:transparent}
body.lf-things .row.sel{background:var(--accent-soft)}
body.lf-things .row-title{font-size:14px}
body.lf-things .check,body.lf-things .check.p1,body.lf-things .check.p2,body.lf-things .check.p3{width:14px;height:14px;border-radius:4px;border:1.5px solid var(--muted);background:transparent;margin-top:3px}
body.lf-things .check svg{width:10px;height:10px}
body.lf-things .is-done .check{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
body.lf-things .m-label{background:var(--surface-2);color:var(--muted)!important;border-radius:999px;padding:0 7px;font-size:11px}
body.lf-things .drawer.ux-inrow{border-radius:8px;border:0;box-shadow:0 4px 16px rgba(0,0,0,.14)}

/* ---- OmniFocus-style ---- */
body.lf-omnifocus{--lf-side-w:260px;--lf-dock-w:340px;--f-body:${SYS};--f-display:${SYS}}
body.lf-omnifocus .side{border-right:1px solid var(--line);padding:14px 10px;gap:10px}
body.lf-omnifocus .nav{height:36px;padding:0 8px;border-radius:6px;font-size:14px;gap:10px}
body.lf-omnifocus .lf-group .nav .i{width:22px;height:22px;padding:3px;border-radius:5px;color:#fff;background:#6B7280}
body.lf-omnifocus .nav[data-route="inbox"] .i{background:#4F7396}
body.lf-omnifocus .nav[data-route="projects"] .i{background:#2F6FE0}
body.lf-omnifocus .nav[data-route="contexts"] .i{background:#8E4EC6}
body.lf-omnifocus .nav[data-route="forecast"] .i{background:#D93A3A}
body.lf-omnifocus .nav[data-route="important"] .i{background:#E07800}
body.lf-omnifocus .nav[data-route="review-home"] .i{background:#6A4FD0}
body.lf-omnifocus .nav[data-route="history"] .i{background:#4E8D4A}
body.lf-omnifocus .nav.on{background:var(--accent-soft);box-shadow:none;font-weight:600}
body.lf-omnifocus .vh h1{font-family:var(--f-body);font-size:24px;font-weight:700;letter-spacing:0}
body.lf-omnifocus .row{border-bottom:1px solid var(--lf-div);border-radius:0;padding:10px 4px;min-height:44px;gap:10px}
body.lf-omnifocus .row:hover{background:color-mix(in srgb,var(--accent) 4%,transparent)}
body.lf-omnifocus .check,body.lf-omnifocus .check.p1,body.lf-omnifocus .check.p2,body.lf-omnifocus .check.p3{width:18px;height:18px;border:1.5px solid var(--muted);background:transparent}
body.lf-omnifocus .row:has(.tog.star.on) .check{border-color:#E07800;background:color-mix(in srgb,#E07800 14%,transparent)}
body.lf-omnifocus .row:has(.m-over) .check{border-color:#D93A3A;background:color-mix(in srgb,#D93A3A 18%,transparent)}
body.lf-omnifocus .row-meta .m-over{background:#FDE2E1;color:#9B1C1C;border-radius:4px;padding:0 5px}
body.lf-omnifocus .row-meta .m-today{background:#FFF1C2;color:#6B4E00;border-radius:4px;padding:0 5px}

/* ---- Super Productivity-style ---- */
body.lf-superprod{--lf-side-w:200px;--lf-dock-w:380px;--f-body:-apple-system,BlinkMacSystemFont,"Segoe UI Variable Text","Segoe UI",Roboto,Inter,"Open Sans","Helvetica Neue",Arial,sans-serif;--f-display:var(--f-body)}
body.lf-superprod .side{border-right:0;padding:10px 6px;gap:8px}
body.lf-superprod .brand b{font-family:var(--f-body);font-size:15px;font-weight:500}
body.lf-superprod .nav{height:36px;padding:0 10px;border-radius:999px;font-size:14px;color:var(--fg)}
body.lf-superprod .nav.on{background:color-mix(in srgb,#6495ED 18%,var(--lf-side));box-shadow:none;font-weight:600}
body.lf-superprod .nav-label{font-size:11px}
body.lf-superprod .vh h1{font-family:var(--f-body);font-size:22px;font-weight:500;letter-spacing:0}
body.lf-superprod .row{background:var(--surface);border-radius:0;border-bottom:1px solid var(--lf-div);padding:4px 8px 4px 0;min-height:40px;align-items:center;gap:0}
body.lf-superprod .row:hover{background:color-mix(in srgb,var(--fg) 3%,var(--surface))}
body.lf-superprod .row .check{margin:0 11px}
body.lf-superprod .check,body.lf-superprod .check.p1,body.lf-superprod .check.p2,body.lf-superprod .check.p3{width:18px;height:18px;border:2px solid var(--muted);background:transparent}
body.lf-superprod .is-done .row-title{color:var(--muted)}
body.lf-superprod .sp-play{opacity:0}
body.lf-superprod .row:hover .sp-play,body.lf-superprod .row:focus-within .sp-play{opacity:1}
body.lf-superprod .qa{border-radius:4px}

/* ---- Vikunja-style ---- */
body.lf-vikunja{--lf-side-w:300px;--f-body:"Open Sans",Helvetica,Arial,sans-serif;--f-display:"Quicksand","Open Sans",Helvetica,Arial,sans-serif}
body.lf-vikunja .side{border-right:0;padding:16px 0;gap:12px}
body.lf-vikunja .side > *{margin-inline:12px}
body.lf-vikunja .brand b{font-family:var(--f-display);font-weight:700}
body.lf-vikunja .nav{height:38px;padding:0 12px;border-radius:6px;font-size:15px;gap:12px}
body.lf-vikunja .nav:hover{background:color-mix(in srgb,var(--fg) 5%,transparent)}
body.lf-vikunja .nav.on{background:var(--surface);color:var(--accent);box-shadow:0 1px 2px rgba(0,0,0,.06);font-weight:600}
body.lf-vikunja .nav.on .i{color:var(--accent)}
body.lf-vikunja .top{background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.08);border-bottom:0;min-height:64px}
body.lf-vikunja .vh h1{font-family:var(--f-display);font-size:28px;font-weight:700;letter-spacing:0}
body.lf-vikunja .group-h{font-family:var(--f-display)}
body.lf-vikunja .list{background:var(--surface);border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.08);padding:6px}
body.lf-vikunja .row{border:2px solid transparent;border-radius:4px;padding:6.4px;gap:8px;align-items:center}
body.lf-vikunja .row:hover{background:var(--bg)}
body.lf-vikunja .row-main{display:flex;align-items:center;flex-wrap:wrap;gap:2px 8px}
body.lf-vikunja .row-meta{margin-top:0}
body.lf-vikunja .check,body.lf-vikunja .check.p1,body.lf-vikunja .check.p2,body.lf-vikunja .check.p3{width:18px;height:18px;border-radius:4px;border:2px solid var(--muted);background:transparent;margin-top:0}
body.lf-vikunja .is-done .check{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
body.lf-vikunja .m-label{color:#fff!important;background:#4B5563;border-radius:3px;padding:0 6px;font-weight:600}
body.lf-plane{--lf-side-w:248px;--lf-dock-w:400px;--f-body:"Inter",${SYS};--f-display:"Inter",${SYS}}
body.lf-plane .side{border-right:1px solid var(--line);padding:10px 8px;gap:6px}
body.lf-plane .brand b{font-size:14px;font-weight:600}
body.lf-plane .nav{height:30px;padding:0 8px;border-radius:6px;font-size:13.5px;gap:8px;color:var(--fg)}
body.lf-plane .nav .i{width:16px;height:16px;color:var(--muted)}
body.lf-plane .nav:hover{background:color-mix(in srgb,var(--fg) 5%,transparent)}
body.lf-plane .nav.on{background:var(--accent-soft);color:var(--accent);font-weight:500;box-shadow:none}
body.lf-plane .nav.on .i{color:var(--accent)}
body.lf-plane .nav-label,body.lf-plane .lf-group-h{font-size:11.5px;font-weight:600;color:var(--muted);letter-spacing:0;text-transform:none}
body.lf-plane .top{border-bottom:1px solid var(--line);min-height:52px}
body.lf-plane .vh h1{font-size:18px;font-weight:600;letter-spacing:0}
body.lf-plane .list{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface)}
body.lf-plane .row{padding:6px 12px;border-radius:0;border-bottom:1px solid var(--lf-div);gap:8px;align-items:center;min-height:36px}
body.lf-plane .row:last-child{border-bottom:0}
body.lf-plane .row:hover{background:color-mix(in srgb,var(--fg) 3%,var(--surface))}
body.lf-plane .row-main{display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px}
body.lf-plane .row-title{font-size:14px;font-weight:400}
body.lf-plane .row-meta{margin-top:0;font-size:12px}
body.lf-plane .check,body.lf-plane .check.p1,body.lf-plane .check.p2,body.lf-plane .check.p3{width:16px;height:16px;border-width:1.5px;margin-top:0}
body.lf-plane .lf-pstate{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--muted)}
body.lf-plane .group-h{font-size:13px;font-weight:600}
body.lf-plane .kb-col,body.lf-plane .afd-kbcol{background:var(--surface-2);border-color:transparent;border-radius:8px}
body.lf-plane .kb-card{border-radius:6px;box-shadow:none;border:1px solid var(--line)}
body.lf-plane .chip{border-radius:5px}
body.lf-plane .tb th{font-weight:500;color:var(--muted);font-size:12px}

/* ---- notes looks (slip box only: .lfz-scope is set while a zk route or a slip-box note is shown) ---- */
body.lfz-scope .zk-tabs{border-bottom-color:var(--line)}
body.lfz-obsidian.lfz-scope{--f-body:"Inter",${SYS};--f-display:"Inter",${SYS}}
body.lfz-obsidian.lfz-scope .side{background:var(--lf-side)}
body.lfz-obsidian.lfz-scope .top{background:var(--lf-side);border-bottom-color:var(--line)}
body.lfz-obsidian.lfz-scope .vh h1,body.lfz-obsidian.lfz-scope .afp-title{font-family:var(--f-body);font-weight:700}
body.lfz-obsidian.lfz-scope .zk-gwrap{background:var(--bg);border-color:var(--line)}
body.lfz-obsidian.lfz-scope .zk-tab.on{border-bottom-color:var(--accent);color:var(--fg)}
body.lfz-obsidian.lfz-scope .afp-body{font-size:16px;line-height:1.5;max-width:700px}
body.lfz-obsidian.lfz-scope .zk-bl b,body.lfz-obsidian.lfz-scope .zk-atom,body.lfz-obsidian.lfz-scope .afp-mention{color:var(--accent)}
body.lfz-zettlr.lfz-scope .afp-body{font-size:17px;line-height:1.6}
body.lfz-zettlr.lfz-serif.lfz-scope .afp-body{font-family:"Crimson Pro",Georgia,"Times New Roman",serif;font-size:19px}
body.lfz-zettlr.lfz-scope .zk-tab.on{border-bottom-color:var(--accent)}
body.lfz-zettlr.lfz-scope .zk-panel{background:var(--lf-side);border-radius:6px;padding:10px 12px}
/* right sidebar (backlinks, outline, related, local graph) beside the note, Obsidian- and Zettlr-style */
@media (min-width:1100px){
  body.lfz-obsidian.lfz-scope .view:has(.zk-head),body.lfz-zettlr.lfz-scope .view:has(.zk-head){max-width:1180px}
  body.lfz-obsidian.lfz-scope article.afp-doc:has(.zk-head),body.lfz-zettlr.lfz-scope article.afp-doc:has(.zk-head){display:grid;grid-template-columns:minmax(0,1fr) 280px;column-gap:28px;align-items:start}
  body.lfz-obsidian.lfz-scope article.afp-doc:has(.zk-head) > *,body.lfz-zettlr.lfz-scope article.afp-doc:has(.zk-head) > *{grid-column:1}
  body.lfz-obsidian.lfz-scope article.afp-doc:has(.zk-head) > .zk-panel,body.lfz-zettlr.lfz-scope article.afp-doc:has(.zk-head) > .zk-panel{grid-column:2;grid-row:1 / span 6;margin-top:0;border-top:0;border-inline-start:1px solid var(--line);padding-inline-start:16px;position:sticky;top:0;max-height:calc(100vh - 120px);overflow-y:auto}
}
body.lfz-archive.lfz-scope{--f-body:${SYS}}
body.lfz-archive.lfz-scope .card,body.lfz-archive.lfz-scope .zk-gwrap{box-shadow:none;border-radius:0}
body.lfz-archive.lfz-scope .zk-bar{position:sticky;top:0;z-index:2;background:var(--bg);padding:6px 0;margin-bottom:4px}
body.lfz-archive.lfz-scope .zk-bar .ctl{font-size:16px;height:40px;border-radius:6px;flex-basis:100%}
body.lfz-archive.lfz-scope .zk-tabs{border-bottom:1px solid var(--line)}
body.lfz-archive.lfz-scope .row{padding:5px 4px;border-bottom:1px solid var(--lf-div);font-size:13px}
body.lfz-archive.lfz-scope .row-meta{font-size:11px}
body.lfz-archive.lfz-scope .afp-body{font-family:var(--f-mono);font-size:14px;line-height:1.6}
body.lfz-archive.lfz-scope .afp-title{font-family:var(--f-mono);font-size:22px;font-weight:600}
`;
  if (typeof addStyle === "function") addStyle(css);

  try { applyClasses(); } catch (e) { /* settings not loaded yet; AFTER applies them */ }
  /* Plane look: the workflow-state icon and name lead the row meta (js/plane/views.js draws the icons). */
  if (globalThis.document) ROW_META.push(t => { if (mode() !== "plane") return ""; const s = planeStateOf(t); return s ? `<span class="lf-pstate">${PLV.stateIcon(s.group, s.color)}${H(s.name)}</span>` : ""; });
  return { MODES, ORDER, NOTES, NOTES_ORDER, THEMES, NTHEMES, mode, notesLook, setMode, setNotesLook, acceptOffer, applyClasses, regroupSide, settingsHTML };
})();
if (typeof window !== "undefined") window.LF = LF;
