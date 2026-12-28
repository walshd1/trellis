/* The Habits and Boards pages of js/tasks/time-tracking.js (Super Productivity simple counters and rule-based boards): the habit
 * cards, the counters' +1 / -1 / start / delete / note actions, the boards list, a board's panels with drag and drop, and the
 * board editor. Loads lazily (lazy, loaded by js/tasks/time-tracking.js Lazy.group("sppages")), not at start-up: when the
 * browser is idle, or on first use (a Lazy.act stub, or BODY.habits / boards / sp-board, which stay lazyBody entries in
 * time-tracking.js so the layers other files put around them keep their places).
 * Uses SP._h (the block-scoped helpers of js/tasks/time-tracking.js); sets LZ_BODY.habits / boards / sp-board and SP._h.spApplyPanel.
 * Markup is built with the html tag (js/core/html-tag.js).
 * Tests: test/ui-sp.smoke.js, test/todo-tt.smoke.js, test/views-extra.smoke.js, test/startup-split.test.js,
 * test/html-tag.smoke.js (HT-39, HT-40). */
"use strict";
(() => {
  const { spDay, H, SPX, spCounters, spCounterVal, spC, spScheduledOn, spBoards, spBoardTasks } = SP._h;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  /** A counter's 14-day sparkline (SVG bars, its colour, an aria label with the values). */
  function spSpark(c) {
    const d = spDay(); const days = Array.from({ length: 14 }, (_, i) => addDays(d, i - 13));
    const vals = days.map(x => (c.countOnDay || {})[x] || 0); const max = Math.max(1, ...vals);
    const W = 14 * 10, Hh = 32;
    return html`<svg class="sp-spark" viewBox="0 0 ${W} ${Hh + 2}" width="${W}" height="${Hh + 2}" role="img" aria-label="Last 14 days: ${vals.map(v => c.type === "stopwatch" ? H(v) : v).join(", ")}">${vals.map((v, i) => { const h = v ? Math.max(2, Math.round(v / max * Hh)) : 1; return html`<rect x="${i * 10 + 1}" y="${Hh - h + 1}" width="8" height="${h}" rx="1.5" fill="${v ? c.color || "var(--accent)" : "var(--line)"}"><title>${days[i]}: ${c.type === "stopwatch" ? H(v) : v}</title></rect>`; })}</svg>`;
  }
  LZ_BODY["habits"] = () => {
    const cs = spCounters();
    if (!cs.length) return emptyHTML("chart", "No counters yet", "Count habits like glasses of water, time on a stopwatch, or a reminder every 30 minutes to stretch.") + html`<button class="btn primary" data-act="sp-c-new">${icH("plus")}New counter</button>`;
    return String(html`<div class="sp-cards">${cs.map(c => {
      const st = c.trackStreaks ? SP.streak(c, new Date(), S.settings.startOfNextDay) : null;
      const main = c.type === "click" ? html`<button class="btn primary" data-act="sp-c-inc" data-v="${c.id}">${icH("plus")}1</button><button class="btn sm" data-act="sp-c-dec" data-v="${c.id}" aria-label="${I7s("Subtract one")}">−1</button>`
        : html`<button class="btn ${c.isOn ? "" : "primary"}" data-act="sp-c-toggle" data-v="${c.id}">${icH(c.isOn ? "pause" : "play")}${c.isOn ? "Stop" : "Start"}</button>`;
      return html`<div class="card sp-counter"><div class="sp-c-h"><span class="sp-cbadge" style="background:${c.color || "var(--accent)"}">${c.icon || c.title.slice(0, 2)}</span><b>${c.title}</b><span style="flex:1"></span><button class="icon-btn sm" data-act="sp-c-edit" data-v="${c.id}" aria-label="Edit ${c.title}">${icH("edit")}</button><button class="icon-btn sm" data-act="sp-c-del" data-v="${c.id}" aria-label="Delete ${c.title}">${icH("trash")}</button></div>
      <div class="sp-c-v"><span class="mono" data-sp-counter="${c.id}">${spCounterVal(c)}</span><span class="muted">${c.type === "countdown" ? (c.isOn ? I7s("until the next reminder") : `every ${c.countdownMin || 25} min · ${(c.countOnDay || {})[spDay()] || 0} today`) : spHabitGoalText(c)}</span></div>
      ${spHabitInfoHTML(c)}<div class="hstack">${main}<button class="btn sm" data-act="sp-c-note" data-v="${c.id}">${icH("note")}${(c.notes || {})[spDay()] ? "Edit note" : "Note"}</button></div>${spSpark(c)}
      ${st != null ? html`<div class="sp-streak">${icH("bolt")}${st} ${c.streakMode === "weekly" ? "day" + (st === 1 ? "" : "s") + " in weekly streak" : I7s("day streak")}</div>` : ""}</div>`;
    })}</div>`);
  };
  ACT["sp-c-inc"] = (el, e, c) => { const x = spC(c.v); if (!x) return; const d = spDay(); x.countOnDay = Object.assign({}, x.countOnDay, { [d]: ((x.countOnDay || {})[d] || 0) + 1 }); saveSettings(); };
  ACT["sp-c-dec"] = (el, e, c) => { const x = spC(c.v); if (!x) return; const d = spDay(); x.countOnDay = Object.assign({}, x.countOnDay, { [d]: Math.max(0, ((x.countOnDay || {})[d] || 0) - 1) }); saveSettings(); };
  ACT["sp-c-toggle"] = (el, e, c) => { const x = spC(c.v); if (!x) return; x.isOn = !x.isOn; if (x.type === "countdown") x.cdLeft = x.isOn ? (x.countdownMin || 25) * 60 : null; SPX.lastCounterTick = Date.now(); saveSettings(); };
  ACT["sp-c-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.innerHTML = `<span style="font-size:12px;color:var(--p1)">Delete?</span>`; setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; } setSetting("counters", spCounters().filter(x => x.id !== c.v)); };
  /** The goal line under a counter ("goal met · of 3 glasses today", "of 20 min today", or "today"). */
  function spHabitGoalText(c) {
    const v = (c.countOnDay || {})[spDay()] || 0; const g = c.streakMin || 0;
    if (c.type === "stopwatch") return g > 1 ? `of ${g} min today` : "today";
    return g > 1 || c.unit ? `${v >= g && g ? "goal met · " : ""}of ${g || 1}${c.unit ? " " + c.unit : ""} today` : "today";
  }
  /** A counter's info chips: scheduled weekdays, reminder time and today's note. */
  function spHabitInfoHTML(c) {
    const bits = [];
    const days = c.streakWeekDays && c.streakWeekDays.length && c.streakWeekDays.length < 7 ? [1, 2, 3, 4, 5, 6, 0].filter(d => c.streakWeekDays.includes(d)).map(d => [I7s("Sun"), I7s("Mon"), I7s("Tue"), I7s("Wed"), I7s("Thu"), I7s("Fri"), I7s("Sat")][d]).join(", ") : "";
    if (days) bits.push(html`<span class="chip ${spScheduledOn(c) ? "" : "sp-off"}">${spScheduledOn(c) ? I7s("Due today") : I7s("Not scheduled today")} · ${days}</span>`);
    if (c.remindAt) bits.push(html`<span class="chip">${icH("bell")}${fmtTime(c.remindAt)}</span>`);
    const note = (c.notes || {})[spDay()];
    return html`${bits.length ? html`<div class="hstack sp-hinfo">${bits}</div>` : ""}${note ? html`<p class="sp-hnote">${note}</p>` : ""}`;
  }
  ACT["sp-c-note"] = (el, e, c) => { const x = spC(c.v); if (!x) return; openModal(String(html`<h2>Note for ${x.title}</h2><p class="sub">${fmtDate(spDay())}</p><form class="stack" data-form="sp-c-note" data-v="${x.id}"><textarea class="ctl" name="note" rows="3" maxlength="1000" placeholder="${I7s("How did it go?")}">${(x.notes || {})[spDay()] || ""}</textarea><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">Save note</button></div></form>`)); };
  ACT["form:sp-c-note"] = f => { const x = spC(f.dataset.v); if (!x) return; const d = spDay(); const v = f.note.value.trim(); x.notes = Object.assign({}, x.notes); if (v) x.notes[d] = v; else delete x.notes[d]; saveSettings(); closeModal(); };
  LZ_BODY["boards"] = () => {
    const bs = spBoards();
    let h = bs.length ? String(html`<div class="sp-cards">${bs.map(b => html`<button class="card sp-bcard" data-act="nav" data-route="board-${b.id}"><b>${b.title}</b><span class="muted">${b.panels.map(p => p.title).join(" · ")}</span></button>`)}</div>`) : emptyHTML("kanban", "No boards yet", "Boards collect tasks by rules, like tags, project, priority or whether they're done. Start from a preset.");
    h += html`<div class="hstack" style="margin-top:12px"><button class="btn" data-act="sp-b-preset" data-v="eisenhower">${icH("plus")}${I7s("Eisenhower matrix")}</button><button class="btn" data-act="sp-b-preset" data-v="kanban">${icH("plus")}Kanban</button></div>`;
    return h;
  };
  LZ_BODY["sp-board"] = m => {
    const b = m.board; const ts = spBoardTasks();
    return String(html`<div class="sp-board" style="--n:${b.panels.length}">${b.panels.map(p => {
      const items = ts.filter(t => SP.matchPanel(t, p)).sort(byDefault).slice(0, 100);
      return html`<div class="sp-panel" data-sp-panel="${p.id}"><div class="col-h"><span>${p.title}</span><span class="n">${items.length}</span></div><div class="sp-pbody">${items.length ? items.map(t => html`<div class="kcard ${isDoneStatus(t) ? "is-done" : ""}" data-act="open" data-id="${t.id}" draggable="true" data-sp-card="${t.id}"><button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${t.id}" aria-label="Complete">${icH("check")}</button><div class="row-main"><div class="row-title">${t.title}</div><div class="row-meta">${raw(rowMeta(t).slice(0, 4).join(""))}</div></div>
      <select class="ctl sm sp-move" data-act-change="sp-b-move" data-id="${t.id}" aria-label="${I7s("Move to panel")}"><option value="">${I7s("Move…")}</option>${b.panels.filter(x => x.id !== p.id).map(x => html`<option value="${x.id}">${x.title}</option>`)}</select></div>`) : html`<p class="muted pad" style="font-size:12px">No matching tasks</p>`}</div></div>`;
    })}</div>`);
  };
  /** Make task taskId match panel panelId of board boardId (panelPatch: tags, project, status…), refusing a panel whose project is gone. → whether it changed */
  function spApplyPanel(taskId, boardId, panelId) {
    const b = spBoards().find(x => x.id === boardId); const p = b && b.panels.find(x => x.id === panelId); const t = S.tasks[taskId];
    if (!p || !t) return false;
    if (p.projectId && (!S.projects[p.projectId] || S.projects[p.projectId].deletedAt)) { toast("This panel's project no longer exists. Edit the board first."); return false; }
    const r = SP.panelPatch(t, p, today());
    if (r.error) { toast(r.error); return false; }
    if (r.done === false) reopenTask(t.id);
    (r.patch.tags || []).forEach(ensureTag);
    if (Object.keys(r.patch).length) updateTask(t.id, r.patch);
    if (r.done === true) completeTask(t.id);
    if (!SP.matchPanel(S.tasks[t.id], p)) { toast(I7("t.cantmatch", "“{title}” can't match “{title2}”.", { title: t.title.slice(0, 40), title2: p.title })); return false; }
    return true;
  }
  ACT["sp-b-move"] = (el, e, c) => { const m = routeMeta(S.route); if (m && m.board && el.value) spApplyPanel(c.id, m.board.id, el.value); };
  const spPanelIds = b => { b.panels.forEach(p => { if (!p.id) p.id = newId(); }); return b; };
  ACT["sp-b-preset"] = (el, e, c) => { const b = spPanelIds(Object.assign({ id: newId() }, SP.PRESETS[c.v]())); spBoards().push(b); if (c.v === "eisenhower") ["urgent", "important"].forEach(ensureTag); if (c.v === "kanban") ensureTag("in-progress"); saveSettings(); go("board-" + b.id); };
  ACT["sp-b-new"] = () => { const b = { id: newId(), title: I7s("New board"), panels: [{ id: newId(), title: "Open", includeTags: [], tagMode: "all", excludeTags: [], projectId: null, done: "no", scheduled: "any", priority: null }] }; S.ui.spBDraft = b; openModal(spBoardForm(b)); };
  ACT["sp-b-edit"] = (el, e, c) => { S.ui.spBDraft = clone(spBoards().find(x => x.id === c.v)); openModal(spBoardForm(S.ui.spBDraft)); };
  /** The board editor dialog: board name and, per panel, title, tags (all / any), excluded tags, project, status and the other rules. */
  function spBoardForm(b) {
    const tags = l => (l || []).join(", ");
    return String(html`<h2>${I7s("Edit board")}</h2><div class="stack"><label class="lbl">${I7s("Board name")}<input class="ctl" id="bp-title" value="${b.title}"></label>
    ${b.panels.map((p, i) => html`<fieldset class="card sp-pform"><legend>Panel ${i + 1}</legend><div class="sp-ex-grid">
      <label class="lbl">Title<input class="ctl sm" id="bp-${i}-title" value="${p.title}"></label>
      <label class="lbl">${I7s("Has tags (comma separated)")}<input class="ctl sm" id="bp-${i}-inc" value="${tags(p.includeTags)}"></label>
      <label class="lbl">Match<select class="ctl sm" id="bp-${i}-mode"><option value="all" ${p.tagMode !== "any" ? "selected" : ""}>${I7s("All of these tags")}</option><option value="any" ${p.tagMode === "any" ? "selected" : ""}>${I7s("Any of these tags")}</option></select></label>
      <label class="lbl">${I7s("Without tags")}<input class="ctl sm" id="bp-${i}-exc" value="${tags(p.excludeTags)}"></label>
      <label class="lbl">Project<select class="ctl sm" id="bp-${i}-proj"><option value="">${I7s("Any project")}</option>${activeProjects().map(x => html`<option value="${x.id}" ${p.projectId === x.id ? "selected" : ""}>${x.name}</option>`)}</select></label>
      <label class="lbl">Done<select class="ctl sm" id="bp-${i}-done">${[["any", "Any"], ["no", I7s("Not done")], ["yes", "Done"]].map(([v, l]) => html`<option value="${v}" ${p.done === v ? "selected" : ""}>${l}</option>`)}</select></label>
      <label class="lbl">${I7s("Scheduled")}<select class="ctl sm" id="bp-${i}-sch">${[["any", "Any"], ["yes", I7s("Has a date")], ["no", "No date"]].map(([v, l]) => html`<option value="${v}" ${p.scheduled === v ? "selected" : ""}>${l}</option>`)}</select></label>
      <label class="lbl">Priority<select class="ctl sm" id="bp-${i}-prio"><option value="">Any</option>${[0, 1, 2, 3, 4, 5].map(v => html`<option value="${v}" ${p.priority != null && p.priority !== "" && +p.priority === v ? "selected" : ""}>${v ? prioLabel(v) || String(v) : "None"}</option>`)}</select></label>
    </div><button class="btn sm danger" data-act="sp-bp-del" data-v="${i}">${I7s("Remove panel")}</button></fieldset>`)}
    <button class="btn sm" data-act="sp-bp-add">${icH("plus")}${I7s("Add panel")}</button></div>
    <div class="row-btns">${spBoards().some(x => x.id === b.id) ? html`<button class="btn danger" data-act="sp-b-del" data-v="${b.id}" style="margin-right:auto">${I7s("Delete board")}</button>` : ""}<button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="sp-b-save">${I7s("Save board")}</button></div>`);
  }
  /** Read the board editor's fields back into the draft board (S.ui.spBDraft). → the draft */
  function spReadBoardForm() {
    const b = S.ui.spBDraft; const v = id => ($("#" + id) || {}).value || "";
    const list = s => s.split(",").map(x => x.trim().toLowerCase().replace(/^#/, "")).filter(Boolean);
    b.title = v("bp-title").trim() || "Board";
    b.panels.forEach((p, i) => { if (!$(`#bp-${i}-title`)) return; Object.assign(p, { title: v(`bp-${i}-title`).trim() || "Panel", includeTags: list(v(`bp-${i}-inc`)), tagMode: v(`bp-${i}-mode`), excludeTags: list(v(`bp-${i}-exc`)), projectId: v(`bp-${i}-proj`) || null, done: v(`bp-${i}-done`), scheduled: v(`bp-${i}-sch`), priority: v(`bp-${i}-prio`) === "" ? null : +v(`bp-${i}-prio`) }); });
    return b;
  }
  ACT["sp-bp-add"] = () => { const b = spReadBoardForm(); b.panels.push({ id: newId(), title: "Panel", includeTags: [], tagMode: "all", excludeTags: [], projectId: null, done: "any", scheduled: "any", priority: null }); openModal(spBoardForm(b)); };
  ACT["sp-bp-del"] = (el, e, c) => { const b = spReadBoardForm(); if (b.panels.length <= 1) { toast("A board needs at least one panel."); return; } b.panels.splice(+c.v, 1); openModal(spBoardForm(b)); };
  ACT["sp-b-save"] = () => { const b = spReadBoardForm(); const bs = spBoards(); const i = bs.findIndex(x => x.id === b.id); if (i >= 0) bs[i] = b; else bs.push(b); b.panels.forEach(p => p.includeTags.forEach(ensureTag)); saveSettings(); closeModal(); invalidateHeader(); go("board-" + b.id); };
  ACT["sp-b-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = "Confirm delete"; return; } setSetting("boards", spBoards().filter(x => x.id !== c.v)); closeModal(); go("boards"); };
  SP._h.spApplyPanel = spApplyPanel; // window.spApplyPanel in js/tasks/time-tracking.js
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/tasks/time-tracking.js until 2026-12).
addStyle(`
  .sp-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .sp-hinfo{flex-wrap:wrap;gap:4px}
  .sp-off{opacity:.6}
  .sp-hnote{margin:0;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .sp-c-h{display:flex;align-items:center;gap:8px;min-width:0}
  .sp-c-h b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sp-c-v{display:flex;align-items:baseline;gap:8px}
  .sp-spark{display:block;max-width:100%}
  .sp-streak{display:flex;align-items:center;gap:4px;font-size:12.5px;color:var(--muted)}
  .sp-bcard{display:flex;flex-direction:column;gap:4px;text-align:left;cursor:pointer;color:var(--fg)}
  .sp-pbody{display:flex;flex-direction:column;gap:6px}
  .sp-move{max-width:100%;margin-left:auto}
  .sp-pform{padding:10px}
  .sp-pform legend{font-size:12px;color:var(--muted);padding:0 4px}
`);
