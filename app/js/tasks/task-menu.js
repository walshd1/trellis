/* Task menu: Add task above / below, the Quick Move picker (lists, projects, sections, areas) and Someday sections (Move
 * to section…, New section…, Undo) (prefix fx).
 * Loads at start-up (an index.html script).
 * ACT handlers: form:fx-ins, fx-qm-pick, form:fx-sd-new, fx-sd-pick. Registers: TASK_MENU ×2, Layer points: act:form:fx-ins.
 * Tests: fixes-ui.smoke.js, r10-views.smoke.js.
 */
"use strict";
(() => {
  const FX = LXP("fx.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const T0 = () => today();

  /* ======================================================================
     7. Task menu: Add task above / below (Todoist)
     ====================================================================== */
  TASK_MENU.push({
    html: (one, mb) => (one && !one.deletedAt && $1(`#viewBody .row[data-id="${CSS.escape(one.id)}"]`) ? mb("fx-add-above", esc(FX("addAbove", "Add task above")), "plus") + mb("fx-add-below", esc(FX("addBelow", "Add task below")), "plus") : ""),
    run: (cm, v, ids) => { if (cm === "fx-add-above" || cm === "fx-add-below") { setTimeout(() => inlineAdd(ids[0], cm === "fx-add-above" ? "above" : "below"), 0); return true; } return false; },
  });
  /** Open an inline add field above or below row refId (replacing any other one), focused. */
  function inlineAdd(refId, where) {
    const ref = S.tasks[refId]; const row = ref && $1(`#viewBody .row[data-id="${CSS.escape(refId)}"]`); if (!row) return;
    $all("#viewBody .fx-ins").forEach(x => x.remove());
    row.insertAdjacentHTML(where === "above" ? "beforebegin" : "afterend", `<form class="fx-ins inline-add" data-form="fx-ins" data-ref="${esc(refId)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(where === "above" ? FX("addAbovePh", "New task above “{title}”", { title: (ref.title || "").slice(0, 40) }) : FX("addBelowPh", "New task below “{title}”", { title: (ref.title || "").slice(0, 40) }))}" aria-label="${esc(where === "above" ? FX("addAbove", "Add task above") : FX("addBelow", "Add task below"))}"></form>`);
    const inp = $1("#viewBody .fx-ins input"); if (inp) inp.focus();
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && e.target && e.target.closest && e.target.closest(".fx-ins")) { e.preventDefault(); e.stopImmediatePropagation(); e.target.closest(".fx-ins").remove(); scheduleRender(); } }, true);
  ACT["form:fx-ins"] = function () { return Layers.run("act:form:fx-ins", fxInsert, arguments, this); };
  /** Add the inline field's text as a task next to its reference row: same status, project, section and list position, quick-add tokens parsed. */
  const fxInsert = f => {
    const ref = S.tasks[f.dataset.ref]; const text = f.title.value.trim(); const where = f.dataset.where; if (!ref || !text) return;
    const defaults = { status: ref.status === "done" || ref.status === "archived" ? "next" : ref.status, projectId: ref.projectId || null, sectionId: ref.sectionId || null, areaId: ref.areaId || null };
    if (ref.planned) defaults.planned = ref.planned; if (VS(ref, "myDay")) defaults.myDay = VS(ref, "myDay");
    const t = quickAdd(text, defaults); const nt = Array.isArray(t) ? t[0] : t; if (!nt || !S.tasks[nt.id]) { f.remove(); return; }
    // place it next to the reference in the shared manual order (project / section siblings)
    const sib = Object.values(S.tasks).filter(x => !x.deletedAt && x.id !== nt.id && (x.projectId || null) === (ref.projectId || null) && (x.sectionId || null) === (ref.sectionId || null) && (ref.projectId || x.status === ref.status))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
    const i = sib.findIndex(x => x.id === ref.id); sib.splice(where === "above" ? i : i + 1, 0, S.tasks[nt.id]);
    sib.forEach((x, k) => { if (x.order !== k) { x.order = k; saveTask(x); } });
    f.remove(); scheduleRender();
  };

  /* ======================================================================
     9. Quick Move picker (Things Shift+Cmd+M): M, or Alt+Shift+M in the Things preset
     ====================================================================== */
  const QM = { ids: [], sel: 0, items: [] };
  /** The tasks Quick Move acts on: the selection, else the keyboard / open task. */
  function qmTargets() {
    if (S.sel && S.sel.size) return [...S.sel].filter(id => S.tasks[id]);
    const t = typeof kbTask === "function" ? kbTask() : (S.openId && S.tasks[S.openId]); return t ? [t.id] : [];
  }
  /** Quick Move's destinations: the lists (Inbox, Today, Next, Waiting, Someday…), then active projects with their sections, then areas. */
  function qmAll() {
    const out = [
      { k: "list:inbox", label: STATUS.inbox || "Inbox", icon: "inbox" }, { k: "list:today", label: FX("qmToday", "Today"), icon: "today" },
      { k: "list:next", label: STATUS.next || "Next", icon: "next" }, { k: "list:waiting", label: STATUS.waiting || "Waiting", icon: "wait" },
      { k: "list:someday", label: STATUS.someday || "Someday", icon: "someday" }, { k: "list:reference", label: STATUS.reference || "Reference", icon: "ref" },
    ];
    const ps = activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name));
    ps.forEach(p => out.push({ k: "proj:" + p.id, label: p.name, icon: "folder" }));
    ps.forEach(p => (p.sections || []).forEach(s => out.push({ k: "sec:" + p.id + ":" + s.id, label: p.name + " › " + s.title, icon: "list" })));
    visibleAreas().forEach(a => out.push({ k: "area:" + a.id, label: a.name, icon: "area" })); // Things: a to-do can move to an area (round 10)
    return out;
  }
  /** Quick Move destinations matching q (label start first, then word start, then substring), in their original order within each rank. */
  function qmFilter(q) {
    const s = String(q || "").trim().toLowerCase(); const all = qmAll(); if (!s) return all;
    const score = x => { const l = x.label.toLowerCase(); return l.startsWith(s) ? 0 : l.split(/[\s›/-]+/).some(w => w.startsWith(s)) ? 1 : l.includes(s) ? 2 : 9; };
    return all.map((x, i) => [x, score(x), i]).filter(r => r[1] < 9).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(r => r[0]);
  }
  /** The Quick Move list (first 40), the selected one marked; a note when nothing matches. */
  function qmListHTML() { return QM.items.slice(0, 40).map((x, i) => `<button type="button" class="fx-qm-i ${i === QM.sel ? "on" : ""}" role="option" aria-selected="${i === QM.sel}" data-act="fx-qm-pick" data-v="${esc(x.k)}">${ic(x.icon)}<span>${esc(x.label)}</span></button>`).join("") || `<p class="muted">${esc(FX("qmNone", "No list or project matches."))}</p>`; }
  /** Open Quick Move for the selected or highlighted tasks (M). → false with nothing to move */
  function quickMove() {
    const ids = qmTargets(); if (!ids.length) { toast(FX("qmNoTask", "Highlight or select a task first, then press M to move it.")); return false; }
    QM.ids = ids; QM.sel = 0; QM.items = qmFilter("");
    openModal(`<h2>${esc(FX("qmTitle", "Move {count} to…", { count: ids.length }))}</h2><input class="ctl fx-qm-q" placeholder="${esc(FX("qmPh", "Type a list or project name"))}" aria-label="${esc(FX("qmAria", "Find a list or project"))}" autocomplete="off"><div class="fx-qm-list" role="listbox">${qmListHTML()}</div><p class="muted" style="font-size:12px;margin:6px 0 0">${esc(FX("qmHint", "↑/↓ to choose, Enter to move, Esc to cancel"))}</p>`);
    return true;
  }
  window.quickMove = quickMove;
  /** Redraw the Quick Move list and keep the selected item in view. */
  const qmRedraw = () => { const l = $1("#modalWrap .fx-qm-list"); if (l) l.innerHTML = qmListHTML(); const on = $1("#modalWrap .fx-qm-i.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" }); };
  document.addEventListener("input", e => { if (e.target && e.target.classList && e.target.classList.contains("fx-qm-q")) { QM.items = qmFilter(e.target.value); QM.sel = 0; qmRedraw(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || !e.target.classList || !e.target.classList.contains("fx-qm-q")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = Math.min(QM.items.length, 40); if (!n) return; QM.sel = (QM.sel + (e.key === "ArrowDown" ? 1 : -1) + n) % n; qmRedraw(); }
    else if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); const x = QM.items[QM.sel]; if (x) qmApply(x.k); }
  }, true);
  ACT["fx-qm-pick"] = el => qmApply(el.dataset.v);
  /** Move the Quick Move tasks to destination k (a list, project, section or area), confirming large bulk moves first; toasts with Undo. */
  function qmApply(k) {
    const ts = QM.ids.map(id => S.tasks[id]).filter(Boolean); if (!ts.length) return closeModal();
    if (ts.length > 1 && globalThis.TW2 && TW2.needsConfirm && TW2.needsConfirm(ts.length)) { const ids = QM.ids.slice(); closeModal(); TW2.confirmBulk(ids.length, () => { QM.ids = ids; qmApply(k); }); return; } // round 3 (bug 2): the bulk gate
    const before = ts.map(t => [t.id, { projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: t.status, planned: t.planned || null }]);
    const [kind, a, b] = k.split(":"); let where = "";
    ts.forEach(t => {
      if (kind === "list") {
        if (a === "today") { const patch = { planned: T0() }; if (t.status === "inbox" || t.status === "someday") patch.status = "next"; updateTask(t.id, patch); }
        else if (isDoneStatus(t)) { reopenTask(t.id); updateTask(t.id, { status: a }); } else updateTask(t.id, { status: a, ...(a === "inbox" ? { projectId: null, sectionId: null } : {}) });
        where = a === "today" ? FX("qmToday", "Today") : STATUS[a] || a;
      } else if (kind === "area") {
        const ar = visibleAreas().find(x => x.id === a); if (!ar) return; const patch = { areaId: ar.id, projectId: null, sectionId: null }; if (t.status === "inbox") patch.status = "next";
        updateTask(t.id, patch); where = ar.name;
      } else {
        const p = S.projects[a]; if (!p) return; const patch = { projectId: p.id, sectionId: kind === "sec" ? b : null }; if (t.status === "inbox") patch.status = "next";
        updateTask(t.id, patch); where = kind === "sec" ? p.name + " › " + ((p.sections || []).find(s => s.id === b) || {}).title : p.name;
      }
    });
    closeModal();
    toast(FX("qmMoved", "Moved {count} to {where}", { count: ts.length, where }), () => before.forEach(([id, bf]) => { if (S.tasks[id]) updateTask(id, bf); }));
    scheduleRender();
  }
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.key !== "m") return;
    const tag = (e.target && e.target.tagName) || ""; if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return;
    if (!$1("#modalWrap").hidden) return;
    if (!qmTargets().length) return;
    e.preventDefault(); quickMove();
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    KP.P.things.keys["Alt+Shift+m"] = () => { if (!qmTargets().length) return false; quickMove(); };
    (KP.P.things.help || []).forEach(h => { if (/Alt\+Shift\+M/i.test(h[0])) h[1] = FX("qmHelp", "Quick Move: type a list or project name (Things uses Shift+Cmd+M)"); });
  }
  /* ======================================================================
     10. Someday sections (Mindwtr 54, round 10): "Move to section…" in the task menu, "New section…" from the bulk
         Move to… picker (js/core/main.js), Undo on the "Moved" notice
     ====================================================================== */
  const SD = { ids: [] }; const RV = LXP("r10v.");
  /** Move tasks ids into Someday section secId ("" = Unsorted), keeping them in Someday; the notice undoes it. */
  function somedayMove(ids, secId) {
    const ts = ids.map(id => S.tasks[id]).filter(Boolean); if (!ts.length) return false;
    const sec = (S.settings.somedaySections || []).find(x => x.id === secId);
    const before = ts.map(t => [t.id, { status: t.status, somedaySection: t.somedaySection || null }]);
    ts.forEach(t => updateTask(t.id, { status: "someday", somedaySection: sec ? sec.id : null }));
    toast(RV("sdMoved", "Moved {count} to {where}", { count: ts.length, where: sec ? sec.name : RV("sdUnsorted", "Unsorted") }), () => before.forEach(([id, b]) => { if (S.tasks[id]) updateTask(id, b); }));
    scheduleRender(); return true;
  }
  /** Ask for a new Someday section's name, then create it and move tasks ids into it. */
  function somedayNewSection(ids) {
    SD.ids = ids.slice();
    openModal(`<h2>${esc(RV("sdNewTitle", "New someday section"))}</h2><form data-form="fx-sd-new" autocomplete="off"><input class="ctl" name="name" placeholder="${esc(RV("sdNewPh", "Section name"))}" aria-label="${esc(RV("sdNewPh", "Section name"))}" required><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(RV("sdCancel", "Cancel"))}</button><button class="btn primary">${esc(RV("sdNewGo", "Create and move"))}</button></div></form>`);
    setTimeout(() => { const i = $1('#modalWrap [data-form="fx-sd-new"] input'); if (i) i.focus(); }, 0);
  }
  ACT["form:fx-sd-new"] = f => {
    const name = f.name.value.trim(); if (!name) return;
    const sec = { id: newId(), name }; S.settings.somedaySections = (S.settings.somedaySections || []).concat([sec]); saveSettings();
    closeModal(); somedayMove(SD.ids, sec.id);
  };
  /** The "Move to section…" picker: each Someday section, Unsorted, and New section…. */
  function somedayPicker(ids) {
    SD.ids = ids.slice(); const secs = S.settings.somedaySections || []; const one = ids.length === 1 ? S.tasks[ids[0]] : null; const cur = one ? one.somedaySection || "" : null;
    const item = (v, label, icon) => `<button type="button" class="fx-qm-i ${cur === v ? "on" : ""}" data-act="fx-sd-pick" data-v="${esc(v)}">${ic(icon)}<span>${esc(label)}</span></button>`;
    openModal(`<h2>${esc(RV("sdPickTitle", "Move to section"))}</h2><div class="fx-qm-list" role="listbox">${secs.map(x => item(x.id, x.name, "someday")).join("")}${item("", RV("sdUnsorted", "Unsorted"), "list")}${item("__new", RV("sdNewItem", "New section…"), "plus")}</div>`);
  }
  ACT["fx-sd-pick"] = el => { const v = el.dataset.v; closeModal(); if (v === "__new") somedayNewSection(SD.ids); else somedayMove(SD.ids, v); };
  TASK_MENU.push({
    html: (one, mb) => (one && !one.deletedAt && one.status === "someday" ? mb("fx-sd-move", esc(RV("sdMenu", "Move to section…")), "someday") : ""),
    run: (cm, v, ids) => { if (cm !== "fx-sd-move") return false; setTimeout(() => somedayPicker(ids), 0); return true; },
  });
  Object.assign(FixesUI, { quickMove, somedayMove, somedayNewSection, somedayPicker });

  addStyle(`
    .fx-qm-q{width:100%} .fx-qm-list{display:flex;flex-direction:column;gap:2px;max-height:50vh;overflow:auto;margin-top:8px}
    .fx-qm-i{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 10px;border-radius:8px;border:0;background:none;color:var(--fg);font:inherit;cursor:pointer}
    .fx-qm-i:hover,.fx-qm-i.on{background:var(--accent-soft)} .fx-qm-i span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .fx-ins{margin:4px 0} .tl-multi{min-width:130px;height:auto;vertical-align:middle}
  `);
})();
