/* The History, Trash and Progress pages of js/views/views.js (their actions stay in views.js).
 * Loads lazily (lazy, loaded by js/views/views.js Lazy.group("vwpages")), not at start-up: when the browser is idle, or on
 * first use (Lazy.body "history"; BODY.trash and BODY.progress are lazyBody entries in views.js, this file sets LZ_BODY.trash /
 * progress). Uses views.js's top-level helpers. Tests: test/r10-views.smoke.js, test/views-extra.smoke.js, test/startup-split.test.js. */
"use strict";
{
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  BODY.history = () => {
    const tab = S.ui.histTab || "done";
    const h = [html`<div class="tabbar">${[["done", "Done"], ["archived", "Archived"], ["projects", "Completed projects"]].map(([k, l]) => html`<button class="${tab === k ? "on" : ""}" data-act="hist-tab" data-v="${k}">${l}</button>`)}</div>`];
    if (tab === "done") {
      const ts = all().filter(t => t.status === "done").sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 300);
      // Mindwtr log-style grouping by completion date (Today, Yesterday, Previous 7 days, then months); the list toolbar can regroup or sort.
      const g = viewGroup("history"); const items = sortedFor("history", ts);
      const groups = g === "none" ? [{ key: "all", label: "", items }] : groupBy(items, g === "default" ? "completed" : g);
      const parts = items.length ? groups.map(x => x.label ? groupHTML(esc(x.label), x.items, { key: `hist-${g}-${x.key}` }) : listHTML(x.items)).filter(Boolean) : [];
      h.push(raw(parts.length ? parts.join("") : emptyHTML("done", "Nothing completed yet", (S.settings.autoArchiveDays != null ? I7("histEmptyDays", "Completed tasks show here until they're archived after {n} days.", { n: S.settings.autoArchiveDays }) : I7("histEmpty", "Completed tasks show here until they're archived.")))));
    } else if (tab === "archived") {
      const ts = all().filter(t => t.status === "archived").sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0)).slice(0, 300);
      h.push(raw(ts.length ? listHTML(ts, t => ({ showStatus: false, extra: t.cancelled ? "Cancelled" : t.skipped ? I7s("Skipped") : "", actions: String(html`<button class="btn sm" data-act="hist-restore" data-id="${t.id}">${I7s("Restore to Inbox")}</button><button class="btn sm" data-act="hist-trash" data-id="${t.id}">${icH("trash")}</button>`) })) : emptyHTML("archive", "No archived items", "Done tasks move here automatically after a while, and cancelled tasks go here too.")));
    } else {
      const ps = Object.values(S.projects).filter(p => !p.deletedAt && !p.inbox && p.status === "archived");
      h.push(ps.length ? html`<div class="list">${ps.map(p => html`<div class="row" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${safeColor(p.color, "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title">${p.name}</div><div class="row-meta"><span>${p.cancelled ? I7s("Cancelled") : p.completedAt ? I7("completedAgo", "Completed {ago}", { ago: fmtAgo(p.completedAt) }) : I7s("Archived")}</span></div></div><button class="btn sm" data-act="proj-reactivate" data-id="${p.id}">${I7s("Reactivate")}</button>${typeof ACT["hist-ptrash"] === "function" ? html`<button class="btn sm" data-act="hist-ptrash" data-id="${p.id}" aria-label="Move ${p.name} to Trash" title="Move to Trash">${icH("trash")}</button>` : ""}</div>`)}</div>` : raw(emptyHTML("folder", "No completed projects", "Projects you complete, cancel or archive show here.")));
    }
    return String(html`${h}`);
  };
  LZ_BODY["trash"] = () => {
    const tab = S.ui.trashTab || "tasks"; const now = new Date(); const st = S.settings;
    const tTasks = Object.values(S.tasks).filter(t => t.deletedAt && !t.trashedWith).sort((a, b) => b.deletedAt - a.deletedAt);
    const tProj = Object.values(S.projects).filter(p => p.deletedAt && (!p.trashedWith || p.trashedWith === p.id)).sort((a, b) => b.deletedAt - a.deletedAt);
    const cur = tab === "tasks" ? tTasks : tProj; const allSel = cur.length > 0 && cur.every(x => S.sel.has(x.id));
    // Multi-select (Mindwtr: Select / Select all, then restore or delete the selection). Ctrl/Shift-click on task rows works too.
    const pick = (id, name) => html`<input type="checkbox" class="pick" data-act="pick" data-id="${id}" ${S.sel.has(id) ? "checked" : ""} aria-label="${L("trash.select", { name: name || "" })}">`;
    const left = d => { const n = Engine.trashDaysLeft(d, now, st); return n === 0 ? I7s("Deleted permanently today") : I7("daysLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }); };
    const h = [html`<div class="tabbar trash-bar">${[["tasks", I7("trashTasksN", "Tasks ({n})", { n: tTasks.length })], ["projects", I7("trashProjN", "Projects ({n})", { n: tProj.length })]].map(([k, l]) => html`<button class="${tab === k ? "on" : ""}" data-act="trash-tab" data-v="${k}">${l}</button>`)}<span style="flex:1"></span>${cur.length ? html`<button class="btn sm" data-act="trash-selall" aria-pressed="${allSel}">${icH("check")}${allSel ? LX("trash.selNone", "Clear selection") : L("trash.selAll")}</button>` : ""}${cur.length ? html`<button class="btn sm danger" data-act="trash-empty">${icH("trash")}${tab === "projects" ? I7("emptyProjects", "Empty projects") : I7("emptyTasks", "Empty tasks")}</button>` : ""}</div>
    <p class="muted" style="font-size:12px">Items stay in the Trash for ${st.trashDays || 90} days, then are deleted for good. Tasks in the Trash send no reminders.</p>`];
    if (tab === "tasks") h.push(raw(tTasks.length ? flatList(0, tTasks, t => String(html`<div class="row is-done ${S.sel.has(t.id) ? "picked" : ""}" data-act="open" data-id="${t.id}">${pick(t.id, t.title)}<div class="row-main"><div class="row-title" style="text-decoration:none">${t.title}</div><div class="row-meta"><span>${I7("deletedAgo", "Deleted {ago}", { ago: fmtAgo(t.deletedAt) })}</span><span class="days-left">${left(t.deletedAt)}</span></div></div><button class="btn sm" data-act="trash-restore" data-id="${t.id}">${I7s("Restore")}</button><button class="btn sm danger" data-act="trash-purge" data-id="${t.id}">${I7s("Delete forever")}</button></div>`)) : emptyHTML("trash", "Trash is empty", "Deleted tasks wait here so you can bring them back.")));
    else h.push(tProj.length ? html`<div class="list">${tProj.map(p => html`<div class="row is-done ${S.sel.has(p.id) ? "picked" : ""}">${pick(p.id, p.name)}<span class="dot" style="background:${safeColor(p.color, "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title" style="text-decoration:none">${p.name}</div><div class="row-meta"><span>Deleted ${fmtAgo(p.deletedAt)}</span><span>${Object.values(S.tasks).filter(t => t.trashedWith === p.id).length} ${I7("tasksInside", "tasks inside")}</span><span class="days-left">${left(p.deletedAt)}</span></div></div><button class="btn sm" data-act="trash-prestore" data-id="${p.id}">${I7s("Restore")}</button><button class="btn sm danger" data-act="trash-ppurge" data-id="${p.id}">${I7s("Delete forever")}</button></div>`)}</div>` : raw(emptyHTML("trash", "No deleted projects", "Deleted projects and everything in them wait here.")));
    return String(html`${h}`);
  };
  LZ_BODY["progress"] = () => {
    const T = today(); const log = S.settings.log || {}; const goal = S.settings.dailyGoal || 5;
    const total = Object.values(log).reduce((a, b) => a + b, 0);
    let streak = 0; if (typeof goalStreak === "function") streak = goalStreak(log, goal, T); /* days off / vacation pause it (js/tasks/cross-tool-extras.js) */ else for (let d = (log[T] || 0) >= goal ? T : addDays(T, -1); (log[d] || 0) >= goal; d = addDays(d, -1)) streak++;
    const karma = Math.max(0, total * 5 + streak * 10 - (typeof karmaPenalty === "function" ? karmaPenalty() : 0)); let lvl = LEVELS[0][1], nextAt = null;
    LEVELS.forEach(([n, name], i) => { if (karma >= n) { lvl = name; nextAt = LEVELS[i + 1] ? LEVELS[i + 1][0] : null; } });
    const days = Array.from({ length: 7 }, (_, i) => addDays(T, i - 6)); const max = Math.max(goal, ...days.map(d => log[d] || 0));
    const spent = all().reduce((a, t) => a + (t.timeSpent || 0), 0);
    return String(html`<div class="stats"><div class="stat"><div class="k">${I7s("Done today")}</div><div class="v mono">${log[T] || 0}<span style="font-size:15px;color:var(--muted)"> / ${goal}</span></div></div>
  <div class="stat"><div class="k">${I7s("Goal streak")}</div><div class="v mono">${streak}<span style="font-size:15px;color:var(--muted)"> ${I7("dayWord", "{count, plural, one {day} other {days}}", { count: streak })}</span></div></div>
  <div class="stat"><div class="k">${I7s("All-time completed")}</div><div class="v mono">${total}</div></div>
  <div class="stat"><div class="k">${I7s("Focus time logged")}</div><div class="v mono">${fmtEst(spent) || "0m"}</div></div>
  <div class="stat"><div class="k">${I7s("Growth level")}</div><div class="v">${levelLabel(lvl)}</div><div class="k mono">${I7("pts", "{n} pts", { n: karma })}${nextAt ? html` · ${I7("toNext", "{n} to next", { n: nextAt - karma })}` : ""}</div></div></div>
  <div class="card" style="margin-top:12px"><div class="section-t">${I7s("Last 7 days")}</div><div class="week">${days.map(d => { const v = log[d] || 0; return html`<div class="b"><em>${v}</em><i class="${v < goal ? "under" : ""}" style="height:${Math.round(v / max * 100)}%"></i><span>${parseYmd(d).toLocaleDateString(undefined, { weekday: "short" })}</span></div>`; })}</div>
  <p style="font-size:12px;color:var(--muted);margin:8px 0 0">${I7("progressNote", "Solid bars met your daily goal of {goal}. Points: 5 per completed task, plus 10 per streak day", { goal })}${raw(typeof karmaPenaltyNote === "function" ? karmaPenaltyNote() : ".")}</p></div>${raw(typeof progressExtrasHTML === "function" ? progressExtrasHTML() : "")}`);
  };
}
