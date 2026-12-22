/* Plane-style pages, the part loaded on first use (prefix pl; split out of js/plane/plane.js for the start-up weight): project
 * settings (States, Estimates, Labels, Automations; the dialog and the project-settings-<id> page), the Cycles and cycle pages
 * (cards, burndown, transfer), the Modules and module pages, the Analytics page (tiles and the bar chart builder) and Stickies,
 * with the cycle and module dialogs and every action they use.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages")), not at start-up: on first use (one of those pages,
 * an action, the project settings button, the palette's New cycle / New module / New sticky, the n c / n m shortcuts) or when
 * the browser is idle. plane.js keeps their routes, sidebar entries, the drawer section, row chips, sweeps (snapshots, roll-over)
 * and the palette, and stubs each BODY (Lazy.body) and ACT (Lazy.act) defined here; shared helpers come from Plane._h.
 * Exposes: Plane._psOpen (window.planeProjectSettings in plane.js calls it once loaded), Plane._psRefresh (Plane.psRefresh calls it).
 * Markup is built with the html tag (js/core/html-tag.js): values are escaped by default.
 * Tests: test/ui-plane.smoke.js, test/plane-a.smoke.js, test/plane-b.smoke.js, test/r2-plane.smoke.js, test/html-tag.smoke.js, test/industry-gaps.smoke.js (IG-01: velocity; IG-03: cycles on a schedule; IG-05: scope changes; IG-08: capacity hint)
 * (HT-17: the same markup as before the html tag). */
