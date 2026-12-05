/* Task editor layout: side panel, pop-up or in-row; visible fields and order (prefix ux).
 * Loads at start-up (an index.html script).
 * ACT handlers: ux-more, ux-el-mode, ux-el-notes, ux-el-dock, ux-el-show, ux-el-move, ux-el-reset. Registers: SETTINGS_SECTIONS,
 *   DRAWER_AFTER, Hooks: drawer:closed. Settings written: editorLayout. Strings: sec.*.
 * Tests: ui-extra.smoke.js.
 */
"use strict";
(function () {
  if (!window.UX) return;
  const W = UX;
  const { $1, $all, EL, UT, decorateNotes, refresh } = W._h;
  /* ======================================================================
     3. TASK EDITOR LAYOUT (Mindwtr: In-row / Pop-up, visible fields, order)
     ====================================================================== */
  /* [key, English label, section, selector inside the drawer, has a value?] */
  const FIELDS = [
    ["area", "Area", "basic", "#d-area", t => !!t.areaId],
    ["contexts", "Contexts", "basic", "#d-newctx", t => (t.contexts || []).length > 0],
    ["tags", "Tags", "basic", "#d-newtag", t => (t.tags || []).length > 0],
    ["priority", "Priority", "basic", '[data-act="d-prio"]', t => (t.priority || 0) > 0],
    ["due", "Due", "scheduling", "#d-due", t => !!t.due],
    ["planned", "Planned", "scheduling", "#d-planned", t => !!t.planned],
    ["start", "Start / defer", "scheduling", "#d-start", t => !!t.start],
    ["startLead", "Start lead", "scheduling", '[data-f="relStart"]', t => !!t.relStart],
    ["review", "Review", "scheduling", "#d-reviewAt", t => !!t.reviewAt],
    ["end", "End", "scheduling", "#d-end", t => !!t.end],
    ["repeat", "Repeat", "scheduling", '[data-f^="rec"]', t => !!t.recurrence],
    ["reminders", "Reminders", "scheduling", '#d-rem-custom, [data-act="rem-add"], [data-f="remindMode"]', t => (t.reminders || []).length > 0],
    ["assignee", "Assigned to", "organization", "#d-assignee", t => !!t.assignee],
    ["energy", "Energy", "organization", '[data-act="d-energy"]', t => !!t.energy],
    ["estimate", "Time estimate", "organization", "#d-est", t => !!t.estimate],
    ["location", "Location", "organization", "#d-loc", t => !!t.location],
    ["color", "Colour", "organization", '[data-act="d-color"]', t => !!t.color],
    ["progress", "Progress", "organization", "#d-pct", t => !!t.percent],
    ["checklist", "Checklist", "details", "#d-newstep", t => (t.steps || []).length > 0],
    ["notes", "Notes", "details", "#d-notes, #d-notes-preview, #ux-rich", t => !!String(t.notes || "").trim()],
    ["files", "Links and files", "details", "#d-linkurl", t => (t.links || []).length + (t.attachments || []).length > 0],
    ["relations", "Relations", "details", "#d-relq", t => (t.relations || []).length > 0],
    ["comments", "Comments", "details", "#d-cmt", t => (t.comments || []).length > 0],
  ];
  const SECTIONS = [["scheduling", "Scheduling"], ["organization", "Organization"], ["details", "Details"]];
  const fieldLabel = f => UT("f." + f[0], f[1]);
  const secLabel = k => UT("sec." + k, (SECTIONS.find(s => s[0] === k) || [k, k])[1]);
  const fieldOrder = () => { const o = (EL().fields || []).filter(k => FIELDS.some(f => f[0] === k)); return o.concat(FIELDS.map(f => f[0]).filter(k => !o.includes(k))); };
  const sectionOrder = () => { const o = (EL().order || []).filter(k => SECTIONS.some(s => s[0] === k)); return o.concat(SECTIONS.map(s => s[0]).filter(k => !o.includes(k))); };
  /** The drawer elements that make up one field: [label, control] in a .fields grid, or one block in Details. */
  function partsOf(el) {
    let n = el; while (n && n.parentElement && !(n.parentElement.classList && n.parentElement.classList.contains("fields"))) n = n.parentElement;
    if (n && n.parentElement) { if (n.tagName === "LABEL") return [n, n.nextElementSibling].filter(Boolean); const lab = n.previousElementSibling; return lab && lab.tagName === "LABEL" ? [lab, n] : [n]; }
    const b = el.closest(".dsec-b"); if (!b) return null; n = el; while (n.parentElement && n.parentElement !== b) n = n.parentElement;
    return n.parentElement === b ? [n] : null;
  }
  /** Drawer layout (DRAWER_AFTER): hide the fields the layout hides (unless they hold a value or "Show all" is on), in the layout's order, with the Show all toggle. */
  function decorateLayout() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t || dr.hidden) return;
    const el = EL(); const hid = el.hidden || {}; const showAll = S.ui.uxMore === t.id;
    const found = new Map();
    FIELDS.forEach(f => { const c = dr.querySelector(f[3]); const parts = c && partsOf(c); if (parts) found.set(f[0], parts); });
    // field order: known fields fill their own slots in the user's order (unknown rows stay where they are)
    if ((el.fields || []).length) {
      const ord = fieldOrder();
      const containers = new Set([...found.values()].map(p => p[0].parentElement));
      containers.forEach(box => {
        const keys = [...found.keys()].filter(k => found.get(k)[0].parentElement === box);
        if (keys.length < 2) return;
        const sorted = keys.slice().sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
        // rows before the first known field stay first; the known fields follow in the user's order; any other rows go after
        const all = [...box.childNodes]; const known = new Set(keys.flatMap(k => found.get(k)));
        const firstIdx = all.findIndex(n => known.has(n));
        const after = all.slice(firstIdx).filter(n => !known.has(n));
        sorted.forEach(k => found.get(k).forEach(n => box.appendChild(n))); after.forEach(n => box.appendChild(n));
      });
    }
    // section order
    if ((el.order || []).length) { const box = dr.querySelector(".dsecs"); if (box) sectionOrder().forEach(k => { const s = box.querySelector(`:scope > .dsec[data-dsec="${k}"]`); if (s) box.appendChild(s); }); }
    // hidden fields (empty ones only; a field with a value always shows)
    let nHidden = 0;
    found.forEach((parts, k) => { const f = FIELDS.find(x => x[0] === k); const hide = hid[k] && !showAll && !f[4](t); parts.forEach(p => p.classList.toggle("ux-fhide", !!hide)); if (hide) nHidden++; });
    const old = dr.querySelector(".ux-more"); if (old) old.remove();
    const anyHidden = Object.keys(hid).some(k => hid[k]);
    if (nHidden || (showAll && anyHidden)) {
      const body = dr.querySelector(".dsecs"); if (body) body.insertAdjacentHTML("afterend", `<div class="ux-more"><button type="button" class="btn sm" data-act="ux-more">${esc(showAll ? UT("lessFields", "Hide empty fields again") : UT("moreFields", "Show {count, plural, one {# more field} other {# more fields}}", { count: nHidden }))}</button></div>`);
    }
  }
  ACT["ux-more"] = () => { const id = S.openId; S.ui.uxMore = S.ui.uxMore === id ? null : id; renderDrawer(); };
  /* Editor mode: side panel (default), Pop-up (centred dialog) or In-row (opens under the task's row). */
  let inrowRO = null, inrowPos = null;
  /** Place the task editor for the layout mode: side panel, centred dialog or in the row (inserted under the open row, the gap kept while it is open). */
  function placeEditor() {
    const mode = EL().mode; const dr = $1("#drawer"); if (!dr || !document.body) return;
    document.body.dataset.uxEditor = mode; inrowPos = null;
    const sc = $1("#scroll");
    if (mode !== "inrow") {
      if (dr.parentElement !== document.body) document.body.appendChild(dr);
      dr.classList.remove("ux-inrow", "ux-inrow-float"); dr.style.removeProperty("top"); dr.style.removeProperty("left"); dr.style.removeProperty("width");
      $all(".ux-inrow-gap").forEach(g => g.remove()); return;
    }
    if (!sc) return;
    const row = S.openId && !dr.hidden ? $1(`#viewBody .row[data-id="${CSS.escape(S.openId)}"]`) : null;
    $all(".ux-inrow-gap").forEach(g => { if (!row || g.previousElementSibling !== row) g.remove(); });
    if (!row) { if (dr.parentElement !== document.body) document.body.appendChild(dr); dr.classList.remove("ux-inrow"); dr.classList.toggle("ux-inrow-float", !dr.hidden); return; }
    if (dr.parentElement !== sc) sc.appendChild(dr);
    dr.classList.add("ux-inrow"); dr.classList.remove("ux-inrow-float");
    let gap = row.nextElementSibling && row.nextElementSibling.classList.contains("ux-inrow-gap") ? row.nextElementSibling : null;
    if (!gap) { gap = document.createElement("div"); gap.className = "ux-inrow-gap"; gap.setAttribute("aria-hidden", "true"); row.after(gap); }
    const pos = () => {
      if (!gap.isConnected || !row.isConnected) return;
      gap.style.height = dr.offsetHeight + 12 + "px";
      const sr = sc.getBoundingClientRect(), gr = gap.getBoundingClientRect(), rr = row.getBoundingClientRect();
      dr.style.top = gr.top - sr.top + sc.scrollTop + 4 + "px"; dr.style.left = rr.left - sr.left + sc.scrollLeft + "px"; dr.style.width = rr.width + "px";
    };
    pos(); inrowPos = pos;
    // wave 12 (R3-295 / R9-A37scroll): later render hooks and the list scrolling to the opened row move the row after this
    // first measure, so re-measure on the next frames and whenever the editor or the list changes size
    requestAnimationFrame(() => { if (inrowPos === pos) { pos(); requestAnimationFrame(() => { if (inrowPos === pos) pos(); }); } });
    if (typeof ResizeObserver === "function") {
      if (!inrowRO) inrowRO = new ResizeObserver(() => { const g = $1(".ux-inrow-gap"); if (g && EL().mode === "inrow" && inrowPos) inrowPos(); });
      inrowRO.disconnect(); inrowRO.observe(dr); const vb = $1("#viewBody"); if (vb) inrowRO.observe(vb);
    }
  }
  W.placeEditor = placeEditor;
  /* The drawer's plain notes textarea and synced changes (round-3 audit fix, FULL-PLANE bug 2; js/sync/edit-merge.js): a sync
     that changes the open task's notes is taken in (the caret stays at its text), and a save from a textarea that still
     showed the old notes writes only the blocks the user changed. The rich editor registers itself (js/notes/editor.js). */
  let notesTrack = null;
  W.drawerHooks.push(() => {
    const ta = $1("#drawer #d-notes"); const t = S.tasks[S.openId];
    if (notesTrack && (!ta || notesTrack.el !== ta)) { notesTrack.close(); notesTrack = null; }
    if (!ta || !t || notesTrack || typeof EditMerge !== "object" || ta.readOnly || ta.disabled) return;
    const id = t.id;
    notesTrack = EditMerge.track("tasks", id, "notes", {
      value: t.notes || "", get: () => ta.value, alive: () => ta.isConnected,
      set: text => {
        const old = ta.value; if (old === text) return; const focused = document.activeElement === ta; const a = ta.selectionStart, b = ta.selectionEnd;
        let p = 0; while (p < old.length && p < text.length && old[p] === text[p]) p++;
        let s = 0; while (s < old.length - p && s < text.length - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
        const map = x => (x <= p ? x : x >= old.length - s ? x + text.length - old.length : Math.min(x, text.length - s));
        ta.value = text; if (focused) { try { ta.setSelectionRange(map(a), map(b)); } catch (e) { /* not a text control */ } }
      },
      write: text => { const x = S.tasks[id]; if (!x) return; x.notes = text; saveTaskSoon(x); }
    });
    notesTrack.el = ta;
  });
  Hooks.on("drawer:closed", () => { $all(".ux-inrow-gap").forEach(g => g.remove()); const dr = $1("#drawer"); if (dr) dr.classList.remove("ux-inrow-float"); });
  // UX.drawerHooks (js/settings/list-themes.js) run here, at this entry's place in DRAWER_AFTER: after the layout, before the placement
  DRAWER_AFTER.push(() => {
    try { decorateNotes(); } catch (e) { console.error(e); }
    try { decorateLayout(); } catch (e) { console.error(e); }
    W.drawerHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } }); // wave 12: after-render hooks for the editor (js/settings/look-presets.js)
    try { placeEditor(); } catch (e) { console.error(e); }
  });
  /** Merge patch into the editor layout setting, save, re-place and redraw the editor and refresh Settings. */
  const setEL = patch => { S.settings.editorLayout = Object.assign({}, EL(), patch); saveSettings(); placeEditor(); if (S.openId && typeof renderDrawer === "function" && !$1("#drawer").hidden) renderDrawer(); refresh(); };
  ACT["ux-el-mode"] = (el, e, c) => setEL({ mode: c.v });
  ACT["ux-el-notes"] = (el, e, c) => setEL({ notes: c.v });
  ACT["ux-el-dock"] = el => { setEL({ dock: !!el.checked || undefined }); LF.applyClasses(); }; // round 11 (Taskwarrior row 192): details beside the list
  ACT["ux-el-show"] = el => { const hid = Object.assign({}, EL().hidden || {}); if (el.checked) delete hid[el.dataset.v]; else hid[el.dataset.v] = true; setEL({ hidden: hid }); };
  ACT["ux-el-move"] = (el, e, c) => {
    const [kind, key, d] = String(c.v).split(":"); const list = kind === "sec" ? sectionOrder() : fieldOrder();
    const i = list.indexOf(key); let j = i + +d;
    if (kind === "field") { const sec = (FIELDS.find(f => f[0] === key) || [])[2]; while (j >= 0 && j < list.length && (FIELDS.find(f => f[0] === list[j]) || [])[2] !== sec) j += +d; }
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setEL(kind === "sec" ? { order: list } : { fields: list });
  };
  ACT["ux-el-reset"] = () => { S.settings.editorLayout = null; delete S.settings.editorLayout; saveSettings(); placeEditor(); refresh(); if (S.openId && !$1("#drawer").hidden) renderDrawer(); };
  /** Settings → Task editor: mode (side, dialog, in row), width, which fields show and their order, with Reset. */
  function editorSettingsHTML() {
    const el = EL(); const seg = (act, cur, opts) => `<span class="seg">${opts.map(([v, l]) => `<button type="button" class="${cur === v ? "on" : ""}" aria-pressed="${cur === v}" data-act="${act}" data-v="${v}">${esc(l)}</button>`).join("")}</span>`;
    const mv = (kind, key, i, n) => `<button type="button" class="icon-btn sm" data-act="ux-el-move" data-v="${kind}:${key}:-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(UT("moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="ux-el-move" data-v="${kind}:${key}:1" ${i === n - 1 ? "disabled" : ""} aria-label="${esc(UT("moveDown", "Move down"))}">↓</button>`;
    const so = sectionOrder(); const fo = fieldOrder();
    const bySec = sec => fo.filter(k => (FIELDS.find(f => f[0] === k) || [])[2] === sec);
    const fieldRows = ["basic"].concat(so).map(sec => { const ks = bySec(sec); return `<div class="ux-elsec"><div class="lbl">${esc(sec === "basic" ? UT("sec.basic", "Basic") : secLabel(sec))}</div>${ks.map((k, i) => { const f = FIELDS.find(x => x[0] === k); return `<div class="ux-elrow"><label class="switch"><input type="checkbox" data-act-change="ux-el-show" data-v="${k}" ${(el.hidden || {})[k] ? "" : "checked"}><span>${esc(fieldLabel(f))}</span></label><span class="hstack">${mv("field", k, i, ks.length)}</span></div>`; }).join("")}</div>`; }).join("");
    return `<p class="muted ux-small">${esc(UT("elSub", "Task editor layout: how the task editor opens and which fields it shows."))}</p>
      <div class="fl-field">${esc(UT("elMode", "Open the editor"))}${seg("ux-el-mode", el.mode, [["panel", UT("modePanel", "Side panel")], ["popup", UT("modePopup", "Pop-up")], ["inrow", UT("modeInrow", "In-row")]])}<div class="sub">${esc(UT("elModeSub", "Pop-up opens a centred editor without shifting the list (details on the left, properties on the right in wide windows). In-row opens the editor right under the task's row."))}</div></div>
      <label class="switch"><input type="checkbox" data-act-change="ux-el-dock" ${el.dock ? "checked" : ""}><span>${esc(UT("elDock", "Side panel beside the list on wide screens (the list stays usable)"))}</span></label>
      <div class="fl-field">${esc(UT("elNotes", "Notes open in"))}${seg("ux-el-notes", el.notes, [["preview", UT("notesPreview", "Preview")], ["edit", UT("markdown", "Markdown")], ["rich", UT("rich", "Rich text")]])}</div>
      <div class="lbl">${esc(UT("elSecs", "Section order"))}</div><div class="ux-elsec">${so.map((k, i) => `<div class="ux-elrow"><span>${esc(secLabel(k))}</span><span class="hstack">${mv("sec", k, i, so.length)}</span></div>`).join("")}</div>
      <div class="lbl">${esc(UT("elFields", "Visible fields"))}</div><p class="muted ux-small">${esc(UT("elFieldsSub", "Hidden fields still show when a task has a value in them, and under “Show more fields” in the editor."))}</p>${fieldRows}
      <div><button type="button" class="btn sm" data-act="ux-el-reset">${esc(UT("elReset", "Reset the editor layout"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-editor", title: () => UT("elTitle", "Task editor layout"), html: editorSettingsHTML });
  Object.assign(W._h, { FIELDS, SECTIONS, placeEditor });

  addStyle(`
  #drawer .ux-fhide{display:none!important}
  .ux-more{padding:6px 16px 0}
  .ux-elsec{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
  .ux-elrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid var(--line)}
  .ux-elrow .icon-btn[disabled]{opacity:.3;cursor:default}
  @media (min-width:700px){
    body[data-ux-editor="popup"] .drawer:not([hidden]),.drawer.ux-inrow-float:not([hidden]){top:50%;left:50%;right:auto;bottom:auto;transform:translate(-50%,-50%);width:min(980px,calc(100vw - 48px));height:min(88vh,920px);border:1px solid var(--line);border-radius:16px}
  }
  @media (min-width:1000px){
    body[data-ux-editor="popup"] .drawer .dsecs{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:6px 16px;align-items:start}
    body[data-ux-editor="popup"] .drawer .dsec[data-dsec="details"]{grid-column:1;grid-row:1 / span 8}
    body[data-ux-editor="popup"] .drawer .dsec:not([data-dsec="details"]){grid-column:2}
  }
  body[data-ux-editor="inrow"] #scroll{position:relative}
  body[data-ux-editor="inrow"] .scrim{display:none!important}
  .drawer.ux-inrow{position:absolute;right:auto;bottom:auto;height:auto;max-height:none;z-index:6;border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow)}
  .drawer.ux-inrow .d-body{overflow:visible}
  .ux-inrow-gap{pointer-events:none}
  `);
})();
