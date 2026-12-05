/* Things: Magic Plus, When typing, keys, Convert to project; wave5 Settings sections (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: magic-plus, form:w5u-hd-ins, w5u-when-nl, w5u-set, w5u-set-sel. Registers: AFTER, SETTINGS_SECTIONS
 *   ×2, Layers: act:d-to-project.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W5U;
  const isRow = el => !!(el && el.classList && el.classList.contains("row") && el.dataset.id);
  const depthOf = el => +(el.dataset.depth || 0);
  const norm = s => String(s || "").trim().toLowerCase();
  const NO_PIN = /^(upcoming|calendar|forecast|history|logbook|board|boards|habits|focus-stats|settings|trash|review|daily|progress|activity|summary)/;
  const cat = settingsCategory;

  /* ======================================================================
     8. THINGS: MAGIC PLUS, TYPE A DAY INTO WHEN, CMD+E / SHIFT+CMD+M, CONVERT TO PROJECT
     ====================================================================== */
  /* 8a. Magic Plus: click = new to-do (quick add); drag it between rows to insert a to-do there, or to the left edge of a
     project list to insert a heading (the to-dos below it join the heading). */
  let mp = null, mpDrag = null;
  /** The Magic Plus button (made once, hidden until a list shows): click adds a to-do at the end, drag drops one at a place in the list. */
  function mpEl() {
    if (mp && mp.isConnected) return mp;
    mp = document.createElement("button"); mp.type = "button"; mp.className = "magic-plus"; mp.dataset.act = "magic-plus"; mp.hidden = true;
    mp.setAttribute("aria-label", IT("mpAria", "Add a to-do. Drag into the list to place it there.")); mp.title = IT("mpTitle", "New to-do (drag to place it; drag to the left edge of a project for a heading)");
    mp.innerHTML = ic("plus"); document.body.appendChild(mp); mp.addEventListener("pointerdown", mpDown); return mp;
  }
  const mpWanted = m => S.settings.magicPlus !== false && !!m && !m.noQuickAdd && !NO_PIN.test(String(S.route || "")) && !!$1("#viewBody .list .row[data-id]");
  AFTER.push(m => { try { const b = mpEl(); b.hidden = !mpWanted(m); } catch (e) { console.error(e); } });
  ACT["magic-plus"] = () => { if (mpDrag && mpDrag.moved) return; const q = $1("#qa"); if (q) { q.focus(); q.scrollIntoView({ block: "nearest" }); } else if (typeof openCapture === "function") openCapture(); };
  /** Where a Magic Plus drag at (x, y) would insert: the row under it, above or below its middle, or a heading when dropped on the gap; null off the list. */
  function mpTarget(x, y) {
    const els = document.elementsFromPoint(x, y).filter(el => !el.closest || !el.closest(".magic-plus, .w5u-mp-line"));
    const el = els[0]; const row = el && el.closest && el.closest("#viewBody .row[data-id]");
    if (!row) return null;
    const r = row.getBoundingClientRect(); const after = y >= r.top + r.height / 2;
    const list = row.closest(".list"); const lr = list ? list.getBoundingClientRect() : r;
    const heading = String(S.route || "").startsWith("project-") && x <= lr.left + 36;
    return { row, after, heading, rect: r, lr };
  }
  /** Show the insert line at the Magic Plus target (labelled as a heading drop), or remove it when there is none. */
  function mpLine(tg) {
    let ln = $1(".w5u-mp-line"); if (!tg) { if (ln) ln.remove(); return; }
    if (!ln) { ln = document.createElement("div"); ln.className = "w5u-mp-line"; document.body.appendChild(ln); }
    ln.classList.toggle("heading", !!tg.heading); ln.textContent = tg.heading ? IT("mpHeading", "New heading") : "";
    ln.style.left = tg.lr.left + "px"; ln.style.width = tg.lr.width + "px"; ln.style.top = (tg.after ? tg.rect.bottom : tg.rect.top) - 1 + "px";
  }
  /** Magic Plus pointer down: a drag past 6 px follows the pointer with the insert line and inserts at the drop place; a plain click adds at the end. */
  function mpDown(e) {
    if (e.button !== 0) return; mpDrag = { x: e.clientX, y: e.clientY, moved: false, tg: null };
    const move = ev => {
      if (!mpDrag) return; if (!mpDrag.moved && Math.hypot(ev.clientX - mpDrag.x, ev.clientY - mpDrag.y) < 6) return;
      mpDrag.moved = true; mp.classList.add("dragging"); mp.style.left = (ev.clientX - 24) + "px"; mp.style.top = (ev.clientY - 24) + "px"; mp.style.right = "auto"; mp.style.bottom = "auto";
      mpDrag.tg = mpTarget(ev.clientX, ev.clientY); mpLine(mpDrag.tg);
    };
    const up = () => {
      document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", up, true);
      const d = mpDrag; mp.classList.remove("dragging"); mp.style.left = mp.style.top = mp.style.right = mp.style.bottom = ""; mpLine(null);
      if (d && d.moved) { setTimeout(() => { mpDrag = null; }, 0); if (d.tg) mpInsert(d.tg); else ACT["magic-plus"](); } else mpDrag = null;
    };
    document.addEventListener("pointermove", move, true); document.addEventListener("pointerup", up, true);
  }
  /** Open the inline add field (or a heading field) at a Magic Plus drop target, above or below its row. */
  function mpInsert(tg) {
    const ref = S.tasks[tg.row.dataset.id]; if (!ref) return; $all("#viewBody .fx-ins").forEach(x => x.remove());
    const where = tg.after ? "below" : "above";
    const html = tg.heading
      ? `<form class="fx-ins inline-add w5u-hd-ins" data-form="w5u-hd-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpHeadingPh", "Heading name, then Enter"))}" aria-label="${esc(IT("mpHeading", "New heading"))}"></form>`
      : `<form class="fx-ins inline-add" data-form="fx-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpTodoPh", "New to-do here, then Enter"))}" aria-label="${esc(IT("mpTodo", "New to-do"))}"></form>`;
    tg.row.insertAdjacentHTML(tg.after ? "afterend" : "beforebegin", html);
    const inp = $1("#viewBody .fx-ins input"); if (inp) inp.focus();
  }
  W.mpInsertAt = (id, where, heading) => { const row = $1(`#viewBody .row[data-id="${CSS.escape(id)}"]`); if (!row) return false; mpInsert({ row, after: where !== "above", heading: !!heading }); return true; };
  ACT["form:w5u-hd-ins"] = f => {
    const ref = S.tasks[f.dataset.ref]; const name = f.title.value.trim(); const p = ref && S.projects[ref.projectId]; if (!p || !name) { f.remove(); return; }
    const row = $1(`#viewBody .row[data-id="${CSS.escape(ref.id)}"]`); const list = row && row.parentElement;
    // to-dos after the drop point in the same list (and the same heading) move under the new heading
    const rows = list ? [...list.children].filter(isRow) : []; const i = rows.indexOf(row); const from = f.dataset.where === "above" ? i : i + 1;
    const min = rows.length ? Math.min(...rows.map(depthOf)) : 0;
    const moveIds = i < 0 ? [] : rows.slice(from).filter(el => depthOf(el) === min).map(el => el.dataset.id).filter(id => S.tasks[id] && (S.tasks[id].sectionId || null) === (ref.sectionId || null));
    const sec = { id: newId(), title: name.slice(0, 120) };
    const secs = (p.sections || []).slice(); const at = ref.sectionId ? secs.findIndex(s => s.id === ref.sectionId) + 1 : 0; secs.splice(Math.max(0, at), 0, sec);
    p.sections = secs; saveProject(p);
    moveIds.forEach(id => updateTask(id, { sectionId: sec.id }));
    f.remove(); toast(IT("mpHeadingMade", "Added heading “{name}”", { name: sec.title })); scheduleRender();
  };
  /* 8b. Type a day into the When section (natural language: tomorrow, fri, in 3 days, dec 24, someday, this evening). */
  function whenInject(t) {
    const box = $1("#drawer .pn-when .pn-when-btns"); if (!t || !box || box.querySelector(".w5u-when-nl")) return;
    const di = box.querySelector('input[type="date"]');
    const h = `<input class="ctl sm w5u-when-nl" data-act-change="w5u-when-nl" data-id="${esc(t.id)}" placeholder="${esc(IT("whenPh", "Type a day: fri, in 3 days"))}" aria-label="${esc(IT("whenAria", "When: type a day"))}">`;
    if (di) di.insertAdjacentHTML("beforebegin", h); else box.insertAdjacentHTML("beforeend", h);
  }
  /** Set task id's When from typed text (today, this evening, tomorrow, someday, anytime, or a date quick add reads). → whether it was understood */
  function whenTyped(id, txt) {
    txt = String(txt || "").trim(); if (!txt || !S.tasks[id] || typeof setWhen !== "function") return false; const k = norm(txt);
    const words = { today: "today", tonight: "evening", "this evening": "evening", evening: "evening", tomorrow: "tomorrow", someday: "someday", anytime: "anytime" };
    if (words[k]) { setWhen(id, words[k]); return true; }
    const v = typeof QuickAdd !== "undefined" ? QuickAdd.parseDate(txt, wallNow(), { weekStart: S.settings.weekStart || 1, dateFormat: S.settings.dateFormat }) : null;
    if (!v) { toast(IT("whenBad", "Couldn't read “{text}” as a day", { text: txt.slice(0, 40) })); return false; }
    setWhen(id, dateOf(v)); return true;
  }
  W.whenTyped = whenTyped;
  ACT["w5u-when-nl"] = el => { if (whenTyped(el.dataset.id, el.value)) { el.value = ""; if (typeof renderDrawer === "function") renderDrawer(); } };
  document.addEventListener("keydown", e => { const el = e.target; if (e.key === "Enter" && el && el.classList && el.classList.contains("w5u-when-nl")) { e.preventDefault(); ACT["w5u-when-nl"](el); } }, true);
  /* 8c. Things preset: Ctrl/Cmd+E = This Evening, Ctrl/Cmd+Shift+M = Move (the Alt keys keep working). */
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    const k = KP.P.things.keys;
    if (k["Alt+e"] && !k["Ctrl+e"]) k["Ctrl+e"] = k["Alt+e"];
    if (k["Alt+Shift+m"] && !k["Ctrl+Shift+m"]) k["Ctrl+Shift+m"] = k["Alt+Shift+m"];
    KP.P.things.help.push(["Ctrl/Cmd+E", IT("thEvening", "This Evening (as in Things; Alt+E also works)")], ["Ctrl/Cmd+Shift+M", IT("thMove", "Move to a list or project (as in Things; Alt+Shift+M also works)")]);
  }
  /* 8d. Convert to project: checklist items become to-dos by default with the Things keys (Settings can make it always on
     or always off; Mindwtr's default keeps it opt-in, unchecked each time). */
  const expandDefault = () => { const v = S.settings.toProjExpand; return v === "on" ? true : v === "off" ? false : S.settings.keyPreset === "things"; };
  if (ACT["d-to-project"]) Layers.add("act:d-to-project", (a, inner) => { const r = inner(a); const x = $1('#modalWrap input[name="expand"]'); if (x && !x.disabled && expandDefault()) x.checked = true; return r; });
  W.whenInject = whenInject; // the drawer wrapper in js/tasks/habits-and-focus.js calls it

  /** A switch row of the Things lists settings for key k. */
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="w5u-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  SETTINGS_SECTIONS.push({ id: "w5u-lists", title: () => IT("setListsTitle", "Adding and planning"), html: () =>
    sw("magicPlus", S.settings.magicPlus !== false, IT("setMagic", "Floating + button (Magic Plus)"), IT("setMagicSub", "Click it to add a to-do, or drag it between rows to insert one there; drag it to the left edge of a project list to add a heading."))
    + sw("suggestDays", S.settings.suggestDays !== false, IT("setSugg", "Suggested days in task details"), IT("setSuggSub", "Shows how busy each of the next 7 days is and points out the lightest ones."))
    + `<label class="lbl">${esc(IT("setToProj", "Create project from task: turn checklist items into tasks"))}<select class="ctl sm" data-act-change="w5u-set-sel" data-k="toProjExpand">${[["", IT("tpAuto", "On with the Things keys, otherwise off (Mindwtr)")], ["on", IT("tpOn", "On by default")], ["off", IT("tpOff", "Off by default")]].map(([v, l]) => `<option value="${v}" ${(S.settings.toProjExpand || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` });
  SETTINGS_SECTIONS.push({ id: "w5u-sound", title: () => IT("setSoundTitle", "Completion sound"), html: () =>
    sw("doneSoundRise", S.settings.doneSoundRise !== false, IT("setRise", "Raise the pitch for tasks completed in a row"), IT("setRiseSub", "With the completion sound on, each task completed within two minutes of the last sounds a semitone higher (Super Productivity).")) });
  cat("w5u-lists", "general"); cat("w5u-sound", "time");
  ACT["w5u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
  ACT["w5u-set-sel"] = el => { if (el.value) S.settings[el.dataset.k] = el.value; else delete S.settings[el.dataset.k]; saveSettings(); };

  addStyle(`
  .magic-plus{position:fixed;right:24px;bottom:24px;z-index:60;width:48px;height:48px;border-radius:50%;border:0;background:var(--accent);color:var(--accent-ink);box-shadow:var(--shadow);display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}
  .magic-plus[hidden]{display:none}.magic-plus svg{width:24px;height:24px}.magic-plus.dragging{cursor:grabbing;opacity:.9;transform:scale(.9)}
  #drawer:not([hidden])~.magic-plus,#modalWrap:not([hidden])~.magic-plus{display:none}
  @media (max-width:700px){.magic-plus{right:16px;bottom:calc(76px + env(safe-area-inset-bottom,0px))}}
  .w5u-mp-line{position:fixed;z-index:61;height:2px;background:var(--accent);pointer-events:none;border-radius:2px}
  .w5u-mp-line.heading{height:3px;background:var(--accent);font-size:11px;color:var(--accent);line-height:1}
  .w5u-when-nl{flex:1 1 150px;min-width:130px}
  `);
})();