"use strict";
(() => {
  const P = Plane;
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const { ui, cycles, modules, stickies, cycleById, moduleById, sd, range, projName, scopeName, projectStates, planeStateOf, planeGroupOf,
    setTaskState, enableStates, progressInfo, cycleTasks, snapshotOf, freezeSnapshots, sweepCycles } = P._h;

  /** The States section of project settings: each state with its group, name, colour, default and move/delete controls. */
  function statesHTML(p) {
    const st = projectStates(p.id);
    let h = "" + html`<label class="switch"><input type="checkbox" data-act-change="pl-ps-states" data-pid="${p.id}" ${st ? "checked" : ""}><span>${I7s("Use workflow states")}<span class="sub">${I7s("Group work into Backlog, Unstarted, Started, Completed and Cancelled. Picking a state also sets the task's GTD status.")}</span></span></label>`;
    if (!st) return raw(h);
    const cf = ui().confirm;
    P.GROUPS.forEach(g => {
      const list = P.sortStates(st).filter(s => s.group === g.key);
      h += html`<div class="pl-sg"><div class="pl-sg-h"><i class="pl-dot" style="background:${g.color}"></i>${g.label}<span class="muted">${list.length}</span></div>`;
      list.forEach((s, i) => {
        h += html`<div class="pl-st-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${s.color}" data-act-change="pl-ps-st-color" data-pid="${p.id}" data-v="${s.id}" aria-label="Colour of ${s.name}">
          <input class="ctl sm pl-st-name" value="${s.name}" maxlength="40" data-act-change="pl-ps-st-name" data-pid="${p.id}" data-v="${s.id}" aria-label="${I7s("State name")}">
          <button class="chip btnchip ${s.isDefault ? "on" : ""}" data-act="pl-ps-st-default" data-pid="${p.id}" data-v="${s.id}" ${s.isDefault ? html`aria-pressed="true"` : ""} title="${I7s("Default state for new tasks")}">${s.isDefault ? "Default" : I7s("Make default")}</button>
          <span class="pl-st-acts">${list.length > 1 ? html`<button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">${raw(ic("up"))}</button>
          <button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="Move down">${raw(ic("arrowd"))}</button>` : ""}
          <button class="btn sm ${cf === "st:" + s.id ? "danger" : ""}" data-act="pl-ps-st-del" data-pid="${p.id}" data-v="${s.id}" aria-label="Delete state ${s.name}">${cf === "st:" + s.id ? "Confirm delete" : raw(ic("trash"))}</button></span></div>`;
      });
      h += html`<form class="pl-st-add" data-form="pl-ps-st-add"><input type="hidden" name="pid" value="${p.id}"><input type="hidden" name="group" value="${g.key}"><input class="ctl sm" name="name" maxlength="40" placeholder="+ Add a state to ${g.label}" aria-label="New ${g.label} state"></form></div>`;
    });
    return raw(h);
  }
  /** The Estimates section: the estimates in use, and the form that sets or changes them (type, template, values). */
  function estimatesHTML(p) {
    const est = p.estimate; const d = ui().estDraft[p.id];
    let h = "" + (est ? html`<p>${I7s("Using")} <b>${P.EST_TYPES[est.type]}</b>: ${est.values.map((v, i) => html`${i ? " " : ""}<span class="chip">${P.estLabel(est, v)}</span>`)}</p>` : html`<p class="muted">${I7s("No estimates for this project yet.")}</p>`);
    if (!d) return raw(h + html`<div class="hstack"><button class="btn sm" data-act="pl-ps-est-edit" data-pid="${p.id}">${est ? I7s("Change estimates") : I7s("Set up estimates")}</button>${est ? html`<button class="btn sm" data-act="pl-ps-est-off" data-pid="${p.id}">${I7s("Remove estimates")}</button>` : ""}</div>`);
    h += html`<form class="stack pl-est" data-form="pl-ps-est"><input type="hidden" name="pid" value="${p.id}">
      <div class="seg sm">${Object.entries(P.EST_TYPES).map(([k, l]) => html`<button type="button" class="${d.type === k ? "on" : ""}" data-act="pl-ps-est-type" data-pid="${p.id}" data-v="${k}">${l}</button>`)}</div>
      <div class="hstack">${P.EST_TEMPLATES[d.type].map(tp => html`<button type="button" class="chip btnchip" data-act="pl-ps-est-tpl" data-pid="${p.id}" data-v="${tp.key}">${tp.label}${tp.values.length ? html` <span class="muted">${tp.values.join(", ")}</span>` : ""}</button>`)}</div>
      <label>${I7s("Values, separated by commas")}<input class="ctl" name="values" value="${d.values}" placeholder="${d.type === "categories" ? "S, M, L" : "1, 2, 3"}" aria-label="${I7s("Estimate values")}"></label>
      <p class="pl-err" role="alert">${d.err || ""}</p>
      <div class="hstack"><button class="btn sm primary">${I7s("Save estimates")}</button><button type="button" class="btn sm" data-act="pl-ps-est-cancel" data-pid="${p.id}">Cancel</button></div></form>`;
    return raw(h);
  }
  /** The Automations section: archive done tasks, or close open ones, not updated for N months. */
  function automationHTML(p) {
    const a = p.automation || {};
    const sel = (k, label) => html`<label class="pl-auto">${label}<select class="ctl sm" data-act-change="pl-ps-auto" data-pid="${p.id}" data-k="${k}">${P.MONTH_CHOICES.map(n => html`<option value="${n}" ${(a[k] || 0) === n ? "selected" : ""}>${n ? I7p(n, "month") : "Never"}</option>`)}</select></label>`;
    return html`${sel("archiveMonths", I7s("Archive done tasks not updated for"))}${sel("closeMonths", I7s("Close open tasks not updated for"))}<p class="muted pl-small">${I7s("Closing cancels the task. Tasks in a current cycle, or in a module whose target date is still ahead, are left alone. Changes are logged as made by automation.")}</p>`;
  }
  /** Project settings → Labels (Plane 104; wave G): the project's own labels (project.labels, tag names; colours stay the
   * workspace's tagColors), each with its colour and Remove, an add box, and "Add the labels its tasks use". The task's
   * label picker shows them when "Labels belong to a project" (projectLabels, on in the Plane look) is on. */
  function labelsHTML(p) {
    const own = projectLabelList(p); const used = [...new Set(projectTasks(p.id).flatMap(t => t.tags || []))].filter(x => !own.includes(x));
    const note = S.settings.projectLabels ? "" : html`<p class="muted pl-small">${LX("gco.pjLabelsOff", "Every label is shared by all projects now. Turn on “Labels belong to a project” in Settings → Choose how Trellis works to pick only these.")}</p>`;
    const rows = own.map(l => html`<div class="pl-st-row pl-lb-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${/^#[0-9a-f]{6}$/i.test(tagColor(l)) ? tagColor(l) : "#888888"}" data-act-change="pl-ps-lb-color" data-pid="${p.id}" data-v="${l}" aria-label="${LX("gco.lbColor", "Colour of {name}", { name: l })}"><span class="pl-lb-name">#${l}</span><button class="btn sm" data-act="pl-ps-lb-del" data-pid="${p.id}" data-v="${l}" aria-label="${LX("gco.lbDel", "Remove the label {name} from this project", { name: l })}">${raw(ic("trash"))}</button></div>`);
    return html`${note}${rows.length ? rows : html`<p class="muted">${LX("gco.lbNone", "No labels for this project yet.")}</p>`}<form class="pl-st-add" data-form="pl-ps-lb-add"><input type="hidden" name="pid" value="${p.id}"><input class="ctl sm" name="name" maxlength="60" placeholder="${LX("gco.lbAdd", "+ Add a label")}" aria-label="${LX("gco.lbNew", "New label")}"></form>${used.length ? html`<button class="btn sm" data-act="pl-ps-lb-used" data-pid="${p.id}">${LX("gco.lbUsed", "Add the labels its tasks use ({count})", { count: used.length })}</button>` : ""}`;
  }
  /** The whole settings dialog body: states, estimates, labels, automations, then the Plane.psSections other files add. */
  function psHTML(p) {
    return html`<div class="pl-ps" data-pid="${p.id}"><section><h3>${I7s("States")}</h3>${statesHTML(p)}</section><section><h3>${I7s("Estimates")}</h3>${estimatesHTML(p)}</section><section class="pl-ps-labels"><h3>${LX("gco.labels", "Labels")}</h3>${labelsHTML(p)}</section><section><h3>${I7s("Automations")}</h3>${automationHTML(p)}</section>${raw((P.psSections || []).map(f => f(p)).join(""))}</div>`; // types.js, home-analytics.js
  }
  /** Open a project's settings dialog and fill it (Plane._psOpen; plane.js's window.planeProjectSettings calls it). */
  function planeProjectSettings(pid) {
    const p = S.projects[pid]; if (!p) return;
    openModal(String(html`<div class="pl-ps-modal" data-pid="${pid}"></div>`));
    psRefresh();
  }
  P._psOpen = planeProjectSettings;
  /** Redraw the open settings dialog in place (Plane.psRefresh). */
  function psRefresh() {
    const box = document.querySelector("#modalWrap .pl-ps-modal"); if (!box) return;
    const p = S.projects[box.dataset.pid]; if (!p) return;
    box.innerHTML = String(html`<h2>Project settings</h2><p class="sub">${p.name}</p>${psHTML(p)}<div class="row-btns"><button class="btn" data-act="pl-nav" data-v="project-settings-${p.id}">${I7s("Open as page")}</button><button class="btn primary" data-act="close-modal">Done</button></div>`);
  }
  const psProject = el => S.projects[(el.closest("[data-pid]") || el).dataset.pid];
  const psSave = p => { saveProject(p); psRefresh(); };

  BODY["pl-psettings"] = m => { const p = S.projects[m.pid]; return p ? String(html`<div class="card">${psHTML(p)}</div>`) : ""; };

  Object.assign(ACT, {
    "pl-ps": (el, e, c) => planeProjectSettings(c.v),
    "pl-nav": (el, e, c) => { closeModal(); go(c.v); },
    "pl-ps-states": el => { const p = psProject(el); if (!p) return; if (el.checked) enableStates(p); else { p.states = null; saveProject(p); } psRefresh(); },
    "pl-ps-st-name": (el, e, c) => { const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); const v = el.value.trim(); if (!s) return; if (!v) { toast("A state needs a name."); psRefresh(); return; } s.name = v.slice(0, 40); psSave(p); },
    "pl-ps-st-color": (el, e, c) => { const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); if (s) { s.color = el.value; psSave(p); } },
    "pl-ps-st-default": (el, e, c) => { const p = psProject(el); (p.states || []).forEach(s => { s.isDefault = s.id === c.v; }); psSave(p); },
    "pl-ps-st-move": (el, e, c) => {
      const p = psProject(el); const s = p.states.find(x => x.id === c.v); if (!s) return;
      const list = P.sortStates(p.states).filter(x => x.group === s.group); const i = list.indexOf(s); const j = i + Number(el.dataset.k);
      if (j < 0 || j >= list.length) return; const o = list[j]; const tmp = s.seq; s.seq = o.seq; o.seq = tmp; if (s.seq === o.seq) s.seq += Number(el.dataset.k); psSave(p);
    },
    "pl-ps-st-del": (el, e, c) => {
      const p = psProject(el); const s = (p.states || []).find(x => x.id === c.v); if (!s) return;
      if (s.isDefault) { toast("Pick another default state before deleting this one."); return; }
      if (ui().confirm !== "st:" + s.id) { ui().confirm = "st:" + s.id; psRefresh(); renderBody(); return; }
      ui().confirm = null; const def = P.defaultState(p.states);
      p.states = p.states.filter(x => x.id !== s.id); saveProject(p);
      const moved = projectTasks(p.id).filter(t => t.state === s.id);
      moved.forEach(t => { t.state = null; logActivity(t, "state", s.name, def.name); setTaskState(t.id, def.id, true); });
      toast(`Deleted “${s.name}”.${moved.length ? ` Moved ${I7p(moved.length, "task")} to ${def.name}.` : ""}`); psRefresh();
    },
    "form:pl-ps-st-add": f => {
      const p = S.projects[f.pid.value]; const name = f.name.value.trim(); if (!p || !name) return;
      if ((p.states || []).some(s => s.name.toLowerCase() === name.toLowerCase())) { toast("A state with that name already exists."); return; }
      const g = f.group.value; const max = Math.max(0, ...p.states.filter(s => s.group === g).map(s => s.seq || 0));
      p.states.push({ id: newId(), name: name.slice(0, 40), group: g, color: P.groupInfo(g).color, seq: max + 1000, isDefault: false }); psSave(p);
    },
    "pl-ps-est-edit": el => { const p = psProject(el); const est = p.estimate; ui().estDraft[p.id] = est ? { type: est.type, values: est.values.join(", ") } : { type: "points", values: P.EST_TEMPLATES.points[0].values.join(", ") }; psRefresh(); renderBody(); },
    "pl-ps-est-cancel": el => { delete ui().estDraft[psProject(el).id]; psRefresh(); renderBody(); },
    "pl-ps-lb-color": (el, e, c) => { setSetting("tagColors", Object.assign({}, S.settings.tagColors || {}, { [c.v]: el.value })); psRefresh(); },
    "pl-ps-lb-del": (el, e, c) => { const p = psProject(el); if (!p) return; p.labels = projectLabelList(p).filter(x => x !== c.v); psSave(p); },
    "pl-ps-lb-used": el => { const p = psProject(el); if (!p) return; p.labels = [...new Set(projectLabelList(p).concat(projectTasks(p.id).flatMap(t => t.tags || [])))]; psSave(p); },
    "form:pl-ps-lb-add": f => { const p = S.projects[f.pid.value]; const v = f.name.value.trim(); if (!p || !v) return; addProjectLabel(p, ensureTag(v.replace(/\s+/g, "-"))); psSave(p); },
    "pl-ps-est-off": el => { const p = psProject(el); p.estimate = null; psSave(p); },
    "pl-ps-est-type": (el, e, c) => { const p = psProject(el); ui().estDraft[p.id] = { type: c.v, values: P.EST_TEMPLATES[c.v][0].values.join(", ") }; psRefresh(); renderBody(); },
    "pl-ps-est-tpl": (el, e, c) => { const p = psProject(el); const d = ui().estDraft[p.id]; const tp = P.EST_TEMPLATES[d.type].find(x => x.key === c.v); d.values = tp.values.join(", "); d.err = ""; psRefresh(); renderBody(); if (!tp.values.length) setTimeout(() => { const i = document.querySelector('.pl-est input[name="values"]'); if (i) i.focus(); }, 0); },
    "form:pl-ps-est": f => {
      const p = S.projects[f.pid.value]; const d = ui().estDraft[p.id]; d.values = f.values.value;
      const vals = d.values.split(",").map(x => x.trim()); if (vals.length > 1 && vals[vals.length - 1] === "") vals.pop();
      const errs = P.validateEstimate(d.type, vals);
      if (errs.length) { d.err = errs[0]; psRefresh(); renderBody(); return; }
      p.estimate = { type: d.type, values: P.normEstimate(d.type, vals) }; delete ui().estDraft[p.id]; saveProject(p);
      projectTasks(p.id).filter(t => t.points != null && !p.estimate.values.some(v => String(v) === String(t.points))).forEach(t => updateTask(t.id, { points: null }));
      toast("Estimates saved"); psRefresh();
    },
    "pl-ps-auto": el => { const p = psProject(el); p.automation = Object.assign({ archiveMonths: 0, closeMonths: 0 }, p.automation, { [el.dataset.k]: Number(el.value) }); psSave(p); },
  });

  /** A stacked bar of the tasks by state group (or done / not done when none has a Plane state). */
  function progressBar(tasks) {
    const pr = progressInfo(tasks); const n = tasks.length;
    if (!n) return html`<div class="pl-bar" aria-label="No tasks"></div>`;
    const useStates = tasks.some(t => planeStateOf(t));
    const segs = useStates ? P.GROUPS.filter(g => g.key !== "backlog").map(g => ({ label: g.label, n: pr.byGroup[g.key], color: g.color })).concat([{ label: "Backlog", n: pr.byGroup.backlog, color: P.groupInfo("backlog").color }])
      : [{ label: "Done", n: pr.done, color: "var(--ok)" }];
    return html`<div class="pl-bar" role="img" aria-label="${pr.done} of ${pr.total} done">${segs.filter(s => s.n).map(s => html`<i style="width:${(s.n / n * 100).toFixed(1)}%;background:${s.color}" title="${s.label}: ${s.n}"></i>`)}</div>`;
  }
  /** "x of y done" for a set of tasks, plus points when they carry estimates. */
  function progressText(tasks) {
    const pr = progressInfo(tasks);
    return `${pr.done} of ${pr.total} done${pr.points ? ` · ${fmtNum(pr.pointsDone)} of ${fmtNum(pr.points)} points done` : ""}`;
  }
  const fmtNum = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
  /** The legend under a progress bar: one chip per state group with its count. */
  function groupLegend(tasks) {
    const pr = progressInfo(tasks);
    return html`<div class="pl-legend">${P.GROUPS.map(g => html`<span><i class="pl-dot" style="background:${g.color}"></i>${g.label} <b class="mono">${pr.byGroup[g.key]}</b></span>`)}</div>`;
  }

  /** One cycle's card in the Cycles list. */
  function cycleCard(c) {
    const ts = cycleTasks(c); const T = today(); const s = P.cycleStatus(c, T);
    return html`<div class="card pl-card" data-act="nav" data-route="cycle-${c.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${c.name}</b><span class="chip pl-st-${s}">${P.cycleStatusLabel(c, T)}</span>${raw((P.statusBadge || (() => ""))(c))}</div>
      <div class="pl-small muted">${range(c.start, c.end)} · ${scopeName(c)}${c.archivedAt ? " · archived" : ""}</div>${progressBar(ts)}<div class="pl-small">${progressText(ts)}</div></div>`;
  }
  /* Cycles on a schedule (docs/benchmarks/GAPS-INDUSTRY.md row T3): with S.settings.cycleAuto = {on, weeks, dow, ahead, gap} the
     workspace keeps `ahead` upcoming cycles, each `weeks` long, starting on weekday `dow` (0 = Sunday), `gap` free days after
     the one before. Only workspace cycles (no project) are made, after the last dated one, so nothing overlaps; made cycles are
     ordinary cycles (marked auto: true) that can be renamed, moved or deleted. Runs when this file loads, with the daily sweep
     and when the settings change. Test: test/industry-gaps.smoke.js IG-03. */
  const AUTO_DEF = { on: false, weeks: 2, dow: 1, ahead: 2, gap: 0 };
  const autoCfg = () => Object.assign({}, AUTO_DEF, S.settings.cycleAuto || {});
  /** The cycles to add so that `cfg.ahead` upcoming workspace cycles exist. Pure. @param {object[]} list every cycle @param {object} cfg @param {string} T today, YYYY-MM-DD @returns {object[]} */
  function autoPlan(list, cfg, T) {
    const add = n => (s => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); });
    const mine = list.filter(c => !c.projectId && c.start && c.end); const out = [];
    const weeks = Math.min(8, Math.max(1, +cfg.weeks || 2)), ahead = Math.min(6, Math.max(1, +cfg.ahead || 1)), gap = Math.min(28, Math.max(0, +cfg.gap || 0));
    let last = mine.map(c => c.end).sort().pop() || null; let upcoming = mine.filter(c => c.start > T).length; let n = list.filter(c => !c.projectId).length;
    while (upcoming < ahead && out.length < 8) {
      let start = last && last >= T ? add(1 + gap)(last) : T;
      for (let i = 0; i < 7 && parseYmd(start).getDay() !== (+cfg.dow || 0) % 7; i++) start = add(1)(start);
      const end = add(weeks * 7 - 1)(start); let name;
      do { name = LX("plx.autoName", "Cycle {n}", { n: ++n }); } while (list.concat(out).some(c => c.name === name));
      out.push({ id: newId(), name, description: "", start, end, projectId: null, auto: true }); last = end; if (start > T) upcoming++;
    }
    return out;
  }
  P._autoPlan = autoPlan;
  /** Make the scheduled cycles that are due (nothing while the switch is off). */
  function autoCycles() {
    const cfg = autoCfg(); if (!cfg.on) return;
    const add = autoPlan(cycles(), cfg, today()); if (!add.length) return;
    add.forEach(c => cycles().push(c)); saveSettings(); if (S.route === "cycles") renderBody();
  }
  SWEEP_HOOKS.push(autoCycles); setTimeout(autoCycles, 0);
  /** The schedule controls at the top of the Cycles page. */
  function autoHTML() {
    const c = autoCfg(); const sel = (k, opts) => html`<select class="ctl sm" data-act-change="pl-auto" data-k="${k}" aria-label="${opts.label}">${opts.list.map(([v, l]) => html`<option value="${v}" ${String(c[k]) === String(v) ? "selected" : ""}>${l}</option>`)}</select>`;
    const wd = i => new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday: "long" }); // 7 January 2024 was a Sunday
    return html`<label class="switch pl-auto"><input type="checkbox" data-act-change="pl-auto" data-k="on" ${c.on ? "checked" : ""}><span>${LX("plx.autoOn", "Create cycles on a schedule")}<span class="sub">${LX("plx.autoSub", "Keeps upcoming workspace cycles ready, one after the other.")}</span></span></label>${c.on ? html`<div class="pl-auto-row">
      <label>${LX("plx.autoWeeks", "Length (weeks)")} ${sel("weeks", { label: LX("plx.autoWeeks", "Length (weeks)"), list: [1, 2, 3, 4, 6].map(n => [n, n]) })}</label>
      <label>${LX("plx.autoDow", "Starts on")} ${sel("dow", { label: LX("plx.autoDow", "Starts on"), list: [1, 2, 3, 4, 5, 6, 0].map(i => [i, wd(i)]) })}</label>
      <label>${LX("plx.autoAhead", "Upcoming cycles kept")} ${sel("ahead", { label: LX("plx.autoAhead", "Upcoming cycles kept"), list: [1, 2, 3, 4].map(n => [n, n]) })}</label>
      <label>${LX("plx.autoGap", "Free days between cycles")} ${sel("gap", { label: LX("plx.autoGap", "Free days between cycles"), list: [0, 1, 2, 3, 7, 14].map(n => [n, n]) })}</label></div>` : ""}`;
  }
  /* Velocity (docs/benchmarks/GAPS-INDUSTRY.md row T2): what the finished cycles of one scope completed, oldest first, with the
     average of the last three. Counts estimate points when any of those cycles completed some, else tasks. A finished cycle's
     numbers come from its frozen snapshot (plane.js freezeSnapshots), else from its tasks now. Test: test/industry-gaps.smoke.js IG-01. */
  /** @param {object[]} done finished cycles of one scope @returns {{rows: {id: string, name: string, v: number}[], points: boolean, avg: number, of: number}} */
  function velocity(done) {
    const snaps = done.slice().sort((a, b) => (a.end || "").localeCompare(b.end || "")).slice(-8).map(c => ({ c, s: c.snapshot || snapshotOf(c) }));
    const points = snaps.some(x => x.s.pointsDone > 0);
    const rows = snaps.map(x => ({ id: x.c.id, name: x.c.name, v: (points ? x.s.pointsDone : x.s.done) || 0 }));
    const last = rows.slice(-3); const avg = last.length ? Math.round(last.reduce((n, r) => n + r.v, 0) / last.length * 10) / 10 : 0;
    return { rows, points, avg, of: last.length };
  }
  P._velocity = velocity;
  /** The Velocity cards of the Cycles page: one per scope with at least two finished cycles. */
  function velocityHTML(done) {
    const by = new Map(); done.forEach(c => { const k = c.projectId || ""; if (!by.has(k)) by.set(k, []); by.get(k).push(c); });
    return [...by.values()].filter(l => l.length > 1).map(l => {
      const v = velocity(l); const max = Math.max(1, ...v.rows.map(r => r.v)); const unit = v.points ? LX("plx.velPts", "Points completed per cycle") : LX("plx.velItems", "Tasks completed per cycle");
      return html`<div class="card pl-vel" data-pl-vel="${l[0].projectId || ""}"><div class="pl-card-h"><b>${LX("plx.vel", "Velocity")} · ${scopeName(l[0])}</b><span class="pl-small muted">${unit}</span></div>
        <div class="pl-vel-bars">${v.rows.map(r => html`<a class="pl-vel-b" href="#cycle-${r.id}" data-act="nav" data-route="cycle-${r.id}" title="${r.name}: ${r.v}"><span>${r.v}</span><i style="height:${Math.round(r.v / max * 100)}%"></i><small>${r.name}</small></a>`)}</div>
        <div class="pl-small pl-vel-avg">${LX("plx.velAvg", "Average of the last {n}: {v}", { n: v.of, v: v.avg })}</div></div>`;
    }).join("");
  }
  BODY["pl-cycles"] = () => {
    const T = today(); const featOn = c => !c.projectId || !P.featureOn || P.featureOn(c.projectId, "cycles"); // Cycles switched off in a project: its cycles are hidden here too
    const live = cycles().filter(c => !c.archivedAt && featOn(c)); const arch = cycles().filter(c => c.archivedAt && featOn(c));
    let h = "" + html`<label class="switch pl-roll"><input type="checkbox" data-act-change="pl-rollover" ${S.settings.cycleAutoRollover ? "checked" : ""}><span>${I7s("Move unfinished tasks to the next cycle automatically")}<span class="sub">${I7s("When a cycle ends, its open tasks go to the next upcoming cycle in the same scope.")}</span></span></label>`;
    h += autoHTML();
    if (!cycles().length) return h + emptyHTML("cycle", "No cycles yet", "Create a cycle to time-box a week or two of work, then add tasks to it from their details panel or the cycle page.");
    [["current", "Current"], ["upcoming", "Upcoming"], ["draft", I7s("Drafts")], ["completed", "Completed"]].forEach(([k, l]) => {
      const list = live.filter(c => P.cycleStatus(c, T) === k).sort((a, b) => (a.start || "").localeCompare(b.start || "") * (k === "completed" ? -1 : 1));
      if (list.length) h += html`<div class="group"><div class="group-h">${l}<span class="n">${list.length}</span></div>${k === "completed" ? raw(velocityHTML(list)) : ""}<div class="pl-cards">${list.map(cycleCard)}</div></div>`;
    });
    if (arch.length) { const open = S.ui.expanded["pl-carch"] === true; h += html`<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-carch" data-default="closed" aria-label="${I7s("Toggle archived cycles")}">${raw(ic("arrowr"))}</button>Archived<span class="n">${arch.length}</span></div>${open ? html`<div class="pl-cards">${arch.map(cycleCard)}</div>` : ""}</div>`; }
    return h;
  };

  /** The burndown chart of a cycle as inline SVG. */
  function burndownSVG(b, unit) {
    const W = 640, H = 240, L = 44, R = 14, Tp = 14, B = 36; const n = b.days.length; const ticks = P.axisTicks(b.scope); const max = ticks[ticks.length - 1];
    const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); const y = v => Tp + (1 - v / max) * (H - Tp - B);
    const xl = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
    const pts = arr => arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return html`<div class="pl-chart-scroll"><svg class="pl-chart" viewBox="0 0 ${W} ${H}" style="max-width:${W + 80}px" role="img" aria-label="Burndown chart: remaining ${unit} per day">
      ${ticks.map(v => html`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pl-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`)}
      ${xl.map(i => html`<text x="${x(i)}" y="${H - B + 16}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" class="pl-ax">${sd(b.days[i])}</text>`)}
      <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="pl-ax">Day</text>
      <text x="12" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax" transform="rotate(-90 12 ${(Tp + H - B) / 2})">Remaining ${unit}</text>
      <polyline points="${pts(b.ideal)}" class="pl-ideal"/>${b.scopeLine ? html`<polyline points="${pts(b.scopeLine)}" class="pl-scope"/>` : ""}
      ${b.actual.length ? html`<polyline points="${pts(b.actual)}" class="pl-actual"/>${b.actual.map((v, i) => html`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" class="pl-pt"><title>${sd(b.days[i])}: ${fmtNum(v)} ${unit} remaining (ideal ${fmtNum(b.ideal[i])})</title></circle>`)}` : ""}
    </svg></div><div class="pl-legend"><span><i class="pl-line pl-line-ideal"></i>${I7s("Ideal")}</span><span><i class="pl-line"></i>${I7s("Actual remaining")}</span>${b.scopeLine ? html`<span><i class="pl-line pl-line-scope"></i>${LX("plx.rep.scopeLine", "Scope")}</span>` : ""}</div>`;
  }
  /* Scope changes (docs/benchmarks/GAPS-INDUSTRY.md row T5). A task joined a cycle on the day of its last history entry that
     moved it there (task.activity, field cycleId), else on the day it was made; it was added late when that day is after the
     cycle's first day and no later than its last. The burndown then counts a late task from its day on and draws the scope
     as a third line; the Scope card under it says how the cycle changed. Test: test/industry-gaps.smoke.js IG-05. */
  const dayOfMs = ms => ymd(new Date(ms || 0));
  const joinedDay = (t, c) => { const e = (t.activity || []).filter(a => a.field === "cycleId" && a.to === c.id).pop(); return dayOfMs(e ? e.at : t.createdAt); };
  const addedLate = (t, c) => { const d = joinedDay(t, c); return d > c.start && d <= c.end; };
  /** P.burndown, with late tasks counted from the day they joined: actual and ideal follow, scopeLine is the scope per day
   *  (only set when a task joined late). @returns {object|null} */
  function scopeBurn(ts, c, mode, T) {
    const b = P.burndown(ts, c, mode, T); if (!b || !ts.some(t => addedLate(t, c))) return b;
    const w = t => (mode === "points" ? P.pointsOf(t) : 1), from = new Map(ts.map(t => [t, addedLate(t, c) ? joinedDay(t, c) : c.start]));
    const past = b.days.filter(d => d <= T); if (!past.length) return b;
    b.scopeLine = past.map(d => ts.reduce((s, t) => s + (from.get(t) <= d ? w(t) : 0), 0));
    const n = b.days.length; b.ideal = b.days.map((d, i) => (n === 1 ? 0 : +(b.scopeLine[0] * (1 - i / (n - 1))).toFixed(2)));
    b.actual = past.map((d, i) => b.scopeLine[i] - ts.reduce((s, t) => { const cd = P.closedDay(t); return s + (cd && cd <= d && from.get(t) <= d ? w(t) : 0); }, 0));
    return b;
  }
  /** How a dated cycle changed: tasks planned at the start, added late, removed while it ran, completed, still open, and
   *  carried over (moved out after its last day). ts are the cycle's tasks now. */
  function cycleReport(c, ts) {
    const mine = ts.filter(t => !t.deletedAt && !t.cancelled); let removed = 0; const carried = [];
    all().forEach(t => { if (t.cycleId === c.id) return; const e = (t.activity || []).filter(a => a.field === "cycleId" && a.from === c.id).pop(); if (!e) return; const d = dayOfMs(e.at); if (d > c.end) carried.push(t); else if (d >= c.start) removed++; });
    const every = mine.concat(carried), added = every.filter(t => addedLate(t, c)).length, done = mine.filter(t => planeGroupOf(t) === "completed").length;
    return { planned: every.length - added, added, removed, done, open: mine.length - done, carried: carried.length };
  }
  P._cycleReport = cycleReport; P._scopeBurn = scopeBurn;
  /** The Scope card of a cycle page; nothing unless the cycle's scope changed. */
  function reportHTML(c, ts) {
    if (!c.start || !c.end) return ""; const r = cycleReport(c, ts); if (!r.added && !r.removed && !r.carried) return "";
    const chip = (k, en, n) => html`<span class="chip" data-rep="${k}">${LX("plx.rep." + k, en)}: <b>${n}</b></span>`;
    return html`<div class="card pl-sec pl-rep"><div class="section-t">${LX("plx.rep.title", "Scope")}</div><div class="hstack pl-wrap">${chip("planned", "Planned at the start", r.planned)}${chip("added", "Added later", r.added)}${chip("removed", "Removed", r.removed)}${chip("done", "Completed", r.done)}${chip("open", "Open", r.open)}${r.carried ? chip("carried", "Carried over", r.carried) : ""}</div></div>`;
  }
  /* Capacity hint (docs/benchmarks/GAPS-INDUSTRY.md row T16): on a current or upcoming cycle, what is planned beside what the
     finished cycles of the same scope completed on average (the last three, as the Velocity card counts them: points when
     they have any, else tasks). Marked over when the plan is more than a tenth above that. Test: test/industry-gaps.smoke.js IG-08. */
  /** @returns {{planned: number, avg: number, of: number, points: boolean, over: boolean}|null} null without a finished cycle to go by */
  function capacity(c, ts) {
    const past = cycles().filter(o => o.id !== c.id && (o.projectId || "") === (c.projectId || "") && P.cycleStatus(o, today()) === "completed");
    const v = velocity(past); if (!v.of || !v.avg) return null;
    const mine = ts.filter(t => !t.deletedAt && !t.cancelled), planned = v.points ? mine.reduce((n, t) => n + P.pointsOf(t), 0) : mine.length;
    return { planned, avg: v.avg, of: v.of, points: v.points, over: planned > v.avg * 1.1 };
  }
  P._capacity = capacity;
  /** The hint as a line of the Progress card; empty for a finished or draft cycle and when there is nothing to go by. */
  const capacityHTML = (c, ts, s) => { const k = s === "current" || s === "upcoming" ? capacity(c, ts) : null; return k ? html`<p class="pl-small pl-cap ${k.over ? "over" : "muted"}" data-cap="${k.over ? "over" : "ok"}">${k.points ? LX("plx.capPts", "Planned: {planned} points. Recent cycles completed {avg} on average.", k) : LX("plx.capItems", "Planned: {planned} tasks. Recent cycles completed {avg} on average.", k)}${k.over ? " " + LX("plx.capOver", "That is more than usual.") : ""}</p>` : ""; };
  BODY["pl-cycle"] = m => {
    const c = cycleById(m.cid); if (!c) return "";
    const T = today(); const s = P.cycleStatus(c, T); const ts = cycleTasks(c); const u = ui();
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    if (s === "completed" && !c.snapshot) setTimeout(freezeSnapshots, 0);
    let h = "" + html`<div class="hstack pl-wrap pl-toolbar">${s === "completed" && !c.archivedAt ? html`<button class="btn sm" data-act="pl-cycle-archive" data-v="${c.id}">${raw(ic("archive"))}Archive</button>` : ""}${c.archivedAt ? html`<button class="btn sm" data-act="pl-cycle-unarchive" data-v="${c.id}">${I7s("Restore from archive")}</button>` : ""}<button class="btn sm ${u.confirm === "cdel:" + c.id ? "danger" : ""}" data-act="pl-cycle-del" data-v="${c.id}">${raw(ic("trash"))}${u.confirm === "cdel:" + c.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (c.description) h += html`<p class="pl-desc">${c.description}</p>`;
    h += html`<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${progressText(ts)}</div>${groupLegend(ts)}`;
    h += capacityHTML(c, ts, s);
    if (c.snapshot) h += html`<p class="pl-small muted">Frozen when the cycle ended: ${c.snapshot.done} of ${c.snapshot.total - (c.snapshot.cancelled || 0)} done${c.snapshot.points ? `, ${fmtNum(c.snapshot.pointsDone)} of ${fmtNum(c.snapshot.points)} points` : ""}.</p>`;
    if (s === "completed" && open.length) {
      const targets = cycles().filter(o => o.id !== c.id && !o.archivedAt && ["upcoming", "current"].includes(P.cycleStatus(o, T)));
      h += u.transfer === c.id ? html`<div class="hstack pl-wrap">${targets.length ? html`<select class="ctl sm" id="pl-transfer-to" aria-label="${I7s("Move to cycle")}">${targets.map(o => html`<option value="${o.id}">${o.name} · ${P.cycleStatusLabel(o, T)}</option>`)}</select><button class="btn sm primary" data-act="pl-transfer-go" data-v="${c.id}">Move ${I7p(open.length, "task")}</button>` : html`<span class="muted">${I7s("Create an upcoming cycle first, then transfer the tasks.")}</span>`}<button class="btn sm" data-act="pl-transfer" data-v="">Cancel</button></div>`
        : html`<button class="btn sm" data-act="pl-transfer" data-v="${c.id}">${raw(ic("next"))}Transfer ${I7p(open.length, "incomplete task")}</button>`;
    }
    h += html`</div>`;
    const hasPts = ts.some(t => P.pointsOf(t));
    const mode = hasPts && u.burn === "points" ? "points" : "count";
    const b = scopeBurn(ts, c, mode, T);
    h += html`<div class="card pl-sec"><div class="pl-card-h"><div class="section-t">${I7s("Burndown")}</div>${hasPts ? html`<span class="seg sm"><button class="${mode === "count" ? "on" : ""}" data-act="pl-burn" data-v="count">Tasks</button><button class="${mode === "points" ? "on" : ""}" data-act="pl-burn" data-v="points">${I7s("Points")}</button></span>` : ""}</div>${b ? (b.scope ? burndownSVG(b, mode === "points" ? "points" : "tasks") : html`<p class="muted">${I7s("Add tasks to this cycle to see its burndown.")}</p>`) : html`<p class="muted">${I7s("Set start and end dates to see a burndown.")}</p>`}</div>${reportHTML(c, ts)}`;
    const tags = {}; ts.forEach(t => (t.tags || []).forEach(g => { const e = tags[g] = tags[g] || { n: 0, d: 0 }; e.n++; if (planeGroupOf(t) === "completed") e.d++; }));
    const tk = Object.keys(tags).sort((a, b2) => tags[b2].n - tags[a].n);
    if (tk.length) h += html`<div class="card pl-sec"><div class="section-t">By tag</div>${tk.map(g => html`<div class="pl-tagrow"><span class="m-label" style="color:${tagInk(g)}">#${g}</span><div class="pl-bar"><i style="width:${(tags[g].d / tags[g].n * 100).toFixed(1)}%;background:var(--ok)"></i></div><span class="mono pl-small">${tags[g].d}/${tags[g].n}</span></div>`)}</div>`;
    h += (P.updatesHTML || (() => ""))("cycle", c); // js/plane/required-and-updates.js: status updates (on track, at risk, off track) with a feed
    if (P.pageViews) return h + P.pageViews("cycle", c, ts); // views.js: every layout and filter, analytics by assignee, label and state
    h += groupHTML("Tasks", open, { always: true, emptyText: "No open tasks in this cycle. Add one above, or pick this cycle in a task's details." }) + doneToggle("pl-cycle-" + c.id, done);
    const hi = open.filter(t => (t.priority || 0) >= 3);
    h += groupHTML("High priority", hi, { key: "pl-chi-" + c.id });
    return h;
  };
  /** The new / edit cycle dialog (name, description, dates, scope); c is null for a new cycle. */
  function cycleModal(c) {
    const T = today();
    openModal(String(html`<h2>${c ? I7s("Edit cycle") : I7s("New cycle")}</h2><p class="sub">${I7s("Leave both dates empty to save it as a draft.")}</p><form data-form="pl-cycle" class="stack"><input type="hidden" name="id" value="${c ? c.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${c ? c.name : ""}" placeholder="${I7s("e.g. Sprint 12")}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${c ? c.description || "" : ""}</textarea></label>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${c ? c.start || "" : T}"></label><label>End date<input type="date" class="ctl" name="end" value="${c ? c.end || "" : addDays(T, 13)}"></label></div>
      <label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "cycles") || (c && c.projectId === p.id)).map(p => html`<option value="${p.id}" ${c && c.projectId === p.id ? "selected" : ""}>${p.name}</option>`)}</select></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${c ? I7s("Save cycle") : I7s("Create cycle")}</button></div></form>`));
  }
  /** The start date of a new cycle: the first day after the global cycles that have not ended. */
  function freshDefaults(T) { // next free two-week slot in the global scope
    let start = T; const g = cycles().filter(c => !c.projectId && c.end && c.end >= T);
    g.forEach(c => { if (c.end >= start) start = addDays(c.end, 1); });
    return start;
  }
  Object.assign(ACT, {
    "pl-cycle-new": () => { cycleModal(null); const s = freshDefaults(today()); const f = document.querySelector('[data-form="pl-cycle"]'); if (f) { f.start.value = s; f.end.value = addDays(s, 13); } },
    "pl-cycle-edit": (el, e, c) => cycleModal(cycleById(c.v)),
    "form:pl-cycle": f => {
      const old = cycleById(f.id.value);
      const o = { id: f.id.value || newId(), name: f.name.value.trim(), description: f.description.value.trim(), start: f.start.value || null, end: f.end.value || null, projectId: f.projectId.value || null };
      const err = P.validateCycle(o, cycles());
      if (err) { const el = document.getElementById("pl-err"); if (el) el.textContent = err; return; }
      if (old) { Object.assign(old, o); if (P.cycleStatus(old, today()) !== "completed") old.snapshot = null; } else S.settings.cycles = cycles().concat([Object.assign(o, { archivedAt: null, snapshot: null, createdAt: Date.now() })]);
      saveSettings(); closeModal(); invalidateHeader();
      if (!old) { toast(I7("t.Createdcycle", "Created cycle “{name}”", { name: o.name })); go("cycle-" + o.id); } else render();
    },
    "pl-cycle-archive": (el, e, c) => { const cy = cycleById(c.v); if (!cy || P.cycleStatus(cy, today()) !== "completed") { toast("Only completed cycles can be archived."); return; } if (!cy.snapshot) cy.snapshot = snapshotOf(cy); cy.archivedAt = Date.now(); saveSettings(); toast(I7("t.Archived", "Archived “{name}”", { name: cy.name })); },
    "pl-cycle-unarchive": (el, e, c) => { const cy = cycleById(c.v); if (cy) { cy.archivedAt = null; saveSettings(); } },
    "pl-cycle-del": (el, e, c) => {
      const cy = cycleById(c.v); if (!cy) return;
      if (ui().confirm !== "cdel:" + cy.id) { ui().confirm = "cdel:" + cy.id; renderBody(); return; }
      ui().confirm = null; S.settings.cycles = cycles().filter(x => x.id !== cy.id);
      all().filter(t => t.cycleId === cy.id).forEach(t => { t.cycleId = null; saveTask(t); });
      saveSettings(); toast(I7("t.DeletedcycleItstaskswerekept", "Deleted cycle “{name}”. Its tasks were kept.", { name: cy.name })); go("cycles");
    },
    "pl-transfer": (el, e, c) => { ui().transfer = c.v || null; renderBody(); },
    "pl-transfer-go": (el, e, c) => {
      const to = cycleById((document.getElementById("pl-transfer-to") || {}).value); const from = cycleById(c.v); if (!to || !from) return;
      const ids = cycleTasks(from).filter(t => !isDoneStatus(t)).map(t => t.id);
      ids.forEach(id => updateTask(id, { cycleId: to.id })); ui().transfer = null;
      toast(`Moved ${I7p(ids.length, "task")} to “${to.name}”`, () => ids.forEach(id => updateTask(id, { cycleId: from.id })));
    },
    "pl-burn": (el, e, c) => { ui().burn = c.v; renderBody(); },
    "pl-auto": el => { const c = autoCfg(); c[el.dataset.k] = el.type === "checkbox" ? el.checked : +el.value; setSetting("cycleAuto", c); autoCycles(); renderBody(); },
    "pl-rollover": el => { setSetting("cycleAutoRollover", el.checked); if (el.checked) sweepCycles(); },
  });

  const moduleTasks = m => all().filter(t => (t.modules || []).includes(m.id));

  /** A module's status as a coloured chip. */
  const modStatusChip = m => { const si = P.moduleStatusInfo(m.status); return html`<span class="chip pl-mchip" style="--mc:${si.color}"><i class="pl-dot" style="background:${si.color}"></i>${si.label}</span>`; };
  BODY["pl-modules"] = () => {
    const u = ui(); const who = u.modPerson ? String(u.modPerson).toLowerCase() : ""; const mine = m => (!m.projectId || !P.featureOn || P.featureOn(m.projectId, "modules")) && (!who || String(m.lead || "").toLowerCase() === who || (m.members || []).some(n => n.toLowerCase() === who)); // a project with Modules switched off hides its modules here too
    const live = modules().filter(m => !m.archivedAt && mine(m)); const arch = modules().filter(m => m.archivedAt && mine(m));
    const ppl = [...new Set(modules().flatMap(m => [m.lead].concat(m.members || [])).filter(Boolean))].sort();
    let h = "" + html`<div class="filters"><span class="seg sm"><button class="${u.modView === "list" ? "on" : ""}" data-act="pl-mod-view" data-v="list">${raw(ic("list", "i mini"))} ${I7s("List")}</button><button class="${u.modView === "gallery" ? "on" : ""}" data-act="pl-mod-view" data-v="gallery">${raw(ic("area", "i mini"))} ${I7s("Gallery")}</button></span>${ppl.length ? html`<label class="lbl">${LX("plx.leadOrMember", "Lead or member")} <select class="ctl sm" data-act-change="pl-mod-person"><option value="">${LX("plx.anyone", "Anyone")}</option>${ppl.map(n => html`<option value="${n}" ${u.modPerson === n ? "selected" : ""}>${n}</option>`)}</select></label>` : ""}</div>`;
    if (!modules().length) return h + emptyHTML("module", "No modules yet", "Create a module for a feature or deliverable, then add tasks to it. A task can belong to several modules.");
    const order = P.MODULE_STATUSES.map(x => x[0]);
    const sorted = list => list.slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
    const item = m => { const ts = moduleTasks(m); return u.modView === "gallery"
      ? html`<div class="card pl-card" data-act="nav" data-route="module-${m.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${m.name}</b>${modStatusChip(m)}</div>${m.description ? html`<p class="pl-small muted pl-clamp">${m.description}</p>` : ""}<div class="pl-small muted">${range(m.start, m.target)} · ${scopeName(m)}${m.lead ? html` · ${LX("plx.lead", "Lead")}: ${m.lead}` : ""}</div>${progressBar(ts)}<div class="pl-small">${progressText(ts)}</div></div>`
      : html`<div class="row pl-mrow" data-act="nav" data-route="module-${m.id}"><div class="row-main"><div class="row-title">${m.name}</div><div class="row-meta">${modStatusChip(m)}<span>${range(m.start, m.target)}</span><span>${scopeName(m)}</span>${m.lead ? html`<span class="pl-lead">${raw(P.personChip ? P.personChip(m.lead) : esc(m.lead))}</span>` : ""}<span>${progressText(ts)}</span></div></div><div class="pl-mbar">${progressBar(ts)}</div></div>`; };
    const wrap = list => u.modView === "gallery" ? html`<div class="pl-cards">${list.map(item)}</div>` : html`<div class="list">${list.map(item)}</div>`;
    h += wrap(sorted(live));
    if (arch.length) { const open = S.ui.expanded["pl-march"] === true; h += html`<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-march" data-default="closed" aria-label="${I7s("Toggle archived modules")}">${raw(ic("arrowr"))}</button>Archived<span class="n">${arch.length}</span></div>${open ? wrap(sorted(arch)) : ""}</div>`; }
    return h;
  };
  BODY["pl-module"] = mt => {
    const m = moduleById(mt.mid); if (!m) return ""; const u = ui(); const ts = moduleTasks(m);
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    let h = "" + html`<div class="hstack pl-wrap pl-toolbar"><label class="lbl">Status <select class="ctl sm" data-act-change="pl-mod-status" data-v="${m.id}">${P.MODULE_STATUSES.map(([k, l]) => html`<option value="${k}" ${m.status === k ? "selected" : ""}>${l}</option>`)}</select></label>
      ${m.archivedAt ? html`<button class="btn sm" data-act="pl-mod-unarchive" data-v="${m.id}">${I7s("Restore from archive")}</button>` : P.canArchiveModule(m) ? html`<button class="btn sm" data-act="pl-mod-archive" data-v="${m.id}">${raw(ic("archive"))}Archive</button>` : ""}
      <button class="btn sm ${u.confirm === "mdel:" + m.id ? "danger" : ""}" data-act="pl-mod-delete" data-v="${m.id}">${raw(ic("trash"))}${u.confirm === "mdel:" + m.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (m.description) h += html`<p class="pl-desc">${m.description}</p>`;
    if ((m.links || []).length) h += html`<div class="hstack pl-wrap">${m.links.map(l => html`<a class="chip" ${linkHref(l.url) ? html`href="${linkHref(l.url)}"` : ""} target="_blank" rel="noopener">${raw(ic("link", "i mini"))}${l.title || l.url}</a>`)}</div>`;
    h += html`<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${progressText(ts)}</div>${groupLegend(ts)}</div>`;
    if (m.lead || (m.members || []).length) h += html`<div class="hstack pl-wrap pl-people">${m.lead ? html`<span class="chip">${LX("plx.lead", "Lead")}: ${raw(P.personChip ? P.personChip(m.lead) : esc(m.lead))}</span>` : ""}${(m.members || []).length ? html`<span class="chip">${LX("plx.members", "Members")}: ${raw(m.members.map(n => (P.personChip ? P.personChip(n) : esc(n))).join(" "))}</span>` : ""}</div>`;
    if (P.pageViews) return h + P.pageViews("module", m, ts);
    h += groupHTML("Tasks", open, { always: true, emptyText: "No open tasks in this module. Add one above, or add this module from a task's details." }) + doneToggle("pl-mod-" + m.id, done);
    return h;
  };
  /** The new / edit module dialog; m is null for a new module. */
  function moduleModal(m) {
    openModal(String(html`<h2>${m ? I7s("Edit module") : I7s("New module")}</h2><p class="sub">${I7s("A module groups the tasks for one feature or deliverable.")}</p><form data-form="pl-mod" class="stack"><input type="hidden" name="id" value="${m ? m.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${m ? m.name : ""}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${m ? m.description || "" : ""}</textarea></label>
      <div class="pl-2col"><label>Status<select class="ctl" name="status">${P.MODULE_STATUSES.map(([k, l]) => html`<option value="${k}" ${(m ? m.status : "planned") === k ? "selected" : ""}>${l}</option>`)}</select></label><label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "modules") || (m && m.projectId === p.id)).map(p => html`<option value="${p.id}" ${m && m.projectId === p.id ? "selected" : ""}>${p.name}</option>`)}</select></label></div>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${m ? m.start || "" : ""}"></label><label>${I7s("Target date")}<input type="date" class="ctl" name="target" value="${m ? m.target || "" : ""}"></label></div>
      <div class="pl-2col"><label>${LX("plx.lead", "Lead")}<input class="ctl" name="lead" list="pl-people" value="${m ? m.lead || "" : ""}" placeholder="${LX("plx.personName", "A person's name")}"></label><label>${LX("plx.members", "Members")}<input class="ctl" name="members" list="pl-people" value="${m ? (m.members || []).join(", ") : ""}" placeholder="${LX("plx.namesComma", "Names, separated by commas")}"></label></div><datalist id="pl-people">${(S.settings.people || []).map(p => html`<option value="${p.name}">`)}</datalist>
      <label>${I7s("Links, one per line")}<textarea class="ctl" name="links" rows="2" placeholder="${I7s("Spec | https://example.com/spec")}">${m ? (m.links || []).map(l => l.title && l.title !== l.url ? `${l.title} | ${l.url}` : l.url).join("\n") : ""}</textarea></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${m ? I7s("Save module") : I7s("Create module")}</button></div></form>`));
  }
  Object.assign(ACT, {
    "pl-mod-new": () => moduleModal(null),
    "pl-mod-edit": (el, e, c) => moduleModal(moduleById(c.v)),
    "pl-mod-view": (el, e, c) => { ui().modView = c.v; renderBody(); },
    "pl-mod-person": el => { ui().modPerson = el.value || null; renderBody(); },
    "form:pl-mod": f => {
      const old = moduleById(f.id.value);
      const links = f.links.value.split(/\n/).map(x => x.trim()).filter(Boolean).map(x => { const [a, b] = x.includes("|") ? x.split("|").map(s => s.trim()) : [x, x]; return { title: a, url: b || a }; });
      const o = { id: f.id.value || newId(), name: f.name.value.trim(), description: f.description.value.trim(), status: f.status.value, start: f.start.value || null, target: f.target.value || null, projectId: f.projectId.value || null, links, lead: f.lead.value.trim() || null, members: [...new Set(f.members.value.split(",").map(x => x.trim()).filter(Boolean))] };
      if (o.lead) ensurePerson(o.lead); o.members.forEach(n => ensurePerson(n));
      const err = P.validateModule(o); if (err) { document.getElementById("pl-err").textContent = err; return; }
      if (old) Object.assign(old, o); else S.settings.modules = modules().concat([Object.assign(o, { archivedAt: null, createdAt: Date.now() })]);
      saveSettings(); closeModal(); invalidateHeader();
      if (!old) { toast(I7("t.Createdmodule", "Created module “{name}”", { name: o.name })); go("module-" + o.id); } else render();
    },
    "pl-mod-status": (el, e, c) => { const m = moduleById(c.v); if (!m) return; m.status = el.value; if (m.archivedAt && !P.canArchiveModule(m)) m.archivedAt = null; saveSettings(); invalidateHeader(); },
    "pl-mod-archive": (el, e, c) => { const m = moduleById(c.v); if (!m || !P.canArchiveModule(m)) { toast("Only completed or cancelled modules can be archived."); return; } m.archivedAt = Date.now(); saveSettings(); toast(I7("t.Archived", "Archived “{name}”", { name: m.name })); },
    "pl-mod-unarchive": (el, e, c) => { const m = moduleById(c.v); if (m) { m.archivedAt = null; saveSettings(); } },
    "pl-mod-delete": (el, e, c) => {
      const m = moduleById(c.v); if (!m) return;
      if (ui().confirm !== "mdel:" + m.id) { ui().confirm = "mdel:" + m.id; renderBody(); return; }
      ui().confirm = null; S.settings.modules = modules().filter(x => x.id !== m.id);
      all().filter(t => (t.modules || []).includes(m.id)).forEach(t => { t.modules = t.modules.filter(x => x !== m.id); saveTask(t); });
      saveSettings(); toast(I7("t.DeletedmoduleItstaskswerekept", "Deleted module “{name}”. Its tasks were kept.", { name: m.name })); go("modules");
    },
  });

  /** The lookups the analytics chart needs: project, state, cycle and module names and the week start. */
  const chartLookups = () => ({
    groupOf: planeGroupOf, statusLabel: s => STATUS[s] || s, prioLabel: p => prioLabel(p) || "None", projectName: projName,
    areaOf: t => taskAreaId(t), areaName: id => (areaById(id) || {}).name || I7s("Deleted area"), cycleName: id => (cycleById(id) || {}).name || I7s("Deleted cycle"),
    moduleName: id => (moduleById(id) || {}).name || I7s("Deleted module"), weekStart: calWeekStart(),
  });
  /** A bar chart as inline SVG from [{label, value}], with axis labels and a title per bar. */
  function barChartSVG(data, yLabel, xLabel) {
    const n = data.length; const BW = 52; const L = 48, R = 12, Tp = 16, B = 64; const W = Math.max(480, L + R + n * BW); const H = 300;
    const ticks = P.axisTicks(Math.max(...data.map(d => d.value), 0)); const max = ticks[ticks.length - 1]; const y = v => Tp + (1 - v / max) * (H - Tp - B);
    const bw = Math.min(36, BW - 14);
    return html`<div class="pl-chart-scroll"><svg class="pl-chart pl-bars" viewBox="0 0 ${W} ${H}" style="width:${W}px;min-width:${W}px" role="img" aria-label="${I7("chartBy", "{y} by {x}", { y: yLabel, x: xLabel })}">
      ${ticks.map(v => html`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pl-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`)}
      ${data.map((d, i) => { const cx = L + i * BW + BW / 2; const top = y(d.value); const lab = d.label.length > 9 ? d.label.slice(0, 8) + "…" : d.label;
        return html`<g class="pl-barg"><rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - top).toFixed(1)}" rx="3" class="pl-bar-r"><title>${d.label}: ${fmtNum(d.value)}</title></rect><text x="${cx}" y="${H - B + 14}" text-anchor="middle" class="pl-ax">${lab}<title>${d.label}</title></text></g>`; })}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="pl-axis"/>
      <text x="${(L + W - R) / 2}" y="${H - 18}" text-anchor="middle" class="pl-ax pl-ax-t">${xLabel}</text>
      <text x="13" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax pl-ax-t" transform="rotate(-90 13 ${(Tp + H - B) / 2})">${yLabel}</text></svg></div>`;
  }
  BODY["pl-analytics"] = () => {
    const u = ui(); const ax = u.ax;
    const scope = all().filter(t => !ax.scope || t.projectId === ax.scope);
    const pr = progressInfo(scope);
    const tiles = [["Total", scope.filter(t => t.status !== "reference").length, ""], ["Backlog", pr.byGroup.backlog, "backlog"], ["Unstarted", pr.byGroup.unstarted, "unstarted"], ["Started", pr.byGroup.started, "started"], ["Completed", pr.byGroup.completed, "completed"]];
    let h = "" + html`<div class="pl-tiles">${tiles.map(([l, n, g]) => html`<div class="card pl-tile">${g ? html`<i class="pl-dot" style="background:${P.groupInfo(g).color}"></i>` : ""}<span class="pl-small muted">${I7s(l)}</span><b class="mono">${n}</b></div>`)}</div>`;
    h += html`<p class="pl-small muted">${I7s("Tasks in projects with workflow states use their state group. Others map from their GTD status: Someday is Backlog, Inbox is Unstarted, Next and Waiting are Started, Done is Completed.")}</p>`;
    const xl = (P.X_AXES.find(x => x[0] === ax.x) || P.X_AXES[0])[1]; const yl = ax.y === "points" ? I7s("Estimate points") : I7s("Tasks"); const xl_ = I7s(xl);
    h += html`<div class="card pl-sec"><div class="filters pl-builder"><label class="lbl">${I7s("X axis")} <select class="ctl sm" data-act-change="pl-ax" data-k="x">${P.X_AXES.map(([k, l]) => html`<option value="${k}" ${ax.x === k ? "selected" : ""}>${I7s(l)}</option>`)}</select></label>
      <label class="lbl">${I7s("Y axis")} <select class="ctl sm" data-act-change="pl-ax" data-k="y"><option value="count" ${ax.y === "count" ? "selected" : ""}>${I7s("Task count")}</option><option value="points" ${ax.y === "points" ? "selected" : ""}>${I7s("Points sum")}</option></select></label>
      <label class="lbl">${I7s("Project")} <select class="ctl sm" data-act-change="pl-ax" data-k="scope"><option value="">${I7s("All projects")}</option>${activeProjects().map(p => html`<option value="${p.id}" ${ax.scope === p.id ? "selected" : ""}>${p.name}</option>`)}</select></label></div>`;
    const data = P.chartData(scope, ax.x, ax.y, chartLookups()).filter(d => ax.y !== "points" || d.value);
    h += data.length ? html`${barChartSVG(data.map(d => Object.assign({}, d, { label: I7s(d.label) })), yl, xl_)}<p class="pl-small muted">${I7("barsHover", "{count, plural, one {# bar} other {# bars}} · hover a bar for its value.", { count: data.length })}</p>` : html`<p class="muted">${I7s("Nothing to chart for this combination yet.")}${ax.y === "points" ? " " + I7s("Set up estimates in a project's settings and give tasks points.") : ""}</p>`;
    return h + html`</div>` + (P.analyticsSections || []).map(f => f()).join(""); // home-analytics.js: custom analytics with a segment, CSV / XLSX
  };
  ACT["pl-ax"] = el => { ui().ax[el.dataset.k] = el.value; renderBody(); };

  const STICKY_COLORS = ["#F5C443", "#7CB7F5", "#7FD19B", "#F59EB8", "#B9A3F2", "#BDBDBD"];

  const sortedStickies = () => stickies().slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  BODY["pl-stickies"] = () => {
    const list = sortedStickies(); const q = (ui().stickyQ || "").trim().toLowerCase();
    let h = "" + html`<div class="filters"><input class="ctl" id="pl-sticky-q" placeholder="${I7s("Search stickies by title…")}" value="${ui().stickyQ || ""}" aria-label="${I7s("Search stickies")}"></div>`;
    if (!list.length) return h + emptyHTML("sticky", "No stickies yet", "Jot down a thought, a snippet or a reminder that doesn't need to be a task.");
    h += html`<div class="pl-stickies">${list.map((s, i) => html`<div class="pl-sticky" style="--sc:${s.color || STICKY_COLORS[0]}" data-sticky="${s.id}" data-title="${(s.title || "").toLowerCase()}" ${q && !(s.title || "").toLowerCase().includes(q) ? "hidden" : ""}>
      <input class="pl-st-title" maxlength="100" value="${s.title || ""}" placeholder="Title" data-act-change="pl-st-title" data-v="${s.id}" aria-label="${I7s("Sticky title")}">
      <textarea class="pl-st-body" rows="4" placeholder="${I7s("Write a note…")}" data-act-change="pl-st-body" data-v="${s.id}" aria-label="${I7s("Sticky note")}">${s.body || ""}</textarea>
      <div class="pl-st-foot"><span class="pl-swatches">${STICKY_COLORS.map(col => html`<button class="pl-sw ${col === s.color ? "on" : ""}" style="background:${col}" data-act="pl-st-color" data-v="${s.id}" data-k="${col}" aria-label="Colour ${col}"></button>`)}</span>
      <span class="hstack"><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="${I7s("Move earlier")}">${raw(ic("up"))}</button><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="${I7s("Move later")}">${raw(ic("arrowd"))}</button><button class="icon-btn sm" data-act="pl-st-del" data-v="${s.id}" aria-label="${I7s("Delete sticky")}">${raw(ic("trash"))}</button></span></div></div>`)}</div>`;
    return h;
  };
  const stickyById = id => stickies().find(s => s.id === id);
  Object.assign(ACT, {
    "pl-st-add": () => {
      const empty = stickies().find(P.isEmptySticky);
      if (empty) { toast("Fill in your empty sticky first."); const el = document.querySelector(`[data-sticky="${empty.id}"] .pl-st-title`); if (el) el.focus(); return; }
      const s = { id: newId(), title: "", body: "", color: STICKY_COLORS[stickies().length % STICKY_COLORS.length], order: Math.min(0, ...stickies().map(x => x.order ?? 0)) - 1 };
      S.settings.stickies = stickies().concat([s]); ui().focusSticky = s.id; ui().stickyQ = ""; saveSettings();
    },
    "pl-st-title": (el, e, c) => { const s = stickyById(c.v); if (s) { s.title = el.value.slice(0, 100); saveSettings(); } },
    "pl-st-body": (el, e, c) => { const s = stickyById(c.v); if (s) { s.body = el.value; saveSettings(); } },
    "pl-st-color": (el, e, c) => { const s = stickyById(c.v); if (s) { s.color = el.dataset.k; saveSettings(); } },
    "pl-st-move": (el, e, c) => { const list = sortedStickies(); list.forEach((s, i) => { s.order = i; }); const i = list.findIndex(s => s.id === c.v); const j = i + Number(el.dataset.k); if (j < 0 || j >= list.length) return; list[i].order = j; list[j].order = i; saveSettings(); },
    "pl-st-del": (el, e, c) => { const s = stickyById(c.v); if (!s) return; setSetting("stickies", stickies().filter(x => x.id !== s.id)); if (!P.isEmptySticky(s)) toast("Sticky deleted", () => { setSetting("stickies", stickies().concat([s])); }); },
  });

  P._psRefresh = psRefresh;
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/plane/plane.js until 2026-12).
addStyle(`
  .pl-sg{margin-top:12px}
  .pl-sg-h{display:flex;align-items:center;gap:6px;font-weight:600;font-size:13px;margin-bottom:4px}
  .pl-st-row{display:flex;align-items:center;gap:6px;padding:3px 0;flex-wrap:wrap}
  .pl-st-acts{display:inline-flex;align-items:center;gap:2px;flex:none;margin-left:auto}
  .pl-color{width:28px;height:28px;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface);flex:none}
  .pl-auto{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:6px 0;font-size:14px}
  .pl-est .seg{align-self:flex-start}
  .pl-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .pl-auto-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:4px 0 12px;font-size:13px}.pl-auto-row label{display:flex;gap:6px;align-items:center}
  .pl-chart .pl-scope{fill:none;stroke:var(--p2);stroke-width:1.5}.pl-line-scope{border-top:2px solid var(--p2)}
  .pl-cap.over{color:var(--p1)}
  .pl-vel{margin-bottom:10px}.pl-vel-bars{display:flex;align-items:flex-end;gap:10px;height:150px;margin:10px 0 4px;overflow-x:auto}.pl-vel-b{flex:1 1 0;min-width:44px;max-width:90px;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;color:inherit;text-decoration:none;font-size:12px}.pl-vel-b i{display:block;width:100%;min-height:2px;background:var(--accent);border-radius:4px 4px 0 0}.pl-vel-b small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}
  .pl-card{display:flex;flex-direction:column;gap:6px;cursor:pointer;min-width:0}
  .pl-card:hover{border-color:var(--accent)}
  .pl-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
  .pl-card-h b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  .pl-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0}
  .pl-line-ideal{border-top:2px dashed var(--muted)}
  .pl-toolbar{margin:4px 0 8px}
  .pl-desc{white-space:pre-wrap;color:var(--muted);margin:4px 0 8px;overflow-wrap:anywhere}
  .pl-roll{margin:4px 0 12px}
  .pl-tagrow{display:grid;grid-template-columns:minmax(0,120px) minmax(0,1fr) auto;gap:10px;align-items:center}
  .pl-tagrow .m-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
  .pl-bars .pl-bar-r{fill:var(--accent)}
  .pl-bars .pl-barg:hover .pl-bar-r{fill:var(--fg)}
  .pl-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:8px}
  .pl-tile{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:2px 6px;padding:10px 12px}
  .pl-tile b{grid-column:1 / -1;font-size:24px;font-weight:500}
  .pl-builder{flex-wrap:wrap}
  .pl-mrow{align-items:center}
  .pl-mbar{flex:0 0 120px}
  @media (max-width:520px){.pl-mbar{display:none}}
  .pl-mchip{gap:5px}
  .pl-swatches{display:flex;gap:4px}
  .pl-sw{width:16px;height:16px;border-radius:50%;border:1px solid var(--line)}
  .pl-sw.on{outline:2px solid var(--fg);outline-offset:1px}
`);
